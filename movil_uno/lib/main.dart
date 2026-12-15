import 'package:flutter/material.dart';
import 'api.dart';
import 'models.dart';
import 'login_page.dart';
import 'admin/inbox_page.dart';
import 'driver/feed_page.dart';

void main() => runApp(const UnoMovilApp());

class UnoMovilApp extends StatefulWidget {
  const UnoMovilApp({super.key});
  @override
  State<UnoMovilApp> createState() => _UnoMovilAppState();
}

class _UnoMovilAppState extends State<UnoMovilApp> {
  AppUser? user;
  bool loading = true;
  @override
  void initState() {
    super.initState();
    Api.instance.restore().then((value) {
      if (mounted)
        setState(() {
          user = value;
          loading = false;
        });
    });
  }

  Future<void> logout() async {
    await Api.instance.logout();
    if (mounted) setState(() => user = null);
  }

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'Uno-Móvil',
    theme: ThemeData(
      colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xff125b50)),
      useMaterial3: true,
    ),
    home:
        loading
            ? const Scaffold(body: Center(child: CircularProgressIndicator()))
            : user == null
            ? LoginPage(onLogin: (value) => setState(() => user = value))
            : user!.role == 'ADMIN'
            ? InboxPage(onLogout: logout)
            : FeedPage(onLogout: logout),
  );
}
