# Plan técnico (fases 1 a 3)

Qué hay que agregar al código para cumplir [alcance-funcional.md](alcance-funcional.md).
**Estado: implementado.** Fases 1, 2 y 3 en el backend; en la app, el login, la bandeja de la
administradora con asignación, la pantalla del conductor y la de conductores y mensualidades.
Este documento quedó actualizado con las decisiones que terminaron en el código, que en dos
puntos no son las que se habían planteado.

Principio: lo mínimo que cumple el alcance. Un VPS de 2 GB, una cooperativa de un pueblo,
decenas de viajes al día. Nada diseñado para escalar a miles.

## Decisiones (y lo que se descartó)

| Tema | Decisión | Por qué, y qué se descartó |
| --- | --- | --- |
| Apps | **Una sola app Flutter** con dos pantallas de inicio según el rol | Comparten login, red y modelos. Dos proyectos separados serían el doble de trabajo para la misma funcionalidad. Se entregan dos APK o uno solo, da igual. |
| Usuarios | **Una tabla `User` con `role`** (ADMIN / CONDUCTOR) | Un solo login, un solo guard. Tablas separadas de administradoras y conductores obligan a duplicar la autenticación. |
| Autenticación | **Celular de 10 dígitos + PIN numérico → JWT de 30 días** (`@nestjs/jwt`, `bcryptjs`) | Un PIN es más fácil de usar en la calle que una contraseña. `bcryptjs` y no `bcrypt` porque el nativo no compila en Windows. Sin recuperación: la administradora le pone un PIN nuevo al conductor. Se descartó el código por WhatsApp porque fuera de la ventana de 24 h Meta exige plantilla aprobada y cobra cada envío. |
| Tiempo real | **WebSocket con socket.io** (`@nestjs/websockets`), con salas `admins`, `drivers` y `user:<id>` | Se había planteado SSE, pero la fase 1 ya se construyó con socket.io en las dos puntas y funciona: cambiarlo sería rehacer trabajo bueno para ganar nada. Las salas por usuario resuelven el aviso al conductor elegido. Se descartó FCM (proyecto de Firebase, `google-services.json`, certificados). |
| Notificación con la app cerrada | **No entra** | El alcance dice "conductor con la app abierta y en servicio". Si después se necesita avisar con la app cerrada, eso es FCM y es trabajo aparte. |
| Mapas | **Dirección en texto + botón "abrir en Google Maps"** (`url_launcher`) | Sin SDK de mapas, sin API key, sin cobro. La administradora decide la cercanía con su propio criterio, así que no hay que dibujar nada. |
| Notas de voz y fotos | **Se piden a Meta cada vez que se abren**, pasando por la API; no se guardan en el servidor ni en el celular. El audio suena con `audioplayers` | Menos datos personales almacenados (Ley 1581) y nada de disco en el VPS. Límite: Meta borra los archivos recibidos a los 7 días y después no se pueden abrir. Se descartó mandarle a la app la URL de Meta: vence a los 5 minutos y exige el token de la cooperativa. |
| Estado en Flutter | `StreamBuilder` + `ValueNotifier` + `http` | No hace falta bloc ni riverpod para cuatro pantallas. |
| Móvil del conductor | **Campos en `User`** (`plate`, `carColor`) | Es lo que el cliente necesita para reconocer el carro en la calle. Sin número interno de móvil: la placa ya identifica el carro. `shortcut: un conductor, un carro; si la cooperativa empieza a rotar carros entre conductores, pasa a tabla Vehicle.` |

## Base de datos

El esquema real está en `backend/prisma/schema.prisma`. Lo que se agregó:

- `User` (migración `20261211034737_usuarios`): administradora y conductores en una sola tabla,
  con `role`, `pinHash`, `plate`, `carColor`, `monthlyFee`, `dueDay` y `active`.
- `RequestInterest` y `DriverPayment`, y en `ServiceRequest` los campos `publishedAt`,
  `assignedDriverId`, `assignedAt`, `startedAt` y `finishedAt`
  (migración `20261214120000_asignacion_y_mensualidades`).

