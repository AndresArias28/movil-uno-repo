# Plan técnico (fases 1 a 3)

Qué hay que agregar al código para cumplir [alcance-funcional.md](alcance-funcional.md).
Punto de partida: la fase 0 está hecha (webhook, clientes, solicitudes, mensajes, coexistencia).
Falta todo lo demás: no hay usuarios, ni autenticación, ni tiempo real, y `movil_uno/` sigue
siendo la plantilla de `flutter create`.

Principio: lo mínimo que cumple el alcance. Un VPS de 2 GB, una cooperativa de un pueblo,
decenas de viajes al día. Nada diseñado para escalar a miles.

## Decisiones (y lo que se descartó)

| Tema | Decisión | Por qué, y qué se descartó |
| --- | --- | --- |
| Apps | **Una sola app Flutter** con dos pantallas de inicio según el rol | Comparten login, red y modelos. Dos proyectos separados serían el doble de trabajo para la misma funcionalidad. Se entregan dos APK o uno solo, da igual. |
| Usuarios | **Una tabla `User` con `role`** (ADMIN / CONDUCTOR) | Un solo login, un solo guard. Tablas separadas de administradoras y conductores obligan a duplicar la autenticación. |
| Autenticación | **Teléfono + contraseña → JWT de larga duración** (`@nestjs/jwt`, `bcrypt`) | Sin refresh tokens ni recuperación de contraseña: la administradora reinicia la clave de un conductor. Se descartó el código por WhatsApp porque fuera de la ventana de 24 h Meta exige plantilla aprobada y cobra cada envío. |
| Tiempo real | **SSE** (`@Sse` de Nest, ya viene) sobre un `EventEmitter` en memoria | Es HTTP normal: pasa por Caddy sin configurar nada y Flutter lo lee con `http`. Se descartó WebSocket/socket.io (dependencia en los dos lados) y FCM (proyecto de Firebase, `google-services.json`, certificados). |
| Notificación con la app cerrada | **No entra** | El alcance dice "conductor con la app abierta y en servicio". Si después se necesita avisar con la app cerrada, eso es FCM y es trabajo aparte. |
| Mapas | **Dirección en texto + botón "abrir en Google Maps"** (`url_launcher`) | Sin SDK de mapas, sin API key, sin cobro. La administradora decide la cercanía con su propio criterio, así que no hay que dibujar nada. |
| Estado en Flutter | `StreamBuilder` + `ValueNotifier` + `http` | No hace falta bloc ni riverpod para cuatro pantallas. |
| Móvil del conductor | **Campos en `User`** (`movilNumber`, `plate`) | Alcanza para informarle al cliente el carro asignado. `shortcut: un conductor, un móvil; si la cooperativa empieza a rotar carros entre conductores, pasa a tabla `Vehicle`.` |

## Cambios en la base de datos (`backend/prisma/schema.prisma`)

Una sola migración para las fases 1 y 2, otra para la 3.

```prisma
enum Role { ADMIN, CONDUCTOR }

model User {
  id           String   @id @default(uuid())
  phone        String   @unique          // E.164 sin "+", igual que Client.phone
  name         String
  passwordHash String
  role         Role
  active       Boolean  @default(true)
  movilNumber  String?                   // sólo conductores
  plate        String?
  monthlyFee   Int?                      // fase 3, en pesos
  interests    RequestInterest[]
  assigned     ServiceRequest[]
  payments     DriverPayment[]
  createdAt    DateTime @default(now())
}

/// Un conductor se reportó interesado en una solicitud.
model RequestInterest {
  id        String         @id @default(uuid())
  requestId String
  request   ServiceRequest @relation(fields: [requestId], references: [id])
  driverId  String
  driver    User           @relation(fields: [driverId], references: [id])
  createdAt DateTime       @default(now())
  @@unique([requestId, driverId])        // no se puede reportar dos veces
}

/// Fase 3: pago de la mensualidad de un conductor.
model DriverPayment {
  id       String   @id @default(uuid())
  driverId String
  driver   User     @relation(fields: [driverId], references: [id])
  period   String                        // "2026-12"
  amount   Int
  paidAt   DateTime @default(now())
  note     String?
  @@unique([driverId, period])           // un pago por mes
}
```

Y en `ServiceRequest`, campos nuevos:

```prisma
  publishedAt      DateTime?
  assignedDriverId String?
  assignedDriver   User?    @relation(fields: [assignedDriverId], references: [id])
  assignedAt       DateTime?
  startedAt        DateTime?
  finishedAt       DateTime?
  interests        RequestInterest[]
  @@index([assignedDriverId, createdAt])
```

La mora **no se guarda**: se calcula consultando los meses transcurridos desde `createdAt` del
conductor contra sus `DriverPayment`. Así no hay tarea programada ni estado que se desincronice.

## Backend: módulos nuevos

```
src/auth/      login, JWT, guard de rol
src/users/     alta y edición de conductores (sólo ADMIN)
src/requests/  bandeja, interés, asignación, avance
src/events/    EventEmitter + endpoint SSE
src/payments/  fase 3: pagos y mora
```

### Endpoints

