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

  testWidgets('un administrador crea a otro desde el menú y ve el error si el celular ya existe', (tester) async {
    SharedPreferences.setMockInitialValues({'token': 't', 'userId': 'u', 'name': 'Santiago', 'role': 'ADMIN'});
    final prefs = await SharedPreferences.getInstance();
    final admins = [{'id': 'u', 'name': 'Santiago', 'phone': '3001112222'}];
    final mock = MockClient((req) async {
      http.Response json(Object body, int status) =>
          http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json; charset=utf-8'});
      if (req.url.path == '/requests') return json([], 200);
      if (req.url.path != '/admins') return http.Response('', 404);
      if (req.method == 'GET') return json(admins, 200);
      final body = jsonDecode(req.body) as Map<String, dynamic>;
      expect(body.keys, unorderedEquals(['name', 'phone', 'pin']));
      if (admins.any((a) => a['phone'] == body['phone'])) return json({'message': 'Ese celular ya está registrado'}, 409);
      final created = {'id': 'm', 'name': body['name'] as String, 'phone': body['phone'] as String};
      admins.add(created);
      return json(created, 201);
    });
    await tester.pumpWidget(UnoMovilApp(session: Session(ApiClient('http://api', client: mock), prefs), connect: (_) => FakeConnection()));
    await tester.pumpAndSettle();

    await tester.tap(find.byType(PopupMenuButton<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Administradores'));
    await tester.pumpAndSettle();
    expect(find.text('Santiago (tú)'), findsOneWidget);

    await tester.tap(find.text('Nuevo'));
    await tester.pumpAndSettle();
    await tester.enterText(find.widgetWithText(TextField, 'Nombre'), 'Marta');
    await tester.enterText(find.widgetWithText(TextField, 'Celular (10 dígitos)'), '300 111 2222');
    await tester.enterText(find.widgetWithText(TextField, 'PIN (4 a 8 dígitos)'), '2468');
    await tester.tap(find.text('Guardar'));
    await tester.pumpAndSettle();
    expect(find.text('Ese celular ya está registrado'), findsOneWidget);

    await tester.enterText(find.widgetWithText(TextField, 'Celular (10 dígitos)'), '300 333 4444');
    await tester.tap(find.text('Guardar'));
    await tester.pumpAndSettle();
    expect(find.text('Nuevo administrador'), findsNothing);
    expect(find.text('Marta'), findsOneWidget);
    expect(find.text('3003334444'), findsOneWidget);
  });

  for (final byEvent in [true, false]) {
    testWidgets('la sesión se cierra sola ${byEvent ? 'con el aviso del servidor' : 'cuando la API responde 401'}', (tester) async {
      SharedPreferences.setMockInitialValues({'token': 't', 'userId': 'd', 'name': 'Pedro', 'role': 'CONDUCTOR'});
      final prefs = await SharedPreferences.getInstance();
      var active = true;
      final mock = MockClient((req) async => active
          ? http.Response(req.url.path == '/requests/mine' ? 'null' : '[]', 200)
          : http.Response(jsonEncode({'message': 'Tu cuenta no está activa'}), 401, headers: {'content-type': 'application/json; charset=utf-8'}));
      final conn = FakeConnection();
      await tester.pumpWidget(UnoMovilApp(session: Session(ApiClient('http://api', client: mock), prefs), connect: (_) => conn));
      await tester.pumpAndSettle();
      expect(find.text('Pedro'), findsOneWidget);

      active = false;
      conn.emit(byEvent ? 'session.closed' : 'connect', null);
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('login')), findsOneWidget);
      expect(find.textContaining(byEvent ? 'Tu sesión se cerró' : 'Tu cuenta no está activa'), findsOneWidget);
      expect(prefs.getString('token'), isNull);
    });
  }

  testWidgets('al cambiar el PIN propio vuelve al inicio aunque haya pantallas abiertas encima', (tester) async {
    SharedPreferences.setMockInitialValues({'token': 't', 'userId': 'u', 'name': 'Santiago', 'role': 'ADMIN'});
    final prefs = await SharedPreferences.getInstance();
    final conn = FakeConnection();
    final mock = MockClient((req) async {
      if (req.url.path == '/requests') return http.Response('[]', 200);
      final me = {'id': 'u', 'name': 'Santiago', 'phone': '3001112222', 'active': true};
      if (req.method == 'GET') return http.Response(jsonEncode([me]), 200);
      expect((jsonDecode(req.body) as Map).keys, unorderedEquals(['name', 'pin'])); // no ofrece desactivarse
      conn.emit('session.closed', null); // el aviso llega antes que la respuesta
      await Future<void>.delayed(const Duration(milliseconds: 100));
      return http.Response(jsonEncode(me), 200);
    });
    await tester.pumpWidget(UnoMovilApp(session: Session(ApiClient('http://api', client: mock), prefs), connect: (_) => conn));
    await tester.pumpAndSettle();
    await tester.tap(find.byType(PopupMenuButton<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Administradores'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Editar'));
    await tester.pumpAndSettle();
    expect(find.byType(Switch), findsNothing);
    await tester.enterText(find.widgetWithText(TextField, 'Nuevo PIN (opcional)'), '2468');
    await tester.tap(find.text('Guardar'));
    await tester.pumpAndSettle();
    expect(find.text('Administradores'), findsNothing);
    expect(find.byKey(const Key('login')), findsOneWidget);
    expect(find.textContaining('Tu sesión se cerró'), findsOneWidget);
  });
}
