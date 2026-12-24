"use client";

import React, { useEffect, useRef, useState } from "react";
import { TopBar, SaveStatus } from "@/components/TopBar";
import { MediaBin } from "@/components/MediaBin";
import { PreviewPlayer } from "@/components/PreviewPlayer";
import { Inspector } from "@/components/Inspector";
import { Timeline } from "@/components/Timeline";
import { ExportModal } from "@/components/ExportModal";
import { ShortcutsModal } from "@/components/ShortcutsModal";
import { VoiceoverModal } from "@/components/VoiceoverModal";
import { ReviewNotesModal } from "@/components/ReviewNotesModal";
import { ProjectsModal } from "@/components/ProjectsModal";
import { BrandKitModal } from "@/components/BrandKitModal";
import { AiCommandModal } from "@/components/AiCommandModal";
import { AiCursorOverlay } from "@/components/AiCursorOverlay";
import { useEditorStore } from "@/store/useEditorStore";
import { loadBrandKitFromStorage } from "@/lib/brandKit";
import {
  loadProjectFromDB,
  saveProjectToDB,
  setActiveProjectId,
} from "@/lib/persistence";
import { generateId } from "@/lib/format";

export function EditorShell() {
  const [exportOpen, setExportOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [voiceoverOpen, setVoiceoverOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [brandKitOpen, setBrandKitOpen] = useState(false);
  const [aiCommandOpen, setAiCommandOpen] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const activeProjectId = useEditorStore((s) => s.projectId);
  const isHydratingRef = useRef(true);

  // Auto-restore saved project from IndexedDB on mount + debounced auto-save
  useEffect(() => {
    useEditorStore.getState().setBrandKit(loadBrandKitFromStorage());
    let active = true;
    let saveTimer: ReturnType<typeof setTimeout> | null = null;

    loadProjectFromDB()
      .then((saved) => {
        if (!active) return;
        if (
          saved &&
          (saved.assets.length > 0 ||
            saved.clips.length > 0 ||
            saved.projectName !== "Untitled Project")
        ) {
          useEditorStore.getState().hydrateProject(saved);
          setSaveStatus("saved");
        }
      })
      .finally(() => {
        if (active) isHydratingRef.current = false;
      });

    let prevRef = {
      projectName: useEditorStore.getState().projectName,
      aspectRatio: useEditorStore.getState().aspectRatio,
      assets: useEditorStore.getState().assets,
      tracks: useEditorStore.getState().tracks,
      clips: useEditorStore.getState().clips,
      reviewNotes: useEditorStore.getState().reviewNotes,
    };

    const unsubscribe = useEditorStore.subscribe((state) => {
      if (isHydratingRef.current) {
        prevRef = {
          projectName: state.projectName,
          aspectRatio: state.aspectRatio,
          assets: state.assets,
          tracks: state.tracks,
          clips: state.clips,
          reviewNotes: state.reviewNotes,
        };
        return;
      }

      const changed =
        state.projectName !== prevRef.projectName ||
        state.aspectRatio !== prevRef.aspectRatio ||
        state.assets !== prevRef.assets ||
        state.tracks !== prevRef.tracks ||
        state.clips !== prevRef.clips ||
        state.reviewNotes !== prevRef.reviewNotes;

      if (!changed) return;

      prevRef = {
        projectName: state.projectName,
        aspectRatio: state.aspectRatio,
        assets: state.assets,
        tracks: state.tracks,
        clips: state.clips,
        reviewNotes: state.reviewNotes,
      };

      setSaveStatus("saving");
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        const current = useEditorStore.getState();
        saveProjectToDB({
          projectId: current.projectId,
          projectName: current.projectName,
          aspectRatio: current.aspectRatio,
          assets: current.assets,
          tracks: current.tracks,
          clips: current.clips,
          reviewNotes: current.reviewNotes,
        })
          .then(() => {
            if (active) setSaveStatus("saved");
          })
          .catch(() => {
            if (active) setSaveStatus("idle");
          });
      }, 600);
    });

    return () => {
      active = false;
      unsubscribe();
      if (saveTimer) clearTimeout(saveTimer);
    };
  }, []);

  // Global keyboard shortcuts (Space, S, Backspace/Delete, Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Allow Cmd/Ctrl+K even from inputs
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setAiCommandOpen((prev) => !prev);
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      const state = useEditorStore.getState();

      if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }

      if (e.key === "Escape") {
        setShortcutsOpen(false);
        setReviewOpen(false);
        setProjectsOpen(false);
        setBrandKitOpen(false);
        setAiCommandOpen(false);
        return;
      }

      if (e.key.toLowerCase() === "m" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        state.setIsPlaying(false);
        setReviewOpen(true);
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        state.togglePlaying();
        return;
      }

      if (e.key.toLowerCase() === "l" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        state.toggleLooping();
        return;
      }

      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        const step = e.shiftKey ? 1 : 1 / 30;
        const delta = e.key === "ArrowRight" ? step : -step;
        state.setIsPlaying(false);
        state.setCurrentTime(Math.max(0, state.currentTime + delta));
        return;
      }

      if (e.key === "0" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        state.setIsPlaying(false);
        state.setCurrentTime(0);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) state.redo();
        else state.undo();
        return;
      }

      if (e.key.toLowerCase() === "s" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        state.splitAtPlayhead();
        return;
      }

      if (
        (e.key === "Backspace" || e.key === "Delete") &&
        state.selectedClipId
      ) {
        e.preventDefault();
        if (e.shiftKey) {
          state.rippleDeleteClip(state.selectedClipId);
        } else {
          state.deleteClip(state.selectedClipId);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const flushCurrentProject = async () => {
    const current = useEditorStore.getState();
    if (
      current.clips.length > 0 ||
      current.assets.length > 0 ||
      current.projectName !== "Untitled Project"
    ) {
      await saveProjectToDB({
        projectId: current.projectId,
        projectName: current.projectName,
        aspectRatio: current.aspectRatio,
        assets: current.assets,
        tracks: current.tracks,
        clips: current.clips,
        reviewNotes: current.reviewNotes,
      }).catch(() => {});
    }
  };

  const handleNewProject = async () => {
    await flushCurrentProject();
    isHydratingRef.current = true;
    const newId = generateId("proj");
    useEditorStore.getState().resetProject(newId);
    setActiveProjectId(newId);
    setSaveStatus("idle");
    isHydratingRef.current = false;
  };

  const handleSelectProject = async (targetId: string) => {
    await flushCurrentProject();
    isHydratingRef.current = true;
    try {
      const loaded = await loadProjectFromDB(targetId);
      if (loaded) {
        useEditorStore.getState().hydrateProject(loaded);
        setSaveStatus("saved");
      }
    } finally {
      isHydratingRef.current = false;
    }
  };

  const handleActiveProjectDeleted = async () => {
    isHydratingRef.current = true;
    try {
      const next = await loadProjectFromDB();
      if (next) {
        useEditorStore.getState().hydrateProject(next);
        setSaveStatus("saved");
      } else {
        const newId = generateId("proj");
        useEditorStore.getState().resetProject(newId);
        setActiveProjectId(newId);
        setSaveStatus("idle");
      }
    } finally {
      isHydratingRef.current = false;
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0d0e11] text-slate-100 overflow-hidden">
      <TopBar
        saveStatus={saveStatus}
        onNewProject={handleNewProject}
        onOpenAiCommand={() => setAiCommandOpen(true)}
        onOpenProjects={() => setProjectsOpen(true)}
        onOpenBrandKit={() => setBrandKitOpen(true)}
        onOpenReview={() => setReviewOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onOpenExport={() => setExportOpen(true)}
      />

      {/* Main Workspace: Media Bin | Preview Canvas | Inspector */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <MediaBin />
        <PreviewPlayer />
        <Inspector />
      </div>

      {/* Bottom Multi-Track Timeline */}
      <Timeline onOpenVoiceover={() => setVoiceoverOpen(true)} />

      {/* Export Dialog */}
      <ExportModal open={exportOpen} onClose={() => setExportOpen(false)} />

      {/* Keyboard Shortcuts Guide */}
      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      {/* Voiceover Recorder */}
      <VoiceoverModal
        open={voiceoverOpen}
        onClose={() => setVoiceoverOpen(false)}
      />

      {/* RVS Timestamped Review Notes */}
      <ReviewNotesModal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
      />

      {/* Multi-Project Manager */}
      <ProjectsModal
        open={projectsOpen}
        activeProjectId={activeProjectId}
        onClose={() => setProjectsOpen(false)}
        onSelectProject={handleSelectProject}
        onCreateNewProject={handleNewProject}
        onActiveDeleted={handleActiveProjectDeleted}
      />

      {/* Brand Kit & Watermark */}
      <BrandKitModal
        open={brandKitOpen}
        onClose={() => setBrandKitOpen(false)}
      />

      {/* AI Command Bar (Cmd+K) */}
      <AiCommandModal
        open={aiCommandOpen}
        onClose={() => setAiCommandOpen(false)}
      />

      {/* Live Multi-Agent AI Cursors Overlay */}
      <AiCursorOverlay />
    </div>
  );
}
