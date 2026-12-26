# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

El código, los comentarios, los commits y la documentación están en español. Mantén ese idioma.

## Comandos

Backend (`backend/`, NestJS + Prisma):

```bash
npm install
npx prisma generate                 # tras tocar schema.prisma
npx prisma migrate dev              # crear migración en local
npm run start:dev
npm test                            # unitarias (*.spec.ts junto al código)
npm test -- requests.service        # una sola suite
npm run test:e2e                    # test/*.e2e-spec.ts, necesita DATABASE_URL real
npm run build
```

App (`movil_uno/`, Flutter Android):

```bash
flutter pub get
flutter analyze
flutter test
flutter run --dart-define=API_URL=http://10.0.2.2:3000     # emulador contra backend local
flutter build apk --dart-define=API_URL=https://SU_DOMINIO # sin "/" final
```

Despliegue: `cd infra && cp .env.example .env && docker compose up -d --build` (Postgres + API + Caddy en un VPS de 2 GB).

## Arquitectura

Despacho de taxis de una cooperativa: el cliente escribe por WhatsApp → la solicitud nace
**publicada** y la ven todos los conductores → los interesados se reportan → la administradora
asigna a uno → el cliente recibe por WhatsApp el conductor, la placa y el color.

Un solo APK para los dos roles: el mismo login (celular de 10 dígitos + PIN → JWT de 30 días) y
`User.role` (ADMIN / CONDUCTOR) decide la pantalla y los endpoints.

Flujo de una solicitud:

1. `whatsapp.controller.ts` verifica la firma `X-Hub-Signature-256` con `req.rawBody` (por eso
   `main.ts` arranca con `rawBody: true`) y responde 200 siempre que la firma sea válida.
2. `webhook-parser.ts` convierte el payload de Meta en mensajes, ecos (respuestas enviadas a mano
   desde el celular, *coexistencia*) y estados de entrega.
3. `whatsapp.service.ts` guarda todo en una transacción. Reutiliza la solicitud abierta del
   cliente en vez de crear una nueva, salvo que lleve `REQUEST_INACTIVITY_HOURS` (12) sin
   mensajes ni cambios.
4. `requests.service.ts` recalcula el resumen y lo emite por `realtime.gateway.ts`.

Puntos que conviene conocer antes de tocar nada:

- **Idempotencia**: Meta reintenta webhooks. `InboundMessage.waId` / `OutboundMessage.waId` son
  únicos y un `P2002` se traduce a `{ duplicate: true }`, no a un error. Los estados de entrega
  solo avanzan según la tabla `REPLACEABLE` (un "entregado" tardío no retrocede un "leído").
- **Tiempo real**: salas `admins`, `drivers` y `user:<id>`; eventos `request.created`,
  `request.updated`, `request.published`, `request.assigned`, `request.taken`,
  `request.cancelled`. El token va en `handshake.auth.token`. El cliente Flutter
  (`inbox_controller.dart`) vuelve a pedir la lista completa al reconectar, así que los eventos
  pueden perderse sin romper nada. Todo lo que le llega a un conductor pasa por `forDriver`
  (`requests.service.ts`): el nombre y el celular del cliente solo los recibe el conductor asignado.
- **Mensajería desacoplada**: la lógica solo conoce `MessagingProvider` (`MESSAGING_PROVIDER`);
  `WhatsappCloudProvider` es la implementación de Meta y devuelve `null` si no está configurada,
  de modo que todo funciona en local sin credenciales. Enviar nunca lanza: WhatsApp caído no
  tumba la operación.
- **Varias líneas de WhatsApp**: `WHATSAPP_LINES` (`id:nombre,id:nombre`, la primera es la principal) se lee en
  `whatsapp-lines.ts`. `phoneNumberId` se guarda en la solicitud y en cada mensaje; se responde por la línea
  de la solicitud. Un cliente que escribe a dos líneas con un servicio abierto sigue en una sola solicitud. Lo que
  llega a una línea sin configurar se descarta con un error en el registro.
- **Ley 1581 (datos personales)**: en los logs va el id interno, nunca el celular. Todo texto de
  error que pueda traer un número pasa por `maskPhones` (`src/common/redact.ts`).
- **La mora no se guarda**: `src/payments/debt.ts` la calcula desde `User.createdAt` y los
  `DriverPayment`. No hay tarea programada ni campo que desincronizar.
- **Historial de estados**: todo cambio de `ServiceRequest.status` agrega una fila a `RequestStatusChange`
  en la misma transacción, con el responsable (`userId`; vacío = el cliente por WhatsApp).
- **Eliminación de datos**: `src/privacy/`. El cliente se borra con todo lo suyo; el conductor o administrador se vacía
  (`User.deletedAt`) porque de su fila dependen servicios y pagos. Un campo o tabla nueva con datos personales debe
  sumarse ahí, y todo listado de usuarios filtra `deletedAt: null`.
- **Autorización**: `AuthGuard` + `@Roles(...)` se aplican por controlador (`APP_GUARD` no está
  global); un controlador nuevo necesita su `@UseGuards(AuthGuard)`. El webhook y `/health` son
  públicos a propósito.
- **Sesiones**: `AuthService.verify` consulta la cuenta en cada petición y conexión. Desactivarla o cambiar el
  PIN sube `User.sessionVersion`, anula los tokens y emite `session.closed` (`closeSessions`). Un 401 con token
  hace que la app cierre la sesión: no uses 401 para otra cosa.
- **Simulador**: `POST /dev/simulate-message` (solo ADMIN) inyecta un webhook falso; depende de
  `ENABLE_SIMULATOR`, que debe quedar en `false` en producción.

## Variables de entorno

`DATABASE_URL`, `PORT`, `JWT_SECRET`, `ADMIN_PHONE`, `ADMIN_PIN`, `ADMIN_NAME` (la cuenta de la
administradora se crea sola al arrancar si no existe), `WHATSAPP_VERIFY_TOKEN`,
`WHATSAPP_APP_SECRET`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_LINES` (o `WHATSAPP_PHONE_NUMBER_ID` con un solo número), `WHATSAPP_WABA_ID`,
`WHATSAPP_GRAPH_VERSION`, `REQUEST_INACTIVITY_HOURS`, `LOGIN_MAX_FAILURES`, `LOGIN_LOCK_MINUTES`, `AUTO_REPLY_TEXT`, `ENABLE_SIMULATOR`.

## Alcance

`docs/alcance-funcional.md` fija lo que entra y lo que no; `docs/plan-tecnico.md` registra las
decisiones técnicas y lo que se descartó (FCM, SDK de mapas, bloc/riverpod, SSE) — léelo antes de
proponer una dependencia nueva. La fase 4 (clientes e historial) está **fuera del alcance**.
Los límites deliberados se marcan en el código con comentarios `shortcut:`.
