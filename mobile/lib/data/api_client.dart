import 'dart:convert';

import 'package:http/http.dart' as http;

/// An error answer from the API. [code] is the machine-readable code when the API sends one.
class ApiException implements Exception {
  ApiException(this.message, this.status, [this.code]);
  final String message;
  final int status;
  final String? code;

  @override
  String toString() => 'ApiException($status): $message';
}

/// The network is unreachable or the request timed out (as opposed to the API answering with an error).
class OfflineException implements Exception {
  OfflineException(this.cause);
  final Object cause;

  @override
  String toString() => 'OfflineException($cause)';
}

/// Thin JSON client for the backend. It sends the access token and the acting company, and when the API answers 401
/// it asks [refreshSession] for a new token once and repeats the request.
class ApiClient {
  ApiClient({required this.baseUrl, http.Client? client})
    : _client = client ?? http.Client();

  final String baseUrl;
  final http.Client _client;

  String? accessToken;
  String? companyId;

  /// Set by the session controller. Returns true when a new access token is available.
  Future<bool> Function()? refreshSession;

  Future<Map<String, dynamic>> get(String path) => _send('GET', path);

  Future<Map<String, dynamic>> post(
    String path, [
    Map<String, dynamic>? body,
  ]) => _send('POST', path, body: body ?? const {});

  Future<Map<String, dynamic>> _send(
    String method,
    String path, {
    Map<String, dynamic>? body,
    bool retry = true,
  }) async {
    final headers = <String, String>{
      'Content-Type': 'application/json',
      if (accessToken case final token?) 'Authorization': 'Bearer $token',
      'X-Company-Id': ?companyId,
    };
    final uri = Uri.parse('$baseUrl$path');
    http.Response res;
    try {
      res = await (method == 'GET'
          ? _client.get(uri, headers: headers)
          : _client.post(uri, headers: headers, body: jsonEncode(body)))
          .timeout(const Duration(seconds: 20));
    } on Exception catch (e) {
      throw OfflineException(e);
    }
    if (res.statusCode == 401 &&
        retry &&
        !path.startsWith('/v1/auth/') &&
        refreshSession != null &&
        await refreshSession!()) {
      return _send(method, path, body: body, retry: false);
    }
    final decoded = res.body.isEmpty ? <String, dynamic>{} : jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw ApiException(
        (decoded is Map ? decoded['message'] : null)?.toString() ??
            'Error ${res.statusCode}',
        res.statusCode,
        decoded is Map ? decoded['code'] as String? : null,
      );
    }
    return decoded as Map<String, dynamic>;
  }
}
