# Architecture

BriefReady helps freelancers and small teams turn one client message into a scope they can discuss. Every claim below describes the code on this branch and names its file.

![BriefReady architecture](images/architecture-r3.svg)

## Containers

| Container | Job | Key files |
|---|---|---|
| React web app (Vite) | Masks the message, requests extraction candidates, verifies quotes, runs decision rules, builds replies and checklists, and stores the draft locally. | [App.tsx](../src/web/App.tsx), [extract.ts](../src/web/extract.ts), [state.ts](../src/web/state.ts) |
| Cloudflare Worker and static assets | Serves static files from `dist` (headers in `public/_headers`) and handles `/api/extract`, `/api/readers`, `/api/health`, `/api/screens`, `/api/push`, `/api/tasks`, `/api/test-key`, `/api/errors`, `/api/projects*`, `/api/client*`, and `/mcp`. | [worker.ts](../src/server/worker.ts), [handle.ts](../src/server/handle.ts), [wrangler.jsonc](../wrangler.jsonc) |
| Durable Object: `FixedWindowCounter` | Atomic SQLite-backed fixed-window counters for rate limits and daily AI spend. Alarm deletes each counter when its window ends. | [counter.ts](../src/server/counter.ts), [spend.ts](../src/server/spend.ts) |
| Durable Object: `ProjectRoom` | Holds one shared client-loop project for up to 14 days, serialising all calls with an in-memory queue (`inTurn`). | [projects.ts](../src/server/projects.ts), [machine.ts](../src/loop/machine.ts) |
| Google Gemini | Default extraction and screenshot OCR provider (`gemini-3.5-flash-lite`, overridable via `GEMINI_MODEL`). Returns structured JSON proposals only. | [model.ts](../src/extract/model.ts), [prompt.ts](../src/extract/prompt.ts), [screens.ts](../src/server/screens.ts) |
| Adaption | Optional second provider (`qwen4-35b-a3b`) when `ADAPTION_API_KEY` is set. `/api/readers` tries it first. Calls from Cloudflare currently get HTTP 403. | [adaption.ts](../src/extract/adaption.ts), [handle.ts](../src/server/handle.ts) |
| Resend, Slack, Discord, Linear, Notion, Jira | Optional outbound email ([mail.ts](../src/server/mail.ts)), webhooks ([push.ts](../src/server/push.ts)), and task creation ([tasks.ts](../src/server/tasks.ts)) with strict host allowlists. | [mail.ts](../src/server/mail.ts), [push.ts](../src/server/push.ts), [tasks.ts](../src/server/tasks.ts) |
| Chrome extension | Checks selected text locally on the device using the same engine. Not in the Chrome Web Store. | [extension](../extension/README.md) |

## AI proposes, fixed rules decide

No AI model sets a scope label, approves a change, or sends a message. See [ADR 001](adr/001-ai-proposes-rules-decide.md).

1. **Restricted schema**: `ExtractedPoint` has no `label` field ([types.ts](../src/engine/types.ts)). `ANSWER_SCHEMA` ([prompt.ts](../src/extract/prompt.ts)) restricts the model to proposing `points`, `work`, `reading`, `questions`, `also`, and a one-sentence `summary`.
2. **Untrusted response parsing**: The browser re-validates every server response with `parsePoints()` and `parseDetails()` ([api.ts](../src/web/api.ts), [model.ts](../src/extract/model.ts), [proposals.ts](../src/extract/proposals.ts)). Points over 40, quotes over 300 characters, unknown types, or invalid decision IDs are dropped.
3. **Word-level grounding**:
   - `honestTitle()` ([run.ts](../src/extract/run.ts)) ensures AI titles reuse only words from their own quote plus linking words, falling back to the raw quote so a model cannot silently upgrade "online orders" into "Cart with online payment".
   - `honestQuestion()` ([proposals.ts](../src/extract/proposals.ts)) checks that every proposed question is one sentence under 160 characters, ends with `?`, has no prompt injection, introduces no unquoted numbers, dates, money, links, names, or promises, and stays on topic for its `decisionId`.
   - `honestSummary()` ([proposals.ts](../src/extract/proposals.ts)) keeps a read-back only if every non-glue word and number comes from non-negated client text, with no prices, promises, or first-person commitments.
