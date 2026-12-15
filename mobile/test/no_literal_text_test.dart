import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// SF-006: user-visible text lives in lib/l10n/*.arb. A literal string in `Text('…')` is a bug.
/// `Text(l10n.x)`, `Text(variable)` and `Text('$interpolated')` are fine.
void main() {
  test('lib/ has no Text widget with a literal string', () {
    final literal = RegExp(r'''\bText\(\s*(?:const\s+)?(['"])(?!\$)[^'"]*[A-Za-zÁ-ú]''');
    final offenders = <String>[];
    for (final file in Directory('lib').listSync(recursive: true).whereType<File>()) {
      if (!file.path.endsWith('.dart') || file.path.contains('/l10n/')) continue;
      final lines = file.readAsLinesSync();
      for (var i = 0; i < lines.length; i++) {
        if (literal.hasMatch(lines[i])) offenders.add('${file.path}:${i + 1}: ${lines[i].trim()}');
      }
    }
    expect(offenders, isEmpty, reason: 'Move these strings to lib/l10n/app_es.arb:\n${offenders.join('\n')}');
  });

  test('the scanner catches a literal string', () {
    final literal = RegExp(r'''\bText\(\s*(?:const\s+)?(['"])(?!\$)[^'"]*[A-Za-zÁ-ú]''');
    expect(literal.hasMatch("child: Text('Hola')"), isTrue);
    expect(literal.hasMatch('child: const Text("Hola")'), isTrue);
    expect(literal.hasMatch('child: Text(l10n.appTitle)'), isFalse);
  });
}
