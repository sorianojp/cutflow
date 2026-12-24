import { MediaAsset } from "@/types/editor";
import { generateId } from "@/lib/format";
import { extractAudioPeaks } from "@/lib/waveform";

export type SfxId = "whoosh" | "pop" | "click" | "ding" | "riser";

export interface SfxDefinition {
  id: SfxId;
  label: string;
  description: string;
  duration: number;
  accent: string;
}

export const SFX_DEFINITIONS: SfxDefinition[] = [
  {
    id: "whoosh",
    label: "Whoosh",
    description: "Fast transition swoosh",
    duration: 0.55,
    accent: "text-cyan-300",
  },
  {
    id: "pop",
    label: "Pop",
    description: "Caption / sticker pop",
    duration: 0.22,
    accent: "text-amber-300",
  },
  {
    id: "click",
    label: "UI Click",
    description: "Crisp tactile snap",
    duration: 0.14,
    accent: "text-slate-200",
  },
  {
    id: "ding",
    label: "Ding",
    description: "Bright highlight chime",
    duration: 0.75,
    accent: "text-emerald-300",
  },
  {
    id: "riser",
    label: "Riser",
    description: "Build-up tension sweep",
    duration: 1.2,
    accent: "text-violet-300",
  },
];

function encodeStereoWav(samplesL: Float32Array, samplesR: Float32Array, sampleRate: number): Blob {
  const numSamples = samplesL.length;
  const buffer = new ArrayBuffer(44 + numSamples * 4);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + numSamples * 4, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, numSamples * 4, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const l = Math.max(-0.98, Math.min(0.98, samplesL[i]));
    const r = Math.max(-0.98, Math.min(0.98, samplesR[i]));
    view.setInt16(offset, Math.round(l * 32767), true);
    view.setInt16(offset + 2, Math.round(r * 32767), true);
    offset += 4;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

export async function createSfxAsset(sfxId: SfxId): Promise<MediaAsset> {
  const def = SFX_DEFINITIONS.find((s) => s.id === sfxId);
  if (!def) throw new Error(`Unknown SFX: ${sfxId}`);

  const sampleRate = 44100;
  const numSamples = Math.floor(sampleRate * def.duration);
  const L = new Float32Array(numSamples);
  const R = new Float32Array(numSamples);

  // Simple one-pole lowpass state for filtered noise sweeps
  let lpL = 0;
  let lpR = 0;

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const p = t / def.duration; // 0..1

    if (sfxId === "whoosh") {
      const env = Math.sin(Math.PI * p) ** 1.4;
      const cutoff = 0.04 + 0.35 * Math.sin(Math.PI * p);
      const nL = Math.random() * 2 - 1;
      const nR = Math.random() * 2 - 1;
      lpL += cutoff * (nL - lpL);
      lpR += cutoff * (nR - lpR);
      const sub = Math.sin(2 * Math.PI * (90 + 140 * p) * t) * 0.2;
      L[i] = (lpL * 0.9 + sub) * env;
      R[i] = (lpR * 0.9 + sub) * env;
    } else if (sfxId === "pop") {
      const env = Math.exp(-t * 28);
      const freq = 220 + 520 * Math.exp(-t * 35);
      const s = Math.sin(2 * Math.PI * freq * t) * env * 0.85;
      L[i] = s;
      R[i] = s;
    } else if (sfxId === "click") {
      const env = Math.exp(-t * 65);
      const tone = Math.sin(2 * Math.PI * 1650 * t) * 0.55;
      const snap = (Math.random() * 2 - 1) * Math.exp(-t * 140) * 0.5;
      L[i] = (tone + snap) * env;
      R[i] = (tone + snap) * env;
    } else if (sfxId === "ding") {
      const env = Math.exp(-t * 5.2) * Math.min(1, t / 0.008);
      const s =
        (Math.sin(2 * Math.PI * 1046.5 * t) * 0.55 +
          Math.sin(2 * Math.PI * 2093.0 * t) * 0.25 +
          Math.sin(2 * Math.PI * 3136.0 * t) * 0.12) *
        env;
      L[i] = s;
      R[i] = s;
    } else if (sfxId === "riser") {
      const env = Math.pow(p, 1.8) * (p > 0.94 ? (1 - p) / 0.06 : 1);
      const freq = 140 * Math.pow(6, p);
      const tone = Math.sin(2 * Math.PI * freq * t) * 0.45;
      const nL = Math.random() * 2 - 1;
      const nR = Math.random() * 2 - 1;
      lpL += (0.03 + 0.3 * p) * (nL - lpL);
      lpR += (0.03 + 0.3 * p) * (nR - lpR);
      L[i] = (tone + lpL * 0.65) * env;
      R[i] = (tone + lpR * 0.65) * env;
    }
  }

  const blob = encodeStereoWav(L, R, sampleRate);
  const file = new File([blob], `SFX_${def.label.replace(/\s+/g, "_")}.wav`, {
    type: "audio/wav",
  });
  const url = URL.createObjectURL(file);
  const peaks = await extractAudioPeaks(file, 120);

  return {
    id: generateId("sfx"),
    name: `SFX: ${def.label}`,
    type: "audio",
    url,
    file,
    duration: def.duration,
    hasAudio: true,
    waveformPeaks: peaks,
  };
}
