# Quality targets

These are targets. Local checks exercise the built frontend and the code paths tested in Vitest. Production measurements are planned.

| Area | Target | How to measure |
|---|---|---|
| Read availability | At least 99.9% of valid synthetic Reads show an editable brief each calendar month. AI and rules results both count. | Planned. Run a synthetic browser Read against deployment every five minutes. Count displayed briefs over all scheduled attempts, including failed page loads. |
| Read speed | p95 at most 5 seconds for a successful AI Read and 1 second for an immediate rules fallback on a loaded page. | Planned. Measure from activation to visible brief on a fixed client and connection, record AI and rules notices separately, and report timeout fallbacks separately from immediate fallbacks. The current browser API deadline is 20 seconds. |
| Scope accuracy | At most 5% of system-cleared items lack support in the message. | Planned. Have two people independently label whether each system-cleared item is supported, reconcile disagreements, and divide unsupported clears by all system-cleared items. Measure rules and AI separately. Exclude items the user cleared through edits or answers. |
| Draft recovery | All covered reload and corruption scenarios pass. | `npm run e2e` reloads a draft before and after extraction, checks that local edits and the reply survive, then verifies recovery from malformed JSON and an invalid draft shape. |
| Accessibility | Complete the main flow by keyboard with visible focus. Reach at least 44 × 44 CSS px targets and 4.5:1 text contrast, with no horizontal page scroll at 360, 768, or 1440 CSS px. Respect reduced motion. | `npm run e2e` sends keyboard events, checks the computed focus style, measures control bounds and scroll width, computes text contrast against ancestor backgrounds, and checks CSS while Chrome emulates reduced motion. Screen reader and other browser testing are planned. |
| Browser release check | All Chrome scenarios pass in under 60 seconds with no unexpected browser console errors. | Time `npm run e2e` from launch to exit. It uses Vite preview with a missing Worker endpoint and simulates a refused connection to that endpoint. `npm test` covers the Worker, adapter, and browser API logic with local test dependencies. |
