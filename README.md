# cutflow

A CapCut-style multi-track video editor running completely in the browser (Next.js + TypeScript + HTML5 Canvas + Web Audio API + FFmpeg.wasm).

## Features
- **Multi-Track Timeline (`T1`, `V2`, `V1`, `A1`, `A2`):** Drag, reorder across tracks, trim handles, split (`S`), ripple delete (`Shift+Backspace`), magnetic snapping, track lock/mute/hide, and 50-step Undo/Redo.
- **Real-Time Canvas Preview:** 60fps compositing for `16:9`, `9:16`, and `1:1` projects, direct canvas drag & corner-resize (Picture-in-Picture), and Loop Playback (`L`).
- **Text Overlays, Captions & SRT:** Presets (*Bold Hook*, *Caption*, *Title Card*, *Lower Third*), quick multi-line caption generator, global caption position/style sync, and `.srt` import/export.
- **Filters, Color Grading & Transitions:** 7 color looks (*Cinematic*, *Vivid*, *Golden Warm*, *Arctic Cool*, *Noir B&W*, *Vintage*), Brightness/Contrast/Saturation/Hue sliders, Fade In/Out, and live clip-to-clip transitions (*Crossfade*, *Slide Left*, *Wipe Right*, *Zoom In*).
- **Audio Tools:** Real decoded Web Audio waveforms, Extract Audio, Auto Dead-Air Cutter, built-in Procedural Creator SFX (*Whoosh*, *Pop*, *UI Click*, *Ding*, *Riser*), and a Microphone Voiceover Recorder.
- **Keyframes & Motion Presets:** Smooth cubic-eased keyframes for Position, Scale, and Opacity + 1-click motion presets (*Zoom In*, *Zoom Out*, *Punch-In*, *Pop In*, *Pan Right*).
- **Stickers, Brand Kit & RVS Review Notes:** 8 vector-to-PNG stickers/callouts, persistent corner logo/handle watermark, and timestamped Review Notes (`M`) with clickable ruler pins.
- **AI Command Bar (`Cmd+K`) + Live Multi-Agent AI Cursors:** Describe compound edits in natural language and watch labeled specialist cursors execute them live on your timeline.
- **Multi-Project Manager & In-Browser MP4 Export:** Auto-saves multiple projects + media blobs in IndexedDB and exports H.264/AAC `.mp4` locally via FFmpeg.wasm.

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Let an AI App Edit Your Project (`cutflow-mcp`)

Claude Code, Claude Desktop, Cursor and other MCP apps can read the open project, edit the timeline live and look at frames. It uses the AI plan you already have, with no API key.

1. Add the server to your AI app. Use the full path to this folder.

   **Claude Code:**

   ```bash
   claude mcp add cutflow -- node /path/to/cutflow/mcp/server.mjs
   ```

   **Claude Desktop, Cursor** (in the app's MCP settings file):

   ```json
   {
     "mcpServers": {
       "cutflow": { "command": "node", "args": ["/path/to/cutflow/mcp/server.mjs"] }
     }
   }
   ```

   On Windows, write the path with forward slashes: `C:/Users/you/cutflow/mcp/server.mjs`.

2. Open CutFlow and click **Connect AI** in the top bar. It turns green when an AI app is connected.
3. Ask for an edit, for example: *"Add a wipe between my two clips and a bold hook at the start, then check how it looks."*

Each AI request is one undo step (`Ctrl/Cmd+Z`). The AI cannot change locked tracks, import or delete media, or export.

The server only listens on your own computer and only accepts pages opened from `localhost`. If you host CutFlow somewhere else, list that address in the server's `CUTFLOW_ORIGINS` environment variable, for example `https://cutflow.example.com`. Project text, file names, notes and requested frames are sent to the AI app you connect.

## Tests & Build

```bash
npm test
npm run build
```
