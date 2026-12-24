import { beforeEach, describe, expect, it } from "vitest";
import { useEditorStore } from "./useEditorStore";
import { evaluateClipTransform } from "@/lib/keyframes";
import { MediaAsset } from "@/types/editor";

function makeAsset(overrides: Partial<MediaAsset> = {}): MediaAsset {
  return {
    id: "asset_1",
    name: "clip.mp4",
    type: "video",
    url: "mock://clip.mp4",
    file: new Blob(["mock"], { type: "video/mp4" }),
    duration: 10,
    width: 1280,
    height: 720,
    ...overrides,
  };
}

describe("useEditorStore", () => {
  beforeEach(() => {
    useEditorStore.setState({
      projectName: "Test Project",
      aspectRatio: "16:9",
      assets: [],
      tracks: [
        { id: "track_t1", name: "T1", type: "text", muted: false, hidden: false, locked: false },
        { id: "track_v2", name: "V2", type: "video", muted: false, hidden: false, locked: false },
        { id: "track_v1", name: "V1", type: "video", muted: false, hidden: false, locked: false },
        { id: "track_a1", name: "A1", type: "audio", muted: false, hidden: false, locked: false },
        { id: "track_a2", name: "A2", type: "audio", muted: false, hidden: false, locked: false },
      ],
      clips: [],
      reviewNotes: [],
      selectedClipId: null,
      currentTime: 0,
      isPlaying: false,
      zoom: 80,
      snapEnabled: true,
      past: [],
      future: [],
    });
  });

  it("adds clips to compatible tracks and appends sequentially", () => {
    const store = useEditorStore.getState();
    store.addAsset(makeAsset({ id: "v1", duration: 6 }));
    store.addAsset(makeAsset({ id: "a1", type: "audio", name: "bgm.wav", duration: 8 }));

    const c1 = useEditorStore.getState().addClipFromAsset("v1");
    const c2 = useEditorStore.getState().addClipFromAsset("v1");
    const a1 = useEditorStore.getState().addClipFromAsset("a1");

    expect(c1?.trackId).toBe("track_v1");
    expect(c1?.start).toBe(0);
    expect(c2?.trackId).toBe("track_v1");
    expect(c2?.start).toBe(6);
    expect(a1?.trackId).toBe("track_a1");
  });

  it("splits a clip at the playhead and preserves source offsets", () => {
    useEditorStore.getState().addAsset(makeAsset({ id: "v1", duration: 10 }));
    const clip = useEditorStore.getState().addClipFromAsset("v1")!;

    useEditorStore.getState().setCurrentTime(4);
    const ok = useEditorStore.getState().splitAtPlayhead();
    expect(ok).toBe(true);

    const clips = useEditorStore.getState().clips;
    expect(clips).toHaveLength(2);
    expect(clips[0].id).toBe(clip.id);
    expect(clips[0].start).toBe(0);
    expect(clips[0].duration).toBe(4);
    expect(clips[0].sourceStart).toBe(0);

    expect(clips[1].start).toBe(4);
    expect(clips[1].duration).toBe(6);
    expect(clips[1].sourceStart).toBe(4);
  });

  it("trims left and right edges within source bounds", () => {
    useEditorStore.getState().addAsset(makeAsset({ id: "v1", duration: 10 }));
    const clip = useEditorStore.getState().addClipFromAsset("v1")!;

    useEditorStore.getState().trimClipLeft(clip.id, 2.5);
    let updated = useEditorStore.getState().clips[0];
    expect(updated.start).toBe(2.5);
    expect(updated.duration).toBe(7.5);
    expect(updated.sourceStart).toBe(2.5);

    useEditorStore.getState().trimClipRight(clip.id, 5);
    updated = useEditorStore.getState().clips[0];
    expect(updated.duration).toBe(5);
  });

  it("supports undo and redo across clip operations", () => {
    useEditorStore.getState().addAsset(makeAsset({ id: "v1", duration: 10 }));
    const clip = useEditorStore.getState().addClipFromAsset("v1")!;
    expect(useEditorStore.getState().clips).toHaveLength(1);

    useEditorStore.getState().deleteClip(clip.id);
    expect(useEditorStore.getState().clips).toHaveLength(0);

    useEditorStore.getState().undo();
    expect(useEditorStore.getState().clips).toHaveLength(1);

    useEditorStore.getState().redo();
    expect(useEditorStore.getState().clips).toHaveLength(0);
  });

  it("blocks edits on locked tracks", () => {
    useEditorStore.getState().addAsset(makeAsset({ id: "v1", duration: 10 }));
    const clip = useEditorStore.getState().addClipFromAsset("v1")!;
    useEditorStore.getState().toggleTrackLock("track_v1");

    useEditorStore.getState().deleteClip(clip.id);
    expect(useEditorStore.getState().clips).toHaveLength(1);
  });

  it("adds text clips, updates styles, and generates sequential caption lines", () => {
    const textClip = useEditorStore.getState().addTextClip("bold-hook");
    expect(textClip?.trackId).toBe("track_t1");
    expect(textClip?.type).toBe("text");
    expect(textClip?.textStyle?.text).toBe("STOP SCROLLING");

    useEditorStore.getState().updateTextStyle(textClip!.id, {
      text: "NEW HOOK",
      fontSize: 72,
    });
    const updated = useEditorStore.getState().clips[0];
    expect(updated.textStyle?.text).toBe("NEW HOOK");
    expect(updated.textStyle?.fontSize).toBe(72);

    const addedCount = useEditorStore.getState().addCaptionLines(["Line 1", "Line 2"], 2);
    expect(addedCount).toBe(2);
    const allClips = useEditorStore.getState().clips;
    expect(allClips).toHaveLength(3);
    expect(allClips[1].start).toBe(3);
    expect(allClips[2].start).toBe(5);
  });

  it("applies color filter presets and clamps fade transitions", () => {
    useEditorStore.getState().addAsset(makeAsset({ id: "v1", duration: 4 }));
    const clip = useEditorStore.getState().addClipFromAsset("v1")!;

    useEditorStore.getState().applyFilterPreset(clip.id, "noir");
    useEditorStore.getState().updateClip(clip.id, { fadeIn: 1.5, fadeOut: 10 });

    const updated = useEditorStore.getState().clips[0];
    expect(updated.color.preset).toBe("noir");
    expect(updated.color.saturation).toBe(0);
    expect(updated.fadeIn).toBe(1.5);
    expect(updated.fadeOut).toBe(2); // clamped to duration / 2
  });

  it("extracts audio from a video clip to an audio track and mutes the video", () => {
    useEditorStore.getState().addAsset(makeAsset({ id: "v1", name: "vlog.mp4", duration: 6 }));
    const videoClip = useEditorStore.getState().addClipFromAsset("v1")!;

    const extracted = useEditorStore.getState().extractAudioFromClip(videoClip.id);
    expect(extracted).not.toBeNull();
    expect(extracted?.type).toBe("audio");
    expect(extracted?.trackId).toBe("track_a1");
    expect(extracted?.name).toBe("vlog (Audio)");
    expect(extracted?.duration).toBe(6);

    const mutedVideo = useEditorStore.getState().clips.find((c) => c.id === videoClip.id);
    expect(mutedVideo?.volume).toBe(0);
  });

  it("upserts keyframes and interpolates transform smoothly across time", () => {
    useEditorStore.getState().addAsset(makeAsset({ id: "v1", duration: 4 }));
    const clip = useEditorStore.getState().addClipFromAsset("v1")!;

    useEditorStore.getState().upsertKeyframe(clip.id, 0, { x: 0, y: 0, scale: 1, opacity: 1 });
    useEditorStore.getState().upsertKeyframe(clip.id, 2, { x: 0.2, y: -0.1, scale: 1.5, opacity: 0.5 });

    const updated = useEditorStore.getState().clips[0];
    expect(updated.keyframes).toHaveLength(2);

    const mid = evaluateClipTransform(updated, 1);
    expect(mid.x).toBeCloseTo(0.1, 2);
    expect(mid.y).toBeCloseTo(-0.05, 2);
    expect(mid.scale).toBeCloseTo(1.25, 2);
    expect(mid.opacity).toBeCloseTo(0.75, 2);

    useEditorStore.getState().deleteKeyframe(clip.id, updated.keyframes[0].id);
    expect(useEditorStore.getState().clips[0].keyframes).toHaveLength(1);
  });

  it("hydrates a saved project and resets cleanly", () => {
    const asset = makeAsset({ id: "saved_v1", duration: 5 });
    useEditorStore.getState().hydrateProject({
      projectName: "Saved Reel",
      aspectRatio: "9:16",
      assets: [asset],
      tracks: [
        { id: "track_v1", name: "V1", type: "video", muted: false, hidden: false, locked: false },
      ],
      clips: [],
    });

    expect(useEditorStore.getState().projectName).toBe("Saved Reel");
    expect(useEditorStore.getState().aspectRatio).toBe("9:16");
    expect(useEditorStore.getState().assets).toHaveLength(1);

    useEditorStore.getState().resetProject();
    expect(useEditorStore.getState().projectName).toBe("Untitled Project");
    expect(useEditorStore.getState().aspectRatio).toBe("16:9");
    expect(useEditorStore.getState().assets).toHaveLength(0);
    expect(useEditorStore.getState().clips).toHaveLength(0);
  });

  it("ripple-deletes a clip and closes the gap for subsequent clips on the same track", () => {
    useEditorStore.getState().addAsset(makeAsset({ id: "v1", duration: 3 }));
    const c1 = useEditorStore.getState().addClipFromAsset("v1")!;
    const c2 = useEditorStore.getState().addClipFromAsset("v1")!;
    const c3 = useEditorStore.getState().addClipFromAsset("v1")!;
    expect(c1.start).toBe(0);
    expect(c2.start).toBe(3);
    expect(c3.start).toBe(6);

    useEditorStore.getState().rippleDeleteClip(c1.id);
    const remaining = useEditorStore.getState().clips;
    expect(remaining).toHaveLength(2);
    expect(remaining[0].id).toBe(c2.id);
    expect(remaining[0].start).toBe(0);
    expect(remaining[1].id).toBe(c3.id);
    expect(remaining[1].start).toBe(3);
  });

  it("places sticker overlays onto the top video track (V2) at the playhead", () => {
    useEditorStore.getState().addAsset(
      makeAsset({ id: "sticker_1", type: "image", name: "Subscribe Pill", duration: 3 })
    );
    useEditorStore.getState().setCurrentTime(1.5);

    const overlay = useEditorStore
      .getState()
      .addOverlayClipFromAsset("sticker_1", { scale: 0.38, fadeIn: 0.2, fadeOut: 0.2 });

    expect(overlay?.trackId).toBe("track_v2");
    expect(overlay?.start).toBe(1.5);
    expect(overlay?.scale).toBe(0.38);
    expect(overlay?.fadeIn).toBe(0.2);
  });

  it("places voiceover on a non-overlapping audio track (A2 when A1 is busy)", () => {
    useEditorStore.getState().addAsset(
      makeAsset({ id: "bgm", type: "audio", name: "bgm.wav", duration: 8 })
    );
    useEditorStore.getState().addAsset(
      makeAsset({ id: "vo1", type: "audio", name: "Voiceover_1.webm", duration: 3 })
    );

    const bgmClip = useEditorStore.getState().addClipFromAsset("bgm");
    expect(bgmClip?.trackId).toBe("track_a1");

    const voClip = useEditorStore.getState().addVoiceoverClipFromAsset("vo1", 1.0);
    expect(voClip?.trackId).toBe("track_a2");
    expect(voClip?.start).toBe(1.0);
    expect(voClip?.duration).toBe(3);
  });

  it("cuts dead air pauses, applies keyframe presets, and syncs caption style/pos globally", () => {
    // 1. Dead-air cutting: 10s clip with loud 0-3s, silent 3-7s, loud 7-10s
    const peaks = Array.from({ length: 100 }, (_, i) => (i >= 30 && i < 70 ? 0.02 : 0.8));
    useEditorStore.getState().addAsset(
      makeAsset({ id: "talk", type: "audio", name: "talk.wav", duration: 10, waveformPeaks: peaks })
    );
    const talkClip = useEditorStore.getState().addClipFromAsset("talk")!;
    const cutRes = useEditorStore.getState().removeDeadAir(talkClip.id, 0.12);
    expect(cutRes.segments).toBe(2);
    expect(cutRes.savedSeconds).toBeGreaterThan(3);

    // 2. 1-Click Keyframe Preset
    useEditorStore.getState().addAsset(makeAsset({ id: "v_kf", duration: 4 }));
    const vClip = useEditorStore.getState().addClipFromAsset("v_kf")!;
    useEditorStore.getState().applyKeyframePreset(vClip.id, "zoom-in");
    const animated = useEditorStore.getState().clips.find((c) => c.id === vClip.id)!;
    expect(animated.keyframes).toHaveLength(2);
    expect(animated.keyframes[1].scale).toBeGreaterThan(animated.keyframes[0].scale);

    // 3. Global Caption Sync
    const c1 = useEditorStore.getState().addTextClip("caption", { text: "Cap 1", y: 0.2, color: "#00ff00" }, 0, 2)!;
    const c2 = useEditorStore.getState().addTextClip("caption", { text: "Cap 2", y: 0.84, color: "#ffffff" }, 2, 2)!;
    expect(useEditorStore.getState().applyCaptionPositionToAll(c1.id)).toBe(2);
    expect(useEditorStore.getState().applyCaptionStyleToAll(c1.id)).toBe(2);
    const updatedC2 = useEditorStore.getState().clips.find((c) => c.id === c2.id)!;
    expect(updatedC2.textStyle?.y).toBe(0.2);
    expect(updatedC2.textStyle?.color).toBe("#00ff00");
    expect(updatedC2.textStyle?.text).toBe("Cap 2");
  });

  it("manages timestamped review notes sorted chronologically", () => {
    const n2 = useEditorStore.getState().addReviewNote(4.5, "Add whoosh SFX")!;
    const n1 = useEditorStore.getState().addReviewNote(1.2, "Cut pause here")!;

    const notes = useEditorStore.getState().reviewNotes;
    expect(notes).toHaveLength(2);
    expect(notes[0].id).toBe(n1.id);
    expect(notes[1].id).toBe(n2.id);

    useEditorStore.getState().toggleReviewNoteResolved(n1.id);
    expect(useEditorStore.getState().reviewNotes[0].resolved).toBe(true);

    useEditorStore.getState().deleteReviewNote(n2.id);
    expect(useEditorStore.getState().reviewNotes).toHaveLength(1);
  });

  it("updates BrandKit settings and applies brand styling to all captions", () => {
    useEditorStore.getState().updateBrandKit({
      enabled: true,
      handle: "@jpsoriano",
      primaryColor: "#ff0055",
      accentColor: "#00ffcc",
      corner: "bottom-right",
    });

    const kit = useEditorStore.getState().brandKit;
    expect(kit.enabled).toBe(true);
    expect(kit.handle).toBe("@jpsoriano");
    expect(kit.corner).toBe("bottom-right");

    const cap = useEditorStore.getState().addTextClip("caption", { text: "Branded" })!;
    const applied = useEditorStore.getState().applyBrandKitToCaptions();
    expect(applied).toBe(1);

    const updatedCap = useEditorStore.getState().clips.find((c) => c.id === cap.id)!;
    expect(updatedCap.textStyle?.color).toBe("#00ffcc");
    expect(updatedCap.textStyle?.backgroundColor).toBe("#ff0055");
  });

  it("sets clip-to-clip transition type and clamps transition duration", () => {
    useEditorStore.getState().addAsset(makeAsset({ id: "v_tr", duration: 2 }));
    const c = useEditorStore.getState().addClipFromAsset("v_tr")!;

    useEditorStore
      .getState()
      .updateClip(c.id, { transitionIn: "slide-left", transitionDuration: 5 });

    const updated = useEditorStore.getState().clips.find((cl) => cl.id === c.id)!;
    expect(updated.transitionIn).toBe("slide-left");
    expect(updated.transitionDuration).toBe(1); // clamped to duration / 2
  });
});
