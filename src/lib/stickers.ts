import { MediaAsset } from "@/types/editor";
import { generateId } from "@/lib/format";

export type StickerId =
  | "arrow"
  | "highlight-box"
  | "subscribe"
  | "follow"
  | "new-badge"
  | "rec-live"
  | "star"
  | "speech-bubble";

export interface StickerDefinition {
  id: StickerId;
  label: string;
  category: "Callout" | "Social" | "Badge";
  width: number;
  height: number;
  defaultScale: number;
  svg: string;
}

export const STICKER_DEFINITIONS: StickerDefinition[] = [
  {
    id: "arrow",
    label: "Pointer Arrow",
    category: "Callout",
    width: 480,
    height: 240,
    defaultScale: 0.36,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 240">
      <defs>
        <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#00d4ff"/>
          <stop offset="100%" stop-color="#38bdf8"/>
        </linearGradient>
      </defs>
      <path d="M28 120 H345 M275 48 L365 120 L275 192" fill="none" stroke="#06131c" stroke-width="46" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M28 120 H345 M275 48 L365 120 L275 192" fill="none" stroke="url(#g)" stroke-width="28" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  },
  {
    id: "highlight-box",
    label: "Highlight Box",
    category: "Callout",
    width: 640,
    height: 360,
    defaultScale: 0.48,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">
      <rect x="20" y="20" width="600" height="320" rx="28" fill="rgba(0, 212, 255, 0.08)" stroke="#06131c" stroke-width="22"/>
      <rect x="20" y="20" width="600" height="320" rx="28" fill="none" stroke="#00d4ff" stroke-width="12"/>
    </svg>`,
  },
  {
    id: "subscribe",
    label: "Subscribe Pill",
    category: "Social",
    width: 560,
    height: 160,
    defaultScale: 0.38,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 160">
      <rect x="12" y="16" width="536" height="128" rx="64" fill="#ef4444" stroke="#ffffff" stroke-width="8"/>
      <polygon points="84,54 84,106 132,80" fill="#ffffff"/>
      <text x="160" y="99" fill="#ffffff" font-family="-apple-system, BlinkMacSystemFont, Arial, sans-serif" font-size="54" font-weight="900" letter-spacing="3">SUBSCRIBE</text>
    </svg>`,
  },
  {
    id: "follow",
    label: "Follow Badge",
    category: "Social",
    width: 480,
    height: 150,
    defaultScale: 0.36,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 150">
      <defs>
        <linearGradient id="fg" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#06b6d4"/>
          <stop offset="100%" stop-color="#8b5cf6"/>
        </linearGradient>
      </defs>
      <rect x="12" y="14" width="456" height="122" rx="61" fill="url(#fg)" stroke="#ffffff" stroke-width="7"/>
      <text x="240" y="93" text-anchor="middle" fill="#ffffff" font-family="-apple-system, BlinkMacSystemFont, Arial, sans-serif" font-size="52" font-weight="900" letter-spacing="2">+ FOLLOW</text>
    </svg>`,
  },
  {
    id: "new-badge",
    label: "NEW Tag",
    category: "Badge",
    width: 340,
    height: 160,
    defaultScale: 0.3,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 160">
      <rect x="14" y="18" width="312" height="124" rx="28" fill="#f59e0b" stroke="#090b10" stroke-width="10"/>
      <text x="170" y="102" text-anchor="middle" fill="#090b10" font-family="-apple-system, BlinkMacSystemFont, Arial, sans-serif" font-size="68" font-weight="900" letter-spacing="4">NEW</text>
    </svg>`,
  },
  {
    id: "rec-live",
    label: "REC Indicator",
    category: "Badge",
    width: 340,
    height: 130,
    defaultScale: 0.28,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 130">
      <rect x="10" y="14" width="320" height="102" rx="51" fill="rgba(9,11,16,0.82)" stroke="#ef4444" stroke-width="6"/>
      <circle cx="72" cy="65" r="22" fill="#ef4444"/>
      <text x="116" y="84" fill="#ffffff" font-family="monospace, sans-serif" font-size="54" font-weight="800" letter-spacing="5">REC</text>
    </svg>`,
  },
  {
    id: "star",
    label: "Star Burst",
    category: "Badge",
    width: 320,
    height: 320,
    defaultScale: 0.28,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320">
      <polygon points="160,22 200,112 298,122 224,186 246,282 160,232 74,282 96,186 22,122 120,112" fill="#facc15" stroke="#090b10" stroke-width="14" stroke-linejoin="round"/>
    </svg>`,
  },
  {
    id: "speech-bubble",
    label: "Speech Bubble",
    category: "Callout",
    width: 480,
    height: 300,
    defaultScale: 0.4,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 300">
      <path d="M48 24 H432 Q456 24 456 48 V196 Q456 220 432 220 H168 L88 276 L108 220 H48 Q24 220 24 196 V48 Q24 24 48 24 Z" fill="#ffffff" stroke="#090b10" stroke-width="14" stroke-linejoin="round"/>
    </svg>`,
  },
];

export function getStickerPreviewDataUrl(sticker: StickerDefinition): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sticker.svg)}`;
}

export async function createStickerAsset(
  stickerId: StickerId
): Promise<{ asset: MediaAsset; defaultScale: number }> {
  const def = STICKER_DEFINITIONS.find((s) => s.id === stickerId);
  if (!def) {
    throw new Error(`Unknown sticker: ${stickerId}`);
  }

  const svgDataUrl = getStickerPreviewDataUrl(def);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Failed to render sticker SVG"));
    el.src = svgDataUrl;
  });

  const canvas = document.createElement("canvas");
  canvas.width = def.width;
  canvas.height = def.height;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.drawImage(img, 0, 0, def.width, def.height);
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error("Failed to encode sticker PNG"));
    }, "image/png");
  });

  const file = new File([blob], `${def.label}.png`, { type: "image/png" });
  const url = URL.createObjectURL(file);

  const asset: MediaAsset = {
    id: generateId("sticker"),
    name: def.label,
    type: "image",
    url,
    file,
    duration: 3,
    width: def.width,
    height: def.height,
    thumbnailUrl: url,
    hasAudio: false,
  };

  return { asset, defaultScale: def.defaultScale };
}
