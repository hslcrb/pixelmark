# Working on PIXELMARK

## Product contract

- Keep this a Next.js static-export application with a modular TypeScript document engine.
- OCR runs in the browser. Do not introduce LLM APIs, server image uploads, or paid inference into the default flow.
- Tesseract recognition uses trained models. Describe it accurately as OCR, not as a model-free algorithm.
- Display real recognition progress and completed region results. Never simulate partial recognition with timers after a full result is ready.
- Preserve cancellation, recovery from errors, and separation between consecutive jobs.
- Keep the interface Korean first and support Korean plus English OCR and English-only OCR.

## Module boundaries

- `packages/engine` is pure TypeScript. It must not import React, browser globals, or the OCR runtime.
- Browser image and OCR adapters normalize geometry before handing it to the structure engine.
- UI components consume state and events rather than embedding recognition or layout heuristics.
- Treat inferred headings, lists, and tables as heuristic results. Do not promise perfect formatting or merged-cell recovery.
- OCR confidence is not structural accuracy or factual correctness.

## Repository and deployment

- **Do not add GitHub Actions workflows.** Cloudflare's own Git integration handles automated production builds.
- Prefer GitHub REST API operations for remote commits. Check the current branch head before updating refs; preserve unrelated changes.
- Production tracks `main`. Do not claim that automatic deployment works until the Cloudflare configuration and a successful resulting build have been checked.
- Use `cf` for this project. The repository uses `cloudflare.config.ts`; do not introduce Wrangler configuration as a parallel source of truth.
- Build static files with `npm run build`; deploy the resulting `out/` directory using the configured `npm run deploy` command.
- Keep credentials out of source, docs, logs, and static assets. Do not add unrelated account identifiers to public examples.

## Verification

Run `npm run check` and `npm run build` for functional changes. Add meaningful regression coverage for geometry, serialization, and lifecycle bugs. Avoid tests that only restate an implementation.

For OCR or interaction changes, exercise a real image in the supported browser. Verify that a partial result appears before completion, that cancellation stops further updates, and that output can be edited and copied. Inspect mobile layout and reduced motion for relevant UI changes.

Update documentation when behavior, public contracts, limits, or deployment steps change. Report what was actually tested and any remaining limitation. Respect external licenses and retain required attributions.
