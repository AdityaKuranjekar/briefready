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
2. The browser sends `{ text }` to the same-origin Worker. The Worker checks the method, a required same-origin `Origin` header, JSON media type, 32 KiB body cap, and nonblank text up to 9,000 UTF-16 code units (masking can lengthen a message). It runs the mask check again. If it still finds a private detail, it answers with local rules and calls no model. See [api.ts](../src/web/api.ts) and [handle.ts](../src/server/handle.ts).
3. With a configured key, the Worker takes a slot from the visitor's minute counter, the visitor's daily counter and then the shared daily counter. It sends the prompt and submitted text to Gemini with its server-side key. Gemini receives up to two attempts when the generated text fails JSON parsing. The parser accepts at most 40 valid points and limits each main quote to 300 string units. See [counter.ts](../src/server/counter.ts) and [model.ts](../src/extract/model.ts).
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
| App limit or upstream rate limit | Extraction returns 429. The browser uses local rules. |
| Upstream or response failure | The Worker maps errors to safe JSON responses. The browser uses local rules on request or response failure. It also uses rules when Gemini yields no points and the rules find some. |
| Slow upstream | The Worker allows 18 seconds in total, retry included, then answers with rules. After 6 seconds the browser offers a quick local reading. It stops waiting after 25 seconds and falls back. |
| Storage unreadable or draft invalid | The browser starts a blank draft. When storage writes fail, the current draft remains usable during the visit. |
| Browser already loaded and network drops | The next Read uses local rules. An uncached result illustration can fail to load, and a fresh visit still needs the site assets. |

## Scaling

The caps are fixed at 10 admitted requests per visitor network per UTC minute, 30 per UTC day, and 500 across the Worker per UTC day. The daily counter counts admitted failures too. A request can use two Gemini calls. Visitors behind a shared IP share the minute limit, and every request that passes it reaches the same daily object.

| Scenario | First application bottleneck |
|---|---|
| 10× an assumed baseline of 100 valid reads per day, spread across IPs and minutes | At 1,000 reads, the 500/day global admission cap limits model-backed attempts. At least 500 reads use local rules if the Worker and Gemini are otherwise healthy. |
| 100× the same baseline and traffic shape | At 10,000 reads, the same cap binds first, with at least 9,500 reads using local rules under the same assumptions. The browser handles the local extraction and editing work. |

These numbers describe the configured budget, without a load measurement. Bursts from one IP can exhaust its minute cap sooner. If the daily cap is raised, benchmark the single daily Durable Object under concurrent increments and check Gemini quota before raising it again. Load testing is planned.
