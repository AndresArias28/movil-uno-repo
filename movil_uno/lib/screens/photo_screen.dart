import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

/// Foto que mandó el cliente, a pantalla completa y con zoom.
class PhotoScreen extends StatefulWidget {
  const PhotoScreen({super.key, required this.load});
  final Future<Uint8List> Function() load;

  @override
  State<PhotoScreen> createState() => _PhotoScreenState();
}

class _PhotoScreenState extends State<PhotoScreen> {
  late Future<Uint8List> _photo = widget.load();

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: Colors.black,
        appBar: AppBar(title: const Text('Foto')),
        body: Center(
          child: FutureBuilder<Uint8List>(
            future: _photo,
            builder: (context, snap) {
              if (snap.connectionState != ConnectionState.done) return const CircularProgressIndicator();
              if (snap.hasError) {
                return Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(mainAxisSize: MainAxisSize.min, children: [
                    Text('${snap.error}', textAlign: TextAlign.center, style: const TextStyle(color: Colors.white)),
                    const SizedBox(height: 16),
                    FilledButton(onPressed: () => setState(() {
                        _photo = widget.load();
                      }), child: const Text('Reintentar')),
                  ]),
                );
              }
              return InteractiveViewer(
                maxScale: 6,
                child: Image.memory(
                  snap.data!,
                  errorBuilder: (_, __, ___) => const Text('No se pudo mostrar la foto.', style: TextStyle(color: Colors.white)),
                ),
              );
            },
          ),
        ),
      );
}
