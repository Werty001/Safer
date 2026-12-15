import 'package:flutter_test/flutter_test.dart';
import 'package:safer/core/format.dart';

void main() {
  setUpAll(initFormats);

  test('dates render as dd/MM/yyyy in Buenos Aires time', () {
    expect(formatDate(DateTime.utc(2026, 12, 10, 15)), '10/12/2026');
    // 01:00 UTC on the 11th is still the 10th in Buenos Aires.
    expect(formatDate(DateTime.utc(2026, 12, 11, 1)), '10/12/2026');
    expect(formatDateTime(DateTime.utc(2026, 12, 10, 17, 5)), '10/12/2026 14:05');
  });

  test('numbers use "." for thousands and "," for decimals', () {
    expect(formatNumber(1234567.5), '1.234.567,5');
  });
}
