import React, { useEffect, useState } from "react";
import { CheckCircle2, Cpu, Layers, Rocket, Wrench } from "lucide-react";
import { api } from "../api/client";

const TECH_STACK = [
  { group: "Frontend", items: "React.js, Vite, Tailwind CSS, Recharts, Lucide Icons" },
  { group: "Backend", items: "Python, FastAPI, Uvicorn, Pydantic REST APIs" },
  { group: "AI & Computer Vision", items: "OpenCV, Ultralytics YOLOv8, EasyOCR, NumPy" },
  { group: "Database", items: "SQLite (persistent local relational storage)" },
];

const MODULES = [
  "Video Processing & Frame Extraction (video_processing/)",
  "Road Object & Vehicle Detection (YOLOv8n)",
  "Multi-Frame Accident & Sudden Movement Analysis",
  "Number Plate Localization & EasyOCR Recognition (ocr/)",
  "Incident Classification (Accident, Fire & Smoke, Flooding)",
  "Rule-Based Preliminary Severity Assessment",
  "SQLite Persistence & Evidence Management (database/, evidence/)",
];

export default function AboutProjectPage() {
  const [modelsStatus, setModelsStatus] = useState(null);

  useEffect(() => {
    api.getModelsStatus().then(setModelsStatus).catch(() => {});
  }, []);

  return (
    <div className="space-y-6">
      <div className="panel p-6 sm:p-8 space-y-4">
        <span className="inline-flex items-center gap-2 rounded-full border border-blue-500/35 bg-blue-500/10 px-3 py-1 text-xs font-semibold text-blue-300">
          <Cpu className="h-3.5 w-3.5" /> Project Documentation & Scope
        </span>
        <h2 className="text-2xl font-bold text-white">AI-Based Road Incident Response System</h2>
        <p className="text-sm leading-relaxed text-slate-300">
          This college minor project implements an automated road safety monitoring platform capable of
          analyzing live camera streams, uploaded traffic videos, and static vehicle/road images to detect
          accidents, sudden vehicle movements, vehicle license plates, and classified road hazards along with
          real-time preliminary severity assessment.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="panel p-6 space-y-3">
          <h3 className="text-base font-semibold text-white">Problem Statement</h3>
          <p className="text-sm leading-relaxed text-slate-400">
            Manual monitoring of roadside CCTV feeds is slow, fatigue-prone, and delays incident awareness.
            Automated computer vision pipelines can continuously inspect traffic streams to highlight potential
            collisions, sudden anomalous movements, fire or flooding hazards, and readable vehicle number plates
            with structured evidence logging.
          </p>
        </div>

        <div className="panel p-6 space-y-3">
          <h3 className="text-base font-semibold text-white">Current-Semester Objectives</h3>
          <ul className="space-y-2 text-sm text-slate-300">
            <li>
              <strong className="text-blue-400">Objective 1:</strong> Detect road accidents and collisions,
              sudden movements, and vehicle number plates using AI/ML, Computer Vision, and OCR.
            </li>
            <li>
              <strong className="text-cyan-400">Objective 2:</strong> Detect and classify road incidents
              such as accidents, fire, and flooding using AI/ML, and assess their severity in real time.
            </li>
          </ul>
        </div>
      </div>

      {/* Technologies & Modules */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="panel p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-blue-400" />
            <h3 className="text-base font-semibold text-white">Technologies Used</h3>
          </div>
          <div className="space-y-3">
            {TECH_STACK.map((t) => (
              <div key={t.group} className="panel-subtle p-3.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-blue-400">{t.group}</p>
                <p className="mt-1 text-sm text-slate-200">{t.items}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="panel p-6 space-y-4">
          <h3 className="text-base font-semibold text-white">Main System Modules</h3>
          <ul className="space-y-2.5 text-sm text-slate-300">
            {MODULES.map((m) => (
              <li key={m} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>{m}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Transparent Model Status Matrix */}
      <div className="panel p-6 space-y-4">
        <h3 className="text-base font-semibold text-white">
          AI Model & Dataset Readiness Matrix
        </h3>
        <p className="text-xs text-slate-400">
          Explicit separation between implemented heuristics, pretrained models, and features requiring custom-trained YOLO weights.
        </p>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="panel-subtle p-4 space-y-1">
            <span className="text-xs font-semibold text-emerald-400">PRETRAINED MODEL ACTIVE</span>
            <p className="text-sm font-semibold text-white">YOLOv8n Road Object Detector</p>
            <p className="text-xs text-slate-400">
              Detects cars, buses, trucks, motorcycles, bicycles, pedestrians, and road signals (`ai_models/pretrained/yolov8n.pt`).
            </p>
          </div>
          <div className="panel-subtle p-4 space-y-1">
            <span className="text-xs font-semibold text-emerald-400">PRETRAINED MODEL ACTIVE</span>
            <p className="text-sm font-semibold text-white">OpenCV Plate Localization + EasyOCR</p>
            <p className="text-xs text-slate-400">
              Crops candidate plate regions, applies CLAHE enhancement, and recognizes alphanumeric plate text.
            </p>
          </div>
          <div className="panel-subtle p-4 space-y-1">
            <span className="text-xs font-semibold text-blue-400">FULLY IMPLEMENTED HEURISTIC</span>
            <p className="text-sm font-semibold text-white">Multi-Frame Sudden Movement & Collision</p>
            <p className="text-xs text-slate-400">
              Tracks vehicle trajectories across consecutive frames to prevent false positives on normal overlaps.
            </p>
          </div>
          <div className="panel-subtle p-4 space-y-1">
            <span className="text-xs font-semibold text-amber-400">
              {modelsStatus?.custom_classifiers?.every((c) => c.loaded)
                ? "CUSTOM MODELS LOADED"
                : "REQUIRES CUSTOM TRAINED WEIGHTS"}
            </span>
            <p className="text-sm font-semibold text-white">Fire & Smoke, Flooding, Confirmed Crash YOLO</p>
            <p className="text-xs text-slate-400">
              Place trained weights in `ai_models/custom/fire_smoke_yolo.pt`, `flood_yolo.pt`, and `accident_yolo.pt`. See `documentation/CUSTOM_MODELS_GUIDE.md`.
            </p>
          </div>
        </div>
      </div>

      {/* Future Scope */}
      <div className="panel p-6 space-y-3">
        <div className="flex items-center gap-2">
          <Rocket className="h-4 w-4 text-cyan-400" />
          <h3 className="text-base font-semibold text-white">Future Scope (Next Semester)</h3>
        </div>
        <p className="text-sm text-slate-400">
          Reserved for future semesters and intentionally excluded from the current build:
        </p>
        <ul className="grid gap-2 text-sm text-slate-300 sm:grid-cols-2">
          <li className="panel-subtle flex items-center gap-2 p-3">
            <Wrench className="h-4 w-4 text-slate-400" /> Automated emergency dispatch calls
          </li>
          <li className="panel-subtle flex items-center gap-2 p-3">
            <Wrench className="h-4 w-4 text-slate-400" /> SMS / WhatsApp incident alerts
          </li>
          <li className="panel-subtle flex items-center gap-2 p-3">
            <Wrench className="h-4 w-4 text-slate-400" /> Google Maps & ambulance routing
          </li>
          <li className="panel-subtle flex items-center gap-2 p-3">
            <Wrench className="h-4 w-4 text-slate-400" /> Municipal / traffic authority communication API
          </li>
        </ul>
      </div>
    </div>
  );
}
