---
name: retro
description: Use automatically at the end of a work session or day, or when the user says wrap up or done for today: log what shipped and lessons in STATUS.md.
---

# End-of-Day Retro

Review what shipped today, spot what slowed the team or agent down, and write durable lessons into `STATUS.md`.

## Procedure

1. Gather today's evidence from git (`git log --since="24 hours ago" --stat`) and the current session. State the exact date and commit count; do not guess.
2. Summarize what shipped in 3 to 5 bullets: working vertical slices, demo milestones hit, and anything still blocked or cut.
3. Audit the session for friction across four areas, ranked most severe first:
   - **Navigation**: files or contracts that were hard to find.
   - **Automated checks**: mistakes a lint, typecheck, or test command should have caught.
   - **Seam or external API surprises**: unexpected payloads, rate limits, or fallback gaps.
   - **Scope drift**: time spent on work that did not serve the 5-slide case or prototype video.
4. Propose at most 3 concrete fixes for tomorrow (a missing check, a clearer pointer, or a scope cut). Do not edit application code during the retro.
5. Append `## [YYYY-MM-DD] retro | <title>` to `STATUS.md` with three short sections: `Shipped`, `Lessons`, and `Tomorrow`. Keep each lesson to one concrete sentence with the affected file or seam.
6. The log is append-only. If an older entry is stale, add a dated correction that names it; fix the related `docs/decisions/` page instead.

## Done when

- [ ] Today's commits and shipped slices are verified from git
- [ ] Top friction points are ranked with concrete fixes for tomorrow
- [ ] Dated retro entry is appended to `STATUS.md`
- [ ] No application code was changed during the retro
