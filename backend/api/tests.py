from datetime import timezone
from unittest.mock import patch

from django.core.cache import cache
from django.test import SimpleTestCase

from .services import build_risk_segments, classify_risk, get_routes, meters_to_miles, parse_departure, points_at_interval


class MockResponse:
    def __init__(self, body):
        self.body = body

    def raise_for_status(self):
        return None

    def json(self):
        return self.body


class RouteAlternativeTests(SimpleTestCase):
    def setUp(self):
        cache.clear()

    def make_route(self, offset):
        return {
            "distance": 100000 + offset,
            "duration": 5000 + offset,
            "geometry": {
                "type": "LineString",
                "coordinates": [[-87.6, 41.8], [-86.0, 41.9 + offset / 10000]],
            },
        }

    @patch("api.services.requests.post")
    def test_route_preferences_fill_three_distinct_truck_routes(self, post):
        post.side_effect = [
            MockResponse({"routes": [self.make_route(0), self.make_route(1)]}),
            MockResponse({"routes": [self.make_route(0), self.make_route(2)]}),
        ]
        routes = get_routes(
            {"lat": 41.8, "lon": -87.6},
            {"lat": 43.0, "lon": -87.9},
        )
        self.assertEqual(len(routes), 3)
        self.assertEqual(len({route["geometry"]["coordinates"][-1][1] for route in routes}), 3)
        self.assertEqual(post.call_count, 2)
        payloads = [call.kwargs["json"] for call in post.call_args_list]
        self.assertTrue(all(payload["costing"] == "truck" for payload in payloads))
        self.assertEqual(
            {payload.get("costing_options", {}).get("truck", {}).get("use_highways") for payload in payloads},
            {None, 0.15},
        )

    @patch("api.services.request_valhalla_routes")
    def test_route_candidates_are_cached_for_repeated_trips(self, request_routes):
        request_routes.return_value = [self.make_route(i) for i in range(3)]
        origin = {"lat": 41.8, "lon": -87.6}
        destination = {"lat": 43.0, "lon": -87.9}

        first = get_routes(origin, destination)
        second = get_routes(origin, destination)

        self.assertEqual(len(first), 3)
        self.assertEqual(first, second)
        self.assertEqual(request_routes.call_count, 2)

    @patch("api.services.requests.post")
    def test_duplicate_paths_are_not_counted_as_alternatives(self, post):
        same_route = self.make_route(0)
        post.return_value = MockResponse({"routes": [same_route, same_route]})
        with self.assertRaisesRegex(ValueError, "only 1 distinct truck routes"):
            get_routes({"lat": 0, "lon": 0}, {"lat": 1, "lon": 1})
        self.assertEqual(post.call_count, 4)


class DepartureTimezoneTests(SimpleTestCase):
    def test_naive_departure_is_interpreted_in_origin_timezone(self):
        departure = parse_departure("2026-12-17T08:30", "America/Chicago")
        self.assertEqual(departure.isoformat(), "2026-12-17T08:30:00-06:00")
        self.assertEqual(departure.astimezone(timezone.utc).isoformat(), "2026-12-17T14:30:00+00:00")

    def test_eastern_departure_uses_eastern_offset(self):
        departure = parse_departure("2026-12-17T08:30", "America/New_York")
        self.assertEqual(departure.isoformat(), "2026-12-17T08:30:00-05:00")

    def test_unknown_timezone_is_rejected(self):
        with self.assertRaises(ValueError):
            parse_departure("2026-12-17T08:30", "Not/A_Timezone")

    def test_nonexistent_daylight_saving_time_is_rejected(self):
        with self.assertRaises(ValueError):
            parse_departure("2026-03-08T02:30", "America/Chicago")


class RouteDistanceTests(SimpleTestCase):
    def test_osrm_meters_are_converted_to_miles(self):
        self.assertAlmostEqual(meters_to_miles(1609.344), 1.0, places=3)


class RouteRiskSegmentTests(SimpleTestCase):
    def test_segments_cover_route_and_include_final_partial_checkpoint(self):
        coordinates = [[0, 0], [0.19, 0]]
        checkpoints = points_at_interval(coordinates, 10)
        for checkpoint in checkpoints:
            checkpoint["risk"] = "Moderate"
            checkpoint["arrival"] = "2026-12-17T10:00:00+00:00"

        segments = build_risk_segments(coordinates, checkpoints)

        self.assertEqual(len(checkpoints), 2)
        self.assertEqual(len(segments), 2)
        self.assertEqual(segments[0]["coordinates"][0], coordinates[0])
        self.assertEqual(segments[-1]["coordinates"][-1], coordinates[-1])
        self.assertEqual(segments[0]["coordinates"][-1], segments[1]["coordinates"][0])
        self.assertTrue(all(segment["risk"] == "Moderate" for segment in segments))


class RiskClassificationTests(SimpleTestCase):
    def weather(self, wind=0, rain=0, snow=0):
        return {"wind_mph": wind, "rain_in_hr": rain, "snow_in_hr": snow}

    def test_wind_thresholds_and_load_overrides(self):
        self.assertEqual(classify_risk(self.weather(wind=24.9), 50000), "Low")
        self.assertEqual(classify_risk(self.weather(wind=25), 20000), "Moderate")
        self.assertEqual(classify_risk(self.weather(wind=35), 20000), "High")
        self.assertEqual(classify_risk(self.weather(wind=35), 40001), "Severe")
        self.assertEqual(classify_risk(self.weather(wind=45), 30000), "Severe")
        self.assertEqual(classify_risk(self.weather(wind=45), 30001), "No Travel")
        self.assertEqual(classify_risk(self.weather(wind=55), 1000), "No Travel")

    def test_rain_and_snow_thresholds(self):
        self.assertEqual(classify_risk(self.weather(rain=0.099), 1000), "Low")
        self.assertEqual(classify_risk(self.weather(rain=0.1), 1000), "Moderate")
        self.assertEqual(classify_risk(self.weather(rain=0.25), 1000), "High")
        self.assertEqual(classify_risk(self.weather(rain=0.5), 1000), "Severe")
        self.assertEqual(classify_risk(self.weather(rain=1.01), 1000), "No Travel")
        self.assertEqual(classify_risk(self.weather(snow=0.5), 1000), "Moderate")
        self.assertEqual(classify_risk(self.weather(snow=1), 1000), "High")
        self.assertEqual(classify_risk(self.weather(snow=2), 1000), "Severe")
        self.assertEqual(classify_risk(self.weather(snow=3.01), 1000), "No Travel")

    def test_checkpoints_follow_selected_mile_interval(self):
        points = points_at_interval([[0, 0], [1, 0]], 25)
        self.assertEqual(points[0]["mile"], 25)
        self.assertGreaterEqual(points[-1]["mile"], points[-2]["mile"])
        self.assertAlmostEqual(sum(point["segment_miles"] for point in points), points[-1]["mile"], places=1)


class RouteValidationTests(SimpleTestCase):
    def test_missing_trip_fields_are_rejected(self):
        from rest_framework.test import APIRequestFactory
        from .views import routes
        response = routes(APIRequestFactory().post("/api/routes/", {}, format="json"))
        self.assertEqual(response.status_code, 400)
        self.assertIn("origin", response.data["errors"])
