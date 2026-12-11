import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api/api_client.dart';
import '../models/service_request.dart';

class RequestDetailScreen extends StatefulWidget {
  const RequestDetailScreen({super.key, required this.api, required this.requestId, required this.onChanged});
  final ApiClient api;
  final String requestId;
  final void Function(ServiceRequest) onChanged;

  @override
  State<RequestDetailScreen> createState() => _RequestDetailScreenState();
}

class _RequestDetailScreenState extends State<RequestDetailScreen> {
  ServiceRequest? _request;
  List<ConversationItem> _conversation = [];
  String? _error;
  bool _busy = false;
  final _address = TextEditingController();

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final (r, conv) = await widget.api.requestDetail(widget.requestId);
      setState(() {
        _request = r;
        _conversation = conv;
        _address.text = r.address ?? '';
        _error = null;
      });
    } on ApiException catch (e) {
      setState(() => _error = e.message);
    }
  }

  Future<void> _save({bool cancel = false}) async {
    setState(() => _busy = true);
    try {
      final r = await widget.api.updateRequest(widget.requestId, address: _address.text, cancel: cancel);
      widget.onChanged(r);
      if (!mounted) return;
      if (cancel) {
        Navigator.of(context).pop();
      } else {
        setState(() => _request = r);
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Dirección guardada')));
      }
    } on ApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _confirmCancel() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('¿Cancelar esta solicitud?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('No')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Sí, cancelar')),
        ],
      ),
    );
    if (ok == true) await _save(cancel: true);
  }

  void _openMap(double lat, double lng) =>
      launchUrl(Uri.parse('geo:$lat,$lng?q=$lat,$lng'), mode: LaunchMode.externalApplication);

  void _call(String phone) => launchUrl(Uri.parse('tel:+$phone'));

  @override
  Widget build(BuildContext context) {
    final r = _request;
    return Scaffold(
      appBar: AppBar(title: Text(r?.client.name ?? 'Solicitud')),
      body: r == null
          ? Center(child: _error == null ? const CircularProgressIndicator() : Text(_error!))
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Card(
                  child: ListTile(
                    leading: const Icon(Icons.person),
                    title: Text(r.client.name ?? 'Sin nombre'),
                    subtitle: Text('+${r.client.phone} · ${r.client.totalRequests} solicitud(es) en total'),
                    trailing: IconButton(icon: const Icon(Icons.call), onPressed: () => _call(r.client.phone)),
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _address,
                  decoration: const InputDecoration(labelText: 'Dirección del servicio', border: OutlineInputBorder()),
                  maxLines: 2,
                  minLines: 1,
                ),
                if (r.hasLocation)
                  Align(
                    alignment: Alignment.centerLeft,
                    child: TextButton.icon(
                      onPressed: () => _openMap(r.latitude!, r.longitude!),
                      icon: const Icon(Icons.map),
                      label: const Text('Ver ubicación en el mapa'),
                    ),
                  ),
                const SizedBox(height: 8),
                Row(children: [
                  Expanded(
                    child: FilledButton(onPressed: _busy ? null : () => _save(), child: const Text('Guardar dirección')),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: OutlinedButton(onPressed: _busy || !isOpen(r.status) ? null : _confirmCancel, child: const Text('Cancelar')),
                  ),
                ]),
                const SizedBox(height: 8),
                Text('La asignación de conductor llega en la siguiente entrega.',
                    style: Theme.of(context).textTheme.bodySmall),
                const Divider(height: 32),
                Text('Conversación', style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: 8),
                for (final m in _conversation) _Bubble(item: m, onOpenMap: _openMap),
              ],
            ),
    );
  }
}

class _Bubble extends StatelessWidget {
  const _Bubble({required this.item, required this.onOpenMap});
  final ConversationItem item;
  final void Function(double, double) onOpenMap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final hasLoc = item.latitude != null && item.longitude != null;
    return Align(
      alignment: item.incoming ? Alignment.centerLeft : Alignment.centerRight,
      child: Container(
        margin: const EdgeInsets.symmetric(vertical: 4),
        padding: const EdgeInsets.all(10),
        constraints: const BoxConstraints(maxWidth: 300),
        decoration: BoxDecoration(
          color: item.incoming ? scheme.surfaceContainerHighest : scheme.primaryContainer,
          borderRadius: BorderRadius.circular(12),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (hasLoc)
              InkWell(
                onTap: () => onOpenMap(item.latitude!, item.longitude!),
                child: const Row(mainAxisSize: MainAxisSize.min, children: [Icon(Icons.location_on, size: 18), Text(' Ubicación')]),
              ),
            if (item.text != null && item.text!.isNotEmpty) Text(item.text!),
            if (!hasLoc && (item.text == null || item.text!.isEmpty)) Text('[${item.type ?? 'mensaje'}]'),
            const SizedBox(height: 4),
            Text(
              '${DateFormat.Hm().format(item.at)}${item.incoming ? '' : item.fromPhone ? ' · desde el celular' : ' · automático'}',
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ],
        ),
      ),
    );
  }
}
