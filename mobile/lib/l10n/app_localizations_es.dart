// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for Spanish Castilian (`es`).
class AppLocalizationsEs extends AppLocalizations {
  AppLocalizationsEs([String locale = 'es']) : super(locale);

  @override
  String get appTitle => 'Safer';

  @override
  String get homeEmpty => 'Todavía no hay nada para mostrar.';

  @override
  String get signInTitle => 'Iniciar sesión';

  @override
  String get signInEmail => 'Correo electrónico';

  @override
  String get signInPassword => 'Contraseña';

  @override
  String get signInCode => 'Código de verificación';

  @override
  String get signInCodeHelp =>
      'Seis dígitos de tu aplicación de autenticación, o un código de recuperación.';

  @override
  String get signInSubmit => 'Ingresar';

  @override
  String get signInOffline => 'No hay conexión. Conectate para iniciar sesión.';

  @override
  String get signOut => 'Cerrar sesión';

  @override
  String get companyPickerTitle => 'Elegí una empresa';

  @override
  String get companyPickerHelp =>
      'Tenés acceso a más de una empresa. Elegí con cuál querés trabajar.';

  @override
  String homeGreeting(String name) {
    return 'Hola, $name';
  }

  @override
  String homeCompany(String company, String role) {
    return '$company · $role';
  }

  @override
  String get homeNoCompany =>
      'Todavía no tenés acceso a ninguna empresa. Pedile a un administrador que te invite.';

  @override
  String get homeOffline =>
      'Sin conexión: trabajás con la última sesión guardada.';

  @override
  String get homeSwitchCompany => 'Cambiar de empresa';
}
