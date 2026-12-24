"use client";

import React, { useEffect, useRef } from "react";
import { computeFadeFactor } from "@/lib/filters";

interface WaveformCanvasProps {
  peaks: number[];
  widthPx: number;
  heightPx: number;
  sourceStart: number;
  sourceDuration: number;
  clipDuration: number;
  speed: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
  color?: string;
}

export function WaveformCanvas({
  peaks,
  widthPx,
  heightPx,
  sourceStart,
  sourceDuration,
  clipDuration,
  speed,
  volume,
  fadeIn,
  fadeOut,
  color = "rgba(52, 211, 153, 0.72)",
}: WaveformCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || peaks.length === 0 || widthPx <= 4 || heightPx <= 4) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const drawW = Math.max(10, Math.round(widthPx));
    const drawH = Math.max(10, Math.round(heightPx));

    canvas.width = drawW * dpr;
    canvas.height = drawH * dpr;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, drawW, drawH);

    const safeSourceDur = Math.max(0.01, sourceDuration);
    const startRatio = Math.min(1, Math.max(0, sourceStart / safeSourceDur));
    const endRatio = Math.min(
      1,
      Math.max(startRatio + 0.001, (sourceStart + clipDuration * speed) / safeSourceDur)
    );

    const barWidth = 2;
    const barGap = 1.5;
    const step = barWidth + barGap;
    const numBars = Math.max(4, Math.floor(drawW / step));
    const volScale = Math.min(1.4, Math.max(0.05, volume));
    const midY = drawH / 2;

    ctx.fillStyle = color;

    for (let i = 0; i < numBars; i++) {
      const progress = i / Math.max(1, numBars - 1);
      const peakRatio = startRatio + progress * (endRatio - startRatio);
      const peakIdx = Math.min(
        peaks.length - 1,
        Math.max(0, Math.floor(peakRatio * peaks.length))
      );

      const localTime = progress * clipDuration;
      const fadeEnv = computeFadeFactor(localTime, clipDuration, fadeIn, fadeOut);
      const amp = Math.min(1, peaks[peakIdx] * volScale * fadeEnv);
      const barH = Math.max(2, amp * (drawH - 4));

      const x = i * step;
      const y = midY - barH / 2;
      ctx.fillRect(x, y, barWidth, barH);
    }
  }, [
    peaks,
    widthPx,
    heightPx,
    sourceStart,
    sourceDuration,
    clipDuration,
    speed,
    volume,
    fadeIn,
    fadeOut,
    color,
  ]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: widthPx, height: heightPx }}
      className="block pointer-events-none"
    />
  );
}
