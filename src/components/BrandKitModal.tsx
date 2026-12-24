"use client";

import React, { useRef, useState } from "react";
import { Check, Sparkles, Trash2, Upload, X } from "lucide-react";
import { useEditorStore } from "@/store/useEditorStore";
import { WatermarkCorner } from "@/types/editor";

interface BrandKitModalProps {
  open: boolean;
  onClose: () => void;
}

const FONT_OPTIONS = [
  { label: "Modern Sans", value: "-apple-system, BlinkMacSystemFont, 'Inter', sans-serif" },
  { label: "Impact Bold", value: "Impact, 'Arial Black', sans-serif" },
  { label: "Editorial Serif", value: "Georgia, 'Times New Roman', serif" },
  { label: "Monospace", value: "'SF Mono', 'Courier New', monospace" },
];

const CORNERS: Array<{ id: WatermarkCorner; label: string }> = [
  { id: "top-left", label: "Top Left" },
  { id: "top-right", label: "Top Right" },
  { id: "bottom-left", label: "Bottom Left" },
  { id: "bottom-right", label: "Bottom Right" },
];

export function BrandKitModal({ open, onClose }: BrandKitModalProps) {
  const brandKit = useEditorStore((s) => s.brandKit);
  const updateBrandKit = useEditorStore((s) => s.updateBrandKit);
  const applyBrandKitToCaptions = useEditorStore((s) => s.applyBrandKitToCaptions);
  const textCount = useEditorStore((s) => s.clips.filter((c) => c.type === "text").length);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [appliedMsg, setAppliedMsg] = useState("");

  if (!open) return null;

  const handleLogoUpload = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        updateBrandKit({ logoDataUrl: reader.result, enabled: true });
      }
    };
    reader.readAsDataURL(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-[#161920] border border-[#2a2f3d] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#242834] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#00d4ff]" />
            Brand Kit & Watermark
          </h2>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-[#252a36] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 max-h-[76vh] overflow-y-auto">
          {/* Enable Watermark Toggle */}
          <label className="flex items-center justify-between rounded-xl bg-[#11141a] border border-[#252a36] px-3.5 py-2.5 cursor-pointer">
            <div>
              <p className="text-xs font-semibold text-white">Show Corner Watermark</p>
              <p className="text-[11px] text-slate-400">
                Overlays across preview and burns into exported MP4
              </p>
            </div>
            <input
              type="checkbox"
              checked={brandKit.enabled}
              onChange={(e) => updateBrandKit({ enabled: e.target.checked })}
              className="accent-[#00d4ff] w-4 h-4 cursor-pointer"
            />
          </label>

          {/* Handle + Logo Upload */}
          <div className="space-y-2.5">
            <label className="block">
              <span className="text-[11px] font-medium text-slate-400">
                Creator Handle / Watermark Text
              </span>
              <input
                type="text"
                value={brandKit.handle}
                onChange={(e) => updateBrandKit({ handle: e.target.value })}
                placeholder="@yourhandle"
                className="mt-1 w-full rounded-lg bg-[#1b1f28] border border-[#2d3343] px-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#00d4ff]"
              />
            </label>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                {brandKit.logoDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={brandKit.logoDataUrl}
                    alt="Brand logo"
                    className="w-9 h-9 rounded-lg object-contain bg-[#0e1116] border border-[#2c3140] p-1 shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-lg bg-[#1b1f28] border border-dashed border-[#343b4e] flex items-center justify-center text-[10px] text-slate-500 shrink-0">
                    Logo
                  </div>
                )}
                <span className="text-[11px] text-slate-400 truncate">
                  {brandKit.logoDataUrl ? "Custom logo uploaded" : "Optional PNG / SVG logo"}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="px-2.5 py-1.5 rounded-lg bg-[#222735] hover:bg-[#2c3345] text-[11px] font-medium text-white flex items-center gap-1 cursor-pointer"
                >
                  <Upload className="w-3 h-3 text-[#00d4ff]" />
                  Upload
                </button>
                {brandKit.logoDataUrl && (
                  <button
                    onClick={() => updateBrandKit({ logoDataUrl: null })}
                    title="Remove logo"
                    className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                onChange={(e) => handleLogoUpload(e.target.files)}
                className="hidden"
              />
            </div>
          </div>

          {/* Corner Position */}
          <div>
            <span className="text-[11px] font-medium text-slate-400 block mb-1.5">
              Watermark Corner
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {CORNERS.map((c) => (
                <button
                  key={c.id}
                  onClick={() => updateBrandKit({ corner: c.id })}
                  className={`py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    brandKit.corner === c.id
                      ? "bg-[#00d4ff]/15 border-[#00d4ff] text-[#00d4ff]"
                      : "bg-[#1b1f28] border-[#2c3140] text-slate-300 hover:bg-[#242a38]"
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          {/* Scale & Opacity */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-400">Size</span>
                <span className="font-mono text-slate-200">
                  {Math.round(brandKit.scale * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0.5"
                max="1.8"
                step="0.05"
                value={brandKit.scale}
                onChange={(e) => updateBrandKit({ scale: parseFloat(e.target.value) })}
                className="w-full accent-[#00d4ff]"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-400">Opacity</span>
                <span className="font-mono text-slate-200">
                  {Math.round(brandKit.opacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0.15"
                max="1"
                step="0.05"
                value={brandKit.opacity}
                onChange={(e) => updateBrandKit({ opacity: parseFloat(e.target.value) })}
                className="w-full accent-[#00d4ff]"
              />
            </div>
          </div>

          <hr className="border-[#242834]" />

          {/* Brand Palette & Font */}
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-[11px] text-slate-400 block mb-1">
                  Primary Color
                </span>
                <input
                  type="color"
                  value={brandKit.primaryColor}
                  onChange={(e) => updateBrandKit({ primaryColor: e.target.value })}
                  className="w-full h-8 rounded-lg bg-transparent border border-[#2c3140] cursor-pointer"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-slate-400 block mb-1">
                  Caption Accent
                </span>
                <input
                  type="color"
                  value={brandKit.accentColor}
                  onChange={(e) => updateBrandKit({ accentColor: e.target.value })}
                  className="w-full h-8 rounded-lg bg-transparent border border-[#2c3140] cursor-pointer"
                />
              </label>
            </div>

            <label className="block">
              <span className="text-[11px] text-slate-400 block mb-1">Brand Font</span>
              <select
                value={brandKit.fontFamily}
                onChange={(e) => updateBrandKit({ fontFamily: e.target.value })}
                className="w-full rounded-lg bg-[#1b1f28] border border-[#2c3140] px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#00d4ff]"
              >
                {FONT_OPTIONS.map((f) => (
                  <option key={f.label} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>

            <button
              onClick={() => {
                const n = applyBrandKitToCaptions();
                setAppliedMsg(
                  n > 0 ? `Applied brand style to ${n} caption${n === 1 ? "" : "s"}` : "No captions on T1 yet"
                );
                setTimeout(() => setAppliedMsg(""), 2400);
              }}
              disabled={textCount === 0}
              className="w-full py-2 rounded-lg bg-[#00d4ff]/15 hover:bg-[#00d4ff]/25 border border-[#00d4ff]/35 text-xs font-semibold text-[#00d4ff] disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer flex items-center justify-center gap-1.5"
            >
              {appliedMsg ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  {appliedMsg}
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  Apply Brand Style to All Captions ({textCount})
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
