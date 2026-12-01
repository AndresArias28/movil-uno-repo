# Uno-Móvil

Sistema de despacho de la cooperativa Uno-Móvil (Popayán): las solicitudes de los clientes llegan por WhatsApp (Cloud API de Meta), la administradora las asigna desde la app y los conductores las reciben en una app Android.

| Carpeta | Contenido |
| --- | --- |
| `backend/` | API en NestJS + PostgreSQL (Prisma). Webhook de WhatsApp, clientes, solicitudes. |
| `infra/` | Docker Compose + Caddy para el VPS. |
| `docs/` | Guías. Empieza por [instalacion-vps.md](docs/instalacion-vps.md). |
| `app/` | App Flutter (llega en la fase 1). |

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

- [x] Fase 0: webhook de WhatsApp que guarda clientes, solicitudes y mensajes, con respuesta automática.
- [ ] Fase 1: bandeja en tiempo real en la app de la administradora.
- [ ] Fase 2: app del conductor, asignación y confirmación al cliente.
- [ ] Fase 3: mensualidades.
- [ ] Fase 4: clientes e historial.
