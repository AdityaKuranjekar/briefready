---
name: eng-plan
description: Use automatically before building any feature, page, API, external integration or stack choice: plan architecture, data flow, failures, tests and cuts.
---

# Engineering plan review

1. Read the plan, `docs/PS.md`, and relevant code and tests. Name the user action, the business-case promise it demonstrates, and one invariant. Verify which external API and model calls the demo needs. Mark live calls and fixtures. List what to reuse and what to cut or defer, with reasons.
2. Choose boundaries. Default to modules in one deployable. Use a worker for independently expensive or bursty work. Split a service only for a demonstrated capacity, isolation, ownership, or release need. For a new boundary, compare two designs with different owners or responsibilities. Pick the simpler design that covers the journey.
3. Draw the request through validation, authorization, durable commit, optional background work, and the user-visible receipt. List API contracts and name one authoritative writer per entity and a recovery owner per handoff. For async work, specify stable job keys, leases, checkpoints, and bounded retries as needed. Cover the commit-to-queue gap with an outbox or reconciler when needed.
4. Walk a normal request, a duplicate, bad input, an external API timeout or outage, and a crash after commit. State what survives, what the user sees, and how retry or recovery avoids repeating side effects. Flag silent failures as blockers.
5. For a pilot or scale claim, estimate peak requests and job arrivals per second, service time, and payload size. Multiply arrival rate by service time for work in flight. Check worker, database, and provider limits. Pick a bottleneck and signals such as tail latency, queue age, failures, cost, and result quality. Use request and job IDs to trace issues. State the rollout stop condition and rollback.
6. Map changed behavior to tests with inputs and expected outcomes. Cover invariants and regressions with unit tests, external API contracts with integration tests, and the filmed journey with a browser check. Name test files or commands and mark fixture coverage. Use the global `verification-before-completion` skill when running the checks.
7. Present the build order, dependencies, and cut list. In the relevant `docs/decisions/` note plus one line in `STATUS.md`, record hard-to-reverse choices with context, options, trade-offs, failure modes, and a measurable revisit trigger. Resolve material choices with the user before marking the plan ready to build.

## Done when

- [ ] Scope, cut list, boundaries, and API contracts are agreed.
- [ ] The diagram shows who owns state, what fails, and how it recovers.
- [ ] Capacity assumptions and rollout limits are stated where relevant.
- [ ] The test plan covers the core journey and failure paths. Build blockers are resolved.
