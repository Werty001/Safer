import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'api_client.dart';
import 'providers.dart';
import 'session_models.dart';
import 'token_store.dart';

enum SessionStatus { loading, signedOut, signedIn }

class SessionState {
  const SessionState({
    required this.status,
    this.me,
    this.companyId,
    this.offline = false,
  });

  final SessionStatus status;
  final Me? me;

  /// The company the person is working in. Null until they pick one when they have several.
  final String? companyId;

  /// The app opened without a connection and runs on the last known session.
  final bool offline;

  Membership? get membership {
    for (final m in me?.memberships ?? const <Membership>[]) {
      if (m.companyId == companyId) return m;
    }
    return null;
  }

  bool get needsCompany =>
      status == SessionStatus.signedIn &&
      companyId == null &&
      (me?.memberships.length ?? 0) > 1;
}

/// Sign-in, the session that survives restarts, and refresh. The refresh token lives in secure storage; the access
/// token only in memory. The last known profile is stored too, so the app opens without a connection.
class SessionController extends Notifier<SessionState> {
  late final ApiClient _api = ref.read(apiClientProvider);
  late final TokenStore _store = ref.read(tokenStoreProvider);
  String? _refreshToken;
  Future<bool>? _refreshing;

  @override
  SessionState build() {
    _api.refreshSession = _refresh;
    Future.microtask(restore);
    return const SessionState(status: SessionStatus.loading);
  }

  Future<void> restore() async {
    final stored = await _store.read();
    if (stored == null) {
      state = const SessionState(status: SessionStatus.signedOut);
      return;
    }
    _refreshToken = stored.refreshToken;
    try {
      await _doRefresh();
    } on OfflineException {
      final me = stored.me;
      if (me == null) {
        state = const SessionState(status: SessionStatus.signedOut);
      } else {
        _applyCompany(stored.companyId, me);
        state = SessionState(
          status: SessionStatus.signedIn,
          me: me,
          companyId: _api.companyId,
          offline: true,
        );
      }
    }
  }

  /// Throws [ApiException] (code `INVALID_CREDENTIALS`, `TWO_FACTOR_REQUIRED`, `TWO_FACTOR_INVALID`) or
  /// [OfflineException].
  Future<void> signIn(
    String email,
    String password, {
    String? code,
  }) async {
    final isRecovery = code != null && RegExp(r'^[a-z0-9]{5}-[a-z0-9]{5}$', caseSensitive: false).hasMatch(code.trim());
    final json = await _api.post('/v1/auth/login', {
      'email': email.trim(),
      'password': password,
      'client': 'app',
      if (code != null && code.trim().isNotEmpty)
        (isRecovery ? 'recovery_code' : 'totp_code'): code.trim(),
    });
    await _accept(json, null);
  }

  Future<void> selectCompany(String companyId) async {
    final me = state.me;
    if (me == null) return;
    _applyCompany(companyId, me);
    state = SessionState(
      status: SessionStatus.signedIn,
      me: me,
      companyId: _api.companyId,
    );
    if (_refreshToken != null) {
      await _store.write(
        StoredSession(refreshToken: _refreshToken!, me: me, companyId: _api.companyId),
      );
    }
  }

  Future<void> signOut() async {
    final token = _refreshToken;
    _forget();
    state = const SessionState(status: SessionStatus.signedOut);
    await _store.clear();
    if (token != null) {
      try {
        await _api.post('/v1/auth/logout', {
          'client': 'app',
          'refresh_token': token,
        });
      } on Object {
        // Offline: the token expires on its own and the phone no longer holds it.
      }
    }
  }

  Future<bool> _refresh() => _refreshing ??= _doRefresh().whenComplete(
    () => _refreshing = null,
  );

  /// Trades the refresh token for a new session. False when the API refuses it (the person is signed out).
  /// Throws [OfflineException] when there is no connection.
  Future<bool> _doRefresh() async {
    final token = _refreshToken;
    if (token == null) {
      _signedOutLocally();
      return false;
    }
    try {
      final json = await _api.post('/v1/auth/refresh', {
        'client': 'app',
        'refresh_token': token,
      });
      await _accept(json, state.companyId ?? (await _store.read())?.companyId);
      return true;
    } on ApiException catch (e) {
      if (e.status == 401 || e.status == 403) {
        await _store.clear();
        _forget();
        _signedOutLocally();
        return false;
      }
      rethrow;
    }
  }

  Future<void> _accept(Map<String, dynamic> json, String? preferredCompany) async {
    _api.accessToken = json['access_token'] as String;
    _refreshToken = json['refresh_token'] as String;
    final me = Me.fromJson(json);
    _applyCompany(preferredCompany, me);
    await _store.write(
      StoredSession(refreshToken: _refreshToken!, me: me, companyId: _api.companyId),
    );
    state = SessionState(
      status: SessionStatus.signedIn,
      me: me,
      companyId: _api.companyId,
    );
  }

  /// Uses [wanted] when the person still has access to it, else the only company they have, else none yet.
  void _applyCompany(String? wanted, Me me) {
    final ids = me.memberships.map((m) => m.companyId).toList();
    _api.companyId = ids.contains(wanted)
        ? wanted
        : ids.length == 1
        ? ids.single
        : null;
  }

  void _forget() {
    _refreshToken = null;
    _api.accessToken = null;
    _api.companyId = null;
  }

  void _signedOutLocally() {
    state = const SessionState(status: SessionStatus.signedOut);
  }
}

final sessionProvider = NotifierProvider<SessionController, SessionState>(
  SessionController.new,
);
