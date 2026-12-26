import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:movil_uno/api/api_client.dart';
import 'package:movil_uno/main.dart';
import 'package:movil_uno/screens/drivers_screen.dart';
import 'package:movil_uno/screens/request_detail_screen.dart';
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
    expect(find.text('Bienvenido administrador Marta · 3001112222'), findsOneWidget);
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

  testWidgets('la lista muestra cuántos conductores se reportaron en cada solicitud sin asignar', (tester) async {
    SharedPreferences.setMockInitialValues({'token': 't', 'userId': 'u', 'name': 'Marta', 'role': 'ADMIN'});
    final prefs = await SharedPreferences.getInstance();
    Map<String, dynamic> reported(int count, {String status = 'PUBLICADA'}) => {
          ...request('1', 'Ana', status: status),
          'interested': [
            for (var i = 0; i < count; i++)
              {'id': 'd$i', 'name': 'Conductor $i', 'phone': '57300000000$i', 'at': DateTime.now().toUtc().toIso8601String()},
          ],
        };
    final mock = MockClient((req) async => http.Response(jsonEncode([reported(0)]), 200));
    final conn = FakeConnection();
    await tester.pumpWidget(UnoMovilApp(session: Session(ApiClient('http://api', client: mock), prefs), connect: (_) => conn));
    await tester.pumpAndSettle();
    expect(find.text('Sin reportes'), findsOneWidget);

    conn.emit('request.updated', reported(1));
    await tester.pump();
    expect(find.text('1 conductor reportado'), findsOneWidget);
    expect(find.text('Sin reportes'), findsNothing);

    conn.emit('request.updated', reported(3));
    await tester.pump();
    expect(find.text('3 conductores reportados'), findsOneWidget);

    conn.emit('request.updated', reported(2)); // uno se retiró
    await tester.pump();
    expect(find.text('2 conductores reportados'), findsOneWidget);

    conn.emit('request.updated', reported(2, status: 'ASIGNADA'));
    await tester.pump();
    expect(find.text('Ana'), findsOneWidget);
    expect(find.textContaining('reportado'), findsNothing);
    expect(find.text('Sin reportes'), findsNothing);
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

  group('chat abierto', () {
    late InboxController inbox;
    late FakeConnection conn;
    late List<Map<String, Object?>> conversation;
    late List<Completer<void>> pending; // vacía: el servidor responde de inmediato
    var hold = false;
    String? address;

    Map<String, Object?> message(String text) =>
        {'id': text, 'direction': 'IN', 'type': 'text', 'text': text, 'at': DateTime.now().toUtc().toIso8601String()};

    Future<void> open(WidgetTester tester, List<String> texts) async {
      conversation = texts.map(message).toList();
      pending = [];
      hold = false;
      address = null;
      conn = FakeConnection();
      http.Response json(Object body) =>
          http.Response(jsonEncode(body), 200, headers: {'content-type': 'application/json; charset=utf-8'});
      final mock = MockClient((req) async {
        final summary = {...request('1', 'Ana'), 'address': address};
        if (req.url.path == '/requests') return json([summary]);
        final res = json({...summary, 'conversation': conversation});
        if (hold) {
          final gate = Completer<void>();
          pending.add(gate);
          await gate.future;
        }
        return res;
      });
      inbox = InboxController(ApiClient('http://api', client: mock), conn)..start();
      await tester.binding.setSurfaceSize(const Size(400, 800));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      await tester.pumpWidget(MaterialApp(home: RequestDetailScreen(inbox: inbox, requestId: '1')));
      await tester.pumpAndSettle();
    }

    void arrives(String text) {
      conversation = [...conversation, message(text)];
      conn.emit('request.updated', {...request('1', 'Ana', text: text), 'address': address});
    }

    // Detiene el reloj de la bandeja antes de que termine la prueba.
    Future<void> close(WidgetTester tester) async {
      await tester.pumpWidget(const SizedBox());
      inbox.dispose();
    }

    testWidgets('muestra el mensaje nuevo sin salir y no borra lo que se está escribiendo', (tester) async {
      await open(tester, ['Un carro']);
      await tester.enterText(find.widgetWithText(TextField, 'Dirección del servicio'), 'Calle 5');
      await tester.enterText(find.widgetWithText(TextField, 'Escribirle al cliente'), 'Ya va');

      address = 'Parque Caldas';
      arrives('Estoy en la esquina');
      await tester.pumpAndSettle();
      expect(find.text('Estoy en la esquina'), findsOneWidget);
      expect(find.text('Calle 5'), findsOneWidget);
      expect(find.text('Ya va'), findsOneWidget);
      await close(tester);
    });

    testWidgets('al volver la conexión trae lo que llegó mientras tanto', (tester) async {
      await open(tester, ['Un carro']);
      conn.emit('disconnect', null);
      conversation = [...conversation, message('¿Ya viene?')];
      conn.emit('connect', null);
      await tester.pumpAndSettle();
      expect(find.text('¿Ya viene?'), findsOneWidget);
      await close(tester);
    });

    testWidgets('una respuesta atrasada no borra el mensaje más reciente', (tester) async {
      await open(tester, ['Un carro']);
      hold = true;
      arrives('Uno');
      await tester.pump();
      arrives('Dos');
      await tester.pump();
      expect(pending, hasLength(2));
      pending[1].complete();
      await tester.pumpAndSettle();
      pending[0].complete();
      await tester.pumpAndSettle();
      expect(find.text('Dos'), findsOneWidget);
      await close(tester);
    });

    testWidgets('si está al final de la conversación, sigue al mensaje nuevo', (tester) async {
      await open(tester, [for (var i = 0; i < 30; i++) 'Mensaje $i']);
      for (var i = 0; i < 3; i++) {
        await tester.drag(find.byType(ListView), const Offset(0, -5000));
        await tester.pumpAndSettle();
      }
      final position = tester.state<ScrollableState>(find.byType(Scrollable).first).position;
      expect(position.extentAfter, 0);
      arrives('El último');
      await tester.pumpAndSettle();
      expect(position.extentAfter, 0);
      expect(find.text('El último').hitTestable(), findsOneWidget);
      await close(tester);
    });
  });

  group('notas de voz y fotos', () {
    final png = base64Decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==');
    late List<String> calls; // lo que la app le pide al reproductor de Android
    late Map<String, http.Response> files;
    late List<String> downloads;

    Future<void> open(WidgetTester tester) async {
      calls = [];
      downloads = [];
      final messenger = tester.binding.defaultBinaryMessenger;
      const codec = StandardMethodCodec();
      messenger.setMockMethodCallHandler(const MethodChannel('xyz.luan/audioplayers.global'), (_) async => null);
      messenger.setMockMethodCallHandler(const MethodChannel('xyz.luan/audioplayers'), (call) async {
        final events = 'xyz.luan/audioplayers/events/${(call.arguments as Map)['playerId']}';
        void emit(Map<String, Object> e) =>
            messenger.handlePlatformMessage(events, codec.encodeSuccessEnvelope(e), (_) {});
        if (call.method == 'create') messenger.setMockMethodCallHandler(MethodChannel(events), (_) async => null);
        if (['setSourceBytes', 'resume', 'pause'].contains(call.method)) calls.add(call.method);
        if (call.method == 'setSourceBytes') {
          emit({'event': 'audio.onDuration', 'value': 65000});
          emit({'event': 'audio.onPrepared', 'value': true});
        }
        return call.method == 'getCurrentPosition' ? 0 : null;
      });
      Map<String, Object?> message(String id, String type, {bool hasMedia = true}) =>
          {'id': id, 'direction': 'IN', 'type': type, 'text': null, 'at': DateTime.now().toUtc().toIso8601String(), 'hasMedia': hasMedia};
      final mock = MockClient((req) async {
        if (req.url.path == '/requests/1') {
          return http.Response(
            jsonEncode({
              ...request('1', 'Ana'),
              'conversation': [message('voz', 'audio'), message('foto', 'image'), message('vieja', 'video', hasMedia: false)],
            }),
            200,
          );
        }
        final id = req.url.pathSegments[3];
        expect(req.url.path, '/requests/1/messages/$id/media');
        downloads.add(id);
        return files[id]!;
      });
      await tester.binding.setSurfaceSize(const Size(400, 1200));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      await tester.pumpWidget(MaterialApp(
        home: RequestDetailScreen(inbox: InboxController(ApiClient('http://api', client: mock), FakeConnection()), requestId: '1'),
      ));
      await tester.pumpAndSettle();
    }

    http.Response error(int status, String message) =>
        http.Response(jsonEncode({'message': message}), status, headers: {'content-type': 'application/json; charset=utf-8'});

    // pumpAndSettle no sirve mientras suena: la barra de avance se actualiza en cada cuadro.
    Future<void> settle(WidgetTester tester) async {
      for (var i = 0; i < 10; i++) {
        await tester.pump(const Duration(milliseconds: 50));
      }
    }

    testWidgets('la nota de voz se oye, se pausa y sigue sin volver a descargarla', (tester) async {
      files = {'voz': http.Response.bytes([1, 2, 3], 200)};
      await open(tester);
      expect(find.text('[video]'), findsOneWidget); // lo que no se puede abrir queda como antes

      await tester.tap(find.byTooltip('Oír nota de voz'));
      await settle(tester);
      expect(calls, ['setSourceBytes', 'resume']);
      expect(find.text('0:00 / 1:05'), findsOneWidget);

      await tester.tap(find.byTooltip('Pausar'));
      await settle(tester);
      await tester.tap(find.byTooltip('Oír nota de voz'));
      await settle(tester);
      expect(calls, ['setSourceBytes', 'resume', 'pause', 'resume']);
      expect(downloads, ['voz']);

      await tester.pumpWidget(const SizedBox()); // salir de la pantalla suelta el reproductor
      await settle(tester);
    });

    testWidgets('si el audio ya no está disponible lo dice y deja reintentar', (tester) async {
      files = {'voz': error(410, 'El archivo ya no está disponible')};
      await open(tester);
      await tester.tap(find.byTooltip('Oír nota de voz'));
      await settle(tester);
      expect(find.text('El archivo ya no está disponible'), findsOneWidget);
      expect(find.byTooltip('Oír nota de voz'), findsOneWidget);
      expect(calls, isEmpty);
    });

    testWidgets('la foto se abre a pantalla completa y se puede reintentar si falla', (tester) async {
      files = {'foto': http.Response('<html>502</html>', 502)};
      await open(tester);
      await tester.tap(find.text('Ver foto'));
      await tester.pumpAndSettle();
      expect(find.text('Error 502'), findsOneWidget);

      files = {'foto': http.Response.bytes(png, 200)};
      await tester.tap(find.text('Reintentar'));
      await tester.pumpAndSettle();
      expect(find.byType(InteractiveViewer), findsOneWidget);
    });
  });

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

  testWidgets('la administradora busca a un cliente por su celular y elimina sus datos', (tester) async {
    SharedPreferences.setMockInitialValues({'token': 't', 'userId': 'u', 'name': 'Marta', 'role': 'ADMIN'});
    final prefs = await SharedPreferences.getInstance();
    var open = true; // el primer intento choca con una solicitud abierta
    final deleted = <String>[];
    final mock = MockClient((req) async {
      http.Response json(Object body, int status) =>
          http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json; charset=utf-8'});
      if (req.url.path == '/requests') return json([], 200);
      if (req.url.path == '/clients/search') {
        expect(jsonDecode(req.body), {'phone': '3007770002'});
        return json({'id': 'c1', 'name': 'Carmen', 'totalRequests': 4}, 200);
      }
      expect(req.method, 'DELETE');
      if (open) return json({'message': 'El cliente tiene una solicitud abierta.'}, 409);
      deleted.add(req.url.path);
      return json({'ok': true}, 200);
    });
    await tester.pumpWidget(UnoMovilApp(session: Session(ApiClient('http://api', client: mock), prefs), connect: (_) => FakeConnection()));
    await tester.pumpAndSettle();
    await tester.tap(find.byType(PopupMenuButton<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Eliminar datos de un cliente'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), '300 777 0002');
    await tester.tap(find.text('Buscar'));
    await tester.pumpAndSettle();
    expect(find.text('Carmen'), findsOneWidget);

    Future<void> delete(String answer) async {
      await tester.tap(find.text('Eliminar datos'));
      await tester.pumpAndSettle();
      await tester.tap(find.text(answer));
      await tester.pumpAndSettle();
    }

    await delete('Sí, eliminar');
    expect(find.text('El cliente tiene una solicitud abierta.'), findsOneWidget);
    open = false;
    await delete('No');
    expect(deleted, isEmpty);
    await delete('Sí, eliminar');
    expect(deleted, ['/clients/c1']);
    expect(find.text('Datos eliminados.'), findsOneWidget);
    expect(find.text('Carmen'), findsNothing);
  });

  testWidgets('elimina los datos de un conductor desde su ficha', (tester) async {
    var exists = true;
    final mock = MockClient((req) async {
      if (req.method == 'DELETE') {
        expect(req.url.path, '/drivers/d1');
        exists = false;
        return http.Response('{"ok":true}', 200);
      }
      return http.Response(
        jsonEncode([
          if (exists) {'id': 'd1', 'name': 'Pedro', 'phone': '3005556666', 'active': true, 'debt': {'overdue': false, 'months': <String>[], 'amount': 0}},
        ]),
        200,
      );
    });
    await tester.binding.setSurfaceSize(const Size(360, 420));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await tester.pumpWidget(MaterialApp(home: DriversScreen(api: ApiClient('http://api', client: mock))));
    await tester.pumpAndSettle();
    await tester.tap(find.byIcon(Icons.edit));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Eliminar sus datos')); // celular pequeño: la ficha se desplaza
    await tester.pumpAndSettle();
    await tester.tap(find.text('Eliminar sus datos'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Sí, eliminar'));
    await tester.pumpAndSettle();
    expect(find.text('Pedro'), findsNothing);
    expect(find.text('Todavía no hay conductores.'), findsOneWidget);
  });
}
