import { TimelineClip, Track } from "@/types/editor";

/**
 * Clips that should be heard in the export: audio clips plus the built-in sound
 * of video clips. Matches the preview, where only muting (not hiding) a track
 * silences it.
 */
export function getAudibleClips(clips: TimelineClip[], tracks: Track[]): TimelineClip[] {
  const trackById = new Map(tracks.map((t) => [t.id, t]));
  return clips.filter((c) => {
    const track = trackById.get(c.trackId);
    return (
      track && !track.muted && (c.type === "audio" || c.type === "video") && c.volume > 0
    );
  });
}

/** One atempo step only covers 0.5..2, so wider speed changes are chained. */
export function buildTempoFilters(speed: number): string[] {
  const filters: string[] = [];
  let rest = speed;
  while (rest > 2) {
    filters.push("atempo=2");
    rest /= 2;
  }
  while (rest < 0.5) {
    filters.push("atempo=0.5");
    rest /= 0.5;
  }
  if (Math.abs(rest - 1) > 0.001) filters.push(`atempo=${rest.toFixed(4)}`);
  return filters;
}

/** Filter chain that places one clip's sound on the timeline. */
export function buildClipAudioFilter(clip: TimelineClip): string {
  const chain = [
    // Fills the gap when a file's sound starts later than its picture
    "aresample=48000:async=1:first_pts=0",
    // Every clip becomes stereo. "<" rescales the gains to a total of 1, which keeps
    // mono at full level like browsers do (FFmpeg's own upmix is 3 dB quieter)
    "pan=stereo|FL<FL+0.707*FC+0.707*BL+0.707*SL|FR<FR+0.707*FC+0.707*BR+0.707*SR",
    `volume=${clip.volume.toFixed(2)}`,
    ...buildTempoFilters(clip.speed),
  ];
  if (clip.fadeIn > 0.01) chain.push(`afade=t=in:st=0:d=${clip.fadeIn.toFixed(2)}`);
  if (clip.fadeOut > 0.01) {
    const start = Math.max(0, clip.duration - clip.fadeOut);
    chain.push(`afade=t=out:st=${start.toFixed(2)}:d=${clip.fadeOut.toFixed(2)}`);
  }
  chain.push(`adelay=${Math.max(0, Math.round(clip.start * 1000))}:all=1`);
  return chain.join(",");
}

/** Combines the prepared clip streams into one track as long as the timeline. */
export function buildAudioMixFilter(labels: string[], totalDuration: number): string {
  const inputs = labels.map((l) => `[${l}]`).join("");
  // normalize=0: by default amix turns every clip down as more clips are added.
  // The limiter only acts on peaks that would otherwise clip.
  const mix =
    labels.length > 1
      ? `amix=inputs=${labels.length}:duration=longest:normalize=0,alimiter=limit=0.97:level=0,`
      : "";
  return `${inputs}${mix}apad=whole_dur=${totalDuration.toFixed(3)}[aout]`;
}
