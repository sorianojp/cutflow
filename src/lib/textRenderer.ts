import { TextPresetId, TextStyle, TimelineClip } from "@/types/editor";
import { clamp } from "@/lib/format";

export const TEXT_PRESETS: Record<
  TextPresetId,
  { label: string; description: string; style: TextStyle }
> = {
  "bold-hook": {
    label: "Bold Hook",
    description: "High-impact CapCut reel hook",
    style: {
      text: "STOP SCROLLING",
      fontFamily: "Impact, 'Arial Black', sans-serif",
      fontSize: 64,
      fontWeight: "900",
      color: "#ffea00",
      strokeColor: "#000000",
      strokeWidth: 6,
      backgroundColor: "#000000",
      backgroundOpacity: 0,
      x: 0.5,
      y: 0.45,
      align: "center",
      animation: "pop",
    },
  },
  caption: {
    label: "Caption",
    description: "Clean subtitle with dark pill",
    style: {
      text: "Your caption text goes here",
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Inter', sans-serif",
      fontSize: 34,
      fontWeight: "bold",
      color: "#ffffff",
      strokeColor: "#000000",
      strokeWidth: 0,
      backgroundColor: "#090b10",
      backgroundOpacity: 0.72,
      x: 0.5,
      y: 0.84,
      align: "center",
      animation: "fade",
    },
  },
  title: {
    label: "Title Card",
    description: "Centered modern headline",
    style: {
      text: "CHAPTER ONE",
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Inter', sans-serif",
      fontSize: 58,
      fontWeight: "900",
      color: "#ffffff",
      strokeColor: "#000000",
      strokeWidth: 2,
      backgroundColor: "#000000",
      backgroundOpacity: 0,
      x: 0.5,
      y: 0.5,
      align: "center",
      animation: "slide-up",
    },
  },
  "lower-third": {
    label: "Lower Third",
    description: "Speaker name & title tag",
    style: {
      text: "JP Soriano — Creator",
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Inter', sans-serif",
      fontSize: 30,
      fontWeight: "bold",
      color: "#06131c",
      strokeColor: "#000000",
      strokeWidth: 0,
      backgroundColor: "#00d4ff",
      backgroundOpacity: 0.95,
      x: 0.28,
      y: 0.84,
      align: "left",
      animation: "slide-up",
    },
  },
};

export interface TextBoxBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return `rgba(0,0,0,${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1)})`;
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = (text || " ").split("\n");
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(" ");
    let current = "";
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && current) {
        lines.push(current);
        current = word;
      } else {
        current = test;
      }
    }
    lines.push(current || " ");
  }
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export interface TextAnimationState {
  alpha: number;
  scale: number;
  /** Vertical shift in px at 720p height */
  offsetY: number;
}

/** Animation state of a text clip at a clip-local time (preview and export). */
export function evaluateTextAnimation(
  clip: TimelineClip,
  localTime: number
): TextAnimationState {
  const state: TextAnimationState = { alpha: 1, scale: 1, offsetY: 0 };
  const animation = clip.textStyle?.animation ?? "none";
  const animDuration = Math.min(0.28, clip.duration / 3);
  const fadeOutStart = Math.max(0, clip.duration - animDuration);

  if (localTime < animDuration) {
    const t = clamp(localTime / animDuration, 0, 1);
    if (animation === "fade") {
      state.alpha = t;
    } else if (animation === "pop") {
      state.scale =
        0.72 +
        0.28 * (1 + 0.35 * Math.sin(t * Math.PI) * (1 - t)) * t +
        0.28 * (1 - (1 - t) * (1 - t)) -
        0.28 * t;
      state.alpha = clamp(t * 2, 0, 1);
    } else if (animation === "slide-up") {
      const eased = 1 - Math.pow(1 - t, 3);
      state.offsetY = (1 - eased) * 28;
      state.alpha = eased;
    }
  } else if (animation === "fade" && localTime > fadeOutStart) {
    state.alpha = clamp((clip.duration - localTime) / animDuration, 0, 1);
  }
  return state;
}

export function renderTextClipToCanvas(
  ctx: CanvasRenderingContext2D,
  clip: TimelineClip,
  canvasW: number,
  canvasH: number,
  localTime: number,
  isSelected = false
): TextBoxBounds | null {
  const style = clip.textStyle;
  if (!style) return null;

  // Scale font proportionally to canvas height (reference = 720px)
  const resScale = canvasH / 720;
  const fontSize = Math.max(12, Math.round(style.fontSize * resScale * clip.scale));
  const lineHeight = Math.round(fontSize * 1.24);

  // Skip the frame-0 hide when paused & selected right at clip start
  const showStaticPreview = isSelected && localTime < 0.02;
  const anim = showStaticPreview
    ? { alpha: 1, scale: 1, offsetY: 0 }
    : evaluateTextAnimation(clip, localTime);

  ctx.save();
  ctx.font = `${style.fontWeight} ${fontSize}px ${style.fontFamily}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = style.align;

  const maxLineWidth = canvasW * 0.86;
  const lines = wrapLines(ctx, style.text, maxLineWidth);
  const measuredWidths = lines.map((line) => ctx.measureText(line).width);
  const blockW = Math.max(40, ...measuredWidths);
  const blockH = lines.length * lineHeight;

  const padX = Math.round(18 * resScale);
  const padY = Math.round(10 * resScale);

  const anchorX = style.x * canvasW;
  const anchorY = style.y * canvasH + anim.offsetY * resScale;

  ctx.translate(anchorX, anchorY);
  ctx.scale(anim.scale, anim.scale);
  ctx.globalAlpha = clamp(clip.opacity * anim.alpha, 0, 1);

  const boxW = blockW + padX * 2;
  const boxH = blockH + padY * 2;
  const boxX =
    style.align === "center"
      ? -boxW / 2
      : style.align === "left"
      ? -padX
      : -boxW + padX;
  const boxY = -boxH / 2;

  // Optional background pill
  if (style.backgroundOpacity > 0.01) {
    ctx.fillStyle = hexToRgba(style.backgroundColor, style.backgroundOpacity);
    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 12 * resScale);
    ctx.fill();
  }

  // Draw text lines
  const startY = -blockH / 2 + lineHeight / 2;
  const strokePx = style.strokeWidth * resScale;

  for (let i = 0; i < lines.length; i++) {
    const ly = startY + i * lineHeight;
    if (strokePx > 0) {
      ctx.lineJoin = "round";
      ctx.miterLimit = 2;
      ctx.lineWidth = strokePx * 2;
      ctx.strokeStyle = style.strokeColor;
      ctx.strokeText(lines[i], 0, ly);
    }
    ctx.fillStyle = style.color;
    ctx.fillText(lines[i], 0, ly);
  }

  // Selection outline in preview canvas
  if (isSelected) {
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = "#00d4ff";
    ctx.lineWidth = Math.max(1.5, 2 * resScale);
    ctx.setLineDash([6 * resScale, 4 * resScale]);
    ctx.strokeRect(boxX - 4 * resScale, boxY - 4 * resScale, boxW + 8 * resScale, boxH + 8 * resScale);
    ctx.setLineDash([]);
  }

  ctx.restore();

  return {
    x: anchorX + boxX,
    y: anchorY + boxY,
    width: boxW,
    height: boxH,
  };
}
