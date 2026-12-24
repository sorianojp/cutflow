import { useEditorStore } from "@/store/useEditorStore";
import { AiCursorState, AspectRatio, FilterPresetId, TextPresetId } from "@/types/editor";
import { KeyframePresetId } from "@/lib/keyframes";
import { createSfxAsset, SfxId } from "@/lib/sfx";
import { createStickerAsset, StickerId } from "@/lib/stickers";

const AGENT_META: Record<
  ParsedCommandAction["category"],
  { role: string; color: string; zone: string }
> = {
  layout: { role: "Director", color: "#38bdf8", zone: "preview" },
  fx: { role: "Colorist", color: "#a78bfa", zone: "inspector" },
  motion: { role: "Animator", color: "#f59e0b", zone: "preview" },
  caption: { role: "Captions", color: "#facc15", zone: "timeline-text" },
  sfx: { role: "SFX Bot", color: "#34d399", zone: "timeline-audio" },
  sticker: { role: "Stickers", color: "#00d4ff", zone: "timeline-video" },
  cut: { role: "Cutter", color: "#fb7185", zone: "timeline-video" },
  brand: { role: "Brand Bot", color: "#c084fc", zone: "preview" },
};

function getZoneTargetPoint(zone: string, jitterIndex: number): { x: number; y: number } {
  if (typeof document === "undefined") return { x: 400, y: 300 };
  const el = document.querySelector(`[data-ai-zone="${zone}"]`);
  if (el) {
    const rect = el.getBoundingClientRect();
    const fx = 0.25 + ((jitterIndex * 0.19) % 0.5);
    const fy = 0.35 + ((jitterIndex * 0.17) % 0.35);
    return {
      x: Math.min(window.innerWidth - 220, Math.round(rect.left + rect.width * fx)),
      y: Math.round(rect.top + rect.height * fy),
    };
  }
  return {
    x: Math.round(window.innerWidth * (0.3 + ((jitterIndex * 0.15) % 0.4))),
    y: Math.round(window.innerHeight * (0.3 + ((jitterIndex * 0.14) % 0.4))),
  };
}

/**
 * Pause between cursor animation steps. Skipped when nobody can see the page:
 * browsers slow timers in hidden tabs down to as little as one per minute.
 */
function sleep(ms: number): Promise<void> {
  if (typeof document === "undefined" || document.hidden) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    document.addEventListener("visibilitychange", finish);
  });
}

