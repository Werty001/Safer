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

/// Thin JSON client for the backend. Auth headers arrive with SF-003.
class ApiClient {
  ApiClient({required this.baseUrl, http.Client? client})
    : _client = client ?? http.Client();

  final String baseUrl;
  final http.Client _client;

  Future<Map<String, dynamic>> get(String path) async {
    final res = await _client.get(Uri.parse('$baseUrl$path'));
    final body = res.body.isEmpty ? <String, dynamic>{} : jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw ApiException(
        (body is Map ? body['message'] : null)?.toString() ??
            'Error ${res.statusCode}',
        res.statusCode,
        body is Map ? body['code'] as String? : null,
      );
    }
    return body as Map<String, dynamic>;
  }
}
