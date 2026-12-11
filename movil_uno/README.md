# App Uno-Móvil (Flutter, Android)

Una sola app con dos roles: la administradora (bandeja de solicitudes) y el conductor (en la siguiente entrega).

## Probar con el backend en tu PC

1. Levanta el backend (ver `../README.md`) con estas variables en `backend/.env`:
   `JWT_SECRET=algo`, `ADMIN_PHONE=3001112222`, `ADMIN_PIN=4321`, `ENABLE_SIMULATOR=true`.
2. Corre la app en el emulador apuntando a tu PC:
   ```bash
   flutter run --dart-define=API_URL=http://10.0.2.2:3000
   ```
   En un celular físico usa la IP de tu PC en la red wifi, por ejemplo `http://192.168.1.20:3000`.
3. Entra con el celular y PIN de la administradora. En el menú (⋮) usa **Simular mensaje de prueba**: la solicitud aparece al instante en la bandeja.

## Contra el servidor

```bash
flutter build apk --release   # usa https://api-unomovil.solemdev.com por defecto
```
El APK queda en `build/app/outputs/flutter-apk/app-release.apk`.

## Pruebas

```bash
flutter test
# Contra un backend real corriendo:
API_URL=http://localhost:3000 ADMIN_PHONE=3001112222 ADMIN_PIN=4321 flutter test tool/smoke_realtime_test.dart
```
