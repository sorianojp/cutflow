# Export: Text Animations
- **Date:** 2026-12-24
- **Who:** Claude Code
- **Done:**
  - `pop` and `slide-up` text now animate in the MP4 (previously exported as a fade in and out). They no longer fade out at the end, which the preview never did.
  - Added `src/lib/exportText.ts`; moved the animation math into `evaluateTextAnimation()` in `src/lib/textRenderer.ts`, used by preview and export.
- **Tests:** `npm test` (`37/37`), `npm run build` (clean). Exported Bold Hook, Caption and Title Card text through the app in headless Chrome and compared 21 frames with the preview (all about 0.99 SSIM). Reran the 13 sound and 12 picture checks.
- **Gotchas:** Drawing images adds a few seconds with many captions (about 3 s for 30 captions at 720p30, measured with four exports running at once).
- **Next steps:** See the roadmap in `memory.md`.
