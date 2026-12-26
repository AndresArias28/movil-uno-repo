import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../api/api_client.dart';
import '../models/driver.dart';
import 'delete_data.dart';

final _money = NumberFormat.currency(locale: 'es_CO', symbol: r'$', decimalDigits: 0);

/// Conductores de la cooperativa: datos, mensualidad y quién está en mora (fase 3).
class DriversScreen extends StatefulWidget {
  const DriversScreen({super.key, required this.api});
  final ApiClient api;

  @override
  State<DriversScreen> createState() => _DriversScreenState();
}

class _DriversScreenState extends State<DriversScreen> {
  List<Driver> _drivers = [];
  bool _onlyOverdue = false;
  bool _loading = true;
  String? _error;

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final list = await widget.api.drivers(onlyOverdue: _onlyOverdue);
      if (!mounted) return;
      setState(() { _drivers = list; _error = null; _loading = false; });
    } on ApiException catch (e) {
      if (mounted) setState(() { _error = e.message; _loading = false; });
    }
  }

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _edit([Driver? driver]) async {
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _DriverForm(api: widget.api, driver: driver),
    );
    if (saved == true) await _load();
  }

  Future<void> _registerPayment(Driver driver) async {
    final paid = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _PaymentForm(api: widget.api, driver: driver),
    );
    if (paid == true) await _load();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Conductores'),
        actions: [
          IconButton(
            tooltip: _onlyOverdue ? 'Ver todos' : 'Ver solo los que deben',
            icon: Icon(_onlyOverdue ? Icons.filter_alt_off : Icons.filter_alt),
            onPressed: () { setState(() => _onlyOverdue = !_onlyOverdue); _load(); },
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _edit(),
        icon: const Icon(Icons.person_add),
        label: const Text('Nuevo'),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                children: [
                  if (_error != null) ListTile(title: Text(_error!)),
                  if (_drivers.isEmpty)
                    Padding(
                      padding: const EdgeInsets.all(32),
                      child: Center(child: Text(_onlyOverdue ? 'Nadie está en mora.' : 'Todavía no hay conductores.')),
                    ),
                  for (final d in _drivers)
                    ListTile(
                      leading: Icon(Icons.local_taxi, color: d.active ? null : Theme.of(context).disabledColor),
                      title: Text('${d.name}${d.active ? '' : ' (inactivo)'}'),
                      subtitle: Text([
                        if (d.car.isNotEmpty) d.car,
                        '+${d.phone}',
                        if (d.overdue) 'debe ${_money.format(d.debtAmount)} (${d.overdueMonths.join(', ')})' else 'al día',
                      ].join(' · ')),
                      isThreeLine: d.overdue,
                      trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                        if (d.monthlyFee != null)
                          IconButton(
                            tooltip: 'Registrar pago',
                            icon: const Icon(Icons.payments),
                            onPressed: () => _registerPayment(d),
                          ),
                        IconButton(icon: const Icon(Icons.edit), onPressed: () => _edit(d)),
                      ]),
                    ),
                ],
              ),
            ),
    );
  }
}

class _DriverForm extends StatefulWidget {
  const _DriverForm({required this.api, this.driver});
  final ApiClient api;
  final Driver? driver;

  @override
  State<_DriverForm> createState() => _DriverFormState();
}

class _DriverFormState extends State<_DriverForm> {
  late final _name = TextEditingController(text: widget.driver?.name);
  late final _phone = TextEditingController(text: widget.driver?.phone);
  late final _plate = TextEditingController(text: widget.driver?.plate);
  late final _color = TextEditingController(text: widget.driver?.carColor);
  late final _fee = TextEditingController(text: widget.driver?.monthlyFee?.toString());
  late final _dueDay = TextEditingController(text: widget.driver?.dueDay?.toString());
  final _pin = TextEditingController();
  late bool _active = widget.driver?.active ?? true;
  bool _busy = false;
  String? _error;

