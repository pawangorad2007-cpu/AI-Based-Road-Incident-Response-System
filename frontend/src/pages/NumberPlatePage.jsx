import React, { useEffect, useState } from "react";
import { CarFront, CheckCircle2, HelpCircle, Loader2, Search, Upload } from "lucide-react";
import { api, resolveAssetUrl } from "../api/client";
import { ErrorBanner } from "../components/StatusBadges";

export default function NumberPlatePage() {
  const [selectedFile, setSelectedFile] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [search, setSearch] = useState("");
  const [recognizedOnly, setRecognizedOnly] = useState(false);
  const [error, setError] = useState("");

  const loadHistory = async () => {
    try {
      const res = await api.getPlateHistory({ search, recognizedOnly });
      setHistory(res.plates || []);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [recognizedOnly]);

  const handleRecognize = async (e) => {
    e.preventDefault();
    if (!selectedFile) {
      setError("Please select a vehicle or number plate image first.");
      return;
    }
    setProcessing(true);
    setError("");
    try {
      const res = await api.recognizePlate(selectedFile, true);
      setResult(res);
      if (res.detector_error) {
        setError(res.detector_error);
      }
      await loadHistory();
    } catch (err) {
      setError(err.message);
    } finally {
      setProcessing(false);
    }
  };

  const best = result?.best_result;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">Vehicle Number Plate Recognition (OCR)</h2>
        <p className="text-sm text-slate-400">
          Detects vehicles with YOLOv8, localizes plate regions, applies CLAHE preprocessing, and extracts characters using EasyOCR.
        </p>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError("")} />

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Upload Form */}
        <form onSubmit={handleRecognize} className="panel space-y-4 p-5 lg:col-span-2">
          <h3 className="text-base font-semibold text-white">Run OCR on Vehicle Image</h3>
          <p className="text-xs text-slate-400">
            Upload a road, vehicle, or close-up license plate photo (JPG, PNG, WEBP). If text is unreadable, the system explicitly reports{" "}
            <strong className="text-amber-300">Not Recognized</strong> without guessing.
          </p>

          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            className="block w-full text-sm text-slate-300 file:mr-4 file:rounded-xl file:border-0 file:bg-blue-600/20 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-blue-300 hover:file:bg-blue-600/30"
          />

          <button type="submit" disabled={processing || !selectedFile} className="btn-primary w-full">
            {processing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {processing ? "Running Plate Detection & EasyOCR..." : "Detect & Recognize Plate"}
          </button>

          {best && (
            <div className="panel-subtle space-y-3 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">OCR Result</span>
                {best.recognized ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Recognized
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-400">
                    <HelpCircle className="h-3.5 w-3.5" /> Not Recognized
                  </span>
                )}
              </div>

              <p className="rounded-lg bg-navy-950 px-3 py-2 text-center font-mono text-xl font-bold tracking-wider text-white border border-slate-800">
                {best.plate_text}
              </p>

              <div className="grid grid-cols-2 gap-2 text-xs text-slate-400">
                <div>
                  Confidence:{" "}
                  <strong className="text-slate-200">{(best.confidence * 100).toFixed(1)}%</strong>
                </div>
                <div>
                  Vehicles Found:{" "}
                  <strong className="text-slate-200">{result.vehicles_detected}</strong>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                {best.crop_image_url && (
                  <div>
                    <p className="mb-1 text-[11px] text-slate-400">Cropped Region</p>
                    <img
                      src={resolveAssetUrl(best.crop_image_url)}
                      alt="Cropped plate"
                      className="h-16 w-full rounded-lg border border-slate-700 bg-black object-contain"
                    />
                  </div>
                )}
                {best.preprocessed_image_url && (
                  <div>
                    <p className="mb-1 text-[11px] text-slate-400">CLAHE Preprocessed</p>
                    <img
                      src={resolveAssetUrl(best.preprocessed_image_url)}
                      alt="Preprocessed plate"
                      className="h-16 w-full rounded-lg border border-slate-700 bg-black object-contain"
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </form>

        {/* Annotated Output Preview */}
        <div className="panel flex flex-col overflow-hidden lg:col-span-3">
          <div className="border-b border-slate-800 px-5 py-3.5 text-xs font-semibold text-slate-300">
            Annotated Detection Preview
          </div>
          <div className="flex flex-1 min-h-[300px] items-center justify-center bg-navy-950 p-4">
            {result?.annotated_image_base64 ? (
              <img
                src={result.annotated_image_base64}
                alt="Annotated number plate detection"
                className="max-h-[400px] w-auto rounded-xl object-contain"
              />
            ) : (
              <div className="flex flex-col items-center gap-2 text-slate-500">
                <CarFront className="h-10 w-10" />
                <p className="text-xs">Upload an image to preview plate localization & OCR output</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Persistent OCR History */}
      <div className="panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-white">Number Plate Detection History</h3>
            <p className="text-xs text-slate-400">Stored persistently in SQLite `number_plates` table</p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={recognizedOnly}
                onChange={(e) => setRecognizedOnly(e.target.checked)}
                className="rounded border-slate-600 bg-navy-900 text-blue-500"
              />
              Recognized Only
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Search plate text..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && loadHistory()}
                className="rounded-xl border border-slate-700 bg-navy-950 px-3 py-1.5 text-xs text-white placeholder-slate-500"
              />
              <button type="button" onClick={loadHistory} className="btn-secondary px-3 py-1.5 text-xs">
                <Search className="h-3.5 w-3.5" /> Search
              </button>
            </div>
          </div>
        </div>

        {history.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No number plate scans recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-navy-950/60 text-xs uppercase text-slate-400">
                <tr>
                  <th className="px-5 py-3">Plate ID</th>
                  <th className="px-5 py-3">Crop</th>
                  <th className="px-5 py-3">Recognized Text</th>
                  <th className="px-5 py-3">Confidence</th>
                  <th className="px-5 py-3">Source</th>
                  <th className="px-5 py-3">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {history.map((p) => (
                  <tr key={p.id} className="hover:bg-navy-850/50">
                    <td className="px-5 py-3 font-mono text-xs text-blue-300">{p.plate_uid}</td>
                    <td className="px-5 py-3">
                      {p.crop_image_path ? (
                        <img
                          src={resolveAssetUrl(p.crop_image_path)}
                          alt={p.plate_text}
                          className="h-9 w-20 rounded border border-slate-700 bg-black object-contain"
                        />
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-5 py-3 font-mono font-semibold">
                      <span className={p.recognized ? "text-emerald-300" : "text-amber-400"}>
                        {p.plate_text}
                      </span>
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-300">
                      {(p.confidence * 100).toFixed(1)}%
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-400">{p.source_name || p.source_type}</td>
                    <td className="px-5 py-3 text-xs text-slate-400">{p.created_at}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
