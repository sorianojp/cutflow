import { describe, expect, it } from "vitest";
import { formatSrtTimestamp, parseSrt, serializeClipsToSrt } from "./srt";
import { useEditorStore } from "@/store/useEditorStore";

describe("SRT parser and serializer", () => {
  it("parses standard and multiline SRT cues accurately", () => {
    const sample = `\uFEFF1\r\n00:00:00,500 --> 00:00:02,750\r\nHello world!\r\nSecond line\r\n\r\n2\r\n00:00:03.000 --> 00:00:05.250\r\nWelcome to CutFlow\r\n`;
    const cues = parseSrt(sample);

    expect(cues).toHaveLength(2);
    expect(cues[0]).toEqual({
      start: 0.5,
      end: 2.75,
      text: "Hello world!\nSecond line",
    });
    expect(cues[1]).toEqual({
      start: 3,
      end: 5.25,
      text: "Welcome to CutFlow",
    });
  });

  it("formats timestamps and round-trips T1 clips back to valid SRT", () => {
    expect(formatSrtTimestamp(65.432)).toBe("00:01:05,432");

    useEditorStore.getState().resetProject();
    const added = useEditorStore.getState().importSrtCues([
      { start: 0, end: 2.5, text: "First caption" },
      { start: 2.5, end: 5.0, text: "Second caption" },
    ]);
    expect(added).toBe(2);

    const exported = serializeClipsToSrt(useEditorStore.getState().clips);
    expect(exported).toContain("1\n00:00:00,000 --> 00:00:02,500\nFirst caption");
    expect(exported).toContain("2\n00:00:02,500 --> 00:00:05,000\nSecond caption");
  });
});
