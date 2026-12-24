import { beforeEach, describe, expect, it } from "vitest";
import { MediaAsset } from "@/types/editor";
import { useEditorStore } from "@/store/useEditorStore";
import { EDIT_ACTIONS, handleMcpRequest } from "./mcpBridge";
import { MCP_PORTS } from "./mcpConnection";
import { editSchema, PORTS } from "../../mcp/schema.mjs";

interface EditResult {
  ok: boolean;
  results: Array<{ action: string; ok: boolean; detail: string }>;
  warnings?: string[];
}

const store = () => useEditorStore.getState();
const edit = (...edits: Array<Record<string, unknown>>) =>
  handleMcpRequest("edit_timeline", { edits }) as Promise<EditResult>;

const asset = (overrides: Partial<MediaAsset>): MediaAsset => ({
  id: "v",
  name: "talk.mp4",
  type: "video",
  url: "mock://talk.mp4",
  file: new Blob(["x"]),
  duration: 10,
  ...overrides,
});

describe("cutflow-mcp bridge", () => {
  beforeEach(() => {
    store().resetProject();
    store().addAsset(asset({}));
    store().addAsset(asset({ id: "m", type: "audio", name: "music.wav", duration: 4 }));
    store().addClipFromAsset("v");
    useEditorStore.setState({ past: [], future: [] });
  });

  it("handles exactly the actions and ports the server knows", () => {
    const actions = editSchema.options.map((o) => o.shape.action.value);
    expect([...EDIT_ACTIONS].sort()).toEqual([...actions].sort());
    expect(MCP_PORTS).toEqual(PORTS);
  });

  it("applies a batch in order as a single undo step", async () => {
    const id = store().clips[0].id;
    const before = store().clips;
    const result = await edit(
      { action: "split_clip", clipId: id, time: 4 },
      { action: "move_clip", clipId: id, start: 1 },
      { action: "update_clip", clipId: id, volume: 0.5, transitionIn: "crossfade" },
      { action: "add_text", text: "Hello", start: 1, preset: "title", x: 0.3 }
    );
    expect(result.ok).toBe(true);
    expect(store().clips).toHaveLength(3);
    expect(store().clips[0]).toMatchObject({ start: 1, volume: 0.5, transitionIn: "crossfade" });
    expect(store().clips[2].textStyle).toMatchObject({ text: "Hello", x: 0.3 });
    expect(result.warnings?.[0]).toContain("overlap on V1");
    expect(store().past).toHaveLength(1);

    store().undo();
    expect(store().clips).toEqual(before);
  });

  it("stops at the first failure and says what was skipped", async () => {
    const result = await edit(
      { action: "add_text", text: "kept", start: 0 },
      { action: "delete_clip", clipId: "nope" },
      { action: "add_text", text: "skipped", start: 0 }
    );
    expect(result.ok).toBe(false);
    expect(result.results.map((r) => r.ok)).toEqual([true, false, false]);
    expect(result.results[1].detail).toContain("No clip with id nope");
    expect(result.results[2].detail).toContain("Skipped");
    expect(store().clips.filter((c) => c.type === "text")).toHaveLength(1);
  });

  it("never changes locked tracks", async () => {
    const clip = store().clips[0];
    store().toggleTrackLock(clip.trackId);
    const before = store().clips;
    for (const change of [
      { action: "delete_clip", clipId: clip.id },
      { action: "trim_clip", clipId: clip.id, end: 3 },
      { action: "set_color", clipId: clip.id, preset: "noir" },
      { action: "set_track", trackId: clip.trackId, muted: true },
      { action: "add_clip", assetId: "v", trackId: clip.trackId },
    ]) {
      const { ok, results } = await edit(change);
      expect(ok).toBe(false);
      expect(results[0].detail).toContain("locked");
    }
    expect(store().clips).toBe(before);
  });

  it("explains edits that do not fit the clip", async () => {
    const id = store().clips[0].id;
    const fail = async (e: Record<string, unknown>) => (await edit(e)).results[0].detail;
    expect(await fail({ action: "update_text", clipId: id, text: "x" })).toContain("needs text");
    expect(await fail({ action: "split_clip", clipId: id, time: 50 })).toContain("not inside");
    expect(await fail({ action: "add_clip", assetId: "m", trackId: "track_v1" })).toContain("cannot hold");
    await edit({ action: "set_motion", clipId: id, preset: "zoom-in" });
    expect(await fail({ action: "update_clip", clipId: id, scale: 2 })).toContain("keyframes");
  });

  it("sets custom keyframes, trims both ends and adds captions", async () => {
    const id = store().clips[0].id;
    await edit(
      { action: "trim_clip", clipId: id, start: 2, end: 6 },
      { action: "set_motion", clipId: id, keyframes: [{ time: 3, scale: 2 }, { time: 0 }] },
      {
        action: "add_captions",
        captions: [
          { text: "one", start: 2, end: 3 },
          { text: "two", start: 3, end: 4.5 },
        ],
      }
    );
    const clip = store().clips.find((c) => c.id === id)!;
    expect(clip).toMatchObject({ start: 2, duration: 4, sourceStart: 2 });
    expect(clip.keyframes.map((k) => [k.time, k.scale])).toEqual([[0, 1], [3, 2]]);
    expect(store().clips.filter((c) => c.type === "text").map((c) => c.start)).toEqual([2, 3]);
  });

  it("undoes its own edit but never the user's", async () => {
    const id = store().clips[0].id;
    await edit({ action: "delete_clip", clipId: id });
    await handleMcpRequest("undo_last_edit");
    expect(store().clips).toHaveLength(1);

    await edit({ action: "add_text", text: "ai", start: 0 });
    store().addTextClip("caption", { text: "user" }, 5);
    await expect(handleMcpRequest("undo_last_edit")).rejects.toThrow("not an AI edit");
    expect(store().clips).toHaveLength(3);
  });

  it("describes the project without blob urls or default values", async () => {
    store().addReviewNote(2, "tighten this");
    const project = (await handleMcpRequest("get_project")) as {
      tracks: Array<{ name: string; clips: object[] }>;
      reviewNotes: Array<{ text: string }>;
    };
    const v1 = project.tracks.find((t) => t.name === "V1")!;
    expect(v1.clips[0]).toEqual({
      id: store().clips[0].id,
      type: "video",
      name: "talk.mp4",
      assetId: "v",
      start: 0,
      end: 10,
    });
    expect(project.reviewNotes[0].text).toBe("tighten this");
    expect(JSON.stringify(project)).not.toContain("mock://");
  });
});
