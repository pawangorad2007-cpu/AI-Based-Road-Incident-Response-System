import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

class AppRenderBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null, componentStack: "" };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("Incident Response System UI render failed:", error, info.componentStack);
    this.setState({ componentStack: info.componentStack || "" });
  }

  render() {
    if (this.state.error) {
      return (
        <main style={{ minHeight: "100vh", padding: 32, background: "#060b16", color: "#e2e8f0", fontFamily: "system-ui, sans-serif" }}>
          <section style={{ maxWidth: 760, margin: "48px auto", padding: 24, border: "1px solid #7f1d1d", borderRadius: 16, background: "#111827" }}>
            <p style={{ color: "#fca5a5", fontSize: 12, fontWeight: 700, letterSpacing: ".12em" }}>INCIDENT RESPONSE SYSTEM UI ERROR</p>
            <h1 style={{ margin: "12px 0", fontSize: 22 }}>The page could not finish rendering.</h1>
            <pre style={{ overflowWrap: "anywhere", whiteSpace: "pre-wrap", color: "#cbd5e1", fontSize: 13 }}>{String(this.state.error?.message || this.state.error)}</pre>
            {this.state.componentStack && <pre style={{ maxHeight: 260, overflow: "auto", overflowWrap: "anywhere", whiteSpace: "pre-wrap", color: "#94a3b8", fontSize: 11 }}>{this.state.componentStack}</pre>}
            <button onClick={() => window.location.reload()} style={{ marginTop: 14, padding: "9px 13px", border: 0, borderRadius: 8, background: "#059669", color: "white", cursor: "pointer" }}>Reload page</button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <AppRenderBoundary><App /></AppRenderBoundary>
  </React.StrictMode>
);
