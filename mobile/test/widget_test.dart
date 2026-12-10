import 'dart:convert';
import 'dart:io';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:safer/app.dart';
import 'package:safer/data/api_client.dart';
import 'package:safer/data/providers.dart';
import 'package:safer/data/session_models.dart';
import 'package:safer/data/token_store.dart';

Map<String, dynamic> _session({
  List<Map<String, dynamic>>? memberships,
  String refresh = 'refresh-1',
}) => {
  'access_token': 'access-for-$refresh',
  'refresh_token': refresh,
  'expires_in': 3600,
  'user': {
    'id': 'u1',
    'email': 'ana@example.org',
    'display_name': 'Ana Pérez',
    'locale': 'es-AR',
    'platform_admin': false,
  },
  'two_factor': {'enabled': false, 'required': false},
  'memberships':
      memberships ??
      [
        {
          'company_id': 'c1',
          'company_name': 'Empresa Uno',
          'tenant_id': 't1',
          'role_id': 'auditor',
          'role_name': 'Auditor',
          'permissions': ['audits.run'],
        },
      ],
};

Map<String, dynamic> _membership(String id, String name) => {
  'company_id': id,
  'company_name': name,
  'tenant_id': 't1',
  'role_id': 'viewer',
  'role_name': 'Consulta',
  'permissions': <String>[],
};

http.Response _json(int status, Object body) => http.Response(
  jsonEncode(body),
  status,
  headers: {'content-type': 'application/json; charset=utf-8'},
);

class _Harness {
  _Harness(this.handler, {StoredSession? stored}) {
    store.value = stored;
    api = ApiClient(
      baseUrl: 'http://api.test',
      client: MockClient((req) async {
        requests.add(req);
        return handler(req);
      }),
    );
  }

  final Future<http.Response> Function(http.Request) handler;
  final store = MemoryTokenStore();
  final requests = <http.Request>[];
  late final ApiClient api;

  Widget app() => ProviderScope(
    overrides: [
      apiClientProvider.overrideWithValue(api),
      tokenStoreProvider.overrideWithValue(store),
    ],
    child: const SaferApp(),
  );

  Iterable<http.Request> to(String path) => requests.where((r) => r.url.path == path);
}

Future<void> _type(WidgetTester tester, String label, String text) async {
  await tester.enterText(find.widgetWithText(TextField, label), text);
  await tester.pump();
}