4. **Deterministic brief assembly**: `buildBrief()` ([buildBrief.ts](../src/engine/buildBrief.ts)) merges points, verifies every quote and `settles` entry against `DECISIONS`, `ANSWERS`, and `SCOPE_ANSWERS` ([decisions.ts](../src/engine/decisions.ts)), assigns `confirmed`, `unclear`, or `missing`, and picks up to three priority questions. `keepVagueWords()` and `keepClearPoints()` ([run.ts](../src/extract/run.ts)) restore vague words or rule-settled facts a model skipped.
5. **Four-reader check**: `/api/readers` ([readers.ts](../src/readers/readers.ts)) asks a model to interpret up to 4 phrases as a designer, developer, client, and tester. Disagreement marks a phrase unclear; agreement never confirms anything.

## The quote check

Every claim in the brief must point to verbatim text in the client's message.

- **Cleaning invisible text**: `visibleText()` and `readableSource()` ([readable.ts](../src/privacy/readable.ts)) strip invisible, format, and control characters before matching, then map every span back to exact UTF-16 offsets in the original message.
- **Injection blanking**: `messageView()` ([guard.ts](../src/extract/guard.ts)) blanks HTML comments, hidden tags, fake role lines (`[SYSTEM]`, `assistant:`), fenced blocks, long base64-like blobs outside URLs, and command sentences with spaces so character offsets stay aligned. Quotes are checked against this cleaned view.
- **Verbatim matching**: `locateQuote()` and `locateAll()` ([quote.ts](../src/engine/quote.ts)) segment the message with `Intl.Segmenter` (`grapheme`), normalise to NFC lowercase (folding smart quotes, dashes, `ß`, and `ς`, collapsing whitespace), require at least two letters, and enforce word boundaries so a quote never matches inside another word.
- **Settling validation**: In `assess()` ([buildBrief.ts](../src/engine/buildBrief.ts)), a point whose quote is not found is rejected with `"quote-not-found"`. A `settles` quote is accepted only when it is found in the message, passes `checkSupport() === "ok"`, is not vague, matches `ANSWERS[decisionId]`, and passes `answersTheWork()` and `belongs` context checks (for example, "Send photos on WhatsApp" cannot settle `ordering.how`).

## How doubt is handled

When the code is unsure, it errs toward asking a question rather than falsely confirming scope.

- **Clause and sentence support**: `checkSupport()` ([support.ts](../src/engine/support.ts)) splits the message into sentences and clauses and returns `"ok"`, `"negated"`, `"hedged"`, or `"corrected"`:
  - `"negated"`: negation or omission in the quote's clause ("no blog", "nahi chahiye", "skip payments"). Rejected in `buildBrief.ts` with `"negated"`.
  - `"corrected"`: later sentence moves a date ("Make it 20 January"), corrects a number ("Actually 8000 max"), or cancels/replaces the same subject ("scrap that", "on second thoughts"). Marked `unclear` unless superseded by a settled replacement date.
  - `"hedged"`: hedge words ("maybe", "if possible", "phase 2", "shayad"), open phrases ("you decide", "I'll confirm", "soch rahe"), questions that are not polite requests, `or`/`ya` alternatives, dislikes/past complaints (`notARequest`), or mentions of someone else's project (`notTheirs`). Marked `unclear`.
- **Client-owned and subject mentions**: `clientDoesIt()` ([support.ts](../src/engine/support.ts)) rejects work the client will do themselves ("I'll write the text myself", "send the advance by UPI"). `isSubjectPoint()` ([work.ts](../src/engine/work.ts)) rejects nouns that are only the topic of another deliverable (a website mentioned as the subject of an article).
- **Vague words, bad dates, and contradictions**: `buildBrief.ts` flags vague words (`vagueSpans`), marks `onlyVague` quotes as `unclear`, checks invalid calendar dates, event dates, start dates, and relative deadlines (`dateDoubt`), and marks conflicting `SINGLE_VALUE` items (two different dates or two different budgets) as `unclear`.
- **Client loop answers**: `answerKind()` ([answers.ts](../src/loop/answers.ts)) classifies vague client replies ("not sure yet", "tbd", "baad mein", "dekhte hain") as `kind: "open"`. `ProjectRoom` rejects any attempt to accept an `"open"` proposal (`projects.ts`).

