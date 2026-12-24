import { describe, expect, it } from "vitest";
import { TimelineClip, Track } from "@/types/editor";
import { DEFAULT_COLOR_ADJUSTMENTS } from "@/lib/filters";
import {
  buildAudioMixFilter,
  buildClipAudioFilter,
  buildTempoFilters,
  getAudibleClips,
} from "./exportAudio";

function makeClip(overrides: Partial<TimelineClip> = {}): TimelineClip {
  return {
    id: "a",
    assetId: "asset",
    trackId: "v1",
    name: "clip",
    type: "video",
    start: 0,
    duration: 2,
    sourceStart: 0,
    sourceDuration: 10,
    volume: 1,
    opacity: 1,
    speed: 1,
    scale: 1,
    positionX: 0,
    positionY: 0,
    keyframes: [],
    transitionIn: "none",
    transitionDuration: 0.5,
    fadeIn: 0,
    fadeOut: 0,
    color: DEFAULT_COLOR_ADJUSTMENTS,
    ...overrides,
  };
}

const makeTrack = (id: string, overrides: Partial<Track> = {}): Track => ({
  id,
  name: id,
  type: "video",
  muted: false,
  hidden: false,
  locked: false,
  ...overrides,
});

describe("getAudibleClips", () => {
  it("includes video sound but not images, text, muted tracks or volume 0", () => {
    const clips = [
      makeClip({ id: "video" }),
      makeClip({ id: "extracted", volume: 0 }),
      makeClip({ id: "image", type: "image" }),
      makeClip({ id: "text", type: "text" }),
      makeClip({ id: "hidden", trackId: "v2" }),
      makeClip({ id: "muted", trackId: "a1", type: "audio" }),
      makeClip({ id: "music", trackId: "a2", type: "audio" }),
    ];
    const tracks = [
      makeTrack("v1"),
      makeTrack("v2", { hidden: true }),
      makeTrack("a1", { type: "audio", muted: true }),
      makeTrack("a2", { type: "audio" }),
    ];
    expect(getAudibleClips(clips, tracks).map((c) => c.id)).toEqual([
      "video",
      "hidden",
      "music",
    ]);
  });
});

describe("buildTempoFilters", () => {
  it("covers the whole 0.25x-4x range with valid steps", () => {
    for (const speed of [0.25, 0.4, 0.5, 0.75, 1.5, 2, 3, 4]) {
      const steps = buildTempoFilters(speed).map((f) => Number(f.split("=")[1]));
      expect(steps.every((s) => s >= 0.5 && s <= 2)).toBe(true);
      expect(steps.reduce((a, b) => a * b, 1)).toBeCloseTo(speed, 3);
    }
    expect(buildTempoFilters(1)).toEqual([]);
  });
});

describe("audio filter strings", () => {
  it("applies fades in clip time, then moves the clip to its start", () => {
    const filter = buildClipAudioFilter(makeClip({ start: 1.5, fadeIn: 0.2, fadeOut: 0.5 }));
    expect(filter).toContain("afade=t=in:st=0:d=0.20,afade=t=out:st=1.50:d=0.50");
    expect(filter.endsWith("adelay=1500:all=1")).toBe(true);
  });

  it("does not lower clips when several are mixed", () => {
    expect(buildAudioMixFilter(["a", "b"], 3)).toContain("amix=inputs=2:duration=longest:normalize=0");
    expect(buildAudioMixFilter(["a"], 3)).toBe("[a]apad=whole_dur=3.000[aout]");
  });
});