| Método | Ruta | Rol | Qué hace |
| --- | --- | --- | --- |
| POST | `/auth/login` | — | Teléfono + contraseña → JWT |
| GET | `/auth/me` | ambos | Datos del usuario y su rol |
| GET | `/events` | ambos | SSE. Al ADMIN le llegan los eventos de todas las solicitudes; al CONDUCTOR, las publicadas y lo suyo |
| GET | `/requests` | admin | Bandeja, filtrable por estado |
| GET | `/requests/:id` | admin | Detalle: cliente, mensajes, ubicación y **conductores interesados** |
| POST | `/requests/:id/reply` | admin | Responderle al cliente por WhatsApp |
| POST | `/requests/:id/publish` | admin | Publicarla a los conductores (o automático al crearse, ver abajo) |
| POST | `/requests/:id/assign` | admin | **Asignar a un conductor interesado** |
| PATCH | `/requests/:id/status` | admin | Cambiar estado / cancelar |
| GET | `/requests/open` | conductor | Solicitudes publicadas y sin asignar |
| POST | `/requests/:id/interest` | conductor | Reportarse interesado |
| DELETE | `/requests/:id/interest` | conductor | Retirar el interés |
| GET | `/requests/mine` | conductor | Su viaje asignado |
| POST | `/requests/:id/start` / `/finish` | conductor | Reportar en curso y finalizado |
| GET | `/drivers` · POST · PATCH `/drivers/:id` | admin | Conductores, su móvil y su mensualidad |
| GET | `/drivers/debts` | admin | **Conductores en mora**, con meses y monto |
| POST | `/drivers/:id/payments` | admin | Registrar un pago |

**Publicación**: la solicitud se publica sola al crearse en el webhook (el cliente pidió el
carro, los conductores deben verlo de inmediato), y `POST /publish` queda para republicar a mano
si la administradora la había cancelado. Un paso manual de publicación sólo agrega trabajo a la
oficina.

### Lo delicado: asignar

Es la única lógica con riesgo real y va en una transacción:

1. Verificar que la solicitud esté `NUEVA`/`PUBLICADA` y con `assignedDriverId` nulo; si ya está
   asignada → **409**, no se reasigna en silencio.
2. Verificar que el conductor esté entre los interesados y activo.
3. Marcar `ASIGNADA`, `assignedDriverId`, `assignedAt`.
4. Emitir los eventos: `asignado` al conductor elegido, `tomado` a los otros interesados,
   `asignado` a la administradora.
5. Mandarle el WhatsApp al cliente con el nombre del conductor y el móvil, **fuera de la
   transacción** (igual que hace hoy `acknowledge`): si Meta falla, la asignación no se deshace.

**Reutilizar, no duplicar**: `WhatsappService.acknowledge` ya envía y guarda el `OutboundMessage`.
Se generaliza a `sendToClient(clientId, requestId, text)` y la usan la confirmación de asignación
y la respuesta manual de la administradora. Nada toca la Cloud API directamente: todo pasa por
`MessagingProvider`, que ya existe.

### Pruebas que sí hacen falta

- Asignar: feliz, solicitud ya asignada (409), conductor no interesado (400), interés de los
  demás cerrado.
- Mora: conductor sin pagos, al día, y con un mes pendiente.
- Login: contraseña mala, usuario inactivo.

El resto (listados, CRUD) no justifica prueba.

## App Flutter

Dependencias nuevas: `http`, `flutter_secure_storage` (el token no va en
`shared_preferences`), `url_launcher`. Nada más.

```
lib/
  api.dart          cliente HTTP + token + stream SSE
  models.dart       Request, Driver, Interest
  login_page.dart
  admin/inbox_page.dart     bandeja en vivo
  admin/request_page.dart   detalle, interesados, botón Asignar
  admin/drivers_page.dart   conductores, móvil, mensualidad, mora (fase 3)
  driver/feed_page.dart     solicitudes publicadas + "Me interesa"
  driver/trip_page.dart     viaje asignado, en curso, finalizar
```

Al abrir sesión, la app elige pantalla según el rol. La bandeja y el feed se pintan con
`StreamBuilder` sobre el SSE, con una carga inicial por HTTP; si el stream se cae, reconecta y
recarga.

## Orden de trabajo

1. **Auth + usuarios** (backend). Sin esto no hay nada que mostrar. Semilla: una administradora.
2. **Flutter: login + bandeja** leyendo `/requests` por HTTP, sin tiempo real todavía.
3. **SSE** y la bandeja en vivo. — *cierra la fase 1*
4. **Interés y asignación** en el backend, con sus pruebas, y el WhatsApp de confirmación.
5. **Flutter: app del conductor** (feed, "me interesa", viaje) y el botón Asignar en el detalle.
   — *cierra la fase 2*
6. **Pagos y mora**, backend y pantalla. — *cierra la fase 3*

## Límites conocidos

- El `EventEmitter` es en memoria: sirve con **un solo contenedor de API**, que es lo que hay en
  `infra/docker-compose.yml`. `shortcut: si algún día se levanta una segunda instancia, hay que
  pasar los eventos por Postgres LISTEN/NOTIFY o Redis.`
- Con la app cerrada el conductor no se entera de nada hasta que la abre.
- Sin histórico de reasignaciones: si la administradora se equivoca, se cancela y se publica de
  nuevo.
