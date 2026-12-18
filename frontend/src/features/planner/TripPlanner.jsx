import {
  ArrowRight,
  CircleHelp,
  MapPin,
  RefreshCw,
  Route,
  ShieldCheck,
} from "lucide-react";

const CHECKPOINT_INTERVALS = [10, 25, 50];

function TripPlanner({ form, error, loading, onChange, onSubmit }) {
  return (
    <aside className="planner panel">
      <div className="panel-heading">
        <span className="heading-icon">
          <Route size={16} />
        </span>
        <div>
          <h2>Plan your trip</h2>
          <p>Set your route details below</p>
        </div>
        <div className="planner-help">
          <button
            className="help-button"
            type="button"
            aria-label="About trip planning"
            aria-describedby="planner-help-tooltip"
          >
            <CircleHelp size={16} className="help-icon" />
          </button>
          <div className="planner-help-tooltip" id="planner-help-tooltip" role="tooltip">
            Enter your trip details to compare truck routes. Weather risk is checked
            at each checkpoint using the forecast, arrival time, and truck load.
            Routes are ranked by severe risk, high risk, average risk, then travel time.
          </div>
        </div>
      </div>

      <form onSubmit={onSubmit} className="planner-form">
        <label className="field-label" htmlFor="trip-origin">ORIGIN</label>
        <div className="input-wrap">
          <MapPin className="field-icon start" size={17} />
          <input
            id="trip-origin"
            required
            value={form.origin}
            onChange={(event) => onChange("origin", event.target.value)}
            placeholder="City, state or ZIP"
          />
        </div>
        <div className="route-connector" />

        <label className="field-label" htmlFor="trip-destination">DESTINATION</label>
        <div className="input-wrap">
          <MapPin className="field-icon end" size={17} />
          <input
            id="trip-destination"
            required
            value={form.destination}
            onChange={(event) => onChange("destination", event.target.value)}
            placeholder="City, state or ZIP"
          />
        </div>

        <div className="form-grid">
          <div>
            <div className="departure-label-row">
              <label className="field-label" htmlFor="trip-departure">DEPARTURE</label>
              <span className="timezone-label">LOCAL TIME</span>
            </div>
            <input
              id="trip-departure"
              className="plain-input"
              required
              type="datetime-local"
              value={form.departure}
              onChange={(event) => onChange("departure", event.target.value)}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="trip-load">TRUCK LOAD</label>
            <div className="weight-input">
              <input
                id="trip-load"
                required
                type="number"
                min="1"
                value={form.load_lb}
                onChange={(event) => onChange("load_lb", event.target.value)}
              />
              <span>lb</span>
            </div>
          </div>
        </div>

        <div className="interval-section">
          <div className="interval-title">
            <span className="field-label">WEATHER CHECKPOINTS</span>
            <span className="interval-value">Every {form.interval_miles} mi</span>
          </div>
          <div className="segmented">
            {CHECKPOINT_INTERVALS.map((miles) => (
              <button
                type="button"
                className={Number(form.interval_miles) === miles ? "chosen" : ""}
                onClick={() => onChange("interval_miles", miles)}
                key={miles}
              >
                {miles} mi
              </button>
            ))}
          </div>
        </div>

        {error && <div role="alert" className="error-message">{error}</div>}

        <button className="submit-button" type="submit" disabled={loading}>
          {loading ? (
            <>
              <RefreshCw className="spin" size={17} /> Finding safer routes...
            </>
          ) : (
            <>
              <Route size={17} /> Find safer routes <ArrowRight size={15} />
            </>
          )}
        </button>
        <div className="secure-note">
          <ShieldCheck size={13} /> Your trip data stays private
        </div>
      </form>
    </aside>
  );
}

export default TripPlanner;
