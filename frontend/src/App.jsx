import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import { AlertProvider } from "./context/AlertContext";
import AboutProjectPage from "./pages/AboutProjectPage";
import AccidentDetectionPage from "./pages/AccidentDetectionPage";
import DashboardPage from "./pages/DashboardPage";
import HomePage from "./pages/HomePage";
import IncidentClassificationPage from "./pages/IncidentClassificationPage";
import IncidentHistoryPage from "./pages/IncidentHistoryPage";
import LiveMonitoringPage from "./pages/LiveMonitoringPage";
import NumberPlatePage from "./pages/NumberPlatePage";
import SeverityAssessmentPage from "./pages/SeverityAssessmentPage";
import VideoAnalysisPage from "./pages/VideoAnalysisPage";

export default function App() {
  return (
    <BrowserRouter>
      <AlertProvider>
        <Layout>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/live" element={<LiveMonitoringPage />} />
            <Route path="/video-analysis" element={<VideoAnalysisPage />} />
            <Route path="/accident-detection" element={<AccidentDetectionPage />} />
            <Route path="/number-plates" element={<NumberPlatePage />} />
            <Route path="/classification" element={<IncidentClassificationPage />} />
            <Route path="/severity" element={<SeverityAssessmentPage />} />
            <Route path="/history" element={<IncidentHistoryPage />} />
            <Route path="/about" element={<AboutProjectPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
      </AlertProvider>
    </BrowserRouter>
  );
}
