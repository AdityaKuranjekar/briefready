# Architecture

BriefReady helps freelancers and small teams turn one client message into a scope they can discuss. The user decides what to include and sends the reply themselves.

## Containers

| Container | Job |
|---|---|
| React app in Chrome or another browser | Masks the message, asks for extraction candidates, verifies quotes, applies decisions, builds output, and stores the current draft locally. Vite builds the static files. |
| Cloudflare Worker and static assets | Serve the site and handle `POST /api/extract` and `GET /api/health`. The Worker holds the Gemini key and applies input limits and security headers. |
| Cloudflare Durable Objects | Keep atomic window counts in SQLite-backed storage, with one object per counter name. |
| Google Gemini | Returns candidate points through the Gemini API. The default model ID is `gemini-3.5-flash-lite`. The Worker can override it with `GEMINI_MODEL`. |

## Request path and trust boundaries

1. The browser accepts up to 6,000 UTF-16 code units. Its mask replaces recognised emails, phones, names, addresses, sensitive URLs, and certain financial and identity details. The replacement map stays in browser memory for the extraction. See [mask.ts](../src/privacy/mask.ts) and [extract.ts](../src/web/extract.ts).
2. The browser sends `{ text }` to the same-origin Worker. Every `/api` request first passes a per-network rate limit (the Workers rate limiting binding, 60 a minute), before the body or any counter is touched. The Worker checks the method, a required same-origin `Origin` header, JSON media type, 32 KiB body cap, and nonblank text up to 9,000 UTF-16 code units (masking can lengthen a message). It runs the mask check again. If it still finds a private detail, it answers with local rules and calls no model. See [api.ts](../src/web/api.ts) and [handle.ts](../src/server/handle.ts).
3. A message the code finds is not a client request is answered with no AI call. With `AI_OFF` set, the Worker answers with rules. Otherwise it takes a slot from the visitor's minute and daily counters, then the shared hourly and daily counters. If a shared share is full or the budget refuses before any AI call, the slots go back, except the minute. Before each Gemini call it holds that call's worst likely price against the daily budget, and corrects it from the token counts afterwards. If the money counter cannot be reached, no call is made. One read makes at most three calls: the first, one retry after 429 or 503, and one after unreadable JSON. See [handle.ts](../src/server/handle.ts), [spend.ts](../src/server/spend.ts), [counter.ts](../src/server/counter.ts) and [model.ts](../src/extract/model.ts).
4. The browser treats the response as untrusted. It checks the shape, restores masked values in point text, grounds titles in quote words, locates evidence in the original message, and uses decision rules to determine what moves into the reply. The rules also run on the original text when server extraction fails. See [run.ts](../src/extract/run.ts), [buildBrief.ts](../src/engine/buildBrief.ts), and [quote.ts](../src/engine/quote.ts).
5. React renders the result. Edits and answers update the brief in the browser. Copy sends the selected output to the device clipboard. See [App.tsx](../src/web/App.tsx) and [reply.ts](../src/reply.ts).

## Stored data

- Browser local storage holds one draft per origin under `briefready.draft.v1`. It contains the original message, extraction points, item and answer edits, and an optional hand-edited reply. Reload restores valid storage. Starting a new message keeps the previous draft in memory for undo. That undo state is lost on reload or a successful read of the next message. See [state.ts](../src/web/state.ts) and [App.tsx](../src/web/App.tsx).
- Each Durable Object keeps its latest stored window start and count. The visitor object name is a keyed hash of Cloudflare's connecting IP header (IPv6 grouped by /64) and the UTC day, with an `unknown` bucket when the header is absent. An alarm deletes each count when its window ends. See [worker.ts](../src/server/worker.ts) and [counter.ts](../src/server/counter.ts).
- The Worker code does not persist client messages, extraction results, drafts, or mask maps. API JSON responses use `Cache-Control: no-store`. Cloudflare and Google handle traffic under their own service settings and terms. The repository has no provider retention controls. See [handle.ts](../src/server/handle.ts).

## Failures

| Failure | Current behavior |
|---|---|
| Blank or overlong editor input | The browser shows an error and skips the request. |
| Invalid API request | The API returns a 4xx JSON error. Body and text limits are checked before calling Gemini. |
| Missing key or counter failure | Extraction returns 503. The browser uses local rules. |
| App limit or upstream rate limit | Extraction returns 429 with `Retry-After`. The browser uses local rules and does not retry. |
| Off switch or daily budget used | The API returns 200 with rules points and says why. |
| Upstream or response failure | The Worker maps errors to safe JSON responses. The browser uses local rules on request or response failure. It also uses rules when Gemini yields no points and the rules find some. |
| Slow upstream | The Worker allows 18 seconds in total, retry included, then answers with rules. The person can skip to a local reading; after 12 seconds the browser switches to it by itself. |
| Storage unreadable or draft invalid | The browser starts a blank draft. When storage writes fail, the current draft remains usable during the visit. |
| Browser already loaded and network drops | The next Read uses local rules. An uncached result illustration can fail to load, and a fresh visit still needs the site assets. |

## Operations

The Worker writes one log line for each request, with no message text. CI runs typecheck and unit tests, the build with browser tests, a dependency audit, a secret scan, and the failure drills with a load simulation, as separate jobs. See [RUNBOOK.md](RUNBOOK.md) and [SECURITY.md](SECURITY.md).

## Scaling

The caps are 10 reads per network per minute and 100 per day, 100 for everyone per hour and 500 per day, and 3 USD of AI spend per day. Past any of them, people get rules. Limits, the simulation and costs are in [SCALING.md](SCALING.md).
