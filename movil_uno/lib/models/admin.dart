/// Cuenta de administrador.
class Admin {
  Admin({required this.id, required this.name, required this.phone, required this.active});

  final String id;
  final String name;
  final String phone;
  final bool active;

  factory Admin.fromJson(Map<String, dynamic> j) =>
      Admin(
        id: j['id'] as String,
        name: j['name'] as String,
        phone: j['phone'] as String,
        active: j['active'] as bool? ?? true,
      );
}
