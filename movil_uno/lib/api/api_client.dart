import 'dart:convert';

import 'package:http/http.dart' as http;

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

  static const _timeout = Duration(seconds: 15);

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        if (token != null) 'Authorization': 'Bearer $token',
      };

  Future<dynamic> _send(String method, String path, [Object? body]) async {
    final uri = Uri.parse('$baseUrl$path');
    final req = http.Request(method, uri)..headers.addAll(_headers);
    if (body != null) req.body = jsonEncode(body);
    final http.Response res;
    try {
      res = await http.Response.fromStream(await _http.send(req).timeout(_timeout));
    } catch (_) {
      throw ApiException(0, 'Sin conexión con el servidor. Revisa la señal e intenta de nuevo.');
    }
    final data = res.body.isEmpty ? null : jsonDecode(utf8.decode(res.bodyBytes));
    if (res.statusCode >= 400) {
      final msg = data is Map && data['message'] is String ? data['message'] as String : 'Error ${res.statusCode}';
      throw ApiException(res.statusCode, msg);
    }
    return data;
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

  Future<ServiceRequest> updateRequest(String id, {String? address, bool cancel = false}) async {
    final data = await _send('PATCH', '/requests/$id', {
      if (address != null) 'address': address,
      if (cancel) 'status': 'CANCELADA',
    });
    return ServiceRequest.fromJson(data as Map<String, dynamic>);
  }

  Future<void> simulateMessage({String? phone, String? name, String? text, double? latitude, double? longitude}) =>
      _send('POST', '/dev/simulate-message', {
        if (phone != null && phone.isNotEmpty) 'phone': phone,
        if (name != null && name.isNotEmpty) 'name': name,
        if (text != null && text.isNotEmpty) 'text': text,
        if (latitude != null) 'latitude': latitude,
        if (longitude != null) 'longitude': longitude,
      });
}
