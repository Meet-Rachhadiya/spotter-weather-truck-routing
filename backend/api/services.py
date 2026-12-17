import hashlib
import json
import logging
import math
import time
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from threading import Lock
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import requests
from django.core.cache import cache
from django.conf import settings

MILES_PER_KM = 0.621371


def meters_to_miles(distance_meters):
    return distance_meters / 1000 * MILES_PER_KM
RISK_WEIGHT = {"Low": 0, "Moderate": 1, "High": 2, "Severe": 3, "No Travel": 4}
logger = logging.getLogger(__name__)
ROUTE_CACHE_SECONDS = 15 * 60
OPEN_METEO_REQUEST_LOCK = Lock()
MAX_AUTOMATIC_RETRY_DELAY_SECONDS = 3


class WeatherRateLimitedError(Exception):
    def __init__(self, retry_after_seconds, provider_reason=""):
        self.retry_after_seconds = retry_after_seconds
        self.provider_reason = provider_reason
        super().__init__("Open-Meteo rate limit is active.")


def log_provider_duration(provider, started_at, **details):
    elapsed_ms = round((time.perf_counter() - started_at) * 1000)
    suffix = " ".join(f"{key}={value}" for key, value in details.items())
    logger.info("provider=%s elapsed_ms=%s %s", provider, elapsed_ms, suffix)


@lru_cache(maxsize=256)
def geocode(query):
    started_at = time.perf_counter()
    try:
        response = requests.get("https://nominatim.openstreetmap.org/search", params={"q": query, "format": "jsonv2", "limit": 1}, headers={"User-Agent": "SpotterWeatherRouting/1.0 (route planning demo)"}, timeout=15)
        response.raise_for_status()
        results = response.json()
        if not results:
            raise ValueError(f"Could not find location: {query}")
        item = results[0]
        return {"lat": float(item["lat"]), "lon": float(item["lon"]), "label": item["display_name"].split(",")[0]}
    finally:
        log_provider_duration("nominatim", started_at)


def parse_departure(value, timezone_name="UTC"):
    try:
        zone = ZoneInfo(timezone_name)
        departure = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except (ZoneInfoNotFoundError, ValueError, TypeError) as exc:
        raise ValueError("Enter a valid departure time and timezone.") from exc
    if departure.tzinfo is None:
        localized = departure.replace(tzinfo=zone)
        round_trip = localized.astimezone(timezone.utc).astimezone(zone).replace(tzinfo=None)
        if round_trip != departure:
            raise ValueError("That local departure time does not exist because of a daylight-saving clock change.")
        return localized
    return departure.astimezone(zone)


def route_fingerprint(route):
    coordinates = route["geometry"]["coordinates"]
    normalized = [(round(lon, 4), round(lat, 4)) for lon, lat in coordinates]
    return hashlib.sha256(json.dumps(normalized, separators=(",", ":")).encode()).hexdigest()


def request_valhalla_routes(origin, destination, costing_options=None):
    payload = {
        "locations": [
            {"lat": origin["lat"], "lon": origin["lon"]},
            {"lat": destination["lat"], "lon": destination["lon"]},
        ],
        "costing": "truck",
        "alternates": 2,
        "format": "osrm",
        "shape_format": "geojson",
        "units": "kilometers",
    }
    if costing_options:
        payload["costing_options"] = {"truck": costing_options}
    started_at = time.perf_counter()
    try:
        response = requests.post(settings.VALHALLA_ROUTE_URL, json=payload, timeout=25)
        response.raise_for_status()
        data = response.json()
    finally:
        log_provider_duration("valhalla", started_at, preference="default" if not costing_options else "custom")
    routes = data.get("routes", [])
    if not routes and data.get("error"):
        raise ValueError(data["error"])
    return [
        route for route in routes
        if route.get("distance") and route.get("duration")
        and route.get("geometry", {}).get("type") == "LineString"
        and route["geometry"].get("coordinates")
    ]


