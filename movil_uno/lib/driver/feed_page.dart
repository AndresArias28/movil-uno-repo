import 'package:flutter/material.dart';
import '../api.dart';
import '../models.dart';
import 'trip_page.dart';

class FeedPage extends StatefulWidget {
  final Future<void> Function() onLogout;
  const FeedPage({super.key, required this.onLogout});
  @override
  State<FeedPage> createState() => _FeedPageState();
}

class _FeedPageState extends State<FeedPage> {
  late Stream<List<TripRequest>> feed = Api.instance.liveRequests(
    '/requests/open',
  );
  void refresh() =>
      setState(() => feed = Api.instance.liveRequests('/requests/open'));
  Future<void> interest(TripRequest trip, bool withdraw) async {
    try {
      await Api.instance.request(
        withdraw ? 'DELETE' : 'POST',
        '/requests/${trip.id}/interest',
      );
      refresh();
    } catch (e) {
      if (mounted)
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('Solicitudes publicadas'),
      actions: [
        IconButton(
          tooltip: 'Mi viaje',
          icon: const Icon(Icons.local_taxi),
          onPressed:
              () => Navigator.push(
                context,
                MaterialPageRoute(builder: (_) => const TripPage()),
              ),
        ),
        IconButton(
          tooltip: 'Salir',
          icon: const Icon(Icons.logout),
          onPressed: widget.onLogout,
        ),
      ],
    ),
    body: StreamBuilder<List<TripRequest>>(
      stream: feed,
      builder: (context, snapshot) {
        if (snapshot.hasError) return Center(child: Text('${snapshot.error}'));
        if (!snapshot.hasData)
          return const Center(child: CircularProgressIndicator());
        if (snapshot.data!.isEmpty)
          return const Center(child: Text('No hay solicitudes disponibles'));
        return ListView(
          children:
              snapshot.data!.map((trip) {
                final interested = trip.interests.any(
                  (i) => i.driverId == Api.instance.user?.id,
                );
                return Card(
                  child: ListTile(
                    title: Text(trip.address ?? 'Dirección no compartida'),
                    subtitle: Text(
                      '${trip.createdAt}\n${interested ? 'Te reportaste interesado' : 'Disponible'}',
                    ),
                    isThreeLine: true,
                    trailing: FilledButton(
                      onPressed: () => interest(trip, interested),
                      child: Text(
                        interested ? 'Retirar interés' : 'Me interesa',
                      ),
                    ),
                  ),
                );
              }).toList(),
        );
      },
    ),
  );
}
