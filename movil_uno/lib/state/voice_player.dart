import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/foundation.dart';

import '../api/api_client.dart';

/// Reproduce las notas de voz de una conversación, una a la vez. Vive en la pantalla y no en cada
/// burbuja: así el audio sigue sonando mientras la administradora sube a escribir la dirección.
class VoicePlayer extends ChangeNotifier {
  VoicePlayer(this._load);
  final Future<Uint8List> Function(String messageId) _load;

  AudioPlayer? _player;
  bool _disposed = false;

  /// Mensaje que está sonando, en pausa o cargando.
  String? currentId;
  bool loading = false;
  bool playing = false;
  Duration position = Duration.zero;
  Duration duration = Duration.zero;

  AudioPlayer _create() {
    final p = AudioPlayer();
    // Con `stop` el audio queda cargado al terminar y se puede volver a oír.
    p.setReleaseMode(ReleaseMode.stop);
    p.onDurationChanged.listen((d) => _update(() => duration = d));
    p.onPositionChanged.listen((d) {
      if (playing) _update(() => position = d);
    });
    p.onPlayerComplete.listen((_) => _update(() {
          playing = false;
          position = Duration.zero;
        }));
    return p;
  }

  void _update(void Function() change) {
    if (_disposed) return;
    change();
    notifyListeners();
  }

  /// Reproduce, pausa o continúa. Lanza [ApiException] con un mensaje para mostrar si no se puede.
  Future<void> toggle(String id) async {
    final player = _player ??= _create();
    if (currentId == id) {
      if (loading) return;
      final resume = !playing;
      _update(() => playing = resume);
      await (resume ? player.resume() : player.pause());
      return;
    }
    final switching = currentId != null;
    _update(() {
      currentId = id;
      loading = true;
      playing = false;
      position = duration = Duration.zero;
    });
    bool stale() => _disposed || currentId != id;
    try {
      if (switching) await player.stop();
      final bytes = await _load(id);
      if (stale()) return; // tocó otra nota o salió de la pantalla mientras cargaba
      await player.play(BytesSource(bytes));
      if (stale()) return;
      _update(() {
        loading = false;
        playing = true;
      });
    } catch (e) {
      if (stale()) return;
      _update(() {
        currentId = null;
        loading = false;
      });
      throw e is ApiException ? e : ApiException(0, 'Este celular no pudo reproducir la nota de voz.');
    }
  }

  Future<void> seek(Duration to) async {
    _update(() => position = to);
    await _player?.seek(to);
  }

  @override
  void dispose() {
    _disposed = true;
    _player?.dispose();
    super.dispose();
  }
}
