---
name: context-budget
description: Use automatically before fan-out, large reads or long sessions, when context is filling up, or when the user says save progress, resume or continue. Covers tokens, model choice and handoff.
---
# Context and token budget

**Read less**
- Start from `STATUS.md`. Search before opening; read line ranges, not whole files. Send long output to a file and print the summary.
- `python tools/find_skill.py` for playbooks, `python tools/find_skill.py --docs "question"` for our own notes.
- Load at most two or three skills per task.

**Route by cost**

| Work | Who |
|---|---|
| Counting, reshaping, checking | a script |
| Reading, extraction, web pages | Haiku |
| Bounded build, comparison, review | Sonnet |
| Decisions, integration, final check | the lead session |

Small known edits: do them directly. A helper costs a cold start.

**Fan out safely**
- Only for independent parts. One owner per folder. Give scope, files owned, output path, line limit and the no-attribution rule.
- Helpers write to files and return 15 lines or fewer. Only the lead commits. Verify what they claim.

**Save state**
- After each milestone, update `STATUS.md`: done, next, open questions, how to resume. A fresh session must be able to continue from it alone.
