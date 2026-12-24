import { ColorAdjustments, FilterPresetId } from "@/types/editor";
import { clamp } from "@/lib/format";

export const DEFAULT_COLOR_ADJUSTMENTS: ColorAdjustments = {
  preset: "none",
  brightness: 1,
  contrast: 1,
  saturation: 1,
  hue: 0,
};

export interface FilterPresetMeta {
  id: FilterPresetId;
  label: string;
  swatch: string;
  values: ColorAdjustments;
}

export const FILTER_PRESETS: FilterPresetMeta[] = [
  {
    id: "none",
    label: "Original",
    swatch: "linear-gradient(135deg, #334155, #64748b)",
    values: { preset: "none", brightness: 1, contrast: 1, saturation: 1, hue: 0 },
  },
  {
    id: "cinematic",
    label: "Cinematic",
    swatch: "linear-gradient(135deg, #0f2027, #2c5364, #f59e0b)",
    values: { preset: "cinematic", brightness: 0.96, contrast: 1.18, saturation: 0.88, hue: -6 },
  },
  {
    id: "vivid",
    label: "Vivid",
    swatch: "linear-gradient(135deg, #06b6d4, #8b5cf6, #ec4899)",
    values: { preset: "vivid", brightness: 1.05, contrast: 1.14, saturation: 1.45, hue: 0 },
  },
  {
    id: "warm",
    label: "Golden Warm",
    swatch: "linear-gradient(135deg, #7c2d12, #ea580c, #fbbf24)",
    values: { preset: "warm", brightness: 1.04, contrast: 1.05, saturation: 1.2, hue: -12 },
  },
  {
    id: "cool",
    label: "Arctic Cool",
    swatch: "linear-gradient(135deg, #0c4a6e, #0284c7, #67e8f9)",
    values: { preset: "cool", brightness: 1.02, contrast: 1.08, saturation: 1.1, hue: 16 },
  },
  {
    id: "noir",
    label: "Noir B&W",
    swatch: "linear-gradient(135deg, #09090b, #3f3f46, #e4e4e7)",
    values: { preset: "noir", brightness: 0.98, contrast: 1.32, saturation: 0, hue: 0 },
  },
  {
    id: "vintage",
    label: "Vintage",
    swatch: "linear-gradient(135deg, #451a03, #92400e, #d6d3d1)",
    values: { preset: "vintage", brightness: 0.98, contrast: 0.92, saturation: 0.65, hue: -14 },
  },
];

export function isDefaultColor(color?: ColorAdjustments): boolean {
  if (!color) return true;
  return (
    color.preset === "none" &&
    Math.abs(color.brightness - 1) < 0.01 &&
    Math.abs(color.contrast - 1) < 0.01 &&
    Math.abs(color.saturation - 1) < 0.01 &&
    Math.abs(color.hue) < 0.5
  );
}

export function buildCanvasFilterString(color?: ColorAdjustments): string {
  if (!color || isDefaultColor(color)) return "none";
  const parts: string[] = [];
  if (Math.abs(color.brightness - 1) >= 0.01) {
    parts.push(`brightness(${color.brightness.toFixed(2)})`);
  }
  if (Math.abs(color.contrast - 1) >= 0.01) {
    parts.push(`contrast(${color.contrast.toFixed(2)})`);
  }
  if (Math.abs(color.saturation - 1) >= 0.01) {
    parts.push(`saturate(${color.saturation.toFixed(2)})`);
  }
  if (Math.abs(color.hue) >= 0.5) {
    parts.push(`hue-rotate(${Math.round(color.hue)}deg)`);
  }
  if (color.preset === "vintage") {
    parts.push("sepia(0.28)");
  }
  return parts.length > 0 ? parts.join(" ") : "none";
}

export function buildFFmpegColorFilter(color?: ColorAdjustments): string {
  if (!color || isDefaultColor(color)) return "";
  const parts: string[] = [];
  // FFmpeg eq: brightness is -1..1 (0 normal), contrast 0..2 (1 normal), saturation 0..3 (1 normal)
  const ffBrightness = clamp((color.brightness - 1) * 0.5, -0.5, 0.5);
  const ffContrast = clamp(color.contrast, 0.2, 2.5);
  const ffSat = clamp(color.saturation, 0, 3);

  if (
    Math.abs(ffBrightness) >= 0.005 ||
    Math.abs(ffContrast - 1) >= 0.01 ||
    Math.abs(ffSat - 1) >= 0.01
  ) {
    parts.push(
      `eq=brightness=${ffBrightness.toFixed(3)}:contrast=${ffContrast.toFixed(
        2
      )}:saturation=${ffSat.toFixed(2)}`
    );
  }
  if (Math.abs(color.hue) >= 0.5) {
    parts.push(`hue=h=${Math.round(color.hue)}`);
  }
  return parts.join(",");
}

export function computeFadeFactor(
  localTime: number,
  duration: number,
  fadeIn = 0,
  fadeOut = 0
): number {
  let factor = 1;
  if (fadeIn > 0.01 && localTime < fadeIn) {
    factor = Math.min(factor, clamp(localTime / fadeIn, 0, 1));
  }
  if (fadeOut > 0.01 && localTime > duration - fadeOut) {
    factor = Math.min(factor, clamp((duration - localTime) / fadeOut, 0, 1));
  }
  return clamp(factor, 0, 1);
}
