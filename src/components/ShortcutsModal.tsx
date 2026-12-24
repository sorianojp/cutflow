"use client";

import React from "react";
import { Keyboard, X } from "lucide-react";

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const GROUPS = [
  {
    title: "Playback & Navigation",
    items: [
      { keys: ["Space"], desc: "Play / Pause" },
      { keys: ["L"], desc: "Toggle Loop Playback" },
      { keys: ["←", "→"], desc: "Step backward / forward 1 frame" },
      { keys: ["Shift", "← / →"], desc: "Jump backward / forward 1 second" },
      { keys: ["0"], desc: "Jump to start of timeline" },
    ],
  },
  {
    title: "Timeline Editing",
    items: [
      { keys: ["S"], desc: "Split clip at playhead" },
      { keys: ["Backspace"], desc: "Delete selected clip" },
      { keys: ["Shift", "Backspace"], desc: "Ripple delete (delete & close gap)" },
      { keys: ["Click lane"], desc: "Seek playhead to clicked position" },
    ],
  },
  {
    title: "History & Help",
    items: [
      { keys: ["Cmd/Ctrl", "Z"], desc: "Undo" },
      { keys: ["Cmd/Ctrl", "Shift", "Z"], desc: "Redo" },
      { keys: ["Cmd/Ctrl", "K"], desc: "Open AI Command Bar" },
      { keys: ["M"], desc: "Add timestamped review note (RVS)" },
      { keys: ["?"], desc: "Toggle this shortcuts guide" },
    ],
  },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  if (!open) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl bg-[#161920] border border-[#2a2f3d] shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-[#242834] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-[#00d4ff]" />
            Keyboard Shortcuts
          </h2>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-[#252a36] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
          {GROUPS.map((group) => (
            <div key={group.title} className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {group.title}
              </h3>
              <div className="divide-y divide-[#222632] rounded-xl border border-[#252a36] bg-[#12151b]">
                {group.items.map((item) => (
                  <div
                    key={item.desc}
                    className="px-3.5 py-2 flex items-center justify-between gap-4"
                  >
                    <span className="text-xs text-slate-200">{item.desc}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {item.keys.map((k) => (
                        <kbd
                          key={k}
                          className="px-1.5 py-0.5 rounded bg-[#222735] border border-[#343b4e] text-[10px] font-mono text-cyan-200"
                        >
                          {k}
                        </kbd>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
