import { TimelineClip, TransformKeyframe } from "@/types/editor";
import { clamp } from "@/lib/format";

export interface EvaluatedTransform {
  x: number;
  y: number;
  scale: number;
  opacity: number;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function evaluateClipTransform(
  clip: TimelineClip,
  localTime: number
): EvaluatedTransform {
  const kfs = clip.keyframes;
  if (!kfs || kfs.length === 0) {
    return {
      x: clip.positionX ?? 0,
      y: clip.positionY ?? 0,
      scale: clip.scale,
      opacity: clip.opacity,
    };
  }

  const sorted = kfs.length > 1 ? [...kfs].sort((a, b) => a.time - b.time) : kfs;
  const t = clamp(localTime, 0, Math.max(0, clip.duration));

  if (t <= sorted[0].time) {
    const first = sorted[0];
    return { x: first.x, y: first.y, scale: first.scale, opacity: first.opacity };
  }

  const last = sorted[sorted.length - 1];
  if (t >= last.time) {
    return { x: last.x, y: last.y, scale: last.scale, opacity: last.opacity };
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (t >= a.time && t <= b.time) {
      const span = Math.max(0.0001, b.time - a.time);
      const ratio = easeInOutCubic(clamp((t - a.time) / span, 0, 1));
      return {
        x: a.x + (b.x - a.x) * ratio,
        y: a.y + (b.y - a.y) * ratio,
        scale: a.scale + (b.scale - a.scale) * ratio,
        opacity: a.opacity + (b.opacity - a.opacity) * ratio,
      };
    }
  }

  return { x: last.x, y: last.y, scale: last.scale, opacity: last.opacity };
}

export type KeyframePresetId =
  | "zoom-in"
  | "zoom-out"
  | "punch-in"
  | "pop-in"
  | "pan-right";

export interface KeyframePresetMeta {
  id: KeyframePresetId;
  label: string;
}

export const KEYFRAME_PRESETS: KeyframePresetMeta[] = [
  { id: "zoom-in", label: "Zoom In" },
  { id: "zoom-out", label: "Zoom Out" },
  { id: "punch-in", label: "Punch-In" },
  { id: "pop-in", label: "Pop In" },
  { id: "pan-right", label: "Pan Right" },
];

export function buildKeyframePreset(
  presetId: KeyframePresetId,
  duration: number,
  baseScale = 1,
  baseX = 0,
  baseY = 0
): Array<Omit<TransformKeyframe, "id">> {
  const d = Math.max(0.2, duration);
  if (presetId === "zoom-in") {
    return [
      { time: 0, x: baseX, y: baseY, scale: baseScale, opacity: 1 },
      { time: d, x: baseX, y: baseY, scale: Number((baseScale * 1.18).toFixed(3)), opacity: 1 },
    ];
  }
  if (presetId === "zoom-out") {
    return [
      { time: 0, x: baseX, y: baseY, scale: Number((baseScale * 1.18).toFixed(3)), opacity: 1 },
      { time: d, x: baseX, y: baseY, scale: baseScale, opacity: 1 },
    ];
  }
  if (presetId === "punch-in") {
    const tIn = Math.min(0.25, d * 0.2);
    return [
      { time: 0, x: baseX, y: baseY, scale: baseScale, opacity: 1 },
      { time: Number(tIn.toFixed(3)), x: baseX, y: baseY, scale: Number((baseScale * 1.24).toFixed(3)), opacity: 1 },
      { time: d, x: baseX, y: baseY, scale: Number((baseScale * 1.24).toFixed(3)), opacity: 1 },
    ];
  }
  if (presetId === "pop-in") {
    const tPeak = Math.min(0.22, d * 0.25);
    const tSettle = Math.min(0.36, d * 0.4);
    return [
      { time: 0, x: baseX, y: baseY, scale: Number((baseScale * 0.65).toFixed(3)), opacity: 0 },
      { time: Number(tPeak.toFixed(3)), x: baseX, y: baseY, scale: Number((baseScale * 1.08).toFixed(3)), opacity: 1 },
      { time: Number(tSettle.toFixed(3)), x: baseX, y: baseY, scale: baseScale, opacity: 1 },
    ];
  }
  // pan-right
  return [
    { time: 0, x: Number(clamp(baseX - 0.08, -0.5, 0.5).toFixed(3)), y: baseY, scale: Number((baseScale * 1.14).toFixed(3)), opacity: 1 },
    { time: d, x: Number(clamp(baseX + 0.08, -0.5, 0.5).toFixed(3)), y: baseY, scale: Number((baseScale * 1.14).toFixed(3)), opacity: 1 },
  ];
}

export function findKeyframeNearTime(
  keyframes: TransformKeyframe[],
  localTime: number,
  tolerance = 0.08
): TransformKeyframe | null {
  let best: TransformKeyframe | null = null;
  let bestDiff = tolerance;
  for (const kf of keyframes) {
    const diff = Math.abs(kf.time - localTime);
    if (diff <= bestDiff) {
      bestDiff = diff;
      best = kf;
    }
  }
  return best;
}
