import 'dart:convert';
import 'dart:typed_data';

import 'package:http/http.dart' as http;

import '../models/admin.dart';
import '../models/driver.dart';
import '../models/service_request.dart';

class ApiException implements Exception {
  ApiException(this.statusCode, this.message);
  final int statusCode;
  final String message;
  bool get isUnauthorized => statusCode == 401;
  @override
  String toString() => message;
}

/// Cliente HTTP del backend. Tiempos de espera cortos para no dejar la app colgada con mala señal.
class ApiClient {
  ApiClient(this.baseUrl, {http.Client? client}) : _http = client ?? http.Client();

  final String baseUrl;
  final http.Client _http;
  String? token;

  /// El servidor ya no acepta este token: cuenta desactivada, PIN cambiado o sesión vencida.
  void Function(String message)? onSessionClosed;

  static const _timeout = Duration(seconds: 15);

  /// Más largo: el servidor trae el archivo de WhatsApp antes de responder.
  static const _mediaTimeout = Duration(seconds: 40);

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        if (token != null) 'Authorization': 'Bearer $token',
      };

  Future<dynamic> _send(String method, String path, [Object? body]) async {
    final bytes = await _fetch(method, path, body: body);
    return bytes.isEmpty ? null : jsonDecode(utf8.decode(bytes));
  }

  Future<Uint8List> _fetch(String method, String path, {Object? body, Duration timeout = _timeout}) async {
    final uri = Uri.parse('$baseUrl$path');
    final sentToken = token;
    final req = http.Request(method, uri)..headers.addAll(_headers);
    if (body != null) req.body = jsonEncode(body);
    final http.Response res;
    try {
      res = await http.Response.fromStream(await _http.send(req).timeout(timeout)).timeout(timeout);
    } catch (_) {
      throw ApiException(0, 'Sin conexión con el servidor. Revisa la señal e intenta de nuevo.');
    }
    if (res.statusCode >= 400) {
      Object? data;
      try {
        data = jsonDecode(utf8.decode(res.bodyBytes));
      } on FormatException {
        // Vacío, o una página de error del proxy: queda el mensaje genérico.
      }
      final msg = data is Map && data['message'] is String ? data['message'] as String : 'Error ${res.statusCode}';
      // Solo si el token rechazado sigue siendo el actual: una respuesta tardía no debe sacar a quien ya volvió a entrar.
      if (res.statusCode == 401 && sentToken != null && sentToken == token) onSessionClosed?.call(msg);
      throw ApiException(res.statusCode, msg);
    }
    return res.bodyBytes;
  }

  Future<Map<String, dynamic>> login(String phone, String pin) async =>
      (await _send('POST', '/auth/login', {'phone': phone, 'pin': pin})) as Map<String, dynamic>;

  Future<List<ServiceRequest>> listRequests({bool today = false}) async {
    final data = await _send('GET', '/requests${today ? '?scope=today' : ''}') as List;
    return data.map((e) => ServiceRequest.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<(ServiceRequest, List<ConversationItem>)> requestDetail(String id) async {
    final data = await _send('GET', '/requests/$id') as Map<String, dynamic>;
    final conv = (data['conversation'] as List).map((e) => ConversationItem.fromJson(e as Map<String, dynamic>)).toList();
    return (ServiceRequest.fromJson(data), conv);
  }

  /// Nota de voz o foto del cliente. No se guarda en el celular.
  Future<Uint8List> media(String requestId, String messageId) =>
      _fetch('GET', '/requests/$requestId/messages/$messageId/media', timeout: _mediaTimeout);

  Future<ServiceRequest> updateRequest(String id, {String? address, bool cancel = false}) async {
    final data = await _send('PATCH', '/requests/$id', {
      if (address != null) 'address': address,
      if (cancel) 'status': 'CANCELADA',
    });
    return ServiceRequest.fromJson(data as Map<String, dynamic>);
  }

  Future<ServiceRequest> replyToClient(String id, String text) async =>
      ServiceRequest.fromJson(await _send('POST', '/requests/$id/reply', {'text': text}) as Map<String, dynamic>);

  /// La administradora le asigna el viaje a uno de los conductores interesados.
  Future<ServiceRequest> assignRequest(String id, String driverId) async =>
      ServiceRequest.fromJson(await _send('POST', '/requests/$id/assign', {'driverId': driverId}) as Map<String, dynamic>);

  // --- Conductor ---

  Future<List<ServiceRequest>> openRequests() async {
    final data = await _send('GET', '/requests/open') as List;
    return data.map((e) => ServiceRequest.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<ServiceRequest?> myTrip() async {
    final data = await _send('GET', '/requests/mine');
    return data == null ? null : ServiceRequest.fromJson(data as Map<String, dynamic>);
  }

  Future<void> markInterest(String id) => _send('POST', '/requests/$id/interest');
  Future<void> withdrawInterest(String id) => _send('DELETE', '/requests/$id/interest');

  Future<ServiceRequest> advanceTrip(String id, {required bool finish}) async =>
      ServiceRequest.fromJson(await _send('POST', '/requests/$id/${finish ? 'finish' : 'start'}') as Map<String, dynamic>);

  // --- Conductores y mensualidades ---

  Future<List<Driver>> drivers({bool onlyOverdue = false}) async {
    final data = await _send('GET', onlyOverdue ? '/drivers/debts' : '/drivers') as List;
    return data.map((e) => Driver.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<Driver> saveDriver({String? id, required Map<String, dynamic> data}) async =>
      Driver.fromJson(await _send(id == null ? 'POST' : 'PATCH', id == null ? '/drivers' : '/drivers/$id', data) as Map<String, dynamic>);

  Future<void> registerPayment(String driverId, String period, int amount) =>
      _send('POST', '/drivers/$driverId/payments', {'period': period, 'amount': amount});

  // --- Administradores ---

  Future<List<Admin>> admins() async {
    final data = await _send('GET', '/admins') as List;
    return data.map((e) => Admin.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<Admin> saveAdmin({String? id, required Map<String, dynamic> data}) async =>
      Admin.fromJson(await _send(id == null ? 'POST' : 'PATCH', id == null ? '/admins' : '/admins/$id', data) as Map<String, dynamic>);

  // --- Eliminación de datos personales (Ley 1581) ---

  Future<({String id, String? name, int totalRequests})> findClient(String phone) async {
    final data = await _send('POST', '/clients/search', {'phone': phone}) as Map<String, dynamic>;
    return (id: data['id'] as String, name: data['name'] as String?, totalRequests: data['totalRequests'] as int);
  }

  Future<void> deleteClient(String id) => _send('DELETE', '/clients/$id');
  Future<void> deleteDriver(String id) => _send('DELETE', '/drivers/$id');
  Future<void> deleteAdmin(String id) => _send('DELETE', '/admins/$id');

  Future<void> simulateMessage({String? phone, String? name, String? text, double? latitude, double? longitude}) =>
      _send('POST', '/dev/simulate-message', {
        if (phone != null && phone.isNotEmpty) 'phone': phone,
        if (name != null && name.isNotEmpty) 'name': name,
        if (text != null && text.isNotEmpty) 'text': text,
        if (latitude != null) 'latitude': latitude,
        if (longitude != null) 'longitude': longitude,
      });
}
