import 'package:flutter/material.dart';

import '../api/api_client.dart';

/// Pide confirmación antes de eliminar los datos de alguien. No se puede deshacer.
Future<bool> confirmDeleteData(BuildContext context, {required String who, required String detail}) async =>
    await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text('¿Eliminar los datos de $who?'),
        content: Text('$detail\n\nNo se puede deshacer.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('No')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Theme.of(c).colorScheme.error, foregroundColor: Theme.of(c).colorScheme.onError),
            onPressed: () => Navigator.pop(c, true),
            child: const Text('Sí, eliminar'),
          ),
        ],
      ),
    ) ??
    false;

/// Eliminar los datos de un cliente que lo pidió (Ley 1581): se busca por su celular.
class DeleteClientScreen extends StatefulWidget {
  const DeleteClientScreen({super.key, required this.api});
  final ApiClient api;

  @override
  State<DeleteClientScreen> createState() => _DeleteClientScreenState();
}

class _DeleteClientScreenState extends State<DeleteClientScreen> {
  final _phone = TextEditingController();
  ({String id, String? name, int totalRequests})? _found;
  bool _busy = false;
  String? _message;

  @override
  void dispose() {
    _phone.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function() action) async {
    setState(() { _busy = true; _message = null; });
    try {
      await action();
    } on ApiException catch (e) {
      _message = e.message;
    }
    if (mounted) setState(() => _busy = false);
  }

  Future<void> _search() => _run(() async {
        _found = null;
        _found = await widget.api.findClient(_phone.text.replaceAll(RegExp(r'\D'), ''));
      });

  Future<void> _delete() async {
    final client = _found!;
    final ok = await confirmDeleteData(
      context,
      who: client.name ?? 'este cliente',
      detail: 'Se borran su celular, sus mensajes, sus ubicaciones y sus ${client.totalRequests} solicitud(es).',
    );
    if (!ok || !mounted) return;
    await _run(() async {
      await widget.api.deleteClient(client.id);
      _found = null;
      _phone.clear();
      _message = 'Datos eliminados.';
    });
  }

  @override
  Widget build(BuildContext context) {
    final client = _found;
    return Scaffold(
      appBar: AppBar(title: const Text('Eliminar datos de un cliente')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          const Text('Antes de eliminar, confirma con una llamada que el celular es de quien lo pide.'),
          const SizedBox(height: 16),
          TextField(
            controller: _phone,
            keyboardType: TextInputType.phone,
            decoration: const InputDecoration(labelText: 'Celular del cliente', border: OutlineInputBorder()),
            // Con otro número escrito, el resultado anterior ya no corresponde.
            onChanged: (_) => setState(() => _found = null),
          ),
          const SizedBox(height: 12),
          FilledButton(onPressed: _busy ? null : _search, child: const Text('Buscar')),
          if (_message != null) Padding(padding: const EdgeInsets.only(top: 16), child: Text(_message!)),
          if (client != null)
            Card(
              margin: const EdgeInsets.only(top: 16),
              child: ListTile(
                leading: const Icon(Icons.person),
                title: Text(client.name ?? 'Sin nombre'),
                subtitle: Text('${client.totalRequests} solicitud(es) en total'),
                trailing: TextButton(onPressed: _busy ? null : _delete, child: const Text('Eliminar datos')),
              ),
            ),
        ],
      ),
    );
  }
}
