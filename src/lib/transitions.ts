import { TimelineClip, TransitionType } from "@/types/editor";
import { clamp } from "@/lib/format";

export interface TransitionMeta {
  id: TransitionType;
  label: string;
  shortLabel: string;
}

export const TRANSITION_OPTIONS: TransitionMeta[] = [
  { id: "none", label: "None", shortLabel: "" },
  { id: "crossfade", label: "Crossfade", shortLabel: "Fade" },
  { id: "slide-left", label: "Slide Left", shortLabel: "Slide" },
  { id: "wipe-right", label: "Wipe Right", shortLabel: "Wipe" },
  { id: "zoom-in", label: "Zoom In", shortLabel: "Zoom" },
];

export function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function getNextTransition(current: TransitionType): TransitionType {
  const order: TransitionType[] = [
    "none",
    "crossfade",
    "slide-left",
    "wipe-right",
    "zoom-in",
  ];
  const idx = order.indexOf(current);
  return order[(idx + 1) % order.length];
}

/** How a transition modifies one layer, on top of the clip's own transform. */
export interface TransitionLayer {
  /** Horizontal shift as a fraction of canvas width */
  offsetX: number;
  scale: number;
  alpha: number;
  /** Visible part of the canvas, measured from the left edge (1 = all of it) */
  reveal: number;
}

export const NEUTRAL_LAYER: TransitionLayer = { offsetX: 0, scale: 1, alpha: 1, reveal: 1 };

/**
 * Single source of truth for transition motion: the canvas preview and the
 * FFmpeg exporter both use it. `ratio` is linear progress (0..1).
 */
export function evaluateTransition(
  type: TransitionType,
  ratio: number
): { incoming: TransitionLayer; outgoing: TransitionLayer } {
  const p = easeInOutCubic(ratio);
  switch (type) {
    case "crossfade":
      return {
        incoming: { ...NEUTRAL_LAYER, alpha: p },
        outgoing: { ...NEUTRAL_LAYER, alpha: 1 - p * 0.5 },
      };
    case "slide-left":
      return {
        incoming: { ...NEUTRAL_LAYER, offsetX: 1 - p },
        outgoing: { ...NEUTRAL_LAYER, offsetX: -p },
      };
    case "wipe-right":
      return { incoming: { ...NEUTRAL_LAYER, reveal: p }, outgoing: NEUTRAL_LAYER };
    case "zoom-in":
      return {
        incoming: { ...NEUTRAL_LAYER, scale: 0.82 + 0.18 * p, alpha: p },
        outgoing: NEUTRAL_LAYER,
      };
    default:
      return { incoming: NEUTRAL_LAYER, outgoing: NEUTRAL_LAYER };
  }
}

/** Length of a clip's intro transition in seconds, or 0 when it has none. */
export function getTransitionLength(clip: TimelineClip): number {
  const duration = clip.transitionDuration ?? 0.5;
  return (clip.transitionIn ?? "none") !== "none" && duration > 0.05 ? duration : 0;
}

/** The clip on the same track that ends where `clip` starts, if any. */
export function findTransitionPredecessor(
  clip: TimelineClip,
  trackClips: TimelineClip[]
): TimelineClip | undefined {
  return trackClips.find(
    (other) =>
      other.id !== clip.id && Math.abs(other.start + other.duration - clip.start) < 0.08
  );
}
