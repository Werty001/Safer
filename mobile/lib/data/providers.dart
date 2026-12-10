import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/config.dart';
import 'api_client.dart';

final apiClientProvider = Provider<ApiClient>(
  (ref) => ApiClient(baseUrl: AppConfig.apiBaseUrl),
);
