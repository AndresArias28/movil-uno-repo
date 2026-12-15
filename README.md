# Uno-Móvil

Sistema de despacho de la cooperativa Uno-Móvil (Popayán): las solicitudes de los clientes llegan por WhatsApp (Cloud API de Meta), la administradora las asigna desde la app y los conductores las reciben en una app Android.

| Carpeta | Contenido |
| --- | --- |
| `backend/` | API en NestJS + PostgreSQL (Prisma). Webhook de WhatsApp, clientes, solicitudes. |
| `infra/` | Docker Compose + Caddy para el VPS. |
| `docs/` | Alcance, plan técnico y guías: [alcance-funcional.md](docs/alcance-funcional.md), [plan-tecnico.md](docs/plan-tecnico.md), [instalacion-vps.md](docs/instalacion-vps.md) e IDs de Meta en [whatsapp-meta.md](docs/whatsapp-meta.md). |
| `movil_uno/` | App Flutter Android: la administradora y los conductores entran con el mismo login. |

## Desarrollo local del backend

```bash
cd backend
npm install
echo 'DATABASE_URL=postgresql://postgres:pw@localhost:5432/unomovil' > .env
npx prisma migrate dev
npm run start:dev
npm test          # pruebas unitarias
npm run test:e2e  # requiere la base de datos
```

## Estado

Alcance detallado en [docs/alcance-funcional.md](docs/alcance-funcional.md); cómo se implementa, en [docs/plan-tecnico.md](docs/plan-tecnico.md).

- [x] Fase 0: webhook de WhatsApp que guarda clientes, solicitudes y mensajes, con respuesta automática.
- [x] Fase 1: login y bandeja en tiempo real de la administradora, con simulador de mensajes.
- [x] Fase 2 (backend): la solicitud se publica a todos, los conductores se reportan interesados y la administradora asigna a uno; avisos en vivo y confirmación al cliente por WhatsApp con el conductor y el móvil. Falta la app del conductor.
- [x] Fase 3 (backend): conductores, su mensualidad y el listado de los que están en mora. Falta la pantalla.
- ~~Fase 4: clientes e historial~~ — fuera del alcance.
