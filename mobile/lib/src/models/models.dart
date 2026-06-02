class Activity {
  Activity({
    required this.id,
    required this.name,
    required this.date,
    required this.distanceKm,
    required this.durationMin,
    required this.paceMinKm,
    required this.avgHr,
    required this.maxHr,
    required this.elevationM,
    required this.summaryPolyline,
    required this.type,
  });

  final int id;
  final String name;
  final String date;
  final double distanceKm;
  final double durationMin;
  final double? paceMinKm;
  final double? avgHr;
  final double? maxHr;
  final double? elevationM;
  final String? summaryPolyline;
  final String type;

  factory Activity.fromJson(Map<String, dynamic> json) => Activity(
        id: (json['id'] as num).toInt(),
        name: json['name']?.toString() ?? 'Activity',
        date: json['date']?.toString() ?? '',
        distanceKm: (json['distance_km'] as num?)?.toDouble() ?? 0,
        durationMin: (json['duration_min'] as num?)?.toDouble() ?? 0,
        paceMinKm: (json['pace_min_km'] as num?)?.toDouble(),
        avgHr: (json['avg_hr'] as num?)?.toDouble(),
        maxHr: (json['max_hr'] as num?)?.toDouble(),
        elevationM: (json['elevation_m'] as num?)?.toDouble(),
        summaryPolyline: json['summary_polyline']?.toString(),
        type: json['type']?.toString() ?? 'Activity',
      );
}

class ActivitySplit {
  ActivitySplit({
    required this.split,
    required this.distanceKm,
    required this.elapsedTimeSec,
    required this.movingTimeSec,
    required this.paceMinKm,
    required this.avgHr,
    required this.elevationDifferenceM,
  });

  final int split;
  final double distanceKm;
  final int? elapsedTimeSec;
  final int movingTimeSec;
  final double? paceMinKm;
  final double? avgHr;
  final double? elevationDifferenceM;

  factory ActivitySplit.fromJson(Map<String, dynamic> json) => ActivitySplit(
        split: (json['split'] as num?)?.toInt() ?? 0,
        distanceKm: (json['distance_km'] as num?)?.toDouble() ?? 0,
        elapsedTimeSec: (json['elapsed_time_sec'] as num?)?.toInt(),
        movingTimeSec: (json['moving_time_sec'] as num?)?.toInt() ?? 0,
        paceMinKm: (json['pace_min_km'] as num?)?.toDouble(),
        avgHr: (json['avg_hr'] as num?)?.toDouble(),
        elevationDifferenceM:
            (json['elevation_difference_m'] as num?)?.toDouble(),
      );
}

class FitnessMetrics {
  FitnessMetrics({
    required this.current,
    required this.trend,
  });

  final FitnessPoint current;
  final List<FitnessPoint> trend;

  factory FitnessMetrics.fromJson(Map<String, dynamic> json) {
    final trend = (json['trend'] as List<dynamic>? ?? [])
        .map((item) => FitnessPoint.fromJson(item as Map<String, dynamic>))
        .toList();
    return FitnessMetrics(
      current: FitnessPoint.fromJson(json['current'] as Map<String, dynamic>),
      trend: trend,
    );
  }
}

class FitnessProjection {
  FitnessProjection({
    required this.days,
    required this.dailyTssAssumption,
    required this.end,
    required this.ctlChange,
    required this.atlChange,
    required this.tsbChange,
    required this.trend,
    required this.assumption,
  });

  final int days;
  final double dailyTssAssumption;
  final FitnessPoint end;
  final double ctlChange;
  final double atlChange;
  final double tsbChange;
  final List<FitnessPoint> trend;
  final String assumption;

  factory FitnessProjection.fromJson(Map<String, dynamic> json) {
    final trend = (json['trend'] as List<dynamic>? ?? [])
        .map((item) => FitnessPoint.fromJson(item as Map<String, dynamic>))
        .toList();
    return FitnessProjection(
      days: (json['days'] as num?)?.toInt() ?? 0,
      dailyTssAssumption:
          (json['daily_tss_assumption'] as num?)?.toDouble() ?? 0,
      end: FitnessPoint.fromJson(
          json['end'] as Map<String, dynamic>? ?? <String, dynamic>{}),
      ctlChange: (json['ctl_change'] as num?)?.toDouble() ?? 0,
      atlChange: (json['atl_change'] as num?)?.toDouble() ?? 0,
      tsbChange: (json['tsb_change'] as num?)?.toDouble() ?? 0,
      trend: trend,
      assumption: json['assumption']?.toString() ?? '',
    );
  }
}

