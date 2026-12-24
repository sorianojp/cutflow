import { z } from "zod";

/** Ports the server tries in order. The editor looks for servers on all of them. */
export const PORTS = [4820, 4821, 4822, 4823, 4824];

const time = z.number().min(0).max(36000).describe("Timeline time in seconds");
const clipId = z.string().describe("Clip id from get_project");
const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/).describe("Color as #RRGGBB");

const textStyle = {
  x: z.number().min(0.05).max(0.95).optional().describe("Text anchor, 0 = left edge, 1 = right edge"),
  y: z.number().min(0.05).max(0.95).optional().describe("Text anchor, 0 = top edge, 1 = bottom edge"),
  fontSize: z.number().min(14).max(140).optional().describe("Pixels on a 720px tall canvas"),
  align: z.enum(["left", "center", "right"]).optional(),
  color: hexColor.optional(),
  strokeColor: hexColor.optional(),
  strokeWidth: z.number().min(0).max(14).optional(),
  backgroundColor: hexColor.optional(),
  backgroundOpacity: z.number().min(0).max(1).optional(),
  animation: z.enum(["none", "fade", "pop", "slide-up"]).optional(),
};

const offset = (axis) =>
  z.number().min(-0.75).max(0.75).optional()
    .describe(`Offset from canvas center as a fraction of canvas ${axis}; 0 = centered`);

const edit = (action, description, shape) =>
  z.object({ action: z.literal(action).describe(description), ...shape }).strict();

export const editSchema = z.discriminatedUnion("action", [
  edit("set_aspect_ratio", "Change the canvas shape", { ratio: z.enum(["16:9", "9:16", "1:1"]) }),
  edit("add_clip", "Place imported media on the timeline", {
    assetId: z.string().describe("Media id from get_project"),
    trackId: z.string().optional(),
    start: time.optional().describe("Defaults to the end of the track"),
  }),
  edit("move_clip", "Move a clip in time and/or to another track of the same type", {
    clipId,
    start: time.optional(),
    trackId: z.string().optional(),
  }),
  edit("trim_clip", "Cut the beginning and/or end of a clip; the rest stays in place", {
    clipId,
    start: time.optional().describe("New timeline start"),
    end: time.optional().describe("New timeline end"),
  }),
  edit("split_clip", "Cut a clip in two", { clipId, time }),
  edit("delete_clip", "Remove a clip from the timeline", {
    clipId,
    ripple: z.boolean().optional().describe("Also close the gap on that track"),
  }),
  edit("duplicate_clip", "Copy a clip and place the copy right after it", { clipId }),
  edit("update_clip", "Change clip properties; only the given ones change", {
    clipId,
    volume: z.number().min(0).max(2).optional(),
    speed: z.number().min(0.25).max(4).optional(),
    opacity: z.number().min(0).max(1).optional(),
    scale: z.number().min(0.2).max(3).optional().describe("1 = fits the canvas"),
    x: offset("width"),
    y: offset("height"),
    fadeIn: z.number().min(0).max(4).optional(),
    fadeOut: z.number().min(0).max(4).optional(),
    transitionIn: z.enum(["none", "crossfade", "slide-left", "wipe-right", "zoom-in"]).optional()
      .describe("Transition from the previous clip on the same track"),
    transitionDuration: z.number().min(0.15).max(2).optional(),
  }),
  edit("set_color", "Color look and/or adjustments for video and image clips", {
    clipId: clipId.optional().describe("Leave out to change every unlocked video and image clip"),
    preset: z.enum(["none", "cinematic", "vivid", "warm", "cool", "noir", "vintage"]).optional(),
    brightness: z.number().min(0.5).max(1.5).optional(),
    contrast: z.number().min(0.5).max(1.5).optional(),
    saturation: z.number().min(0).max(2).optional(),
    hue: z.number().min(-45).max(45).optional(),
  }),
  edit("set_motion", "Animate a video or image clip; replaces its keyframes", {
    clipId,
    preset: z.enum(["none", "zoom-in", "zoom-out", "punch-in", "pop-in", "pan-right"]).optional(),
    keyframes: z.array(z.object({
      time: z.number().min(0).describe("Seconds from the start of the clip"),
      x: offset("width"),
      y: offset("height"),
      scale: z.number().min(0.2).max(3).optional(),
      opacity: z.number().min(0).max(1).optional(),
    }).strict()).min(1).max(50).optional().describe("Custom motion, at least 0.1s apart"),
  }),
  edit("add_text", "Add a text clip", {
    text: z.string().min(1).max(500),
    preset: z.enum(["caption", "title", "bold-hook", "lower-third"]).optional(),
    start: time,
    duration: z.number().min(0.2).max(300).optional().describe("Default 3"),
    ...textStyle,
  }),
  edit("update_text", "Change the words or style of a text clip", {
    clipId,
    text: z.string().min(1).max(500).optional(),
    ...textStyle,
  }),
  edit("add_captions", "Add many timed captions at once", {
    captions: z.array(z.object({
      text: z.string().min(1).max(500),
      start: time,
      end: time,
    }).strict()).min(1).max(500),
  }),
  edit("add_sfx", "Add a built-in sound effect", {
    sfx: z.enum(["whoosh", "pop", "click", "ding", "riser"]),
    start: time,
  }),
  edit("add_sticker", "Add a built-in sticker on the top video track", {
    sticker: z.enum([
      "subscribe", "follow", "arrow", "highlight-box",
      "rec-live", "new-badge", "star", "speech-bubble",
    ]),
    start: time,
    scale: z.number().min(0.2).max(3).optional(),
  }),
  edit("remove_dead_air", "Cut silent parts out of a clip and close the gaps", { clipId }),
  edit("extract_audio", "Move a video clip's sound to its own audio clip", { clipId }),
  edit("set_track", "Mute or hide a track", {
    trackId: z.string(),
    muted: z.boolean().optional(),
    hidden: z.boolean().optional(),
  }),
  edit("add_note", "Leave a review note for the user", { time, text: z.string().min(1).max(1000) }),
  edit("resolve_note", "Mark a review note as done, or reopen it", {
    noteId: z.string(),
    resolved: z.boolean().optional().describe("Default true"),
  }),
]);

export const editsShape = { edits: z.array(editSchema).min(1).max(50) };
