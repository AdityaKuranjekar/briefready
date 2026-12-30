# ADR 001: AI proposes, fixed rules decide

## Context

Freelancers use BriefReady to decide what a client has agreed to and what still needs a question before quoting. If an AI model marks a vague or negated phrase as confirmed, the freelancer risks promising unpaid work. If a client pastes prompt-injection instructions inside their message, a model that controls status labels could mark everything confirmed.

## Decision

Model outputs are treated as untrusted proposals. The extraction contract (`ExtractedPoint`) has no `label` field on purpose. The model may propose scope points with verbatim quotes, `settles` pairs, work types, question wording, one extra question, and a one-sentence read-back. Fixed TypeScript code then:

- Locates every quote verbatim in the cleaned message (`src/engine/quote.ts`).
- Checks negation, hedges, corrections, and client-owned work (`src/engine/support.ts`).
- Verifies that each `settles` quote matches the decision's pattern and context (`src/engine/decisions.ts`, `src/engine/buildBrief.ts`).
- Strips ungrounded words from titles, questions, and summaries (`src/extract/run.ts`, `src/extract/proposals.ts`).
- Assigns `confirmed`, `unclear`, or `missing` and chooses the questions (`src/engine/buildBrief.ts`).

The optional four-reader check (`/api/readers`, `src/readers/readers.ts`) follows the same rule: disagreement flags a phrase as unclear, while agreement never confirms anything.

## Consequences

- A model hallucination or prompt injection cannot invent a requirement that is not in the message or flip a negated item to confirmed.
- The deterministic engine can run completely offline with local rules (`src/extract/rules.ts`) when AI is unavailable, slow, or over budget.
- Adding new trades or settling patterns requires updating `src/engine/decisions.ts` and `src/engine/buildBrief.ts` rather than only editing a prompt.
