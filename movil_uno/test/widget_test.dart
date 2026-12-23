import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:movil_uno/api/api_client.dart';
import 'package:movil_uno/main.dart';
import 'package:movil_uno/state/inbox_controller.dart';
import 'package:movil_uno/state/session.dart';
import 'package:shared_preferences/shared_preferences.dart';

class FakeConnection implements RealtimeConnection {
  final handlers = <String, void Function(dynamic)>{};
  @override
  void on(String event, void Function(dynamic) handler) => handlers[event] = handler;
  @override
  void connect() => handlers['connect']?.call(null);
  @override
  void dispose() {}
  void emit(String event, dynamic data) => handlers[event]?.call(data);
}

Map<String, dynamic> request(String id, String name, {String status = 'NUEVA', String? text, String? line}) => {
      'id': id,
      'status': status,
      'address': null,
      'latitude': null,
      'longitude': null,
      'createdAt': DateTime.now().toUtc().toIso8601String(),
      'answeredFromPhoneAt': null,
      'line': line,
      'client': {'id': 'c-$id', 'phone': '57300000000$id', 'name': name, 'totalRequests': 1},
      'lastMessage': {'type': 'text', 'text': text ?? 'Necesito un carro'},
    };

void main() {
  testWidgets('la administradora entra y ve solicitudes en tiempo real', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final mock = MockClient((req) async {
      if (req.url.path == '/auth/login') {
        final body = jsonDecode(req.body) as Map;
        if (body['pin'] != '4321') return http.Response(jsonEncode({'message': 'Celular o PIN incorrectos'}), 401);
        return http.Response(jsonEncode({'token': 't', 'user': {'id': 'u', 'role': 'ADMIN', 'name': 'Marta'}}), 200);
      }
      if (req.url.path == '/requests') {
        return http.Response(jsonEncode([request('1', 'Ana', text: 'Al barrio Bolívar')]), 200,
            headers: {'content-type': 'application/json; charset=utf-8'});
      }
      return http.Response('', 404);
    });
    final conn = FakeConnection();
    final session = Session(ApiClient('http://api', client: mock), prefs);
    await tester.pumpWidget(UnoMovilApp(session: session, connect: (_) => conn));

    await tester.enterText(find.byKey(const Key('phone')), '300 111 2222');
    await tester.enterText(find.byKey(const Key('pin')), '0000');
    await tester.tap(find.byKey(const Key('login')));
    await tester.pumpAndSettle();
    expect(find.text('Celular o PIN incorrectos'), findsOneWidget);

    await tester.enterText(find.byKey(const Key('pin')), '4321');
    await tester.tap(find.byKey(const Key('login')));
    await tester.pumpAndSettle();
    expect(find.text('Solicitudes (1)'), findsOneWidget);
    expect(find.text('Ana'), findsOneWidget);
    expect(find.text('Al barrio Bolívar'), findsOneWidget);
    expect(prefs.getString('token'), 't');

    conn.emit('request.created', request('2', 'Luis', line: 'Domicilios'));
    await tester.pump();
    expect(find.text('Solicitudes (2)'), findsOneWidget);
    expect(find.text('Luis'), findsOneWidget);
    expect(find.textContaining('Domicilios'), findsOneWidget); // solo Luis: Ana no trae línea

    conn.emit('request.updated', request('1', 'Ana', status: 'CANCELADA'));
    await tester.pump();
    expect(find.text('Solicitudes (1)'), findsOneWidget);
    expect(find.text('Ana'), findsNothing);
  });
}
