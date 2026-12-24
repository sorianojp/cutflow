import { describe, expect, it } from "vitest";
import { TimelineClip, TransformKeyframe, TransitionType } from "@/types/editor";
import { DEFAULT_COLOR_ADJUSTMENTS } from "@/lib/filters";
import { evaluateClipTransform } from "@/lib/keyframes";
import { planVisualLayer, Point, pointsToExpression, sampleLayer } from "./exportMotion";
import { evaluateTransition, findTransitionPredecessor } from "./transitions";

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

const kf = (time: number, patch: Partial<TransformKeyframe>): TransformKeyframe => ({
  id: `kf_${time}`,
  time,
  x: 0,
  y: 0,
  scale: 1,
  opacity: 1,
  ...patch,
});

/** Evaluates the small FFmpeg expression subset that pointsToExpression emits. */
function evalExpression(expr: string, t: number): number {
  const js = expr.replace(/\bif\(/g, "iff(");
  return new Function("t", "iff", "lt", `return ${js}`)(
    t,
    (c: number, a: number, b: number) => (c ? a : b),
    (a: number, b: number) => (a < b ? 1 : 0)
  );
}

describe("pointsToExpression", () => {
  it("reproduces eased keyframe motion at every frame", () => {
    const clip = makeClip({
      start: 1.5,
      duration: 4,
      keyframes: [kf(0, { scale: 0.65 }), kf(0.22, { scale: 1.08 }), kf(3, { scale: 1.6 })],
    });
    const points: Point[] = [];
    for (let n = 45; n < 165; n++) {
      points.push({ t: n / 30, v: evaluateClipTransform(clip, n / 30 - 1.5).scale });
    }
    const expr = pointsToExpression(points, 0.0001);
    for (const p of points) {
      expect(Math.abs(evalExpression(expr, p.t) - p.v)).toBeLessThan(0.0002);
    }
  });

  it("collapses constant motion to a plain number", () => {
    expect(pointsToExpression([{ t: 0, v: 0.5 }, { t: 1, v: 0.5 }], 0.0001)).toBe("(0.500000)");
  });

  it("stays shallow enough for FFmpeg's parser on long, busy clips", () => {
    const points = Array.from({ length: 6000 }, (_, i) => ({ t: i / 60, v: Math.sin(i / 7) }));
    let depth = 0;
    let deepest = 0;
    for (const ch of pointsToExpression(points, 0.0001)) {
      if (ch === "(") deepest = Math.max(deepest, ++depth);
      if (ch === ")") depth--;
    }
    expect(deepest).toBeLessThan(40);
  });
});

describe("transitions", () => {
  it("starts hidden or off-canvas and ends neutral for every type", () => {
    const types: TransitionType[] = ["crossfade", "slide-left", "wipe-right", "zoom-in"];
    for (const type of types) {
      expect(evaluateTransition(type, 1).incoming).toEqual({
        offsetX: 0,
        scale: 1,
        alpha: 1,
        reveal: 1,
      });
    }
    expect(evaluateTransition("crossfade", 0).incoming.alpha).toBe(0);
    expect(evaluateTransition("slide-left", 0).incoming.offsetX).toBe(1);
    expect(evaluateTransition("wipe-right", 0).incoming.reveal).toBe(0);
    expect(evaluateTransition("zoom-in", 0).incoming.scale).toBeCloseTo(0.82);
    expect(evaluateTransition("crossfade", 1).outgoing.alpha).toBe(0.5);
    expect(evaluateTransition("slide-left", 1).outgoing.offsetX).toBe(-1);
  });

  it("finds the clip that ends where the next one starts", () => {
    const a = makeClip();
    const b = makeClip({ id: "b", start: 2.05 });
    const far = makeClip({ id: "c", start: 9 });
    expect(findTransitionPredecessor(b, [a, b, far])?.id).toBe("a");
    expect(findTransitionPredecessor(far, [a, b, far])).toBeUndefined();
  });
});

describe("sampleLayer", () => {
  it("holds the outgoing clip's final state during the next clip's transition", () => {
    const a = makeClip({ keyframes: [kf(0, { x: 0 }), kf(2, { x: 0.2 })] });
    const b = makeClip({ id: "b", start: 2, transitionIn: "slide-left" });
    expect(sampleLayer(a, b, 2).x).toBeCloseTo(0.2);
    expect(sampleLayer(a, b, 2.25).x).toBeCloseTo(0.2 - 0.5);
    expect(sampleLayer(a, b, 2.5).alpha).toBe(0);
    expect(sampleLayer(a, undefined, 2).alpha).toBe(0);
  });

  it("multiplies keyframe opacity, fades and transition alpha", () => {
    const clip = makeClip({ opacity: 0.8, fadeIn: 1, transitionIn: "crossfade" });
    expect(sampleLayer(clip, undefined, 0.25).alpha).toBeCloseTo(0.8 * 0.25 * 0.5);
  });
});

describe("planVisualLayer", () => {
  const size = { index: 0, width: 1280, height: 720, fps: 30 };

  it("keeps still clips cheap", () => {
    const plan = planVisualLayer({ clip: makeClip({ scale: 0.5 }), ...size });
    expect(plan.moves).toBe(false);
    expect(plan.commandFile).toBeNull();
    expect(plan.prepareFilter).toContain("scale=640:360");
    expect(plan.prepareFilter).not.toContain("eval=frame");
  });

  it("animates size, position and opacity from keyframes", () => {
    const clip = makeClip({
      keyframes: [kf(0, { scale: 1, opacity: 0 }), kf(2, { x: 0.1, scale: 1.5, opacity: 1 })],
    });
    const plan = planVisualLayer({ clip, ...size });
    expect(plan.moves).toBe(true);
    expect(plan.prepareFilter).toContain("eval=frame");
    expect(plan.commandFile?.content).toContain("colorchannelmixer@alpha0 aa");
  });

  it("extends the outgoing clip to cover the transition", () => {
    const next = makeClip({ id: "b", start: 2, transitionIn: "wipe-right" });
    const plan = planVisualLayer({ clip: makeClip(), next, ...size });
    expect(plan.visibleDuration).toBeCloseTo(2.6);
    expect(plan.overlayOptions).toContain("lt(t,2.500000)");
  });
});
