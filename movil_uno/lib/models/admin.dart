/// Cuenta de administrador.
class Admin {
  Admin({required this.id, required this.name, required this.phone});

  final String id;
  final String name;
  final String phone;

  factory Admin.fromJson(Map<String, dynamic> j) =>
      Admin(id: j['id'] as String, name: j['name'] as String, phone: j['phone'] as String);
}
