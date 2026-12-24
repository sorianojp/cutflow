"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  ClipboardCopy,
  Flag,
  Plus,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { useEditorStore } from "@/store/useEditorStore";
import { formatTimecode } from "@/lib/format";
import { createSfxAsset, SfxId } from "@/lib/sfx";
import { ReviewNote } from "@/types/editor";

interface ReviewNotesModalProps {
  open: boolean;
  onClose: () => void;
}

const QUICK_TAGS = [
  "Cut pause here",
  "Add whoosh SFX",
  "Add pop SFX",
  "Punch-in zoom",
  "Make hook bigger",
];

function detectSmartAction(text: string): { label: string; kind: "sfx" | "zoom" | "split"; sfxId?: SfxId } | null {
  const lower = text.toLowerCase();
  if (lower.includes("whoosh") || lower.includes("swoosh")) {
    return { label: "Add Whoosh", kind: "sfx", sfxId: "whoosh" };
  }
  if (lower.includes("pop")) {
    return { label: "Add Pop", kind: "sfx", sfxId: "pop" };
  }
  if (lower.includes("ding") || lower.includes("chime")) {
    return { label: "Add Ding", kind: "sfx", sfxId: "ding" };
  }
  if (lower.includes("riser")) {
    return { label: "Add Riser", kind: "sfx", sfxId: "riser" };
  }
  if (lower.includes("click")) {
    return { label: "Add Click", kind: "sfx", sfxId: "click" };
  }
  if (lower.includes("zoom") || lower.includes("punch")) {
    return { label: "Apply Punch-In", kind: "zoom" };
  }
  if (lower.includes("cut") || lower.includes("split")) {
    return { label: "Split Here", kind: "split" };
  }
  return null;
}

