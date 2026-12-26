import 'package:flutter/material.dart';

import '../api/api_client.dart';
import '../models/admin.dart';
import 'delete_data.dart';

/// Cuentas de administrador: ver, crear, cambiar el nombre o el PIN y desactivar.
class AdminsScreen extends StatefulWidget {
  const AdminsScreen({super.key, required this.api, this.currentUserId});
  final ApiClient api;
  final String? currentUserId;

  @override
  State<AdminsScreen> createState() => _AdminsScreenState();
}

class _AdminsScreenState extends State<AdminsScreen> {
  List<Admin> _admins = [];
  bool _loading = true;
  String? _error;

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final list = await widget.api.admins();
      if (!mounted) return;
      setState(() { _admins = list; _error = null; _loading = false; });
    } on ApiException catch (e) {
      if (mounted) setState(() { _error = e.message; _loading = false; });
    }
  }

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _edit([Admin? admin]) async {
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _AdminForm(api: widget.api, admin: admin, isMe: admin != null && admin.id == widget.currentUserId),
    );
    if (saved == true && mounted) await _load();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Administradores')),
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
                  for (final a in _admins)
                    ListTile(
                      leading: Icon(Icons.admin_panel_settings, color: a.active ? null : Theme.of(context).disabledColor),
                      title: Text('${a.name}${a.id == widget.currentUserId ? ' (tú)' : ''}${a.active ? '' : ' (inactivo)'}'),
                      subtitle: Text(a.phone),
                      trailing: IconButton(tooltip: 'Editar', icon: const Icon(Icons.edit), onPressed: () => _edit(a)),
                    ),
                ],
              ),
            ),
    );
  }
}

class _AdminForm extends StatefulWidget {
  const _AdminForm({required this.api, this.admin, this.isMe = false});
  final ApiClient api;
  final Admin? admin;
  final bool isMe;

  @override
  State<_AdminForm> createState() => _AdminFormState();
}

class _AdminFormState extends State<_AdminForm> {
  late final _name = TextEditingController(text: widget.admin?.name);
  final _phone = TextEditingController();
  final _pin = TextEditingController();
  late bool _active = widget.admin?.active ?? true;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    _pin.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() { _busy = true; _error = null; });
    try {
      await widget.api.saveAdmin(id: widget.admin?.id, data: {
        'name': _name.text,
        if (widget.admin == null) 'phone': _phone.text.replaceAll(RegExp(r'\D'), ''),
        if (_pin.text.isNotEmpty) 'pin': _pin.text,
        if (widget.admin != null && !widget.isMe) 'active': _active,
      });
      // Al cambiar el PIN propio la sesión se cierra y esta hoja ya se pudo haber quitado.
      if (mounted && (ModalRoute.of(context)?.isCurrent ?? false)) Navigator.pop(context, true);
    } on ApiException catch (e) {
      if (mounted) setState(() { _error = e.message; _busy = false; });
    }
  }

  Future<void> _delete() async {
    final ok = await confirmDeleteData(
      context,
      who: widget.admin!.name,
      detail: 'Se borran su nombre y su celular, y ya no podrá entrar.',
    );
    if (!ok || !mounted) return;
    setState(() { _busy = true; _error = null; });
    try {
      await widget.api.deleteAdmin(widget.admin!.id);
      if (mounted) Navigator.pop(context, true);
    } on ApiException catch (e) {
      if (mounted) setState(() { _error = e.message; _busy = false; });
    }
  }

  @override
  Widget build(BuildContext context) {
    final isNew = widget.admin == null;
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.of(context).viewInsets.bottom + 16),
      child: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
        Text(isNew ? 'Nuevo administrador' : 'Editar administrador', style: Theme.of(context).textTheme.titleLarge),
        if (isNew) const Text('Podrá ver y asignar solicitudes, y manejar conductores, pagos y otros administradores.'),
        TextField(controller: _name, decoration: const InputDecoration(labelText: 'Nombre')),
        if (isNew)
          TextField(controller: _phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Celular (10 dígitos)')),
        TextField(
          controller: _pin,
          keyboardType: TextInputType.number,
          obscureText: true,
          decoration: InputDecoration(
            labelText: isNew ? 'PIN (4 a 8 dígitos)' : 'Nuevo PIN (opcional)',
            helperText: isNew ? null : 'Al cambiarlo se cierra ${widget.isMe ? 'tu' : 'su'} sesión.',
          ),
        ),
        if (!isNew && !widget.isMe)
          SwitchListTile(
            value: _active,
            onChanged: (v) => setState(() => _active = v),
            title: const Text('Activo'),
            subtitle: const Text('Al desactivarlo se cierra su sesión.'),
          ),
        if (_error != null) Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
        const SizedBox(height: 8),
        FilledButton(onPressed: _busy ? null : _save, child: const Text('Guardar')),
        if (!isNew && !widget.isMe)
          TextButton(
            onPressed: _busy ? null : _delete,
            style: TextButton.styleFrom(foregroundColor: Theme.of(context).colorScheme.error),
            child: const Text('Eliminar sus datos'),
          ),
      ])),
    );
  }
}