## The client loop state machine

The client loop is a fixed transition table in [machine.ts](../src/loop/machine.ts), enforced inside `ProjectRoom` ([projects.ts](../src/server/projects.ts)). No AI output can change state. See [ADR 002](adr/002-no-autonomous-agent.md).

```mermaid
stateDiagram-v2
  [*] --> draft: create project
  draft --> needs_approval: draft
  draft --> answered: replied
  draft --> draft: publish
  draft --> stopped: stop

  needs_approval --> waiting: sent (questions / reminder)
  needs_approval --> ready: sent-signoff
  needs_approval --> draft: publish
  needs_approval --> answered: replied
  needs_approval --> stopped: stop

  waiting --> needs_approval: draft
  waiting --> answered: replied
  waiting --> draft: publish
  waiting --> stopped: stop

  answered --> ready: reviewed (all answers decided)
  answered --> needs_approval: draft
  answered --> draft: publish
  answered --> answered: replied
  answered --> stopped: stop

  ready --> signed: sign (client sign-off)
  ready --> needs_approval: draft
  ready --> answered: replied
  ready --> draft: publish
  ready --> stopped: stop

  signed --> draft: publish (new version)
  signed --> stopped: stop
  stopped --> [*]
```

Note: `reject-email` restores `room.back` (the state before `needs-approval`) and re-checks `reviewed()` ([projects.ts](../src/server/projects.ts)).

**Freedom levels** (`decide()` in [machine.ts](../src/loop/machine.ts)):
- `0`: draft only; the owner copies and sends every email (`owner-sends`).
- `1` (default): every email waits for owner approval (`approval`).
- `2`: reminders may be sent automatically by alarm (`auto`), while questions, sign-off emails, and brief changes still require owner approval.

At sign-off, `ProjectRoom` records `{ name, version, at, digest }` where `digest` is the SHA-256 hex digest of `JSON.stringify(room.snapshot)` ([projects.ts](../src/server/projects.ts)). It also closes the project's hash chain and signs a receipt that anyone can check at `/#receipt` ([LEDGER.md](LEDGER.md)).

## Storage model

| Store | Key / Binding | What is stored | Retention | File |
|---|---|---|---|---|
| Browser `localStorage` | `briefready.draft.v1` | Current message, points, details, edits, reply, checklist ticks, and undo snapshot while typing a new message. | Until cleared or replaced | [state.ts](../src/web/state.ts) |
| Browser `localStorage` | `briefready.settings.v1` | Work kind, extra unclear words, signature, country code, Slack/Discord webhook URLs, theme. | Until cleared | [store.ts](../src/web/settings/store.ts) |
| Browser `localStorage` | `briefready.terms.v1` | User's standard payment, revision, and exclusion lines. | Until cleared | [store.ts](../src/web/terms/store.ts) |
| Browser `localStorage` | `briefready.loops.v1` | Up to 20 saved owner/client project links with message length and non-cryptographic hash. | Until cleared | [links.ts](../src/web/loop/links.ts) |
| Browser `localStorage` | `briefready.learn.v1` | Kept/skipped decision counts per work kind (never message text). | Until cleared or forgotten | [order.ts](../src/web/learn/order.ts) |
| Browser `localStorage` | `briefready.clarity.consent` | `"allow"` or `"deny"` choice for home-page Clarity analytics. | Until cleared | [clarity.ts](../src/web/clarity/clarity.ts) |
| Browser `sessionStorage` | `briefready.ownkey.v1`, `briefready.hide.v1` | Visitor's own AI API key and extra words to hide. Cleared when the tab closes. | Tab session only | [store.ts](../src/web/settings/store.ts), [store.ts](../src/web/hidden/store.ts) |
| Browser RAM | In-memory only | Mask replacement map during extraction; `previousDraft` undo state. | Lost on reload | [run.ts](../src/extract/run.ts), [state.ts](../src/web/state.ts) |
| DO `FixedWindowCounter` | `COUNTERS` (SQLite) | `{ start, count, expiresAt }` per counter key. Visitor keys are HMAC-SHA-256 of network (/64 for IPv6) + UTC day + server secret. | Deleted by alarm at window end | [counter.ts](../src/server/counter.ts), [handle.ts](../src/server/handle.ts) |
| DO `ProjectRoom` | `PROJECTS` (SQLite) | Shared `Snapshot` (no raw message or mask map), SHA-256 hashed keys, proposals, comments, events, optional client email, sign-off digest. | Deleted by alarm after 14 days, or immediately on `DELETE /api/projects/:id` | [projects.ts](../src/server/projects.ts) |

