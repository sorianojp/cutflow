"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Loader2, Sparkles, Wand2, X } from "lucide-react";
import {
  AI_COMMAND_RECIPES,
  CommandTelemetry,
  executeAiCommandActions,
  executeAiCommandWithCursors,
  parseAiCommandPrompt,
} from "@/lib/aiCommand";

interface AiCommandModalProps {
  open: boolean;
  onClose: () => void;
}

export function AiCommandModal({ open, onClose }: AiCommandModalProps) {
  const [prompt, setPrompt] = useState("");
  const [running, setRunning] = useState(false);
  const [liveCursors, setLiveCursors] = useState(true);
  const [telemetry, setTelemetry] = useState<CommandTelemetry | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTelemetry(null);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open]);

  const parsedActions = useMemo(() => parseAiCommandPrompt(prompt), [prompt]);

  if (!open) return null;

  const handleRun = async (overridePrompt?: string) => {
    const activePrompt = overridePrompt ?? prompt;
    const actions = parseAiCommandPrompt(activePrompt);
    if (actions.length === 0 || running) return;

    if (overridePrompt) setPrompt(overridePrompt);

    if (liveCursors) {
      // Collapse modal immediately so the user can watch the multi-agent AI cursors work live!
      onClose();
      void executeAiCommandWithCursors(actions);
      return;
    }

    setRunning(true);
    setTelemetry(null);

    try {
      const result = await executeAiCommandActions(actions, (live) => {
        setTelemetry(live);
      });
      setTelemetry(result);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-start justify-center pt-[12vh] p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl bg-[#151821] border border-[#2d3446] shadow-2xl overflow-hidden"
      >
        {/* Spotlight Input Header */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleRun();
          }}
          className="px-4 py-3 border-b border-[#242936] flex items-center gap-3 bg-[#12151d]"
        >
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#00d4ff] to-violet-500 flex items-center justify-center shrink-0">
            <Wand2 className="w-4 h-4 text-slate-950" strokeWidth={2.5} />
          </div>
          <input
            ref={inputRef}
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            disabled={running}
            placeholder="Describe your edit... e.g. switch to 9:16, cinematic look, zoom in, add whoosh at 2s"
            className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={parsedActions.length === 0 || running}
            className="px-3 py-1.5 rounded-lg bg-[#00d4ff] hover:bg-[#2be0ff] text-[#06131c] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-35 cursor-pointer shrink-0 transition-colors"
          >
            {running ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Running
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                Run ({parsedActions.length})
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-[#242936] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </form>

        {/* Body */}
        <div className="p-4 space-y-4 max-h-[65vh] overflow-y-auto">
          {/* Live Parsed Action Plan Preview */}
          {parsedActions.length > 0 && !telemetry && (
            <div className="space-y-1.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Planned Edits ({parsedActions.length} steps)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {parsedActions.map((act) => (
                  <span
                    key={act.id}
                    className="px-2 py-1 rounded-md bg-[#1d2433] border border-[#2d384f] text-[11px] text-cyan-200 font-medium"
                  >
                    {act.label}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Live Telemetry Result Panel (Dropcut-style) */}
          {telemetry && (
            <div className="rounded-xl bg-[#10131a] border border-emerald-500/30 p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-emerald-300 text-xs font-semibold">
                  <CheckCircle2 className="w-4 h-4" />
                  {running ? "Executing edits..." : "Edit done"}
                </div>
                <span className="text-[11px] font-mono text-slate-400">
                  {telemetry.logs.length}/{telemetry.totalSteps} steps • {telemetry.elapsedMs}ms
                </span>
              </div>

              {/* Telemetry Counters */}
              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="rounded-lg bg-[#171b24] py-1.5 px-2">
                  <p className="text-sm font-bold font-mono text-cyan-300">
                    {telemetry.fxApplied}
                  </p>
                  <p className="text-[10px] text-slate-400">FX / Motion</p>
                </div>
                <div className="rounded-lg bg-[#171b24] py-1.5 px-2">
                  <p className="text-sm font-bold font-mono text-amber-300">
                    {telemetry.captionsAdded}
                  </p>
                  <p className="text-[10px] text-slate-400">Captions</p>
                </div>
                <div className="rounded-lg bg-[#171b24] py-1.5 px-2">
                  <p className="text-sm font-bold font-mono text-emerald-300">
                    {telemetry.sfxAdded}
                  </p>
                  <p className="text-[10px] text-slate-400">SFX</p>
                </div>
                <div className="rounded-lg bg-[#171b24] py-1.5 px-2">
                  <p className="text-sm font-bold font-mono text-violet-300">
                    {telemetry.stickersAdded + telemetry.cutsMade}
                  </p>
                  <p className="text-[10px] text-slate-400">Stickers / Cuts</p>
                </div>
              </div>

              {/* Step Log */}
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {telemetry.logs.map((entry, idx) => (
                  <div
                    key={`${entry.label}_${idx}`}
                    className="flex items-center justify-between gap-2 text-[11px] px-2 py-1 rounded bg-[#161a23]"
                  >
                    <span className="font-medium text-slate-200 truncate">
                      {entry.label}
                    </span>
                    <span className="text-slate-400 truncate max-w-[240px]">
                      {entry.detail}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* One-Click Recipes */}
          <div className="space-y-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              One-Click Edit Recipes
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {AI_COMMAND_RECIPES.map((recipe) => (
                <button
                  key={recipe.title}
                  type="button"
                  disabled={running}
                  onClick={() => handleRun(recipe.prompt)}
                  className="text-left p-2.5 rounded-xl bg-[#1a1f2a] hover:bg-[#222938] border border-[#2a3142] hover:border-[#00d4ff]/50 transition-colors cursor-pointer disabled:opacity-40"
                >
                  <p className="text-xs font-semibold text-white">{recipe.title}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">
                    {recipe.prompt}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-[#242936] bg-[#12151d] flex items-center justify-between gap-3 text-[11px] text-slate-400">
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={liveCursors}
              onChange={(e) => setLiveCursors(e.target.checked)}
              className="accent-[#00d4ff] w-3.5 h-3.5 cursor-pointer"
            />
            <span className="text-slate-200 font-medium">
              Watch live AI cursors
            </span>
            <span className="text-slate-500 hidden sm:inline">
              (multi-agent choreography on canvas & timeline)
            </span>
          </label>
          <kbd className="px-1.5 py-0.5 rounded bg-[#232836] text-cyan-200 font-mono text-[10px] shrink-0">
            ⌘K
          </kbd>
        </div>
      </div>
    </div>
  );
}
