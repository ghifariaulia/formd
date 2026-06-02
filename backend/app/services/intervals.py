from __future__ import annotations

from datetime import date, datetime, timedelta
from statistics import mean
from typing import Any

import httpx

from app.core.config import settings


class IntervalsConfigError(RuntimeError):
    pass


def _require_config() -> None:
    if not settings.intervals_api_key or not settings.intervals_athlete_id:
        raise IntervalsConfigError(
            "INTERVALS_API_KEY and INTERVALS_ATHLETE_ID must be set"
        )


def _athlete_base() -> str:
    athlete_id = settings.intervals_athlete_id.strip("/")
    return f"{settings.intervals_base_url.rstrip('/')}/athlete/{athlete_id}"


async def _get(path: str, params: dict[str, Any] | None = None) -> Any:
    _require_config()
    async with httpx.AsyncClient(timeout=30.0) as client:
        response = await client.get(
            f"{_athlete_base()}{path}",
            params=params,
            auth=("API_KEY", settings.intervals_api_key),
            headers={"Accept": "application/json"},
        )
        response.raise_for_status()
        return response.json()


async def _get_api(path: str, params: dict[str, Any] | None = None) -> Any:
    _require_config()
    async with httpx.AsyncClient(timeout=30.0) as client:
        response = await client.get(
            f"{settings.intervals_base_url.rstrip('/')}{path}",
            params=params,
            auth=("API_KEY", settings.intervals_api_key),
            headers={"Accept": "application/json"},
        )
        response.raise_for_status()
        return response.json()


def _number(data: dict[str, Any], *keys: str) -> float | None:
    for key in keys:
        value = data.get(key)
        if isinstance(value, (int, float)):
            return float(value)
        if isinstance(value, str):
            try:
                return float(value)
            except ValueError:
                pass
    return None


def _string(data: dict[str, Any], *keys: str, default: str = "") -> str:
    for key in keys:
        value = data.get(key)
        if value is not None and str(value).strip():
            return str(value)
    return default


def _activity_date(activity: dict[str, Any]) -> str:
    raw = _string(activity, "start_date_local", "start_date", "date")
    if "T" in raw:
        return raw.split("T", 1)[0]
    return raw


def _calendar_date(data: dict[str, Any]) -> str:
    raw = _string(data, "date", "day", "id", "start_date", "start_date_local")
    if ":" in raw:
        raw = raw.rsplit(":", 1)[-1]
    if "T" in raw:
        raw = raw.split("T", 1)[0]
    return raw


def _latlng(value: Any) -> list[float] | None:
    if isinstance(value, dict):
        lat = _number(value, "lat", "latitude")
        lng = _number(value, "lng", "lon", "longitude")
        if lat is not None and lng is not None:
            return [lat, lng]
    if isinstance(value, (list, tuple)) and len(value) >= 2:
        try:
            first = float(value[0])
            second = float(value[1])
        except (TypeError, ValueError):
            return None
        if abs(first) <= 90 and abs(second) <= 180:
            return [first, second]
        if abs(second) <= 90 and abs(first) <= 180:
            return [second, first]
    return None


def _route_points(value: Any) -> list[list[float]] | None:
    if not isinstance(value, list):
        return None
    points = [point for item in value if (point := _latlng(item))]
    return points or None


def _nested(data: dict[str, Any], *keys: str) -> Any:
    current: Any = data
    for key in keys:
        if not isinstance(current, dict):
            return None
        current = current.get(key)
    return current


def normalize_activity(activity: dict[str, Any]) -> dict[str, Any]:
    distance_m = _number(activity, "distance", "distance_m")
    distance_km = _number(activity, "distance_km")
    if distance_km is None and distance_m is not None:
        distance_km = distance_m / 1000

    moving_time = _number(activity, "moving_time", "elapsed_time", "time")
    duration_min = _number(activity, "duration_min")
    if duration_min is None and moving_time is not None:
        duration_min = moving_time / 60

    pace_min_km = None
    if distance_km and duration_min:
        pace_min_km = duration_min / distance_km

    start_latlng = (
        _latlng(activity.get("start_latlng"))
        or _latlng(activity.get("startLatLng"))
        or _latlng(activity.get("start_latitude_longitude"))
        or _latlng({"lat": activity.get("start_latitude"), "lng": activity.get("start_longitude")})
    )
    end_latlng = (
        _latlng(activity.get("end_latlng"))
        or _latlng(activity.get("endLatLng"))
        or _latlng(activity.get("end_latitude_longitude"))
        or _latlng({"lat": activity.get("end_latitude"), "lng": activity.get("end_longitude")})
    )
    bounds = activity.get("bounds") or _nested(activity, "map", "bounds")
    map_data = _nested(activity, "map") or {}
    polyline = (
        _string(activity, "summary_polyline", "polyline")
        or _string(map_data, "summary_polyline", "polyline", "encoded_polyline")
        or None
    )
    route_points = (
        activity.get("latlngs")
        or activity.get("route")
        or activity.get("points")
        or activity.get("latlng")
        or map_data.get("latlngs")
        or map_data.get("route")
        or map_data.get("points")
    )
    clean_route_points = _route_points(route_points)
    if not start_latlng and clean_route_points:
        start_latlng = clean_route_points[0]
    if not end_latlng and clean_route_points:
        end_latlng = clean_route_points[-1]
    gps = {
        "start": start_latlng,
        "end": end_latlng,
        "polyline": polyline,
        "points": clean_route_points,
        "bounds": bounds,
        "location": _string(activity, "location_city", "location", "timezone"),
    }

    return {
        "id": activity.get("id") or activity.get("icu_activity_id"),
        "name": _string(activity, "name", "description", default="Activity"),
        "date": _activity_date(activity),
        "type": _string(activity, "type", "sport", default="Activity"),
        "distance_km": round(distance_km or 0, 2),
        "duration_min": round(duration_min or 0, 1),
        "pace_min_km": round(pace_min_km, 2) if pace_min_km else None,
        "avg_hr": _number(activity, "average_heartrate", "avg_hr", "hr"),
        "max_hr": _number(activity, "max_heartrate", "max_hr"),
        "elevation_m": _number(activity, "total_elevation_gain", "elevation", "elevation_m"),
        "load": _number(activity, "icu_training_load", "training_load", "load"),
        "calories": _number(activity, "calories"),
        "gps": gps,
        "has_gps": bool(start_latlng or end_latlng or polyline or bounds or route_points),
    }