def get_routes(origin, destination):
    cache_material = {
        "url": settings.VALHALLA_ROUTE_URL,
        "origin": [round(origin["lat"], 5), round(origin["lon"], 5)],
        "destination": [round(destination["lat"], 5), round(destination["lon"], 5)],
    }
    cache_key = "spotter:truck-routes:" + hashlib.sha256(
        json.dumps(cache_material, sort_keys=True).encode()
    ).hexdigest()
    cached_routes = cache.get(cache_key)
    if cached_routes:
        logger.info("route_candidates cache_hit=true")
        return deepcopy(cached_routes)

    # Run the default and first fallback profile together. This hides the
    # fallback latency when the default response has fewer than three routes.
    preference_sets = [
        None,
        {"use_highways": 0.15, "use_tolls": 0.2},
        {"use_highways": 0.85, "use_tolls": 0.5},
        {"use_truck_route": 0.9, "use_highways": 0.9},
    ]
    candidates, seen = [], set()
    started_at = time.perf_counter()
    with ThreadPoolExecutor(max_workers=2) as executor:
        futures = [
            executor.submit(request_valhalla_routes, origin, destination, preferences)
            for preferences in preference_sets[:2]
        ]
        results = []
        for future in futures:
            try:
                results.append(future.result())
            except (requests.RequestException, ValueError) as exc:
                logger.warning("route candidate request failed: %s", exc)
                results.append([])

    for routes in results:
        if len(candidates) >= 3:
            break
        for route in routes:
            fingerprint = route_fingerprint(route)
            if fingerprint not in seen:
                seen.add(fingerprint)
                candidates.append(route)
                if len(candidates) == 3:
                    break

    if len(candidates) < 3:
        with ThreadPoolExecutor(max_workers=2) as executor:
            futures = [
                executor.submit(request_valhalla_routes, origin, destination, preferences)
                for preferences in preference_sets[2:]
            ]
            for future in futures:
                if len(candidates) >= 3:
                    break
                try:
                    routes = future.result()
                except (requests.RequestException, ValueError) as exc:
                    logger.warning("route candidate request failed: %s", exc)
                    continue
                for route in routes:
                    fingerprint = route_fingerprint(route)
                    if fingerprint not in seen:
                        seen.add(fingerprint)
                        candidates.append(route)
                        if len(candidates) == 3:
                            break

    log_provider_duration("route_candidates", started_at, unique_routes=len(candidates))
    if len(candidates) >= 3:
        selected_routes = candidates[:3]
        cache.set(cache_key, selected_routes, timeout=ROUTE_CACHE_SECONDS)
        return deepcopy(selected_routes)
    if not candidates:
        raise ValueError("No truck routes were found for these locations.")
    raise ValueError(
        f"The routing service found only {len(candidates)} distinct truck routes for these locations."
    )


def points_at_interval(coordinates, interval_miles):
    points, walked, next_mark = [], 0.0, interval_miles
    previous = coordinates[0]
    for coordinate in coordinates[1:]:
        segment = haversine_miles(previous, coordinate)
        while walked + segment >= next_mark:
            ratio = (next_mark - walked) / segment if segment else 0
            points.append({"lon": previous[0] + (coordinate[0] - previous[0]) * ratio, "lat": previous[1] + (coordinate[1] - previous[1]) * ratio, "mile": round(next_mark, 1), "mile_exact": next_mark, "segment_miles": interval_miles})
            next_mark += interval_miles
        walked += segment
        previous = coordinate
    last_checkpoint_mile = points[-1]["mile_exact"] if points else 0
    if not points or walked - last_checkpoint_mile > 0.1:
        points.append({"lon": coordinates[-1][0], "lat": coordinates[-1][1], "mile": round(walked, 1), "mile_exact": walked, "segment_miles": round(walked - last_checkpoint_mile, 1)})
    return points


def haversine_miles(a, b):
    lat1, lat2 = math.radians(a[1]), math.radians(b[1])
    dlat, dlon = lat2 - lat1, math.radians(b[0] - a[0])
    value = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 3958.8 * 2 * math.atan2(math.sqrt(value), math.sqrt(1 - value))


