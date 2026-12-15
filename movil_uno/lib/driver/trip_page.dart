import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../api.dart';
import '../models.dart';

class TripPage extends StatefulWidget {
  const TripPage({super.key});
  @override
  State<TripPage> createState() => _TripPageState();
}

class _TripPageState extends State<TripPage> {
  late Stream<List<TripRequest>> trips = Api.instance.liveRequests(
    '/requests/mine',
  );
  void refresh() =>
      setState(() => trips = Api.instance.liveRequests('/requests/mine'));
  Future<void> action(TripRequest trip, String verb) async {
    try {
      await Api.instance.request('POST', '/requests/${trip.id}/$verb');
      refresh();
    } catch (e) {
      if (mounted)
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  Future<void> maps(TripRequest trip) async {
    final query =
        trip.latitude != null && trip.longitude != null
            ? '${trip.latitude},${trip.longitude}'
            : trip.address;
    if (query != null)
      await launchUrl(
        Uri.parse(
          'https://www.google.com/maps/search/?api=1&query=${Uri.encodeComponent(query)}',
        ),
        mode: LaunchMode.externalApplication,
      );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Mi viaje')),
    body: StreamBuilder<List<TripRequest>>(
      stream: trips,
      builder: (context, snapshot) {
        if (snapshot.hasError) return Center(child: Text('${snapshot.error}'));
        if (!snapshot.hasData)
          return const Center(child: CircularProgressIndicator());
        if (snapshot.data!.isEmpty)
          return const Center(child: Text('No tienes un viaje asignado'));
        return ListView(
          padding: const EdgeInsets.all(16),
          children:
              snapshot.data!
                  .map(
                    (trip) => Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Servicio asignado',
                              style: Theme.of(context).textTheme.titleLarge,
                            ),
                            Text(
                              '${trip.clientName ?? 'Cliente'} · ${trip.clientPhone ?? ''}',
                            ),
                            Text(trip.address ?? 'Dirección no compartida'),
                            Text('Estado: ${trip.status}'),
                            if (trip.address != null || trip.latitude != null)
                              TextButton.icon(
                                onPressed: () => maps(trip),
                                icon: const Icon(Icons.map),
                                label: const Text('Abrir en Google Maps'),
                              ),
                            if (trip.status == 'ASIGNADA')
                              FilledButton(
                                onPressed: () => action(trip, 'start'),
                                child: const Text('Iniciar viaje'),
                              ),
                            if (trip.status == 'EN_CURSO')
                              FilledButton(
                                onPressed: () => action(trip, 'finish'),
                                child: const Text('Finalizar viaje'),
                              ),
                          ],
                        ),
                      ),
                    ),
                  )
                  .toList(),
        );
      },
    ),
  );
}
