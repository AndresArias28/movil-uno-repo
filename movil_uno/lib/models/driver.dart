/// Conductor de la cooperativa, con su mensualidad y su mora (la calcula el backend).
class Driver {
  Driver({
    required this.id,
    required this.name,
    required this.phone,
    required this.active,
    this.plate,
    this.carColor,
    this.monthlyFee,
    this.dueDay,
    this.overdueMonths = const [],
    this.debtAmount = 0,
  });

  final String id;
  final String name;
  final String phone;
  final bool active;
  final String? plate;
  final String? carColor;
  final int? monthlyFee;
  final int? dueDay;

  /// Meses sin pagar, como "2026-11".
  final List<String> overdueMonths;
  final int debtAmount;

  bool get overdue => debtAmount > 0;
  String get car => [plate, carColor].where((e) => e != null && e.isNotEmpty).join(' ');

  factory Driver.fromJson(Map<String, dynamic> j) {
    final debt = j['debt'] as Map<String, dynamic>?;
    return Driver(
      id: j['id'] as String,
      name: j['name'] as String,
      phone: j['phone'] as String,
      active: j['active'] as bool? ?? true,
      plate: j['plate'] as String?,
      carColor: j['carColor'] as String?,
      monthlyFee: (j['monthlyFee'] as num?)?.toInt(),
      dueDay: (j['dueDay'] as num?)?.toInt(),
      overdueMonths: ((debt?['months'] as List?) ?? const []).map((e) => e as String).toList(),
      debtAmount: (debt?['amount'] as num?)?.toInt() ?? 0,
    );
  }
}
