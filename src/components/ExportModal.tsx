"use client";

import React, { useState } from "react";
import { CheckCircle2, Download, Loader2, X, AlertCircle } from "lucide-react";
import { useEditorStore } from "@/store/useEditorStore";
import { exportTimelineToMp4 } from "@/lib/exporter";
import { ExportSettings, getCanvasDimensions } from "@/types/editor";

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
}

export function ExportModal({ open, onClose }: ExportModalProps) {
  const projectName = useEditorStore((s) => s.projectName);
  const aspectRatio = useEditorStore((s) => s.aspectRatio);
  const assets = useEditorStore((s) => s.assets);
  const tracks = useEditorStore((s) => s.tracks);
  const clips = useEditorStore((s) => s.clips);
  const brandKit = useEditorStore((s) => s.brandKit);

  const [resolution, setResolution] = useState<ExportSettings["resolution"]>("720p");
  const [fps, setFps] = useState<ExportSettings["fps"]>(30);
  const [status, setStatus] = useState<"idle" | "exporting" | "done" | "error">("idle");
  const [progress, setProgress] = useState(0);
  const [logLine, setLogLine] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);

  if (!open) return null;

  const dims = getCanvasDimensions(aspectRatio, resolution);
  const safeName =
    (projectName || "cutflow-export")
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, "-")
      .replace(/^-|-$/g, "") || "cutflow-export";

  const handleStartExport = async () => {
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
      setDownloadUrl(null);
    }
    setStatus("exporting");
    setProgress(0);
    setErrorMsg("");
    setLogLine("Initializing FFmpeg.wasm...");

    try {
      const blob = await exportTimelineToMp4({
        assets,
        tracks,
        clips,
        brandKit,
        aspectRatio,
        settings: {
          resolution,
          fps,
          filename: `${safeName}.mp4`,
        },
        onProgress: (ratio) => setProgress(Math.round(ratio * 100)),
        onLog: (msg) => {
          if (msg.trim()) setLogLine(msg.trim().slice(0, 90));
        },
      });

      const url = URL.createObjectURL(blob);
      setDownloadUrl(url);
      setProgress(100);
      setStatus("done");

      // Trigger automatic download
      const a = document.createElement("a");
      a.href = url;
      a.download = `${safeName}.mp4`;
      a.click();
    } catch (err) {
      setStatus("error");
      setErrorMsg(err instanceof Error ? err.message : "Export failed");
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#161920] border border-[#2a2f3d] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#242834] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">Export Video (MP4)</h2>
          <button
            onClick={onClose}
            disabled={status === "exporting"}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-[#252a36] disabled:opacity-40 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                Resolution
              </label>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                {(["720p", "1080p"] as const).map((res) => (
                  <button
                    key={res}
                    disabled={status === "exporting"}
                    onClick={() => setResolution(res)}
                    className={`py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      resolution === res
                        ? "bg-[#00d4ff]/15 border-[#00d4ff] text-[#00d4ff]"
                        : "bg-[#1d212b] border-[#2c3140] text-slate-300 hover:bg-[#252a37]"
                    }`}
                  >
                    {res}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                Frame Rate
              </label>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                {([24, 30, 60] as const).map((val) => (
                  <button
                    key={val}
                    disabled={status === "exporting"}
                    onClick={() => setFps(val)}
                    className={`py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      fps === val
                        ? "bg-[#00d4ff]/15 border-[#00d4ff] text-[#00d4ff]"
                        : "bg-[#1d212b] border-[#2c3140] text-slate-300 hover:bg-[#252a37]"
                    }`}
                  >
                    {val}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-lg bg-[#111319] border border-[#232733] px-3.5 py-2.5 flex items-center justify-between text-xs text-slate-400">
            <span>Output</span>
            <span className="font-mono text-slate-200">
              {dims.width}×{dims.height} • {fps}fps • H.264 / AAC
            </span>
          </div>

          {status === "exporting" && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300 flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#00d4ff]" />
                  Rendering in browser...
                </span>
                <span className="font-mono text-[#00d4ff]">{progress}%</span>
              </div>
              <div className="h-2 rounded-full bg-[#242834] overflow-hidden">
                <div
                  className="h-full bg-[#00d4ff] transition-all duration-200"
                  style={{ width: `${Math.max(4, progress)}%` }}
                />
              </div>
              {logLine && (
                <p className="text-[11px] font-mono text-slate-500 truncate">{logLine}</p>
              )}
            </div>
          )}

          {status === "done" && (
            <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-emerald-300 text-xs font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                Export complete!
              </div>
              {downloadUrl && (
                <a
                  href={downloadUrl}
                  download={`${safeName}.mp4`}
                  className="px-2.5 py-1 rounded-md bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400"
                >
                  Download again
                </a>
              )}
            </div>
          )}

          {status === "error" && (
            <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 p-3 flex items-start gap-2 text-rose-300 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#242834] flex items-center justify-end gap-2 bg-[#13161c]">
          <button
            onClick={onClose}
            disabled={status === "exporting"}
            className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:bg-[#232734] disabled:opacity-40 cursor-pointer"
          >
            Close
          </button>
          <button
            onClick={handleStartExport}
            disabled={status === "exporting" || clips.length === 0}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#00d4ff] hover:bg-[#2be0ff] text-[#05121b] text-xs font-semibold disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={2.5} />
            {status === "exporting" ? "Exporting..." : "Start Export"}
          </button>
        </div>
      </div>
    </div>
  );
}