export async function executeAiCommandWithCursors(
  actions: ParsedCommandAction[]
): Promise<CommandTelemetry> {
  const startTs = performance.now();
  const store = useEditorStore.getState();

  const winW = typeof window !== "undefined" ? window.innerWidth : 1200;
  const winH = typeof window !== "undefined" ? window.innerHeight : 800;

  // Spawn a cursor for each distinct specialist category involved in this edit
  const uniqueCategories = Array.from(new Set(actions.map((a) => a.category)));
  const cursors: AiCursorState[] = uniqueCategories.map((cat, idx) => {
    const meta = AGENT_META[cat];
    return {
      id: `cursor_${cat}`,
      role: meta.role,
      color: meta.color,
      x: Math.min(
        winW - 220,
        Math.round(winW * (0.18 + (idx / Math.max(1, uniqueCategories.length)) * 0.56))
      ),
      y: Math.round(winH * 0.18 + (idx % 2) * 40),
      status: "Standby",
      clicking: false,
    };
  });

  store.setAiCursors(cursors);
  store.setAiBanner({
    running: true,
    title: "AI Editors working live…",
    detail: `0/${actions.length} steps`,
  });

  // Short entrance beat so cursors visibly fly in from top
  await sleep(160);

  const telemetry: CommandTelemetry = {
    totalSteps: actions.length,
    captionsAdded: 0,
    sfxAdded: 0,
    stickersAdded: 0,
    fxApplied: 0,
    cutsMade: 0,
    elapsedMs: 0,
    logs: [],
  };

  for (let i = 0; i < actions.length; i++) {
    const act = actions[i];
    const meta = AGENT_META[act.category];
    const target = getZoneTargetPoint(meta.zone, i + 1);

    // Glide the active specialist cursor to its UI target zone + gently idle-drift peers
    const moving = useEditorStore.getState().aiCursors.map((cur, idx) => {
      if (cur.id === `cursor_${act.category}`) {
        return {
          ...cur,
          x: target.x,
          y: target.y,
          status: act.label,
          clicking: false,
        };
      }
      const peerZone = AGENT_META[uniqueCategories[idx] ?? "layout"].zone;
      const peerPt = getZoneTargetPoint(peerZone, i + idx + 2);
      return {
        ...cur,
        x: peerPt.x,
        y: peerPt.y,
        clicking: false,
      };
    });
    useEditorStore.getState().setAiCursors(moving);

    // Wait for smooth cursor glide
    await sleep(340);

    // Trigger click ripple and execute the actual edit
    useEditorStore.getState().setAiCursors(
      useEditorStore.getState().aiCursors.map((cur) =>
        cur.id === `cursor_${act.category}` ? { ...cur, clicking: true } : cur
      )
    );

    try {
      const detail = await act.run();
      if (act.category === "caption") telemetry.captionsAdded++;
      else if (act.category === "sfx") telemetry.sfxAdded++;
      else if (act.category === "sticker") telemetry.stickersAdded++;
      else if (act.category === "fx" || act.category === "motion" || act.category === "brand")
        telemetry.fxApplied++;
      else if (act.category === "cut") telemetry.cutsMade++;
      telemetry.logs.push({ label: act.label, detail, ok: true });
    } catch (err) {
      telemetry.logs.push({
        label: act.label,
        detail: err instanceof Error ? err.message : "Failed",
        ok: false,
      });
    }

    telemetry.elapsedMs = Math.round(performance.now() - startTs);
    useEditorStore.getState().setAiBanner({
      running: true,
      title: `${meta.role}: ${act.label}`,
      detail: `${i + 1}/${actions.length} steps`,
    });

    await sleep(240);
  }

  // Show final "Edit done" banner and fade cursors cleanly
  useEditorStore.getState().setAiCursors(
    useEditorStore.getState().aiCursors.map((cur) => ({
      ...cur,
      clicking: false,
      status: "Done",
    }))
  );
  useEditorStore.getState().setAiBanner({
    running: false,
    title: "Edit done",
    detail: `${telemetry.logs.length} steps • ${telemetry.fxApplied} FX • ${telemetry.captionsAdded} captions • ${telemetry.sfxAdded} SFX`,
  });

  setTimeout(() => {
    useEditorStore.getState().setAiCursors([]);
  }, 1100);
  setTimeout(() => {
    useEditorStore.getState().setAiBanner(null);
  }, 3000);

  return telemetry;
}

export interface ParsedCommandAction {
  id: string;
  label: string;
  category: "layout" | "fx" | "motion" | "caption" | "sfx" | "sticker" | "cut" | "brand";
  run: () => Promise<string>;
}

export interface CommandTelemetry {
  totalSteps: number;
  captionsAdded: number;
  sfxAdded: number;
  stickersAdded: number;
  fxApplied: number;
  cutsMade: number;
  elapsedMs: number;
  logs: Array<{ label: string; detail: string; ok: boolean }>;
}

export const AI_COMMAND_RECIPES: Array<{ title: string; prompt: string }> = [
  {
    title: "Viral Reel Polish",
    prompt: "switch to 9:16, apply vivid look, zoom in, add bold hook 'WAIT FOR IT', add whoosh at 0s",
  },
  {
    title: "Cinematic Cut",
    prompt: "apply cinematic look, add fades, zoom in, enable watermark",
  },
  {
    title: "Creator CTA Drop",
    prompt: "add subscribe sticker at 2s, add pop at 2s, add caption 'Follow for more tips' at 2s",
  },
  {
    title: "Tighten & Clean",
    prompt: "cut dead air, apply brand to captions, add ding at 0s",
  },
];

function extractTimeSeconds(clause: string, fallback: number): number {
  const m = /\bat\s+(\d+(?:\.\d+)?)\s*(?:s|sec|secs|seconds?)?\b/i.exec(clause);
  if (!m) return fallback;
  const val = parseFloat(m[1]);
  return Number.isFinite(val) && val >= 0 ? val : fallback;
}

function extractQuotedText(clause: string): string | null {
  const m = /['"\u201c\u201d]([^'"\u201c\u201d]+)['"\u201c\u201d]/.exec(clause);
  return m ? m[1].trim() : null;
}