  Future<void> _save() async {
    setState(() { _busy = true; _error = null; });
    try {
      await widget.api.saveDriver(id: widget.driver?.id, data: {
        'name': _name.text,
        'phone': _phone.text.replaceAll(RegExp(r'\D'), ''),
        if (_pin.text.isNotEmpty) 'pin': _pin.text,
        'plate': _plate.text,
        'carColor': _color.text,
        'monthlyFee': int.tryParse(_fee.text),
        'dueDay': int.tryParse(_dueDay.text),
        'active': _active,
      });
      if (mounted) Navigator.pop(context, true);
    } on ApiException catch (e) {
      setState(() { _error = e.message; _busy = false; });
    }
  }

  Future<void> _delete() async {
    final ok = await confirmDeleteData(
      context,
      who: widget.driver!.name,
      detail: 'Se borran su nombre, celular, placa y color, y ya no podrá entrar. Los viajes y los pagos registrados quedan sin su nombre.',
    );
    if (!ok || !mounted) return;
    setState(() { _busy = true; _error = null; });
    try {
      await widget.api.deleteDriver(widget.driver!.id);
      if (mounted) Navigator.pop(context, true);
    } on ApiException catch (e) {
      if (mounted) setState(() { _error = e.message; _busy = false; });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.of(context).viewInsets.bottom + 16),
      child: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
        Text(widget.driver == null ? 'Nuevo conductor' : 'Editar conductor', style: Theme.of(context).textTheme.titleLarge),
        TextField(controller: _name, decoration: const InputDecoration(labelText: 'Nombre')),
        TextField(controller: _phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Celular (10 dígitos)')),
        TextField(
          controller: _pin,
          keyboardType: TextInputType.number,
          obscureText: true,
          decoration: InputDecoration(labelText: widget.driver == null ? 'PIN (4 a 8 dígitos)' : 'Nuevo PIN (opcional)', helperText: widget.driver == null ? null : 'Al cambiarlo se cierra su sesión.'),
        ),
        Row(children: [
          Expanded(child: TextField(controller: _plate, decoration: const InputDecoration(labelText: 'Placa'))),
          const SizedBox(width: 12),
          Expanded(child: TextField(controller: _color, decoration: const InputDecoration(labelText: 'Color'))),
        ]),
        Row(children: [
          Expanded(child: TextField(controller: _fee, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Mensualidad'))),
          const SizedBox(width: 12),
          Expanded(child: TextField(controller: _dueDay, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Día de pago (1-28)'))),
        ]),
        SwitchListTile(value: _active, onChanged: (v) => setState(() => _active = v), title: const Text('Activo'), subtitle: const Text('Al desactivarlo se cierra su sesión.')),
        if (_error != null) Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
        const SizedBox(height: 8),
        FilledButton(onPressed: _busy ? null : _save, child: const Text('Guardar')),
        if (widget.driver != null)
          TextButton(
            onPressed: _busy ? null : _delete,
            style: TextButton.styleFrom(foregroundColor: Theme.of(context).colorScheme.error),
            child: const Text('Eliminar sus datos'),
          ),
      ])),
    );
  }
}

class _PaymentForm extends StatefulWidget {
  const _PaymentForm({required this.api, required this.driver});
  final ApiClient api;
  final Driver driver;

  @override
  State<_PaymentForm> createState() => _PaymentFormState();
}

class _PaymentFormState extends State<_PaymentForm> {
  late final _period = TextEditingController(
    text: widget.driver.overdueMonths.isNotEmpty ? widget.driver.overdueMonths.first : DateTime.now().toIso8601String().substring(0, 7),
  );
  late final _amount = TextEditingController(text: widget.driver.monthlyFee?.toString());
  bool _busy = false;
  String? _error;

  Future<void> _save() async {
    setState(() { _busy = true; _error = null; });
    try {
      await widget.api.registerPayment(widget.driver.id, _period.text.trim(), int.tryParse(_amount.text) ?? 0);
      if (mounted) Navigator.pop(context, true);
    } on ApiException catch (e) {
      setState(() { _error = e.message; _busy = false; });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.of(context).viewInsets.bottom + 16),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        Text('Pago de ${widget.driver.name}', style: Theme.of(context).textTheme.titleLarge),
        TextField(controller: _period, decoration: const InputDecoration(labelText: 'Mes (AAAA-MM)')),
        TextField(controller: _amount, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Monto')),
        if (_error != null) Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
        const SizedBox(height: 8),
        FilledButton(onPressed: _busy ? null : _save, child: const Text('Registrar')),
      ]),
    );
  }
}
