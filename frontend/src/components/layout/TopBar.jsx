import { Compass } from "lucide-react";

function TopBar() {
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
      </div>
    </header>
  );
}

export default TopBar;
