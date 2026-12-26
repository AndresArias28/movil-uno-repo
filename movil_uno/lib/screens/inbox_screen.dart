import 'package:flutter/material.dart';

import '../models/service_request.dart';
import '../state/inbox_controller.dart';
import '../state/session.dart';
import 'admins_screen.dart';
import 'delete_data.dart';
import 'drivers_screen.dart';
import 'request_detail_screen.dart';
import 'simulator_sheet.dart';
import 'time_ago.dart';

/// Minutos sin atender tras los cuales una solicitud nueva se marca en rojo.
const waitAlertMinutes = 3;

class InboxScreen extends StatelessWidget {
  const InboxScreen({super.key, required this.session, required this.inbox});
  final Session session;
  final InboxController inbox;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: inbox,
      builder: (context, _) {
        final items = inbox.requests;
        return Scaffold(
          appBar: AppBar(
            title: Text('Solicitudes (${items.length})'),
            actions: [
              _OnlineDot(online: inbox.online),
              PopupMenuButton<String>(
                onSelected: (v) {
                  if (v == 'sim') showSimulatorSheet(context, inbox.api);
                  if (v == 'drivers') {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => DriversScreen(api: inbox.api)));
                  }
                  if (v == 'admins') {
                    Navigator.of(context).push(MaterialPageRoute(
                      builder: (_) => AdminsScreen(api: inbox.api, currentUserId: session.userId),
                    ));
                  }
                  if (v == 'delete') {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => DeleteClientScreen(api: inbox.api)));
                  }
                  if (v == 'logout') session.logout();
                },
                itemBuilder: (_) => const [
                  PopupMenuItem(value: 'drivers', child: Text('Conductores y mensualidades')),
                  PopupMenuItem(value: 'admins', child: Text('Administradores')),
                  PopupMenuItem(value: 'delete', child: Text('Eliminar datos de un cliente')),
                  PopupMenuItem(value: 'sim', child: Text('Simular mensaje de prueba')),
                  PopupMenuItem(value: 'logout', child: Text('Cerrar sesión')),
                ],
              ),
            ],
          ),
          body: Column(
            children: [
              if (!inbox.online)
                const MaterialBanner(
                  content: Text('Sin conexión en tiempo real. Reintentando…'),
                  leading: Icon(Icons.wifi_off),
                  actions: [SizedBox.shrink()],
                ),
              if (inbox.error != null)
                MaterialBanner(
                  content: Text(inbox.error!),
                  leading: const Icon(Icons.error_outline),
                  actions: [TextButton(onPressed: inbox.refresh, child: const Text('Reintentar'))],
                ),
              Expanded(
                child: RefreshIndicator(
                  onRefresh: inbox.refresh,
                  child: items.isEmpty
                      ? ListView(children: [
                          const SizedBox(height: 120),
                          Center(child: Text(inbox.loading ? 'Cargando…' : 'No hay solicitudes abiertas')),
                        ])
                      : ListView.separated(
                          itemCount: items.length,
                          separatorBuilder: (_, __) => const Divider(height: 1),
                          itemBuilder: (context, i) => _RequestTile(
                            request: items[i],
                            onTap: () => Navigator.of(context).push(MaterialPageRoute(
                              builder: (_) => RequestDetailScreen(inbox: inbox, requestId: items[i].id),
                            )),
                          ),
                        ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

class _OnlineDot extends StatelessWidget {
  const _OnlineDot({required this.online});
  final bool online;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8),
        child: Tooltip(
          message: online ? 'En línea' : 'Sin conexión',
          child: Icon(Icons.circle, size: 12, color: online ? Colors.green : Colors.red),
        ),
      );
}

class _RequestTile extends StatelessWidget {
  const _RequestTile({required this.request, required this.onTap});
  final ServiceRequest request;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final r = request;
    final waiting = isPending(r.status) &&
        DateTime.now().difference(r.createdAt).inMinutes >= waitAlertMinutes;
    final scheme = Theme.of(context).colorScheme;
    return ListTile(
      onTap: onTap,
      tileColor: waiting ? scheme.errorContainer : null,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      leading: CircleAvatar(
        backgroundColor: isPending(r.status) ? scheme.primary : scheme.surfaceContainerHighest,
        foregroundColor: isPending(r.status) ? scheme.onPrimary : scheme.onSurface,
        child: Icon(r.hasLocation ? Icons.location_on : Icons.chat_bubble),
      ),
      title: Row(
        children: [
          Expanded(
            child: Text(r.client.name ?? r.client.phone, maxLines: 1, overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontWeight: FontWeight.w600)),
          ),
          if (r.client.isFrequent)
            Padding(
              padding: const EdgeInsets.only(left: 6),
              child: Chip(
                label: Text('Frecuente · ${r.client.totalRequests}'),
                visualDensity: VisualDensity.compact,
                padding: EdgeInsets.zero,
              ),
            ),
        ],
      ),
      subtitle: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(r.preview, maxLines: 2, overflow: TextOverflow.ellipsis),
          const SizedBox(height: 2),
          Text(
            '${statusLabel(r.status)} · ${timeAgo(r.createdAt)}${r.line == null ? '' : ' · ${r.line}'}${r.answeredFromPhone ? ' · respondida desde el celular' : ''}',
            style: Theme.of(context).textTheme.bodySmall,
          ),
          if (isPending(r.status)) _InterestedCount(count: r.interested.length),
        ],
      ),
    );
  }
}

/// Cuántos conductores se reportaron para una solicitud que sigue sin asignar.
class _InterestedCount extends StatelessWidget {
  const _InterestedCount({required this.count});
  final int count;

  @override
  Widget build(BuildContext context) {
    final style = Theme.of(context).textTheme.bodySmall;
    if (count == 0) {
      return Padding(padding: const EdgeInsets.only(top: 4), child: Text('Sin reportes', style: style));
    }
    return Container(
      margin: const EdgeInsets.only(top: 4),
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(color: Colors.green.shade800, borderRadius: BorderRadius.circular(12)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.local_taxi, size: 14, color: Colors.white),
          const SizedBox(width: 4),
          Flexible(
            child: Text(
              count == 1 ? '1 conductor reportado' : '$count conductores reportados',
              style: style?.copyWith(color: Colors.white, fontWeight: FontWeight.w600),
            ),
          ),
        ],
      ),
    );
  }
}
