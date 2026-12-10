import 'package:flutter/foundation.dart';
import 'package:go_router/go_router.dart';

import '../data/session_controller.dart';
import '../features/auth/company_picker_screen.dart';
import '../features/auth/sign_in_screen.dart';
import '../features/auth/splash_screen.dart';
import '../features/home/home_screen.dart';

const signInPath = '/ingresar';
const companyPath = '/empresa';
const splashPath = '/inicio';

/// Sends people where their session says: splash while it loads, sign-in when signed out, the company picker when
/// they work for several companies, home otherwise.
GoRouter buildRouter(SessionState Function() session, Listenable refresh) => GoRouter(
  initialLocation: '/',
  refreshListenable: refresh,
  redirect: (context, state) {
    final current = session();
    final at = state.matchedLocation;
    switch (current.status) {
      case SessionStatus.loading:
        return at == splashPath ? null : splashPath;
      case SessionStatus.signedOut:
        return at == signInPath ? null : signInPath;
      case SessionStatus.signedIn:
        if (current.needsCompany) return at == companyPath ? null : companyPath;
        if (at == signInPath || at == splashPath) return '/';
        return null;
    }
  },
  routes: [
    GoRoute(path: '/', builder: (context, state) => const HomeScreen()),
    GoRoute(path: splashPath, builder: (context, state) => const SplashScreen()),
    GoRoute(path: signInPath, builder: (context, state) => const SignInScreen()),
    GoRoute(path: companyPath, builder: (context, state) => const CompanyPickerScreen()),
  ],
);
