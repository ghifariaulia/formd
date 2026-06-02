import 'dart:convert';

import 'package:http/http.dart' as http;

import '../models/models.dart';
import '../config/app_config.dart';

class ApiClient {
  ApiClient({http.Client? httpClient}) : _http = httpClient ?? http.Client();

  final http.Client _http;

  Uri _uri(String path, [Map<String, String>? query]) {
    return Uri.parse('$apiBaseUrl$path').replace(queryParameters: query);
  }

  Future<T> _request<T>(
    String path, {
    String method = 'GET',
    Object? body,
    Map<String, String>? query,
  }) async {
    final request = http.Request(method, _uri(path, query));
    request.headers['Content-Type'] = 'application/json';
    if (body != null) {
      request.body = jsonEncode(body);
    }
    final streamed = await _http.send(request);
    final response = await http.Response.fromStream(streamed);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      final message = _errorMessage(response);
      throw ApiException(message);
    }
    return jsonDecode(response.body) as T;
  }

  String _errorMessage(http.Response response) {
    try {
      final data = jsonDecode(response.body) as Map<String, dynamic>;
      return data['detail']?.toString() ??
          response.reasonPhrase ??
          'Request failed';
    } catch (_) {
      return response.reasonPhrase ?? 'Request failed';
    }
  }

  Future<List<String>> starters() async {
    final data = await _request<List<dynamic>>('/chat/starters');
    return data.map((item) => item.toString()).toList();
  }

  Future<ChatResult> sendMessage({
    required String message,
    required List<dynamic> history,
  }) async {
    final data = await _request<Map<String, dynamic>>(
      '/chat',
      method: 'POST',
      body: {
        'message': message,
        'conversation_history': history,
      },
    );
    return ChatResult(
      response: data['response'] as String,
      history: data['conversation_history'] as List<dynamic>,
    );
  }

  Future<List<Activity>> activities() async {
    final data = await _request<List<dynamic>>(
      '/activities',
      query: {'count': '40'},
    );
    return data
        .map((item) => Activity.fromJson(item as Map<String, dynamic>))
        .toList();
  }

  Future<FitnessMetrics> fitness() async {
    final data = await _request<Map<String, dynamic>>(
      '/fitness-curve',
    );
    return FitnessMetrics.fromJson(data);
  }

  Future<Readiness> readiness() async {
    final data = await _request<Map<String, dynamic>>('/readiness');
    return Readiness.fromJson(data);
  }

  Future<RecordsSummary> records() async {
    final data = await _request<Map<String, dynamic>>('/records');
    return RecordsSummary.fromJson(data);
  }
}

class ApiException implements Exception {
  ApiException(this.message);
  final String message;
  @override
  String toString() => message;
}
