---
name: pr-review
description: Use automatically when asked to review, check a branch or PR, or before any merge: find bugs, scope creep, security and missing tests.
---

# PR review

Goal: decide if this branch is safe to merge into main. Do not re-implement generic review; call the existing skills and add the checks below.

1. Get the diff against main (`git diff main...HEAD --stat`, then the full diff). Read docs/PS.md and the branch goal so you know what the change is meant to do.
2. Scope check. List every file changed. Flag anything not needed for the stated goal (drive-by refactors, new dependencies, renamed files, unrelated formatting). Scope creep is a finding.
3. Run the `code-review` skill on the diff for correctness bugs.
4. Run the `simplify` skill for duplicate code, dead code and over-built abstractions.
5. Run this checklist yourself:
   - Secrets: no provider tokens, API keys or .env values in code, logs or the repo. Tokens stay server-side.
   - Input: user text is validated and never put into HTML, shell or URLs unescaped.
   - external API and model calls: every call handles failure and timeout and has a fallback.
   - Tests: each new behavior has a test, and the tests fail if the code is broken.
   - Slop: no comments that restate code, no unused helpers, no placeholder text, no fake data presented as real.
6. Review is read-only by default. If the request asks for fixes, apply the small certain ones. Re-run tests and the build after each batch.
7. Report what is left, ranked: BLOCKER (bug, security, data loss, broken build), SHOULD (missing test, risky edge), NIT (style). Each item gets file:line, one sentence on why, and a suggested fix.
8. Verdict: merge, merge after fixes, or do not merge. Use `verification-before-completion` before saying tests pass.

## Done when
- [ ] Diff and scope were read in full
- [ ] code-review and simplify both ran
- [ ] Checklist covered secrets, input, API failures, tests, slop
- [ ] Fixes applied only if asked, and tests re-run with real output seen
- [ ] Ranked findings and a clear verdict given