export function ReviewNotesModal({ open, onClose }: ReviewNotesModalProps) {
  const currentTime = useEditorStore((s) => s.currentTime);
  const projectName = useEditorStore((s) => s.projectName);
  const reviewNotes = useEditorStore((s) => s.reviewNotes);
  const addReviewNote = useEditorStore((s) => s.addReviewNote);
  const toggleReviewNoteResolved = useEditorStore((s) => s.toggleReviewNoteResolved);
  const deleteReviewNote = useEditorStore((s) => s.deleteReviewNote);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);

  const [draft, setDraft] = useState("");
  const [copied, setCopied] = useState(false);
  const [busyNoteId, setBusyNoteId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open]);

  if (!open) return null;

  const handleAdd = (textOverride?: string) => {
    const content = (textOverride ?? draft).trim();
    if (!content) return;
    addReviewNote(useEditorStore.getState().currentTime, content);
    if (!textOverride) setDraft("");
  };

  const handleCopyBrief = async () => {
    const openNotes = reviewNotes.filter((n) => !n.resolved);
    const list = openNotes.length > 0 ? openNotes : reviewNotes;
    if (list.length === 0) return;

    const lines = [
      `# CutFlow Review Notes — ${projectName}`,
      ...list.map((n) => `- [${formatTimecode(n.time)}] ${n.text}`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard fallback ignored
    }
  };

  const handleSmartApply = async (note: ReviewNote) => {
    const action = detectSmartAction(note.text);
    if (!action) return;

    setBusyNoteId(note.id);
    try {
      const state = useEditorStore.getState();
      state.setIsPlaying(false);
      state.setCurrentTime(note.time);

      if (action.kind === "sfx" && action.sfxId) {
        const asset = await createSfxAsset(action.sfxId);
        state.addAsset(asset);
        state.addVoiceoverClipFromAsset(asset.id, note.time);
      } else if (action.kind === "split") {
        state.splitAtPlayhead();
      } else if (action.kind === "zoom") {
        const visualClip = state.clips.find(
          (c) =>
            (c.type === "video" || c.type === "image") &&
            note.time >= c.start &&
            note.time < c.start + c.duration
        );
        if (visualClip) {
          state.applyKeyframePreset(visualClip.id, "punch-in");
        }
      }

      if (!note.resolved) {
        state.toggleReviewNoteResolved(note.id);
      }
    } finally {
      setBusyNoteId(null);
    }
  };

  const unresolvedCount = reviewNotes.filter((n) => !n.resolved).length;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex justify-end"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md h-full bg-[#151820] border-l border-[#2a2f3d] shadow-2xl flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#242834] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Flag className="w-4 h-4 text-rose-400" />
            <h2 className="text-sm font-semibold text-white">
              Review Notes (RVS)
            </h2>
            <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 text-[10px] font-mono">
              {unresolvedCount} open
            </span>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-[#252a36] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Add Note at Playhead */}
        <div className="p-4 border-b border-[#222632] space-y-2.5 bg-[#12151c]">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-400">Mark at playhead</span>
            <span className="font-mono text-[#00d4ff] font-semibold">
              {formatTimecode(currentTime)}
            </span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAdd();
            }}
            className="flex gap-2"
          >
            <input
              ref={inputRef}
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="e.g. Cut pause here, add whoosh SFX..."
              className="flex-1 rounded-lg bg-[#1b1f29] border border-[#2d3344] px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#00d4ff]"
            />
            <button
              type="submit"
              disabled={!draft.trim()}
              className="px-3 py-1.5 rounded-lg bg-[#00d4ff] hover:bg-[#2be0ff] text-[#06131c] text-xs font-semibold flex items-center gap-1 disabled:opacity-40 cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
              Mark
            </button>
          </form>

          <div className="flex flex-wrap gap-1">
            {QUICK_TAGS.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => handleAdd(tag)}
                className="px-2 py-0.5 rounded-md bg-[#1d222e] hover:bg-[#283042] border border-[#2c3345] text-[10px] text-slate-300 transition-colors cursor-pointer"
              >
                + {tag}
              </button>
            ))}
          </div>
        </div>

        {/* Notes List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {reviewNotes.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 text-slate-500">
              <Flag className="w-6 h-6 text-slate-600 mb-2" />
              <p className="text-xs font-medium text-slate-400">No review notes yet</p>
              <p className="text-[11px] mt-1">
                Scrub to any timestamp, press <kbd className="px-1 py-0.5 rounded bg-[#232836] text-cyan-300 font-mono text-[10px]">M</kbd>, and leave a note. Notes with &ldquo;whoosh&rdquo;, &ldquo;pop&rdquo;, &ldquo;zoom&rdquo;, or &ldquo;cut&rdquo; can even auto-apply!
              </p>
            </div>
          ) : (
            reviewNotes.map((note) => {
              const smart = detectSmartAction(note.text);
              return (
                <div
                  key={note.id}
                  className={`rounded-xl border p-3 space-y-2 transition-colors ${
                    note.resolved
                      ? "bg-[#12151b]/70 border-[#222632] opacity-65"
                      : "bg-[#1a1e28] border-[#2b3142]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      onClick={() => {
                        setIsPlaying(false);
                        setCurrentTime(note.time);
                      }}
                      title="Jump playhead to note"
                      className="px-2 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 font-mono text-[11px] font-semibold cursor-pointer shrink-0"
                    >
                      {formatTimecode(note.time)}
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => toggleReviewNoteResolved(note.id)}
                        title={note.resolved ? "Reopen note" : "Mark resolved"}
                        className={`p-1 rounded hover:bg-[#272d3d] cursor-pointer ${
                          note.resolved ? "text-emerald-400" : "text-slate-400 hover:text-emerald-300"
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => deleteReviewNote(note.id)}
                        title="Delete note"
                        className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-[#272d3d] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <p
                    className={`text-xs ${
                      note.resolved ? "line-through text-slate-400" : "text-slate-100"
                    }`}
                  >
                    {note.text}
                  </p>

                  {smart && !note.resolved && (
                    <button
                      onClick={() => handleSmartApply(note)}
                      disabled={busyNoteId === note.id}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-[11px] font-medium text-emerald-300 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Wand2 className="w-3 h-3" />
                      {busyNoteId === note.id ? "Applying…" : smart.label}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-[#242834] bg-[#12151c] flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500">
            Shortcut: <kbd className="px-1 py-0.5 rounded bg-[#232836] text-cyan-200 font-mono text-[10px]">M</kbd> to mark
          </span>

          <button
            onClick={handleCopyBrief}
            disabled={reviewNotes.length === 0}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold disabled:opacity-40 cursor-pointer transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                Copied Notes
              </>
            ) : (
              <>
                <ClipboardCopy className="w-3.5 h-3.5" />
                Copy AI Notes
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
