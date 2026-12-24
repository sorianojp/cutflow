"use client";

import React, { useEffect, useState } from "react";
import { Plug } from "lucide-react";
import { connectToMcpServers } from "@/lib/mcpConnection";

const STORAGE_KEY = "cutflow_mcp_enabled";

/** Lets AI apps on this computer (through cutflow-mcp) edit the open project. */
export function McpConnectButton() {
  const [enabled, setEnabled] = useState(false);
  const [connected, setConnected] = useState(0);

  useEffect(() => {
    setEnabled(localStorage.getItem(STORAGE_KEY) === "1");
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const disconnect = connectToMcpServers(setConnected);
    return () => {
      disconnect();
      setConnected(0);
    };
  }, [enabled]);

  const toggle = () => {
    localStorage.setItem(STORAGE_KEY, enabled ? "0" : "1");
    setEnabled(!enabled);
  };

  const label = !enabled ? "Connect AI" : connected > 0 ? "AI connected" : "Waiting for AI";
  const title = !enabled
    ? "Let Claude Code, Claude Desktop or Cursor edit this project (setup: README)"
    : connected > 0
      ? `${connected} AI app${connected > 1 ? "s" : ""} can edit this project. Click to disconnect`
      : "Looking for cutflow-mcp on this computer (setup: README). Click to stop";

  return (
    <button
      onClick={toggle}
      title={title}
      aria-pressed={enabled}
      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1d212b] hover:bg-[#272c39] border border-[#2d3240] text-slate-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
    >
      <Plug className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
      {label}
      {enabled && (
        <span
          className={`w-1.5 h-1.5 rounded-full ${
            connected > 0 ? "bg-emerald-400" : "bg-amber-400 animate-pulse"
          }`}
        />
      )}
    </button>
  );
}
