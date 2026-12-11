// Prueba contra un backend real (no corre con `flutter test` normal):
// API_URL=http://localhost:3000 ADMIN_PHONE=... ADMIN_PIN=... flutter test tool/smoke_realtime_test.dart
import 'dart:async';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:movil_uno/api/api_client.dart';
import 'package:movil_uno/state/inbox_controller.dart';

void main() {
  test('login, WebSocket y solicitud simulada contra el backend real', () async {
    final env = Platform.environment;
    final url = env['API_URL'] ?? 'http://localhost:3000';
    final api = ApiClient(url);
    final login = await api.login(env['ADMIN_PHONE']!, env['ADMIN_PIN']!);
    api.token = login['token'] as String;
    final got = Completer<String>();
    final inbox = InboxController(api, SocketIoConnection(url, api.token!), onNewRequest: (r) => got.complete(r.client.name ?? ''));
    inbox.start();
    await Future<void>.delayed(const Duration(seconds: 2));
    expect(inbox.online, isTrue);
    await api.simulateMessage(phone: '573004445566', name: 'Prueba Flutter', text: 'hola');
    expect(await got.future.timeout(const Duration(seconds: 5)), 'Prueba Flutter');
    expect(inbox.requests.any((r) => r.client.name == 'Prueba Flutter'), isTrue);
    inbox.dispose();
  }, timeout: const Timeout(Duration(seconds: 30)));
}
