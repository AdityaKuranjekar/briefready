# ADR 002: No autonomous agent in the client loop

## Context

The client loop handles sending scope questions, waiting for replies, sending reminders, reviewing client answers, and collecting sign-off. A common pattern is an autonomous agent that reads client replies, updates the brief, and sends follow-up emails on its own.

## Decision

We dropped autonomous agent execution. The client loop is a fixed finite state machine (`src/loop/machine.ts`) with seven states (`draft`, `needs-approval`, `waiting`, `answered`, `ready`, `signed`, `stopped`) and eight signals. No model output can trigger a state transition.

Automation is capped by a three-level `Freedom` setting (`0`, `1`, or `2` in `src/loop/types.ts` and `decide()` in `src/loop/machine.ts`):

- `0`: the service only prepares drafts; the owner copies and sends every message.
- `1` (default): every email waits for explicit owner approval.
- `2`: reminders may be sent automatically by Durable Object alarm, subject to daily limits. Questions, sign-off emails, and brief changes still wait for the owner.

Client answers become `Proposal` records. Vague answers (such as "not sure yet" or "baad mein") are classified as `kind: "open"` by `answerKind()` (`src/loop/answers.ts`) and cannot be accepted as settled.

## Consequences

- A client cannot hijack the loop with prompt injection in a reply or comment to auto-approve scope or spam emails.
- Every outbound question email and every brief change has a human decision on record.
- Owners who want hands-off multi-round negotiation must still click to approve each round of questions.