async def get_activities(count: int = 20) -> list[dict[str, Any]]:
    newest = date.today().isoformat()
    oldest = (date.today() - timedelta(days=180)).isoformat()
    data = await _get("/activities", {"oldest": oldest, "newest": newest})
    if isinstance(data, dict):
        data = data.get("activities", [])
    return [normalize_activity(item) for item in data[: min(max(count, 1), 100)]]


async def get_activity(activity_id: str) -> dict[str, Any]:
    activity = await _get_api(f"/activity/{activity_id}")
    if not isinstance(activity, dict):
        raise RuntimeError("Invalid activity detail response")
    normalized = normalize_activity(activity)
    try:
        map_data = await _get_api(f"/activity/{activity_id}/map", {"weather": "true"})
    except httpx.HTTPStatusError:
        map_data = None
    if isinstance(map_data, dict):
        map_gps = normalize_activity({"id": activity_id, **map_data})["gps"]
        normalized["gps"] = {
            **normalized["gps"],
            "start": normalized["gps"].get("start") or map_gps.get("start"),
            "end": normalized["gps"].get("end") or map_gps.get("end"),
            "polyline": normalized["gps"].get("polyline") or map_gps.get("polyline"),
            "points": normalized["gps"].get("points") or map_gps.get("points"),
            "bounds": normalized["gps"].get("bounds") or map_gps.get("bounds"),
            "location": normalized["gps"].get("location") or map_gps.get("location"),
            "weather": map_data.get("weather"),
        }
        normalized["has_gps"] = bool(
            normalized["gps"].get("start")
            or normalized["gps"].get("end")
            or normalized["gps"].get("polyline")
            or normalized["gps"].get("points")
            or normalized["gps"].get("bounds")
        )
    return normalized


async def get_recent_activities(days: int = 14) -> list[dict[str, Any]]:
    activities = await get_activities(count=100)
    cutoff = datetime.now().date() - timedelta(days=days)
    recent = []
    for activity in activities:
        try:
            activity_day = date.fromisoformat(activity["date"])
        except (TypeError, ValueError):
            activity_day = date.today()
        if activity_day >= cutoff:
            recent.append(activity)
    return recent


def normalize_fitness_point(point: dict[str, Any]) -> dict[str, Any]:
    ctl = _number(point, "ctl", "fitness") or 0
    atl = _number(point, "atl", "fatigue") or 0
    form = _number(point, "form", "tsb", "ctlForm")
    if form is None:
        form = ctl - atl
    return {
        "date": _calendar_date(point),
        "ctl": round(ctl, 1),
        "atl": round(atl, 1),
        "form": round(form, 1),
    }


async def get_fitness_curve() -> dict[str, Any]:
    today = date.today()
    wellness = await get_wellness_range(
        oldest=today - timedelta(days=90),
        newest=today + timedelta(days=14),
    )
    points = [
        point for point in wellness
        if _number(point, "ctl", "fitness") is not None
        or _number(point, "atl", "fatigue") is not None
    ]
    points.sort(key=lambda point: _string(point, "date", "day"))
    historical_points = []
    projected_points = []
    for point in points:
        try:
            point_date = date.fromisoformat(_calendar_date(point))
        except (TypeError, ValueError):
            historical_points.append(point)
            continue
        if point_date <= today:
            historical_points.append(point)
        else:
            projected_points.append(point)
    trend = [normalize_fitness_point(point) for point in historical_points]
    projection = [normalize_fitness_point(point) for point in projected_points]
    current = trend[-1] if trend else {"date": "", "ctl": 0, "atl": 0, "form": 0}
    return {"current": current, "trend": trend, "projection": projection}


