import {
  AspectRatio,
  ColorAdjustments,
  FilterPresetId,
  TextPresetId,
  TextStyle,
  TimelineClip,
  TimelineSnapshot,
  Track,
} from "@/types/editor";
import { executeAiCommandWithCursors, ParsedCommandAction } from "@/lib/aiCommand";
import { FILTER_PRESETS, isDefaultColor } from "@/lib/filters";
import { generateId } from "@/lib/format";
import { evaluateClipTransform, KeyframePresetId } from "@/lib/keyframes";
import { capturePreviewFrame } from "@/lib/previewCapture";
import { createSfxAsset, SfxId } from "@/lib/sfx";
import { createStickerAsset, StickerId } from "@/lib/stickers";
import { useEditorStore } from "@/store/useEditorStore";

/**
 * Runs requests from cutflow-mcp (see mcp/server.mjs) against the open project.
 * Input shapes are validated by the server (mcp/schema.mjs); this file checks
 * what only the editor knows: ids, track types and locks.
 */

type EditInput = { action: string } & Record<string, unknown>;

interface PlannedEdit {
  label: string;
  category: ParsedCommandAction["category"];
  run: () => string | Promise<string>;
}

const store = () => useEditorStore.getState();
const seconds = (value: number) => `${Number(value.toFixed(2))}s`;

function getTrack(trackId: string): Track {
  const track = store().tracks.find((t) => t.id === trackId);
  if (!track) throw new Error(`No track with id ${trackId}`);
  return track;
}

function requireUnlocked(track: Track): void {
  if (track.locked) {
    throw new Error(`Track ${track.name} is locked. Only the user can unlock it.`);
  }
}

function getClip(clipId: string, types?: TimelineClip["type"][]): TimelineClip {
  const clip = store().clips.find((c) => c.id === clipId);
  if (!clip) throw new Error(`No clip with id ${clipId}`);
  if (types && !types.includes(clip.type)) {
    throw new Error(`"${clip.name}" is a ${clip.type} clip; this edit needs ${types.join(" or ")}`);
  }
  requireUnlocked(getTrack(clip.trackId));
  return clip;
}

function requireFreeTrack(type: Track["type"]): void {
  if (!store().tracks.some((t) => t.type === type && !t.locked)) {
    throw new Error(`Every ${type} track is locked. Only the user can unlock them.`);
  }
}

const describeClip = (clip: TimelineClip) =>
  `${clip.id} (${seconds(clip.start)} to ${seconds(clip.start + clip.duration)})`;

/** Runs an edit that adds clips and reports which ones appeared. */
function reportNewClips(run: () => void): string {
  const before = new Set(store().clips.map((c) => c.id));
  run();
  const added = store().clips.filter((c) => !before.has(c.id));
  if (added.length === 0) {
    throw new Error("Nothing was added. Is there an unlocked track of the right type?");
  }
  return `New clip${added.length > 1 ? "s" : ""}: ${added.map(describeClip).join(", ")}`;
}

const TEXT_STYLE_KEYS = [
  "x", "y", "fontSize", "align", "color", "strokeColor", "strokeWidth",
  "backgroundColor", "backgroundOpacity", "animation", "text",
] as const;

function pickDefined<K extends string>(edit: EditInput, keys: readonly K[]) {
  return Object.fromEntries(
    keys.filter((k) => edit[k] !== undefined).map((k) => [k, edit[k]])
  ) as Partial<Record<K, unknown>>;
}

function requireChanges(patch: object): void {
  if (Object.keys(patch).length === 0) throw new Error("No properties to change were given");
}

/* Each handler plans one edit. Checks belong in `run`, so that they see the
   result of the edits before it. */
