import 'package:material_ui/material_ui.dart';

/// Placeholder theme until the brand is defined: deep green for safety.
ThemeData buildTheme(Brightness brightness) => ThemeData(
  colorScheme: ColorScheme.fromSeed(
    seedColor: const Color(0xFF1B7F5A),
    brightness: brightness,
  ),
  useMaterial3: true,
);
