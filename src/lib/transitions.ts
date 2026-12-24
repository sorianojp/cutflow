import { TransitionType } from "@/types/editor";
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