const EDIT_HANDLERS: Record<string, (edit: EditInput) => PlannedEdit> = {
  set_aspect_ratio: ({ ratio }) => ({
    label: `Aspect Ratio → ${ratio}`,
    category: "layout",
    run: () => {
      store().setAspectRatio(ratio as AspectRatio);
      return `Canvas is now ${ratio}`;
    },
  }),

  add_clip: ({ assetId, trackId, start }) => ({
    label: "Add clip",
    category: "cut",
    run: () => {
      const asset = store().assets.find((a) => a.id === assetId);
      if (!asset) throw new Error(`No media with id ${assetId}`);
      if (trackId !== undefined) {
        const track = getTrack(trackId as string);
        requireUnlocked(track);
        if (track.type !== (asset.type === "audio" ? "audio" : "video")) {
          throw new Error(`${track.name} is a ${track.type} track and cannot hold ${asset.type}`);
        }
      }
      return reportNewClips(() =>
        store().addClipFromAsset(asset.id, trackId as string, start as number)
      );
    },
  }),

  move_clip: ({ clipId, start, trackId }) => ({
    label: "Move clip",
    category: "cut",
    run: () => {
      const clip = getClip(clipId as string);
      const target = getTrack((trackId as string) ?? clip.trackId);
      requireUnlocked(target);
      if (target.type !== getTrack(clip.trackId).type) {
        throw new Error(`${target.name} is a ${target.type} track and cannot hold ${clip.type}`);
      }
      store().moveClip(clip.id, target.id, (start as number) ?? clip.start);
      return `Moved ${describeClip(getClip(clip.id))} on ${target.name}`;
    },
  }),

  trim_clip: ({ clipId, start, end }) => ({
    label: "Trim clip",
    category: "cut",
    run: () => {
      const clip = getClip(clipId as string);
      if (start === undefined && end === undefined) throw new Error("Give start and/or end");
      const nextStart = (start as number) ?? clip.start;
      const nextEnd = (end as number) ?? clip.start + clip.duration;
      if (nextEnd - nextStart < 0.2) throw new Error("A clip must stay at least 0.2s long");
      if (end !== undefined) store().trimClipRight(clip.id, nextEnd - clip.start);
      if (start !== undefined) store().trimClipLeft(clip.id, nextStart);
      return `Trimmed to ${describeClip(getClip(clip.id))}`;
    },
  }),

  split_clip: ({ clipId, time }) => ({
    label: `Split at ${seconds(time as number)}`,
    category: "cut",
    run: () => {
      const clip = getClip(clipId as string);
      return reportNewClips(() => {
        if (!store().splitClipAtTime(clip.id, time as number)) {
          throw new Error(`${seconds(time as number)} is not inside ${describeClip(clip)}`);
        }
      });
    },
  }),

  delete_clip: ({ clipId, ripple }) => ({
    label: "Delete clip",
    category: "cut",
    run: () => {
      const clip = getClip(clipId as string);
      if (ripple) store().rippleDeleteClip(clip.id);
      else store().deleteClip(clip.id);
      return `Deleted "${clip.name}"${ripple ? " and closed the gap" : ""}`;
    },
  }),

  duplicate_clip: ({ clipId }) => ({
    label: "Duplicate clip",
    category: "cut",
    run: () => {
      const clip = getClip(clipId as string);
      return reportNewClips(() => store().duplicateClip(clip.id));
    },
  }),

  update_clip: (edit) => ({
    label: "Adjust clip",
    category: "motion",
    run: () => {
      const clip = getClip(edit.clipId as string);
      const given = pickDefined(edit, [
        "volume", "speed", "opacity", "scale", "x", "y",
        "fadeIn", "fadeOut", "transitionIn", "transitionDuration",
      ] as const);
      requireChanges(given);
      const isVisual = clip.type === "video" || clip.type === "image";
      if (!isVisual && ["x", "y", "transitionIn", "transitionDuration"].some((k) => k in given)) {
        throw new Error(
          `"${clip.name}" is a ${clip.type} clip; position and transitions need video or image` +
            (clip.type === "text" ? ". Use update_text to move text" : "")
        );
      }
      if (
        clip.keyframes.length > 0 &&
        ["x", "y", "scale", "opacity"].some((k) => k in given)
      ) {
        throw new Error(
          `"${clip.name}" has keyframes, which override position, scale and opacity. Use set_motion`
        );
      }
      const { x, y, ...rest } = given;
      store().updateClip(clip.id, {
        ...(rest as Partial<TimelineClip>),
        ...(x !== undefined ? { positionX: x as number } : {}),
        ...(y !== undefined ? { positionY: y as number } : {}),
      });
      return `Updated ${Object.keys(given).join(", ")} on ${describeClip(getClip(clip.id))}`;
    },
  }),

  set_color: (edit) => ({
    label: edit.preset ? `Filter → ${edit.preset}` : "Color grade",
    category: "fx",
    run: () => {
      const preset = FILTER_PRESETS.find((p) => p.id === (edit.preset as FilterPresetId));
      const patch = {
        ...preset?.values,
        ...pickDefined(edit, ["brightness", "contrast", "saturation", "hue"] as const),
      } as Partial<ColorAdjustments>;
      requireChanges(patch);
      const lockedTracks = new Set(store().tracks.filter((t) => t.locked).map((t) => t.id));
      const targets =
        edit.clipId !== undefined
          ? [getClip(edit.clipId as string, ["video", "image"])]
          : store().clips.filter(
              (c) => (c.type === "video" || c.type === "image") && !lockedTracks.has(c.trackId)
            );
      if (targets.length === 0) throw new Error("There are no video or image clips to color");
      for (const clip of targets) store().updateClipColor(clip.id, patch);
      return `Colored ${targets.length} clip${targets.length > 1 ? "s" : ""}`;
    },
  }),

  set_motion: ({ clipId, preset, keyframes }) => ({
    label: `Motion → ${preset ?? "custom"}`,
    category: "motion",
    run: () => {
      const clip = getClip(clipId as string, ["video", "image"]);
      if ((preset === undefined) === (keyframes === undefined)) {
        throw new Error("Give either preset or keyframes");
      }
      if (preset === "none") {
        store().clearKeyframes(clip.id);
        return `Removed motion from ${clip.id}`;
      }
      if (preset !== undefined) {
        store().applyKeyframePreset(clip.id, preset as KeyframePresetId);
        return `Applied ${preset} to ${clip.id}`;
      }
      const list = keyframes as Array<{ time: number } & Record<string, number>>;
      const late = list.find((k) => k.time > clip.duration);
      if (late) throw new Error(`Keyframe at ${late.time}s is past the clip's ${clip.duration}s`);
      const base = evaluateClipTransform({ ...clip, keyframes: [] }, 0);
      store().updateClip(clip.id, {
        keyframes: list
          .map(({ time, ...values }) => ({ ...base, ...values, time, id: generateId("kf") }))
          .sort((a, b) => a.time - b.time),
      });
      return `Set ${list.length} keyframes on ${clip.id}`;
    },
  }),

  add_text: (edit) => ({
    label: `Text "${String(edit.text).slice(0, 18)}"`,
    category: "caption",
    run: () =>
      reportNewClips(() =>
        store().addTextClip(
          edit.preset as TextPresetId | undefined,
          pickDefined(edit, TEXT_STYLE_KEYS) as Partial<TextStyle>,
          edit.start as number,
          edit.duration as number | undefined
        )
      ),
  }),

  update_text: (edit) => ({
    label: "Edit text",
    category: "caption",
    run: () => {
      const clip = getClip(edit.clipId as string, ["text"]);
      const patch = pickDefined(edit, TEXT_STYLE_KEYS);
      requireChanges(patch);
      store().updateTextStyle(clip.id, patch as Partial<TextStyle>);
      return `Updated ${Object.keys(patch).join(", ")} on ${clip.id}`;
    },
  }),

  add_captions: ({ captions }) => ({
    label: `Add ${(captions as unknown[]).length} captions`,
    category: "caption",
    run: () => {
      const cues = captions as Array<{ text: string; start: number; end: number }>;
      const bad = cues.find((c) => c.end <= c.start);
      if (bad) throw new Error(`Caption "${bad.text.slice(0, 30)}" ends before it starts`);
      return reportNewClips(() => store().importSrtCues(cues));
    },
  }),

  add_sfx: ({ sfx, start }) => ({
    label: `SFX → ${sfx}`,
    category: "sfx",
    run: async () => {
      requireFreeTrack("audio");
      const asset = await createSfxAsset(sfx as SfxId);
      return reportNewClips(() => {
        store().addAsset(asset);
        store().addVoiceoverClipFromAsset(asset.id, start as number);
      });
    },
  }),

  add_sticker: ({ sticker, start, scale }) => ({
    label: `Sticker → ${sticker}`,
    category: "sticker",
    run: async () => {
      requireFreeTrack("video");
      const { asset, defaultScale } = await createStickerAsset(sticker as StickerId);
      return reportNewClips(() => {
        store().addAsset(asset);
        store().addOverlayClipFromAsset(asset.id, {
          scale: (scale as number) ?? defaultScale,
          start: start as number,
        });
      });
    },
  }),

  remove_dead_air: ({ clipId }) => ({
    label: "Cut dead air",
    category: "cut",
    run: () => {
      const clip = getClip(clipId as string, ["video", "audio"]);
      const asset = store().assets.find((a) => a.id === clip.assetId);
      if (!asset?.waveformPeaks?.length) throw new Error(`"${clip.name}" has no readable sound`);
      const { segments, savedSeconds } = store().removeDeadAir(clip.id);
      return savedSeconds > 0
        ? `Removed ${seconds(savedSeconds)} of silence; the clip is now ${segments} clips`
        : "No silence worth cutting was found";
    },
  }),

  extract_audio: ({ clipId }) => ({
    label: "Extract audio",
    category: "sfx",
    run: () => {
      const clip = getClip(clipId as string, ["video"]);
      return reportNewClips(() => store().extractAudioFromClip(clip.id));
    },
  }),

  set_track: ({ trackId, muted, hidden }) => ({
    label: "Track settings",
    category: "layout",
    run: () => {
      const track = getTrack(trackId as string);
      requireUnlocked(track);
      if (muted !== undefined && muted !== track.muted) store().toggleTrackMute(track.id);
      if (hidden !== undefined && hidden !== track.hidden) store().toggleTrackHidden(track.id);
      const now = getTrack(track.id);
      return `${now.name}: ${now.muted ? "muted" : "not muted"}, ${now.hidden ? "hidden" : "visible"}`;
    },
  }),

  add_note: ({ time, text }) => ({
    label: "Review note",
    category: "layout",
    run: () => {
      const note = store().addReviewNote(time as number, text as string);
      if (!note) throw new Error("The note is empty");
      return `Added note ${note.id}`;
    },
  }),

  resolve_note: ({ noteId, resolved = true }) => ({
    label: resolved ? "Note done" : "Reopen note",
    category: "layout",
    run: () => {
      const note = store().reviewNotes.find((n) => n.id === noteId);
      if (!note) throw new Error(`No review note with id ${noteId}`);
      if (note.resolved !== resolved) store().toggleReviewNoteResolved(note.id);
      return `Note is ${resolved ? "resolved" : "open"}`;
    },
  }),
};

