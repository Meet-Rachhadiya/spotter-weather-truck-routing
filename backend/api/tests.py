from django.test import SimpleTestCase

from .services import classify_risk, meters_to_miles, points_at_interval


class RouteDistanceTests(SimpleTestCase):
    def test_osrm_meters_are_converted_to_miles(self):
        self.assertAlmostEqual(meters_to_miles(1609.344), 1.0, places=3)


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
