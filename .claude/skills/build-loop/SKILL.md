---
name: build-loop
description: Use automatically for any build, feature, fix or prototype change: understand, design, build small, clean, verify.
---

# Build loop

1. **Understand.** Read the request, relevant code, and `docs/PS.md` for submission work. Trace the current path from entry point to result. State the outcome in one sentence and name the check that will prove it. Reproduce bugs with the global `systematic-debugging` skill. Record the baseline for behavior that must stay stable.
2. **Design.** Pick the smallest end-to-end change that meets the check. Name the data shape, state owner, and integration boundary before writing logic. Prototype the riskiest assumption if a quick trial can settle it. Use the repo's `prototyping` skill to choose fidelity and `product-thinking` to link the user insight, judging claim, and demo action. Decide where external APIs affects the outcome and mark any simulated steps. Use the global `team` or `orchestrate` skill to run parallel helpers.
3. **Build and clean.** Make one change you can check at a time. Reuse the existing path, remove dead weight before adding layers, and fix the cause shown by the original reproduction. If two fixes fail on the same assumption, test the assumption directly. Run `deslop` on the changed files and visible copy, then use the global `code-review` skill for code changes.
4. **Verify and hand off.** Use the global `verification-before-completion` skill on the final artifact. Rerun the original reproduction steps for a fix or walk the changed user journey from a clean state. Show the external API or model action and visible result where relevant. Use the global `ui-review` and `break-ui` skills for changed screens and the repo's `demo-video` skill for recording. For submission work, check that the deck matches the official PDF format and tells the same story as the recorded flow. If a check fails, return to the step that needs work, then rerun the check. Report the exact check, observed result, evidence link or path, and any blockers. Commit, open a PR, or submit only within the user's authorization. Keep competition materials private.

## Done when

- [ ] The requested change meets the original finish condition.
- [ ] The scoped diff and affected artifacts have been reviewed and checked after the last edit.
- [ ] The handoff includes reproducible evidence and names any unverified part.