async def get_wellness(days: int = 28) -> list[dict[str, Any]]:
    return await get_wellness_range(
        oldest=date.today() - timedelta(days=days),
        newest=date.today(),
    )


async def get_wellness_range(oldest: date, newest: date) -> list[dict[str, Any]]:
    data = await _get(
        "/wellness",
        {"oldest": oldest.isoformat(), "newest": newest.isoformat()},
    )
    if isinstance(data, dict):
        data = data.get("wellness", data.get("data", []))
    return list(data)


async def get_records() -> dict[str, Any]:
    activities = await get_activities(count=100)
    wellness = await get_wellness(days=7)
    week_cutoff = date.today() - timedelta(days=6)
    week_activities = []
    for activity in activities:
        try:
            activity_day = date.fromisoformat(activity["date"])
        except (TypeError, ValueError):
            continue
        if activity_day >= week_cutoff:
            week_activities.append(activity)
    best_distance = max(activities, key=lambda item: item["distance_km"], default=None)
    best_load = max(activities, key=lambda item: item.get("load") or 0, default=None)
    fastest_run = min(
        [item for item in activities if item.get("pace_min_km")],
        key=lambda item: item["pace_min_km"],
        default=None,
    )
    total_distance = sum(item["distance_km"] for item in activities)
    total_load = sum(item.get("load") or 0 for item in activities)
    weekly_distance = sum(item["distance_km"] for item in week_activities)
    weekly_elevation = sum(item.get("elevation_m") or 0 for item in week_activities)
    weekly_steps = sum(
        _number(item, "steps", "step_count", "stepsCount") or 0
        for item in wellness
    )
    weekly_step_distance = weekly_steps * 0.00075
    return {
        "summary": {
            "activities": len(activities),
            "distance_km": round(total_distance, 1),
            "training_load": round(total_load, 1),
            "weekly_activity_distance_km": round(weekly_distance, 1),
            "weekly_step_distance_km": round(weekly_step_distance, 1),
            "weekly_distance_km": round(max(weekly_distance, weekly_step_distance), 1),
            "weekly_elevation_m": round(weekly_elevation),
            "weekly_steps": round(weekly_steps),
        },
        "records": [
            {"label": "Longest activity", "activity": best_distance},
            {"label": "Highest load", "activity": best_load},
            {"label": "Fastest pace", "activity": fastest_run},
        ],
    }


def _last_number(items: list[dict[str, Any]], *keys: str) -> float | None:
    for item in reversed(items):
        value = _number(item, *keys)
        if value is not None:
            return value
    return None


async def get_readiness() -> dict[str, Any]:
    wellness = await get_wellness(days=28)
    fitness_points = [
        point for point in wellness
        if _number(point, "ctl", "fitness") is not None
        or _number(point, "atl", "fatigue") is not None
    ]
    fitness_points.sort(key=lambda point: _string(point, "date", "day"))
    current_fitness = (
        normalize_fitness_point(fitness_points[-1])
        if fitness_points
        else {"date": "", "ctl": 0, "atl": 0, "form": 0}
    )
    hrv_values = [_number(item, "hrv", "hrv_rmssd") for item in wellness]
    rhr_values = [_number(item, "restingHR", "resting_hr", "resting_heartrate") for item in wellness]
    hrv_values = [value for value in hrv_values if value is not None]
    rhr_values = [value for value in rhr_values if value is not None]

    current_hrv = hrv_values[-1] if hrv_values else None
    baseline_hrv = mean(hrv_values[:-1] or hrv_values) if hrv_values else None
    current_rhr = rhr_values[-1] if rhr_values else None
    baseline_rhr = mean(rhr_values[:-1] or rhr_values) if rhr_values else None
    ctl = current_fitness["ctl"]
    atl = current_fitness["atl"]
    load_ratio = atl / ctl if ctl else 1

    score = 72.0
    if current_hrv and baseline_hrv:
        score += max(min(((current_hrv - baseline_hrv) / baseline_hrv) * 120, 18), -25)
    if current_rhr and baseline_rhr:
        score -= max(min(current_rhr - baseline_rhr, 12), -10) * 2
    score -= max(load_ratio - 1.0, 0) * 28
    score += max(1.0 - load_ratio, 0) * 8
    score = round(max(0, min(100, score)))

    if score >= 80:
        label = "Ready"
    elif score >= 60:
        label = "Steady"
    elif score >= 40:
        label = "Caution"
    else:
        label = "Recover"

    return {
        "score": score,
        "label": label,
        "hrv": {"today": current_hrv, "baseline": round(baseline_hrv, 1) if baseline_hrv else None},
        "resting_hr": {"today": current_rhr, "baseline": round(baseline_rhr, 1) if baseline_rhr else None},
        "load": {"ctl": ctl, "atl": atl, "ratio": round(load_ratio, 2)},
    }
