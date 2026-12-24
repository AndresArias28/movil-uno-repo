import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:socket_io_client/socket_io_client.dart' as io;

import '../api/api_client.dart';
import '../models/service_request.dart';

/// Conexión en tiempo real con el backend.
abstract class RealtimeConnection {
  void on(String event, void Function(dynamic data) handler);
  void connect();
  void dispose();
}

class SocketIoConnection implements RealtimeConnection {
  SocketIoConnection(String url, String token)
      : _socket = io.io(
          url,
          io.OptionBuilder()
              .setTransports(['websocket'])
              .setAuth({'token': token})
              .enableReconnection()
              .setReconnectionDelay(1000)
              .setReconnectionDelayMax(10000)
              .disableAutoConnect()
              .build(),
        );

  final io.Socket _socket;

  @override
  void on(String event, void Function(dynamic data) handler) => _socket.on(event, handler);
  @override
  void connect() => _socket.connect();
  @override
  void dispose() => _socket.dispose();
}

/// Estado de la bandeja de la administradora: lista de solicitudes abiertas, actualizada en tiempo real.
/// Si se pierde la conexión, al reconectar vuelve a pedir la lista completa para no perder nada.
class InboxController extends ChangeNotifier {
  InboxController(this.api, this._connection, {this.onNewRequest, this.onSessionClosed});

  final ApiClient api;
  final RealtimeConnection _connection;

  /// Se llama cuando entra una solicitud nueva (para sonar o vibrar).
  final void Function(ServiceRequest)? onNewRequest;

  /// El servidor avisó que esta sesión terminó.
  final VoidCallback? onSessionClosed;

  final Map<String, ServiceRequest> _byId = {};
  bool online = false;
  bool loading = false;
  String? error;
  Timer? _ticker;
  bool _disposed = false;

  List<ServiceRequest> get requests {
    final list = _byId.values.where((r) => isOpen(r.status)).toList()
      ..sort((a, b) => b.createdAt.compareTo(a.createdAt));
    return list;
  }

  ServiceRequest? byId(String id) => _byId[id];

  int get newCount => requests.where((r) => isPending(r.status)).length;

  void start() {
    _connection.on('connect', (_) {
      online = true;
      notifyListeners();
      refresh();
    });
    _connection.on('disconnect', (_) {
      online = false;
      notifyListeners();
    });
    _connection.on('request.created', (data) {
      final r = ServiceRequest.fromJson(Map<String, dynamic>.from(data as Map));
      final isNew = !_byId.containsKey(r.id);
      _byId[r.id] = r;
      notifyListeners();
      if (isNew) onNewRequest?.call(r);
    });
    _connection.on('request.updated', (data) => upsert(ServiceRequest.fromJson(Map<String, dynamic>.from(data as Map))));
    _connection.on('session.closed', (_) => onSessionClosed?.call());
    _connection.connect();
    refresh();
    // Repinta cada 30 s para actualizar "hace X min" y las alertas de espera.
    _ticker = Timer.periodic(const Duration(seconds: 30), (_) => notifyListeners());
  }

  void upsert(ServiceRequest r) {
    _byId[r.id] = r;
    notifyListeners();
  }

  Future<void> refresh() async {
    loading = true;
    notifyListeners();
    try {
      final list = await api.listRequests();
      _byId
        ..clear()
        ..addEntries(list.map((r) => MapEntry(r.id, r)));
      error = null;
    } on ApiException catch (e) {
      error = e.message;
    } finally {
      loading = false;
      notifyListeners();
    }
  }

  /// La sesión puede cerrarse con una consulta en camino.
  @override
  void notifyListeners() {
    if (!_disposed) super.notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    _ticker?.cancel();
    _connection.dispose();
    super.dispose();
  }
}
