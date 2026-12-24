import { create } from "zustand";
import {
  AiBannerState,
  AiCursorState,
  AspectRatio,
  BrandKit,
  ColorAdjustments,
  FilterPresetId,
  MediaAsset,
  MediaType,
  ReviewNote,
  TextPresetId,
  TextStyle,
  TimelineClip,
  TimelineSnapshot,
  Track,
  TrackType,
  TransformKeyframe,
} from "@/types/editor";
import { clamp, generateId } from "@/lib/format";
import { TEXT_PRESETS } from "@/lib/textRenderer";
import { DEFAULT_COLOR_ADJUSTMENTS, FILTER_PRESETS } from "@/lib/filters";
import {
  buildKeyframePreset,
  evaluateClipTransform,
  findKeyframeNearTime,
  KeyframePresetId,
} from "@/lib/keyframes";
import { detectActiveSpeechSegments } from "@/lib/deadAir";
import { DEFAULT_BRAND_KIT, saveBrandKitToStorage } from "@/lib/brandKit";
import { SrtCue } from "@/lib/srt";

const MIN_CLIP_DURATION = 0.2;
const MAX_HISTORY = 50;

const INITIAL_TRACKS: Track[] = [
  { id: "track_t1", name: "T1", type: "text", muted: false, hidden: false, locked: false },
  { id: "track_v2", name: "V2", type: "video", muted: false, hidden: false, locked: false },
  { id: "track_v1", name: "V1", type: "video", muted: false, hidden: false, locked: false },
  { id: "track_a1", name: "A1", type: "audio", muted: false, hidden: false, locked: false },
  { id: "track_a2", name: "A2", type: "audio", muted: false, hidden: false, locked: false },
];

function cloneSnapshot(tracks: Track[], clips: TimelineClip[]): TimelineSnapshot {
  return {
    tracks: tracks.map((t) => ({ ...t })),
    clips: clips.map((c) => ({
      ...c,
      color: { ...c.color },
      keyframes: c.keyframes.map((k) => ({ ...k })),
      textStyle: c.textStyle ? { ...c.textStyle } : undefined,
    })),
  };
}

function isMediaCompatibleWithTrack(mediaType: MediaType, trackType: TrackType): boolean {
  if (trackType === "text") return mediaType === "text";
  if (trackType === "audio") return mediaType === "audio";
  return mediaType === "video" || mediaType === "image";
}

export interface EditorState {
  projectId: string;
  projectName: string;
  aspectRatio: AspectRatio;
  assets: MediaAsset[];
  tracks: Track[];
  clips: TimelineClip[];
  reviewNotes: ReviewNote[];
  brandKit: BrandKit;
  aiCursors: AiCursorState[];
  aiBanner: AiBannerState | null;
  selectedClipId: string | null;
  currentTime: number;
  isPlaying: boolean;
  isLooping: boolean;
  zoom: number; // pixels per second
  snapEnabled: boolean;
  past: TimelineSnapshot[];
  future: TimelineSnapshot[];

  setProjectName: (name: string) => void;
  setAspectRatio: (ratio: AspectRatio) => void;
  addAsset: (asset: MediaAsset) => void;
  removeAsset: (assetId: string) => void;

  addTrack: (type: TrackType) => void;
  removeTrack: (trackId: string) => void;
  toggleTrackMute: (trackId: string) => void;
  toggleTrackHidden: (trackId: string) => void;
  toggleTrackLock: (trackId: string) => void;

  addClipFromAsset: (assetId: string, trackId?: string, start?: number) => TimelineClip | null;
  addOverlayClipFromAsset: (
    assetId: string,
    options?: { scale?: number; fadeIn?: number; fadeOut?: number; start?: number }
  ) => TimelineClip | null;
  addVoiceoverClipFromAsset: (assetId: string, start: number) => TimelineClip | null;
  addTextClip: (
    preset?: TextPresetId,
    overrides?: Partial<TextStyle>,
    start?: number,
    duration?: number,
    trackId?: string
  ) => TimelineClip | null;
  addCaptionLines: (lines: string[], durationPerLine?: number) => number;
  importSrtCues: (cues: SrtCue[]) => number;
  updateClip: (
    clipId: string,
    patch: Partial<TimelineClip>,
    recordHistory?: boolean
  ) => void;
  updateTextStyle: (
    clipId: string,
    patch: Partial<TextStyle>,
    recordHistory?: boolean
  ) => void;
  updateClipColor: (
    clipId: string,
    patch: Partial<ColorAdjustments>,
    recordHistory?: boolean
  ) => void;
  applyFilterPreset: (clipId: string, presetId: FilterPresetId) => void;
  applyFilterPresetToAllVideo: (presetId: FilterPresetId) => void;
  upsertKeyframe: (
    clipId: string,
    localTime: number,
    values?: Partial<{ x: number; y: number; scale: number; opacity: number }>,
    recordHistory?: boolean
  ) => TransformKeyframe | null;
  deleteKeyframe: (clipId: string, keyframeId: string) => void;
  clearKeyframes: (clipId: string) => void;
  applyKeyframePreset: (clipId: string, presetId: KeyframePresetId) => void;
  applyCaptionPositionToAll: (clipId: string) => number;
  applyCaptionStyleToAll: (clipId: string) => number;
  removeDeadAir: (
    clipId: string,
    threshold?: number
  ) => { segments: number; savedSeconds: number };
  addReviewNote: (time: number, text: string) => ReviewNote | null;
  toggleReviewNoteResolved: (noteId: string) => void;
  deleteReviewNote: (noteId: string) => void;
  clearReviewNotes: () => void;
  setBrandKit: (kit: BrandKit) => void;
  updateBrandKit: (patch: Partial<BrandKit>) => void;
  applyBrandKitToCaptions: () => number;
  setAiCursors: (cursors: AiCursorState[]) => void;
  setAiBanner: (banner: AiBannerState | null) => void;
  moveClip: (clipId: string, targetTrackId: string, newStart: number) => void;
  trimClipLeft: (clipId: string, newStart: number) => void;
  trimClipRight: (clipId: string, newDuration: number) => void;
  splitClipAtTime: (clipId: string, time: number) => boolean;
  splitAtPlayhead: () => boolean;
  deleteClip: (clipId: string) => void;
  rippleDeleteClip: (clipId: string) => void;
  duplicateClip: (clipId: string) => void;
  extractAudioFromClip: (clipId: string) => TimelineClip | null;