def build_risk_segments(coordinates, checkpoints):
    segments = []
    walked, checkpoint_index, previous_boundary = 0.0, 0, 0.0
    current_line = [coordinates[0]]
    previous = coordinates[0]

    for coordinate in coordinates[1:]:
        edge_miles = haversine_miles(previous, coordinate)
        edge_end = walked + edge_miles
        while checkpoint_index < len(checkpoints):
            checkpoint = checkpoints[checkpoint_index]
            boundary = checkpoint["mile_exact"]
            if boundary > edge_end + 1e-7:
                break
            ratio = 0 if edge_miles == 0 else min(1, max(0, (boundary - walked) / edge_miles))
            cut = [previous[0] + (coordinate[0] - previous[0]) * ratio, previous[1] + (coordinate[1] - previous[1]) * ratio]
            if cut != current_line[-1]:
                current_line.append(cut)
            if len(current_line) >= 2:
                segments.append({
                    "coordinates": current_line,
                    "risk": checkpoint["risk"],
                    "arrival": checkpoint["arrival"],
                    "mile_start": round(previous_boundary, 1),
                    "mile_end": round(boundary, 1),
                })
            current_line = [cut]
            previous_boundary = boundary
            checkpoint_index += 1
        if coordinate != current_line[-1]:
            current_line.append(coordinate)
        walked = edge_end
        previous = coordinate

    # Ensure a checkpoint at the route endpoint closes any small rounding gap.
    while checkpoint_index < len(checkpoints):
        checkpoint = checkpoints[checkpoint_index]
        endpoint = coordinates[-1]
        if endpoint != current_line[-1]:
            current_line.append(endpoint)
        if len(current_line) >= 2:
            segments.append({
                "coordinates": current_line,
                "risk": checkpoint["risk"],
                "arrival": checkpoint["arrival"],
                "mile_start": round(previous_boundary, 1),
                "mile_end": round(checkpoint["mile_exact"], 1),
            })
        current_line = [endpoint]
        previous_boundary = checkpoint["mile_exact"]
        checkpoint_index += 1
    return segments


def fetch_weather(points, departure, speed_mph):
    now_utc = datetime.now(timezone.utc)
    latest_arrival_utc = departure.astimezone(timezone.utc) + timedelta(
        hours=max(point["mile"] for point in points) / max(speed_mph, 1)
    )
    days_until_latest_arrival = (latest_arrival_utc.date() - now_utc.date()).days
    # Include one extra UTC day so late-evening checkpoint arrivals are covered
    # by the final hourly forecast (which may end at 23:00 on the requested day).
    forecast_days = max(1, min(16, days_until_latest_arrival + 2))

    def fetch_batch(batch):
        started_at = time.perf_counter()
        try:
            params = {
                "latitude": ",".join(str(p["lat"]) for p in batch),
                "longitude": ",".join(str(p["lon"]) for p in batch),
                "hourly": "wind_speed_10m,precipitation,snowfall,weather_code",
                "wind_speed_unit": "mph", "precipitation_unit": "inch", "forecast_days": forecast_days,
                "timezone": "UTC",
            }
            # Open-Meteo's free endpoint allows one concurrent request per IP.
            # Route analysis runs concurrently, so guard the shared provider call.
            with OPEN_METEO_REQUEST_LOCK:
                for attempt in range(3):
                    response = requests.get(
                        "https://api.open-meteo.com/v1/forecast",
                        params=params,
                        timeout=20,
                    )
                    if response.status_code == 429:
                        retry_after = response.headers.get("Retry-After")
                        try:
                            delay = max(1, float(retry_after))
                        except (TypeError, ValueError):
                            delay = 2 ** attempt

                        try:
                            provider_reason = response.json().get("reason", "")
                        except (ValueError, AttributeError):
                            provider_reason = ""

                        if (
                            attempt == 2
                            or delay > MAX_AUTOMATIC_RETRY_DELAY_SECONDS
                        ):
                            logger.error(
                                "Open-Meteo rate limit active; retry_after_seconds=%s reason=%s",
                                delay,
                                provider_reason,
                            )
                            raise WeatherRateLimitedError(delay, provider_reason)

                        logger.warning(
                            "Open-Meteo rate limited request; retrying in %s seconds",
                            delay,
                        )
                        time.sleep(delay)
                        continue

                    response.raise_for_status()
                    data = response.json()
                    break
        finally:
            log_provider_duration("open_meteo", started_at, points=len(batch), forecast_days=forecast_days)

        return data if isinstance(data, list) else [data]

    batches = [points[start:start + 50] for start in range(0, len(points), 50)]
    if len(batches) == 1:
        forecasts = fetch_batch(batches[0])
    else:
        # Route analyses already run in parallel; overlap a route's weather
        # batches too so dense checkpoint intervals don't add serial API waits.
        with ThreadPoolExecutor(max_workers=min(2, len(batches))) as executor:
            futures = [executor.submit(fetch_batch, batch) for batch in batches]
            forecasts = [forecast for future in futures for forecast in future.result()]

    for point, forecast in zip(points, forecasts):
        arrival_utc = departure.astimezone(timezone.utc) + timedelta(
            hours=point["mile"] / max(speed_mph, 1)
        )
        arrival = arrival_utc.astimezone(departure.tzinfo)
        hourly = forecast.get("hourly", {})
        times = hourly.get("time", [])
        if not times:
            raise ValueError("Weather provider returned no hourly forecast for a route checkpoint.")
        forecast_start = datetime.fromisoformat(times[0])
        forecast_end = datetime.fromisoformat(times[-1])
        arrival_naive = arrival.astimezone(timezone.utc).replace(tzinfo=None)
        if arrival_naive < forecast_start or arrival_naive > forecast_end:
            raise ValueError("A checkpoint arrival falls outside the available 16-day forecast window. Choose an earlier departure.")
        index = min(range(len(times)), key=lambda i: abs(datetime.fromisoformat(times[i]).replace(tzinfo=None) - arrival_naive))
        point["arrival"] = arrival.isoformat()
        point["weather"] = {
            "wind_mph": round(hourly.get("wind_speed_10m", [0])[index] or 0, 1),
            "rain_in_hr": round(hourly.get("precipitation", [0])[index] or 0, 3),
            "snow_in_hr": round((hourly.get("snowfall", [0])[index] or 0) / 2.54, 3),
            "weather_code": hourly.get("weather_code", [0])[index],
        }
    return points


