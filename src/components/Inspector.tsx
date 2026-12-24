"use client";

import React, { useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AudioWaveform,
  ChevronLeft,
  ChevronRight,
  Copy,
  Diamond,
  Palette,
  RotateCcw,
  Scissors,
  Sliders,
  Sparkles,
  Trash2,
  Type,
  Volume2,
  Wand2,
} from "lucide-react";
import { useEditorStore } from "@/store/useEditorStore";
import { DEFAULT_COLOR_ADJUSTMENTS, FILTER_PRESETS } from "@/lib/filters";
import {
  evaluateClipTransform,
  findKeyframeNearTime,
  KEYFRAME_PRESETS,
} from "@/lib/keyframes";
import { TRANSITION_OPTIONS } from "@/lib/transitions";
import { TextAnimation } from "@/types/editor";

const FONT_OPTIONS = [
  { label: "Modern Sans", value: "-apple-system, BlinkMacSystemFont, 'Inter', sans-serif" },
  { label: "Impact Bold", value: "Impact, 'Arial Black', sans-serif" },
  { label: "Editorial Serif", value: "Georgia, 'Times New Roman', serif" },
  { label: "Monospace", value: "'SF Mono', 'Courier New', monospace" },
];

const ANIMATIONS: Array<{ id: TextAnimation; label: string }> = [
  { id: "none", label: "None" },
  { id: "fade", label: "Fade" },
  { id: "pop", label: "Pop" },
  { id: "slide-up", label: "Slide" },
];

