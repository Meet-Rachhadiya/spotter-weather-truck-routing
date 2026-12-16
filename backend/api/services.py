import math
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import requests

MILES_PER_KM = 0.621371


def meters_to_miles(distance_meters):
    return distance_meters / 1000 * MILES_PER_KM
RISK_WEIGHT = {"Low": 0, "Moderate": 1, "High": 2, "Severe": 3, "No Travel": 4}


def geocode(query):
    response = requests.get("https://nominatim.openstreetmap.org/search", params={"q": query, "format": "jsonv2", "limit": 1}, headers={"User-Agent": "SpotterWeatherRouting/1.0 (route planning demo)"}, timeout=15)
    response.raise_for_status()
    results = response.json()
    if not results:
        raise ValueError(f"Could not find location: {query}")
    item = results[0]
    return {"lat": float(item["lat"]), "lon": float(item["lon"]), "label": item["display_name"].split(",")[0]}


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


def get_routes(origin, destination):
    coords = f"{origin['lon']},{origin['lat']};{destination['lon']},{destination['lat']}"
    response = requests.get(f"https://router.project-osrm.org/route/v1/driving/{coords}", params={"alternatives": "3", "overview": "full", "geometries": "geojson", "steps": "false"}, timeout=25)
    response.raise_for_status()
    routes = response.json().get("routes", [])
    if not routes:
        raise ValueError("No driving routes were found for these locations.")
    return routes[:3]


def points_at_interval(coordinates, interval_miles):
    points, walked, next_mark = [], 0.0, interval_miles
    previous = coordinates[0]
    for coordinate in coordinates[1:]:
        segment = haversine_miles(previous, coordinate)
        while walked + segment >= next_mark:
            ratio = (next_mark - walked) / segment if segment else 0
            points.append({"lon": previous[0] + (coordinate[0] - previous[0]) * ratio, "lat": previous[1] + (coordinate[1] - previous[1]) * ratio, "mile": round(next_mark, 1), "segment_miles": interval_miles})
            next_mark += interval_miles
        walked += segment
        previous = coordinate
    if not points or walked - points[-1]["mile"] > interval_miles * 0.35:
        points.append({"lon": coordinates[-1][0], "lat": coordinates[-1][1], "mile": round(walked, 1), "segment_miles": round(walked - (points[-1]["mile"] if points else 0), 1)})
    return points


def haversine_miles(a, b):
    lat1, lat2 = math.radians(a[1]), math.radians(b[1])
    dlat, dlon = lat2 - lat1, math.radians(b[0] - a[0])
    value = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 3958.8 * 2 * math.atan2(math.sqrt(value), math.sqrt(1 - value))


def fetch_weather(points, departure, speed_mph):
    forecasts = []
    for start in range(0, len(points), 50):
        batch = points[start:start + 50]
        response = requests.get("https://api.open-meteo.com/v1/forecast", params={
            "latitude": ",".join(str(p["lat"]) for p in batch),
            "longitude": ",".join(str(p["lon"]) for p in batch),
            "hourly": "wind_speed_10m,precipitation,snowfall,weather_code",
            "wind_speed_unit": "mph", "precipitation_unit": "inch", "forecast_days": 16,
            "timezone": "UTC",
        }, timeout=25)
        response.raise_for_status()
        data = response.json()
        forecasts.extend(data if isinstance(data, list) else [data])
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
    route_miles = sum(p["segment_miles"] for p in checkpoints)
    return {"id": index + 1, "name": f"Route {index + 1}", "distance_miles": round(miles, 1), "duration_hours": round(hours, 1), "duration_seconds": route["duration"], "geometry": route["geometry"]["coordinates"], "checkpoints": checkpoints, "severe_miles": round(severe, 1), "high_miles": round(high, 1), "average_risk": round(weighted / max(route_miles, 1), 2)}


def plan_trip(payload):
    origin, destination = geocode(payload["origin"]), geocode(payload["destination"])
    departure = parse_departure(payload["departure"])
    interval = int(payload.get("interval_miles", 25))
    routes = get_routes(origin, destination)
    analyzed = [analyze_route(route, i, departure, float(payload["load_lb"]), interval) for i, route in enumerate(routes)]
    analyzed.sort(key=lambda r: (r["severe_miles"], r["high_miles"], r["average_risk"], r["duration_seconds"]))
    return {"origin": origin, "destination": destination, "departure": departure.isoformat(), "routes": analyzed, "recommendation": analyzed[0]["id"], "interval_miles": interval}