import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:safer/app.dart';

void main() {
  testWidgets('home screen renders the Safer title', (tester) async {
    await tester.pumpWidget(const ProviderScope(child: SaferApp()));
    await tester.pumpAndSettle();
    expect(find.text('Safer'), findsWidgets);
    expect(find.text('Todavía no hay nada para mostrar.'), findsOneWidget);
  });
}
