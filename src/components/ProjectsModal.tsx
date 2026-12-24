"use client";

import React, { useEffect, useState } from "react";
import { Copy, Film, FolderKanban, Plus, Trash2, X } from "lucide-react";
import {
  deleteProjectFromDB,
  duplicateProjectInDB,
  listProjectsFromDB,
  ProjectSummary,
} from "@/lib/persistence";
import { formatShortDuration } from "@/lib/format";

interface ProjectsModalProps {
  open: boolean;
  activeProjectId: string;
  onClose: () => void;
  onSelectProject: (projectId: string) => Promise<void>;
  onCreateNewProject: () => Promise<void>;
  onActiveDeleted: () => Promise<void>;
}

function formatSavedAgo(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 10) return "Just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ts).toLocaleDateString();
}

export function ProjectsModal({
  open,
  activeProjectId,
  onClose,
  onSelectProject,
  onCreateNewProject,
  onActiveDeleted,
}: ProjectsModalProps) {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = async () => {
    setLoading(true);
    try {
      const list = await listProjectsFromDB();
      setProjects(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      refresh();
    }
  }, [open]);

  if (!open) return null;

  const handleDuplicate = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setBusyId(id);
    try {
      await duplicateProjectInDB(id);
      await refresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (e: React.MouseEvent, proj: ProjectSummary) => {
    e.stopPropagation();
    const ok = window.confirm(`Delete "${proj.projectName}" permanently?`);
    if (!ok) return;
    setBusyId(proj.id);
    try {
      await deleteProjectFromDB(proj.id);
      if (proj.id === activeProjectId) {
        await onActiveDeleted();
      }
      await refresh();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl bg-[#161920] border border-[#2a2f3d] shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#242834] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FolderKanban className="w-4 h-4 text-[#00d4ff]" />
            <h2 className="text-sm font-semibold text-white">Projects</h2>
            <span className="px-1.5 py-0.5 rounded bg-[#232836] text-slate-300 text-[10px] font-mono">
              {projects.length}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={async () => {
                await onCreateNewProject();
                onClose();
              }}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#00d4ff] hover:bg-[#2be0ff] text-[#06131c] text-xs font-semibold transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
              New Project
            </button>
            <button
              onClick={onClose}
              className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-[#252a36] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Project List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {loading && projects.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-8">Loading projects…</p>
          ) : projects.length === 0 ? (
            <div className="text-center py-10 text-slate-400 space-y-1.5">
              <Film className="w-6 h-6 mx-auto text-slate-500" />
              <p className="text-xs font-medium text-slate-300">No saved projects yet</p>
              <p className="text-[11px] text-slate-500">
                Projects auto-save here as soon as you add media, text, or rename your timeline.
              </p>
            </div>
          ) : (
            projects.map((proj) => {
              const isActive = proj.id === activeProjectId;
              const isBusy = busyId === proj.id;
              return (
                <div
                  key={proj.id}
                  onClick={async () => {
                    if (isActive) {
                      onClose();
                      return;
                    }
                    setBusyId(proj.id);
                    try {
                      await onSelectProject(proj.id);
                      onClose();
                    } finally {
                      setBusyId(null);
                    }
                  }}
                  className={`group rounded-xl border p-3.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    isActive
                      ? "bg-[#1a2230] border-[#00d4ff]/60"
                      : "bg-[#1a1e28] border-[#292f3e] hover:border-slate-500"
                  } ${isBusy ? "opacity-50 pointer-events-none" : ""}`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-white truncate">
                        {proj.projectName}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[#252b3b] text-[10px] font-mono text-slate-300 shrink-0">
                        {proj.aspectRatio}
                      </span>
                      {isActive && (
                        <span className="px-1.5 py-0.5 rounded bg-[#00d4ff]/15 text-[#00d4ff] text-[10px] font-semibold shrink-0">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 font-mono">
                      {proj.clipCount} {proj.clipCount === 1 ? "clip" : "clips"} •{" "}
                      {formatShortDuration(proj.duration)} • Saved {formatSavedAgo(proj.savedAt)}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={(e) => handleDuplicate(e, proj.id)}
                      title="Duplicate project"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#272e3f] transition-colors cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={(e) => handleDelete(e, proj)}
                      title="Delete project"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/15 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
