import React, { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  Activity,
  AlertOctagon,
  BookOpen,
  Camera,
  CarFront,
  FileVideo,
  Flame,
  Gauge,
  History,
  Home,
  LayoutDashboard,
  Menu,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { api } from "../api/client";
import {
  AlertBellButton,
  GlobalWarningBanner,
  NotificationPanelDrawer,
  SoundToggleButton,
} from "./AlarmSystem";

const NAV_ITEMS = [
  { to: "/", label: "Home", icon: Home },
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/live", label: "Live Monitoring", icon: Camera },
  { to: "/video-analysis", label: "Video Analysis", icon: FileVideo },
  { to: "/accident-detection", label: "Accident & Motion", icon: AlertOctagon },
  { to: "/number-plates", label: "Number Plates (OCR)", icon: CarFront },
  { to: "/classification", label: "Incident Classification", icon: Flame },
  { to: "/severity", label: "Severity Assessment", icon: Gauge },
  { to: "/history", label: "Incident History", icon: History },
  { to: "/about", label: "About Project", icon: BookOpen },
];

export default function Layout({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [backendOnline, setBackendOnline] = useState(null);
  const location = useLocation();

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    let mounted = true;
    const check = async () => {
      try {
        await api.getHealth();
        if (mounted) setBackendOnline(true);
      } catch {
        if (mounted) setBackendOnline(false);
      }
    };
    check();
    const timer = setInterval(check, 15000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

  const activeNav = NAV_ITEMS.find((item) => item.to === location.pathname) || NAV_ITEMS[0];

  const SidebarContent = () => (
    <div className="flex h-full flex-col">
        <div className="flex items-center gap-3 border-b border-slate-800/80 px-4 py-5">
        <img
          src="/incident-response-logo.svg"
          alt="AI-Based Road Incident Response System logo"
          className="h-11 w-11 shrink-0 object-contain drop-shadow-md"
        />
        <div className="min-w-0">
          <p className="text-xs font-bold leading-4 tracking-tight text-white">AI-Based Road Incident Response System</p>
          <p className="mt-1 truncate text-[10px] font-medium text-blue-400">Computer Vision & Response</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === "/"}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
                isActive
                  ? "bg-blue-600/20 text-blue-300 border border-blue-500/35 shadow-sm shadow-blue-950/40"
                  : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-100 border border-transparent"
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-slate-800/80 p-4">
        <div className="rounded-xl bg-navy-950/90 border border-slate-800/90 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400 font-medium">FastAPI Backend</span>
            {backendOnline === null ? (
              <span className="inline-flex items-center gap-1 text-slate-400">
                <Activity className="h-3.5 w-3.5 animate-pulse" /> Checking
              </span>
            ) : backendOnline ? (
              <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                <Wifi className="h-3.5 w-3.5" /> Connected
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-rose-400 font-semibold">
                <WifiOff className="h-3.5 w-3.5" /> Offline
              </span>
            )}
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">
            SQLite + YOLOv8 + OpenCV + EasyOCR
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-navy-950 text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:border-r lg:border-slate-800/80 lg:bg-navy-900/95">
        <div className="sticky top-0 h-screen">
          <SidebarContent />
        </div>
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-navy-900 border-r border-slate-800">
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              aria-label="Close navigation"
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarContent />
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-800/80 bg-navy-950/85 px-4 py-3.5 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-xl border border-slate-800 bg-navy-900 p-2 text-slate-300 hover:bg-slate-800 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-base font-bold tracking-tight text-white sm:text-lg">
                {activeNav.label}
              </h1>
              <p className="hidden text-xs text-slate-400 sm:block">
                AI-Based Road Incident Response System — Real-Time CV & OCR Monitoring Platform
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {backendOnline === false && (
              <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-3 py-1 text-xs font-medium text-rose-300">
                <WifiOff className="h-3.5 w-3.5" /> Backend Disconnected
              </span>
            )}
            <SoundToggleButton compact />
            <AlertBellButton />
            <NavLink to="/live" className="btn-primary px-3.5 py-2 text-xs sm:text-sm">
              <Camera className="h-4 w-4" />
              <span className="hidden sm:inline">Live Feed</span>
            </NavLink>
          </div>
        </header>

        <GlobalWarningBanner />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
      <NotificationPanelDrawer />
    </div>
  );
}
