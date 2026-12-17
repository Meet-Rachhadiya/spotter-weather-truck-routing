import { ArrowRight, CloudRain, Fuel, ShieldCheck, Wind } from "lucide-react";
import { ROUTE_COLORS } from "../../constants/weather.js";
import { formatDuration } from "../../utils/formatters.js";

function RoutesPlaceholder() {
  return (
    <div className="routes-placeholder">
      <div className="placeholder-line"><span /><span /><span /></div>
      <div className="placeholder-copy">
        <strong>Three ways to get there</strong>
        <span>Compare safety, time and distance side by side.</span>
      </div>
    </div>
  );
}

function RouteCard({ route, index, recommended, selected, onSelect }) {
  return (
    <button
      className={`route-card ${selected ? "selected" : ""} ${recommended ? "recommended" : ""}`}
      onClick={onSelect}
    >
      <span className="route-swatch" style={{ background: ROUTE_COLORS[index % ROUTE_COLORS.length] }} />
      <span className="route-info">
        <span className="route-name">
          {route.name}
          {recommended && (
            <span className="safest-tag"><ShieldCheck size={11} /> SAFEST</span>
          )}
        </span>
        <span className="route-meta">
          <span>{route.distance_miles} mi</span>
          <i /> <span>{formatDuration(route.duration_hours)}</span>
        </span>
      </span>
      <span className="route-risks">
        <span className="risk-stat">
          <b className="severe-text">{route.severe_miles}</b>
          <small>severe mi</small>
        </span>
        <span className="risk-stat">
          <b className="high-text">{route.high_miles}</b>
          <small>high mi</small>
        </span>
      </span>
      <ArrowRight size={14} className="route-chevron" />
    </button>
  );
}

function SelectedRouteSummary({ route }) {
  return (
    <div className="selected-summary">
      <div className="summary-head">
        <span>SELECTED ROUTE</span>
        <span className="avg-risk">
          AVG RISK <b>{route.average_risk.toFixed(1)}<small>/4</small></b>
        </span>
      </div>
      <div className="weather-summary">
        <span>
          <Wind size={14} />
          {Math.max(...route.checkpoints.map((point) => point.weather.wind_mph))} mph
          <small>peak wind</small>
        </span>
        <span>
          <CloudRain size={14} />
          {route.checkpoints.filter((point) => point.risk === "Low").length}/{route.checkpoints.length}
          <small>low-risk stops</small>
        </span>
        <span>
          <Fuel size={14} />
          {formatDuration(route.duration_hours)} <small>drive time</small>
        </span>
      </div>
    </div>
  );
}

function RouteComparison({ trip, selectedRoute, activeRouteId, loading, onSelectRoute }) {
  return (
    <section className="routes-section">
      <div className="routes-heading">
        <div>
          <h2>Route comparison</h2>
          <p>
            {trip
              ? `Ranked by weather risk, then travel time | ${trip.origin.label} to ${trip.destination.label}`
              : "Your route options will appear here"}
          </p>
        </div>
        {trip && <span className="rank-note"><ShieldCheck size={14} /> SAFEST FIRST</span>}
      </div>

      {!trip && !loading && <RoutesPlaceholder />}
      {trip?.routes.map((route, index) => (
        <RouteCard
          key={route.id}
          route={route}
          index={index}
          recommended={route.id === trip.recommendation}
          selected={route.id === activeRouteId}
          onSelect={() => onSelectRoute(route.id)}
        />
      ))}
      {selectedRoute && <SelectedRouteSummary route={selectedRoute} />}
    </section>
  );
}

export default RouteComparison;
