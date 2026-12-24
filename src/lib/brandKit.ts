import { BrandKit } from "@/types/editor";
import { clamp } from "@/lib/format";

const BRAND_KIT_STORAGE_KEY = "cutflow_brand_kit_v1";

export const DEFAULT_BRAND_KIT: BrandKit = {
  enabled: false,
  handle: "@cutflow",
  primaryColor: "#00d4ff",
  accentColor: "#ffea00",
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Inter', sans-serif",
  logoDataUrl: null,
  corner: "top-right",
  opacity: 0.85,
  scale: 1,
};

export function loadBrandKitFromStorage(): BrandKit {
  if (typeof window === "undefined") return { ...DEFAULT_BRAND_KIT };
  try {
    const raw = window.localStorage.getItem(BRAND_KIT_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_BRAND_KIT };
    const parsed = JSON.parse(raw) as Partial<BrandKit>;
    return { ...DEFAULT_BRAND_KIT, ...parsed };
  } catch {
    return { ...DEFAULT_BRAND_KIT };
  }
}

export function saveBrandKitToStorage(kit: BrandKit): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BRAND_KIT_STORAGE_KEY, JSON.stringify(kit));
  } catch {
    // ignore storage errors
  }
}

export function renderWatermarkToCanvas(
  ctx: CanvasRenderingContext2D,
  kit: BrandKit,
  canvasW: number,
  canvasH: number,
  logoImg?: HTMLImageElement | null
): void {
  if (!kit.enabled) return;
  const hasLogo = Boolean(logoImg && logoImg.complete && logoImg.naturalWidth > 0);
  const label = kit.handle.trim();
  if (!hasLogo && !label) return;

  const resScale = (canvasH / 720) * clamp(kit.scale, 0.5, 2);
  const margin = Math.round(28 * (canvasH / 720));
  const padX = Math.round(14 * resScale);
  const padY = Math.round(8 * resScale);
  const gap = hasLogo && label ? Math.round(10 * resScale) : 0;

  const logoH = hasLogo ? Math.round(30 * resScale) : 0;
  const logoW =
    hasLogo && logoImg
      ? Math.round((logoImg.naturalWidth / Math.max(1, logoImg.naturalHeight)) * logoH)
      : 0;

  const fontSize = Math.max(12, Math.round(22 * resScale));

  ctx.save();
  ctx.font = `700 ${fontSize}px ${kit.fontFamily}`;
  const textW = label ? ctx.measureText(label).width : 0;

  const contentW = logoW + gap + textW;
  const contentH = Math.max(logoH, label ? fontSize * 1.15 : 0);
  const boxW = contentW + padX * 2;
  const boxH = contentH + padY * 2;

  const x =
    kit.corner === "top-left" || kit.corner === "bottom-left"
      ? margin
      : canvasW - margin - boxW;
  const y =
    kit.corner === "top-left" || kit.corner === "top-right"
      ? margin
      : canvasH - margin - boxH;

  ctx.globalAlpha = clamp(kit.opacity, 0.1, 1);

  // Frosted dark brand pill
  const r = Math.min(boxH / 2, 12 * resScale);
  ctx.fillStyle = "rgba(8, 10, 16, 0.68)";
  ctx.strokeStyle = kit.primaryColor;
  ctx.lineWidth = Math.max(1.5, 2 * resScale);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + boxW, y, x + boxW, y + boxH, r);
  ctx.arcTo(x + boxW, y + boxH, x, y + boxH, r);
  ctx.arcTo(x, y + boxH, x, y, r);
  ctx.arcTo(x, y, x + boxW, y, r);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  let curX = x + padX;
  const midY = y + boxH / 2;

  if (hasLogo && logoImg) {
    ctx.drawImage(logoImg, curX, midY - logoH / 2, logoW, logoH);
    curX += logoW + gap;
  }

  if (label) {
    ctx.fillStyle = "#ffffff";
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText(label, curX, midY);
  }

  ctx.restore();
}
