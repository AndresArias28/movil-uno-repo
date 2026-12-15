import 'dart:async';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../api.dart';
import '../models.dart';

class RequestPage extends StatefulWidget {
  final String id;
  const RequestPage({super.key, required this.id});
  @override
  State<RequestPage> createState() => _RequestPageState();
}

class _RequestPageState extends State<RequestPage> {
  TripRequest? trip;
  String? error;
  final reply = TextEditingController();
  StreamSubscription<void>? subscription;
  @override
  void initState() {
    super.initState();
    refresh();
    subscription = Api.instance.events().listen((_) => refresh());
  }

  @override
  void dispose() {
    subscription?.cancel();
    reply.dispose();
    super.dispose();
  }

  Future<void> refresh() async {
    try {
      final value = await Api.instance.detail(widget.id);
      if (mounted)
        setState(() {
          trip = value;
          error = null;
        });
    } catch (e) {
      if (mounted) setState(() => error = '$e');
    }
  }

  Future<void> action(Future<dynamic> Function() run) async {
    try {
      await run();
      await refresh();
    } catch (e) {
      if (mounted)
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  Future<void> maps() async {
    final t = trip!;
    final query =
        t.latitude != null && t.longitude != null
            ? '${t.latitude},${t.longitude}'
            : t.address;
    if (query != null)
      await launchUrl(
        Uri.parse(
          'https://www.google.com/maps/search/?api=1&query=${Uri.encodeComponent(query)}',
        ),
        mode: LaunchMode.externalApplication,
      );
  }

  @override
  Widget build(BuildContext context) {
    final t = trip;
    final history =
        t == null
            ? <Map<String, dynamic>>[]
            : <Map<String, dynamic>>[
              ...t.messages.map(
                (m) => {
                  'text': m['text'],
                  'time': m['receivedAt'],
                  'source': 'Cliente',
                },
              ),
              ...t.outbound.map(
                (m) => {
                  'text': m['text'],
                  'time': m['sentAt'],
                  'source': m['source'],
                },
              ),
            ];
    history.sort(
      (a, b) =>
          (a['time'] ?? '').toString().compareTo((b['time'] ?? '').toString()),
    );
    return Scaffold(
      appBar: AppBar(title: const Text('Solicitud')),
      body:
          error != null && t == null
              ? Center(child: Text(error!))
              : t == null
              ? const Center(child: CircularProgressIndicator())
              : ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Text(
                    '${t.clientName ?? 'Cliente'} · ${t.clientPhone ?? ''}',
                    style: Theme.of(context).textTheme.titleLarge,
                  ),
                  Text('Estado: ${t.status}'),
                  Text('Dirección: ${t.address ?? 'No compartida'}'),
                  if (t.address != null || t.latitude != null)
                    TextButton.icon(
                      onPressed: maps,
                      icon: const Icon(Icons.map),
                      label: const Text('Abrir en Google Maps'),
                    ),
                  const Divider(),
                  Text(
                    'Mensajes',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  ...history.map(
                    (m) => ListTile(
                      title: Text((m['text'] ?? '[${m['source']}]').toString()),
                      subtitle: Text('${m['source']} · ${m['time']}'),
                    ),
                  ),
                  TextField(
                    controller: reply,
                    decoration: const InputDecoration(
                      labelText: 'Responder al cliente',
                    ),
                  ),
                  FilledButton(
                    onPressed:
                        () => action(() async {
                          await Api.instance.request(
                            'POST',
                            '/requests/${t.id}/reply',
                            {'text': reply.text},
                          );
                          reply.clear();
                        }),
                    child: const Text('Enviar por WhatsApp'),
                  ),
                  const Divider(),
                  Text(
                    'Conductores interesados',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  if (t.interests.isEmpty) const Text('Ninguno todavía'),
                  ...t.interests.map(
                    (interest) => ListTile(
                      title: Text(interest.name),
                      subtitle: Text(interest.createdAt),
                      trailing:
                          t.status == 'PUBLICADA'
                              ? FilledButton(
                                onPressed:
                                    () => action(
                                      () => Api.instance.request(
                                        'POST',
                                        '/requests/${t.id}/assign',
                                        {'driverId': interest.driverId},
                                      ),
                                    ),
                                child: const Text('Asignar'),
                              )
                              : null,
                    ),
                  ),
                  if (t.status == 'NUEVA' || t.status == 'CANCELADA')
                    OutlinedButton(
                      onPressed:
                          () => action(
                            () => Api.instance.request(
                              'POST',
                              '/requests/${t.id}/publish',
                            ),
                          ),
                      child: const Text('Publicar'),
                    ),
                  if ([
                    'NUEVA',
                    'PUBLICADA',
                    'ASIGNADA',
                    'EN_CURSO',
                  ].contains(t.status))
                    OutlinedButton(
                      onPressed:
                          () => action(
                            () => Api.instance.request(
                              'PATCH',
                              '/requests/${t.id}/status',
                              {'status': 'CANCELADA'},
                            ),
                          ),
                      child: const Text('Cancelar solicitud'),
                    ),
                ],
              ),
    );
  }
}
