import { TimelineClip } from "@/types/editor";
import { evaluateTextAnimation } from "@/lib/textRenderer";

export interface TextFramePlan {
  /** Clip-local times to draw, one image each, in playback order */
  times: number[];
  /** Index into `times` of the still image that is held */
  holdIndex: number;
  /** Number of output frames the held image covers */
  holdCount: number;
  /** Output frame number of the first image */
  firstFrame: number;
}

/**
 * Picks which frames of a text clip need their own image. Animated frames each
 * get one; the resting state in between is drawn once and held.
 */
export function planTextFrames(clip: TimelineClip, fps: number): TextFramePlan {
  const end = clip.start + clip.duration;
  const firstFrame = Math.max(0, Math.ceil(clip.start * fps - 1e-6));
  const locals: number[] = [];
  for (let n = firstFrame; n === firstFrame || n / fps < end - 1e-6; n++) {
    locals.push(Math.max(0, n / fps - clip.start));
  }

  const isResting = (t: number) => {
    const { alpha, scale, offsetY } = evaluateTextAnimation(clip, t);
    return alpha > 0.9999 && Math.abs(scale - 1) < 0.0001 && Math.abs(offsetY) < 0.01;
  };
  let holdIndex = locals.findIndex(isResting);
  if (holdIndex < 0) holdIndex = locals.length - 1;
  let holdCount = 1;
  while (holdIndex + holdCount < locals.length && isResting(locals[holdIndex + holdCount])) {
    holdCount++;
  }

  return {
    times: [...locals.slice(0, holdIndex + 1), ...locals.slice(holdIndex + holdCount)],
    holdIndex,
    holdCount,
    firstFrame,
  };
}

/** Filter chain that turns the image sequence back into the full-length clip. */
export function buildTextFilter(plan: TextFramePlan, fps: number): string {
  const chain = ["format=rgba"];
  if (plan.holdCount > 1) {
    chain.push(`loop=loop=${plan.holdCount - 1}:size=1:start=${plan.holdIndex}`);
  }
  chain.push(`setpts=(N+${plan.firstFrame})/${fps}/TB`);
  return chain.join(",");
}
