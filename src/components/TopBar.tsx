"use client";

import React from "react";
import {
  CheckCircle2,
  Download,
  FilePlus2,
  Film,
  Flag,
  FolderKanban,
  Keyboard,
  Loader2,
  Redo2,
  Sparkles,
  Undo2,
  Wand2,
} from "lucide-react";
import { McpConnectButton } from "@/components/McpConnectButton";
import { useEditorStore } from "@/store/useEditorStore";
import { AspectRatio } from "@/types/editor";

export type SaveStatus = "idle" | "saving" | "saved";

interface TopBarProps {
  saveStatus: SaveStatus;
  onNewProject: () => void;
  onOpenAiCommand: () => void;
  onOpenProjects: () => void;
  onOpenBrandKit: () => void;
  onOpenReview: () => void;
  onOpenShortcuts: () => void;
  onOpenExport: () => void;
}

const RATIOS: AspectRatio[] = ["16:9", "9:16", "1:1"];

export function TopBar({
  saveStatus,
  onNewProject,
  onOpenAiCommand,
  onOpenProjects,
  onOpenBrandKit,
  onOpenReview,
  onOpenShortcuts,
  onOpenExport,
}: TopBarProps) {
  const projectName = useEditorStore((s) => s.projectName);
  const setProjectName = useEditorStore((s) => s.setProjectName);
  const aspectRatio = useEditorStore((s) => s.aspectRatio);
  const setAspectRatio = useEditorStore((s) => s.setAspectRatio);
  const pastCount = useEditorStore((s) => s.past.length);
  const futureCount = useEditorStore((s) => s.future.length);
  const clipsCount = useEditorStore((s) => s.clips.length);
  const brandEnabled = useEditorStore((s) => s.brandKit.enabled);
  const openReviewCount = useEditorStore(
    (s) => s.reviewNotes.filter((n) => !n.resolved).length
  );
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);

  return (
    <header className="h-12 shrink-0 border-b border-[#262a34] bg-[#13151a] px-4 flex items-center justify-between gap-4">
      {/* Brand + Project Name + Save Status */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#00d4ff] to-[#3b82f6] flex items-center justify-center shadow-sm shadow-cyan-500/20">
            <Film className="w-4 h-4 text-[#07111a]" strokeWidth={2.5} />
          </div>
          <span className="font-semibold text-sm tracking-tight text-white">
            CutFlow
          </span>
        </div>

        <span className="text-[#3b404e]">/</span>

        <input
          type="text"
          value={projectName}
          onChange={(e) => setProjectName(e.target.value)}
          aria-label="Project name"
          className="bg-transparent text-sm text-slate-200 font-medium px-2 py-1 rounded hover:bg-[#1e222b] focus:bg-[#1e222b] focus:outline-none focus:ring-1 focus:ring-[#00d4ff]/60 w-36 truncate"
        />

        {saveStatus === "saving" && (
          <span className="flex items-center gap-1 text-[11px] text-slate-400 shrink-0">
            <Loader2 className="w-3 h-3 animate-spin text-[#00d4ff]" />
            Saving
          </span>
        )}
        {saveStatus === "saved" && (
          <span className="flex items-center gap-1 text-[11px] text-emerald-400/90 shrink-0">
            <CheckCircle2 className="w-3 h-3" />
            Saved
          </span>
        )}
      </div>

      {/* Center: Aspect Ratio & Undo/Redo */}
      <div className="flex items-center gap-3">
        <div className="flex items-center bg-[#1b1e26] rounded-lg p-0.5 border border-[#2a2e39]">
          {RATIOS.map((ratio) => (
            <button
              key={ratio}
              onClick={() => setAspectRatio(ratio)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                aspectRatio === ratio
                  ? "bg-[#2c3240] text-[#00d4ff] shadow-xs"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {ratio}
            </button>
          ))}
        </div>

        <div className="h-5 w-px bg-[#282c36]" />

        <div className="flex items-center gap-1">
          <button
            onClick={undo}
            disabled={pastCount === 0}
            title="Undo (Cmd+Z)"
            className="p-1.5 rounded-md text-slate-300 hover:bg-[#222630] disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            onClick={redo}
            disabled={futureCount === 0}
            title="Redo (Cmd+Shift+Z)"
            className="p-1.5 rounded-md text-slate-300 hover:bg-[#222630] disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Right: AI Edit + Projects + Brand + Review + Shortcuts + New + Export */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          onClick={onOpenAiCommand}
          title="AI Command Bar (Cmd+K)"
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-[#00d4ff]/20 to-violet-500/20 hover:from-[#00d4ff]/30 hover:to-violet-500/30 border border-[#00d4ff]/40 text-cyan-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
        >
          <Wand2 className="w-3.5 h-3.5 text-[#00d4ff] shrink-0" />
          AI Edit
        </button>

        <McpConnectButton />

        <button
          onClick={onOpenProjects}
          title="Manage saved projects"
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1d212b] hover:bg-[#272c39] border border-[#2d3240] text-slate-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
        >
          <FolderKanban className="w-3.5 h-3.5 text-[#00d4ff] shrink-0" />
          Projects
        </button>

        <button
          onClick={onOpenBrandKit}
          title="Brand Kit & Watermark"
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1d212b] hover:bg-[#272c39] border border-[#2d3240] text-slate-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
        >
          <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          Brand
          {brandEnabled && (
            <span className="w-1.5 h-1.5 rounded-full bg-[#00d4ff]" />
          )}
        </button>

        <button
          onClick={onOpenReview}
          title="Timestamped Review Notes (M)"
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1d212b] hover:bg-[#272c39] border border-[#2d3240] text-slate-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
        >
          <Flag className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          Review
          {openReviewCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-bold leading-4">
              {openReviewCount}
            </span>
          )}
        </button>

        <button
          onClick={onOpenShortcuts}
          title="Keyboard shortcuts (?)"
          className="p-1.5 rounded-lg bg-[#1d212b] hover:bg-[#272c39] border border-[#2d3240] text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
        >
          <Keyboard className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={onNewProject}
          title="Start a new empty project"
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1d212b] hover:bg-[#272c39] border border-[#2d3240] text-slate-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
        >
          <FilePlus2 className="w-3.5 h-3.5 text-slate-300 shrink-0" />
          New
        </button>

        <button
          onClick={onOpenExport}
          disabled={clipsCount === 0}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#00d4ff] hover:bg-[#2be0ff] active:bg-[#00b8de] text-[#06131c] font-semibold text-xs transition-colors disabled:opacity-40 disabled:pointer-events-none cursor-pointer shadow-sm shadow-cyan-500/20 whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5 shrink-0" strokeWidth={2.5} />
          Export MP4
        </button>
      </div>
    </header>
  );
}
