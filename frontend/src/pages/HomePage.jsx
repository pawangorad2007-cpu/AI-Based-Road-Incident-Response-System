import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, Camera, CarFront,
  CheckCircle2, ChevronRight, CircleDot, Clock3, Cpu, Database, Droplets,
  FileVideo2, Flame, LayoutDashboard, Radar, Shield, ShieldAlert,
  Siren, TriangleAlert, Wifi, WifiOff,
} from "lucide-react";
import { api } from "../api/client";

const modules = [
  { icon: Camera, title: "Live monitoring", note: "Inspect a live camera feed", to: "/live", tint: "cyan" },
  { icon: FileVideo2, title: "Video analysis", note: "Review uploaded road footage", to: "/video-analysis", tint: "blue" },
  { icon: ShieldAlert, title: "Accident & motion", note: "Multi-frame collision heuristics", to: "/accident-detection", tint: "orange" },
  { icon: CarFront, title: "Number plate OCR", note: "Read plates from image evidence", to: "/number-plates", tint: "violet" },
];

function Ready({ ready }) {
  return <span className={`ready-pill ${ready ? "ready-pill-on" : "ready-pill-off"}`}><span />{ready ? "ACTIVE" : "MODEL NEEDED"}</span>;
}

export default function HomePage() {
  const [stats, setStats] = useState(null);
  const [models, setModels] = useState(null);
  const [online, setOnline] = useState(null);
  const [checkedAt, setCheckedAt] = useState(null);

  useEffect(() => {
    let mounted = true;
    const refresh = async () => {
      try {
        const [health, dashboard, status] = await Promise.all([
          api.getHealth(), api.getDashboardStats(), api.getModelsStatus(),
        ]);
        if (!mounted) return;
        setOnline(health.status === "ok");
        setStats(dashboard);
        setModels(status);
        setCheckedAt(new Date());
      } catch {
        if (mounted) setOnline(false);
      }
    };
    refresh();
    const timer = window.setInterval(refresh, 30000);
    return () => { mounted = false; window.clearInterval(timer); };
  }, []);

  const custom = models?.custom_classifiers || [];
  const find = (name) => custom.find((m) => m.category === name);
  const fire = find("fire");
  const flood = find("flood");
  const accident = find("accident");
  return (
    <div className="home-shell space-y-8">
      <section className="command-hero">
        <div className="hero-grid-glow" />
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-mark"><Radar size={14} /></span> AI-BASED SYSTEM <span className="eyebrow-slash">/</span> INCIDENT INTELLIGENCE</div>
          <h2>See the road.<br /><span>Respond sooner.</span></h2>
          <p className="hero-description">A local computer vision workbench for road scene monitoring, vehicle motion analysis and incident review. Model status and activity below come from the connected FastAPI service.</p>
          <div className="hero-actions">
            <Link to="/dashboard" className="hero-button hero-button-primary"><LayoutDashboard size={17} /> Open command dashboard <ArrowRight size={16} /></Link>
            <Link to="/live" className="hero-button hero-button-ghost"><Camera size={16} /> Start live monitoring</Link>
          </div>
          <div className="hero-footnote"><Shield size={14} /> Detection events are saved locally in SQLite for review.</div>
        </div>

        <div className="hero-visual" aria-label="Road monitoring system illustration">
          <div className="radar-ring radar-ring-outer" /><div className="radar-ring radar-ring-inner" />
          <div className="radar-sweep" />
          <div className="road-illustration"><div className="road-lane" /><div className="road-lane road-lane-two" /><div className="road-car"><CarFront size={25} /></div><div className="road-pin"><CircleDot size={14} /></div></div>
          <div className="visual-tag visual-tag-top"><span className="visual-tag-dot" /> VISION PIPELINE <strong>{online ? "READY" : online === false ? "OFFLINE" : "CHECKING"}</strong></div>
          <div className="visual-tag visual-tag-bottom"><Activity size={13} /> LOCAL INFERENCE <span>·</span> SQLITE</div>
          <div className="visual-coordinates">18°31' N<br />73°51' E</div>
        </div>
        <div className={`connection-ribbon ${online ? "connection-ribbon-on" : online === false ? "connection-ribbon-off" : ""}`}>
          {online ? <Wifi size={14} /> : online === false ? <WifiOff size={14} /> : <Activity size={14} className="animate-pulse" />}
          <span>{online ? "FastAPI connected" : online === false ? "FastAPI is not reachable" : "Connecting to FastAPI"}</span>
          <span className="connection-detail">{checkedAt ? `Checked ${checkedAt.toLocaleTimeString()}` : "Checking health and model status"}</span>
          {!online && online !== null && <code>Start backend on :8000</code>}
        </div>
      </section>

      <section className="home-section">
        <div className="section-heading"><div><div className="section-kicker">SYSTEM SNAPSHOT</div><h3>What’s running right now</h3></div><span className="live-note"><span /> LIVE FROM API</span></div>
        <div className="snapshot-grid">
          <div className="snapshot-card"><div className="snapshot-label"><Database size={15} /> SAVED INCIDENTS</div><strong>{stats ? stats.total_incidents ?? 0 : "—"}</strong><span>SQLite records</span><div className="snapshot-spark spark-blue"><i /><i /><i /><i /><i /><i /><i /></div></div>
          <div className="snapshot-card"><div className="snapshot-label"><Siren size={15} /> ACTIVE ALERTS</div><strong>{stats ? stats.active_alerts_count ?? stats.active_alerts?.length ?? 0 : "—"}</strong><span>Awaiting review</span><div className="snapshot-icon icon-orange"><TriangleAlert size={22} /></div></div>
          <div className="snapshot-card"><div className="snapshot-label"><CarFront size={15} /> ROAD DETECTOR</div><strong className="snapshot-word">{models?.object_detector?.loaded ? "READY" : models ? "OFFLINE" : "—"}</strong><span>YOLO road objects</span><div className="snapshot-icon icon-cyan"><CheckCircle2 size={22} /></div></div>
          <div className="snapshot-card"><div className="snapshot-label"><Clock3 size={15} /> LAST SYNC</div><strong className="snapshot-word">{checkedAt ? checkedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}</strong><span>Backend health check</span><div className="snapshot-icon icon-violet"><Activity size={22} /></div></div>
        </div>
      </section>

      <section className="home-section">
        <div className="section-heading"><div><div className="section-kicker">MODEL REGISTRY</div><h3>Capability status</h3></div><Link to="/classification" className="text-link">Inspect model details <ChevronRight size={15} /></Link></div>
        <div className="capability-grid">
          <div className="capability-card"><div className="capability-icon cap-cyan"><CarFront size={19} /></div><div className="capability-main"><div className="capability-title">People & vehicles</div><p>{models?.object_detector?.name || "YOLO road object detector"}</p></div><Ready ready={Boolean(models?.object_detector?.loaded)} /></div>
          <div className="capability-card"><div className="capability-icon cap-red"><Flame size={19} /></div><div className="capability-main"><div className="capability-title">Fire & smoke</div><p>{fire?.loaded ? `${fire.name} · ${fire.supported_classes?.join(", ")}` : "Requires compatible fire/smoke weights"}</p></div><Ready ready={Boolean(fire?.loaded)} /></div>
          <div className="capability-card"><div className="capability-icon cap-orange"><ShieldAlert size={19} /></div><div className="capability-main"><div className="capability-title">Accident & sudden movement</div><p>{models?.accident_heuristic?.loaded ? "Motion and overlap heuristic · possible incident" : "Analyzer unavailable"}{accident && !accident.loaded ? " · custom crash weights missing" : ""}</p></div><Ready ready={Boolean(models?.accident_heuristic?.loaded)} /></div>
          <div className="capability-card"><div className="capability-icon cap-blue"><Droplets size={19} /></div><div className="capability-main"><div className="capability-title">Flooding</div><p>{flood?.loaded ? flood.name : "No compatible trained flood model installed"}</p></div><Ready ready={Boolean(flood?.loaded)} /></div>
        </div>
        <p className="capability-footnote"><Cpu size={13} /> Accident alerts are heuristic candidates, not outputs from a trained crash classifier. Flood model is not installed. Only detections returned by active modules are recorded.</p>
      </section>

      <section className="home-section">
        <div className="section-heading"><div><div className="section-kicker">WORKSPACE</div><h3>Choose a workflow</h3></div><span className="section-subtitle">Open a module to inspect real input and results</span></div>
        <div className="workflow-grid">{modules.map(({ icon: Icon, title, note, to, tint }, i) => <Link key={to} to={to} className="workflow-card"><span className={`workflow-icon workflow-${tint}`}><Icon size={19} /></span><span className="workflow-number">0{i + 1}</span><strong>{title}</strong><p>{note}</p><span className="workflow-link">Open module <ArrowUpRight size={14} /></span></Link>)}</div>
      </section>

      {stats?.recent_incidents?.length > 0 && <section className="home-section"><div className="section-heading"><div><div className="section-kicker">RECENT ACTIVITY</div><h3>Latest saved incidents</h3></div><Link to="/history" className="text-link">View history <ChevronRight size={15} /></Link></div><div className="recent-list">{stats.recent_incidents.slice(0, 4).map((item) => <div className="recent-row" key={item.id}><span className="recent-marker" /><div><strong>{item.incident_type}</strong><span>{item.created_at}</span></div><span className={`severity-tag severity-${String(item.severity || "low").toLowerCase()}`}>{item.severity || "Unrated"}</span><span className="recent-confidence">{item.details?.confidence_basis ? `${(Number(item.confidence) * 100).toFixed(1)}%` : "—"}</span><ArrowDownRight className="recent-arrow" size={15} /></div>)}</div></section>}

      <footer className="home-footer"><span>AI-BASED ROAD INCIDENT RESPONSE SYSTEM <i>·</i> LOCAL WORKSPACE</span><span>FastAPI <i>+</i> React <i>+</i> SQLite</span></footer>
    </div>
  );
}
