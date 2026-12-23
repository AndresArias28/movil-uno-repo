# Puesta en marcha de las fases 1 a 3

1. En `infra/.env`: `JWT_SECRET` (genérelo con `openssl rand -hex 32`), `ADMIN_PHONE` (celular de 10
   dígitos) y `ADMIN_PIN`. No guarde valores reales en el repositorio. La cuenta de la
   administradora se crea sola la primera vez que arranca la API, y no se toca si ya existe.
2. Backend: `cd backend && npm install`, `npx prisma generate`, `npx prisma migrate deploy`.
3. App Android: desde `movil_uno/`, `flutter pub get` y
   `flutter build apk --dart-define=API_URL=https://SU_DOMINIO_API` (con `https://` y sin `/` al
   final). Es un solo APK: la administradora y los conductores entran con el mismo login y cada
   uno ve su pantalla según su rol.
4. Entre como administradora, abra **Conductores y mensualidades** en el menú y registre cada
   conductor con su celular, PIN, placa, color y mensualidad. Con eso ya puede entrar a la app.
   Para dar acceso a otra persona de la oficina, use **Administradores > Nuevo** en el mismo menú:
   tendrá los mismos permisos. Ahí también se le pone un PIN nuevo si lo olvida.
   Para quitarle el acceso a un conductor o a un administrador, edítelo y apague **Activo**: su
   sesión se cierra de inmediato. Lo mismo pasa al cambiarle el PIN.
5. Para probar sin WhatsApp, deje `ENABLE_SIMULATOR=true` y use **Simular mensaje de prueba** en
   el menú. Póngalo en `false` al salir a producción.

## Cómo funciona la asignación

La solicitud entra por WhatsApp y nace **publicada**: les aparece de una vez a todos los
conductores. Los interesados se reportan con "Me interesa"; la administradora los ve en el
detalle de la solicitud y le da **Asignar** a uno. En ese momento el conductor elegido recibe el
viaje, a los demás se les quita de la lista y al cliente le llega por WhatsApp el nombre del
conductor, la placa y el color del carro.

## Cómo se calcula la mora

Se cuentan todos los meses desde que se creó el conductor hasta el mes actual, inclusive. Un pago
menor que la mensualidad deja la diferencia pendiente. Sólo se admite un pago por conductor y
mes. Nada de esto se guarda calculado: se recalcula cada vez que se abre la lista.