export const EDIT_ACTIONS = Object.keys(EDIT_HANDLERS);

/** Clips that overlap on one track, which is rarely intended. */
function findOverlaps(): string[] {
  const { tracks, clips } = store();
  return tracks.flatMap((track) => {
    const sorted = clips.filter((c) => c.trackId === track.id).sort((a, b) => a.start - b.start);
    return sorted.slice(1).flatMap((clip, i) =>
      sorted[i].start + sorted[i].duration > clip.start + 0.01
        ? [`${sorted[i].id} and ${clip.id} overlap on ${track.name}`]
        : []
    );
  });
}

/** History entry of the last AI edit; undo is only allowed while it is on top. */
let lastEditSnapshot: TimelineSnapshot | null = null;

async function editTimeline(edits: EditInput[]) {
  const before = store().getSnapshot();
  const { past, tracks, clips } = store();
  let failed = false;

  const actions = edits.map((edit, i): ParsedCommandAction => {
    const handler = EDIT_HANDLERS[edit.action];
    if (!handler) throw new Error(`Unknown edit action: ${edit.action}`);
    const { label, category, run } = handler(edit);
    return {
      id: `mcp_${i}`,
      label,
      category,
      run: async () => {
        if (failed) throw new Error("Skipped because an earlier edit failed");
        try {
          return await run();
        } catch (error) {
          failed = true;
          throw error;
        }
      },
    };
  });

  const { logs } = await executeAiCommandWithCursors(actions);

  // Store actions record history one by one (and some not at all): make it one step
  if (store().clips !== clips || store().tracks !== tracks) {
    useEditorStore.setState({ past: [...past, before].slice(-50), future: [] });
    lastEditSnapshot = before;
  }

  const overlaps = findOverlaps();
  return {
    ok: !failed,
    results: logs.map(({ ok, detail }, i) => ({ action: edits[i].action, ok, detail })),
    duration: store().getTotalDuration(),
    ...(overlaps.length > 0 ? { warnings: overlaps.slice(0, 10) } : {}),
  };
}

