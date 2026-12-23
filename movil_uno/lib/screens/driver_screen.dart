import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api/api_client.dart';
import '../models/service_request.dart';
import '../state/inbox_controller.dart';
import '../state/session.dart';
import 'time_ago.dart';

/// Pantalla del conductor: los viajes publicados y el que tiene a su cargo.
/// Se refresca sola con los avisos del backend; si la conexión se cae, al volver recarga todo.
class DriverScreen extends StatefulWidget {
  const DriverScreen({super.key, required this.session, required this.connection});
  final Session session;
  final RealtimeConnection connection;

  @override
  State<DriverScreen> createState() => _DriverScreenState();
}

class _DriverScreenState extends State<DriverScreen> {
  List<ServiceRequest> _open = [];
  ServiceRequest? _trip;
  String? _error;
  bool _loading = true;
  bool _busy = false;

  ApiClient get _api => widget.session.api;

  @override
  void initState() {
    super.initState();
    for (final event in ['request.published', 'request.taken', 'request.assigned', 'request.cancelled', 'request.updated']) {
      widget.connection.on(event, (_) => _load());
    }
    widget.connection.on('session.closed', (_) => widget.session.closed());
    widget.connection.on('connect', (_) => _load());
    widget.connection.connect();
    _load();
  }

  @override
  void dispose() {
    widget.connection.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final trip = await _api.myTrip();
      final open = await _api.openRequests();
      if (!mounted) return;
      setState(() {
        _trip = trip;
        _open = open;
        _error = null;
        _loading = false;
      });
    } on ApiException catch (e) {
      if (mounted) setState(() { _error = e.message; _loading = false; });
    }
  }

  /// Envuelve una acción: bloquea los botones, muestra el error y recarga.
  Future<void> _act(Future<void> Function() action, {String? done}) async {
    setState(() => _busy = true);
    try {
      await action();
      await _load();
      if (mounted && done != null) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(done)));
      }
    } on ApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _openMap(double lat, double lng) =>
      launchUrl(Uri.parse('geo:$lat,$lng?q=$lat,$lng'), mode: LaunchMode.externalApplication);

  @override
  Widget build(BuildContext context) {
    final trip = _trip;
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.session.name ?? 'Conductor'),
        actions: [IconButton(onPressed: widget.session.logout, icon: const Icon(Icons.logout))],
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  if (_error != null) Card(color: Theme.of(context).colorScheme.errorContainer, child: ListTile(title: Text(_error!))),
                  if (trip != null) ...[
                    Text('Tu viaje', style: Theme.of(context).textTheme.titleLarge),
                    Card(
                      color: Theme.of(context).colorScheme.primaryContainer,
                      child: Column(children: [
                        ListTile(
                          title: Text(trip.client.name ?? 'Cliente'),
                          subtitle: Text(trip.preview),
                          trailing: IconButton(
                            icon: const Icon(Icons.call),
                            onPressed: () => launchUrl(Uri.parse('tel:+${trip.client.phone}')),
                          ),
                        ),
                        if (trip.hasLocation)
                          TextButton.icon(
                            onPressed: () => _openMap(trip.latitude!, trip.longitude!),
                            icon: const Icon(Icons.map),
                            label: const Text('Ver en el mapa'),
                          ),
                        Padding(
                          padding: const EdgeInsets.all(8),
                          child: trip.status == RequestStatus.asignada
                              ? FilledButton(
                                  onPressed: _busy ? null : () => _act(() => _api.advanceTrip(trip.id, finish: false), done: 'Viaje iniciado'),
                                  child: const Text('Voy en camino'),
                                )
                              : FilledButton(
                                  onPressed: _busy ? null : () => _act(() => _api.advanceTrip(trip.id, finish: true), done: 'Viaje terminado'),
                                  child: const Text('Terminé el viaje'),
                                ),
                        ),
                      ]),
                    ),
                    const Divider(height: 32),
                  ],
                  Text('Viajes disponibles', style: Theme.of(context).textTheme.titleLarge),
                  if (_open.isEmpty)
                    const Padding(padding: EdgeInsets.symmetric(vertical: 24), child: Center(child: Text('No hay viajes por ahora.'))),
                  for (final r in _open) _OpenTrip(
                    request: r,
                    driverId: widget.session.userId,
                    busy: _busy || trip != null,
                    onInterest: () => _act(() => _api.markInterest(r.id), done: 'Te reportaste para este viaje'),
                    onWithdraw: () => _act(() => _api.withdrawInterest(r.id)),
                    onMap: _openMap,
                  ),
                ],
              ),
      ),
    );
  }
}

class _OpenTrip extends StatelessWidget {
  const _OpenTrip({
    required this.request,
    required this.driverId,
    required this.busy,
    required this.onInterest,
    required this.onWithdraw,
    required this.onMap,
  });

  final ServiceRequest request;
  final String? driverId;
  final bool busy;
  final VoidCallback onInterest;
  final VoidCallback onWithdraw;
  final void Function(double, double) onMap;

  @override
  Widget build(BuildContext context) {
    final mine = request.interested.any((d) => d.id == driverId);
    return Card(
      child: Column(children: [
        ListTile(
          title: Text(request.preview),
          subtitle: Text('${timeAgo(request.createdAt)} · ${request.interested.length} interesado(s)'),
        ),
        Row(mainAxisAlignment: MainAxisAlignment.end, children: [
          if (request.hasLocation)
            TextButton.icon(
              onPressed: () => onMap(request.latitude!, request.longitude!),
              icon: const Icon(Icons.map),
              label: const Text('Mapa'),
            ),
          Padding(
            padding: const EdgeInsets.all(8),
            child: mine
                ? OutlinedButton(onPressed: busy ? null : onWithdraw, child: const Text('Ya no puedo'))
                : FilledButton(onPressed: busy ? null : onInterest, child: const Text('Me interesa')),
          ),
        ]),
      ]),
    );
  }
}
