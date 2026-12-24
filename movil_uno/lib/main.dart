import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api/api_client.dart';
import 'config.dart';
import 'screens/driver_screen.dart';
import 'screens/inbox_screen.dart';
import 'screens/login_screen.dart';
import 'state/inbox_controller.dart';
import 'state/session.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await initializeDateFormatting('es_CO');
  final prefs = await SharedPreferences.getInstance();
  final session = Session(ApiClient(apiUrl), prefs);
  runApp(UnoMovilApp(session: session, connect: (token) => SocketIoConnection(apiUrl, token)));
}

class UnoMovilApp extends StatelessWidget {
  const UnoMovilApp({super.key, required this.session, required this.connect});
  final Session session;
  final RealtimeConnection Function(String token) connect;

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Uno-Móvil',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFFF5B800))),
      home: ListenableBuilder(
        listenable: session,
        builder: (context, _) {
          if (!session.loggedIn) return LoginScreen(session: session);
          if (session.role == UserRole.admin) {
            return _AdminHome(key: ValueKey(session.api.token), session: session, connect: connect);
          }
          return DriverScreen(
            key: ValueKey(session.api.token),
            session: session,
            connection: connect(session.api.token!),
          );
        },
      ),
    );
  }
}

/// Crea la bandeja y su conexión en tiempo real mientras la administradora está dentro.
class _AdminHome extends StatefulWidget {
  const _AdminHome({super.key, required this.session, required this.connect});
  final Session session;
  final RealtimeConnection Function(String token) connect;

  @override
  State<_AdminHome> createState() => _AdminHomeState();
}

class _AdminHomeState extends State<_AdminHome> {
  late final InboxController inbox;

  @override
  void initState() {
    super.initState();
    inbox = InboxController(
      widget.session.api,
      widget.connect(widget.session.api.token!),
      onNewRequest: (_) {
        HapticFeedback.heavyImpact();
        SystemSound.play(SystemSoundType.alert);
      },
      onSessionClosed: widget.session.closed,
    )..start();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final s = widget.session;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Bienvenido administrador ${s.name ?? ''} · ${s.phone ?? ''}'.trim())),
      );
    });
  }

  @override
  void dispose() {
    inbox.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => InboxScreen(session: widget.session, inbox: inbox);
}