void main() {
  testWidgets('signed out: shows the sign-in form in Spanish', (tester) async {
    final h = _Harness((_) async => _json(500, {}));
    await tester.pumpWidget(h.app());
    await tester.pumpAndSettle();
    expect(find.text('Iniciar sesión'), findsOneWidget);
    expect(find.text('Correo electrónico'), findsOneWidget);
    expect(find.text('Contraseña'), findsOneWidget);
    expect(h.requests, isEmpty);
  });

  testWidgets('signs in, lands on home and keeps the refresh token', (tester) async {
    final h = _Harness((req) async {
      if (req.url.path == '/v1/auth/login') return _json(200, _session());
      return _json(404, {});
    });
    await tester.pumpWidget(h.app());
    await tester.pumpAndSettle();
    await _type(tester, 'Correo electrónico', 'ana@example.org');
    await _type(tester, 'Contraseña', 'una-clave-larga-123');
    await tester.tap(find.text('Ingresar'));
    await tester.pumpAndSettle();

    expect(find.text('Hola, Ana Pérez'), findsOneWidget);
    expect(find.text('Empresa Uno · Auditor'), findsOneWidget);
    final sent = jsonDecode(h.to('/v1/auth/login').single.body) as Map;
    expect(sent['client'], 'app');
    expect(h.store.value?.refreshToken, 'refresh-1');
    expect(h.store.value?.companyId, 'c1');
    expect(h.api.companyId, 'c1');
  });

  testWidgets('shows the Spanish message from the API when the password is wrong', (tester) async {
    final h = _Harness((req) async => _json(401, {'code': 'INVALID_CREDENTIALS', 'message': 'El correo o la contraseña no son correctos.'}));
    await tester.pumpWidget(h.app());
    await tester.pumpAndSettle();
    await _type(tester, 'Correo electrónico', 'ana@example.org');
    await _type(tester, 'Contraseña', 'mala');
    await tester.tap(find.text('Ingresar'));
    await tester.pumpAndSettle();
    expect(find.text('El correo o la contraseña no son correctos.'), findsOneWidget);
    expect(h.store.value, isNull);
  });

  testWidgets('asks for the second-factor code and sends it', (tester) async {
    final h = _Harness((req) async {
      final body = jsonDecode(req.body) as Map;
      if (body['totp_code'] == '123456') return _json(200, _session());
      return _json(401, {'code': 'TWO_FACTOR_REQUIRED', 'message': 'Ingresá el código.'});
    });
    await tester.pumpWidget(h.app());
    await tester.pumpAndSettle();
    await _type(tester, 'Correo electrónico', 'ana@example.org');
    await _type(tester, 'Contraseña', 'una-clave-larga-123');
    await tester.tap(find.text('Ingresar'));
    await tester.pumpAndSettle();
    expect(find.text('Código de verificación'), findsOneWidget);

    await _type(tester, 'Código de verificación', '123456');
    await tester.tap(find.text('Ingresar'));
    await tester.pumpAndSettle();
    expect(find.text('Hola, Ana Pérez'), findsOneWidget);
  });

  testWidgets('a restart restores the session by rotating the refresh token', (tester) async {
    final h = _Harness(
      (req) async => req.url.path == '/v1/auth/refresh'
          ? _json(200, _session(refresh: 'refresh-2'))
          : _json(404, {}),
      stored: const StoredSession(refreshToken: 'refresh-1'),
    );
    await tester.pumpWidget(h.app());
    await tester.pumpAndSettle();
    expect(find.text('Hola, Ana Pérez'), findsOneWidget);
    expect((jsonDecode(h.to('/v1/auth/refresh').single.body) as Map)['refresh_token'], 'refresh-1');
    expect(h.store.value?.refreshToken, 'refresh-2'); // the new token replaces the used one
  });

  testWidgets('a refused refresh token signs out and forgets it', (tester) async {
    final h = _Harness(
      (req) async => _json(401, {'code': 'UNAUTHORIZED', 'message': 'Necesitás iniciar sesión.'}),
      stored: const StoredSession(refreshToken: 'old'),
    );
    await tester.pumpWidget(h.app());
    await tester.pumpAndSettle();
    expect(find.text('Iniciar sesión'), findsOneWidget);
    expect(h.store.value, isNull);
  });

  testWidgets('opens offline on the last known session', (tester) async {
    final me = Me.fromJson(_session());
    final h = _Harness(
      (req) async => throw const SocketException('no network'),
      stored: StoredSession(refreshToken: 'refresh-1', me: me, companyId: 'c1'),
    );
    await tester.pumpWidget(h.app());
    await tester.pumpAndSettle();
    expect(find.text('Hola, Ana Pérez'), findsOneWidget);
    expect(find.textContaining('Sin conexión'), findsOneWidget);
    expect(h.store.value?.refreshToken, 'refresh-1'); // kept for when the network returns
  });

  testWidgets('with several companies the person picks one, and it is sent with every request', (tester) async {
    final h = _Harness((req) async {
      if (req.url.path == '/v1/auth/login') {
        return _json(200, _session(memberships: [_membership('c1', 'Empresa Uno'), _membership('c2', 'Empresa Dos')]));
      }
      return _json(200, {});
    });
    await tester.pumpWidget(h.app());
    await tester.pumpAndSettle();
    await _type(tester, 'Correo electrónico', 'ana@example.org');
    await _type(tester, 'Contraseña', 'una-clave-larga-123');
    await tester.tap(find.text('Ingresar'));
    await tester.pumpAndSettle();

    expect(find.text('Elegí una empresa'), findsOneWidget);
    await tester.tap(find.text('Empresa Dos'));
    await tester.pumpAndSettle();
    expect(find.text('Empresa Dos · Consulta'), findsOneWidget);
    expect(h.store.value?.companyId, 'c2');

    await h.api.get('/v1/roles');
    expect(h.requests.last.headers['X-Company-Id'], 'c2');
    expect(h.requests.last.headers['Authorization'], 'Bearer access-for-refresh-1');
  });

  testWidgets('an expired access token is renewed once and the request repeated', (tester) async {
    var calls = 0;
    final h = _Harness(
      (req) async {
        if (req.url.path == '/v1/auth/refresh') return _json(200, _session(refresh: 'refresh-2'));
        calls++;
        return calls == 1 ? _json(401, {'code': 'UNAUTHORIZED', 'message': 'x'}) : _json(200, {'ok': true});
      },
      stored: const StoredSession(refreshToken: 'refresh-1'),
    );
    await tester.pumpWidget(h.app());
    await tester.pumpAndSettle();
    final res = await h.api.get('/v1/roles');
    expect(res['ok'], true);
    expect(h.to('/v1/auth/refresh').length, 2); // at start and after the 401
    expect(h.requests.last.headers['Authorization'], 'Bearer access-for-refresh-2');
  });

  testWidgets('signing out clears the phone and ends the sign-in on the server', (tester) async {
    final h = _Harness(
      (req) async => req.url.path == '/v1/auth/refresh' ? _json(200, _session()) : _json(204, {}),
      stored: const StoredSession(refreshToken: 'refresh-1'),
    );
    await tester.pumpWidget(h.app());
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cerrar sesión'));
    await tester.pumpAndSettle();
    expect(find.text('Iniciar sesión'), findsOneWidget);
    expect(h.store.value, isNull);
    expect(h.to('/v1/auth/logout'), hasLength(1));
    expect(h.api.accessToken, isNull);
  });
}
