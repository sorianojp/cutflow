# CutFlow — Known Issues & Limitations

- **FFmpeg.wasm Large File Performance:** Browser WASM encoding works great for short reels (720p/1080p), but multi-minute 4K `.MOV` files with extra Apple spatial/data streams should be transcoded/remuxed to standard H.264/AAC `.mp4` (or exported via a future native FFmpeg Electron bridge).
- **Video Clip Sound Missing From Export:** `exporter.ts` only mixes clips of type `audio`. The preview plays a video clip's own sound, but the MP4 leaves it out unless the user runs **Extract Audio** first.
- **Text Animation Export:** `pop` and `slide-up` text animations export as simple fades in and out (`exporter.ts` overlays one static PNG per text clip). `src/lib/exportMotion.ts` has the pieces needed to fix this.
- **Animated Export Speed:** Projects with movement composite in 4:4:4 and rescale every frame. Measured in FFmpeg.wasm: about 1.7x slower at 720p30 and up to 3x at 1080p60 compared with the old (wrong) output. Projects without movement use the cheaper 4:2:0 path.
- **AI Command Bar Scope:** `Cmd+K` currently uses a fast local natural-language parser (zero API keys needed). Connecting optional BYO LLM API keys or a local MCP server will unlock arbitrary free-form creative directing.