function splitClauses(prompt: string): string[] {
  // Split on commas, semicolons, " then ", or " and " outside quotes
  const parts: string[] = [];
  let current = "";
  let inQuote: string | null = null;

  for (let i = 0; i < prompt.length; i++) {
    const ch = prompt[i];
    if ((ch === "'" || ch === '"') && !inQuote) {
      inQuote = ch;
      current += ch;
      continue;
    }
    if (inQuote && ch === inQuote) {
      inQuote = null;
      current += ch;
      continue;
    }
    if (!inQuote && (ch === "," || ch === ";" || ch === "\n")) {
      if (current.trim()) parts.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current.trim());

  // Further split unquoted " then " / " and "
  const expanded: string[] = [];
  for (const p of parts) {
    if (/['"]/.test(p)) {
      expanded.push(p);
    } else {
      for (const sub of p.split(/\s+(?:then|and)\s+/i)) {
        if (sub.trim()) expanded.push(sub.trim());
      }
    }
  }
  return expanded;
}

export function parseAiCommandPrompt(prompt: string): ParsedCommandAction[] {
  const clauses = splitClauses(prompt);
  const actions: ParsedCommandAction[] = [];
  let idx = 0;

  for (const rawClause of clauses) {
    const c = rawClause.toLowerCase();

    // 1. Aspect Ratio
    let ratio: AspectRatio | null = null;
    if (/\b9:16\b|\bvertical\b|\breels?\b|\btiktok\b|\bshorts?\b/.test(c)) ratio = "9:16";
    else if (/\b16:9\b|\blandscape\b|\byoutube\b|\bwidescreen\b/.test(c)) ratio = "16:9";
    else if (/\b1:1\b|\bsquare\b/.test(c)) ratio = "1:1";

    if (ratio) {
      const targetRatio = ratio;
      actions.push({
        id: `act_${idx++}`,
        label: `Aspect Ratio → ${targetRatio}`,
        category: "layout",
        run: async () => {
          useEditorStore.getState().setAspectRatio(targetRatio);
          return `Canvas resized to ${targetRatio}`;
        },
      });
      continue;
    }

    // 2. Color Look / Filter
    const filterMap: Array<{ re: RegExp; id: FilterPresetId; name: string }> = [
      { re: /\bcinematic\b/, id: "cinematic", name: "Cinematic" },
      { re: /\bvivid\b/, id: "vivid", name: "Vivid" },
      { re: /\bwarm\b|\bgolden\b/, id: "warm", name: "Golden Warm" },
      { re: /\bcool\b|\barctic\b/, id: "cool", name: "Arctic Cool" },
      { re: /\bnoir\b|\bblack\s*(?:&|and)?\s*white\b|\bb&w\b|\bgrayscale\b/, id: "noir", name: "Noir B&W" },
      { re: /\bvintage\b|\bretro\b/, id: "vintage", name: "Vintage" },
      { re: /\breset\s*color\b|\boriginal\s*look\b/, id: "none", name: "Original" },
    ];
    const filterHit = filterMap.find((f) => f.re.test(c));
    if (filterHit) {
      actions.push({
        id: `act_${idx++}`,
        label: `Filter → ${filterHit.name}`,
        category: "fx",
        run: async () => {
          const state = useEditorStore.getState();
          const selected = state.clips.find(
            (cl) => cl.id === state.selectedClipId && (cl.type === "video" || cl.type === "image")
          );
          if (selected && /\bselected\b/.test(c)) {
            state.applyFilterPreset(selected.id, filterHit.id);
            return `Applied ${filterHit.name} to ${selected.name}`;
          }
          state.applyFilterPresetToAllVideo(filterHit.id);
          return `Applied ${filterHit.name} look to all visual clips`;
        },
      });
      continue;
    }

    // 3. Keyframe Motion Presets
    const motionMap: Array<{ re: RegExp; id: KeyframePresetId; name: string }> = [
      { re: /\bpunch[\s-]*in\b/, id: "punch-in", name: "Punch-In" },
      { re: /\bzoom[\s-]*out\b/, id: "zoom-out", name: "Zoom Out" },
      { re: /\bzoom[\s-]*in\b|\bken\s*burns\b/, id: "zoom-in", name: "Zoom In" },
      { re: /\bpop[\s-]*in\b/, id: "pop-in", name: "Pop In" },
      { re: /\bpan[\s-]*right\b|\bpan\b/, id: "pan-right", name: "Pan Right" },
    ];
    const motionHit = motionMap.find((m) => m.re.test(c));
    if (motionHit) {
      actions.push({
        id: `act_${idx++}`,
        label: `Motion → ${motionHit.name}`,
        category: "motion",
        run: async () => {
          const state = useEditorStore.getState();
          const targets = state.clips.filter((cl) => cl.type === "video" || cl.type === "image");
          const selected = targets.find((cl) => cl.id === state.selectedClipId);
          const list = selected ? [selected] : targets;
          for (const cl of list) {
            state.applyKeyframePreset(cl.id, motionHit.id);
          }
          return `Applied ${motionHit.name} keyframes to ${list.length} clip${list.length === 1 ? "" : "s"}`;
        },
      });
      continue;
    }

    // 4. Text / Hook / Caption / Lower Third
    if (/\b(?:bold\s*)?hook\b|\btitle\b|\bcaption\b|\bsubtitle\b|\blower[\s-]*third\b/.test(c) && !/\bbrand\b/.test(c)) {
      let preset: TextPresetId = "caption";
      if (/\bhook\b/.test(c)) preset = "bold-hook";
      else if (/\btitle\b/.test(c)) preset = "title";
      else if (/\blower[\s-]*third\b/.test(c)) preset = "lower-third";

      const quoted = extractQuotedText(rawClause);
      actions.push({
        id: `act_${idx++}`,
        label: `Add ${preset === "bold-hook" ? "Bold Hook" : preset === "lower-third" ? "Lower Third" : preset === "title" ? "Title" : "Caption"}${quoted ? ` "${quoted.slice(0, 18)}"` : ""}`,
        category: "caption",
        run: async () => {
          const state = useEditorStore.getState();
          const start = extractTimeSeconds(rawClause, state.currentTime);
          const clip = state.addTextClip(
            preset,
            quoted ? { text: quoted } : undefined,
            start,
            3
          );
          return clip
            ? `Added "${clip.textStyle?.text}" on T1 at ${start.toFixed(1)}s`
            : "Could not add text clip";
        },
      });
      continue;
    }

    // 5. Creator SFX
    const sfxMap: Array<{ re: RegExp; id: SfxId; name: string }> = [
      { re: /\bwhoosh\b|\bswoosh\b/, id: "whoosh", name: "Whoosh" },
      { re: /\bpop\b/, id: "pop", name: "Pop" },
      { re: /\bclick\b/, id: "click", name: "UI Click" },
      { re: /\bding\b|\bchime\b/, id: "ding", name: "Ding" },
      { re: /\briser\b|\bsweep\b/, id: "riser", name: "Riser" },
    ];
    const sfxHit = sfxMap.find((s) => s.re.test(c));
    if (sfxHit) {
      actions.push({
        id: `act_${idx++}`,
        label: `SFX → ${sfxHit.name}`,
        category: "sfx",
        run: async () => {
          const state = useEditorStore.getState();
          const start = extractTimeSeconds(rawClause, state.currentTime);
          const asset = await createSfxAsset(sfxHit.id);
          state.addAsset(asset);
          const clip = state.addVoiceoverClipFromAsset(asset.id, start);
          return clip
            ? `Dropped SFX: ${sfxHit.name} at ${start.toFixed(1)}s`
            : "Could not add SFX";
        },
      });
      continue;
    }

    // 6. Stickers
    const stickerMap: Array<{ re: RegExp; id: StickerId; name: string }> = [
      { re: /\bsubscribe\b/, id: "subscribe", name: "Subscribe Pill" },
      { re: /\bfollow\b/, id: "follow", name: "Follow Badge" },
      { re: /\barrow\b|\bpointer\b/, id: "arrow", name: "Pointer Arrow" },
      { re: /\bhighlight\b|\bbox\b/, id: "highlight-box", name: "Highlight Box" },
      { re: /\brec\b/, id: "rec-live", name: "REC Indicator" },
      { re: /\bnew\s*(?:tag|badge)?\b/, id: "new-badge", name: "NEW Tag" },
      { re: /\bstar\b/, id: "star", name: "Star Burst" },
      { re: /\bspeech\b|\bbubble\b/, id: "speech-bubble", name: "Speech Bubble" },
    ];
    const stickerHit = stickerMap.find((s) => s.re.test(c));
    if (stickerHit) {
      actions.push({
        id: `act_${idx++}`,
        label: `Sticker → ${stickerHit.name}`,
        category: "sticker",
        run: async () => {
          const state = useEditorStore.getState();
          const start = extractTimeSeconds(rawClause, state.currentTime);
          const { asset, defaultScale } = await createStickerAsset(stickerHit.id);
          state.addAsset(asset);
          state.addOverlayClipFromAsset(asset.id, {
            scale: defaultScale,
            fadeIn: 0.2,
            fadeOut: 0.2,
            start,
          });
          return `Added ${stickerHit.name} on V2 at ${start.toFixed(1)}s`;
        },
      });
      continue;
    }

    // 7. Cut Dead Air
    if (/\bdead[\s-]*air\b|\bsilence\b|\bpauses?\b/.test(c)) {
      actions.push({
        id: `act_${idx++}`,
        label: "Cut Dead Air (Auto)",
        category: "cut",
        run: async () => {
          const state = useEditorStore.getState();
          const candidates = state.clips.filter(
            (cl) => cl.type === "audio" || cl.type === "video"
          );
          let totalSaved = 0;
          let totalSegs = 0;
          for (const cl of candidates) {
            const res = useEditorStore.getState().removeDeadAir(cl.id);
            totalSaved += res.savedSeconds;
            totalSegs += res.segments;
          }
          return totalSaved > 0
            ? `Trimmed ${totalSaved.toFixed(1)}s of silence (${totalSegs} segments)`
            : "Scanned audio — no long pauses detected";
        },
      });
      continue;
    }

    // 8. Split at time / playhead
    if (/\bsplit\b|\bcut\s+at\b/.test(c)) {
      actions.push({
        id: `act_${idx++}`,
        label: "Split Clip",
        category: "cut",
        run: async () => {
          const state = useEditorStore.getState();
          const t = extractTimeSeconds(rawClause, state.currentTime);
          state.setCurrentTime(t);
          const ok = useEditorStore.getState().splitAtPlayhead();
          return ok ? `Split clip at ${t.toFixed(1)}s` : `No clip to split at ${t.toFixed(1)}s`;
        },
      });
      continue;
    }

    // 9. Fade In / Fade Out
    if (/\bfade\b|\bfades\b/.test(c)) {
      actions.push({
        id: `act_${idx++}`,
        label: "Add Fade In/Out",
        category: "fx",
        run: async () => {
          const state = useEditorStore.getState();
          const visuals = state.clips.filter(
            (cl) => cl.type === "video" || cl.type === "image" || cl.type === "audio"
          );
          for (const cl of visuals) {
            state.updateClip(cl.id, { fadeIn: 0.4, fadeOut: 0.4 }, true);
          }
          return `Added 0.4s fade-in/out to ${visuals.length} clip${visuals.length === 1 ? "" : "s"}`;
        },
      });
      continue;
    }

    // 10. Brand Watermark & Brand Caption Sync
    if (/\bwatermark\b/.test(c)) {
      const enable = !/\bhide\b|\bdisable\b|\boff\b|\bremove\b/.test(c);
      actions.push({
        id: `act_${idx++}`,
        label: enable ? "Enable Watermark" : "Hide Watermark",
        category: "brand",
        run: async () => {
          useEditorStore.getState().updateBrandKit({ enabled: enable });
          return enable ? "Corner watermark enabled" : "Corner watermark hidden";
        },
      });
      continue;
    }

    if (/\bbrand\b/.test(c)) {
      actions.push({
        id: `act_${idx++}`,
        label: "Apply Brand to Captions",
        category: "brand",
        run: async () => {
          const n = useEditorStore.getState().applyBrandKitToCaptions();
          return n > 0
            ? `Styled ${n} caption${n === 1 ? "" : "s"} with Brand Kit`
            : "No captions on T1 to style";
        },
      });
    }
  }

  return actions;
}

export async function executeAiCommandActions(
  actions: ParsedCommandAction[],
  onStep?: (telemetry: CommandTelemetry) => void
): Promise<CommandTelemetry> {
  const startTs = performance.now();
  const telemetry: CommandTelemetry = {
    totalSteps: actions.length,
    captionsAdded: 0,
    sfxAdded: 0,
    stickersAdded: 0,
    fxApplied: 0,
    cutsMade: 0,
    elapsedMs: 0,
    logs: [],
  };

  for (const act of actions) {
    try {
      const detail = await act.run();
      if (act.category === "caption") telemetry.captionsAdded++;
      else if (act.category === "sfx") telemetry.sfxAdded++;
      else if (act.category === "sticker") telemetry.stickersAdded++;
      else if (act.category === "fx" || act.category === "motion" || act.category === "brand")
        telemetry.fxApplied++;
      else if (act.category === "cut") telemetry.cutsMade++;

      telemetry.logs.push({ label: act.label, detail, ok: true });
    } catch (err) {
      telemetry.logs.push({
        label: act.label,
        detail: err instanceof Error ? err.message : "Failed",
        ok: false,
      });
    }
    telemetry.elapsedMs = Math.round(performance.now() - startTs);
    onStep?.({ ...telemetry, logs: [...telemetry.logs] });
  }

  return telemetry;
}
