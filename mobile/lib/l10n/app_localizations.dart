import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:material_ui/material_ui.dart' show GlobalMaterialLocalizations;
import 'package:intl/intl.dart' as intl;

import 'app_localizations_es.dart';

// ignore_for_file: type=lint

/// Callers can lookup localized strings with an instance of AppLocalizations
/// returned by `AppLocalizations.of(context)`.
///
/// Applications need to include `AppLocalizations.delegate()` in their app's
/// `localizationDelegates` list, and the locales they support in the app's
/// `supportedLocales` list. For example:
///
/// ```dart
/// import 'l10n/app_localizations.dart';
///
/// return MaterialApp(
///   localizationsDelegates: AppLocalizations.localizationsDelegates,
///   supportedLocales: AppLocalizations.supportedLocales,
///   home: MyApplicationHome(),
/// );
/// ```
///
/// ## Update pubspec.yaml
///
/// Please make sure to update your pubspec.yaml to include the following
/// packages:
///
/// ```yaml
/// dependencies:
///   # Internationalization support.
///   flutter_localizations:
///     sdk: flutter
///   intl: any # Use the pinned version from flutter_localizations
///
///   # Rest of dependencies
/// ```
///
/// ## iOS Applications
///
/// iOS applications define key application metadata, including supported
/// locales, in an Info.plist file that is built into the application bundle.
/// To configure the locales supported by your app, you’ll need to edit this
/// file.
///
/// First, open your project’s ios/Runner.xcworkspace Xcode workspace file.
/// Then, in the Project Navigator, open the Info.plist file under the Runner
/// project’s Runner folder.
///
/// Next, select the Information Property List item, select Add Item from the
/// Editor menu, then select Localizations from the pop-up menu.
///
/// Select and expand the newly-created Localizations item then, for each
/// locale your application supports, add a new item and select the locale
/// you wish to add from the pop-up menu in the Value field. This list should
/// be consistent with the languages listed in the AppLocalizations.supportedLocales
/// property.
abstract class AppLocalizations {
  AppLocalizations(String locale)
    : localeName = intl.Intl.canonicalizedLocale(locale.toString());

  final String localeName;

  static AppLocalizations of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations)!;
  }

  static const LocalizationsDelegate<AppLocalizations> delegate =
      _AppLocalizationsDelegate();

  /// A list of this localizations delegate along with the default localizations
  /// delegates.
  ///
  /// Returns a list of localizations delegates containing this delegate along with
  /// GlobalMaterialLocalizations.delegates.
  ///
  /// Additional delegates can be added by appending to this list in
  /// MaterialApp. This list does not have to be used at all if a custom list
  /// of delegates is preferred or required.
  static const List<LocalizationsDelegate<dynamic>> localizationsDelegates =
      <LocalizationsDelegate<dynamic>>[
        delegate,
        ...GlobalMaterialLocalizations.delegates,
      ];

  /// A list of this localizations delegate's supported locales.
  static const List<Locale> supportedLocales = <Locale>[Locale('es')];

  /// Name of the app, shown in the app bar and the task switcher.
  ///
  /// In es, this message translates to:
  /// **'Safer'**
  String get appTitle;

  /// Placeholder text on the empty home screen.
  ///
  /// In es, this message translates to:
  /// **'Todavía no hay nada para mostrar.'**
  String get homeEmpty;

  /// Heading of the sign-in screen.
  ///
  /// In es, this message translates to:
  /// **'Iniciar sesión'**
  String get signInTitle;

  /// Label of the e-mail field.
  ///
  /// In es, this message translates to:
  /// **'Correo electrónico'**
  String get signInEmail;

  /// Label of the password field.
  ///
  /// In es, this message translates to:
  /// **'Contraseña'**
  String get signInPassword;

  /// Label of the second-factor code field.
  ///
  /// In es, this message translates to:
  /// **'Código de verificación'**
  String get signInCode;

  /// Help under the second-factor code field.
  ///
  /// In es, this message translates to:
  /// **'Seis dígitos de tu aplicación de autenticación, o un código de recuperación.'**
  String get signInCodeHelp;

  /// Sign-in button.
  ///
  /// In es, this message translates to:
  /// **'Ingresar'**
  String get signInSubmit;

  /// Shown when sign-in fails because the phone is offline.
  ///
  /// In es, this message translates to:
  /// **'No hay conexión. Conectate para iniciar sesión.'**
  String get signInOffline;

  /// Sign-out button.
  ///
  /// In es, this message translates to:
  /// **'Cerrar sesión'**
  String get signOut;

  /// Title of the company picker.
  ///
  /// In es, this message translates to:
  /// **'Elegí una empresa'**
  String get companyPickerTitle;

  /// Help text of the company picker.
  ///
  /// In es, this message translates to:
  /// **'Tenés acceso a más de una empresa. Elegí con cuál querés trabajar.'**
  String get companyPickerHelp;

  /// Greeting on the home screen.
  ///
  /// In es, this message translates to:
  /// **'Hola, {name}'**
  String homeGreeting(String name);

  /// Company and role of the person on the home screen.
  ///
  /// In es, this message translates to:
  /// **'{company} · {role}'**
  String homeCompany(String company, String role);

  /// Shown when the person has no company.
  ///
  /// In es, this message translates to:
  /// **'Todavía no tenés acceso a ninguna empresa. Pedile a un administrador que te invite.'**
  String get homeNoCompany;

  /// Shown when the app opened offline.
  ///
  /// In es, this message translates to:
  /// **'Sin conexión: trabajás con la última sesión guardada.'**
  String get homeOffline;

  /// Button that returns to the company picker.
  ///
  /// In es, this message translates to:
  /// **'Cambiar de empresa'**
  String get homeSwitchCompany;
}

class _AppLocalizationsDelegate
    extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  Future<AppLocalizations> load(Locale locale) {
    return SynchronousFuture<AppLocalizations>(lookupAppLocalizations(locale));
  }

  @override
  bool isSupported(Locale locale) =>
      <String>['es'].contains(locale.languageCode);

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}

AppLocalizations lookupAppLocalizations(Locale locale) {
  // Lookup logic when only language code is specified.
  switch (locale.languageCode) {
    case 'es':
      return AppLocalizationsEs();
  }

  throw FlutterError(
    'AppLocalizations.delegate failed to load unsupported locale "$locale". This is likely '
    'an issue with the localizations generation tool. Please file an issue '
    'on GitHub with a reproducible sample app and the gen-l10n configuration '
    'that was used.',
  );
}
