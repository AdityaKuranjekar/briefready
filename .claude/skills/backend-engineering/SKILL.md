---
name: backend-engineering
description: Use automatically when building APIs, server routes, data storage, auth, external API clients, or background jobs.
---

# Protect the transition before optimizing it

## Procedure

1. Name the resource, tenant, actor, operation and invariant. Match the existing transport. Use a small typed command for a change, a read surface for status and a durable operation ID for slow work.
2. Resolve identity on the server. Authorize the target relationship and action, validate shape and version, then recheck permission immediately before a delayed side effect. Reject a cross-workspace ID even when it exists.
3. Separate canonical records, evidence references, operation attempts and decisions. Use constraints for uniqueness and references. Migrate additively, backfill with reconciliation, and retire old fields only when callers have switched.
4. Keep language interpretation in a typed proposal. Compute feasibility, totals and eligibility in code. Reject unsupported references. Store enough provenance to reproduce a result without retaining unnecessary content.
5. Claim work once using a scoped idempotency key and an atomic state change. Distinguish invalid, denied, stale, transient and ambiguous outcomes. Return the existing receipt on duplicate success. Reconcile unknown outcomes before retrying.
6. Test with deterministic fixtures and a stubbed provider. Cover allowed, denied, foreign tenant, duplicate, stale revision, crash after dispatch and a replay. Keep live-provider checks separately labeled.

## Checklist

- [ ] Request and failure shapes documented
- [ ] Concurrent duplicates yield one effect
- [ ] Actor and evidence traceable
- [ ] Retry ceiling and terminal state specified
- [ ] Migration rollback or compatible read verified

## Quality bar

A second request with the same key cannot repeat a consequential effect. The system can explain what happened even when the first response was lost.

## Anti-patterns

Avoid trusting client-supplied ownership, accepting model prose as a database command, or retrying permanent failures as if they were temporary.

## Project examples

- Headhunt separates queue claims, replay ancestry and intake resumption.
- Outvoice tests invoice forwarding across workspace boundaries, including denial and reconnection.