export function Inspector() {
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const clips = useEditorStore((s) => s.clips);
  const currentTime = useEditorStore((s) => s.currentTime);
  const updateClip = useEditorStore((s) => s.updateClip);
  const updateTextStyle = useEditorStore((s) => s.updateTextStyle);
  const updateClipColor = useEditorStore((s) => s.updateClipColor);
  const applyFilterPreset = useEditorStore((s) => s.applyFilterPreset);
  const deleteClip = useEditorStore((s) => s.deleteClip);
  const duplicateClip = useEditorStore((s) => s.duplicateClip);
  const splitClipAtTime = useEditorStore((s) => s.splitClipAtTime);
  const extractAudioFromClip = useEditorStore((s) => s.extractAudioFromClip);
  const upsertKeyframe = useEditorStore((s) => s.upsertKeyframe);
  const deleteKeyframe = useEditorStore((s) => s.deleteKeyframe);
  const clearKeyframes = useEditorStore((s) => s.clearKeyframes);
  const applyKeyframePreset = useEditorStore((s) => s.applyKeyframePreset);
  const applyCaptionPositionToAll = useEditorStore((s) => s.applyCaptionPositionToAll);
  const applyCaptionStyleToAll = useEditorStore((s) => s.applyCaptionStyleToAll);
  const removeDeadAir = useEditorStore((s) => s.removeDeadAir);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);

  const [actionToast, setActionToast] = useState<string>("");

  const flashToast = (msg: string) => {
    setActionToast(msg);
    setTimeout(() => {
      setActionToast((cur) => (cur === msg ? "" : cur));
    }, 2600);
  };

  const clip = clips.find((c) => c.id === selectedClipId) ?? null;
  const isStatic = clip?.type === "image" || clip?.type === "text";
  const isVisualMedia = clip?.type === "video" || clip?.type === "image";
  const localTime = clip ? Math.max(0, Math.min(clip.duration, currentTime - clip.start)) : 0;
  const evaluatedTf = clip && isVisualMedia ? evaluateClipTransform(clip, localTime) : null;
  const activeKeyframe =
    clip && isVisualMedia ? findKeyframeNearTime(clip.keyframes, localTime, 0.08) : null;

  const setVisualProp = (patch: Partial<{ x: number; y: number; scale: number; opacity: number }>) => {
    if (!clip) return;
    if (isVisualMedia && clip.keyframes.length > 0) {
      upsertKeyframe(clip.id, localTime, patch, false);
    } else {
      updateClip(
        clip.id,
        {
          ...(patch.x !== undefined ? { positionX: patch.x } : {}),
          ...(patch.y !== undefined ? { positionY: patch.y } : {}),
          ...(patch.scale !== undefined ? { scale: patch.scale } : {}),
          ...(patch.opacity !== undefined ? { opacity: patch.opacity } : {}),
        },
        false
      );
    }
  };

  return (
    <aside
      data-ai-zone="inspector"
      className="w-72 shrink-0 border-l border-[#262a34] bg-[#14161b] flex flex-col min-h-0"
    >
      <div className="px-3.5 py-2.5 border-b border-[#242833] flex items-center gap-2">
        <Sliders className="w-3.5 h-3.5 text-[#00d4ff]" />
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
          Inspector
        </span>
      </div>

      {!clip ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center px-6 text-slate-500">
          <p className="text-xs font-medium text-slate-400">No clip selected</p>
          <p className="text-[11px] mt-1">
            Click a clip on the timeline to adjust timing, text styles, volume, opacity, scale, or speed.
          </p>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
          {/* Clip Title & Quick Actions */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white truncate" title={clip.name}>
                {clip.name}
              </span>
              <span
                className={`text-[10px] uppercase px-1.5 py-0.5 rounded shrink-0 ${
                  clip.type === "text"
                    ? "bg-amber-500/20 text-amber-300"
                    : "bg-[#232836] text-slate-300"
                }`}
              >
                {clip.type}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                onClick={() => splitClipAtTime(clip.id, currentTime)}
                title="Split at playhead (S)"
                className="flex items-center justify-center gap-1 py-1.5 rounded-md bg-[#1f2430] hover:bg-[#2a3040] text-[11px] text-slate-200 transition-colors cursor-pointer"
              >
                <Scissors className="w-3 h-3 text-[#00d4ff]" />
                Split
              </button>
              <button
                onClick={() => duplicateClip(clip.id)}
                title="Duplicate clip"
                className="flex items-center justify-center gap-1 py-1.5 rounded-md bg-[#1f2430] hover:bg-[#2a3040] text-[11px] text-slate-200 transition-colors cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                Copy
              </button>
              <button
                onClick={() => deleteClip(clip.id)}
                title="Delete clip (Backspace)"
                className="flex items-center justify-center gap-1 py-1.5 rounded-md bg-rose-500/15 hover:bg-rose-500/25 text-[11px] text-rose-400 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                Delete
              </button>
            </div>
          </div>

          {/* Text Styling Controls */}
          {clip.type === "text" && clip.textStyle && (
            <>
              <hr className="border-[#242833]" />
              <div className="space-y-3">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                  <Type className="w-3.5 h-3.5" />
                  Text & Caption
                </h3>

                <textarea
                  rows={2}
                  value={clip.textStyle.text}
                  onChange={(e) =>
                    updateTextStyle(clip.id, { text: e.target.value }, false)
                  }
                  aria-label="Text content"
                  className="w-full rounded-md bg-[#1b1f28] border border-[#2c3140] px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#00d4ff] resize-none"
                />

                {/* Font & Alignment */}
                <div className="grid grid-cols-1 gap-2">
                  <select
                    value={clip.textStyle.fontFamily}
                    onChange={(e) =>
                      updateTextStyle(clip.id, { fontFamily: e.target.value })
                    }
                    className="w-full rounded-md bg-[#1b1f28] border border-[#2c3140] px-2 py-1.5 text-xs text-white focus:outline-none focus:border-[#00d4ff]"
                  >
                    {FONT_OPTIONS.map((f) => (
                      <option key={f.label} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex bg-[#1b1f28] rounded-md p-0.5 border border-[#2c3140] flex-1">
                      {(["left", "center", "right"] as const).map((align) => (
                        <button
                          key={align}
                          onClick={() => updateTextStyle(clip.id, { align })}
                          className={`flex-1 py-1 rounded flex items-center justify-center cursor-pointer ${
                            clip.textStyle?.align === align
                              ? "bg-[#2c3240] text-[#00d4ff]"
                              : "text-slate-400 hover:text-white"
                          }`}
                        >
                          {align === "left" && <AlignLeft className="w-3.5 h-3.5" />}
                          {align === "center" && <AlignCenter className="w-3.5 h-3.5" />}
                          {align === "right" && <AlignRight className="w-3.5 h-3.5" />}
                        </button>
                      ))}
                    </div>

                    <select
                      value={clip.textStyle.fontWeight}
                      onChange={(e) =>
                        updateTextStyle(clip.id, {
                          fontWeight: e.target.value as "normal" | "bold" | "900",
                        })
                      }
                      className="rounded-md bg-[#1b1f28] border border-[#2c3140] px-2 py-1 text-xs text-white focus:outline-none"
                    >
                      <option value="normal">Regular</option>
                      <option value="bold">Bold</option>
                      <option value="900">Black</option>
                    </select>
                  </div>
                </div>

                {/* Font Size */}
                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-400">Font Size</span>
                    <span className="font-mono text-slate-200">
                      {clip.textStyle.fontSize}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min="18"
                    max="110"
                    value={clip.textStyle.fontSize}
                    onChange={(e) =>
                      updateTextStyle(
                        clip.id,
                        { fontSize: Number(e.target.value) },
                        false
                      )
                    }
                    className="w-full accent-amber-400"
                  />
                </div>

                {/* Colors */}
                <div className="grid grid-cols-3 gap-2">
                  <label className="block">
                    <span className="text-[10px] text-slate-400 block mb-1">Text</span>
                    <input
                      type="color"
                      value={clip.textStyle.color}
                      onChange={(e) =>
                        updateTextStyle(clip.id, { color: e.target.value }, false)
                      }
                      className="w-full h-7 rounded bg-transparent border border-[#2c3140] cursor-pointer"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-slate-400 block mb-1">Outline</span>
                    <input
                      type="color"
                      value={clip.textStyle.strokeColor}
                      onChange={(e) =>
                        updateTextStyle(clip.id, { strokeColor: e.target.value }, false)
                      }
                      className="w-full h-7 rounded bg-transparent border border-[#2c3140] cursor-pointer"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-slate-400 block mb-1">Bg Pill</span>
                    <input
                      type="color"
                      value={clip.textStyle.backgroundColor}
                      onChange={(e) =>
                        updateTextStyle(
                          clip.id,
                          { backgroundColor: e.target.value },
                          false
                        )
                      }
                      className="w-full h-7 rounded bg-transparent border border-[#2c3140] cursor-pointer"
                    />
                  </label>
                </div>

                {/* Outline Width & Bg Opacity */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="flex justify-between text-[10px] mb-1">
                      <span className="text-slate-400">Outline</span>
                      <span className="font-mono text-slate-300">
                        {clip.textStyle.strokeWidth}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="12"
                      value={clip.textStyle.strokeWidth}
                      onChange={(e) =>
                        updateTextStyle(
                          clip.id,
                          { strokeWidth: Number(e.target.value) },
                          false
                        )
                      }
                      className="w-full accent-amber-400"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] mb-1">
                      <span className="text-slate-400">Bg Alpha</span>
                      <span className="font-mono text-slate-300">
                        {Math.round(clip.textStyle.backgroundOpacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={clip.textStyle.backgroundOpacity}
                      onChange={(e) =>
                        updateTextStyle(
                          clip.id,
                          { backgroundOpacity: parseFloat(e.target.value) },
                          false
                        )
                      }
                      className="w-full accent-amber-400"
                    />
                  </div>
                </div>

                {/* Animation */}
                <div>
                  <span className="text-[11px] text-slate-400 block mb-1.5">
                    Animation
                  </span>
                  <div className="grid grid-cols-4 gap-1">
                    {ANIMATIONS.map((anim) => (
                      <button
                        key={anim.id}
                        onClick={() =>
                          updateTextStyle(clip.id, { animation: anim.id })
                        }
                        className={`py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                          clip.textStyle?.animation === anim.id
                            ? "bg-amber-400/20 border-amber-400 text-amber-300"
                            : "bg-[#1b1f28] border-[#2c3140] text-slate-400 hover:text-white"
                        }`}
                      >
                        {anim.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Quick Position */}
                <div>
                  <span className="text-[11px] text-slate-400 block mb-1.5">
                    Position (or drag on preview)
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      onClick={() => updateTextStyle(clip.id, { x: 0.5, y: 0.16 })}
                      className="py-1 rounded bg-[#1b1f28] hover:bg-[#262c39] text-[11px] text-slate-300 cursor-pointer"
                    >
                      Top
                    </button>
                    <button
                      onClick={() => updateTextStyle(clip.id, { x: 0.5, y: 0.5 })}
                      className="py-1 rounded bg-[#1b1f28] hover:bg-[#262c39] text-[11px] text-slate-300 cursor-pointer"
                    >
                      Center
                    </button>
                    <button
                      onClick={() => updateTextStyle(clip.id, { x: 0.5, y: 0.84 })}
                      className="py-1 rounded bg-[#1b1f28] hover:bg-[#262c39] text-[11px] text-slate-300 cursor-pointer"
                    >
                      Bottom
                    </button>
                  </div>
                </div>

                {/* Global Caption Track Sync */}
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    onClick={() => {
                      const n = applyCaptionPositionToAll(clip.id);
                      flashToast(
                        n > 1 ? `Synced position to ${n} captions` : "Only 1 caption on track"
                      );
                    }}
                    className="py-1.5 px-2 rounded-md bg-[#1f2431] hover:bg-[#2a3142] border border-[#2f3648] text-[10px] font-medium text-slate-200 transition-colors cursor-pointer"
                  >
                    Sync Pos to All
                  </button>
                  <button
                    onClick={() => {
                      const n = applyCaptionStyleToAll(clip.id);
                      flashToast(
                        n > 1 ? `Synced style to ${n} captions` : "Only 1 caption on track"
                      );
                    }}
                    className="py-1.5 px-2 rounded-md bg-[#1f2431] hover:bg-[#2a3142] border border-[#2f3648] text-[10px] font-medium text-amber-200 transition-colors cursor-pointer"
                  >
                    Sync Style to All
                  </button>
                </div>
              </div>
            </>
          )}

          <hr className="border-[#242833]" />

          {/* Timing */}
          <div className="space-y-2.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Timing
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="text-[11px] text-slate-400">Start (s)</span>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={Number(clip.start.toFixed(2))}
                  onChange={(e) =>
                    updateClip(clip.id, { start: parseFloat(e.target.value) || 0 })
                  }
                  className="mt-1 w-full rounded-md bg-[#1b1f28] border border-[#2c3140] px-2 py-1 text-xs text-white font-mono focus:outline-none focus:border-[#00d4ff]"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-slate-400">Duration (s)</span>
                <input
                  type="number"
                  step="0.1"
                  min="0.2"
                  value={Number(clip.duration.toFixed(2))}
                  onChange={(e) =>
                    updateClip(clip.id, { duration: parseFloat(e.target.value) || 0.2 })
                  }
                  className="mt-1 w-full rounded-md bg-[#1b1f28] border border-[#2c3140] px-2 py-1 text-xs text-white font-mono focus:outline-none focus:border-[#00d4ff]"
                />
              </label>
            </div>

            {!isStatic && (
              <label className="block">
                <span className="text-[11px] text-slate-400">
                  In-Point / Sync Offset (s)
                </span>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max={Math.max(0, clip.sourceDuration - 0.2)}
                  value={Number(clip.sourceStart.toFixed(2))}
                  onChange={(e) =>
                    updateClip(clip.id, {
                      sourceStart: Math.max(0, parseFloat(e.target.value) || 0),
                    })
                  }
                  className="mt-1 w-full rounded-md bg-[#1b1f28] border border-[#2c3140] px-2 py-1 text-xs text-white font-mono focus:outline-none focus:border-[#00d4ff]"
                />
              </label>
            )}

            {!isStatic && (
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-400">Speed</span>
                  <span className="font-mono text-slate-200">{clip.speed.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min="0.25"
                  max="3"
                  step="0.05"
                  value={clip.speed}
                  onChange={(e) =>
                    updateClip(clip.id, { speed: parseFloat(e.target.value) })
                  }
                  className="w-full accent-[#00d4ff]"
                />
              </div>
            )}
          </div>

          {/* Video / Image / Text Transform & Keyframes */}
          {clip.type !== "audio" && (
            <>
              <hr className="border-[#242833]" />
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Visual & Transform
                  </h3>
                  {isVisualMedia && (
                    <button
                      onClick={() =>
                        updateClip(
                          clip.id,
                          { positionX: 0, positionY: 0, scale: 1, opacity: 1 },
                          true
                        )
                      }
                      title="Reset position, scale, and opacity"
                      className="text-[10px] text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reset
                    </button>
                  )}
                </div>

                {/* Keyframes Strip (Video & Image) */}
                {isVisualMedia && (
                  <div className="rounded-lg bg-[#191d26] border border-[#2a3040] p-2 space-y-2">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-300 flex items-center gap-1">
                        <Diamond className="w-3 h-3 fill-current" />
                        Keyframes ({clip.keyframes.length})
                      </span>
                      <div className="flex items-center gap-0.5">
                        <button
                          onClick={() => {
                            const prev = [...clip.keyframes]
                              .reverse()
                              .find((k) => k.time < localTime - 0.08);
                            if (prev) setCurrentTime(clip.start + prev.time);
                          }}
                          disabled={clip.keyframes.length === 0}
                          title="Previous keyframe"
                          className="p-1 rounded text-slate-400 hover:text-white hover:bg-[#262d3d] disabled:opacity-30 cursor-pointer"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => {
                            const next = clip.keyframes.find(
                              (k) => k.time > localTime + 0.08
                            );
                            if (next) setCurrentTime(clip.start + next.time);
                          }}
                          disabled={clip.keyframes.length === 0}
                          title="Next keyframe"
                          className="p-1 rounded text-slate-400 hover:text-white hover:bg-[#262d3d] disabled:opacity-30 cursor-pointer"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => {
                          if (activeKeyframe) {
                            deleteKeyframe(clip.id, activeKeyframe.id);
                          } else {
                            upsertKeyframe(clip.id, localTime);
                          }
                        }}
                        className={`flex-1 py-1 rounded-md text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                          activeKeyframe
                            ? "bg-amber-400 text-slate-950 hover:bg-amber-300"
                            : "bg-amber-400/15 text-amber-300 hover:bg-amber-400/25 border border-amber-400/30"
                        }`}
                      >
                        <Diamond className="w-3 h-3 fill-current" />
                        {activeKeyframe ? "Remove Keyframe" : "Add Keyframe"}
                      </button>

                      {clip.keyframes.length > 0 && (
                        <button
                          onClick={() => clearKeyframes(clip.id)}
                          title="Clear all keyframes"
                          className="px-2 py-1 rounded-md bg-[#252a36] hover:bg-rose-500/20 text-[10px] text-slate-300 hover:text-rose-300 cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>

                    {/* 1-Click Keyframe Animation Presets */}
                    <div className="pt-1 border-t border-[#252b38]">
                      <span className="text-[10px] text-slate-400 block mb-1">
                        1-Click Motion Presets
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {KEYFRAME_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            onClick={() => {
                              applyKeyframePreset(clip.id, preset.id);
                              flashToast(`Applied "${preset.label}" keyframes`);
                            }}
                            className="px-2 py-0.5 rounded bg-[#232836] hover:bg-amber-400/20 hover:text-amber-200 text-[10px] text-slate-300 transition-colors cursor-pointer"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-400">Opacity</span>
                    <span className="font-mono text-slate-200">
                      {Math.round((evaluatedTf ? evaluatedTf.opacity : clip.opacity) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.01"
                    value={evaluatedTf ? evaluatedTf.opacity : clip.opacity}
                    onChange={(e) =>
                      setVisualProp({ opacity: parseFloat(e.target.value) })
                    }
                    className="w-full accent-[#00d4ff]"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-400">Scale</span>
                    <span className="font-mono text-slate-200">
                      {Math.round((evaluatedTf ? evaluatedTf.scale : clip.scale) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.2"
                    max="2.5"
                    step="0.05"
                    value={evaluatedTf ? evaluatedTf.scale : clip.scale}
                    onChange={(e) =>
                      setVisualProp({ scale: parseFloat(e.target.value) })
                    }
                    className="w-full accent-[#00d4ff]"
                  />
                </div>

                {isVisualMedia && evaluatedTf && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <div className="flex justify-between text-[10px] mb-1">
                        <span className="text-slate-400">Pos X</span>
                        <span className="font-mono text-slate-200">
                          {Math.round(evaluatedTf.x * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="-0.5"
                        max="0.5"
                        step="0.01"
                        value={evaluatedTf.x}
                        onChange={(e) =>
                          setVisualProp({ x: parseFloat(e.target.value) })
                        }
                        className="w-full accent-[#00d4ff]"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] mb-1">
                        <span className="text-slate-400">Pos Y</span>
                        <span className="font-mono text-slate-200">
                          {Math.round(evaluatedTf.y * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="-0.5"
                        max="0.5"
                        step="0.01"
                        value={evaluatedTf.y}
                        onChange={(e) =>
                          setVisualProp({ y: parseFloat(e.target.value) })
                        }
                        className="w-full accent-[#00d4ff]"
                      />
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {/* Transitions: Fade In / Fade Out */}
          {clip.type !== "text" && (
            <>
              <hr className="border-[#242833]" />
              <div className="space-y-2.5">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                  Transitions
                </h3>

                {isVisualMedia && (
                  <div className="space-y-2 pb-1">
                    <span className="text-[10px] text-slate-400 block">
                      Clip-In Transition
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {TRANSITION_OPTIONS.map((tr) => (
                        <button
                          key={tr.id}
                          onClick={() =>
                            updateClip(clip.id, { transitionIn: tr.id }, true)
                          }
                          className={`px-2 py-0.5 rounded text-[10px] font-medium border transition-colors cursor-pointer ${
                            (clip.transitionIn ?? "none") === tr.id
                              ? "bg-[#00d4ff]/20 border-[#00d4ff] text-[#00d4ff]"
                              : "bg-[#1b1f28] border-[#2c3140] text-slate-400 hover:text-white"
                          }`}
                        >
                          {tr.label}
                        </button>
                      ))}
                    </div>

                    {(clip.transitionIn ?? "none") !== "none" && (
                      <div>
                        <div className="flex justify-between text-[10px] mb-1">
                          <span className="text-slate-400">Transition Duration</span>
                          <span className="font-mono text-slate-200">
                            {(clip.transitionDuration ?? 0.5).toFixed(2)}s
                          </span>
                        </div>
                        <input
                          type="range"
                          min="0.2"
                          max={Math.min(1.5, clip.duration / 2)}
                          step="0.05"
                          value={clip.transitionDuration ?? 0.5}
                          onChange={(e) =>
                            updateClip(
                              clip.id,
                              { transitionDuration: parseFloat(e.target.value) },
                              false
                            )
                          }
                          className="w-full accent-[#00d4ff]"
                        />
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <div className="flex justify-between text-[10px] mb-1">
                      <span className="text-slate-400">Fade In</span>
                      <span className="font-mono text-slate-200">
                        {clip.fadeIn.toFixed(1)}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max={Math.min(3, clip.duration / 2)}
                      step="0.1"
                      value={clip.fadeIn}
                      onChange={(e) =>
                        updateClip(clip.id, { fadeIn: parseFloat(e.target.value) }, false)
                      }
                      className="w-full accent-[#00d4ff]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] mb-1">
                      <span className="text-slate-400">Fade Out</span>
                      <span className="font-mono text-slate-200">
                        {clip.fadeOut.toFixed(1)}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max={Math.min(3, clip.duration / 2)}
                      step="0.1"
                      value={clip.fadeOut}
                      onChange={(e) =>
                        updateClip(clip.id, { fadeOut: parseFloat(e.target.value) }, false)
                      }
                      className="w-full accent-[#00d4ff]"
                    />
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Color Grading & Filter Presets */}
          {(clip.type === "video" || clip.type === "image") && (
            <>
              <hr className="border-[#242833]" />
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Palette className="w-3.5 h-3.5 text-violet-400" />
                    Color & Filter
                  </h3>
                  <button
                    onClick={() =>
                      updateClipColor(clip.id, { ...DEFAULT_COLOR_ADJUSTMENTS }, true)
                    }
                    title="Reset color adjustments"
                    className="text-[10px] text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset
                  </button>
                </div>

                <div className="flex flex-wrap gap-1">
                  {FILTER_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => applyFilterPreset(clip.id, p.id)}
                      className={`px-2 py-0.5 rounded text-[10px] font-medium border transition-colors cursor-pointer ${
                        clip.color.preset === p.id
                          ? "bg-violet-500/20 border-violet-400 text-violet-200"
                          : "bg-[#1b1f28] border-[#2c3140] text-slate-400 hover:text-white"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-400">Brightness</span>
                    <span className="font-mono text-slate-200">
                      {Math.round(clip.color.brightness * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.5"
                    max="1.5"
                    step="0.02"
                    value={clip.color.brightness}
                    onChange={(e) =>
                      updateClipColor(
                        clip.id,
                        { brightness: parseFloat(e.target.value) },
                        false
                      )
                    }
                    className="w-full accent-violet-400"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-400">Contrast</span>
                    <span className="font-mono text-slate-200">
                      {Math.round(clip.color.contrast * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.5"
                    max="1.5"
                    step="0.02"
                    value={clip.color.contrast}
                    onChange={(e) =>
                      updateClipColor(
                        clip.id,
                        { contrast: parseFloat(e.target.value) },
                        false
                      )
                    }
                    className="w-full accent-violet-400"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-400">Saturation</span>
                    <span className="font-mono text-slate-200">
                      {Math.round(clip.color.saturation * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="2"
                    step="0.02"
                    value={clip.color.saturation}
                    onChange={(e) =>
                      updateClipColor(
                        clip.id,
                        { saturation: parseFloat(e.target.value) },
                        false
                      )
                    }
                    className="w-full accent-violet-400"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-400">Hue Shift</span>
                    <span className="font-mono text-slate-200">
                      {Math.round(clip.color.hue)}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min="-45"
                    max="45"
                    step="1"
                    value={clip.color.hue}
                    onChange={(e) =>
                      updateClipColor(
                        clip.id,
                        { hue: parseFloat(e.target.value) },
                        false
                      )
                    }
                    className="w-full accent-violet-400"
                  />
                </div>
              </div>
            </>
          )}

          {/* Audio Volume */}
          {(clip.type === "audio" || clip.type === "video") && (
            <>
              <hr className="border-[#242833]" />
              <div className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5" />
                  Audio
                </h3>
                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-400">Volume</span>
                    <span className="font-mono text-slate-200">
                      {Math.round(clip.volume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1.5"
                    step="0.05"
                    value={clip.volume}
                    onChange={(e) =>
                      updateClip(clip.id, { volume: parseFloat(e.target.value) }, false)
                    }
                    className="w-full accent-[#00d4ff]"
                  />
                </div>

                {clip.type === "video" && (
                  <button
                    onClick={() => extractAudioFromClip(clip.id)}
                    className="w-full py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <AudioWaveform className="w-3.5 h-3.5" />
                    Extract Audio to Track
                  </button>
                )}

                <button
                  onClick={() => {
                    const res = removeDeadAir(clip.id);
                    if (res.savedSeconds > 0) {
                      flashToast(
                        `Cut ${res.savedSeconds.toFixed(1)}s dead air (${res.segments} clips)`
                      );
                    } else {
                      flashToast("No long silent pauses found");
                    }
                  }}
                  title="Detect and ripple-cut silent pauses using decoded audio peaks"
                  className="w-full py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-200 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Cut Dead Air (Auto)
                </button>
              </div>
            </>
          )}

          {actionToast && (
            <div className="rounded-lg bg-[#1d2432] border border-[#00d4ff]/40 px-2.5 py-1.5 text-[11px] text-cyan-200 text-center">
              {actionToast}
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
