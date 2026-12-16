import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import {
  CircleHelp,
  Cloud,
  CloudRain,
  Compass,
  Fuel,
  LocateFixed,
  MapPin,
  Menu,
  Navigation,
  RefreshCw,
  Route,
  ShieldCheck,
  Truck,
  Wind,
  X,
} from "lucide-react";
import {
  CircleMarker,
  MapContainer,
  Polyline,
  TileLayer,
  Tooltip,
  useMap,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import "./App.css";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://127.0.0.1:8000/api",
});
const COLORS = {
  Low: "#45a987",
  Moderate: "#d8a749",
  High: "#ed844d",
  Severe: "#dc5c55",
  "No Travel": "#9e3844",
};
const routeColors = ["#2563eb", "#7955d9", "#e58840"];
function localDateTimeInputValue(date) {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 16);
}

const initialDate = localDateTimeInputValue(new Date());

function FitRoutes({ routes, onMapReady }) {
  const map = useMap();
  useEffect(() => {
    onMapReady(map);
    if (routes?.length) {
      const coordinates = routes.flatMap((route) =>
        route.geometry.map(([lon, lat]) => [lat, lon]),
      );
      map.fitBounds(coordinates, { padding: [38, 38] });
    }
  }, [map, routes, onMapReady]);
  return null;
}

function formatDuration(hours) {
  const total = Math.round(hours * 60);
  return `${Math.floor(total / 60)}h ${total % 60}m`;
}

