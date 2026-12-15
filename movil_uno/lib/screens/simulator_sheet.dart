import 'package:flutter/material.dart';

import '../api/api_client.dart';

/// Hoja para crear una solicitud de prueba sin WhatsApp (solo si el backend tiene ENABLE_SIMULATOR=true).
Future<void> showSimulatorSheet(BuildContext context, ApiClient api) {
  final phone = TextEditingController(text: '573000000000');
  final name = TextEditingController(text: 'Cliente de prueba');
  final text = TextEditingController(text: 'Necesito un carro');
  var withLocation = false;
  return showModalBottomSheet(
    context: context,
    isScrollControlled: true,
    builder: (context) => StatefulBuilder(
      builder: (context, setState) => Padding(
        padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.of(context).viewInsets.bottom + 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Simular mensaje de WhatsApp', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 12),
            TextField(controller: phone, decoration: const InputDecoration(labelText: 'Teléfono del cliente'), keyboardType: TextInputType.phone),
            TextField(controller: name, decoration: const InputDecoration(labelText: 'Nombre')),
            TextField(controller: text, decoration: const InputDecoration(labelText: 'Mensaje')),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Enviar ubicación (Parque Caldas)'),
              value: withLocation,
              onChanged: (v) => setState(() => withLocation = v),
            ),
            FilledButton(
              onPressed: () async {
                final messenger = ScaffoldMessenger.of(context);
                final nav = Navigator.of(context);
                try {
                  await api.simulateMessage(
                    phone: phone.text,
                    name: name.text,
                    text: withLocation ? null : text.text,
                    latitude: withLocation ? 2.4419 : null,
                    longitude: withLocation ? -76.6063 : null,
                  );
                  nav.pop();
                } on ApiException catch (e) {
                  messenger.showSnackBar(SnackBar(content: Text(e.statusCode == 404 ? 'El simulador está apagado en el servidor' : e.message)));
                }
              },
              child: const Text('Enviar'),
            ),
          ],
        ),
      ),
    ),
  );
}
