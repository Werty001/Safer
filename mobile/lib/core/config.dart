/// Build-time settings. Pass with `--dart-define=API_BASE_URL=https://...`.
class AppConfig {
  const AppConfig._();

  /// The Android emulator reaches the host machine at 10.0.2.2; the iOS simulator at localhost.
  static const apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://localhost:4000',
  );
}
