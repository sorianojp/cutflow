import { TimelineClip } from "@/types/editor";
import { buildFFmpegColorFilter, computeFadeFactor } from "@/lib/filters";
import { evaluateClipTransform } from "@/lib/keyframes";
import { clamp } from "@/lib/format";
import {
  evaluateTransition,
  getTransitionLength,
  NEUTRAL_LAYER,
  TransitionLayer,
} from "@/lib/transitions";

/**
 * Turns clip motion (keyframes, fades, transitions) into FFmpeg filters.
 *
 * Motion is sampled at every output frame with the same functions the canvas
 * preview uses, then compressed into piecewise-linear FFmpeg expressions of `t`
 * (timeline seconds). No easing math is duplicated in filter syntax.
 */

export interface LayerSample {
  /** Offset from canvas center, as a fraction of canvas width / height */
  x: number;
  y: number;
  scale: number;
  alpha: number;
  reveal: number;
}

export interface Point {
  t: number;
  v: number;
}

const POSITION_TOLERANCE = 0.0001;
const SCALE_TOLERANCE = 0.0001;
const REVEAL_TOLERANCE = 0.0005;
/** Caps the intermediate frame size of clips that zoom in a lot (memory). */
const MAX_PRESCALE = 2;
/** Extra frozen frames so rounding never leaves a layer short at its end. */
const TAIL_PADDING = 0.1;

function sec(value: number): string {
  return value.toFixed(6);
}

/**
 * State of a clip's layer at timeline time `t`. `next` is the clip whose intro
 * transition keeps this clip's last frame on screen after it ends.
 */
export function sampleLayer(
  clip: TimelineClip,
  next: TimelineClip | undefined,
  t: number
): LayerSample {
  let localTime = t - clip.start;
  let layer: TransitionLayer = NEUTRAL_LAYER;

  const holdLength = next ? Math.min(getTransitionLength(next), next.duration) : 0;
  if (next && t >= next.start && t < next.start + holdLength) {
    localTime = clip.duration;
    layer = evaluateTransition(
      next.transitionIn,
      (t - next.start) / getTransitionLength(next)
    ).outgoing;
  } else if (localTime < 0 || localTime >= clip.duration) {
    layer = { ...NEUTRAL_LAYER, alpha: 0 };
  } else {
    const introLength = getTransitionLength(clip);
    if (localTime < introLength) {
      layer = evaluateTransition(clip.transitionIn, localTime / introLength).incoming;
    }
  }

  const tf = evaluateClipTransform(clip, localTime);
  const fade = computeFadeFactor(localTime, clip.duration, clip.fadeIn, clip.fadeOut);
  return {
    x: tf.x + layer.offsetX,
    y: tf.y,
    scale: tf.scale * layer.scale,
    alpha: clamp(tf.opacity * fade * layer.alpha, 0, 1),
    reveal: layer.reveal,
  };
}

