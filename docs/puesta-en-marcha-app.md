# Puesta en marcha de las fases 1 a 3

1. Configure `JWT_SECRET` (valor aleatorio largo), `ADMIN_PHONE` (E.164 sin `+`) y `ADMIN_PASSWORD` (mínimo 8 caracteres) en `infra/.env`. No guarde claves reales en el repositorio.
2. Instale las dependencias del backend con `cd backend && npm install`, genere Prisma con `npx prisma generate`, aplique migraciones con `npx prisma migrate deploy` y cree la administradora con `npm run prisma:seed`. La semilla es idempotente y no cambia una clave ya creada.
3. Para Android, desde `movil_uno/` ejecute `flutter pub get` y `flutter build apk --dart-define=API_BASE_URL=https://SU_DOMINIO_API`. La URL debe incluir `https://` y no terminar en `/`.
4. Inicie sesión como administradora, cree conductores y registre su número de móvil, placa y mensualidad. Cada conductor inicia sesión con su teléfono y clave.

La deuda incluye cada mes desde el mes de creación del conductor hasta el mes actual, inclusive. Un pago menor que la mensualidad deja la diferencia pendiente; sólo se registra un pago por conductor y período.
