import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'core/router.dart';
import 'core/theme.dart';
import 'data/session_controller.dart';
import 'l10n/app_localizations.dart';

class SaferApp extends ConsumerStatefulWidget {
  const SaferApp({super.key});

  @override
  ConsumerState<SaferApp> createState() => _SaferAppState();
}

class _SaferAppState extends ConsumerState<SaferApp> {
  final _refresh = ValueNotifier<int>(0);
  late final GoRouter _router = buildRouter(() => ref.read(sessionProvider), _refresh);

  @override
  void dispose() {
    _refresh.dispose();
    _router.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    // The router asks again where to go whenever the session changes.
    ref.listen(sessionProvider, (_, _) => _refresh.value++);
    return MaterialApp.router(
      onGenerateTitle: (context) => AppLocalizations.of(context).appTitle,
      routerConfig: _router,
      theme: buildTheme(Brightness.light),
      darkTheme: buildTheme(Brightness.dark),
      // Spanish only for the MVP (ADR 0001). Argentine formats come from the es-AR locale.
      locale: const Locale('es', 'AR'),
      supportedLocales: const [Locale('es')],
      localizationsDelegates: const [
        AppLocalizations.delegate,
        // material_ui has its own MaterialLocalizations type; Flutter's delegates do not provide it.
        ...GlobalMaterialLocalizations.delegates,
      ],
    );
  }
}
