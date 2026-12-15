import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'app.dart';
import 'core/format.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await initFormats();
  runApp(const ProviderScope(child: SaferApp()));
}
