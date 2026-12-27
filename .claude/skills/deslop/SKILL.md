---
name: deslop
description: Use automatically after writing code, copy, slides or UI, and before any review or commit: cut filler, dead code, useless comments and AI-sounding text.
---

# Deslop

1. Start with the changed files and the current screens or slides. Compare them with nearby work. Ask what each addition helps a caller, user, or judge do or understand.
2. Use the global `simplify` skill on the code. Delete dead branches, unused imports, debug output, commented-out code, speculative wrappers, and obsolete adapters after checking callers. Drop duplicate guards for states the code rules out. Keep input validation and real failure handling. Leave unrelated edits alone.
3. Give comments their own pass. Delete narration, banners, TODOs with no next action, and essays defending workarounds. Keep license and legal headers, public API contracts, verified quirks forced by an external dependency, and issue or RFC links that explain a constraint the code cannot express. Keep needed formatter directives and justified style-only suppressions. Trace the symbol behind a "do not remove" before deleting it. Make internal surprises clear with a better name or structure. Put real invariants in a type, test, or lint check where practical. Fix the cause of correctness suppressions such as `@ts-ignore`.
4. Use the global `humanizer` skill on copy. Cut buzzwords such as "seamless," repeated takeaways, vague claims, and filler headings. Give each slide one clear point and the evidence it needs. Keep the sample size, source, and limits next to the claim. Label projected impact as an estimate. Delete invented quotes and unsupported numbers.
5. Read the rendered UI at the demo viewport and the exported deck at presentation size. Cut decorative badges, redundant labels, duplicate calls to action, and cards that merely repeat a heading. Keep action labels, error and recovery text, and labels that tell viewers when a step is simulated. Rerun the affected flow or recheck the export after cleanup.

## Done when

- [ ] The diff is scoped, live behavior still works, and each remaining comment meets a keep rule.
- [ ] The next action is clear in the UI, and every slide claim has evidence or an explicit assumption.
- [ ] The updated flow or export has been checked and any gap is reported.
