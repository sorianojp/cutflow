"use client";

import React from "react";
import { CheckCircle2, Loader2, Sparkles } from "lucide-react";
import { useEditorStore } from "@/store/useEditorStore";

export function AiCursorOverlay() {
  const aiCursors = useEditorStore((s) => s.aiCursors);
  const aiBanner = useEditorStore((s) => s.aiBanner);

  if (aiCursors.length === 0 && !aiBanner) return null;

  return (
    <div className="fixed inset-0 z-50 pointer-events-none overflow-hidden">
      {/* Floating Live Telemetry Pill (Top-Center) */}
      {aiBanner && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 px-4 py-2 rounded-full bg-[#11151e]/95 border border-[#00d4ff]/45 shadow-2xl shadow-cyan-500/20 backdrop-blur-md flex items-center gap-2.5">
          {aiBanner.running ? (
            <Loader2 className="w-3.5 h-3.5 text-[#00d4ff] animate-spin shrink-0" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          )}
          <span className="text-xs font-semibold text-white whitespace-nowrap">
            {aiBanner.title}
          </span>
          <span className="text-[11px] font-mono text-cyan-300/90 whitespace-nowrap">
            {aiBanner.detail}
          </span>
          {aiBanner.running && (
            <span className="px-1.5 py-0.5 rounded-full bg-[#00d4ff]/15 text-[#00d4ff] text-[10px] font-mono font-semibold flex items-center gap-1">
              <Sparkles className="w-2.5 h-2.5" />
              {aiCursors.length} AI {aiCursors.length === 1 ? "Cursor" : "Cursors"}
            </span>
          )}
        </div>
      )}

      {/* Labeled Specialist AI Cursors */}
      {aiCursors.map((cursor) => (
        <div
          key={cursor.id}
          style={{
            transform: `translate3d(${cursor.x}px, ${cursor.y}px, 0)`,
            transition:
              "transform 420ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease",
          }}
          className="absolute top-0 left-0 will-change-transform"
        >
          {/* Click Ripple Ring */}
          {cursor.clicking && (
            <span
              style={{ borderColor: cursor.color }}
              className="absolute -top-3 -left-3 w-7 h-7 rounded-full border-2 animate-ping opacity-80"
            />
          )}

          {/* Pointer Arrow SVG */}
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            className="drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]"
          >
            <path
              d="M4 3L19.5 11.5L12.5 13.5L9.5 20.5L4 3Z"
              fill={cursor.color}
              stroke="#070a0f"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>

          {/* Specialist Role + Live Action Pill */}
          <div
            style={{
              backgroundColor: cursor.color,
              boxShadow: `0 4px 16px ${cursor.color}45`,
            }}
            className="ml-4 -mt-1 px-2 py-0.5 rounded-md text-[#061018] flex items-center gap-1.5 whitespace-nowrap"
          >
            <span className="text-[10px] font-extrabold uppercase tracking-wide">
              {cursor.role}
            </span>
            {cursor.status && (
              <span className="text-[10px] font-medium opacity-85 border-l border-black/25 pl-1.5 max-w-[160px] truncate">
                {cursor.status}
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
