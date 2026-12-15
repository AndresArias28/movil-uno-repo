import 'package:flutter_test/flutter_test.dart';
import 'package:movil_uno/models.dart';

void main() {
  test('interpreta una solicitud publicada y sus intereses', () {
    final trip = TripRequest({
      'id': 'r1', 'status': 'PUBLICADA', 'createdAt': '2026-12-11T10:00:00Z',
      'address': 'Parque Caldas', 'latitude': 2.44, 'longitude': -76.61,
      'client': {'profileName': 'Ana', 'phone': '573001234567'},
      'interests': [{'driverId': 'd1', 'createdAt': '2026-12-11T10:01:00Z', 'driver': {'name': 'Luis'}}],
    });
    expect(trip.address, 'Parque Caldas');
    expect(trip.clientName, 'Ana');
    expect(trip.interests.single.name, 'Luis');
  });
}
