import { Cloud } from "lucide-react";

function WeatherTimeline({ trip, forecastHour, checkpoints, riskSegments, onChange }) {
  const highlightedSectionCount = riskSegments.filter(
    (segment) => segment.inSelectedHour,
  ).length;

  return (
    <div className="timeline">
      <div className="timeline-heading">
        <div>
          <span className="timeline-icon"><Cloud size={15} /></span>
          <strong>Weather timeline</strong>
          <span className="timeline-subtitle">Forecast at each checkpoint</span>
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
          onChange={(event) => onChange(Number(event.target.value))}
          style={{ "--progress": `${(forecastHour / 48) * 100}%` }}
        />
        <span>+48H</span>
      </div>

      {trip && (
        <div className="timeline-footer">
          <span>
            {checkpoints.length} checkpoint{checkpoints.length === 1 ? "" : "s"} / {highlightedSectionCount} route sections highlighted
          </span>
          <span>
            {new Date(
              new Date(trip.departure).getTime() + forecastHour * 3_600_000,
            ).toLocaleString([], {
              weekday: "short",
              hour: "numeric",
              minute: "2-digit",
            })}
          </span>
        </div>
      )}
    </div>
  );
}

export default WeatherTimeline;
