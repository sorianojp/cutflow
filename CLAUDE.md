# CutFlow — Project Instructions

## Portable In-Repo Memory (`memory/`)
This repository carries its own portable AI memory inside `memory/` so you can clone it on any device and immediately pick up where you left off.

**Before starting any task**, read:
1. `memory/memory.md` — architecture overview, current state, and roadmap
2. `memory/decisions.md` — key architectural & UX decisions
3. `memory/known-issues.md` — current limitations and open items
4. The 2–3 most recent files in `memory/logs/`

**After finishing a task**, write `memory/logs/YYYY-MM-DD-<short-task>.md` and update `memory/memory.md`, `memory/decisions.md`, or `memory/known-issues.md` as appropriate. Never write secrets, API keys, or `.env` values into `memory/`.

## Commands
- `npm run dev` — start local Next.js dev server (Turbopack)
- `npm test` — run Vitest unit tests (`src/store/useEditorStore.test.ts`, `src/lib/*.test.ts`)
- `npm run build` — verify TypeScript types, lint, and production Next.js build

## Rules
- Run `npm test` and `npm run build` before finishing a feature.
- Never commit `.env`, API keys, or secrets.
- Keep `next.config.ts` COOP/COEP headers intact — they are required for `SharedArrayBuffer` / FFmpeg.wasm export.
