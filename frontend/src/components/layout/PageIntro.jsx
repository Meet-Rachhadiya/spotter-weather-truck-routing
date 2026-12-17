import { Navigation, ShieldCheck } from "lucide-react";

function PageIntro() {
  return (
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
  );
}

export default PageIntro;