Outside `ProjectRoom`, the Worker persists no client messages, extraction results, drafts, API keys, or webhook URLs. All API JSON responses set `Cache-Control: no-store`. Structured request logs contain counts, latency, outcome, model, and prompt version, never message text ([handle.ts](../src/server/handle.ts)). See [ADR 005](adr/005-ephemeral-project-rooms-and-hashed-keys.md).

## Trust boundaries

| Boundary | Crosses boundary | Not trusted to | Guard in code |
|---|---|---|---|
| Client message -> Browser | Raw pasted text, PDFs, or screenshots | Give instructions or define scope labels | `visibleText()`, `messageView()`, `locateQuote()`, `checkSupport()`, `buildBrief()` |
| Browser -> Worker (`/api/*`) | Masked text, own key headers, loop actions, webhook/task payloads | Be honest (any script can call the API) | `API_LIMIT` (60/min), same-origin `Origin` + `Sec-Fetch-Site`, `Content-Type`, streamed body caps, second `mask()` check, DO quotas and spend guard ([handle.ts](../src/server/handle.ts)) |
| Worker -> Gemini / Adaption | Masked text (or screenshots) and JSON schema | Decide labels, invent facts, or stay within budget | Pre-call spend reservation, 18 s / 25 s deadline, schema parsing, browser quote/wording re-verification ([model.ts](../src/extract/model.ts), [spend.ts](../src/server/spend.ts)) |
| Worker -> Durable Objects | Hashed visitor keys, counts, shared snapshots | Be reachable from outside the Worker | Internal Cloudflare binding only; SQLite transactions and `inTurn` queue ([counter.ts](../src/server/counter.ts), [projects.ts](../src/server/projects.ts)) |
| Worker -> External webhooks / tasks / mail | Formatted brief, checklist, or loop email | Accept arbitrary URLs or follow redirects | Strict host/path allowlists (`hooks.slack.com`, `discord.com`, `api.linear.app`, `api.notion.com`, `*.atlassian.net`), `redirect: "manual"`, link stripping in mail ([push.ts](../src/server/push.ts), [tasks.ts](../src/server/tasks.ts), [mail.ts](../src/server/mail.ts)) |
| MCP client -> `/mcp` | JSON-RPC tool calls (`check_request`, `mask_private_data`, `check_change`) | Trigger AI calls or bypass masking | Stateless rules-only execution, masks before reading, 32 KiB cap, separate visitor limits ([mcp.ts](../src/server/mcp.ts)) |
| Repository -> Cloudflare | Deploy token in `staging` environment | Deploy automatically on push | Manual deployment only |

See [THREATS.md](THREATS.md) for the full STRIDE threat model and [ADR 003](adr/003-mask-before-send-and-check-twice.md).

## Failure modes and what the user sees

