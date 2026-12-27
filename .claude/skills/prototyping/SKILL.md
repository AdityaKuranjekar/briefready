---
name: prototyping
description: Use automatically when deciding how much to build, seeding demo data, faking a step, or swapping fixtures for real external API and model calls.
---

# Make the risky transition real

## Procedure

1. Name the uncertainty. Use a static frame to test hierarchy, a click-through to test comprehension, and a running slice where permissions, timing or persistence matter.
2. Create one repeatable starting state with a visible before and a deterministic reset. Include an exception such as stale approval, missing input or unavailable provider.
3. Write the boundary list for live, simulated and replayed behavior. Implement the step that would otherwise invalidate the proof. Use the same view contract for fixtures and the real adapter.
4. Run the slice cold, repeat it and interrupt it halfway. Compare state after refresh with the intended end. Save a checkpoint and a clearly labeled fallback.
5. Promote only validated parts. Preserve representative status cases when replacing fixtures and remove shortcuts that could escape into a real environment.

## Checklist

- [ ] Reset works twice
- [ ] Every simulated action is labeled
- [ ] A failed action has a recovery route
- [ ] The next fidelity increase answers a specific question

## Quality bar

A second operator can reproduce the same decision and see where the real system ends without needing the builder to narrate around a gap.

## Anti-patterns

Avoid a fully mocked success that skips the disputed action, hard-coded presentation in durable records and unguarded demo seeding.

## Project examples

- Headhunt separates deterministic seed setup from an optional provider-backed intake run.
- NET.30 maps mock statuses back through an adapter during persistence migration, keeping display decisions in the UI.