class FitnessPoint {
  FitnessPoint({
    required this.date,
    required this.ctl,
    required this.atl,
    required this.tsb,
  });

  final String date;
  final double ctl;
  final double atl;
  final double tsb;

  factory FitnessPoint.fromJson(Map<String, dynamic> json) => FitnessPoint(
        date: json['date']?.toString() ?? '',
        ctl: (json['ctl'] as num?)?.toDouble() ?? 0,
        atl: (json['atl'] as num?)?.toDouble() ?? 0,
        tsb: (json['tsb'] as num?)?.toDouble() ??
            (json['form'] as num?)?.toDouble() ??
            0,
      );
}

class Readiness {
  Readiness({
    required this.score,
    required this.label,
    required this.hrvToday,
    required this.hrvBaseline,
    required this.restingHrToday,
    required this.restingHrBaseline,
  });

  final int score;
  final String label;
  final double? hrvToday;
  final double? hrvBaseline;
  final double? restingHrToday;
  final double? restingHrBaseline;

  factory Readiness.fromJson(Map<String, dynamic> json) {
    final hrv = (json['hrv'] as Map?)?.cast<String, dynamic>() ?? {};
    final rhr = (json['resting_hr'] as Map?)?.cast<String, dynamic>() ?? {};
    return Readiness(
      score: (json['score'] as num?)?.toInt() ?? 0,
      label: json['label']?.toString() ?? 'Unknown',
      hrvToday: (hrv['today'] as num?)?.toDouble(),
      hrvBaseline: (hrv['baseline'] as num?)?.toDouble(),
      restingHrToday: (rhr['today'] as num?)?.toDouble(),
      restingHrBaseline: (rhr['baseline'] as num?)?.toDouble(),
    );
  }
}

class RecordsSummary {
  RecordsSummary({
    required this.activities,
    required this.distanceKm,
    required this.trainingLoad,
    required this.records,
  });

  final int activities;
  final double distanceKm;
  final double trainingLoad;
  final List<RecordItem> records;

  factory RecordsSummary.fromJson(Map<String, dynamic> json) {
    final summary = (json['summary'] as Map?)?.cast<String, dynamic>() ?? {};
    return RecordsSummary(
      activities: (summary['activities'] as num?)?.toInt() ?? 0,
      distanceKm: (summary['distance_km'] as num?)?.toDouble() ?? 0,
      trainingLoad: (summary['training_load'] as num?)?.toDouble() ?? 0,
      records: (json['records'] as List<dynamic>? ?? [])
          .map((item) => RecordItem.fromJson(item as Map<String, dynamic>))
          .toList(),
    );
  }
}

class RecordItem {
  RecordItem({required this.label, required this.activity});

  final String label;
  final Activity? activity;

  factory RecordItem.fromJson(Map<String, dynamic> json) => RecordItem(
        label: json['label']?.toString() ?? 'Record',
        activity: json['activity'] == null
            ? null
            : Activity.fromJson(json['activity'] as Map<String, dynamic>),
      );
}

class ChatResult {
  ChatResult({required this.response, required this.history});
  final String response;
  final List<dynamic> history;
}

enum ChatRole { user, assistant }

class ChatMessage {
  ChatMessage.user(this.text)
      : role = ChatRole.user,
        loading = false;
  ChatMessage.assistant(this.text)
      : role = ChatRole.assistant,
        loading = false;
  ChatMessage.loading()
      : role = ChatRole.assistant,
        text = '',
        loading = true;

  final ChatRole role;
  final String text;
  final bool loading;
}

class DashboardData {
  DashboardData({
    required this.activities,
    required this.fitness,
    required this.readiness,
    required this.records,
  });
  final List<Activity> activities;
  final FitnessMetrics fitness;
  final Readiness readiness;
  final RecordsSummary records;
}