function App() {
  const [form, setForm] = useState({
    origin: "",
    destination: "",
    departure: initialDate,
    load_lb: "28000",
    interval_miles: 25,
  });
  const [trip, setTrip] = useState(null);
  const [active, setActive] = useState(null);
  const [forecastHour, setForecastHour] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mapInstance, setMapInstance] = useState(null);

  const visibleCheckpoints = useMemo(() => {
    if (!trip) return [];
    return trip.routes.flatMap((route) =>
      route.checkpoints
        .filter((point) => {
          const elapsed =
            (new Date(point.arrival) - new Date(trip.departure)) / 3600000;
          return elapsed >= forecastHour && elapsed <= forecastHour + 1;
        })
        .map((point) => ({ ...point, routeId: route.id })),
    );
  }, [trip, forecastHour]);

  const routeRiskSegments = useMemo(() => {
    if (!trip) return [];
    return trip.routes.flatMap((route, routeIndex) =>
      (route.risk_segments || []).map((segment, segmentIndex) => {
        const elapsed =
          (new Date(segment.arrival) - new Date(trip.departure)) / 3600000;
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

  async function submit(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setTrip(null);
    try {
      const { data } = await api.post("/routes/", {
        ...form,
        load_lb: Number(form.load_lb),
        interval_miles: Number(form.interval_miles),
        departure: new Date(form.departure).toISOString(),
      });
      setTrip(data);
      setActive(data.recommendation);
      setForecastHour(0);
    } catch (err) {
      setError(
        err.response?.data?.error ||
          Object.values(err.response?.data?.errors || {}).join(" ") ||
          "Could not plan this trip. Check the locations and try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  function change(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }
  const selected = trip?.routes.find((route) => route.id === active);

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="Spotter home">
          <span className="brand-mark">
            <Compass size={19} strokeWidth={2.5} />
          </span>
          <span>
            spotter<span className="brand-period">.</span>
          </span>
        </a>
        <div className="topbar-right">
          <span className="live-status">
            <i /> LIVE WEATHER
          </span>
          <span className="divider" />
          <span className="workspace-label">Fleet workspace</span>
          <button
            className="menu-toggle"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Toggle trip planner"
          >
            {mobileOpen ? <X size={19} /> : <Menu size={19} />}
          </button>
        </div>
      </header>
      <section className="intro">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-icon">
              <Navigation size={12} />
            </span>{" "}
            SMART ROUTE PLANNER <span className="eyebrow-line" />
          </div>
          <h1>
            Every mile, <em>better planned.</em>
          </h1>
          <p>Weather-aware routing built for the road ahead.</p>
        </div>
        <div className="intro-note">
          <ShieldCheck size={16} />
          <span>Built for safer miles</span>
        </div>
      </section>
      <div className={`workspace ${mobileOpen ? "planner-open" : ""}`}>
        <aside className="planner panel">
          <div className="panel-heading">
            <span className="heading-icon">
              <Route size={16} />
            </span>
            <div>
              <h2>Plan your trip</h2>
              <p>Set your route details below</p>
            </div>
            <CircleHelp size={16} className="help-icon" />
          </div>
          <form onSubmit={submit} className="planner-form">
            <label className="field-label">ORIGIN</label>
            <div className="input-wrap">
              <MapPin className="field-icon start" size={17} />
              <input
                required
                value={form.origin}
                onChange={(e) => change("origin", e.target.value)}
                placeholder="City, state or ZIP"
              />
            </div>
            <div className="route-connector" />
            <label className="field-label">DESTINATION</label>
            <div className="input-wrap">
              <MapPin className="field-icon end" size={17} />
              <input
                required
                value={form.destination}
                onChange={(e) => change("destination", e.target.value)}
                placeholder="City, state or ZIP"
              />
            </div>
            <div className="form-grid">
              <div>
                <div className="departure-label-row">
                  <label className="field-label">DEPARTURE</label>
                  <span className="timezone-label">LOCAL TIME</span>
                </div>
                <input
                  className="plain-input"
                  required
                  type="datetime-local"
                  value={form.departure}
                  onChange={(e) => change("departure", e.target.value)}
                />
              </div>
              <div>
                <label className="field-label">TRUCK LOAD</label>
                <div className="weight-input">
                  <input
                    required
                    type="number"
                    min="1"
                    value={form.load_lb}
                    onChange={(e) => change("load_lb", e.target.value)}
                  />
                  <span>lb</span>
                </div>
              </div>
            </div>
            <div className="interval-section">
              <div className="interval-title">
                <span className="field-label">WEATHER CHECKPOINTS</span>
                <span className="interval-value">
                  Every {form.interval_miles} mi
                </span>
              </div>
              <div className="segmented">
                {[10, 25, 50].map((miles) => (
                  <button
                    type="button"
                    className={
                      Number(form.interval_miles) === miles ? "chosen" : ""
                    }
                    onClick={() => change("interval_miles", miles)}
                    key={miles}
                  >
                    {miles} mi
                  </button>
                ))}
              </div>
            </div>
            {error && (
              <div role="alert" className="error-message">
                {error}
              </div>
            )}
            <button className="submit-button" type="submit" disabled={loading}>
              {loading ? (
                <>
                  <RefreshCw className="spin" size={17} /> Finding safer
                  routesÃ¯Â¿Â½
                </>
              ) : (
                <>
                  <Route size={17} /> Find safer routes <span>?</span>
                </>
              )}
            </button>
            <div className="secure-note">
              <ShieldCheck size={13} /> Your trip data stays private
            </div>
          </form>
        </aside>
        <section className="map-panel">
          <div className="map-topline">
            <div className="map-caption">
              <span className="map-dot" />
              <span>ROUTE OVERVIEW</span>
              {trip && (
                <span className="route-count">
                  {trip.routes.length} ROUTES FOUND
                </span>
              )}
            </div>
            <button
              className="map-action"
              onClick={() => {
                if (trip?.routes.length)
                  mapInstance?.fitBounds(
                    trip.routes.flatMap((route) =>
                      route.geometry.map(([lon, lat]) => [lat, lon]),
                    ),
                    { padding: [38, 38] },
                  );
                else mapInstance?.setView([39.5, -98.35], 4);
              }}
            >
              <LocateFixed size={15} /> Recenter
            </button>
          </div>
          <div className="map-wrap">
            <MapContainer
              center={[39.5, -98.35]}
              zoom={4}
              scrollWheelZoom
              className="leaflet-map"
            >
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              {trip && (
                <FitRoutes routes={trip.routes} onMapReady={setMapInstance} />
              )}
              {trip?.routes.map((route, idx) => (
                <Polyline
                  key={route.id}
                  positions={route.geometry.map(([lon, lat]) => [lat, lon])}
                  pathOptions={{
                    color:
                      route.id === active ? routeColors[idx % 3] : "#96a1b4",
                    weight: route.id === active ? 6 : 4,
                    opacity: route.id === active ? 0.95 : 0.62,
                  }}
                  eventHandlers={{ click: () => setActive(route.id) }}
                />
              ))}
              {routeRiskSegments.map((segment) => (
                <Polyline
                  key={`${segment.routeId}-risk-${segment.segmentIndex}`}
                  positions={segment.coordinates.map(([lon, lat]) => [lat, lon])}
                  pathOptions={{
                    color: COLORS[segment.risk],
                    weight: segment.routeId === active ? 6 : 4,
                    opacity: segment.inSelectedHour
                      ? segment.routeId === active
                        ? 0.98
                        : 0.78
                      : segment.routeId === active
                        ? 0.3
                        : 0.14,
                    lineCap: "round",
                    lineJoin: "round",
                  }}
                  eventHandlers={{ click: () => setActive(segment.routeId) }}
                >
                  <Tooltip sticky>
                    <strong>{segment.risk} risk</strong>
                    <br />
                    Mile {segment.mile_start} - {segment.mile_end}
                    <br />
                    ETA {new Date(segment.arrival).toLocaleTimeString([], {
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </Tooltip>
                </Polyline>
              ))}
              {visibleCheckpoints.map((point) => (
                <CircleMarker
                  key={`${point.routeId}-${point.mile}`}
                  center={[point.lat, point.lon]}
                  radius={point.routeId === active ? 7 : 5}
                  pathOptions={{
                    color: "#fff",
                    weight: 2,
                    fillColor: COLORS[point.risk],
                    fillOpacity: 1,
                  }}
                >
                  <Tooltip direction="top">
                    <strong>{point.risk}</strong>
                    <br />
                    Mile {point.mile} Ã¯Â¿Â½ {point.weather.wind_mph} mph wind
                    <br />
                    Rain {point.weather.rain_in_hr} in/hr Ã¯Â¿Â½ Snow{" "}
                    {point.weather.snow_in_hr} in/hr
                    <br />
                    ETA{" "}
                    {new Date(point.arrival).toLocaleTimeString([], {
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </Tooltip>
                </CircleMarker>
              ))}
            </MapContainer>
            {!trip && !loading && (
              <div className="map-empty">
                <div className="empty-illustration">
                  <Route size={30} />
                  <span className="empty-sun">Ã¯Â¿Â½</span>
                </div>
                <h3>Your next trip, in a clearer light.</h3>
                <p>
                  Enter your route details to compare real-time weather across
                  three driving options.
                </p>
                <div className="empty-badges">
                  <span>
                    <CloudRain size={13} /> Weather along the way
                  </span>
                  <span>
                    <Truck size={13} /> Load-aware risk
                  </span>
                </div>
              </div>
            )}
            {loading && (
              <div className="map-loading">
                <RefreshCw size={20} className="spin" />
                <span>Checking routes and forecastÃ¯Â¿Â½</span>
              </div>
            )}
            <div className="map-legend">
              <span className="legend-title">ROUTE RISK</span>
              {Object.entries(COLORS).map(([label, color]) => (
                <span key={label} className="legend-item">
                  <i style={{ background: color }} />
                  {label}
                </span>
              ))}
            </div>
            <div className="map-scale">
              Ã¯Â¿Â½ CARTO Ã¯Â¿Â½ Ã¯Â¿Â½ OpenStreetMap
            </div>
          </div>
          <div className="timeline">
            <div className="timeline-heading">
              <div>
                <span className="timeline-icon">
                  <Cloud size={15} />
                </span>
                <strong>Weather timeline</strong>
                <span className="timeline-subtitle">
                  Forecast at each checkpoint
                </span>
              </div>
              <span className="time-badge">
                +{String(forecastHour).padStart(2, "0")}:00 <span>HRS</span>
              </span>
            </div>
            <div className="slider-wrap">
              <span>NOW</span>
              <input
                aria-label="Forecast hour"
                type="range"
                min="0"
                max="48"
                value={forecastHour}
                onChange={(e) => setForecastHour(Number(e.target.value))}
                style={{ "--progress": `${(forecastHour / 48) * 100}%` }}
              />
              <span>+48H</span>
            </div>
            {trip && (
              <div className="timeline-footer">
                <span>
                  {visibleCheckpoints.length} checkpoint
                  {visibleCheckpoints.length === 1 ? "" : "s"} / {routeRiskSegments.filter((segment) => segment.inSelectedHour).length} route sections highlighted
                </span>
                <span>
                  {new Date(
                    new Date(trip.departure).getTime() + forecastHour * 3600000,
                  ).toLocaleString([], {
                    weekday: "short",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </span>
              </div>
            )}
          </div>
          <section className="routes-section">
            <div className="routes-heading">
              <div>
                <h2>Route comparison</h2>
                <p>
                  {trip
                    ? `Ranked by weather risk, then travel time Ã¯Â¿Â½ ${trip.origin.label} to ${trip.destination.label}`
                    : "Your route options will appear here"}
                </p>
              </div>
              {trip && (
                <span className="rank-note">
                  <ShieldCheck size={14} /> SAFEST FIRST
                </span>
              )}
            </div>
            {!trip && !loading && (
              <div className="routes-placeholder">
                <div className="placeholder-line">
                  <span />
                  <span />
                  <span />
                </div>
                <div className="placeholder-copy">
                  <strong>Three ways to get there</strong>
                  <span>Compare safety, time and distance side by side.</span>
                </div>
              </div>
            )}
            {trip?.routes.map((route, idx) => (
              <button
                key={route.id}
                className={`route-card ${route.id === active ? "selected" : ""} ${route.id === trip.recommendation ? "recommended" : ""}`}
                onClick={() => setActive(route.id)}
              >
                <span
                  className="route-swatch"
                  style={{ background: routeColors[idx % 3] }}
                />
                <span className="route-info">
                  <span className="route-name">
                    {route.name}
                    {route.id === trip.recommendation && (
                      <span className="safest-tag">
                        <ShieldCheck size={11} /> SAFEST
                      </span>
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
                <span className="route-chevron">?</span>
              </button>
            ))}
            {selected && (
              <div className="selected-summary">
                <div className="summary-head">
                  <span>SELECTED ROUTE</span>
                  <span className="avg-risk">
                    AVG RISK{" "}
                    <b>
                      {selected.average_risk.toFixed(1)}
                      <small>/4</small>
                    </b>
                  </span>
                </div>
                <div className="weather-summary">
                  <span>
                    <Wind size={14} />
                    {Math.max(
                      ...selected.checkpoints.map((p) => p.weather.wind_mph),
                    )}{" "}
                    mph <small>peak wind</small>
                  </span>
                  <span>
                    <CloudRain size={14} />
                    {
                      selected.checkpoints.filter((p) => p.risk === "Low")
                        .length
                    }
                    /{selected.checkpoints.length} <small>low-risk stops</small>
                  </span>
                  <span>
                    <Fuel size={14} />
                    {formatDuration(selected.duration_hours)}{" "}
                    <small>drive time</small>
                  </span>
                </div>
              </div>
            )}
          </section>
          <footer className="app-footer">
            <span>
              <span className="footer-brand">spotter.</span> Weather-aware
              logistics
            </span>
            <span>Weather forecasts by Open-Meteo</span>
          </footer>
        </section>
      </div>
    </main>
  );
}

export default App;