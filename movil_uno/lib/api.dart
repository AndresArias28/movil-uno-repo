import 'dart:async';
import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'models.dart';

class Api {
  Api._();
  static final instance = Api._();
  static const baseUrl = String.fromEnvironment('API_BASE_URL');
  final storage = const FlutterSecureStorage();
  String? token;
  AppUser? user;

  Uri uri(String path) {
    if (baseUrl.isEmpty)
      throw Exception('Configure API_BASE_URL al compilar la app');
    return Uri.parse('$baseUrl$path');
  }

  Future<dynamic> request(
    String method,
    String path, [
    Map<String, dynamic>? body,
  ]) async {
    final client = http.Client();
    try {
      final req = http.Request(method, uri(path));
      req.headers['Accept'] = 'application/json';
      if (token != null) req.headers['Authorization'] = 'Bearer $token';
      if (body != null) {
        req.headers['Content-Type'] = 'application/json';
        req.body = jsonEncode(body);
      }
      final response = await client.send(req).then(http.Response.fromStream);
      final data = response.body.isEmpty ? null : jsonDecode(response.body);
      if (response.statusCode >= 400)
        throw Exception(
          data is Map
              ? data['message']?.toString() ?? 'Error ${response.statusCode}'
              : 'Error ${response.statusCode}',
        );
      return data;
    } finally {
      client.close();
    }
  }

  Future<AppUser?> restore() async {
    token = await storage.read(key: 'token');
    if (token == null) return null;
    try {
      return user = AppUser(
        Map<String, dynamic>.from(await request('GET', '/auth/me')),
      );
    } catch (_) {
      await logout();
      return null;
    }
  }

  Future<AppUser> login(String phone, String password) async {
    final data = await request('POST', '/auth/login', {
      'phone': phone,
      'password': password,
    });
    token = data['token'];
    await storage.write(key: 'token', value: token);
    return user = AppUser(Map<String, dynamic>.from(data['user']));
  }

  Future<void> logout() async {
    token = null;
    user = null;
    await storage.delete(key: 'token');
  }

  Stream<void> events() async* {
    while (token != null) {
      final client = http.Client();
      try {
        final req = http.Request('GET', uri('/events'));
        req.headers['Authorization'] = 'Bearer $token';
        req.headers['Accept'] = 'text/event-stream';
        final response = await client.send(req);
        if (response.statusCode != 200)
          throw Exception('SSE ${response.statusCode}');
        yield null;
        await for (final line in response.stream
            .transform(utf8.decoder)
            .transform(const LineSplitter())) {
          if (line.startsWith('data:') && !line.contains('heartbeat'))
            yield null;
        }
      } catch (_) {
      } finally {
        client.close();
      }
      if (token != null) await Future<void>.delayed(const Duration(seconds: 3));
    }
  }

  Stream<List<TripRequest>> liveRequests(String path) async* {
    Future<List<TripRequest>> load() async =>
        (await request('GET', path) as List)
            .map((e) => TripRequest(Map<String, dynamic>.from(e)))
            .toList();
    yield await load();
    await for (final _ in events()) {
      try {
        yield await load();
      } catch (_) {}
    }
  }

  Future<TripRequest> detail(String id) async => TripRequest(
    Map<String, dynamic>.from(await request('GET', '/requests/$id')),
  );
  Future<List<Driver>> drivers() async =>
      (await request('GET', '/drivers') as List)
          .map((e) => Driver(Map<String, dynamic>.from(e)))
          .toList();
}
