# CutFlow — Known Issues & Limitations

- **FFmpeg.wasm Large File Performance:** Browser WASM encoding works great for short reels (720p/1080p), but multi-minute 4K `.MOV` files with extra Apple spatial/data streams should be transcoded/remuxed to standard H.264/AAC `.mp4` (or exported via a future native FFmpeg Electron bridge).
- **Animated Export Speed:** Projects with movement composite in 4:4:4 and rescale every frame. Measured in FFmpeg.wasm: about 1.7x slower at 720p30 and up to 3x at 1080p60 compared with the old (wrong) output. Projects without movement use the cheaper 4:2:0 path.
- **AI Command Bar Scope:** `Cmd+K` currently uses a fast local natural-language parser (zero API keys needed). For free-form directing, connect an AI app through `cutflow-mcp`; BYO API keys inside `Cmd+K` are not built yet.
- **MCP Cannot Import Media:** AI apps can only use media the user has already imported into the open project.
