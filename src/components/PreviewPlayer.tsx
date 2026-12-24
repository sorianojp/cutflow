"use client";

import React, { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Pause, Play, Repeat, SkipBack, SkipForward } from "lucide-react";
import { useEditorStore } from "@/store/useEditorStore";
import { getCanvasDimensions } from "@/types/editor";
import { clamp, formatTimecode } from "@/lib/format";
import { renderTextClipToCanvas, TextBoxBounds } from "@/lib/textRenderer";
import { buildCanvasFilterString, computeFadeFactor } from "@/lib/filters";
import { evaluateClipTransform } from "@/lib/keyframes";
import { renderWatermarkToCanvas } from "@/lib/brandKit";
import { registerPreviewCapture } from "@/lib/previewCapture";
import {
  evaluateTransition,
  findTransitionPredecessor,
  getTransitionLength,
  NEUTRAL_LAYER,
  TransitionLayer,
} from "@/lib/transitions";

interface VisualHitBox {
  clipId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  currentScale: number;
  currentX: number;
  currentY: number;
  isSelected: boolean;
}

type CornerId = "tl" | "tr" | "bl" | "br";

const HANDLE_RADIUS = 10;

/** Resolves on the event, or after 3s so a broken file cannot block forever. */
function waitForEvent(el: HTMLElement, name: string): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, 3000);
    el.addEventListener(
      name,
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true }
    );
  });
}

function getCorners(box: VisualHitBox): Array<{ id: CornerId; cx: number; cy: number }> {
  return [
    { id: "tl", cx: box.x, cy: box.y },
    { id: "tr", cx: box.x + box.width, cy: box.y },
    { id: "bl", cx: box.x, cy: box.y + box.height },
    { id: "br", cx: box.x + box.width, cy: box.y + box.height },
  ];
}

