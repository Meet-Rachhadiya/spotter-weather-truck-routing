import { useState } from "react";
import AppFooter from "./components/layout/AppFooter.jsx";
import PageIntro from "./components/layout/PageIntro.jsx";
import TopBar from "./components/layout/TopBar.jsx";
import RouteComparison from "./features/routes/RouteComparison.jsx";
import RouteMap from "./features/map/RouteMap.jsx";
import TripPlanner from "./features/planner/TripPlanner.jsx";
import WeatherTimeline from "./features/timeline/WeatherTimeline.jsx";
import { useTripPlanner } from "./features/trips/useTripPlanner.js";
import "leaflet/dist/leaflet.css";
import "./App.css";

function App() {
  const [mobilePlannerOpen, setMobilePlannerOpen] = useState(false);
  const {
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
    selectRoute,
    setForecastHour,
  } = useTripPlanner();

  return (
    <main className="app-shell">
      <TopBar
        plannerOpen={mobilePlannerOpen}
        onTogglePlanner={() => setMobilePlannerOpen((open) => !open)}
      />
      <PageIntro />

      <div className={`workspace ${mobilePlannerOpen ? "planner-open" : ""}`}>
        <TripPlanner
          form={form}
          error={error}
          loading={loading}
          onChange={updateForm}
          onSubmit={submitTrip}
        />

        <section className="map-panel">
          <RouteMap
            trip={trip}
            loading={loading}
            activeRouteId={activeRouteId}
            checkpoints={visibleCheckpoints}
            riskSegments={routeRiskSegments}
            onSelectRoute={selectRoute}
          />
          <WeatherTimeline
            trip={trip}
            forecastHour={forecastHour}
            checkpoints={visibleCheckpoints}
            riskSegments={routeRiskSegments}
            onChange={setForecastHour}
          />
          <RouteComparison
            trip={trip}
            selectedRoute={selectedRoute}
            activeRouteId={activeRouteId}
            loading={loading}
            onSelectRoute={selectRoute}
          />
          <AppFooter />
        </section>
      </div>
    </main>
  );
}

export default App;
