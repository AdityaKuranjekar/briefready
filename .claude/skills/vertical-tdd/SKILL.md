---
name: vertical-tdd
description: Use automatically while writing code: build in thin end-to-end slices with a failing test first, so the app always runs.
---

# Vertical Slices and TDD

Build one narrow, end-to-end slice at a time using a tight red-green feedback loop at public seams.

## Procedure

1. Break the approved plan into small vertical slices. Each slice must cut through all needed layers (data, external API or API adapter, UI) so it is demoable and verifiable on its own. Never slice horizontally by layer.
2. Order slices by dependency (blockers first) and confirm the slice list and cut line with the user. See `prototyping` for seed, reset and fallback rules.
3. Before writing any test for a slice, name the public seam you will test (for example, an adapter function, API route, or UI flow) with one line on what it catches and what it misses. Pick routine seams yourself; ask only when a seam changes the cut line.
4. Run the red-green loop one slice at a time:
   - Write one failing test at the agreed seam using an independent expected value (a worked example or recorded external API payload, never recomputed by the same logic).
   - Watch it fail for the right reason.
   - Write the smallest code needed to make it pass. Do not add speculative features.
5. Avoid anti-patterns: never mock internal collaborators, never test private helpers, and never batch all tests before all code. If a hard bug appears, hand off to `systematic-debugging`.
6. After the slice is green, run typecheck and tests via `verification-before-completion`, then run `code-review` and `simplify` before moving to the next slice.

## Done when

- [ ] Work is split into demoable vertical slices with clear blockers
- [ ] Seams are agreed before tests are written
- [ ] Every slice went red first, then green with minimal code
- [ ] Typecheck, tests, and `code-review` passed before starting the next slice
