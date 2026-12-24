import { beforeEach, describe, expect, it } from "vitest";
import { executeAiCommandActions, parseAiCommandPrompt } from "./aiCommand";
import { useEditorStore } from "@/store/useEditorStore";

describe("AI Command Bar parser & executor", () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
  });

  it("parses and executes a compound natural-language editing prompt", async () => {
    const prompt =
      "switch to 9:16, apply cinematic look, add bold hook 'WATCH THIS' at 1.5s, enable watermark";
    const actions = parseAiCommandPrompt(prompt);

    expect(actions).toHaveLength(4);
    expect(actions.map((a) => a.category)).toEqual(["layout", "fx", "caption", "brand"]);

    const telemetry = await executeAiCommandActions(actions);
    expect(telemetry.logs).toHaveLength(4);
    expect(telemetry.captionsAdded).toBe(1);
    expect(telemetry.fxApplied).toBe(2);

    const state = useEditorStore.getState();
    expect(state.aspectRatio).toBe("9:16");
    expect(state.brandKit.enabled).toBe(true);
    expect(state.clips).toHaveLength(1);
    expect(state.clips[0].type).toBe("text");
    expect(state.clips[0].start).toBe(1.5);
    expect(state.clips[0].textStyle?.text).toBe("WATCH THIS");
  });
});
