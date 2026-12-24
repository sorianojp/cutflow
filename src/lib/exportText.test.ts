import { describe, expect, it } from "vitest";
import { TextAnimation, TimelineClip } from "@/types/editor";
import { DEFAULT_COLOR_ADJUSTMENTS } from "@/lib/filters";
import { evaluateTextAnimation, TEXT_PRESETS } from "./textRenderer";
import { buildTextFilter, planTextFrames } from "./exportText";

function makeText(animation: TextAnimation, overrides: Partial<TimelineClip> = {}): TimelineClip {
  return {
    id: "t",
    assetId: "",
    trackId: "t1",
    name: "text",
    type: "text",
    start: 0,
    duration: 3,
    sourceStart: 0,
    sourceDuration: 3,
    volume: 0,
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
    textStyle: { ...TEXT_PRESETS.title.style, animation },
    ...overrides,
  };
}

describe("evaluateTextAnimation", () => {
  it("animates only the intro of pop and slide-up, and both ends of fade", () => {
    const rest = { alpha: 1, scale: 1, offsetY: 0 };
    expect(evaluateTextAnimation(makeText("pop"), 0)).toMatchObject({ alpha: 0, scale: 0.72 });
    expect(evaluateTextAnimation(makeText("slide-up"), 0)).toMatchObject({ alpha: 0, offsetY: 28 });
    expect(evaluateTextAnimation(makeText("fade"), 0).alpha).toBe(0);
    expect(evaluateTextAnimation(makeText("pop"), 2.95)).toEqual(rest);
    expect(evaluateTextAnimation(makeText("slide-up"), 2.95)).toEqual(rest);
    expect(evaluateTextAnimation(makeText("fade"), 2.86).alpha).toBeCloseTo(0.5);
    expect(evaluateTextAnimation(makeText("none"), 0)).toEqual(rest);
  });
});

describe("planTextFrames", () => {
  it("covers every output frame of the clip exactly once", () => {
    for (const animation of ["none", "fade", "pop", "slide-up"] as const) {
      for (const [start, duration] of [[0, 3], [1.013, 0.5], [2, 0.05], [0.4, 0.01]]) {
        for (const fps of [24, 30, 60]) {
          const plan = planTextFrames(makeText(animation, { start, duration }), fps);
          let frames = 0;
          for (let n = 0; n / fps < start + duration - 1e-6; n++) {
            if (n / fps >= start - 1e-6) frames++;
          }
          expect(plan.times.length - 1 + plan.holdCount).toBe(Math.max(1, frames));
          expect(plan.firstFrame / fps).toBeGreaterThanOrEqual(start - 1e-6);
        }
      }
    }
  });

  it("draws one image for still text and only the moving frames otherwise", () => {
    expect(planTextFrames(makeText("none"), 30)).toEqual({
      times: [0],
      holdIndex: 0,
      holdCount: 90,
      firstFrame: 0,
    });
    const pop = planTextFrames(makeText("pop", { start: 1 }), 30);
    // The last eased frame already equals the resting state
    expect(pop.times).toHaveLength(9);
    expect(pop.holdIndex).toBe(8);
    expect(buildTextFilter(pop, 30)).toBe(
      "format=rgba,loop=loop=81:size=1:start=8,setpts=(N+30)/30/TB"
    );
    expect(planTextFrames(makeText("fade"), 30).times.length).toBeLessThan(20);
  });
});
