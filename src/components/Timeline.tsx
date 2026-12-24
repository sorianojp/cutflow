"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  Copy,
  Delete,
  Eye,
  EyeOff,
  Film,
  Lock,
  Magnet,
  Mic,
  Music,
  Plus,
  Scissors,
  Sparkles,
  Trash2,
  Type,
  Unlock,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useEditorStore } from "@/store/useEditorStore";
import { findSnapTarget, formatShortDuration } from "@/lib/format";
import { isDefaultColor } from "@/lib/filters";
import { getNextTransition, TRANSITION_OPTIONS } from "@/lib/transitions";
import { WaveformCanvas } from "@/components/WaveformCanvas";
import { TimelineClip, TimelineSnapshot, Track } from "@/types/editor";

const TRACK_HEADER_WIDTH = 160;
const TRACK_ROW_HEIGHT = 56;
const RULER_HEIGHT = 28;

type DragMode = "move" | "trim-left" | "trim-right";

interface ActiveDrag {
  mode: DragMode;
  clipId: string;
  startX: number;
  origStart: number;
  origDuration: number;
  origTrackId: string;
  beforeSnapshot: TimelineSnapshot;
  moved: boolean;
}

interface TimelineProps {
  onOpenVoiceover?: () => void;
}

export function Timeline({ onOpenVoiceover }: TimelineProps = {}) {
  const tracks = useEditorStore((s) => s.tracks);
  const clips = useEditorStore((s) => s.clips);
  const assets = useEditorStore((s) => s.assets);
  const reviewNotes = useEditorStore((s) => s.reviewNotes);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const currentTime = useEditorStore((s) => s.currentTime);
  const zoom = useEditorStore((s) => s.zoom);
  const snapEnabled = useEditorStore((s) => s.snapEnabled);

  const selectClip = useEditorStore((s) => s.selectClip);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);
  const setZoom = useEditorStore((s) => s.setZoom);
  const setSnapEnabled = useEditorStore((s) => s.setSnapEnabled);
  const addTrack = useEditorStore((s) => s.addTrack);
  const removeTrack = useEditorStore((s) => s.removeTrack);
  const toggleTrackMute = useEditorStore((s) => s.toggleTrackMute);
  const toggleTrackHidden = useEditorStore((s) => s.toggleTrackHidden);
  const toggleTrackLock = useEditorStore((s) => s.toggleTrackLock);
  const addClipFromAsset = useEditorStore((s) => s.addClipFromAsset);
  const updateClip = useEditorStore((s) => s.updateClip);
  const moveClip = useEditorStore((s) => s.moveClip);
  const trimClipLeft = useEditorStore((s) => s.trimClipLeft);
  const trimClipRight = useEditorStore((s) => s.trimClipRight);
  const splitAtPlayhead = useEditorStore((s) => s.splitAtPlayhead);
  const deleteClip = useEditorStore((s) => s.deleteClip);
  const rippleDeleteClip = useEditorStore((s) => s.rippleDeleteClip);
  const duplicateClip = useEditorStore((s) => s.duplicateClip);
  const getSnapshot = useEditorStore((s) => s.getSnapshot);
  const commitHistory = useEditorStore((s) => s.commitHistory);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const trackHeadersRef = useRef<HTMLDivElement>(null);
  const tracksAreaRef = useRef<HTMLDivElement>(null);
  const [snapGuideTime, setSnapGuideTime] = useState<number | null>(null);
  const [dragOverTrackId, setDragOverTrackId] = useState<string | null>(null);

  const totalDuration = useMemo(
    () => clips.reduce((m, c) => Math.max(m, c.start + c.duration), 0),
    [clips]
  );

  const timelineSeconds = Math.max(30, Math.ceil(totalDuration + 15));
  const timelineWidth = timelineSeconds * zoom;

  const tickStep = useMemo(() => {
    if (zoom >= 140) return 1;
    if (zoom >= 65) return 2;
    if (zoom >= 35) return 5;
    return 10;
  }, [zoom]);

  const ticks = useMemo(() => {
    const arr: number[] = [];
    for (let t = 0; t <= timelineSeconds; t += tickStep) {
      arr.push(t);
    }
    return arr;
  }, [timelineSeconds, tickStep]);

  const assetById = useMemo(
    () => new Map(assets.map((a) => [a.id, a])),
    [assets]
  );

  const clientXToTime = (clientX: number): number => {
    const el = scrollContainerRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const offsetX = clientX - rect.left + el.scrollLeft;
    return Math.max(0, offsetX / zoom);
  };

  // Ruler scrubbing
  const handleRulerPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    setIsPlaying(false);
    setCurrentTime(clientXToTime(e.clientX));

    const onMove = (ev: PointerEvent) => {
      setCurrentTime(clientXToTime(ev.clientX));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Collect snap targets excluding the currently dragged clip
  const getSnapPoints = (excludeClipId: string): number[] => {
    const state = useEditorStore.getState();
    const pts = [0, state.currentTime];
    for (const c of state.clips) {
      if (c.id === excludeClipId) continue;
      pts.push(c.start, c.start + c.duration);
    }
    return pts;
  };

  // Clip move / trim pointer handler
  const startClipDrag = (
    e: React.PointerEvent,
    clip: TimelineClip,
    mode: DragMode
  ) => {
    e.stopPropagation();
    e.preventDefault();

    const track = tracks.find((t) => t.id === clip.trackId);
    selectClip(clip.id);
    if (track?.locked) return;

    const drag: ActiveDrag = {
      mode,
      clipId: clip.id,
      startX: e.clientX,
      origStart: clip.start,
      origDuration: clip.duration,
      origTrackId: clip.trackId,
      beforeSnapshot: getSnapshot(),
      moved: false,
    };

    const snapPoints = getSnapPoints(clip.id);
    const snapThreshold = 10 / zoom; // 10px snap radius

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - drag.startX;
      const dt = dx / zoom;

      if (Math.abs(dx) > 2) {
        drag.moved = true;
      }

      if (drag.mode === "move") {
        let candidateStart = Math.max(0, drag.origStart + dt);
        let activeSnap: number | null = null;

        if (snapEnabled) {
          const snapStart = findSnapTarget(candidateStart, snapPoints, snapThreshold);
          const snapEnd = findSnapTarget(
            candidateStart + drag.origDuration,
            snapPoints,
            snapThreshold
          );
          if (snapStart.snapped) {
            candidateStart = snapStart.time;
            activeSnap = snapStart.snapPoint;
          } else if (snapEnd.snapped) {
            candidateStart = Math.max(0, snapEnd.time - drag.origDuration);
            activeSnap = snapEnd.snapPoint;
          }
        }
        setSnapGuideTime(activeSnap);

        // Determine hovered track vertically
        let targetTrackId = drag.origTrackId;
        if (tracksAreaRef.current) {
          const areaRect = tracksAreaRef.current.getBoundingClientRect();
          const relY = ev.clientY - areaRect.top;
          const rowIdx = Math.floor(relY / TRACK_ROW_HEIGHT);
          const currentTracks = useEditorStore.getState().tracks;
          if (rowIdx >= 0 && rowIdx < currentTracks.length) {
            targetTrackId = currentTracks[rowIdx].id;
          }
        }

        moveClip(drag.clipId, targetTrackId, candidateStart);
      } else if (drag.mode === "trim-left") {
        let candidateStart = Math.max(0, drag.origStart + dt);
        let activeSnap: number | null = null;
        if (snapEnabled) {
          const snap = findSnapTarget(candidateStart, snapPoints, snapThreshold);
          if (snap.snapped) {
            candidateStart = snap.time;
            activeSnap = snap.snapPoint;
          }
        }
        setSnapGuideTime(activeSnap);
        trimClipLeft(drag.clipId, candidateStart);
      } else if (drag.mode === "trim-right") {
        let candidateEnd = Math.max(drag.origStart + 0.2, drag.origStart + drag.origDuration + dt);
        let activeSnap: number | null = null;
        if (snapEnabled) {
          const snap = findSnapTarget(candidateEnd, snapPoints, snapThreshold);
          if (snap.snapped) {
            candidateEnd = snap.time;
            activeSnap = snap.snapPoint;
          }
        }
        setSnapGuideTime(activeSnap);
        trimClipRight(drag.clipId, candidateEnd - drag.origStart);
      }
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setSnapGuideTime(null);
      if (drag.moved) {
        commitHistory(drag.beforeSnapshot);
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Drag from Media Bin onto a track row
  const handleTrackDrop = (e: React.DragEvent, track: Track) => {
    e.preventDefault();
    setDragOverTrackId(null);
    const assetId = e.dataTransfer.getData("application/x-cutflow-asset");
    if (!assetId) return;
    const dropTime = clientXToTime(e.clientX);
    addClipFromAsset(assetId, track.id, dropTime);
  };

  const textTrackCount = tracks.filter((t) => t.type === "text").length;
  const videoTrackCount = tracks.filter((t) => t.type === "video").length;
  const audioTrackCount = tracks.filter((t) => t.type === "audio").length;

  return (
    <section className="h-72 shrink-0 border-t border-[#262a34] bg-[#13151a] flex flex-col min-h-0">
      {/* Timeline Toolbar */}
      <div className="h-10 shrink-0 px-3 border-b border-[#242833] flex items-center justify-between gap-2 bg-[#161920]">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => splitAtPlayhead()}
            title="Split clip at playhead (S)"
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#20242f] hover:bg-[#2a3040] text-xs font-medium text-slate-200 transition-colors cursor-pointer"
          >
            <Scissors className="w-3.5 h-3.5 text-[#00d4ff]" />
            Split
          </button>

          <button
            onClick={() => selectedClipId && duplicateClip(selectedClipId)}
            disabled={!selectedClipId}
            title="Duplicate selected clip"
            className="p-1.5 rounded-md text-slate-300 hover:bg-[#242936] disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => selectedClipId && deleteClip(selectedClipId)}
            disabled={!selectedClipId}
            title="Delete selected clip (Backspace)"
            className="p-1.5 rounded-md text-slate-300 hover:bg-rose-500/20 hover:text-rose-400 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => selectedClipId && rippleDeleteClip(selectedClipId)}
            disabled={!selectedClipId}
            title="Ripple Delete — delete & close gap (Shift+Backspace)"
            className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-slate-300 hover:bg-rose-500/20 hover:text-rose-300 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Delete className="w-3.5 h-3.5" />
            Ripple
          </button>

          <div className="h-4 w-px bg-[#2c313f] mx-1" />

          <button
            onClick={() => setSnapEnabled(!snapEnabled)}
            title="Toggle magnetic snapping"
            className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              snapEnabled
                ? "bg-[#00d4ff]/15 text-[#00d4ff]"
                : "text-slate-400 hover:bg-[#222631]"
            }`}
          >
            <Magnet className="w-3.5 h-3.5" />
            Snap
          </button>

          <div className="h-4 w-px bg-[#2c313f] mx-1" />

          <button
            onClick={() => addTrack("text")}
            className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-slate-300 hover:bg-[#222734] transition-colors cursor-pointer"
          >
            <Plus className="w-3 h-3 text-amber-400" />
            Text
          </button>
          <button
            onClick={() => addTrack("video")}
            className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-slate-300 hover:bg-[#222734] transition-colors cursor-pointer"
          >
            <Plus className="w-3 h-3 text-cyan-400" />
            Video
          </button>
          <button
            onClick={() => addTrack("audio")}
            className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-slate-300 hover:bg-[#222734] transition-colors cursor-pointer"
          >
            <Plus className="w-3 h-3 text-emerald-400" />
            Audio
          </button>

          {onOpenVoiceover && (
            <>
              <div className="h-4 w-px bg-[#2c313f] mx-1" />
              <button
                onClick={onOpenVoiceover}
                title="Record microphone voiceover"
                className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-[11px] font-medium text-rose-300 transition-colors cursor-pointer"
              >
                <Mic className="w-3 h-3" />
                Voiceover
              </button>
            </>
          )}
        </div>

        {/* Zoom Controls */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setZoom(zoom - 20)}
            title="Zoom out"
            className="p-1 rounded text-slate-400 hover:text-white hover:bg-[#242834] cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <input
            type="range"
            min="20"
            max="260"
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            aria-label="Timeline zoom"
            className="w-24 accent-[#00d4ff]"
          />
          <button
            onClick={() => setZoom(zoom + 20)}
            title="Zoom in"
            className="p-1 rounded text-slate-400 hover:text-white hover:bg-[#242834] cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Timeline Body: Sticky Track Headers + Scrollable Track Lanes */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Track Headers */}
        <div
          ref={trackHeadersRef}
          style={{ width: TRACK_HEADER_WIDTH }}
          className="shrink-0 border-r border-[#262a34] bg-[#14171d] flex flex-col overflow-hidden"
        >
          {/* Ruler corner spacer */}
          <div
            style={{ height: RULER_HEIGHT }}
            className="shrink-0 border-b border-[#242833] px-3 flex items-center text-[10px] font-mono uppercase tracking-wider text-slate-500"
          >
            Tracks
          </div>

          {tracks.map((track) => {
            const canRemove =
              track.type === "text"
                ? textTrackCount > 1
                : track.type === "video"
                ? videoTrackCount > 1
                : audioTrackCount > 1;
            return (
              <div
                key={track.id}
                style={{ height: TRACK_ROW_HEIGHT }}
                className="shrink-0 border-b border-[#20242e] px-2.5 flex items-center justify-between gap-1"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`w-6 h-5 rounded text-[10px] font-bold flex items-center justify-center shrink-0 ${
                      track.type === "text"
                        ? "bg-amber-500/20 text-amber-300"
                        : track.type === "video"
                        ? "bg-cyan-500/15 text-cyan-300"
                        : "bg-emerald-500/15 text-emerald-300"
                    }`}
                  >
                    {track.name}
                  </span>
                </div>

                <div className="flex items-center gap-0.5">
                  {track.type !== "text" && (
                    <button
                      onClick={() => toggleTrackMute(track.id)}
                      title={track.muted ? "Unmute track" : "Mute track"}
                      className={`p-1 rounded hover:bg-[#242936] cursor-pointer ${
                        track.muted ? "text-rose-400" : "text-slate-400"
                      }`}
                    >
                      {track.muted ? (
                        <VolumeX className="w-3.5 h-3.5" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}

                  {(track.type === "video" || track.type === "text") && (
                    <button
                      onClick={() => toggleTrackHidden(track.id)}
                      title={track.hidden ? "Show track" : "Hide track"}
                      className={`p-1 rounded hover:bg-[#242936] cursor-pointer ${
                        track.hidden ? "text-amber-400" : "text-slate-400"
                      }`}
                    >
                      {track.hidden ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}

                  <button
                    onClick={() => toggleTrackLock(track.id)}
                    title={track.locked ? "Unlock track" : "Lock track"}
                    className={`p-1 rounded hover:bg-[#242936] cursor-pointer ${
                      track.locked ? "text-amber-400" : "text-slate-400"
                    }`}
                  >
                    {track.locked ? (
                      <Lock className="w-3.5 h-3.5" />
                    ) : (
                      <Unlock className="w-3.5 h-3.5" />
                    )}
                  </button>

                  {canRemove && (
                    <button
                      onClick={() => removeTrack(track.id)}
                      title="Remove track"
                      className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-[#242936] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Right Scrollable Lanes */}
        <div
          ref={scrollContainerRef}
          onScroll={(e) => {
            if (trackHeadersRef.current) {
              trackHeadersRef.current.scrollTop = e.currentTarget.scrollTop;
            }
          }}
          onClick={(e) => {
            selectClip(null);
            setIsPlaying(false);
            setCurrentTime(clientXToTime(e.clientX));
          }}
          className="flex-1 overflow-x-auto overflow-y-auto relative bg-[#0f1116]"
        >
          <div style={{ width: timelineWidth }} className="relative min-h-full">
            {/* Time Ruler */}
            <div
              style={{ height: RULER_HEIGHT }}
              onPointerDown={handleRulerPointerDown}
              className="sticky top-0 z-20 bg-[#151820] border-b border-[#252a35] relative cursor-ew-resize"
            >
              {ticks.map((t) => (
                <div
                  key={t}
                  style={{ left: t * zoom }}
                  className="absolute top-0 bottom-0 border-l border-[#2e3444] pl-1 flex items-start pt-1 pointer-events-none"
                >
                  <span className="text-[10px] font-mono text-slate-400 leading-none">
                    {formatShortDuration(t)}
                  </span>
                </div>
              ))}

              {/* RVS Review Note Pins on Ruler */}
              {reviewNotes.map((note) => (
                <button
                  key={note.id}
                  type="button"
                  title={`${formatShortDuration(note.time)} — ${note.text}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsPlaying(false);
                    setCurrentTime(note.time);
                  }}
                  style={{ left: note.time * zoom - 5 }}
                  className={`absolute bottom-0.5 w-2.5 h-2.5 rounded-full border border-slate-950 z-30 hover:scale-125 transition-transform cursor-pointer shadow ${
                    note.resolved ? "bg-emerald-400/75" : "bg-rose-500"
                  }`}
                />
              ))}
            </div>

            {/* Track Lanes */}
            <div ref={tracksAreaRef} className="relative">
              {tracks.map((track) => {
                const trackClips = clips.filter((c) => c.trackId === track.id);
                const isDragOver = dragOverTrackId === track.id;

                return (
                  <div
                    key={track.id}
                    data-ai-zone={`timeline-${track.type}`}
                    style={{ height: TRACK_ROW_HEIGHT }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverTrackId(track.id);
                    }}
                    onDragLeave={() => setDragOverTrackId(null)}
                    onDrop={(e) => handleTrackDrop(e, track)}
                    className={`relative border-b border-[#1d212b] transition-colors ${
                      isDragOver
                        ? "bg-[#00d4ff]/10"
                        : track.type === "video"
                        ? "bg-[#11141a]"
                        : "bg-[#0e1214]"
                    } ${track.locked ? "opacity-60" : ""}`}
                  >
                    {trackClips.map((clip) => {
                      const isSelected = clip.id === selectedClipId;
                      const asset = assetById.get(clip.assetId);
                      const leftPx = clip.start * zoom;
                      const widthPx = Math.max(18, clip.duration * zoom);

                      return (
                        <div
                          key={clip.id}
                          style={{
                            left: leftPx,
                            width: widthPx,
                            top: 6,
                            height: TRACK_ROW_HEIGHT - 12,
                          }}
                          onPointerDown={(e) => startClipDrag(e, clip, "move")}
                          onClick={(e) => {
                            e.stopPropagation();
                            selectClip(clip.id);
                          }}
                          className={`group absolute rounded-md overflow-hidden flex items-center select-none cursor-grab active:cursor-grabbing transition-shadow ${
                            clip.type === "text"
                              ? "bg-gradient-to-r from-amber-700/85 to-orange-700/80 border border-amber-400/50"
                              : clip.type === "audio"
                              ? "bg-gradient-to-r from-emerald-900/90 to-teal-900/80 border border-emerald-500/40"
                              : clip.type === "image"
                              ? "bg-gradient-to-r from-indigo-900/90 to-violet-900/80 border border-indigo-400/40"
                              : "bg-gradient-to-r from-sky-900/90 to-cyan-900/80 border border-cyan-400/40"
                          } ${
                            isSelected
                              ? "ring-2 ring-[#00d4ff] border-[#00d4ff] z-10 shadow-lg shadow-cyan-500/15"
                              : "hover:brightness-110"
                          }`}
                        >
                          {/* Subtle Thumbnail Backdrop for Video/Image */}
                          {asset?.thumbnailUrl && (
                            <div
                              className="absolute inset-0 opacity-30 bg-repeat-x bg-center pointer-events-none"
                              style={{
                                backgroundImage: `url(${asset.thumbnailUrl})`,
                                backgroundSize: "auto 100%",
                              }}
                            />
                          )}

                          {/* Live Audio Waveform */}
                          {clip.type === "audio" &&
                            asset?.waveformPeaks &&
                            asset.waveformPeaks.length > 0 && (
                              <div className="absolute inset-0 flex items-center pointer-events-none opacity-85">
                                <WaveformCanvas
                                  peaks={asset.waveformPeaks}
                                  widthPx={widthPx}
                                  heightPx={TRACK_ROW_HEIGHT - 16}
                                  sourceStart={clip.sourceStart}
                                  sourceDuration={clip.sourceDuration}
                                  clipDuration={clip.duration}
                                  speed={clip.speed}
                                  volume={clip.volume}
                                  fadeIn={clip.fadeIn}
                                  fadeOut={clip.fadeOut}
                                  color="rgba(52, 211, 153, 0.78)"
                                />
                              </div>
                            )}

                          {/* Subtle Audio Waveform Strip on Video Clips */}
                          {clip.type === "video" &&
                            clip.volume > 0 &&
                            asset?.waveformPeaks &&
                            asset.waveformPeaks.length > 0 && (
                              <div className="absolute inset-x-0 bottom-0.5 pointer-events-none opacity-75">
                                <WaveformCanvas
                                  peaks={asset.waveformPeaks}
                                  widthPx={widthPx}
                                  heightPx={14}
                                  sourceStart={clip.sourceStart}
                                  sourceDuration={clip.sourceDuration}
                                  clipDuration={clip.duration}
                                  speed={clip.speed}
                                  volume={clip.volume}
                                  fadeIn={clip.fadeIn}
                                  fadeOut={clip.fadeOut}
                                  color="rgba(103, 232, 249, 0.72)"
                                />
                              </div>
                            )}

                          {/* Fade In / Fade Out visual ramps */}
                          {clip.fadeIn > 0 && (
                            <div
                              style={{ width: Math.min(widthPx / 2, clip.fadeIn * zoom) }}
                              className="absolute left-0 top-0 bottom-0 pointer-events-none z-10 bg-gradient-to-r from-black/70 to-transparent border-r border-dashed border-cyan-300/50"
                            />
                          )}
                          {clip.fadeOut > 0 && (
                            <div
                              style={{ width: Math.min(widthPx / 2, clip.fadeOut * zoom) }}
                              className="absolute right-0 top-0 bottom-0 pointer-events-none z-10 bg-gradient-to-l from-black/70 to-transparent border-l border-dashed border-cyan-300/50"
                            />
                          )}

                          {/* Clip Label */}
                          <div className="relative z-10 mx-2 px-1.5 py-0.5 rounded bg-black/45 backdrop-blur-[1px] flex items-center gap-1.5 min-w-0 pointer-events-none">
                            {clip.type === "text" ? (
                              <Type className="w-3 h-3 text-amber-300 shrink-0" />
                            ) : clip.type === "audio" ? (
                              <Music className="w-3 h-3 text-emerald-300 shrink-0" />
                            ) : (
                              <Film className="w-3 h-3 text-cyan-200 shrink-0" />
                            )}
                            <span className="text-[11px] font-medium text-white truncate drop-shadow">
                              {clip.type === "text" && clip.textStyle
                                ? clip.textStyle.text
                                : clip.name}
                            </span>
                            {(clip.type === "video" || clip.type === "image") &&
                              !isDefaultColor(clip.color) && (
                                <span className="text-[9px] font-bold px-1 rounded bg-violet-500/80 text-white shrink-0">
                                  FX
                                </span>
                              )}
                            {widthPx > 105 && (
                              <span className="text-[10px] font-mono text-white/75 shrink-0">
                                {clip.duration.toFixed(1)}s
                              </span>
                            )}
                          </div>

                          {/* Keyframe Diamonds */}
                          {clip.keyframes.length > 0 && (
                            <div className="absolute inset-x-0 bottom-1 h-3 pointer-events-none z-30">
                              {clip.keyframes.map((kf) => {
                                const kfLeft = Math.min(
                                  Math.max(14, widthPx - 14),
                                  Math.max(14, (kf.time / Math.max(0.01, clip.duration)) * widthPx)
                                );
                                return (
                                  <button
                                    key={kf.id}
                                    type="button"
                                    title={`Keyframe at ${(clip.start + kf.time).toFixed(2)}s`}
                                    onPointerDown={(ev) => ev.stopPropagation()}
                                    onClick={(ev) => {
                                      ev.stopPropagation();
                                      selectClip(clip.id);
                                      setCurrentTime(clip.start + kf.time);
                                    }}
                                    style={{ left: kfLeft - 4 }}
                                    className="pointer-events-auto absolute top-0.5 w-2 h-2 rotate-45 bg-amber-300 border border-slate-950 hover:scale-125 transition-transform cursor-pointer shadow"
                                  />
                                );
                              })}
                            </div>
                          )}

                          {/* Left Trim Handle */}
                          <div
                            onPointerDown={(e) => startClipDrag(e, clip, "trim-left")}
                            title="Drag to trim start"
                            className={`absolute left-0 top-0 bottom-0 w-2.5 z-20 cursor-ew-resize flex items-center justify-center ${
                              isSelected
                                ? "bg-[#00d4ff]"
                                : "bg-white/0 group-hover:bg-white/25"
                            }`}
                          >
                            <div className="w-0.5 h-3.5 rounded-full bg-black/50" />
                          </div>

                          {/* Right Trim Handle */}
                          <div
                            onPointerDown={(e) => startClipDrag(e, clip, "trim-right")}
                            title="Drag to trim end"
                            className={`absolute right-0 top-0 bottom-0 w-2.5 z-20 cursor-ew-resize flex items-center justify-center ${
                              isSelected
                                ? "bg-[#00d4ff]"
                                : "bg-white/0 group-hover:bg-white/25"
                            }`}
                          >
                            <div className="w-0.5 h-3.5 rounded-full bg-black/50" />
                          </div>
                        </div>
                      );
                    })}

                    {/* Clickable Transition Seam Badges between adjacent video clips */}
                    {track.type === "video" &&
                      trackClips
                        .slice()
                        .sort((a, b) => a.start - b.start)
                        .map((clip, idx, sorted) => {
                          if (idx === 0) return null;
                          const prev = sorted[idx - 1];
                          const gap = Math.abs(prev.start + prev.duration - clip.start);
                          if (gap > 0.08) return null;

                          const activeType = clip.transitionIn ?? "none";
                          const meta = TRANSITION_OPTIONS.find((t) => t.id === activeType);
                          const hasTrans = activeType !== "none";

                          return (
                            <button
                              key={`tr_${clip.id}`}
                              type="button"
                              title={
                                hasTrans
                                  ? `Transition: ${meta?.label} (click to cycle)`
                                  : "Add transition between clips"
                              }
                              onPointerDown={(ev) => ev.stopPropagation()}
                              onClick={(ev) => {
                                ev.stopPropagation();
                                const next = getNextTransition(activeType);
                                updateClip(clip.id, { transitionIn: next }, true);
                                selectClip(clip.id);
                              }}
                              style={{ left: clip.start * zoom - 11 }}
                              className={`absolute top-1/2 -translate-y-1/2 z-30 h-5 px-1 rounded-md border flex items-center justify-center gap-0.5 text-[9px] font-bold transition-all cursor-pointer shadow ${
                                hasTrans
                                  ? "bg-[#00d4ff] border-slate-950 text-slate-950 hover:bg-[#2be0ff]"
                                  : "bg-[#1a1f2b]/90 border-[#384155] text-slate-300 hover:border-[#00d4ff] hover:text-[#00d4ff]"
                              }`}
                            >
                              <Sparkles className="w-2.5 h-2.5 shrink-0" />
                              {hasTrans && meta?.shortLabel && (
                                <span>{meta.shortLabel}</span>
                              )}
                            </button>
                          );
                        })}
                  </div>
                );
              })}
            </div>

            {/* Magnetic Snap Guide Line */}
            {snapGuideTime !== null && (
              <div
                style={{ left: snapGuideTime * zoom }}
                className="absolute top-0 bottom-0 w-px bg-amber-400/90 z-30 pointer-events-none"
              />
            )}

            {/* Playhead Indicator */}
            <div
              style={{ left: currentTime * zoom }}
              className="absolute top-0 bottom-0 z-30 pointer-events-none"
            >
              <div className="w-3 h-3 -ml-1.5 bg-[#00d4ff] rotate-45 -mt-1 rounded-[2px] shadow" />
              <div className="w-[1.5px] -ml-[0.75px] h-full bg-[#00d4ff] shadow-[0_0_8px_rgba(0,212,255,0.8)]" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
