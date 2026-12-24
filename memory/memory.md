# CutFlow — Project Memory

## Overview
**CutFlow** is a CapCut-style multi-track web video editor running completely in the browser with zero backend required.

- **Stack:** Next.js 15 (App Router + Turbopack), React 19, TypeScript, Tailwind CSS v4, Zustand, HTML5 `<canvas>`, Web Audio API, IndexedDB, FFmpeg.wasm (`@ffmpeg/ffmpeg`), Vitest.
- **GitHub:** `https://github.com/sorianojp/cutflow` (`main`)

## Architecture Map
- `src/types/editor.ts` — Core types (`MediaAsset`, `TimelineClip`, `Track`, `TextStyle`, `ColorAdjustments`, `TransformKeyframe`, `TransitionType`, `ReviewNote`, `BrandKit`, `AiCursorState`)
- `src/store/useEditorStore.ts` — Zustand timeline store with 50-step Undo/Redo, track controls, clip ops, keyframes, captions, dead-air cutter, review notes, Brand Kit, and multi-project hydration
- `src/components/EditorShell.tsx` — Main studio layout, global keyboard shortcuts (`Space`, `S`, `L`, `M`, `Cmd+K`, `Cmd+Z`, `Backspace`, `Shift+Backspace`, `←`/`→`, `?`), and debounced IndexedDB auto-save
- `src/components/PreviewPlayer.tsx` — 60fps HTML5 `<canvas>` compositor, synced `<video>`/`<audio>` playback, interactive PiP drag & corner-resize handles, live transitions, text rendering, and corner watermark
- `src/components/Timeline.tsx` — Multi-track timeline (`T1`, `V2`, `V1`, `A1`, `A2`) with magnetic snapping, trim handles, transition seam badges, keyframe diamonds, live waveforms, and RVS ruler pins
- `src/components/MediaBin.tsx` — 4-tab sidebar: **Media** (drag-drop + Sample generator), **Text** (presets + Quick Captions + SRT Import/Export), **Filters** (7 looks), **Stickers** (8 vector-to-PNG stickers + 5 Procedural Creator SFX)
- `src/components/Inspector.tsx` — Context-sensitive clip editor (Timing + In-Point/Sync Offset, Text & Global Sync, Visual & Keyframe Presets, Transitions, Color Grading, Audio + Extract Audio + Cut Dead Air)
- `src/components/AiCommandModal.tsx` & `src/components/AiCursorOverlay.tsx` — `Cmd+K` natural-language command runner with Dropcut-style Live Multi-Agent AI Cursors
- `src/lib/exporter.ts` — In-browser FFmpeg.wasm H.264/AAC `.mp4` exporter
- `src/lib/exportMotion.ts` — Samples clip motion (keyframes, fades, transitions) per output frame and compiles it to FFmpeg expressions + `sendcmd` opacity scripts
- `src/lib/exportAudio.ts` — Picks audible clips (audio + video sound) and builds the FFmpeg audio filters and mix
- `src/lib/exportText.ts` — Picks which text frames need their own image; `evaluateTextAnimation()` in `textRenderer.ts` is the shared animation math
- `src/lib/transitions.ts` — `evaluateTransition()`: the one definition of transition motion, used by both preview and exporter
- `mcp/server.mjs` + `mcp/schema.mjs` — `cutflow-mcp`: stdio MCP server that forwards tool calls to the open CutFlow tab over a local WebSocket (ports 4820-4824)
- `src/lib/mcpConnection.ts` + `src/lib/mcpBridge.ts` — Browser side: connects when **Connect AI** is on and runs the edits on the store
- `src/lib/previewCapture.ts` — Lets the bridge ask `PreviewPlayer` for a picture of a frame
- `src/lib/persistence.ts` — Multi-project IndexedDB storage (`cutflow_editor_db`) storing project state + raw media Blobs

## Current State
- Core MVP + Creator feature suite complete, `50/50` unit tests passing, clean production build. See `logs/2026-12-24-initial-build.md`.
- Keyframes and all four transitions now export the same as the preview. See `logs/2026-12-24-export-parity.md`.
- Video clips keep their own sound in the export. See `logs/2026-12-24-export-video-sound.md`.
- Text animations (`fade`, `pop`, `slide-up`) export the same as the preview. See `logs/2026-12-24-export-text-animation.md`.
- `cutflow-mcp` lets AI apps edit the open project live. See `logs/2026-12-24-cutflow-mcp.md` and the README.
- Verified end-to-end with real multi-cam footage (60/40 vertical split-screen, `1.89s` audio sync, 31 Whisper-transcribed Taglish captions).

## Next Roadmap Ideas
1. **BYO AI Integration:** Connect `Cmd+K` to user-supplied Gemini / Claude / OpenAI / Ollama keys + Zero-Key Copy/Paste JSON bridge.
2. **Dedicated Audio Mixer Panel:** Track-level volume faders, Solo/Mute, and master output meter.
3. **Desktop App Packaging (Electron/Tauri):** Optional native FFmpeg export for faster 1080p/4K rendering.
