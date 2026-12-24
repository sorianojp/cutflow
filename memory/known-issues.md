# CutFlow — Known Issues & Limitations

- **FFmpeg.wasm Large File Performance:** Browser WASM encoding works great for short reels (720p/1080p), but multi-minute 4K `.MOV` files with extra Apple spatial/data streams should be transcoded/remuxed to standard H.264/AAC `.mp4` (or exported via a future native FFmpeg Electron bridge).
- **Keyframe Export Parity:** Live Canvas preview smoothly interpolates multi-keyframe Position/Scale/Opacity (`easeInOutCubic`), while `exporter.ts` currently exports using the clip's base/first keyframe transform (`overlay` + `scale`). Adding per-frame FFmpeg expression interpolation is a planned upgrade.
- **Clip-to-Clip Transitions in Export:** Live Canvas preview renders full `Crossfade`, `Slide Left`, `Wipe Right`, and `Zoom In` transitions; `exporter.ts` currently maps clip-in transitions to smooth alpha fade-in blending.
- **AI Command Bar Scope:** `Cmd+K` currently uses a fast local natural-language parser (zero API keys needed). Connecting optional BYO LLM API keys or a local MCP server will unlock arbitrary free-form creative directing.
