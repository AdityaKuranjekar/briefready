# ADR 005: Ephemeral Durable Object rooms and fragment capability keys

## Context

Sharing a scope brief with a client requires server-side state so both sides can view the same version, answer questions, and record sign-off. Building accounts, passwords, and a permanent multi-tenant database would increase data retention, breach impact, and onboarding friction for a freelancer sending a quick link.

## Decision

Each shared project lives in its own SQLite-backed Cloudflare Durable Object (`ProjectRoom` in `src/server/projects.ts`) for at most 14 days (`LIMITS.days = 14`).

- Only the shared `Snapshot` (never the raw client message or mask map), proposals, comments, events, optional client email, and sign-off digest are stored in the room.
- Access uses 32-byte random capability keys passed in `X-Owner-Key` and `X-Client-Key` headers. In shareable links (`/#p=<id>.<ownerKey>` and `/#c=<id>.<clientKey>`), keys sit after `#` so browsers do not send them in HTTP URLs or server logs.
- The room stores only SHA-256 hashes of keys and compares them in fixed length (`sameHash`). The first client key is derived via HMAC-SHA-256 from the owner key so owner drafts can render the client link without storing the raw client key.
- Calls inside a room run one at a time via an in-memory queue (`inTurn`) so a reply and an owner action cannot race.
- A Durable Object alarm deletes all storage at `expiresAt`, and the owner can erase everything immediately with `DELETE /api/projects/:id`.

## Consequences

- No user accounts or permanent database are needed, and leaked server logs do not expose project keys.
- Anyone who possesses a link can act with that link's role until expiry or deletion; losing the owner link means losing access to that room.
- Projects cannot stay live past 14 days without creating a new link.
