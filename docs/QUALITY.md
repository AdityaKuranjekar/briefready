# Quality targets

Targets are not results. Nothing has been measured in production.

| Area | Target | How to measure |
|---|---|---|
| Read availability | At least 99.9% of test reads each month show an editable brief. AI and rules both count. | Planned: a browser read against the deployed site every five minutes, counting failed page loads too. |
| Read speed | p95 at most 5 s to a visible brief. | Planned on a fixed device and connection. The page switches to rules after 4 s. |
| Scope accuracy | At most 5% of items the system clears lack support in the message. | Planned: two people label each cleared item and settle differences. AI and rules measured separately. See [EVAL.md](EVAL.md). |
| Draft recovery | All reload and damaged-draft cases pass. | `npm run e2e` |
| Accessibility | Main flow works by keyboard with visible focus; 44 × 44 px targets; 4.5:1 text contrast; no sideways scroll at 360, 768 or 1440 px; reduced motion respected. | `npm run e2e`. Screen readers and other browsers: planned. |
| Browser release check | All Chrome cases pass in under 60 s with no unexpected console errors. | Time `npm run e2e`. |
| Failure handling | Every drill passes. | `node ops/drills.mjs` |
| Counting | No wrong counts under load: every visitor gets a brief, caps hold, spend matches the fake provider's bill. | `node ops/load.mjs` |
| Secrets and packages | No key found; no high or critical advisory. | `node ops/secret-scan.mjs`, `npm audit` |

## Engine branch run, 29 Dec 2026

| Check | Result |
|---|---|
| `tsc --noEmit` | Passed |
| `vitest run` | 1,531 passed, 1 skipped |
| `STRESS=1 vitest run bench/invariants.test.ts` | Passed |
| `vite build`, then both browser test parts | Passed, 30 of 30 and 30 of 30 |

## Last local run, 28 Dec 2026

| Check | Result |
|---|---|
| `tsc --noEmit` | Passed |
| `vitest run` | 1,130 passed, 1 skipped |
| `ops/drills.mjs` | 20 of 20 passed |
| `ops/load.mjs` | 0 wrong counts ([numbers](SCALING.md)) |
| `ops/secret-scan.mjs` | Passed |
| `npm audit` | 0 vulnerabilities |
| `vite build` (to a temporary folder) and `wrangler deploy --dry-run` | Passed |
| `npm run e2e` | Not run in this pass |
| GitHub CI with the new jobs | Not run yet |

The drills and load run use a fake provider and in-memory counter storage, not Cloudflare.
