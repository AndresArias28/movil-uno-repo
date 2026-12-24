import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../api/api_client.dart';

enum UserRole { admin, conductor }

/// Sesión guardada en el teléfono: el usuario no tiene que volver a entrar cada vez.
class Session extends ChangeNotifier {
  Session(this.api, this._prefs) {
    api.onSessionClosed = closed;
    final token = _prefs.getString('token');
    if (token != null) {
      api.token = token;
      userId = _prefs.getString('userId');
      name = _prefs.getString('name');
      phone = _prefs.getString('phone');
      role = _prefs.getString('role') == 'ADMIN' ? UserRole.admin : UserRole.conductor;
    }
  }

  final ApiClient api;
  final SharedPreferences _prefs;
  String? userId;
  String? name;
  String? phone;
  UserRole? role;

  /// Por qué se cerró la sesión, para mostrarlo en la pantalla de inicio.
  String? notice;

  bool get loggedIn => api.token != null;

  Future<void> login(String phone, String pin) async {
    final res = await api.login(phone.replaceAll(RegExp(r'\D'), ''), pin);
    final user = res['user'] as Map<String, dynamic>;
    api.token = res['token'] as String;
    notice = null;
    userId = user['id'] as String?;
    name = user['name'] as String?;
    this.phone = phone.replaceAll(RegExp(r'\D'), '');
    role = user['role'] == 'ADMIN' ? UserRole.admin : UserRole.conductor;
    await _prefs.setString('token', api.token!);
    await _prefs.setString('userId', userId ?? '');
    await _prefs.setString('name', name ?? '');
    await _prefs.setString('phone', this.phone ?? '');
    await _prefs.setString('role', user['role'] as String);
    notifyListeners();
  }

  /// El servidor cerró la sesión.
  void closed([String message = 'Tu sesión se cerró. Vuelve a entrar; si no puedes, comunícate con la oficina.']) {
    if (!loggedIn) return;
    notice = message;
    logout();
  }

  Future<void> logout() async {
    api.token = null;
    userId = null;
    name = null;
    phone = null;
    role = null;
    await _prefs.remove('token');
    await _prefs.remove('userId');
    await _prefs.remove('name');
    await _prefs.remove('phone');
    await _prefs.remove('role');
    notifyListeners();
  }
}
