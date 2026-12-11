/// Dirección del backend. Se cambia al compilar con:
/// flutter build apk --dart-define=API_URL=http://10.0.2.2:3000
const String apiUrl = String.fromEnvironment(
  'API_URL',
  defaultValue: 'https://api-unomovil.solemdev.com',
);
