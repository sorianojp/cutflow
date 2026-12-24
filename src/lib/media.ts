import { MediaAsset, MediaType } from "@/types/editor";
import { generateId } from "@/lib/format";
import { extractAudioPeaks } from "@/lib/waveform";

function detectMediaType(file: File): MediaType | null {
  if (file.type.startsWith("video/")) return "video";
  if (file.type.startsWith("audio/")) return "audio";
  if (file.type.startsWith("image/")) return "image";

  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (["mp4", "webm", "mov", "mkv", "m4v"].includes(ext)) return "video";
  if (["mp3", "wav", "ogg", "m4a", "aac", "flac"].includes(ext)) return "audio";
  if (["png", "jpg", "jpeg", "webp", "gif"].includes(ext)) return "image";
  return null;
}

function loadVideoMetadata(url: string): Promise<{
  duration: number;
  width: number;
  height: number;
  thumbnailUrl: string;
}> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.preload = "auto";
    video.muted = true;
    video.playsInline = true;
    video.src = url;

    const cleanup = () => {
      video.onloadedmetadata = null;
      video.onseeked = null;
      video.onerror = null;
    };

    video.onloadedmetadata = () => {
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5;
      const targetSeek = Math.min(0.4, duration / 3);
      video.currentTime = targetSeek;
    };

    video.onseeked = () => {
      const canvas = document.createElement("canvas");
      const w = 320;
      const h = video.videoWidth
        ? Math.max(90, Math.round((w * video.videoHeight) / video.videoWidth))
        : 180;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(video, 0, 0, w, h);
      }
      const thumbnailUrl = canvas.toDataURL("image/jpeg", 0.72);
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5;
      cleanup();
      resolve({
        duration,
        width: video.videoWidth || 1280,
        height: video.videoHeight || 720,
        thumbnailUrl,
      });
    };

    video.onerror = () => {
      cleanup();
      reject(new Error("Could not read video metadata"));
    };
  });
}

function loadAudioMetadata(url: string): Promise<{ duration: number }> {
  return new Promise((resolve, reject) => {
    const audio = document.createElement("audio");
    audio.preload = "metadata";
    audio.src = url;
    audio.onloadedmetadata = () => {
      const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 5;
      resolve({ duration });
    };
    audio.onerror = () => reject(new Error("Could not read audio metadata"));
  });
}

function loadImageMetadata(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error("Could not load image"));
    img.src = url;
  });
}

export async function ingestMediaFile(file: File): Promise<MediaAsset | null> {
  const type = detectMediaType(file);
  if (!type) return null;

  const url = URL.createObjectURL(file);

  if (type === "video") {
    const [meta, peaks] = await Promise.all([
      loadVideoMetadata(url),
      extractAudioPeaks(file, 240),
    ]);
    return {
      id: generateId("asset"),
      name: file.name,
      type: "video",
      url,
      file,
      duration: meta.duration,
      width: meta.width,
      height: meta.height,
      thumbnailUrl: meta.thumbnailUrl,
      hasAudio: peaks.length > 0,
      waveformPeaks: peaks,
    };
  }

  if (type === "audio") {
    const [meta, peaks] = await Promise.all([
      loadAudioMetadata(url),
      extractAudioPeaks(file, 280),
    ]);
    return {
      id: generateId("asset"),
      name: file.name,
      type: "audio",
      url,
      file,
      duration: meta.duration,
      hasAudio: true,
      waveformPeaks: peaks,
    };
  }

  const meta = await loadImageMetadata(url);
  return {
    id: generateId("asset"),
    name: file.name,
    type: "image",
    url,
    file,
    duration: 4,
    width: meta.width,
    height: meta.height,
    thumbnailUrl: url,
    hasAudio: false,
  };
}

function canvasToBlob(canvas: HTMLCanvasElement, mime = "image/png"): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Canvas export failed"));
    }, mime);
  });
}