| Failure | Server / code behaviour | What the user sees | Files |
|---|---|---|---|
| Blank or overlong input (> 6,000 UTF-16 units) | Browser skips request; Worker also rejects > 9,000 units or > 32 KiB body with 400 / 413. | Inline error; no request sent. | [state.ts](../src/web/state.ts), [handle.ts](../src/server/handle.ts) |
| Private detail survives to server | Worker second `mask()` check skips AI and runs server rules (`problem: "privacy-blocked"`). | Brief built with rules; notice says the server detected private details. | [handle.ts](../src/server/handle.ts), [extract.ts](../src/web/extract.ts) |
| Blocked / non-request message | `messageView()` catches prompt injection, code, links, gibberish, abuse before any AI call or counter write. | Reading notice explains why no brief was built. | [guard.ts](../src/extract/guard.ts), [handle.ts](../src/server/handle.ts) |
| `AI_OFF` or daily spend ceiling reached | Worker returns 200 with rules points (`ai-off` or `spend-ceiling`); held slots except minute are returned. | Brief built with rules; notice says AI is switched off or today's budget is used up. | [handle.ts](../src/server/handle.ts), [spend.ts](../src/server/spend.ts), [extract.ts](../src/web/extract.ts) |
| Counter storage unreachable | `meteredFetch()` throws `SpendError("spend-unknown")`; no AI call is made (fails closed). | Brief built with rules; notice says AI is busy. | [spend.ts](../src/server/spend.ts), [extract.ts](../src/web/extract.ts) |
| Rate limit (visitor or shared) | Worker returns 429 with `Retry-After`; browser does not auto-retry. | Brief built with local rules; plain reason tells user when AI returns. | [handle.ts](../src/server/handle.ts), [api.ts](../src/web/api.ts), [extract.ts](../src/web/extract.ts) |
| Slow upstream or provider error | Worker allows 18 s total (leaving 8 s for a second provider); browser switches to local rules at 12 s and offers manual skip. | User can skip ahead at any time or gets local rules at 12 s ("AI took too long"). | [handle.ts](../src/server/handle.ts), [extract.ts](../src/web/extract.ts) |
| Offline or Cloudflare down (page already open) | Fetch throws; `extractSafely()` catches and runs `extractWithRules()`. | Brief built with local rules ("you were offline"). | [extract.ts](../src/web/extract.ts), [run.ts](../src/extract/run.ts) |
| Corrupted or unavailable browser storage | `restoreDraft()` returns a blank draft; write errors are caught. | Fresh draft loads; current visit remains usable in memory. | [state.ts](../src/web/state.ts), [store.ts](../src/web/settings/store.ts) |
| Expired or deleted project link | `ProjectRoom` erases room at `expiresAt` and returns 410 `gone` (or 404 `not-found`). | Client/owner page shows that the project is no longer available. | [projects.ts](../src/server/projects.ts) |

## Limits and money guard

Every public endpoint has explicit caps and fails closed on spend. See [ADR 004](adr/004-fail-closed-spend-and-local-fallback.md) and [SCALING.md](SCALING.md).

- **Edge rate limit**: `API_LIMIT` binding caps every network at 60 requests/minute across `/api/*` and `/mcp` before the body is read or Durable Objects are touched ([wrangler.jsonc](../wrangler.jsonc), [handle.ts](../src/server/handle.ts)).
- **Extraction (`/api/extract`, `/api/readers`)**:
  - Request caps: 32 KiB body, 9,000 UTF-16 units text (browser caps input at 6,000 units; masking can lengthen text).
  - Visitor quotas: 10/min, 50/hr, 100/day (overridable by `VISITOR_*_CAP`).
  - Shared quotas: 100/hr (`SHARED_HOURLY_CAP`), 500/day (UTC). When full, an isolate memo (`FULL_MEMO_MS = 10_000`) refuses further requests for 10 s without hitting storage.
  - Own key (`X-Own-Key` + `X-Own-Provider`): bypasses shared quotas and shared budget while keeping visitor rate limits ([handle.ts](../src/server/handle.ts), [ownkey.ts](../src/server/ownkey.ts)).
  - Slot refund (`giveBack`): if a shared limit or pre-call spend guard refuses before any AI call, held day/hour slots are returned; the minute slot is kept as a brake.
  - Retries: at most 2 busy retries (429/503) and 1 invalid-JSON retry inside the shared 18 s budget ([model.ts](../src/extract/model.ts)).
- **Money guard (`spend.ts`)**:
  - Daily ceiling: `AI_DAILY_BUDGET_USD` (default 3 USD), tracked in micro-USD under `SPEND_KEY = "spend"`. Non-positive or invalid values allow 0 spend.
  - Pre-call reservation: holds worst-case cost (`ceil(bytes / 3)` input tokens + `MAX_OUTPUT_TOKENS = 8,192` output tokens at model list price) before `fetch()`.
  - Post-call reconciliation: adjusts the counter from `usageMetadata` or `usage` (or response byte estimate if missing). Failed or aborted calls keep their reservation if the provider might still bill.
  - Fail closed: counter error throws `SpendError("spend-unknown")` and blocks the call.
