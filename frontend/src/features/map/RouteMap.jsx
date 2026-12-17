import { useEffect, useState } from "react";
import { divIcon } from "leaflet";
import { useMap } from "react-leaflet";
import {
  CircleMarker,
  MapContainer,
  Marker,
  Polyline,
  TileLayer,
  Tooltip,
} from "react-leaflet";
import {
  CloudRain,
  LocateFixed,
  RefreshCw,
  Route as RouteIcon,
  Truck,
  X,
} from "lucide-react";
import { DEFAULT_MAP_VIEW, ROUTE_COLORS, WEATHER_RISK_COLORS } from "../../constants/weather.js";
import { formatLocalTime } from "../../utils/formatters.js";

const destinationPinIcon = divIcon({
  className: "destination-pin-icon",
  html: '<svg viewBox="0 0 28 38" role="img" aria-label="Destination"><path d="M14 37s12-13.1 12-23A12 12 0 1 0 2 14c0 9.9 12 23 12 23Z" fill="#e34f4f" stroke="#fff" stroke-width="2"/><circle cx="14" cy="14" r="4.5" fill="#fff"/></svg>',
  iconSize: [28, 38],
  iconAnchor: [14, 37],
});

function FitRoutes({ routes, onMapReady }) {
  const map = useMap();

  useEffect(() => {
    onMapReady(map);
    if (routes?.length) {
      const coordinates = routes.flatMap((route) =>
        route.geometry.map(([longitude, latitude]) => [latitude, longitude]),
      );
      map.fitBounds(coordinates, { padding: [38, 38] });
    }
  }, [map, routes, onMapReady]);

  return null;
}

function MapContents({
  trip,
  activeRouteId,
  checkpoints,
  riskSegments,
  onSelectRoute,
  onMapReady,
}) {
  const destinationRoute = trip?.routes.find((route) => route.id === activeRouteId)
    || trip?.routes[0];
  const routeGeometry = destinationRoute?.geometry;
  const origin = routeGeometry?.[0];
  const destination = routeGeometry?.[routeGeometry.length - 1];

  return (
    <MapContainer
      center={DEFAULT_MAP_VIEW.center}
      zoom={DEFAULT_MAP_VIEW.zoom}
      scrollWheelZoom
      className="leaflet-map"
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {trip && <FitRoutes routes={trip.routes} onMapReady={onMapReady} />}

      {trip?.routes.map((route, index) => (
        <Polyline
          key={route.id}
          positions={route.geometry.map(([longitude, latitude]) => [latitude, longitude])}
          pathOptions={{
            color: route.id === activeRouteId ? ROUTE_COLORS[index % 3] : "#96a1b4",
            weight: route.id === activeRouteId ? 6 : 4,
            opacity: route.id === activeRouteId ? 0.95 : 0.62,
          }}
          eventHandlers={{ click: () => onSelectRoute(route.id) }}
        />
      ))}

      {riskSegments.map((segment) => (
        <Polyline
          key={`${segment.routeId}-risk-${segment.segmentIndex}`}
          positions={segment.coordinates.map(([longitude, latitude]) => [latitude, longitude])}
          pathOptions={{
            color: WEATHER_RISK_COLORS[segment.risk],
            weight: segment.routeId === activeRouteId ? 6 : 4,
            opacity: segment.inSelectedHour
              ? segment.routeId === activeRouteId ? 0.98 : 0.78
              : segment.routeId === activeRouteId ? 0.3 : 0.14,
            lineCap: "round",
            lineJoin: "round",
          }}
          eventHandlers={{ click: () => onSelectRoute(segment.routeId) }}
        >
          <Tooltip sticky>
            <strong>{segment.risk} risk</strong>
            <br />
            Mile {segment.mile_start} - {segment.mile_end}
            <br />
            ETA {formatLocalTime(segment.arrival)}
          </Tooltip>
        </Polyline>
      ))}

      {checkpoints.map((point) => (
        <CircleMarker
          key={`${point.routeId}-${point.mile}`}
          center={[point.lat, point.lon]}
          radius={point.routeId === activeRouteId ? 7 : 5}
          pathOptions={{
            color: "#fff",
            weight: 2,
            fillColor: WEATHER_RISK_COLORS[point.risk],
            fillOpacity: 1,
          }}
        >
          <Tooltip direction="top">
            <strong>{point.risk}</strong>
            <br />
            Mile {point.mile} | {point.weather.wind_mph} mph wind
            <br />
            Rain {point.weather.rain_in_hr} in/hr | Snow {point.weather.snow_in_hr} in/hr
            <br />
            ETA {formatLocalTime(point.arrival)}
          </Tooltip>
        </CircleMarker>
      ))}

      {destination && (
        <Marker
          position={[destination[1], destination[0]]}
          icon={destinationPinIcon}
          zIndexOffset={1000}
        >
          <Tooltip direction="top">Destination</Tooltip>
        </Marker>
      )}

      {origin && (
        <CircleMarker
          center={[origin[1], origin[0]]}
          radius={6}
          pathOptions={{
            color: "#ffffff",
            weight: 2,
            fillColor: "#2563eb",
            fillOpacity: 1,
          }}
          bubblingMouseEvents={false}
        >
          <Tooltip direction="top">Start</Tooltip>
        </CircleMarker>
      )}
    </MapContainer>
  );
}

