from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .services import WeatherRateLimitedError, parse_departure, plan_trip


@api_view(["GET"])
def health(request):
    return Response({"status": "ok", "service": "spotter-routing"})


@api_view(["POST"])
def routes(request):
    data = request.data
    errors = {}
    for field in ("origin", "destination", "departure", "load_lb"):
        if not data.get(field):
            errors[field] = "This field is required."
    try:
        if data.get("interval_miles", 25) not in (10, 25, 50, "10", "25", "50"):
            errors["interval_miles"] = "Choose 10, 25, or 50 miles."
        if float(data.get("load_lb", 0)) <= 0:
            errors["load_lb"] = "Load weight must be greater than zero."
        if data.get("departure"):
            parse_departure(data["departure"])
    except (ValueError, TypeError):
        errors["departure"] = "Enter a valid departure date and time."
    if errors:
        return Response({"errors": errors}, status=status.HTTP_400_BAD_REQUEST)
    try:
        return Response(plan_trip(data))
    except WeatherRateLimitedError as exc:
        return Response(
            {
                "error": "Weather forecasts are temporarily rate-limited. Please try again later.",
                "retry_after_seconds": exc.retry_after_seconds,
            },
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    except ValueError as exc:
        return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    except Exception as exc:
        return Response({"error": "A routing or weather provider could not complete this request. Please try again.", "detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