`User.sessionVersion` (migración `20261223210000_cierre_de_sesiones`) va en el JWT como `sv`. Sube al
desactivar la cuenta o cambiar el PIN, y en cada petición se compara con la base: así un token de 30
días se puede anular sin guardar una lista de sesiones. Los tokens anteriores a este campo valen como
versión 0, de modo que instalarlo no saca a nadie.

`RequestStatusChange` (migración `20261224052614_historial_estados`) guarda cada cambio de estado de una
solicitud: estado anterior, estado nuevo, fecha y hora, y responsable (`userId`; vacío si fue el cliente al
escribir por WhatsApp). La fila se escribe en la misma transacción que el cambio, así que no puede quedar uno
sin el otro. Las solicitudes anteriores a la migración no tienen los cambios previos: no se sabe quién los hizo.

`User.deletedAt` (migración `20261226190000_eliminacion_de_datos`) marca las cuentas a las que se les eliminaron los
datos personales (Ley 1581). No hay borrado automático por antigüedad: falta definir los plazos. Los respaldos
hechos a mano antes de una eliminación conservan los datos y hay que borrarlos aparte.

La mora **no se guarda**: `src/payments/debt.ts` la calcula con los meses transcurridos y los
pagos registrados. Así no hay tarea programada ni estado que se desincronice.

## Backend: módulos nuevos

```
src/auth/      login con PIN, JWT, guard de rol
src/users/     alta y edición de conductores, con su mora, y de administradores (sólo ADMIN)
src/requests/  bandeja, respuesta al cliente, interés, asignación, avance
src/realtime/  gateway de socket.io con las salas admins / drivers / user:<id>
src/payments/  fase 3: registro de pagos
```

### Endpoints

| Método | Ruta | Rol | Qué hace |
| --- | --- | --- | --- |
| POST | `/auth/login` | — | Teléfono + contraseña → JWT |
| GET | `/auth/me` | ambos | Datos del usuario y su rol |
| WS | `/` (socket.io, token en `auth.token`) | ambos | Eventos `request.created`, `request.updated`, `request.published`, `request.assigned`, `request.taken`, `request.cancelled` |
| GET | `/requests` | admin | Bandeja, filtrable por estado |
| GET | `/requests/:id` | admin | Detalle: cliente, mensajes, ubicación y **conductores interesados** |
| GET | `/requests/:id/messages/:messageId/media` | admin | Nota de voz o foto del cliente. 410 si pasaron los 7 días, 502 si Meta falla |
| POST | `/requests/:id/reply` | admin | Responderle al cliente por WhatsApp |
| POST | `/requests/:id/assign` | admin | **Asignar a un conductor interesado** |
| PATCH | `/requests/:id/status` | admin | Cambiar estado / cancelar |
| GET | `/requests/open` | conductor | Solicitudes publicadas y sin asignar, sin el nombre ni el celular del cliente |
| POST | `/requests/:id/interest` | conductor | Reportarse interesado |
| DELETE | `/requests/:id/interest` | conductor | Retirar el interés |
| GET | `/requests/mine` | conductor | Su viaje asignado |
| POST | `/requests/:id/start` / `/finish` | conductor | Reportar en curso y finalizado |
| GET | `/drivers` · POST · PATCH `/drivers/:id` | admin | Conductores, su móvil y su mensualidad |
| GET | `/admins` · POST · PATCH `/admins/:id` | admin | Cuentas de administrador: crear, cambiar nombre o PIN, desactivar |
| GET | `/drivers/debts` | admin | **Conductores en mora**, con meses y monto |
| POST | `/drivers/:id/payments` | admin | Registrar un pago |
| POST | `/clients/search` | admin | Buscar un cliente por su celular. Es POST para que el número no quede en la URL |
| DELETE | `/clients/:id` | admin | Eliminar todos los datos de un cliente. 409 si tiene una solicitud abierta |
| DELETE | `/drivers/:id` · `/admins/:id` | admin | Eliminar los datos de la cuenta. Los servicios y pagos quedan sin nombre |