- **Other route limits**:
  - `/api/screens`: 1 to 4 images (PNG/JPEG/WebP by magic bytes), max 4 MiB per file, 10/min and 40/day per visitor, 25 s budget, metered against the same daily spend ceiling ([screens.ts](../src/server/screens.ts)).
  - `/api/projects*` and `/api/client*`: 60 req/min per visitor, 20 new projects/day per visitor, 100 KB max snapshot, 128 KiB body cap; emails capped at project `dailyEmails` (0 to 3), 5/recipient/day, 10/visitor/day, and 50/day across all projects ([projects.ts](../src/server/projects.ts), [types.ts](../src/loop/types.ts)).
  - `/api/push`: 60/min per visitor, 32 KiB body, 5 s timeout ([push.ts](../src/server/push.ts)).
  - `/api/tasks`: 60/min per visitor, 48 KiB body, 8 s timeout ([tasks.ts](../src/server/tasks.ts)).
  - `/api/test-key`: 15/min per visitor, 5 s timeout ([ownkey.ts](../src/server/ownkey.ts)).
  - `/api/errors`: 100/hr total, 8 KiB body, 3 s timeout, rebuilds Sentry envelope from allowlisted fields only ([errors.ts](../src/server/errors.ts)).
  - `/mcp`: 10/min, 50/hr, 100/day per visitor (separate from web extraction), 32 KiB body, rules only ([mcp.ts](../src/server/mcp.ts)).

## What was tried and dropped

- **Autonomous agent in the client loop (dropped)**: An agent that reads client messages, updates scope, and sends emails on its own could hallucinate promises, fall for prompt injection in a client reply, or run up unbounded token spend. We replaced it with a single bounded JSON extraction call (`model.ts`), deterministic rule verification (`buildBrief.ts`), and a fixed state machine (`machine.ts`) where `Freedom` stops at `2` (reminders only) and a person approves every question email and every brief change. See [ADR 002](adr/002-no-autonomous-agent.md).
- **Proof of work on `/api/extract` (dropped)**: A client puzzle light enough for a phone does not meaningfully slow a laptop script, while adding a round-trip and failure mode for every user. Hourly/daily caps and the spend guard bound damage instead ([THREATS.md](THREATS.md)).
- **Queues, workflows, outbox, DLQ, and distributed tracing (deferred)**: One extraction is a single short request with an instant rules fallback, and each project room fits in one Durable Object with one alarm. Triggers for adding them later are documented in [SCALING.md](SCALING.md).
- **Second host on AWS (built locally, not deployed)**: [infra/aws](../infra/aws/README.md) holds a Node adapter, container, and Terraform for CloudFront, Lambda, DynamoDB, and SES. It has run locally only, does not include the client loop, and has not been deployed to AWS.
- **Adaption as a live fallback provider (blocked by upstream 403)**: [adaption.ts](../src/extract/adaption.ts) is wired and tested as a second provider, but requests from Cloudflare's network currently receive HTTP 403.

## Architecture Decision Records

- [ADR 001: AI proposes, fixed rules decide](adr/001-ai-proposes-rules-decide.md)
- [ADR 002: No autonomous agent in the client loop](adr/002-no-autonomous-agent.md)
- [ADR 003: Mask private details in the browser and verify on the server](adr/003-mask-before-send-and-check-twice.md)
- [ADR 004: Fail-closed spend guard with instant local rules fallback](adr/004-fail-closed-spend-and-local-fallback.md)
- [ADR 005: Ephemeral Durable Object rooms and fragment capability keys](adr/005-ephemeral-project-rooms-and-hashed-keys.md)

## Operations

The Worker writes one content-free JSON log line per request (`observability.logs.invocation_logs: false` in `wrangler.jsonc`). CI runs typecheck, unit tests, lint, format check, build with browser E2E tests and bundle budget, licence check, secret scan, failure drills, and load simulation. Staging is deployed manually. See [RUNBOOK.md](RUNBOOK.md) and [SECURITY.md](SECURITY.md).