function MapEmptyState({ onDismiss }) {
  return (
    <div className="map-empty">
      <button
        type="button"
        className="empty-dismiss"
        onClick={onDismiss}
        aria-label="Close map introduction"
        title="Close"
      >
        <X size={16} />
      </button>
      <div className="empty-illustration"><RouteIcon size={30} /></div>
      <h3>Your next trip, in a clearer light.</h3>
      <p>
        Enter your route details to compare real-time weather across three driving options.
      </p>
      <div className="empty-badges">
        <span><CloudRain size={13} /> Weather along the way</span>
        <span><Truck size={13} /> Load-aware risk</span>
      </div>
    </div>
  );
}

function MapLegend() {
  return (
    <div className="map-legend">
      <span className="legend-title">ROUTE RISK</span>
      {Object.entries(WEATHER_RISK_COLORS).map(([label, color]) => (
        <span key={label} className="legend-item">
          <i style={{ background: color }} />
          {label}
        </span>
      ))}
    </div>
  );
}

function RouteMap({ trip, loading, activeRouteId, checkpoints, riskSegments, onSelectRoute }) {
  const [map, setMap] = useState(null);
  const [showEmptyState, setShowEmptyState] = useState(true);

  function recenter() {
    const coordinates = trip.routes.flatMap((route) =>
      route.geometry.map(([longitude, latitude]) => [latitude, longitude]),
    );
    map?.fitBounds(coordinates, { padding: [38, 38] });
  }

  return (
    <>
      <div className="map-topline">
        <div className="map-caption">
          <span className="map-dot" />
          <span>ROUTE OVERVIEW</span>
          {trip && <span className="route-count">{trip.routes.length} ROUTES FOUND</span>}
        </div>
        {trip?.routes.length > 0 && (
          <button className="map-action" onClick={recenter}>
            <LocateFixed size={15} /> Recenter
          </button>
        )}
      </div>
      <div className="map-wrap">
        <MapContents
          trip={trip}
          activeRouteId={activeRouteId}
          checkpoints={checkpoints}
          riskSegments={riskSegments}
          onSelectRoute={onSelectRoute}
          onMapReady={setMap}
        />
        {!trip && !loading && showEmptyState && (
          <MapEmptyState onDismiss={() => setShowEmptyState(false)} />
        )}
        {loading && (
          <div className="map-loading">
            <RefreshCw size={20} className="spin" />
            <span>Checking routes and forecast...</span>
          </div>
        )}
        <MapLegend />
      </div>
    </>
  );
}

export default RouteMap;
