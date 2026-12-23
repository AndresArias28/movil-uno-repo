import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api/api_client.dart';
import '../models/service_request.dart';
import '../state/voice_player.dart';
import 'photo_screen.dart';
import 'time_ago.dart';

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
  final _replyText = TextEditingController();
  late final _voice = VoicePlayer(_media);

  /// Archivos ya descargados, solo en memoria: se olvidan al salir de la pantalla.
  final _files = <String, Uint8List>{};

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _voice.dispose();
    super.dispose();
  }

  Future<Uint8List> _media(String messageId) async =>
      _files[messageId] ??= await widget.api.media(widget.requestId, messageId);

  Future<void> _playVoice(String messageId) async {
    try {
      await _voice.toggle(messageId);
    } on ApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  void _openPhoto(String messageId) =>
      Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => PhotoScreen(load: () => _media(messageId))));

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

  /// Le asigna el viaje a uno de los interesados. El backend avisa al conductor y al cliente.
  Future<void> _assign(DriverInfo driver) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text('¿Asignarle el viaje a ${driver.name}?'),
        content: Text('Se le avisa a ${driver.name} y al cliente le llega por WhatsApp el conductor y el móvil.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('No')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Sí, asignar')),
        ],
      ),
    );
    if (ok != true) return;
    setState(() => _busy = true);
    try {
      final r = await widget.api.assignRequest(widget.requestId, driver.id);
      widget.onChanged(r);
      await _load();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Servicio asignado a ${driver.name}')));
      }
    } on ApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _reply() async {
    final text = _replyText.text.trim();
    if (text.isEmpty) return;
    setState(() => _busy = true);
    try {
      final r = await widget.api.replyToClient(widget.requestId, text);
      widget.onChanged(r);
      _replyText.clear();
      await _load();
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
                    subtitle: Text('+${r.client.phone} · ${r.client.totalRequests} solicitud(es) en total${r.line == null ? '' : '\nEscribió a la línea ${r.line}'}'),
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
                const Divider(height: 32),
                if (r.assignedDriver != null)
                  Card(
                    color: Theme.of(context).colorScheme.primaryContainer,
                    child: ListTile(
                      leading: const Icon(Icons.local_taxi),
                      title: Text('Asignado a ${r.assignedDriver!.name}'),
                      subtitle: Text([r.assignedDriver!.car, '+${r.assignedDriver!.phone}'].where((e) => e.isNotEmpty).join(' · ')),
                      trailing: IconButton(icon: const Icon(Icons.call), onPressed: () => _call(r.assignedDriver!.phone)),
                    ),
                  )
                else ...[
                  Text('Conductores interesados (${r.interested.length})', style: Theme.of(context).textTheme.titleMedium),
                  if (r.interested.isEmpty)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 8),
                      child: Text('Todavía no se ha reportado ningún conductor.'),
                    ),
                  for (final d in r.interested)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: const Icon(Icons.person_pin_circle),
                      title: Text(d.name),
                      subtitle: Text([if (d.car.isNotEmpty) d.car, if (d.at != null) 'se reportó ${timeAgo(d.at!)}'].join(' · ')),
                      trailing: FilledButton(
                        onPressed: _busy || !isOpen(r.status) ? null : () => _assign(d),
                        child: const Text('Asignar'),
                      ),
                    ),
                ],
                const Divider(height: 32),
                Text('Conversación', style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: 8),
                for (final m in _conversation) _Bubble(
                  item: m,
                  requestLine: r.line,
                  onOpenMap: _openMap,
                  voice: _voice,
                  onPlayVoice: () => _playVoice(m.id),
                  onOpenPhoto: () => _openPhoto(m.id),
                ),
                const SizedBox(height: 12),
                Row(children: [
                  Expanded(
                    child: TextField(
                      controller: _replyText,
                      decoration: const InputDecoration(hintText: 'Escribirle al cliente', border: OutlineInputBorder()),
                      minLines: 1,
                      maxLines: 3,
                    ),
                  ),
                  IconButton(onPressed: _busy ? null : _reply, icon: const Icon(Icons.send)),
                ]),
              ],
            ),
    );
  }
}

class _Bubble extends StatelessWidget {
  const _Bubble({
    required this.item,
    required this.requestLine,
    required this.onOpenMap,
    required this.voice,
    required this.onPlayVoice,
    required this.onOpenPhoto,
  });
  final ConversationItem item;
  final String? requestLine;
  final void Function(double, double) onOpenMap;
  final VoicePlayer voice;
  final VoidCallback onPlayVoice;
  final VoidCallback onOpenPhoto;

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
            if (item.hasMedia && item.type == 'audio') _VoiceNote(id: item.id, voice: voice, onToggle: onPlayVoice),
            if (item.hasMedia && item.type == 'image')
              TextButton.icon(onPressed: onOpenPhoto, icon: const Icon(Icons.photo), label: const Text('Ver foto')),
            if (item.text != null && item.text!.isNotEmpty) Text(item.text!),
            if (!hasLoc && !item.hasMedia && (item.text == null || item.text!.isEmpty)) Text('[${item.type ?? 'mensaje'}]'),
            const SizedBox(height: 4),
            Text(
              '${DateFormat.Hm().format(item.at)}${item.incoming ? '' : item.fromPhone ? ' · desde el celular' : ' · automático'}'
              // Solo si el cliente ha usado más de una línea en esta conversación.
              '${item.line == null || item.line == requestLine ? '' : ' · ${item.line}'}',
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ],
        ),
      ),
    );
  }
}

class _VoiceNote extends StatelessWidget {
  const _VoiceNote({required this.id, required this.voice, required this.onToggle});
  final String id;
  final VoicePlayer voice;
  final VoidCallback onToggle;

  static String _clock(Duration d) => '${d.inMinutes}:${(d.inSeconds % 60).toString().padLeft(2, '0')}';

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: voice,
        builder: (context, _) {
          final current = voice.currentId == id;
          final playing = current && voice.playing;
          final total = voice.duration.inMilliseconds;
          return Row(mainAxisSize: MainAxisSize.min, children: [
            if (current && voice.loading)
              const Padding(padding: EdgeInsets.all(12), child: SizedBox.square(dimension: 24, child: CircularProgressIndicator(strokeWidth: 2)))
            else
              IconButton(
                onPressed: onToggle,
                tooltip: playing ? 'Pausar' : 'Oír nota de voz',
                icon: Icon(playing ? Icons.pause : Icons.play_arrow),
              ),
            if (current && !voice.loading && total > 0) ...[
              Expanded(
                child: Slider(
                  value: voice.position.inMilliseconds.clamp(0, total).toDouble(),
                  max: total.toDouble(),
                  onChanged: (v) => voice.seek(Duration(milliseconds: v.round())),
                ),
              ),
              Text('${_clock(voice.position)} / ${_clock(voice.duration)}'),
            ] else
              const Text('Nota de voz'),
          ]);
        },
      );
}
