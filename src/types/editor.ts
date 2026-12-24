export type MediaType = "video" | "audio" | "image" | "text";
export type TrackType = "video" | "audio" | "text";
export type AspectRatio = "16:9" | "9:16" | "1:1";
export type TextAnimation = "none" | "fade" | "pop" | "slide-up";
export type TextPresetId = "title" | "caption" | "bold-hook" | "lower-third";
export type TransitionType = "none" | "crossfade" | "slide-left" | "wipe-right" | "zoom-in";
export type FilterPresetId =
  | "none"
  | "cinematic"
  | "vivid"
  | "warm"
  | "cool"
  | "noir"
  | "vintage";

export interface ColorAdjustments {
  preset: FilterPresetId;
  brightness: number; // 0.5..1.5 (1 = normal)
  contrast: number; // 0.5..1.5 (1 = normal)
  saturation: number; // 0..2 (1 = normal)
  hue: number; // -45..45 degrees (0 = normal)
}

export interface TransformKeyframe {
  id: string;
  /** Local time offset inside the clip (seconds, 0..duration) */
  time: number;
  /** Normalized horizontal offset from canvas center (-0.5..0.5) */
  x: number;
  /** Normalized vertical offset from canvas center (-0.5..0.5) */
  y: number;
  scale: number;
  opacity: number;
}

export interface TextStyle {
  text: string;
  fontFamily: string;
  fontSize: number; // base px at 720p height
  fontWeight: "normal" | "bold" | "900";
  color: string;
  strokeColor: string;
  strokeWidth: number;
  backgroundColor: string;
  backgroundOpacity: number; // 0..1
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  align: "left" | "center" | "right";
  animation: TextAnimation;
}

export interface MediaAsset {
  id: string;
  name: string;
  type: Exclude<MediaType, "text">;
  url: string;
  file: File | Blob;
  duration: number;
  width?: number;
  height?: number;
  thumbnailUrl?: string;
  hasAudio?: boolean;
  waveformPeaks?: number[];
}

export interface TimelineClip {
  id: string;
  assetId: string;
  trackId: string;
  name: string;
  type: MediaType;
  /** Start time on the timeline (seconds) */
  start: number;
  /** Duration on the timeline (seconds) */
  duration: number;
  /** Offset into the source media (seconds) */
  sourceStart: number;
  /** Total duration of the source media (seconds) */
  sourceDuration: number;
  volume: number; // 0..2
  opacity: number; // 0..1
  speed: number; // 0.25..4
  scale: number; // 0.2..3
  positionX: number; // normalized offset from center (-0.5..0.5)
  positionY: number; // normalized offset from center (-0.5..0.5)
  keyframes: TransformKeyframe[];
  transitionIn: TransitionType;
  transitionDuration: number; // seconds (0.15..2)
  fadeIn: number; // seconds >= 0
  fadeOut: number; // seconds >= 0
  color: ColorAdjustments;
  textStyle?: TextStyle;
}

export interface Track {
  id: string;
  name: string;
  type: TrackType;
  muted: boolean;
  hidden: boolean;
  locked: boolean;
}

export interface ReviewNote {
  id: string;
  time: number; // timeline timestamp in seconds
  text: string;
  resolved: boolean;
  createdAt: number;
}

export type WatermarkCorner =
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right";

export interface BrandKit {
  enabled: boolean;
  handle: string;
  primaryColor: string;
  accentColor: string;
  fontFamily: string;
  logoDataUrl: string | null;
  corner: WatermarkCorner;
  opacity: number; // 0.1..1
  scale: number; // 0.5..2
}

export interface AiCursorState {
  id: string;
  role: string;
  color: string;
  x: number;
  y: number;
  status: string;
  clicking: boolean;
}

export interface AiBannerState {
  running: boolean;
  title: string;
  detail: string;
}

export interface TimelineSnapshot {
  tracks: Track[];
  clips: TimelineClip[];
}

export interface ExportSettings {
  resolution: "720p" | "1080p";
  fps: 24 | 30 | 60;
  filename: string;
}

export function getCanvasDimensions(
  aspectRatio: AspectRatio,
  resolution: "720p" | "1080p" = "720p"
): { width: number; height: number } {
  const base = resolution === "1080p" ? 1080 : 720;
  if (aspectRatio === "16:9") {
    return { width: Math.round((base * 16) / 9), height: base };
  }
  if (aspectRatio === "9:16") {
    return { width: base, height: Math.round((base * 16) / 9) };
  }
  return { width: base, height: base };
}