def classify_risk(weather, load_lb):
    wind, rain, snow = weather["wind_mph"], weather["rain_in_hr"], weather["snow_in_hr"]
    # Classify each hazard independently and use the highest applicable risk.
    risk = "Low"
    if wind >= 25:
        risk = "Moderate"
    if wind >= 35 or rain >= 0.25 or snow >= 1:
        risk = "High"
    if wind >= 45 or rain >= 0.5 or snow >= 2:
        risk = "Severe"
    if wind >= 55 or rain > 1 or snow > 3 or (45 <= wind < 55 and load_lb > 30000):
        return "No Travel"
    if wind >= 35 and load_lb > 40000:
        risk = "Severe"
    if rain >= 0.10 or snow >= 0.5:
        risk = max(risk, "Moderate", key=RISK_WEIGHT.get)
    return risk


def analyze_route(route, index, departure, load_lb, interval):
    miles = meters_to_miles(route["distance"])
    hours = route["duration"] / 3600
    checkpoints = points_at_interval(route["geometry"]["coordinates"], interval)
    fetch_weather(checkpoints, departure, miles / max(hours, 0.1))
    severe = high = weighted = 0.0
    for checkpoint in checkpoints:
        risk = classify_risk(checkpoint["weather"], load_lb)
        checkpoint["risk"] = risk
        segment_miles = checkpoint["segment_miles"]
        if risk in ("Severe", "No Travel"):
            severe += segment_miles
        if risk == "High":
            high += segment_miles
        weighted += RISK_WEIGHT[risk] * segment_miles
    risk_segments = build_risk_segments(route["geometry"]["coordinates"], checkpoints)
    for checkpoint in checkpoints:
        checkpoint.pop("mile_exact", None)
    route_miles = sum(p["segment_miles"] for p in checkpoints)
    return {"id": index + 1, "name": f"Route {index + 1}", "distance_miles": round(miles, 1), "duration_hours": round(hours, 1), "duration_seconds": route["duration"], "geometry": route["geometry"]["coordinates"], "checkpoints": checkpoints, "risk_segments": risk_segments, "severe_miles": round(severe, 1), "high_miles": round(high, 1), "average_risk": round(weighted / max(route_miles, 1), 2)}


def plan_trip(payload):
    started_at = time.perf_counter()
    origin, destination = geocode(payload["origin"]), geocode(payload["destination"])
    departure = parse_departure(payload["departure"])
    interval = int(payload.get("interval_miles", 25))
    routes = get_routes(origin, destination)
    with ThreadPoolExecutor(max_workers=len(routes)) as executor:
        futures = [
            executor.submit(analyze_route, route, index, departure, float(payload["load_lb"]), interval)
            for index, route in enumerate(routes)
        ]
        analyzed = [future.result() for future in futures]
    analyzed.sort(key=lambda r: (r["severe_miles"], r["high_miles"], r["average_risk"], r["duration_seconds"]))
    log_provider_duration("plan_trip", started_at, routes=len(routes), interval_miles=interval)
    return {"origin": origin, "destination": destination, "departure": departure.isoformat(), "routes": analyzed, "recommendation": analyzed[0]["id"], "interval_miles": interval}
