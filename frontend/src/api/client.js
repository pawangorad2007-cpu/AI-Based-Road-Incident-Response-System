const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

async function request(path, options = {}) {
  const url = `${API_BASE}${path}`;
  let response;
  try {
    response = await fetch(url, options);
  } catch (err) {
    throw new Error(
      `Cannot connect to FastAPI backend (${err?.message || "Network error"}). Ensure the backend server is running on port 8000.`
    );
  }

  const contentType = response.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  const payload = isJson ? await response.json().catch(() => null) : await response.text().catch(() => "");

  if (!response.ok) {
    const detail =
      (payload && typeof payload === "object" && (payload.detail || payload.message)) ||
      (typeof payload === "string" && payload) ||
      `Request failed with status ${response.status}`;
    throw new Error(detail);
  }
  return payload;
}

export const api = {
  getHealth: () => request("/api/health"),
  getDashboardStats: () => request("/api/dashboard/stats"),
  getModelsStatus: () => request("/api/models/status"),
  reloadModels: () => request("/api/models/reload", { method: "POST" }),

  getSeverityConfig: () => request("/api/severity/config"),
  updateSeverityConfig: (data) =>
    request("/api/severity/config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }),

  getAccidentConfig: () => request("/api/monitoring/accident-config"),
  updateAccidentConfig: (data) =>
    request("/api/monitoring/accident-config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }),

  processLiveFrame: (formData) =>
    request("/api/monitoring/frame", {
      method: "POST",
      body: formData,
    }),

  resetMonitoringSession: (sessionId) => {
    const fd = new FormData();
    fd.append("session_id", sessionId);
    return request("/api/monitoring/session/reset", { method: "POST", body: fd });
  },

  uploadVideo: (file) => {
    const fd = new FormData();
    fd.append("file", file);
    return request("/api/videos/upload", { method: "POST", body: fd });
  },

  startVideoJob: (jobId, { frameStride = 3, runOcr = true } = {}) => {
    const fd = new FormData();
    fd.append("frame_stride", String(frameStride));
    fd.append("run_ocr", String(runOcr));
    return request(`/api/videos/jobs/${jobId}/start`, { method: "POST", body: fd });
  },

  stopVideoJob: (jobId) =>
    request(`/api/videos/jobs/${jobId}/stop`, { method: "POST" }),

  getVideoJob: (jobId) => request(`/api/videos/jobs/${jobId}`),
  listVideoJobs: () => request("/api/videos/jobs"),

  listIncidents: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "" && v !== "all") {
        qs.set(k, String(v));
      }
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request(`/api/incidents${suffix}`);
  },

  deleteIncident: (id) => request(`/api/incidents/${id}`, { method: "DELETE" }),

  getAlerts: (limit = 25) => request(`/api/incidents/alerts?limit=${limit}`),
  acknowledgeIncident: (id) =>
    request(`/api/incidents/${id}/acknowledge`, { method: "POST" }),
  acknowledgeAllAlerts: () =>
    request("/api/incidents/acknowledge-all", { method: "POST" }),

  classifyImage: (file, { saveToDb = true, runOcr = true } = {}) => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("save_to_db", String(saveToDb));
    fd.append("run_ocr", String(runOcr));
    return request("/api/incidents/classify-image", { method: "POST", body: fd });
  },

  recognizePlate: (file, saveToDb = true) => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("save_to_db", String(saveToDb));
    return request("/api/plates/recognize", { method: "POST", body: fd });
  },

  getPlateHistory: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set("search", params.search);
    if (params.recognizedOnly) qs.set("recognized_only", "true");
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request(`/api/plates/history${suffix}`);
  },
};

export function resolveAssetUrl(path) {
  if (!path) return null;
  if (path.startsWith("http://") || path.startsWith("https://") || path.startsWith("data:")) {
    return path;
  }
  return `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
}

export function getAlertsWebSocketUrl() {
  if (API_BASE && (API_BASE.startsWith("http://") || API_BASE.startsWith("https://"))) {
    return `${API_BASE.replace(/^http/, "ws")}/ws/alerts`;
  }
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}/ws/alerts`;
}