function createSynthWavBlob(durationSeconds = 8): Blob {
  const sampleRate = 44100;
  const numChannels = 2;
  const numSamples = Math.floor(sampleRate * durationSeconds);
  const buffer = new ArrayBuffer(44 + numSamples * numChannels * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + numSamples * numChannels * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, numSamples * numChannels * 2, true);

  // Warm lo-fi chord progression (C Maj7 -> A Min7 -> F Maj7 -> G6)
  const chords = [
    [261.63, 329.63, 392.0, 493.88],
    [220.0, 261.63, 329.63, 392.0],
    [174.61, 220.0, 261.63, 329.63],
    [196.0, 246.94, 293.66, 329.63],
  ];

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const chordIdx = Math.floor((t / 2) % chords.length);
    const chord = chords[chordIdx];
    const beatPos = (t * 2) % 1;
    const kickEnv = Math.exp(-beatPos * 14);
    const kick = Math.sin(2 * Math.PI * (52 + 80 * Math.exp(-beatPos * 28)) * beatPos) * kickEnv * 0.28;

    let pad = 0;
    for (const freq of chord) {
      pad += Math.sin(2 * Math.PI * freq * t) * 0.08;
    }

    const fadeIn = Math.min(1, t / 0.25);
    const fadeOut = Math.min(1, (durationSeconds - t) / 0.4);
    const sample = Math.max(-0.95, Math.min(0.95, (pad + kick) * fadeIn * fadeOut));
    const int16 = Math.round(sample * 32767);

    view.setInt16(offset, int16, true);
    view.setInt16(offset + 2, int16, true);
    offset += 4;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

async function createSampleImageAsset(
  name: string,
  title: string,
  subtitle: string,
  colors: [string, string, string],
  duration: number
): Promise<MediaAsset> {
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext("2d")!;

  const grad = ctx.createLinearGradient(0, 0, 1280, 720);
  grad.addColorStop(0, colors[0]);
  grad.addColorStop(0.5, colors[1]);
  grad.addColorStop(1, colors[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1280, 720);

  // Subtle decorative glow orbs
  ctx.fillStyle = "rgba(255,255,255,0.09)";
  ctx.beginPath();
  ctx.arc(260, 220, 220, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(1050, 560, 280, 0, Math.PI * 2);
  ctx.fill();

  // Studio badge
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.fillRect(88, 84, 180, 40);
  ctx.fillStyle = "#00d4ff";
  ctx.font = "600 18px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("CUTFLOW SAMPLE", 104, 110);

  // Headline
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 84px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText(title, 88, 370);

  ctx.fillStyle = "rgba(255,255,255,0.82)";
  ctx.font = "500 32px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText(subtitle, 92, 430);

  const blob = await canvasToBlob(canvas, "image/png");
  const file = new File([blob], name, { type: "image/png" });
  const url = URL.createObjectURL(file);

  return {
    id: generateId("asset"),
    name,
    type: "image",
    url,
    file,
    duration,
    width: 1280,
    height: 720,
    thumbnailUrl: url,
    hasAudio: false,
  };
}

export async function createSampleAssets(): Promise<MediaAsset[]> {
  const [scene1, scene2] = await Promise.all([
    createSampleImageAsset(
      "Scene_01_Intro.png",
      "CREATE FASTER.",
      "Multi-track timeline • Split • Trim • Export MP4",
      ["#090d1f", "#132a5e", "#00a8cc"],
      4
    ),
    createSampleImageAsset(
      "Scene_02_Outro.png",
      "SHIP IN 60FPS.",
      "Rendered directly in your browser with FFmpeg.wasm",
      ["#1a0b2e", "#5b1a7a", "#f97316"],
      4
    ),
  ]);

  const wavBlob = createSynthWavBlob(8);
  const wavFile = new File([wavBlob], "Studio_Beat_120bpm.wav", { type: "audio/wav" });
  const wavUrl = URL.createObjectURL(wavFile);
  const wavPeaks = await extractAudioPeaks(wavFile, 280);

  const audioAsset: MediaAsset = {
    id: generateId("asset"),
    name: wavFile.name,
    type: "audio",
    url: wavUrl,
    file: wavFile,
    duration: 8,
    hasAudio: true,
    waveformPeaks: wavPeaks,
  };

  return [scene1, scene2, audioAsset];
}
