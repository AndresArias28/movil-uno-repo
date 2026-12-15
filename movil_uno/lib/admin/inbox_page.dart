import 'package:flutter/material.dart';
import '../api.dart';
import '../models.dart';
import 'request_page.dart';
import 'drivers_page.dart';

class InboxPage extends StatefulWidget {
  final Future<void> Function() onLogout;
  const InboxPage({super.key, required this.onLogout});
  @override
  State<InboxPage> createState() => _InboxPageState();
}

class _InboxPageState extends State<InboxPage> {
  late final Stream<List<TripRequest>> stream = Api.instance.liveRequests(
    '/requests',
  );
  String filter = 'TODAS';
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('Bandeja'),
      actions: [
        IconButton(
          tooltip: 'Conductores',
          icon: const Icon(Icons.people),
          onPressed:
              () => Navigator.push(
                context,
                MaterialPageRoute(builder: (_) => const DriversPage()),
              ),
        ),
        IconButton(
          tooltip: 'Salir',
          icon: const Icon(Icons.logout),
          onPressed: widget.onLogout,
        ),
      ],
    ),
    body: Column(
      children: [
        DropdownButton<String>(
          value: filter,
          items:
              [
                'TODAS',
                'NUEVA',
                'PUBLICADA',
                'ASIGNADA',
                'EN_CURSO',
                'FINALIZADA',
                'CANCELADA',
              ].map((s) => DropdownMenuItem(value: s, child: Text(s))).toList(),
          onChanged: (value) => setState(() => filter = value!),
        ),
        Expanded(
          child: StreamBuilder<List<TripRequest>>(
            stream: stream,
            builder: (context, snapshot) {
              if (snapshot.hasError)
                return Center(child: Text('${snapshot.error}'));
              if (!snapshot.hasData)
                return const Center(child: CircularProgressIndicator());
              final items =
                  snapshot.data!
                      .where((r) => filter == 'TODAS' || r.status == filter)
                      .toList();
              if (items.isEmpty)
                return const Center(child: Text('Sin solicitudes'));
              return ListView.builder(
                itemCount: items.length,
                itemBuilder: (context, index) {
                  final trip = items[index];
                  return ListTile(
                    title: Text(
                      trip.clientName ?? trip.clientPhone ?? 'Cliente',
                    ),
                    subtitle: Text(
                      '${trip.address ?? 'Dirección sin compartir'} · ${trip.status} · ${trip.interests.length} interesados',
                    ),
                    trailing: const Icon(Icons.chevron_right),
                    onTap:
                        () => Navigator.push(
                          context,
                          MaterialPageRoute(
                            builder: (_) => RequestPage(id: trip.id),
                          ),
                        ),
                  );
                },
              );
            },
          ),
        ),
      ],
    ),
  );
}
