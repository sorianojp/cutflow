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

## Tests & Build

```bash
npm test
npm run build
```
