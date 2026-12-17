import { Compass, Menu, X } from "lucide-react";

function TopBar({ plannerOpen, onTogglePlanner }) {
  return (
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
          onClick={onTogglePlanner}
          aria-label="Toggle trip planner"
          aria-expanded={plannerOpen}
        >
          {plannerOpen ? <X size={19} /> : <Menu size={19} />}
        </button>
      </div>
    </header>
  );
}

export default TopBar;
