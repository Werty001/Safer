import 'package:intl/intl.dart';
import 'package:intl/date_symbol_data_local.dart';

/// Argentine formats (SF-006): `10/12/2026`, 24 h time, `.` for thousands and `,` for decimals,
/// Buenos Aires time zone (UTC-3, no daylight saving).
const appLocaleTag = 'es_AR';

/// Offset of America/Argentina/Buenos_Aires. Argentina has no daylight saving time.
const _buenosAiresOffset = Duration(hours: -3);

/// Loads the date symbols of [appLocaleTag]. Call once before runApp (and in tests that format dates).
Future<void> initFormats() => initializeDateFormatting(appLocaleTag);

DateTime _inBuenosAires(DateTime value) =>
    value.toUtc().add(_buenosAiresOffset);

/// `10/12/2026`. A [DateTime] is shown on its Buenos Aires calendar day.
String formatDate(DateTime value) =>
    DateFormat('dd/MM/yyyy', appLocaleTag).format(_inBuenosAires(value));

/// `10/12/2026 14:05`.
String formatDateTime(DateTime value) =>
    DateFormat('dd/MM/yyyy HH:mm', appLocaleTag).format(_inBuenosAires(value));

/// `1.234,5`.
String formatNumber(num value) => NumberFormat.decimalPattern(appLocaleTag).format(value);