function undoLastEdit() {
  if (!lastEditSnapshot || store().past.at(-1) !== lastEditSnapshot) {
    throw new Error("The last change was not an AI edit, so it was left alone");
  }
  store().undo();
  lastEditSnapshot = null;
  return { ok: true, duration: store().getTotalDuration() };
}

function describeProject() {
  const s = store();
  return {
    name: s.projectName,
    aspectRatio: s.aspectRatio,
    duration: s.getTotalDuration(),
    playhead: s.currentTime,
    selectedClipId: s.selectedClipId,
    tracks: s.tracks.map((t) => ({
      id: t.id,
      name: t.name,
      type: t.type,
      ...(t.muted ? { muted: true } : {}),
      ...(t.hidden ? { hidden: true } : {}),
      ...(t.locked ? { locked: true } : {}),
      clips: s.clips
        .filter((c) => c.trackId === t.id)
        .sort((a, b) => a.start - b.start)
        .map(summarizeClip),
    })),
    media: s.assets.map((a) => ({
      id: a.id,
      name: a.name,
      type: a.type,
      ...(a.type !== "image" ? { duration: Number(a.duration.toFixed(3)) } : {}),
      ...(a.width ? { width: a.width, height: a.height } : {}),
      ...(a.type === "video" ? { hasAudio: Boolean(a.hasAudio) } : {}),
    })),
    reviewNotes: s.reviewNotes.map(({ id, time, text, resolved }) => ({ id, time, text, resolved })),
  };
}