export function PreviewPlayer() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [mediaReadyTick, setMediaReadyTick] = useState(0);
  const [canvasCursor, setCanvasCursor] = useState<string>("cursor-default");
  const textHitBoxesRef = useRef<Array<{ clipId: string; bounds: TextBoxBounds }>>([]);
  const visualHitBoxesRef = useRef<VisualHitBox[]>([]);
  const brandLogoImgRef = useRef<HTMLImageElement | null>(null);
  const mediaElementsRef = useRef<
    Map<string, HTMLVideoElement | HTMLAudioElement | HTMLImageElement>
  >(new Map());

  const aspectRatio = useEditorStore((s) => s.aspectRatio);
  const assets = useEditorStore((s) => s.assets);
  const tracks = useEditorStore((s) => s.tracks);
  const clips = useEditorStore((s) => s.clips);
  const brandKit = useEditorStore((s) => s.brandKit);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const currentTime = useEditorStore((s) => s.currentTime);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const isLooping = useEditorStore((s) => s.isLooping);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);
  const togglePlaying = useEditorStore((s) => s.togglePlaying);
  const toggleLooping = useEditorStore((s) => s.toggleLooping);
  const selectClip = useEditorStore((s) => s.selectClip);
  const updateClip = useEditorStore((s) => s.updateClip);
  const updateTextStyle = useEditorStore((s) => s.updateTextStyle);
  const upsertKeyframe = useEditorStore((s) => s.upsertKeyframe);
  const getSnapshot = useEditorStore((s) => s.getSnapshot);
  const commitHistory = useEditorStore((s) => s.commitHistory);

  const totalDuration = clips.reduce((m, c) => Math.max(m, c.start + c.duration), 0);
  const { width: canvasW, height: canvasH } = getCanvasDimensions(aspectRatio, "720p");

  // Keep brand logo HTMLImageElement synced with brandKit.logoDataUrl
  useEffect(() => {
    if (!brandKit.logoDataUrl) {
      brandLogoImgRef.current = null;
      return;
    }
    const img = new Image();
    img.onload = () => setMediaReadyTick((t) => t + 1);
    img.src = brandKit.logoDataUrl;
    brandLogoImgRef.current = img;
  }, [brandKit.logoDataUrl]);

  // Keep media DOM elements synced with current clips
  useEffect(() => {
    const map = mediaElementsRef.current;
    const activeIds = new Set(clips.map((c) => c.id));

    for (const [id, el] of map.entries()) {
      if (!activeIds.has(id)) {
        if (el instanceof HTMLMediaElement) {
          el.pause();
          el.src = "";
        }
        map.delete(id);
      }
    }

    for (const clip of clips) {
      if (clip.type === "text" || map.has(clip.id)) continue;
      const asset = assets.find((a) => a.id === clip.assetId);
      if (!asset) continue;

      if (clip.type === "video") {
        const video = document.createElement("video");
        video.src = asset.url;
        video.preload = "auto";
        video.playsInline = true;
        video.crossOrigin = "anonymous";
        video.onloadeddata = () => setMediaReadyTick((t) => t + 1);
        map.set(clip.id, video);
      } else if (clip.type === "audio") {
        const audio = document.createElement("audio");
        audio.src = asset.url;
        audio.preload = "auto";
        map.set(clip.id, audio);
      } else if (clip.type === "image") {
        const img = new Image();
        img.onload = () => setMediaReadyTick((t) => t + 1);
        img.src = asset.url;
        map.set(clip.id, img);
      }
    }
  }, [clips, assets]);

  // Clean up on unmount
  useEffect(() => {
    const map = mediaElementsRef.current;
    return () => {
      for (const el of map.values()) {
        if (el instanceof HTMLMediaElement) {
          el.pause();
          el.src = "";
        }
      }
      map.clear();
    };
  }, []);

  // Playback RAF loop
  useEffect(() => {
    if (!isPlaying) return;

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;

      const state = useEditorStore.getState();
      const maxTime = state.getTotalDuration();
      const nextTime = state.currentTime + dt;

      if (maxTime > 0 && nextTime >= maxTime) {
        if (state.isLooping) {
          state.setCurrentTime(0);
          rafId = requestAnimationFrame(tick);
          return;
        }
        state.setCurrentTime(maxTime);
        state.setIsPlaying(false);
        return;
      }

      state.setCurrentTime(nextTime);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  // Render canvas & synchronize HTMLMediaElements
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const drawFrame = () => {
      ctx.clearRect(0, 0, canvasW, canvasH);
      ctx.fillStyle = "#050608";
      ctx.fillRect(0, 0, canvasW, canvasH);

      const videoTracksBottomUp = tracks
        .filter((t) => t.type === "video")
        .slice()
        .reverse();
      const textTracksBottomUp = tracks
        .filter((t) => t.type === "text")
        .slice()
        .reverse();

      const trackById = new Map(tracks.map((t) => [t.id, t]));

      // Sync audio/video playback
      for (const clip of clips) {
        const el = mediaElementsRef.current.get(clip.id);
        if (!(el instanceof HTMLMediaElement)) continue;

        const track = trackById.get(clip.trackId);
        const isActive =
          currentTime >= clip.start && currentTime < clip.start + clip.duration;

        if (!isActive || !track) {
          if (!el.paused) el.pause();
          continue;
        }

        const targetMediaTime = clamp(
          clip.sourceStart + (currentTime - clip.start) * clip.speed,
          0,
          Math.max(0, clip.sourceDuration - 0.02)
        );

        const fadeGain = computeFadeFactor(
          currentTime - clip.start,
          clip.duration,
          clip.fadeIn,
          clip.fadeOut
        );
        el.playbackRate = clip.speed;
        el.muted = track.muted;
        el.volume = clamp(clip.volume * fadeGain, 0, 1);

        if (isPlaying) {
          if (Math.abs(el.currentTime - targetMediaTime) > 0.22) {
            el.currentTime = targetMediaTime;
          }
          if (el.paused) {
            el.play().catch(() => {});
          }
        } else {
          if (!el.paused) el.pause();
          if (Math.abs(el.currentTime - targetMediaTime) > 0.04) {
            el.currentTime = targetMediaTime;
          }
        }
      }

      // Draw video/image layers with keyframe transform & clip-to-clip transitions
      const visualBoxes: VisualHitBox[] = [];
      const drawSingleVisual = (
        clip: (typeof clips)[number],
        localTime: number,
        layer: TransitionLayer = NEUTRAL_LAYER
      ) => {
        const el = mediaElementsRef.current.get(clip.id);
        if (!el) return null;

        let srcW = 0;
        let srcH = 0;
        if (el instanceof HTMLVideoElement) {
          if (el.readyState < 2) return null;
          srcW = el.videoWidth;
          srcH = el.videoHeight;
        } else if (el instanceof HTMLImageElement) {
          if (!el.complete || el.naturalWidth === 0) return null;
          srcW = el.naturalWidth;
          srcH = el.naturalHeight;
        } else {
          return null;
        }

        if (srcW === 0 || srcH === 0) return null;

        const tf = evaluateClipTransform(clip, localTime);
        const effScale = tf.scale * layer.scale;
        const fitScale = Math.min(canvasW / srcW, canvasH / srcH) * effScale;
        const drawW = srcW * fitScale;
        const drawH = srcH * fitScale;
        const dx = (canvasW - drawW) / 2 + (tf.x + layer.offsetX) * canvasW;
        const dy = (canvasH - drawH) / 2 + tf.y * canvasH;

        const skipZeroFadePreview =
          !isPlaying && clip.id === selectedClipId && localTime < 0.02;
        const fadeAlpha = skipZeroFadePreview
          ? 1
          : computeFadeFactor(localTime, clip.duration, clip.fadeIn, clip.fadeOut);

        ctx.save();
        if (layer.reveal < 1) {
          ctx.beginPath();
          ctx.rect(0, 0, Math.max(1, layer.reveal * canvasW), canvasH);
          ctx.clip();
        }
        ctx.filter = buildCanvasFilterString(clip.color);
        ctx.globalAlpha = clamp(tf.opacity * fadeAlpha * layer.alpha, 0, 1);
        ctx.drawImage(el, dx, dy, drawW, drawH);
        ctx.restore();

        return {
          clipId: clip.id,
          x: dx,
          y: dy,
          width: drawW,
          height: drawH,
          centerX: dx + drawW / 2,
          centerY: dy + drawH / 2,
          currentScale: tf.scale,
          currentX: tf.x,
          currentY: tf.y,
          isSelected: clip.id === selectedClipId,
        } satisfies VisualHitBox;
      };

      for (const track of videoTracksBottomUp) {
        if (track.hidden) continue;
        const trackClips = clips.filter((c) => c.trackId === track.id);
        const activeClips = trackClips.filter(
          (c) => currentTime >= c.start && currentTime < c.start + c.duration
        );

        for (const clip of activeClips) {
          const localTime = currentTime - clip.start;
          const transitionLength = getTransitionLength(clip);
          let layer = NEUTRAL_LAYER;

          if (localTime < transitionLength) {
            const { incoming, outgoing } = evaluateTransition(
              clip.transitionIn,
              localTime / transitionLength
            );
            layer = incoming;
            const prevClip = findTransitionPredecessor(clip, trackClips);
            if (prevClip) drawSingleVisual(prevClip, prevClip.duration, outgoing);
          }

          const box = drawSingleVisual(clip, localTime, layer);
          if (box) visualBoxes.push(box);
        }
      }
      visualHitBoxesRef.current = visualBoxes;

      // Draw selection frame & corner resize handles for selected visual clip when paused
      if (!isPlaying) {
        const selectedBox = visualBoxes.find((b) => b.isSelected);
        if (selectedBox) {
          ctx.save();
          ctx.strokeStyle = "#00d4ff";
          ctx.lineWidth = 2;
          ctx.strokeRect(
            selectedBox.x + 1,
            selectedBox.y + 1,
            selectedBox.width - 2,
            selectedBox.height - 2
          );

          for (const corner of getCorners(selectedBox)) {
            const hx = clamp(corner.cx, 12, canvasW - 12);
            const hy = clamp(corner.cy, 12, canvasH - 12);
            ctx.fillStyle = "#ffffff";
            ctx.strokeStyle = "#00d4ff";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.rect(hx - 7, hy - 7, 14, 14);
            ctx.fill();
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // Draw text/caption layers on top
      const hitBoxes: Array<{ clipId: string; bounds: TextBoxBounds }> = [];
      for (const track of textTracksBottomUp) {
        if (track.hidden) continue;
        const activeTextClips = clips.filter(
          (c) =>
            c.trackId === track.id &&
            c.type === "text" &&
            currentTime >= c.start &&
            currentTime < c.start + c.duration
        );

        for (const clip of activeTextClips) {
          const bounds = renderTextClipToCanvas(
            ctx,
            clip,
            canvasW,
            canvasH,
            currentTime - clip.start,
            !isPlaying && clip.id === selectedClipId
          );
          if (bounds) {
            hitBoxes.push({ clipId: clip.id, bounds });
          }
        }
      }
      textHitBoxesRef.current = hitBoxes;

      // Draw persistent brand watermark on top of everything
      renderWatermarkToCanvas(
        ctx,
        brandKit,
        canvasW,
        canvasH,
        brandLogoImgRef.current
      );
    };

    drawFrame();

    const listeners: Array<{ el: HTMLVideoElement; fn: () => void }> = [];
    if (!isPlaying) {
      for (const el of mediaElementsRef.current.values()) {
        if (el instanceof HTMLVideoElement) {
          const fn = () => drawFrame();
          el.addEventListener("seeked", fn);
          listeners.push({ el, fn });
        }
      }
    }

    return () => {
      for (const { el, fn } of listeners) {
        el.removeEventListener("seeked", fn);
      }
    };
  }, [currentTime, isPlaying, clips, tracks, brandKit, selectedClipId, canvasW, canvasH, mediaReadyTick]);

  // Lets connected AI apps see a frame. The user's playhead and selection come back after.
  useEffect(
    () =>
      registerPreviewCapture(async (time) => {
        const { currentTime: prevTime, selectedClipId: prevSelected } =
          useEditorStore.getState();
        // Nothing is on screen at the exact end, so stop one frame earlier
        const lastFrame = Math.max(0, useEditorStore.getState().getTotalDuration() - 1 / 30);
        const shownTime = Math.min(time, lastFrame);
        try {
          // No selection, so its outline and handles stay out of the picture
          flushSync(() =>
            useEditorStore.setState({
              isPlaying: false,
              selectedClipId: null,
              currentTime: Number(shownTime.toFixed(3)),
            })
          );

          const loading = [...mediaElementsRef.current.values()].flatMap((el) => {
            if (el instanceof HTMLVideoElement && (el.seeking || el.readyState < 2)) {
              return [waitForEvent(el, el.seeking ? "seeked" : "loadeddata")];
            }
            if (el instanceof HTMLImageElement && !el.complete) return [waitForEvent(el, "load")];
            return [];
          });
          await Promise.all(loading);
          // Media that just loaded triggers a redraw; let it happen before copying
          if (loading.length > 0) flushSync(() => setMediaReadyTick((t) => t + 1));

          const canvas = canvasRef.current;
          if (!canvas) throw new Error("The preview is not ready");
          const [header, data] = canvas.toDataURL("image/jpeg", 0.8).split(",");
          return {
            data,
            mimeType: header.slice(5, header.indexOf(";")),
            time: Number(shownTime.toFixed(3)),
          };
        } finally {
          useEditorStore.setState({ currentTime: prevTime, selectedClipId: prevSelected });
        }
      }),
    []
  );

  const getCanvasPoint = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      cx: ((clientX - rect.left) / rect.width) * canvasW,
      cy: ((clientY - rect.top) / rect.height) * canvasH,
      rect,
    };
  };

  const hitTestText = (cx: number, cy: number) => {
    const boxes = textHitBoxesRef.current;
    for (let i = boxes.length - 1; i >= 0; i--) {
      const { clipId, bounds } = boxes[i];
      if (
        cx >= bounds.x &&
        cx <= bounds.x + bounds.width &&
        cy >= bounds.y &&
        cy <= bounds.y + bounds.height
      ) {
        return clipId;
      }
    }
    return null;
  };

  const hitTestSelectedCorner = (
    cx: number,
    cy: number
  ): { box: VisualHitBox; corner: CornerId } | null => {
    const selectedBox = visualHitBoxesRef.current.find((b) => b.isSelected);
    if (!selectedBox) return null;
    for (const corner of getCorners(selectedBox)) {
      const hx = clamp(corner.cx, 12, canvasW - 12);
      const hy = clamp(corner.cy, 12, canvasH - 12);
      if (Math.hypot(cx - hx, cy - hy) <= HANDLE_RADIUS + 6) {
        return { box: selectedBox, corner: corner.id };
      }
    }
    return null;
  };

  const hitTestVisual = (cx: number, cy: number): VisualHitBox | null => {
    const boxes = visualHitBoxesRef.current;
    for (let i = boxes.length - 1; i >= 0; i--) {
      const b = boxes[i];
      if (cx >= b.x && cx <= b.x + b.width && cy >= b.y && cy <= b.y + b.height) {
        return b;
      }
    }
    return null;
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e.clientX, e.clientY);
    if (!pt) return;
    if (hitTestText(pt.cx, pt.cy)) {
      setCanvasCursor("cursor-move");
      return;
    }
    const cornerHit = hitTestSelectedCorner(pt.cx, pt.cy);
    if (cornerHit) {
      setCanvasCursor(
        cornerHit.corner === "tl" || cornerHit.corner === "br"
          ? "cursor-nwse-resize"
          : "cursor-nesw-resize"
      );
      return;
    }
    if (hitTestVisual(pt.cx, pt.cy)) {
      setCanvasCursor("cursor-move");
      return;
    }
    setCanvasCursor("cursor-default");
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e.clientX, e.clientY);
    if (!pt) return;

    // 1. Check Text drag first (always topmost)
    const hitClipId = hitTestText(pt.cx, pt.cy);
    if (hitClipId) {
      e.preventDefault();
      selectClip(hitClipId);
      const clip = useEditorStore.getState().clips.find((c) => c.id === hitClipId);
      if (!clip?.textStyle) return;

      const startClientX = e.clientX;
      const startClientY = e.clientY;
      const origX = clip.textStyle.x;
      const origY = clip.textStyle.y;
      const beforeSnapshot = getSnapshot();
      let moved = false;

      const onMove = (ev: PointerEvent) => {
        const dxNorm = (ev.clientX - startClientX) / pt.rect.width;
        const dyNorm = (ev.clientY - startClientY) / pt.rect.height;
        if (Math.abs(ev.clientX - startClientX) > 2 || Math.abs(ev.clientY - startClientY) > 2) {
          moved = true;
        }
        updateTextStyle(
          hitClipId,
          {
            x: clamp(origX + dxNorm, 0.05, 0.95),
            y: clamp(origY + dyNorm, 0.05, 0.95),
          },
          false
        );
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        if (moved) commitHistory(beforeSnapshot);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      return;
    }

    // 2. Check Corner Resize on selected visual clip
    const cornerHit = hitTestSelectedCorner(pt.cx, pt.cy);
    if (cornerHit) {
      e.preventDefault();
      const { box } = cornerHit;
      const startDist = Math.max(
        20,
        Math.hypot(pt.cx - box.centerX, pt.cy - box.centerY)
      );
      const origScale = box.currentScale;
      const beforeSnapshot = getSnapshot();
      let moved = false;

      const onMove = (ev: PointerEvent) => {
        const cur = getCanvasPoint(ev.clientX, ev.clientY);
        if (!cur) return;
        const curDist = Math.max(
          10,
          Math.hypot(cur.cx - box.centerX, cur.cy - box.centerY)
        );
        const nextScale = Number(clamp(origScale * (curDist / startDist), 0.2, 2.5).toFixed(3));
        moved = true;

        const state = useEditorStore.getState();
        const clip = state.clips.find((c) => c.id === box.clipId);
        if (!clip) return;
        if (clip.keyframes.length > 0) {
          upsertKeyframe(clip.id, state.currentTime - clip.start, { scale: nextScale }, false);
        } else {
          updateClip(clip.id, { scale: nextScale }, false);
        }
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        if (moved) commitHistory(beforeSnapshot);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      return;
    }

    // 3. Check Visual Clip Drag (Picture-in-Picture positioning)
    const visualHit = hitTestVisual(pt.cx, pt.cy);
    if (visualHit) {
      e.preventDefault();
      selectClip(visualHit.clipId);
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      const origX = visualHit.currentX;
      const origY = visualHit.currentY;
      const beforeSnapshot = getSnapshot();
      let moved = false;

      const onMove = (ev: PointerEvent) => {
        const dxNorm = (ev.clientX - startClientX) / pt.rect.width;
        const dyNorm = (ev.clientY - startClientY) / pt.rect.height;
        if (Math.abs(ev.clientX - startClientX) > 2 || Math.abs(ev.clientY - startClientY) > 2) {
          moved = true;
        }
        const nextX = Number(clamp(origX + dxNorm, -0.75, 0.75).toFixed(3));
        const nextY = Number(clamp(origY + dyNorm, -0.75, 0.75).toFixed(3));

        const state = useEditorStore.getState();
        const clip = state.clips.find((c) => c.id === visualHit.clipId);
        if (!clip) return;
        if (clip.keyframes.length > 0) {
          upsertKeyframe(clip.id, state.currentTime - clip.start, { x: nextX, y: nextY }, false);
        } else {
          updateClip(clip.id, { positionX: nextX, positionY: nextY }, false);
        }
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        if (moved) commitHistory(beforeSnapshot);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    }
  };

  return (
    <section className="flex-1 min-w-0 bg-[#0d0e11] flex flex-col items-center justify-between p-4 overflow-hidden">
      {/* Canvas Viewport */}
      <div
        data-ai-zone="preview"
        className="flex-1 w-full min-h-0 flex items-center justify-center"
      >
        <div
          className="relative max-w-full max-h-full rounded-lg overflow-hidden shadow-2xl shadow-black/70 ring-1 ring-[#2a2f3d] bg-black"
          style={{
            aspectRatio: `${canvasW} / ${canvasH}`,
            height: aspectRatio === "9:16" ? "100%" : "auto",
            width: aspectRatio === "9:16" ? "auto" : "100%",
            maxWidth: aspectRatio === "16:9" ? "760px" : aspectRatio === "1:1" ? "440px" : "280px",
          }}
        >
          <canvas
            ref={canvasRef}
            width={canvasW}
            height={canvasH}
            onPointerMove={handleCanvasPointerMove}
            onPointerDown={handleCanvasPointerDown}
            className={`w-full h-full block ${canvasCursor}`}
          />

          {clips.length === 0 && (
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-6">
              <p className="text-sm font-medium text-slate-400">
                Add media or text to the timeline to preview
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Tip: Click <span className="text-[#00d4ff]">Samples</span> in Media or add a preset in the <span className="text-amber-300">Text</span> tab
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Transport Controls */}
      <div className="w-full max-w-2xl pt-3 flex items-center justify-between gap-3">
        <div className="font-mono text-xs text-slate-300 whitespace-nowrap shrink-0">
          <span className="text-[#00d4ff] font-semibold">
            {formatTimecode(currentTime)}
          </span>
          <span className="text-slate-500"> / {formatTimecode(totalDuration)}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => {
              setIsPlaying(false);
              setCurrentTime(0);
            }}
            title="Jump to start"
            className="p-2 rounded-lg text-slate-300 hover:bg-[#1e222c] hover:text-white transition-colors cursor-pointer"
          >
            <SkipBack className="w-4 h-4" />
          </button>

          <button
            onClick={togglePlaying}
            title="Play / Pause (Space)"
            className="w-9 h-9 rounded-full bg-white hover:bg-slate-200 text-[#0a0c10] flex items-center justify-center transition-colors cursor-pointer shadow-sm"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>

          <button
            onClick={() => {
              setIsPlaying(false);
              setCurrentTime(totalDuration);
            }}
            title="Jump to end"
            className="p-2 rounded-lg text-slate-300 hover:bg-[#1e222c] hover:text-white transition-colors cursor-pointer"
          >
            <SkipForward className="w-4 h-4" />
          </button>

          <button
            onClick={toggleLooping}
            title="Toggle Loop Playback (L)"
            className={`p-2 rounded-lg transition-colors cursor-pointer ${
              isLooping
                ? "bg-[#00d4ff]/15 text-[#00d4ff]"
                : "text-slate-400 hover:bg-[#1e222c] hover:text-white"
            }`}
          >
            <Repeat className="w-4 h-4" />
          </button>
        </div>

        <div className="text-right text-[11px] text-slate-500 font-mono whitespace-nowrap shrink-0">
          {canvasW}×{canvasH} • {aspectRatio}
        </div>
      </div>
    </section>
  );
}
