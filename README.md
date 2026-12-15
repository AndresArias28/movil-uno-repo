# Uno-Móvil

Sistema de despacho de la cooperativa Uno-Móvil (Popayán): las solicitudes de los clientes llegan por WhatsApp (Cloud API de Meta), la administradora las asigna desde la app y los conductores las reciben en una app Android.

| Carpeta | Contenido |
| --- | --- |
| `backend/` | API en NestJS + PostgreSQL (Prisma). Webhook de WhatsApp, clientes, solicitudes. |
| `infra/` | Docker Compose + Caddy para el VPS. |
| `docs/` | Alcance, plan técnico y guías. Empieza por [alcance-funcional.md](docs/alcance-funcional.md), [plan-tecnico.md](docs/plan-tecnico.md) e [instalacion-vps.md](docs/instalacion-vps.md). |
| `movil_uno/` | App Flutter para la administradora y los conductores (llega en la fase 1). |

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
- [ ] Fase 1: bandeja en tiempo real en la app de la administradora.
- [ ] Fase 2: app del conductor. La solicitud se publica a todos, los interesados se reportan y la administradora asigna a uno a mano; avisos en las apps y confirmación al cliente por WhatsApp con el conductor y el móvil.
- [ ] Fase 3: control de la mensualidad que los conductores pagan a Uno-Móvil y seguimiento de los que están en mora.
- ~~Fase 4: clientes e historial~~ — fuera del alcance.