/** Douglas-Peucker on the value axis: drops points that linear interpolation recovers. */
export function simplifyPoints(points: Point[], tolerance: number): Point[] {
  if (points.length <= 2) return points;
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = keep[points.length - 1] = true;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [from, to] = stack.pop()!;
    const a = points[from];
    const b = points[to];
    let worst = tolerance;
    let worstIndex = -1;
    for (let i = from + 1; i < to; i++) {
      const lerped = a.v + ((b.v - a.v) * (points[i].t - a.t)) / (b.t - a.t);
      const error = Math.abs(points[i].v - lerped);
      if (error > worst) {
        worst = error;
        worstIndex = i;
      }
    }
    if (worstIndex > 0) {
      keep[worstIndex] = true;
      stack.push([from, worstIndex], [worstIndex, to]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Piecewise-linear FFmpeg expression of `t` through the given points. */
export function pointsToExpression(points: Point[], tolerance: number): string {
  const first = points[0];
  if (points.every((p) => Math.abs(p.v - first.v) <= tolerance)) {
    return `(${first.v.toFixed(6)})`;
  }
  const kept = simplifyPoints(points, tolerance);

  // Balanced tree: FFmpeg limits how deeply expressions may nest.
  const build = (from: number, to: number): string => {
    if (to - from === 1) {
      const a = kept[from];
      const b = kept[to];
      const slope = (b.v - a.v) / (b.t - a.t);
      return `(${a.v.toFixed(6)}+(t-${sec(a.t)})*(${slope.toFixed(8)}))`;
    }
    const mid = (from + to) >> 1;
    return `if(lt(t,${sec(kept[mid].t)}),${build(from, mid)},${build(mid, to)})`;
  };
  return build(0, kept.length - 1);
}

export interface VisualLayerPlan {
  /** Seconds the layer stays on the timeline, including a transition hold */
  visibleDuration: number;
  /** True when the layer moves or resizes and needs 1px (4:4:4) placement */
  moves: boolean;
  /** Filter chain that prepares the input stream */
  prepareFilter: string;
  /** Options for the overlay filter (without `format`) */
  overlayOptions: string;
  /** sendcmd script that drives opacity, when opacity changes over time */
  commandFile: { name: string; content: string } | null;
}

export function planVisualLayer(params: {
  clip: TimelineClip;
  next?: TimelineClip;
  index: number;
  width: number;
  height: number;
  fps: number;
}): VisualLayerPlan {
  const { clip, next, index, width, height, fps } = params;
  const clipEnd = clip.start + clip.duration;
  const holdEnd = next
    ? next.start + Math.min(getTransitionLength(next), next.duration)
    : clipEnd;
  const visibleEnd = Math.max(clipEnd, holdEnd);

  // Sample on the output frame grid, which is where FFmpeg evaluates expressions.
  const samples: Array<LayerSample & { t: number }> = [];
  const firstFrame = Math.ceil(clip.start * fps - 1e-6);
  for (let n = firstFrame; n === firstFrame || n / fps < visibleEnd - 1e-6; n++) {
    samples.push({ t: n / fps, ...sampleLayer(clip, next, n / fps) });
  }
  const pick = (key: keyof LayerSample): Point[] =>
    samples.map((s) => ({ t: s.t, v: s[key] }));
  const varies = (key: keyof LayerSample, tolerance: number) =>
    samples.some((s) => Math.abs(s[key] - samples[0][key]) > tolerance);

  const resizes = varies("scale", SCALE_TOLERANCE);
  const wipes = samples.some((s) => s.reveal < 1);
  const moves =
    resizes || wipes || varies("x", POSITION_TOLERANCE) || varies("y", POSITION_TOLERANCE);

  const maxScale = samples.reduce((m, s) => Math.max(m, s.scale), 0);
  const prescale = resizes ? Math.min(maxScale, MAX_PRESCALE) : samples[0].scale;
  const boxW = Math.max(2, Math.round((width * prescale) / 2) * 2);
  const boxH = Math.max(2, Math.round((height * prescale) / 2) * 2);
  const relativeScale = pointsToExpression(
    samples.map((s) => ({ t: s.t, v: s.scale / prescale })),
    SCALE_TOLERANCE
  );

  const speed = clip.type === "image" ? 1 : clip.speed;
  const chain: string[] = [
    `setpts=(PTS-STARTPTS)/${speed.toFixed(4)}+${sec(clip.start)}/TB`,
    `fps=${fps}`,
    `tpad=stop_mode=clone:stop_duration=${sec(visibleEnd - clipEnd + TAIL_PADDING)}`,
    `scale=${boxW}:${boxH}:force_original_aspect_ratio=decrease`,
  ];
  const colorFilter = buildFFmpegColorFilter(clip.color);
  if (colorFilter) chain.push(colorFilter);
  chain.push("format=rgba");

  // Opacity: colorchannelmixer takes no expressions, so sendcmd updates it per frame.
  const mixer = `colorchannelmixer@alpha${index}`;
  const commands: string[] = [];
  let lastAlpha = samples[0].alpha.toFixed(4);
  for (const s of samples) {
    const alpha = s.alpha.toFixed(4);
    if (alpha === lastAlpha) continue;
    commands.push(`${sec(Math.max(0, s.t - 0.5 / fps))} ${mixer} aa ${alpha};`);
    lastAlpha = alpha;
  }
  const commandFile =
    commands.length > 0
      ? { name: `alpha_${index}.txt`, content: commands.join("\n") + "\n" }
      : null;
  if (commandFile) chain.push(`sendcmd=f=${commandFile.name}`);
  chain.push(`${mixer}=aa=${samples[0].alpha.toFixed(4)}`);

  const offsetX = `${width}*${pointsToExpression(pick("x"), POSITION_TOLERANCE)}`;
  const offsetY = `${height}*${pointsToExpression(pick("y"), POSITION_TOLERANCE)}`;
  let overlayX = `(W-w)/2+${offsetX}`;
  const overlayY = `(H-h)/2+${offsetY}`;

  if (wipes) {
    // Wipe: put a transparent copy-sized area left of the picture and slide a
    // picture-sized window over both, so only the revealed left part is inside.
    const reveal = pointsToExpression(pick("reveal"), REVEAL_TOLERANCE);
    const wipeEnd = sec(clip.start + getTransitionLength(clip));
    const shown = (w: string) =>
      `if(lt(t,${wipeEnd}),clip((${width}*${reveal}-(${width}-${w})/2-${offsetX})/(${w}),0,1),1)`;
    chain.push(
      "pad=w=2*iw:h=ih:x=iw:y=0:color=black@0",
      `crop=w=iw/2:h=ih:x='floor(iw/2*${shown(`(iw/2*${relativeScale})`)})':y=0`
    );
    overlayX = `${overlayX}-w+floor(w*${shown("w")})`;
  }

  if (resizes) {
    // Even sizes keep the picture centered exactly while it grows or shrinks.
    const size = (dim: string) => `max(2,2*round(${dim}*${relativeScale}/2))`;
    chain.push(`scale=w='${size("iw")}':h='${size("ih")}':eval=frame`);
  }

  return {
    visibleDuration: visibleEnd - clip.start + TAIL_PADDING,
    moves,
    prepareFilter: chain.join(","),
    overlayOptions: `x='${overlayX}':y='${overlayY}':enable='gte(t,${sec(
      clip.start
    )})*lt(t,${sec(visibleEnd)})':eof_action=repeat`,
    commandFile,
  };
}
