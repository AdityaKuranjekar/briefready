# ADR 004: Fail-closed spend guard with instant local rules fallback

## Context

BriefReady runs without user accounts and exposes public AI-backed endpoints (`/api/extract`, `/api/readers`, `/api/screens`). Without a strict spending ceiling, a traffic spike or abuse burst could run up an unbounded model bill. At the same time, a rate limit or provider outage should not leave a freelancer staring at a broken screen.

## Decision

All shared AI calls go through `meteredFetch()` (`src/server/spend.ts`), backed by the SQLite Durable Object `FixedWindowCounter` (`src/server/counter.ts`):

1. Before each upstream call, the Worker reserves the call's worst-case cost in micro-USD (`MAX_OUTPUT_TOKENS = 8,192` plus estimated input tokens) against `AI_DAILY_BUDGET_USD` (default 3 USD).
2. After a successful response, the reservation is adjusted to actual token usage from `usageMetadata` or `usage` (or byte-length fallback if counts are missing).
3. If the spend counter cannot be reached, `meteredFetch()` throws `SpendError("spend-unknown")` and makes no upstream call (fail closed).

On the client (`src/web/extract.ts`), any refusal, budget exhaustion, outage, or timeout falls back to local deterministic rules (`src/extract/rules.ts`). The Worker enforces an 18 s total deadline; the browser switches to local rules automatically after 12 s and lets the user skip ahead sooner.

## Consequences

- Daily AI spend stays bounded at or under `AI_DAILY_BUDGET_USD` even during storage outages or concurrent bursts.
- Users always get a usable brief, reply draft, and checklist even offline or when quotas are exhausted.
- Under heavy concurrent bursts, conservative pre-call reservations hold more budget per in-flight request than actual final spend, causing earlier fallback to rules until in-flight calls settle.