**Publicación**: la solicitud nace `PUBLICADA` en el webhook (el cliente pidió el carro, los
conductores deben verlo de inmediato). No hay endpoint de publicar: un paso manual sólo le
agregaría trabajo a la oficina. Cancelar libera al conductor y borra los intereses, así que
volver a pedir el carro abre una solicitud nueva.

### Lo delicado: asignar

Es la única lógica con riesgo real y va en una transacción:

1. Verificar que la solicitud esté `NUEVA`/`PUBLICADA` y con `assignedDriverId` nulo; si ya está
   asignada → **409**, no se reasigna en silencio.
2. Verificar que el conductor esté entre los interesados y activo.
3. Marcar `ASIGNADA`, `assignedDriverId`, `assignedAt`.
4. Emitir los eventos: `request.assigned` al conductor elegido, `request.taken` a los demás y a
   la sala de conductores, `request.updated` a la administradora.
5. Mandarle el WhatsApp al cliente con el nombre del conductor y el móvil, **fuera de la
   transacción** (igual que hace hoy `acknowledge`): si Meta falla, la asignación no se deshace.

**Reutilizar, no duplicar**: `WhatsappService.acknowledge` ya envía y guarda el `OutboundMessage`.
Se generaliza a `sendToClient(clientId, requestId, text)` y la usan la confirmación de asignación
y la respuesta manual de la administradora. Nada toca la Cloud API directamente: todo pasa por
`MessagingProvider`, que ya existe.

### Pruebas

Están en `src/requests/requests.service.spec.ts`, `src/payments/debt.spec.ts` y
`src/auth/auth.service.spec.ts`:

- Asignar: caso feliz, ya asignada (409), carrera perdida dentro de la transacción (409),
  conductor que no se reportó (400) e inactivo (400).
- Mora: sin pagos, al día y con un mes pendiente.
- Login: PIN incorrecto y usuario inactivo.

El resto (listados, CRUD) no justifica prueba. `npm test` en `backend/` las corre todas; el
`test:e2e` necesita la base de datos.

## App Flutter

Un solo APK. Dependencias: `http`, `socket_io_client`, `shared_preferences`, `url_launcher`,
`intl`, `audioplayers`.

```
lib/
  api/api_client.dart        HTTP + token, con tiempos de espera cortos
  models/                    ServiceRequest, DriverInfo, Driver
  state/session.dart         sesión guardada en el teléfono
  state/inbox_controller.dart bandeja en vivo; al reconectar recarga todo
  state/voice_player.dart    notas de voz: una a la vez, sigue sonando al desplazarse
  screens/login_screen.dart
  screens/inbox_screen.dart        bandeja de la administradora
  screens/request_detail_screen.dart  conversación, respuesta, interesados y Asignar
  screens/photo_screen.dart        foto del cliente con zoom
  screens/drivers_screen.dart      conductores, mensualidad y mora (fase 3)
  screens/admins_screen.dart       cuentas de administrador
  screens/driver_screen.dart       viajes disponibles y el viaje del conductor
  screens/simulator_sheet.dart     mensajes de prueba sin WhatsApp
```

Al entrar, `main.dart` elige pantalla según el rol. La bandeja y la pantalla del conductor se
actualizan con los eventos del gateway; si la conexión se cae, al volver recargan por HTTP.

## Límites conocidos

- Las salas de socket.io viven en memoria: sirven con **un solo contenedor de API**, que es lo
  que hay en `infra/docker-compose.yml`. `shortcut: si algún día se levanta una segunda
  instancia, hay que ponerle a socket.io un adaptador de Redis.`
- Con la app cerrada el conductor no se entera de nada hasta que la abre.
- Sin histórico de reasignaciones: si la administradora se equivoca, se cancela y se publica de
  nuevo.
