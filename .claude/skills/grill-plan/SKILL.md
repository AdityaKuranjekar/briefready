---
name: grill-plan
description: Use automatically when a plan or request is vague or has open choices, before writing code: ask the few sharp questions that lock scope and terms.
---

# Grill the Plan

Interview the user until every branch of the design tree is resolved and the team shares exact vocabulary.

## Procedure

1. Read the current plan, brief (`docs/PS.md`), and any existing notes in `docs/` before asking questions. Do not ask what the repo already answers.
2. Walk the design tree one branch at a time. Ask one sharp question per turn, starting with the riskiest assumption (external API seam, user flow, data shape, or failure mode).
3. For each question, give your recommended answer first and explain the trade-off in one sentence so the user can confirm or override quickly.
4. Challenge fuzzy or overloaded words on the spot. Agree on one canonical term per concept (for example, distinguish a live external API call from a fixture fallback) and note it in `docs/` if it recurs.
5. Push for a clear cut line: confirm what is in the 72-hour build, what is simulated, and what is explicitly out of scope. Use `product-thinking` for business questions and `eng-plan` for system boundaries.
6. Stop questioning once no ambiguous branches remain. Summarize the locked decisions, seams, and out-of-scope list in 10 lines or fewer, and ask for a go-ahead before any code is written.

## Done when

- [ ] Every open branch in the design tree has a concrete answer
- [ ] Live vs simulated seams and the cut line are explicitly stated
- [ ] Fuzzy domain terms are replaced with agreed canonical names
- [ ] User confirmed the final summary before implementation starts
