import 'package:material_ui/material_ui.dart';

import 'core/router.dart';
import 'core/theme.dart';
import 'l10n/app_localizations.dart';

class SaferApp extends StatefulWidget {
  const SaferApp({super.key});

  @override
  State<SaferApp> createState() => _SaferAppState();
}

class _SaferAppState extends State<SaferApp> {
  final _router = buildRouter();

  @override
  Widget build(BuildContext context) {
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
