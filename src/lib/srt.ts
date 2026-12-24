import { TimelineClip } from "@/types/editor";

export interface SrtCue {
  start: number; // seconds
  end: number; // seconds
  text: string;
}

const TIMECODE_RE =
  /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/;

function toSeconds(h: string, m: string, s: string, ms: string): number {
  const paddedMs = ms.padEnd(3, "0").slice(0, 3);
  return (
    parseInt(h, 10) * 3600 +
    parseInt(m, 10) * 60 +
    parseInt(s, 10) +
    parseInt(paddedMs, 10) / 1000
  );
}

export function formatSrtTimestamp(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);

  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(
    s
  ).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

export function parseSrt(raw: string): SrtCue[] {
  const normalized = raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const blocks = normalized.split(/\n{2,}/);
  const cues: SrtCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split("\n")
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0);
    if (lines.length < 2) continue;

    let timeIdx = 0;
    let match = TIMECODE_RE.exec(lines[0]);
    if (!match && lines.length >= 3) {
      timeIdx = 1;
      match = TIMECODE_RE.exec(lines[1]);
    }
    if (!match) continue;

    const start = toSeconds(match[1], match[2], match[3], match[4]);
    const end = toSeconds(match[5], match[6], match[7], match[8]);
    const text = lines
      .slice(timeIdx + 1)
      .join("\n")
      .trim();

    if (!text || end <= start) continue;
    cues.push({
      start: Number(start.toFixed(3)),
      end: Number(end.toFixed(3)),
      text,
    });
  }

  return cues.sort((a, b) => a.start - b.start);
}

export function serializeClipsToSrt(clips: TimelineClip[]): string {
  const textClips = clips
    .filter((c) => c.type === "text" && c.textStyle?.text.trim())
    .slice()
    .sort((a, b) => a.start - b.start);

  return textClips
    .map((clip, index) => {
      const startTs = formatSrtTimestamp(clip.start);
      const endTs = formatSrtTimestamp(clip.start + clip.duration);
      const body = clip.textStyle!.text.trim();
      return `${index + 1}\n${startTs} --> ${endTs}\n${body}`;
    })
    .join("\n\n");
}
