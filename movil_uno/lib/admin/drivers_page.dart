import 'package:flutter/material.dart';
import '../api.dart';
import '../models.dart';

class DriversPage extends StatefulWidget {
  const DriversPage({super.key});
  @override
  State<DriversPage> createState() => _DriversPageState();
}

class _DriversPageState extends State<DriversPage> {
  late Future<List<Driver>> data = Api.instance.drivers();
  bool debtsOnly = false;
  void reload() => setState(() => data = Api.instance.drivers());
  Future<void> edit([Driver? driver]) async {
    final name = TextEditingController(text: driver?.name),
        phone = TextEditingController(text: driver?.phone),
        password = TextEditingController(),
        movil = TextEditingController(text: driver?.movilNumber),
        plate = TextEditingController(text: driver?.plate),
        fee = TextEditingController(text: driver?.monthlyFee?.toString());
    bool active = driver?.active ?? true;
    final result = await showDialog<bool>(
      context: context,
      builder:
          (context) => StatefulBuilder(
            builder:
                (context, setDialog) => AlertDialog(
                  title: Text(
                    driver == null ? 'Nuevo conductor' : 'Editar conductor',
                  ),
                  content: SingleChildScrollView(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        TextField(
                          controller: name,
                          decoration: const InputDecoration(
                            labelText: 'Nombre',
                          ),
                        ),
                        TextField(
                          controller: phone,
                          keyboardType: TextInputType.phone,
                          decoration: const InputDecoration(
                            labelText: 'Teléfono sin +',
                          ),
                        ),
                        TextField(
                          controller: password,
                          obscureText: true,
                          decoration: InputDecoration(
                            labelText:
                                driver == null
                                    ? 'Contraseña'
                                    : 'Nueva contraseña (opcional)',
                          ),
                        ),
                        TextField(
                          controller: movil,
                          decoration: const InputDecoration(
                            labelText: 'Número de móvil',
                          ),
                        ),
                        TextField(
                          controller: plate,
                          decoration: const InputDecoration(labelText: 'Placa'),
                        ),
                        TextField(
                          controller: fee,
                          keyboardType: TextInputType.number,
                          decoration: const InputDecoration(
                            labelText: 'Mensualidad en pesos',
                          ),
                        ),
                        SwitchListTile(
                          title: const Text('Activo'),
                          value: active,
                          onChanged: (v) => setDialog(() => active = v),
                        ),
                      ],
                    ),
                  ),
                  actions: [
                    TextButton(
                      onPressed: () => Navigator.pop(context, false),
                      child: const Text('Cancelar'),
                    ),
                    FilledButton(
                      onPressed: () => Navigator.pop(context, true),
                      child: const Text('Guardar'),
                    ),
                  ],
                ),
          ),
    );
    if (result == true) {
      try {
        final body = <String, dynamic>{
          'name': name.text.trim(),
          'phone': phone.text.trim(),
          'movilNumber': movil.text.trim(),
          'plate': plate.text.trim(),
          'monthlyFee': int.tryParse(fee.text),
          'active': active,
        };
        if (password.text.isNotEmpty) body['password'] = password.text;
        await Api.instance.request(
          driver == null ? 'POST' : 'PATCH',
          driver == null ? '/drivers' : '/drivers/${driver.id}',
          body,
        );
        reload();
      } catch (e) {
        if (mounted)
          ScaffoldMessenger.of(
            context,
          ).showSnackBar(SnackBar(content: Text('$e')));
      }
    }
    name.dispose();
    phone.dispose();
    password.dispose();
    movil.dispose();
    plate.dispose();
    fee.dispose();
  }

  Future<void> pay(Driver driver) async {
    final period = TextEditingController(
      text:
          driver.dueMonths.isNotEmpty
              ? driver.dueMonths.first
              : DateTime.now().toIso8601String().substring(0, 7),
    );
    final amount = TextEditingController(text: driver.monthlyFee?.toString());
    final note = TextEditingController();
    final result = await showDialog<bool>(
      context: context,
      builder:
          (context) => AlertDialog(
            title: Text('Pago · ${driver.name}'),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: period,
                  decoration: const InputDecoration(
                    labelText: 'Período AAAA-MM',
                  ),
                ),
                TextField(
                  controller: amount,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(labelText: 'Monto'),
                ),
                TextField(
                  controller: note,
                  decoration: const InputDecoration(
                    labelText: 'Nota (opcional)',
                  ),
                ),
              ],
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context, false),
                child: const Text('Cancelar'),
              ),
              FilledButton(
                onPressed: () => Navigator.pop(context, true),
                child: const Text('Registrar'),
              ),
            ],
          ),
    );
    if (result == true) {
      try {
        await Api.instance.request('POST', '/drivers/${driver.id}/payments', {
          'period': period.text.trim(),
          'amount': int.tryParse(amount.text),
          'note': note.text.trim(),
        });
        reload();
      } catch (e) {
        if (mounted)
          ScaffoldMessenger.of(
            context,
          ).showSnackBar(SnackBar(content: Text('$e')));
      }
    }
    period.dispose();
    amount.dispose();
    note.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('Conductores'),
      actions: [
        IconButton(
          icon: const Icon(Icons.add),
          tooltip: 'Agregar conductor',
          onPressed: () => edit(),
        ),
      ],
    ),
    body: Column(
      children: [
        SwitchListTile(
          title: const Text('Solo en mora'),
          value: debtsOnly,
          onChanged: (v) => setState(() => debtsOnly = v),
        ),
        Expanded(
          child: FutureBuilder<List<Driver>>(
            future: data,
            builder: (context, snapshot) {
              if (snapshot.hasError)
                return Center(child: Text('${snapshot.error}'));
              if (!snapshot.hasData)
                return const Center(child: CircularProgressIndicator());
              final drivers =
                  snapshot.data!
                      .where((d) => !debtsOnly || d.dueAmount > 0)
                      .toList();
              if (drivers.isEmpty)
                return const Center(child: Text('Sin conductores'));
              return RefreshIndicator(
                onRefresh: () async {
                  reload();
                  await data;
                },
                child: ListView(
                  children:
                      drivers
                          .map(
                            (d) => ListTile(
                              title: Text(
                                '${d.name}${d.active ? '' : ' (inactivo)'}',
                              ),
                              subtitle: Text(
                                'Móvil ${d.movilNumber ?? '—'} · ${d.plate ?? 'Sin placa'}\nMensualidad: ${d.monthlyFee ?? 0} · ${d.dueAmount > 0 ? 'Mora ${d.dueAmount} (${d.dueMonths.join(', ')})' : 'Al día'}',
                              ),
                              isThreeLine: true,
                              onTap: () => edit(d),
                              trailing: IconButton(
                                icon: const Icon(Icons.payments),
                                tooltip: 'Registrar pago',
                                onPressed: () => pay(d),
                              ),
                            ),
                          )
                          .toList(),
                ),
              );
            },
          ),
        ),
      ],
    ),
  );
}