function summarizeClip(clip: TimelineClip) {
  const optional: Array<[string, unknown, unknown]> = [
    ["sourceStart", clip.sourceStart, 0],
    ["speed", clip.speed, 1],
    ["volume", clip.volume, clip.type === "text" || clip.type === "image" ? clip.volume : 1],
    ["opacity", clip.opacity, 1],
    ["scale", clip.scale, 1],
    ["x", clip.positionX, 0],
    ["y", clip.positionY, 0],
    ["fadeIn", clip.fadeIn, 0],
    ["fadeOut", clip.fadeOut, 0],
    ["transitionIn", clip.transitionIn, "none"],
  ];
  const style = clip.textStyle;
  return {
    id: clip.id,
    type: clip.type,
    ...(style ? {} : { name: clip.name, assetId: clip.assetId }),
    start: clip.start,
    end: Number((clip.start + clip.duration).toFixed(3)),
    ...Object.fromEntries(optional.filter(([, v, d]) => v !== d).map(([k, v]) => [k, v])),
    ...(clip.transitionIn !== "none" ? { transitionDuration: clip.transitionDuration } : {}),
    ...(isDefaultColor(clip.color) ? {} : { color: clip.color }),
    ...(clip.keyframes.length > 0
      ? { keyframes: clip.keyframes.map(({ id: _id, ...k }) => k) }
      : {}),
    ...(style
      ? {
          text: style.text,
          x: style.x,
          y: style.y,
          fontSize: style.fontSize,
          align: style.align,
          color: style.color,
          animation: style.animation,
        }
      : {}),
  };
}

async function runRequest(method: string, params: Record<string, unknown>): Promise<unknown> {
  switch (method) {
    case "get_project":
      return describeProject();
    case "edit_timeline":
      return editTimeline(params.edits as EditInput[]);
    case "undo_last_edit":
      return undoLastEdit();
    case "view_frame":
      return capturePreviewFrame(params.time as number);
    default:
      throw new Error(`Unknown request: ${method}`);
  }
}

let queue: Promise<unknown> = Promise.resolve();

/** Handles one request at a time, so edits from several AI apps cannot interleave. */
export function handleMcpRequest(
  method: string,
  params: Record<string, unknown> = {}
): Promise<unknown> {
  const result = queue.then(() => runRequest(method, params));
  queue = result.catch(() => {});
  return result;
}
