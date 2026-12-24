"use client";

import React, { useRef, useState } from "react";
import {
  Download,
  FileText,
  Film,
  Image as ImageIcon,
  Music,
  Palette,
  Plus,
  Sparkles,
  Sticker,
  Subtitles,
  Trash2,
  Type,
  Upload,
  Volume2,
} from "lucide-react";
import { useEditorStore } from "@/store/useEditorStore";
import { createSampleAssets, ingestMediaFile } from "@/lib/media";
import { formatShortDuration } from "@/lib/format";
import { TEXT_PRESETS } from "@/lib/textRenderer";
import { FILTER_PRESETS } from "@/lib/filters";
import { parseSrt, serializeClipsToSrt } from "@/lib/srt";
import {
  createStickerAsset,
  getStickerPreviewDataUrl,
  STICKER_DEFINITIONS,
  StickerId,
} from "@/lib/stickers";
import { createSfxAsset, SFX_DEFINITIONS, SfxId } from "@/lib/sfx";
import { MediaAsset, TextPresetId } from "@/types/editor";

type LeftTab = "media" | "text" | "filters" | "stickers";

const PRESET_ORDER: TextPresetId[] = ["bold-hook", "caption", "title", "lower-third"];

export function MediaBin() {
  const assets = useEditorStore((s) => s.assets);
  const clips = useEditorStore((s) => s.clips);
  const projectName = useEditorStore((s) => s.projectName);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const addAsset = useEditorStore((s) => s.addAsset);
  const removeAsset = useEditorStore((s) => s.removeAsset);
  const addClipFromAsset = useEditorStore((s) => s.addClipFromAsset);
  const addOverlayClipFromAsset = useEditorStore((s) => s.addOverlayClipFromAsset);
  const addVoiceoverClipFromAsset = useEditorStore((s) => s.addVoiceoverClipFromAsset);
  const addTextClip = useEditorStore((s) => s.addTextClip);
  const addCaptionLines = useEditorStore((s) => s.addCaptionLines);
  const importSrtCues = useEditorStore((s) => s.importSrtCues);
  const applyFilterPreset = useEditorStore((s) => s.applyFilterPreset);
  const applyFilterPresetToAllVideo = useEditorStore((s) => s.applyFilterPresetToAllVideo);

  const selectedVisualClip = clips.find(
    (c) => c.id === selectedClipId && (c.type === "video" || c.type === "image")
  );
  const textClipCount = clips.filter((c) => c.type === "text").length;

  const fileInputRef = useRef<HTMLInputElement>(null);
  const srtInputRef = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState<LeftTab>("media");
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [captionInput, setCaptionInput] = useState("");
  const [captionDuration, setCaptionDuration] = useState(2.5);
  const [srtStatus, setSrtStatus] = useState<string>("");

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setIsLoading(true);
    try {
      for (const file of Array.from(fileList)) {
        const asset = await ingestMediaFile(file);
        if (asset) addAsset(asset);
      }
    } catch (err) {
      console.error("Failed to import media:", err);
    } finally {
      setIsLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleLoadSamples = async () => {
    setIsLoading(true);
    try {
      const samples = await createSampleAssets();
      for (const sample of samples) {
        addAsset(sample);
        addClipFromAsset(sample.id);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleGenerateCaptions = () => {
    const lines = captionInput.split("\n");
    const added = addCaptionLines(lines, captionDuration);
    if (added > 0) {
      setCaptionInput("");
    }
  };

  const handleImportSrtFile = async (fileList: FileList | null) => {
    const file = fileList?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      const cues = parseSrt(content);
      if (cues.length === 0) {
        setSrtStatus("No valid SRT cues found.");
      } else {
        const added = importSrtCues(cues);
        setSrtStatus(`Imported ${added} caption${added === 1 ? "" : "s"} to T1.`);
      }
    } catch {
      setSrtStatus("Could not read SRT file.");
    } finally {
      if (srtInputRef.current) srtInputRef.current.value = "";
    }
  };

  const handleExportSrt = () => {
    const srtText = serializeClipsToSrt(clips);
    if (!srtText) return;
    const blob = new Blob([srtText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const safeName =
      (projectName || "subtitles")
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, "-")
        .replace(/^-|-$/g, "") || "subtitles";
    const a = document.createElement("a");
    a.href = url;
    a.download = `${safeName}.srt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setSrtStatus(`Exported ${safeName}.srt`);
  };

  const handleAddSticker = async (stickerId: StickerId) => {
    setIsLoading(true);
    try {
      const { asset, defaultScale } = await createStickerAsset(stickerId);
      addAsset(asset);
      addOverlayClipFromAsset(asset.id, {
        scale: defaultScale,
        fadeIn: 0.2,
        fadeOut: 0.2,
      });
    } catch (err) {
      console.error("Failed to create sticker:", err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddSfx = async (sfxId: SfxId) => {
    setIsLoading(true);
    try {
      const asset = await createSfxAsset(sfxId);
      addAsset(asset);
      const now = useEditorStore.getState().currentTime;
      addVoiceoverClipFromAsset(asset.id, now);
    } catch (err) {
      console.error("Failed to create SFX:", err);
    } finally {
      setIsLoading(false);
    }
  };

  const onDragStartAsset = (e: React.DragEvent, asset: MediaAsset) => {
    e.dataTransfer.setData("application/x-cutflow-asset", asset.id);
    e.dataTransfer.effectAllowed = "copy";
  };

  return (
    <aside className="w-72 shrink-0 border-r border-[#262a34] bg-[#14161b] flex flex-col min-h-0">
      {/* Tabs */}
      <div className="px-1.5 pt-2 border-b border-[#242833] grid grid-cols-4 gap-0.5">
        <button
          onClick={() => setActiveTab("media")}
          className={`flex flex-col items-center justify-center gap-0.5 py-1.5 text-[10px] font-semibold border-b-2 transition-colors cursor-pointer ${
            activeTab === "media"
              ? "border-[#00d4ff] text-white"
              : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          <Film className="w-3.5 h-3.5" />
          Media
        </button>
        <button
          onClick={() => setActiveTab("text")}
          className={`flex flex-col items-center justify-center gap-0.5 py-1.5 text-[10px] font-semibold border-b-2 transition-colors cursor-pointer ${
            activeTab === "text"
              ? "border-[#00d4ff] text-white"
              : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          <Type className="w-3.5 h-3.5" />
          Text
        </button>
        <button
          onClick={() => setActiveTab("filters")}
          className={`flex flex-col items-center justify-center gap-0.5 py-1.5 text-[10px] font-semibold border-b-2 transition-colors cursor-pointer ${
            activeTab === "filters"
              ? "border-[#00d4ff] text-white"
              : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          <Palette className="w-3.5 h-3.5" />
          Filters
        </button>
        <button
          onClick={() => setActiveTab("stickers")}
          className={`flex flex-col items-center justify-center gap-0.5 py-1.5 text-[10px] font-semibold border-b-2 transition-colors cursor-pointer ${
            activeTab === "stickers"
              ? "border-[#00d4ff] text-white"
              : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          <Sticker className="w-3.5 h-3.5" />
          Stickers
        </button>
      </div>

      {activeTab === "media" ? (
        <>
          {/* Media Action Bar */}
          <div className="px-3 py-2 border-b border-[#20242e] flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-400">
              {assets.length} {assets.length === 1 ? "item" : "items"}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                onClick={handleLoadSamples}
                disabled={isLoading}
                title="Generate sample clips & audio to try the editor immediately"
                className="flex items-center gap-1 px-2 py-1 rounded-md bg-[#1f2430] hover:bg-[#2a3040] text-[11px] font-medium text-[#00d4ff] transition-colors cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                Samples
              </button>
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={isLoading}
                className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#262b38] hover:bg-[#323848] text-[11px] font-medium text-white transition-colors cursor-pointer"
              >
                <Upload className="w-3 h-3" />
                Import
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="video/*,audio/*,image/*"
              onChange={(e) => handleFiles(e.target.files)}
              className="hidden"
            />
          </div>

          {/* Dropzone & Asset Grid */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingOver(true);
            }}
            onDragLeave={() => setIsDraggingOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingOver(false);
              handleFiles(e.dataTransfer.files);
            }}
            className={`flex-1 overflow-y-auto p-3 transition-colors ${
              isDraggingOver
                ? "bg-[#00d4ff]/10 ring-1 ring-inset ring-[#00d4ff]/50"
                : ""
            }`}
          >
            {assets.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4 py-8 border border-dashed border-[#2d3240] rounded-xl bg-[#181b22]/60">
                <div className="w-10 h-10 rounded-full bg-[#222734] flex items-center justify-center mb-3">
                  <Upload className="w-5 h-5 text-[#00d4ff]" />
                </div>
                <p className="text-xs font-medium text-slate-200 mb-1">
                  Drop videos, audio, or images
                </p>
                <p className="text-[11px] text-slate-400 mb-4">
                  MP4, WebM, MOV, MP3, WAV, PNG, JPG
                </p>
                <div className="flex flex-col gap-2 w-full">
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-1.5 rounded-lg bg-[#252a36] hover:bg-[#303747] text-xs font-medium text-white transition-colors cursor-pointer"
                  >
                    Browse Files
                  </button>
                  <button
                    onClick={handleLoadSamples}
                    disabled={isLoading}
                    className="w-full py-1.5 rounded-lg bg-[#00d4ff]/15 hover:bg-[#00d4ff]/25 text-xs font-medium text-[#00d4ff] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Load Sample Project
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                {assets.map((asset) => (
                  <div
                    key={asset.id}
                    draggable
                    onDragStart={(e) => onDragStartAsset(e, asset)}
                    onDoubleClick={() => addClipFromAsset(asset.id)}
                    className="group relative rounded-lg overflow-hidden bg-[#1b1f27] border border-[#2a2f3c] hover:border-[#00d4ff]/60 transition-colors cursor-grab active:cursor-grabbing"
                  >
                    <div className="aspect-video bg-[#0f1116] relative flex items-center justify-center overflow-hidden">
                      {asset.thumbnailUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={asset.thumbnailUrl}
                          alt={asset.name}
                          className="w-full h-full object-cover"
                          draggable={false}
                        />
                      ) : (
                        <div className="flex flex-col items-center gap-1 text-emerald-400">
                          <Music className="w-6 h-6" />
                          <span className="text-[10px] uppercase tracking-wider font-semibold">
                            Audio
                          </span>
                        </div>
                      )}

                      <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono text-slate-200">
                        {formatShortDuration(asset.duration)}
                      </span>

                      <span className="absolute top-1 left-1 p-1 rounded bg-black/65 text-slate-200">
                        {asset.type === "video" && <Film className="w-2.5 h-2.5" />}
                        {asset.type === "audio" && (
                          <Music className="w-2.5 h-2.5 text-emerald-400" />
                        )}
                        {asset.type === "image" && (
                          <ImageIcon className="w-2.5 h-2.5 text-amber-400" />
                        )}
                      </span>

                      <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            addClipFromAsset(asset.id);
                          }}
                          title="Add to timeline"
                          className="p-1.5 rounded-full bg-[#00d4ff] text-[#05121b] hover:scale-105 transition-transform cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" strokeWidth={3} />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            removeAsset(asset.id);
                          }}
                          title="Remove from media bin"
                          className="p-1.5 rounded-full bg-[#242834] text-rose-400 hover:bg-rose-500 hover:text-white transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="px-2 py-1.5">
                      <p className="text-[11px] text-slate-200 truncate" title={asset.name}>
                        {asset.name}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      ) : activeTab === "text" ? (
        /* Text & Captions Tab */
        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Text Presets
            </p>
            <div className="grid grid-cols-1 gap-2">
              {PRESET_ORDER.map((presetId) => {
                const preset = TEXT_PRESETS[presetId];
                return (
                  <button
                    key={presetId}
                    onClick={() => addTextClip(presetId)}
                    className="group text-left p-2.5 rounded-xl bg-[#1a1e27] hover:bg-[#222836] border border-[#2a2f3d] hover:border-amber-400/60 transition-colors cursor-pointer flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white">
                        {preset.label}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {preset.description}
                      </p>
                    </div>
                    <span className="p-1.5 rounded-lg bg-amber-400/15 text-amber-300 group-hover:bg-amber-400 group-hover:text-slate-950 transition-colors shrink-0">
                      <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <hr className="border-[#242833]" />

          {/* Quick Multi-Line Captions */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Subtitles className="w-3.5 h-3.5 text-amber-400" />
                Quick Captions
              </p>
              <span className="text-[10px] font-mono text-slate-400">
                {captionDuration}s / line
              </span>
            </div>
            <textarea
              rows={4}
              value={captionInput}
              onChange={(e) => setCaptionInput(e.target.value)}
              placeholder={"Paste one caption per line...\nWelcome to CutFlow!\nEdit videos right in your browser."}
              className="w-full rounded-lg bg-[#101319] border border-[#2a2f3c] p-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#00d4ff] resize-none"
            />
            <div className="flex items-center gap-2">
              <input
                type="range"
                min="1"
                max="6"
                step="0.5"
                value={captionDuration}
                onChange={(e) => setCaptionDuration(parseFloat(e.target.value))}
                className="flex-1 accent-amber-400"
              />
              <button
                onClick={handleGenerateCaptions}
                disabled={!captionInput.trim()}
                className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer shrink-0"
              >
                Add Lines
              </button>
            </div>
          </div>

          <hr className="border-[#242833]" />

          {/* SRT Subtitle Import / Export */}
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-[#00d4ff]" />
              SRT Subtitles
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => srtInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-[#212633] hover:bg-[#2b3142] border border-[#2f3648] text-xs font-medium text-slate-200 transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-[#00d4ff]" />
                Import .srt
              </button>
              <button
                onClick={handleExportSrt}
                disabled={textClipCount === 0}
                className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-[#212633] hover:bg-[#2b3142] border border-[#2f3648] text-xs font-medium text-slate-200 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                Export .srt
              </button>
            </div>
            <input
              ref={srtInputRef}
              type="file"
              accept=".srt,.txt"
              onChange={(e) => handleImportSrtFile(e.target.files)}
              className="hidden"
            />
            {srtStatus && (
              <p className="text-[11px] text-emerald-400/90">{srtStatus}</p>
            )}
          </div>
        </div>
      ) : activeTab === "filters" ? (
        /* Filters & Color Looks Tab */
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Color Looks
            </p>
            <span className="text-[10px] text-slate-400 truncate max-w-[140px]">
              {selectedVisualClip ? selectedVisualClip.name : "Applies to all video"}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {FILTER_PRESETS.map((preset) => {
              const isActive = selectedVisualClip?.color.preset === preset.id;
              return (
                <button
                  key={preset.id}
                  onClick={() => {
                    if (selectedVisualClip) {
                      applyFilterPreset(selectedVisualClip.id, preset.id);
                    } else {
                      applyFilterPresetToAllVideo(preset.id);
                    }
                  }}
                  className={`group rounded-xl overflow-hidden border text-left transition-all cursor-pointer ${
                    isActive
                      ? "border-[#00d4ff] ring-1 ring-[#00d4ff] bg-[#1d2330]"
                      : "border-[#2a2f3d] bg-[#1a1e27] hover:border-slate-500"
                  }`}
                >
                  <div
                    className="h-14 w-full"
                    style={{ background: preset.swatch }}
                  />
                  <div className="px-2 py-1.5 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-200">
                      {preset.label}
                    </span>
                    {isActive && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[#00d4ff]" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {selectedVisualClip && (
            <button
              onClick={() =>
                applyFilterPresetToAllVideo(selectedVisualClip.color.preset)
              }
              className="w-full py-1.5 rounded-lg bg-[#222735] hover:bg-[#2c3345] text-[11px] font-medium text-slate-200 transition-colors cursor-pointer"
            >
              Apply &ldquo;{selectedVisualClip.color.preset}&rdquo; to all video clips
            </button>
          )}
        </div>
      ) : (
        /* Stickers, Callouts & Creator SFX Tab */
        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Stickers & Callouts
              </p>
              <span className="text-[10px] text-slate-500">Adds to V2</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {STICKER_DEFINITIONS.map((sticker) => (
                <button
                  key={sticker.id}
                  disabled={isLoading}
                  onClick={() => handleAddSticker(sticker.id)}
                  className="group rounded-xl border border-[#2a2f3d] hover:border-[#00d4ff]/60 bg-[#1a1e27] hover:bg-[#212734] p-2.5 flex flex-col items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <div className="w-full h-14 rounded-lg bg-[#0f1116] flex items-center justify-center p-2 overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={getStickerPreviewDataUrl(sticker)}
                      alt={sticker.label}
                      className="max-w-full max-h-full object-contain group-hover:scale-105 transition-transform"
                    />
                  </div>
                  <div className="w-full flex items-center justify-between gap-1">
                    <span className="text-[11px] font-medium text-slate-200 truncate">
                      {sticker.label}
                    </span>
                    <Plus className="w-3 h-3 text-[#00d4ff] shrink-0" />
                  </div>
                </button>
              ))}
            </div>
          </div>

          <hr className="border-[#242833]" />

          {/* Procedural Creator SFX Pack */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                Creator SFX
              </p>
              <span className="text-[10px] text-slate-500">At playhead</span>
            </div>

            <div className="space-y-1.5">
              {SFX_DEFINITIONS.map((sfx) => (
                <button
                  key={sfx.id}
                  disabled={isLoading}
                  onClick={() => handleAddSfx(sfx.id)}
                  className="w-full px-2.5 py-2 rounded-lg border border-[#2a2f3d] hover:border-emerald-400/60 bg-[#1a1e27] hover:bg-[#202733] flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <div className="text-left min-w-0">
                    <p className={`text-xs font-semibold ${sfx.accent}`}>
                      {sfx.label}
                    </p>
                    <p className="text-[10px] text-slate-400 truncate">
                      {sfx.description} • {sfx.duration.toFixed(2)}s
                    </p>
                  </div>
                  <span className="p-1 rounded-md bg-emerald-500/15 text-emerald-300 shrink-0">
                    <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