  selectClip: (clipId: string | null) => void;
  setCurrentTime: (time: number) => void;
  setIsPlaying: (playing: boolean) => void;
  togglePlaying: () => void;
  toggleLooping: () => void;
  setZoom: (zoom: number) => void;
  setSnapEnabled: (enabled: boolean) => void;

  getTotalDuration: () => number;
  getSnapshot: () => TimelineSnapshot;
  commitHistory: (beforeSnapshot: TimelineSnapshot) => void;
  hydrateProject: (data: {
    projectId?: string;
    projectName: string;
    aspectRatio: AspectRatio;
    assets: MediaAsset[];
    tracks: Track[];
    clips: TimelineClip[];
    reviewNotes?: ReviewNote[];
  }) => void;
  resetProject: (newProjectId?: string) => void;
  undo: () => void;
  redo: () => void;
}

export const useEditorStore = create<EditorState>((set, get) => {
  const pushHistory = () => {
    const { tracks, clips, past } = get();
    const nextPast = [...past, cloneSnapshot(tracks, clips)].slice(-MAX_HISTORY);
    return { past: nextPast, future: [] as TimelineSnapshot[] };
  };

  return {
    projectId: generateId("proj"),
    projectName: "Untitled Project",
    aspectRatio: "16:9",
    assets: [],
    tracks: INITIAL_TRACKS,
    clips: [],
    reviewNotes: [],
    brandKit: { ...DEFAULT_BRAND_KIT },
    aiCursors: [],
    aiBanner: null,
    selectedClipId: null,
    currentTime: 0,
    isPlaying: false,
    isLooping: false,
    zoom: 80,
    snapEnabled: true,
    past: [],
    future: [],

    setProjectName: (projectName) => set({ projectName }),
    setAspectRatio: (aspectRatio) => set({ aspectRatio }),

    addAsset: (asset) =>
      set((state) => ({
        assets: [...state.assets, asset],
      })),

    removeAsset: (assetId) =>
      set((state) => {
        const asset = state.assets.find((a) => a.id === assetId);
        if (asset?.url.startsWith("blob:")) {
          URL.revokeObjectURL(asset.url);
        }
        const remainingClips = state.clips.filter((c) => c.assetId !== assetId);
        const historyUpdate =
          remainingClips.length !== state.clips.length ? pushHistory() : {};
        return {
          ...historyUpdate,
          assets: state.assets.filter((a) => a.id !== assetId),
          clips: remainingClips,
          selectedClipId:
            state.selectedClipId &&
            !remainingClips.some((c) => c.id === state.selectedClipId)
              ? null
              : state.selectedClipId,
        };
      }),

    addTrack: (type) =>
      set((state) => {
        const history = pushHistory();
        const sameTypeCount = state.tracks.filter((t) => t.type === type).length;
        const prefix = type === "text" ? "T" : type === "video" ? "V" : "A";
        const newTrack: Track = {
          id: generateId("track"),
          name: `${prefix}${sameTypeCount + 1}`,
          type,
          muted: false,
          hidden: false,
          locked: false,
        };

        if (type === "text") {
          return { ...history, tracks: [newTrack, ...state.tracks] };
        }
        if (type === "video") {
          const firstVideoIdx = state.tracks.findIndex((t) => t.type === "video");
          if (firstVideoIdx === -1) {
            return { ...history, tracks: [...state.tracks, newTrack] };
          }
          const next = [...state.tracks];
          next.splice(firstVideoIdx, 0, newTrack);
          return { ...history, tracks: next };
        }
        return { ...history, tracks: [...state.tracks, newTrack] };
      }),

    removeTrack: (trackId) =>
      set((state) => {
        const track = state.tracks.find((t) => t.id === trackId);
        if (!track) return state;
        const sameType = state.tracks.filter((t) => t.type === track.type);
        if (sameType.length <= 1) return state;
        const history = pushHistory();
        const remainingClips = state.clips.filter((c) => c.trackId !== trackId);
        return {
          ...history,
          tracks: state.tracks.filter((t) => t.id !== trackId),
          clips: remainingClips,
          selectedClipId:
            state.selectedClipId &&
            !remainingClips.some((c) => c.id === state.selectedClipId)
              ? null
              : state.selectedClipId,
        };
      }),

    toggleTrackMute: (trackId) =>
      set((state) => ({
        tracks: state.tracks.map((t) =>
          t.id === trackId ? { ...t, muted: !t.muted } : t
        ),
      })),

    toggleTrackHidden: (trackId) =>
      set((state) => ({
        tracks: state.tracks.map((t) =>
          t.id === trackId ? { ...t, hidden: !t.hidden } : t
        ),
      })),

    toggleTrackLock: (trackId) =>
      set((state) => ({
        tracks: state.tracks.map((t) =>
          t.id === trackId ? { ...t, locked: !t.locked } : t
        ),
      })),

    addClipFromAsset: (assetId, trackId, start) => {
      const state = get();
      const asset = state.assets.find((a) => a.id === assetId);
      if (!asset) return null;

      let targetTrack = trackId
        ? state.tracks.find((t) => t.id === trackId)
        : undefined;

      if (!targetTrack || !isMediaCompatibleWithTrack(asset.type, targetTrack.type)) {
        const compatibleTracks = state.tracks.filter(
          (t) => isMediaCompatibleWithTrack(asset.type, t.type) && !t.locked
        );
        targetTrack =
          asset.type === "audio"
            ? compatibleTracks[0]
            : compatibleTracks[compatibleTracks.length - 1];
      }

      if (!targetTrack || targetTrack.locked) return null;

      let clipStart = start;
      if (clipStart === undefined) {
        const trackClips = state.clips.filter((c) => c.trackId === targetTrack!.id);
        clipStart = trackClips.reduce(
          (maxEnd, c) => Math.max(maxEnd, c.start + c.duration),
          0
        );
      }

      const clip: TimelineClip = {
        id: generateId("clip"),
        assetId: asset.id,
        trackId: targetTrack.id,
        name: asset.name,
        type: asset.type,
        start: Math.max(0, Number(clipStart.toFixed(3))),
        duration: Math.max(MIN_CLIP_DURATION, Number(asset.duration.toFixed(3))),
        sourceStart: 0,
        sourceDuration: asset.type === "image" ? 300 : asset.duration,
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
        color: { ...DEFAULT_COLOR_ADJUSTMENTS },
      };

      const history = pushHistory();
      set({
        ...history,
        clips: [...state.clips, clip],
        selectedClipId: clip.id,
      });
      return clip;
    },

    addOverlayClipFromAsset: (assetId, options) => {
      const state = get();
      const asset = state.assets.find((a) => a.id === assetId);
      if (!asset || (asset.type !== "image" && asset.type !== "video")) return null;

      // Prefer top-most unlocked video track (e.g. V2) so overlays sit above main footage
      const topVideoTrack = state.tracks.find(
        (t) => t.type === "video" && !t.locked
      );
      if (!topVideoTrack) return null;

      const clipStart = options?.start !== undefined ? options.start : state.currentTime;
      const clip: TimelineClip = {
        id: generateId("clip"),
        assetId: asset.id,
        trackId: topVideoTrack.id,
        name: asset.name,
        type: asset.type,
        start: Math.max(0, Number(clipStart.toFixed(3))),
        duration: Math.max(MIN_CLIP_DURATION, Number(asset.duration.toFixed(3))),
        sourceStart: 0,
        sourceDuration: asset.type === "image" ? 300 : asset.duration,
        volume: 1,
        opacity: 1,
        speed: 1,
        scale: clamp(options?.scale ?? 0.4, 0.2, 3),
        positionX: 0,
        positionY: 0,
        keyframes: [],
        transitionIn: "none",
        transitionDuration: 0.5,
        fadeIn: clamp(options?.fadeIn ?? 0.2, 0, 1.5),
        fadeOut: clamp(options?.fadeOut ?? 0.2, 0, 1.5),
        color: { ...DEFAULT_COLOR_ADJUSTMENTS },
      };

      const history = pushHistory();
      set({
        ...history,
        clips: [...state.clips, clip],
        selectedClipId: clip.id,
      });
      return clip;
    },

    addVoiceoverClipFromAsset: (assetId, start) => {
      const state = get();
      const asset = state.assets.find((a) => a.id === assetId);
      if (!asset || asset.type !== "audio") return null;

      const unlockedAudioTracks = state.tracks.filter(
        (t) => t.type === "audio" && !t.locked
      );
      if (unlockedAudioTracks.length === 0) return null;

      const clipStart = Math.max(0, Number(start.toFixed(3)));
      const clipDuration = Math.max(MIN_CLIP_DURATION, Number(asset.duration.toFixed(3)));
      const clipEnd = clipStart + clipDuration;

      // Pick first unlocked audio track without an overlapping clip at [clipStart, clipEnd]
      const freeTrack =
        unlockedAudioTracks.find((track) => {
          const trackClips = state.clips.filter((c) => c.trackId === track.id);
          return !trackClips.some(
            (c) => c.start < clipEnd && c.start + c.duration > clipStart
          );
        }) ?? unlockedAudioTracks[unlockedAudioTracks.length - 1];

      const clip: TimelineClip = {
        id: generateId("clip"),
        assetId: asset.id,
        trackId: freeTrack.id,
        name: asset.name,
        type: "audio",
        start: clipStart,
        duration: clipDuration,
        sourceStart: 0,
        sourceDuration: clipDuration,
        volume: 1.15,
        opacity: 1,
        speed: 1,
        scale: 1,
        positionX: 0,
        positionY: 0,
        keyframes: [],
        transitionIn: "none",
        transitionDuration: 0.5,
        fadeIn: 0.05,
        fadeOut: 0.1,
        color: { ...DEFAULT_COLOR_ADJUSTMENTS },
      };

      const history = pushHistory();
      set({
        ...history,
        clips: [...state.clips, clip],
        selectedClipId: clip.id,
      });
      return clip;
    },

    addTextClip: (preset = "caption", overrides, start, duration = 3, trackId) => {
      const state = get();
      let targetTrack = trackId
        ? state.tracks.find((t) => t.id === trackId && t.type === "text")
        : undefined;

      if (!targetTrack) {
        targetTrack = state.tracks.find((t) => t.type === "text" && !t.locked);
      }
      if (!targetTrack || targetTrack.locked) return null;

      const baseStyle = TEXT_PRESETS[preset].style;
      const mergedStyle: TextStyle = { ...baseStyle, ...overrides };
      const clipStart = start !== undefined ? start : state.currentTime;

      const clip: TimelineClip = {
        id: generateId("clip"),
        assetId: "text_virtual",
        trackId: targetTrack.id,
        name: mergedStyle.text.slice(0, 28) || "Text",
        type: "text",
        start: Math.max(0, Number(clipStart.toFixed(3))),
        duration: Math.max(MIN_CLIP_DURATION, Number(duration.toFixed(3))),
        sourceStart: 0,
        sourceDuration: 300,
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
        color: { ...DEFAULT_COLOR_ADJUSTMENTS },
        textStyle: mergedStyle,
      };

      const history = pushHistory();
      set({
        ...history,
        clips: [...state.clips, clip],
        selectedClipId: clip.id,
      });
      return clip;
    },

    addCaptionLines: (lines, durationPerLine = 2.5) => {
      const cleaned = lines.map((l) => l.trim()).filter(Boolean);
      if (cleaned.length === 0) return 0;

      const state = get();
      const targetTrack = state.tracks.find((t) => t.type === "text" && !t.locked);
      if (!targetTrack) return 0;

      const trackClips = state.clips.filter((c) => c.trackId === targetTrack.id);
      let cursor =
        trackClips.length > 0
          ? trackClips.reduce((m, c) => Math.max(m, c.start + c.duration), 0)
          : state.currentTime;

      const newClips: TimelineClip[] = cleaned.map((line) => {
        const style: TextStyle = {
          ...TEXT_PRESETS.caption.style,
          text: line,
        };
        const clip: TimelineClip = {
          id: generateId("clip"),
          assetId: "text_virtual",
          trackId: targetTrack.id,
          name: line.slice(0, 28),
          type: "text",
          start: Number(cursor.toFixed(3)),
          duration: Number(Math.max(MIN_CLIP_DURATION, durationPerLine).toFixed(3)),
          sourceStart: 0,
          sourceDuration: 300,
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
          color: { ...DEFAULT_COLOR_ADJUSTMENTS },
          textStyle: style,
        };
        cursor += durationPerLine;
        return clip;
      });

      const history = pushHistory();
      set({
        ...history,
        clips: [...state.clips, ...newClips],
        selectedClipId: newClips[0].id,
      });
      return newClips.length;
    },

    importSrtCues: (cues) => {
      if (cues.length === 0) return 0;
      const state = get();
      const targetTrack = state.tracks.find((t) => t.type === "text" && !t.locked);
      if (!targetTrack) return 0;

      const newClips: TimelineClip[] = cues
        .filter((cue) => cue.text.trim().length > 0 && cue.end > cue.start)
        .map((cue) => {
          const text = cue.text.trim();
          const duration = Math.max(MIN_CLIP_DURATION, cue.end - cue.start);
          const style: TextStyle = {
            ...TEXT_PRESETS.caption.style,
            text,
          };
          return {
            id: generateId("clip"),
            assetId: "text_virtual",
            trackId: targetTrack.id,
            name: text.slice(0, 28),
            type: "text",
            start: Math.max(0, Number(cue.start.toFixed(3))),
            duration: Number(duration.toFixed(3)),
            sourceStart: 0,
            sourceDuration: 300,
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
            color: { ...DEFAULT_COLOR_ADJUSTMENTS },
            textStyle: style,
          };
        });

      if (newClips.length === 0) return 0;
      const history = pushHistory();
      set({
        ...history,
        clips: [...state.clips, ...newClips],
        selectedClipId: newClips[0].id,
      });
      return newClips.length;
    },

    updateClip: (clipId, patch, recordHistory = true) =>
      set((state) => {
        const clip = state.clips.find((c) => c.id === clipId);
        if (!clip) return state;
        const track = state.tracks.find((t) => t.id === clip.trackId);
        if (track?.locked) return state;

        const history = recordHistory ? pushHistory() : {};
        return {
          ...history,
          clips: state.clips.map((c) => {
            if (c.id !== clipId) return c;
            const isStatic = c.type === "image" || c.type === "text";
            const nextSpeed =
              patch.speed !== undefined ? clamp(patch.speed, 0.25, 4) : c.speed;
            let nextDuration =
              patch.duration !== undefined
                ? Math.max(MIN_CLIP_DURATION, patch.duration)
                : c.duration;
            if (patch.speed !== undefined && patch.duration === undefined && !isStatic) {
              const sourceSpan = c.duration * c.speed;
              nextDuration = Math.max(MIN_CLIP_DURATION, sourceSpan / nextSpeed);
            }
            const maxAvailable = isStatic
              ? 300
              : Math.max(
                  MIN_CLIP_DURATION,
                  (c.sourceDuration - (patch.sourceStart ?? c.sourceStart)) / nextSpeed
                );

            return {
              ...c,
              ...patch,
              start: Math.max(0, patch.start ?? c.start),
              speed: nextSpeed,
              duration: Number(clamp(nextDuration, MIN_CLIP_DURATION, maxAvailable).toFixed(3)),
              volume: clamp(patch.volume ?? c.volume, 0, 2),
              opacity: clamp(patch.opacity ?? c.opacity, 0, 1),
              scale: clamp(patch.scale ?? c.scale, 0.2, 3),
              positionX: clamp(patch.positionX ?? c.positionX, -0.75, 0.75),
              positionY: clamp(patch.positionY ?? c.positionY, -0.75, 0.75),
              transitionIn: patch.transitionIn ?? c.transitionIn ?? "none",
              transitionDuration: clamp(
                patch.transitionDuration ?? c.transitionDuration ?? 0.5,
                0.15,
                Math.min(2, nextDuration / 2)
              ),
              fadeIn: clamp(patch.fadeIn ?? c.fadeIn, 0, Math.min(4, nextDuration / 2)),
              fadeOut: clamp(patch.fadeOut ?? c.fadeOut, 0, Math.min(4, nextDuration / 2)),
            };
          }),
        };
      }),

    updateTextStyle: (clipId, patch, recordHistory = true) =>
      set((state) => {
        const clip = state.clips.find((c) => c.id === clipId);
        if (!clip || clip.type !== "text" || !clip.textStyle) return state;
        const track = state.tracks.find((t) => t.id === clip.trackId);
        if (track?.locked) return state;

        const history = recordHistory ? pushHistory() : {};
        return {
          ...history,
          clips: state.clips.map((c) => {
            if (c.id !== clipId || !c.textStyle) return c;
            const nextStyle: TextStyle = {
              ...c.textStyle,
              ...patch,
              x: clamp(patch.x ?? c.textStyle.x, 0.05, 0.95),
              y: clamp(patch.y ?? c.textStyle.y, 0.05, 0.95),
              fontSize: clamp(patch.fontSize ?? c.textStyle.fontSize, 14, 140),
              strokeWidth: clamp(patch.strokeWidth ?? c.textStyle.strokeWidth, 0, 14),
              backgroundOpacity: clamp(
                patch.backgroundOpacity ?? c.textStyle.backgroundOpacity,
                0,
                1
              ),
            };
            return {
              ...c,
              name: nextStyle.text.trim().slice(0, 28) || "Text",
              textStyle: nextStyle,
            };
          }),
        };
      }),

    updateClipColor: (clipId, patch, recordHistory = true) =>
      set((state) => {
        const clip = state.clips.find((c) => c.id === clipId);
        if (!clip || (clip.type !== "video" && clip.type !== "image")) return state;
        const track = state.tracks.find((t) => t.id === clip.trackId);
        if (track?.locked) return state;

        const history = recordHistory ? pushHistory() : {};
        return {
          ...history,
          clips: state.clips.map((c) => {
            if (c.id !== clipId) return c;
            return {
              ...c,
              color: {
                ...c.color,
                ...patch,
                brightness: clamp(patch.brightness ?? c.color.brightness, 0.5, 1.5),
                contrast: clamp(patch.contrast ?? c.color.contrast, 0.5, 1.5),
                saturation: clamp(patch.saturation ?? c.color.saturation, 0, 2),
                hue: clamp(patch.hue ?? c.color.hue, -45, 45),
              },
            };
          }),
        };
      }),

    applyFilterPreset: (clipId, presetId) => {
      const preset = FILTER_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      get().updateClipColor(clipId, { ...preset.values }, true);
    },

    applyFilterPresetToAllVideo: (presetId) => {
      const preset = FILTER_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      set((state) => {
        const history = pushHistory();
        return {
          ...history,
          clips: state.clips.map((c) => {
            if (c.type !== "video" && c.type !== "image") return c;
            const track = state.tracks.find((t) => t.id === c.trackId);
            if (track?.locked) return c;
            return { ...c, color: { ...preset.values } };
          }),
        };
      });
    },

    upsertKeyframe: (clipId, localTime, values, recordHistory = true) => {
      const state = get();
      const clip = state.clips.find((c) => c.id === clipId);
      if (!clip || (clip.type !== "video" && clip.type !== "image")) return null;
      const track = state.tracks.find((t) => t.id === clip.trackId);
      if (track?.locked) return null;

      const clampedTime = Number(clamp(localTime, 0, clip.duration).toFixed(3));
      const existing = findKeyframeNearTime(clip.keyframes, clampedTime, 0.08);
      const currentEval = evaluateClipTransform(clip, clampedTime);

      const nextKf: TransformKeyframe = {
        id: existing ? existing.id : generateId("kf"),
        time: existing ? existing.time : clampedTime,
        x: Number(clamp(values?.x ?? currentEval.x, -0.75, 0.75).toFixed(3)),
        y: Number(clamp(values?.y ?? currentEval.y, -0.75, 0.75).toFixed(3)),
        scale: Number(clamp(values?.scale ?? currentEval.scale, 0.2, 3).toFixed(3)),
        opacity: Number(clamp(values?.opacity ?? currentEval.opacity, 0, 1).toFixed(3)),
      };

      const nextList = existing
        ? clip.keyframes.map((k) => (k.id === existing.id ? nextKf : k))
        : [...clip.keyframes, nextKf].sort((a, b) => a.time - b.time);

      const history = recordHistory ? pushHistory() : {};
      set({
        ...history,
        clips: state.clips.map((c) =>
          c.id === clipId ? { ...c, keyframes: nextList } : c
        ),
      });
      return nextKf;
    },

    deleteKeyframe: (clipId, keyframeId) =>
      set((state) => {
        const clip = state.clips.find((c) => c.id === clipId);
        if (!clip) return state;
        const track = state.tracks.find((t) => t.id === clip.trackId);
        if (track?.locked) return state;
        const history = pushHistory();
        return {
          ...history,
          clips: state.clips.map((c) =>
            c.id === clipId
              ? { ...c, keyframes: c.keyframes.filter((k) => k.id !== keyframeId) }
              : c
          ),
        };
      }),

    clearKeyframes: (clipId) =>
      set((state) => {
        const clip = state.clips.find((c) => c.id === clipId);
        if (!clip) return state;
        const track = state.tracks.find((t) => t.id === clip.trackId);
        if (track?.locked) return state;
        const history = pushHistory();
        return {
          ...history,
          clips: state.clips.map((c) =>
            c.id === clipId ? { ...c, keyframes: [] } : c
          ),
        };
      }),

    applyKeyframePreset: (clipId, presetId) =>
      set((state) => {
        const clip = state.clips.find((c) => c.id === clipId);
        if (!clip || (clip.type !== "video" && clip.type !== "image")) return state;
        const track = state.tracks.find((t) => t.id === clip.trackId);
        if (track?.locked) return state;

        const presetFrames = buildKeyframePreset(
          presetId,
          clip.duration,
          clip.scale,
          clip.positionX,
          clip.positionY
        ).map((kf) => ({ ...kf, id: generateId("kf") }));

        const history = pushHistory();
        return {
          ...history,
          clips: state.clips.map((c) =>
            c.id === clipId ? { ...c, keyframes: presetFrames } : c
          ),
        };
      }),

    applyCaptionPositionToAll: (clipId) => {
      const state = get();
      const source = state.clips.find((c) => c.id === clipId);
      if (!source || source.type !== "text" || !source.textStyle) return 0;

      const { x, y, align } = source.textStyle;
      let count = 0;
      const nextClips = state.clips.map((c) => {
        if (c.type !== "text" || !c.textStyle) return c;
        const track = state.tracks.find((t) => t.id === c.trackId);
        if (track?.locked) return c;
        count++;
        return { ...c, textStyle: { ...c.textStyle, x, y, align } };
      });

      if (count <= 1) return count;
      const history = pushHistory();
      set({ ...history, clips: nextClips });
      return count;
    },

    applyCaptionStyleToAll: (clipId) => {
      const state = get();
      const source = state.clips.find((c) => c.id === clipId);
      if (!source || source.type !== "text" || !source.textStyle) return 0;

      const {
        fontFamily,
        fontSize,
        fontWeight,
        color,
        strokeColor,
        strokeWidth,
        backgroundColor,
        backgroundOpacity,
        animation,
      } = source.textStyle;

      let count = 0;
      const nextClips = state.clips.map((c) => {
        if (c.type !== "text" || !c.textStyle) return c;
        const track = state.tracks.find((t) => t.id === c.trackId);
        if (track?.locked) return c;
        count++;
        return {
          ...c,
          textStyle: {
            ...c.textStyle,
            fontFamily,
            fontSize,
            fontWeight,
            color,
            strokeColor,
            strokeWidth,
            backgroundColor,
            backgroundOpacity,
            animation,
          },
        };
      });

      if (count <= 1) return count;
      const history = pushHistory();
      set({ ...history, clips: nextClips });
      return count;
    },

    removeDeadAir: (clipId, threshold = 0.12) => {
      const state = get();
      const clip = state.clips.find((c) => c.id === clipId);
      if (!clip || (clip.type !== "video" && clip.type !== "audio")) {
        return { segments: 0, savedSeconds: 0 };
      }
      const track = state.tracks.find((t) => t.id === clip.trackId);
      if (track?.locked) return { segments: 0, savedSeconds: 0 };

      const asset = state.assets.find((a) => a.id === clip.assetId);
      const peaks = asset?.waveformPeaks ?? [];
      if (peaks.length === 0) return { segments: 0, savedSeconds: 0 };

      const segments = detectActiveSpeechSegments({
        peaks,
        sourceStart: clip.sourceStart,
        sourceDuration: clip.sourceDuration,
        clipDuration: clip.duration,
        speed: clip.speed,
        threshold,
      });

      const newTotalDur = segments.reduce(
        (sum, seg) => sum + (seg.endOffset - seg.startOffset),
        0
      );
      const savedSeconds = Number(Math.max(0, clip.duration - newTotalDur).toFixed(2));
      if (savedSeconds < 0.15 && segments.length <= 1) {
        return { segments: 1, savedSeconds: 0 };
      }

      let cursor = clip.start;
      const replacementClips: TimelineClip[] = segments.map((seg, idx) => {
        const segDur = Number(Math.max(MIN_CLIP_DURATION, seg.endOffset - seg.startOffset).toFixed(3));
        const segSourceStart = Number((clip.sourceStart + seg.startOffset * clip.speed).toFixed(3));
        const item: TimelineClip = {
          ...clip,
          id: idx === 0 ? clip.id : generateId("clip"),
          start: Number(cursor.toFixed(3)),
          duration: segDur,
          sourceStart: segSourceStart,
          color: { ...clip.color },
          keyframes: [],
        };
        cursor += segDur;
        return item;
      });

      const oldEnd = clip.start + clip.duration;
      const history = pushHistory();
      set({
        ...history,
        clips: state.clips.flatMap((c) => {
          if (c.id === clipId) return replacementClips;
          if (c.trackId === clip.trackId && c.start >= oldEnd - 0.001) {
            return [
              {
                ...c,
                start: Math.max(0, Number((c.start - savedSeconds).toFixed(3))),
              },
            ];
          }
          return [c];
        }),
        selectedClipId: replacementClips[0].id,
      });

      return { segments: replacementClips.length, savedSeconds };
    },

    addReviewNote: (time, text) => {
      const cleaned = text.trim();
      if (!cleaned) return null;
      const note: ReviewNote = {
        id: generateId("note"),
        time: Math.max(0, Number(time.toFixed(3))),
        text: cleaned,
        resolved: false,
        createdAt: Date.now(),
      };
      set((state) => ({
        reviewNotes: [...state.reviewNotes, note].sort((a, b) => a.time - b.time),
      }));
      return note;
    },

    toggleReviewNoteResolved: (noteId) =>
      set((state) => ({
        reviewNotes: state.reviewNotes.map((n) =>
          n.id === noteId ? { ...n, resolved: !n.resolved } : n
        ),
      })),

    deleteReviewNote: (noteId) =>
      set((state) => ({
        reviewNotes: state.reviewNotes.filter((n) => n.id !== noteId),
      })),

    clearReviewNotes: () => set({ reviewNotes: [] }),

    setBrandKit: (brandKit) => set({ brandKit }),

    updateBrandKit: (patch) =>
      set((state) => {
        const next: BrandKit = {
          ...state.brandKit,
          ...patch,
          opacity: clamp(patch.opacity ?? state.brandKit.opacity, 0.1, 1),
          scale: clamp(patch.scale ?? state.brandKit.scale, 0.5, 2),
        };
        saveBrandKitToStorage(next);
        return { brandKit: next };
      }),

    applyBrandKitToCaptions: () => {
      const state = get();
      const { fontFamily, accentColor, primaryColor } = state.brandKit;
      let count = 0;
      const nextClips = state.clips.map((c) => {
        if (c.type !== "text" || !c.textStyle) return c;
        const track = state.tracks.find((t) => t.id === c.trackId);
        if (track?.locked) return c;
        count++;
        return {
          ...c,
          textStyle: {
            ...c.textStyle,
            fontFamily,
            color: accentColor,
            strokeColor: "#000000",
            backgroundColor: primaryColor,
          },
        };
      });
      if (count === 0) return 0;
      const history = pushHistory();
      set({ ...history, clips: nextClips });
      return count;
    },

    setAiCursors: (aiCursors) => set({ aiCursors }),
    setAiBanner: (aiBanner) => set({ aiBanner }),

    moveClip: (clipId, targetTrackId, newStart) =>
      set((state) => {
        const clip = state.clips.find((c) => c.id === clipId);
        if (!clip) return state;
        const sourceTrack = state.tracks.find((t) => t.id === clip.trackId);
        const targetTrack = state.tracks.find((t) => t.id === targetTrackId);
        if (sourceTrack?.locked || !targetTrack || targetTrack.locked) return state;
        if (!isMediaCompatibleWithTrack(clip.type, targetTrack.type)) {
          return {
            clips: state.clips.map((c) =>
              c.id === clipId ? { ...c, start: Math.max(0, Number(newStart.toFixed(3))) } : c
            ),
          };
        }
        return {
          clips: state.clips.map((c) =>
            c.id === clipId
              ? {
                  ...c,
                  trackId: targetTrackId,
                  start: Math.max(0, Number(newStart.toFixed(3))),
                }
              : c
          ),
        };
      }),

    trimClipLeft: (clipId, newStart) =>
      set((state) => {
        const clip = state.clips.find((c) => c.id === clipId);
        if (!clip) return state;
        const track = state.tracks.find((t) => t.id === clip.trackId);
        if (track?.locked) return state;

        const isStatic = clip.type === "image" || clip.type === "text";
        const clipEnd = clip.start + clip.duration;
        const minStartBySource = isStatic
          ? 0
          : Math.max(0, clip.start - clip.sourceStart / clip.speed);
        const maxStart = clipEnd - MIN_CLIP_DURATION;
        const clampedStart = clamp(newStart, minStartBySource, maxStart);
        const delta = clampedStart - clip.start;
        const nextSourceStart = isStatic
          ? 0
          : Math.max(0, clip.sourceStart + delta * clip.speed);
        const nextDuration = clipEnd - clampedStart;

        return {
          clips: state.clips.map((c) =>
            c.id === clipId
              ? {
                  ...c,
                  start: Number(clampedStart.toFixed(3)),
                  duration: Number(nextDuration.toFixed(3)),
                  sourceStart: Number(nextSourceStart.toFixed(3)),
                }
              : c
          ),
        };
      }),

    trimClipRight: (clipId, newDuration) =>
      set((state) => {
        const clip = state.clips.find((c) => c.id === clipId);
        if (!clip) return state;
        const track = state.tracks.find((t) => t.id === clip.trackId);
        if (track?.locked) return state;

        const isStatic = clip.type === "image" || clip.type === "text";
        const maxDuration = isStatic
          ? 300
          : Math.max(
              MIN_CLIP_DURATION,
              (clip.sourceDuration - clip.sourceStart) / clip.speed
            );
        const clampedDuration = clamp(newDuration, MIN_CLIP_DURATION, maxDuration);

        return {
          clips: state.clips.map((c) =>
            c.id === clipId
              ? { ...c, duration: Number(clampedDuration.toFixed(3)) }
              : c
          ),
        };
      }),

    splitClipAtTime: (clipId, time) => {
      const state = get();
      const clip = state.clips.find((c) => c.id === clipId);
      if (!clip) return false;
      const track = state.tracks.find((t) => t.id === clip.trackId);
      if (track?.locked) return false;

      const offset = time - clip.start;
      if (offset <= MIN_CLIP_DURATION / 2 || offset >= clip.duration - MIN_CLIP_DURATION / 2) {
        return false;
      }

      const isStatic = clip.type === "image" || clip.type === "text";
      const firstDuration = Number(offset.toFixed(3));
      const secondDuration = Number((clip.duration - firstDuration).toFixed(3));
      const secondSourceStart = isStatic
        ? 0
        : Number((clip.sourceStart + firstDuration * clip.speed).toFixed(3));

      const leftClip: TimelineClip = {
        ...clip,
        duration: firstDuration,
      };

      const rightClip: TimelineClip = {
        ...clip,
        id: generateId("clip"),
        start: Number((clip.start + firstDuration).toFixed(3)),
        duration: secondDuration,
        sourceStart: secondSourceStart,
        color: { ...clip.color },
        keyframes: clip.keyframes
          .filter((k) => k.time >= firstDuration)
          .map((k) => ({ ...k, id: generateId("kf"), time: Number((k.time - firstDuration).toFixed(3)) })),
        textStyle: clip.textStyle ? { ...clip.textStyle } : undefined,
      };

      const history = pushHistory();
      set({
        ...history,
        clips: state.clips.flatMap((c) =>
          c.id === clipId ? [leftClip, rightClip] : [c]
        ),
        selectedClipId: rightClip.id,
      });
      return true;
    },

    splitAtPlayhead: () => {
      const state = get();
      const time = state.currentTime;
      if (state.selectedClipId) {
        const selected = state.clips.find((c) => c.id === state.selectedClipId);
        if (
          selected &&
          time > selected.start + MIN_CLIP_DURATION / 2 &&
          time < selected.start + selected.duration - MIN_CLIP_DURATION / 2
        ) {
          return get().splitClipAtTime(selected.id, time);
        }
      }
      const candidate = state.clips.find((c) => {
        const track = state.tracks.find((t) => t.id === c.trackId);
        return (
          !track?.locked &&
          time > c.start + MIN_CLIP_DURATION / 2 &&
          time < c.start + c.duration - MIN_CLIP_DURATION / 2
        );
      });
      if (!candidate) return false;
      return get().splitClipAtTime(candidate.id, time);
    },

    deleteClip: (clipId) =>
      set((state) => {
        const clip = state.clips.find((c) => c.id === clipId);
        if (!clip) return state;
        const track = state.tracks.find((t) => t.id === clip.trackId);
        if (track?.locked) return state;
        const history = pushHistory();
        return {
          ...history,
          clips: state.clips.filter((c) => c.id !== clipId),
          selectedClipId: state.selectedClipId === clipId ? null : state.selectedClipId,
        };
      }),

    rippleDeleteClip: (clipId) =>
      set((state) => {
        const clip = state.clips.find((c) => c.id === clipId);
        if (!clip) return state;
        const track = state.tracks.find((t) => t.id === clip.trackId);
        if (track?.locked) return state;

        const clipEnd = clip.start + clip.duration;
        const shift = clip.duration;
        const history = pushHistory();
        return {
          ...history,
          clips: state.clips
            .filter((c) => c.id !== clipId)
            .map((c) =>
              c.trackId === clip.trackId && c.start >= clipEnd - 0.001
                ? { ...c, start: Math.max(0, Number((c.start - shift).toFixed(3))) }
                : c
            ),
          selectedClipId: state.selectedClipId === clipId ? null : state.selectedClipId,
        };
      }),

    duplicateClip: (clipId) =>
      set((state) => {
        const clip = state.clips.find((c) => c.id === clipId);
        if (!clip) return state;
        const track = state.tracks.find((t) => t.id === clip.trackId);
        if (track?.locked) return state;
        const history = pushHistory();
        const copy: TimelineClip = {
          ...clip,
          id: generateId("clip"),
          start: Number((clip.start + clip.duration).toFixed(3)),
          color: { ...clip.color },
          keyframes: clip.keyframes.map((k) => ({ ...k, id: generateId("kf") })),
          textStyle: clip.textStyle ? { ...clip.textStyle } : undefined,
        };
        return {
          ...history,
          clips: [...state.clips, copy],
          selectedClipId: copy.id,
        };
      }),

    extractAudioFromClip: (clipId) => {
      const state = get();
      const clip = state.clips.find((c) => c.id === clipId);
      if (!clip || clip.type !== "video") return null;

      const sourceTrack = state.tracks.find((t) => t.id === clip.trackId);
      if (sourceTrack?.locked) return null;

      const audioTrack = state.tracks.find((t) => t.type === "audio" && !t.locked);
      if (!audioTrack) return null;

      const audioClip: TimelineClip = {
        ...clip,
        id: generateId("clip"),
        trackId: audioTrack.id,
        type: "audio",
        name: `${clip.name.replace(/\.[^/.]+$/, "")} (Audio)`,
        volume: clip.volume > 0 ? clip.volume : 1,
        color: { ...DEFAULT_COLOR_ADJUSTMENTS },
        textStyle: undefined,
      };

      const history = pushHistory();
      set({
        ...history,
        clips: [
          ...state.clips.map((c) =>
            c.id === clipId ? { ...c, volume: 0 } : c
          ),
          audioClip,
        ],
        selectedClipId: audioClip.id,
      });
      return audioClip;
    },

    selectClip: (selectedClipId) => set({ selectedClipId }),
    setCurrentTime: (time) => set({ currentTime: Math.max(0, Number(time.toFixed(3))) }),
    setIsPlaying: (isPlaying) => set({ isPlaying }),
    togglePlaying: () => set((state) => ({ isPlaying: !state.isPlaying })),
    toggleLooping: () => set((state) => ({ isLooping: !state.isLooping })),
    setZoom: (zoom) => set({ zoom: clamp(zoom, 20, 260) }),
    setSnapEnabled: (snapEnabled) => set({ snapEnabled }),

    getTotalDuration: () => {
      const { clips } = get();
      if (clips.length === 0) return 0;
      return clips.reduce((max, c) => Math.max(max, c.start + c.duration), 0);
    },

    getSnapshot: () => {
      const { tracks, clips } = get();
      return cloneSnapshot(tracks, clips);
    },

    commitHistory: (beforeSnapshot) =>
      set((state) => ({
        past: [...state.past, beforeSnapshot].slice(-MAX_HISTORY),
        future: [],
      })),

    hydrateProject: (data) =>
      set((state) => {
        for (const a of state.assets) {
          if (a.url.startsWith("blob:")) URL.revokeObjectURL(a.url);
        }
        return {
          projectId: data.projectId ?? generateId("proj"),
          projectName: data.projectName,
          aspectRatio: data.aspectRatio,
          assets: data.assets,
          tracks: data.tracks.length > 0 ? data.tracks : INITIAL_TRACKS.map((t) => ({ ...t })),
          clips: data.clips,
          reviewNotes: data.reviewNotes ?? [],
          selectedClipId: null,
          currentTime: 0,
          isPlaying: false,
          past: [],
          future: [],
        };
      }),

    resetProject: (newProjectId) =>
      set((state) => {
        for (const a of state.assets) {
          if (a.url.startsWith("blob:")) URL.revokeObjectURL(a.url);
        }
        return {
          projectId: newProjectId ?? generateId("proj"),
          projectName: "Untitled Project",
          aspectRatio: "16:9",
          assets: [],
          tracks: INITIAL_TRACKS.map((t) => ({ ...t })),
          clips: [],
          reviewNotes: [],
          selectedClipId: null,
          currentTime: 0,
          isPlaying: false,
          past: [],
          future: [],
        };
      }),

    undo: () =>
      set((state) => {
        if (state.past.length === 0) return state;
        const previous = state.past[state.past.length - 1];
        const current = cloneSnapshot(state.tracks, state.clips);
        return {
          tracks: previous.tracks,
          clips: previous.clips,
          past: state.past.slice(0, -1),
          future: [current, ...state.future].slice(0, MAX_HISTORY),
          selectedClipId:
            state.selectedClipId &&
            previous.clips.some((c) => c.id === state.selectedClipId)
              ? state.selectedClipId
              : null,
        };
      }),

    redo: () =>
      set((state) => {
        if (state.future.length === 0) return state;
        const next = state.future[0];
        const current = cloneSnapshot(state.tracks, state.clips);
        return {
          tracks: next.tracks,
          clips: next.clips,
          past: [...state.past, current].slice(-MAX_HISTORY),
          future: state.future.slice(1),
          selectedClipId:
            state.selectedClipId &&
            next.clips.some((c) => c.id === state.selectedClipId)
              ? state.selectedClipId
              : null,
        };
      }),
  };
});
