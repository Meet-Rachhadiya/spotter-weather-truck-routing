import { useMemo, useState } from "react";
import { fetchRoutes } from "../../services/routeApi.js";
import { elapsedHours, localDateTimeInputValue } from "../../utils/dateTime.js";

const initialForm = {
  origin: "",
  destination: "",
  departure: localDateTimeInputValue(new Date()),
  load_lb: "28000",
  interval_miles: 25,
};

export function useTripPlanner() {
  const [form, setForm] = useState(initialForm);
  const [trip, setTrip] = useState(null);
  const [activeRouteId, setActiveRouteId] = useState(null);
  const [forecastHour, setForecastHour] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const visibleCheckpoints = useMemo(() => {
    if (!trip) return [];

    return trip.routes.flatMap((route) =>
      route.checkpoints
        .filter((point) => {
          const elapsed = elapsedHours(point.arrival, trip.departure);
          return elapsed >= forecastHour && elapsed <= forecastHour + 1;
        })
        .map((point) => ({ ...point, routeId: route.id })),
    );
  }, [trip, forecastHour]);

  const routeRiskSegments = useMemo(() => {
    if (!trip) return [];

    return trip.routes.flatMap((route, routeIndex) =>
      (route.risk_segments || []).map((segment, segmentIndex) => {
        const elapsed = elapsedHours(segment.arrival, trip.departure);
        return {
          ...segment,
          routeId: route.id,
          routeIndex,
          segmentIndex,
          inSelectedHour: elapsed >= forecastHour && elapsed <= forecastHour + 1,
        };
      }),
    );
  }, [trip, forecastHour]);

  async function submitTrip(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setTrip(null);

    try {
      const data = await fetchRoutes({
        ...form,
        load_lb: Number(form.load_lb),
        interval_miles: Number(form.interval_miles),
        departure: new Date(form.departure).toISOString(),
      });
      setTrip(data);
      setActiveRouteId(data.recommendation);
      setForecastHour(0);
    } catch (requestError) {
      setError(
        requestError.response?.data?.error ||
          Object.values(requestError.response?.data?.errors || {}).join(" ") ||
          "Could not plan this trip. Check the locations and try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  function updateForm(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  const selectedRoute = trip?.routes.find(
    (route) => route.id === activeRouteId,
  );

  return {
    form,
    trip,
    activeRouteId,
    selectedRoute,
    forecastHour,
    loading,
    error,
    visibleCheckpoints,
    routeRiskSegments,
    submitTrip,
    updateForm,
    selectRoute: setActiveRouteId,
    setForecastHour,
  };
}
