# Architecture

BriefReady helps freelancers and small teams turn one client message into a scope they can discuss. The user decides what to include and sends the reply themselves.

## The design at a glance

This is what the code on this branch does. Shared types for the client loop are in [types.ts](../src/loop/types.ts).

```mermaid
flowchart LR
  subgraph device[User's device]
    M[Mask private details] --> P[Page code: check quotes, decide, write]
    S[(Drafts in local storage)] --- P
  end
  subgraph cf[Cloudflare]
    A[Static files]
    L[Rate limit 60 a minute] --> W[Worker]
    W --> C[(Durable Objects: counters)]
    W --> R[(Durable Objects: project rooms)]
  end
  A --> device
  P -- masked text --> L
  W -- masked text --> G[Google Gemini]
  W -. second provider .-> AD[Adaption]
  W -. if key set .-> E[Resend]
  W -. user's webhook .-> H[Slack or Discord]
  X[MCP client] --> W
```

## Containers

| Container | Job |
|---|---|
| React app in Chrome or another browser | Masks the message, asks for extraction candidates, verifies quotes, applies decisions, builds output, and stores the current draft locally. Vite builds the static files. |
| Cloudflare Worker and static assets | Serve the site and handle `/api/extract`, `/api/readers`, `/api/health`, `/api/screens`, `/api/push`, `/api/test-key`, the client loop (`/api/projects`, `/api/client`) and `/mcp`. Holds the provider keys and applies input limits and security headers. |
| Cloudflare Durable Objects | Keep atomic window counts in SQLite-backed storage, one object per counter name. A second class, `ProjectRoom`, holds a shared client project for up to 14 days. |
| Google Gemini | Returns candidate points through the Gemini API. The default model ID is `gemini-3.5-flash-lite`. The Worker can override it with `GEMINI_MODEL`. |
| Adaption | Second provider when `ADAPTION_API_KEY` is set ([adaption.ts](../src/extract/adaption.ts)). The extra readers try it first. Calls from our Cloudflare server currently get HTTP 403. |
| Resend, Slack, Discord | Email ([mail.ts](../src/server/mail.ts)) and webhook sends ([push.ts](../src/server/push.ts)), when set up. |
| Chrome extension | Checks selected text on the device ([extension](../extension/README.md)). Not in the store. |

## Request path and trust boundaries

1. The browser accepts up to 6,000 UTF-16 code units. Its mask replaces recognised emails, phones, names, addresses, sensitive URLs, and certain financial and identity details. The replacement map stays in browser memory for the extraction. See [mask.ts](../src/privacy/mask.ts) and [extract.ts](../src/web/extract.ts).
2. The browser sends `{ text }` to the same-origin Worker. Every `/api` request first passes a per-network rate limit (the Workers rate limiting binding, 60 a minute), before the body or any counter is touched. The Worker checks the method, a required same-origin `Origin` header, JSON media type, 32 KiB body cap, and nonblank text up to 9,000 UTF-16 code units (masking can lengthen a message). It runs the mask check again. If it still finds a private detail, it answers with local rules and calls no model. See [api.ts](../src/web/api.ts) and [handle.ts](../src/server/handle.ts).
3. A message the code finds is not a client request is answered with no AI call. With `AI_OFF` set, the Worker answers with rules. Otherwise it takes a slot from the visitor's minute and daily counters, then the shared hourly and daily counters. If a shared share is full or the budget refuses before any AI call, the slots go back, except the minute. Before each Gemini call it holds that call's worst likely price against the daily budget, and corrects it from the token counts afterwards. If the money counter cannot be reached, no call is made. One read makes at most three calls: the first, one retry after 429 or 503, and one after unreadable JSON. See [handle.ts](../src/server/handle.ts), [spend.ts](../src/server/spend.ts), [counter.ts](../src/server/counter.ts) and [model.ts](../src/extract/model.ts).
4. The browser treats the response as untrusted. It checks the shape, restores masked values in point text, grounds titles in quote words, locates evidence in the original message, and uses decision rules to determine what moves into the reply. The rules also run on the original text when server extraction fails. See [run.ts](../src/extract/run.ts), [buildBrief.ts](../src/engine/buildBrief.ts), and [quote.ts](../src/engine/quote.ts).
5. React renders the result. Edits and answers update the brief in the browser. Copy sends the selected output to the device clipboard. See [App.tsx](../src/web/App.tsx) and [reply.ts](../src/reply.ts).

### Who is trusted

| Boundary | Trusted with | Not trusted to | Guard |
|---|---|---|---|
| Client message into the page | Nothing: it is data | Give instructions | Quote checks and decision rules in code |
| Page to Worker | Masked text | Be honest: any script can call the API | Origin check, size caps, second mask check, rate limits, budget |
| Worker to Gemini | Masked text and the prompt | Decide anything | Answer is parsed and every quote checked again |
| Worker to counters | Hashed network name and counts | Hold message text | Only the Worker can reach the binding |
| Repository to Cloudflare | A deploy token in the `staging` environment | Deploy on a push | Deploys are started by a person |

Masking finds known patterns. It can miss a detail, so masked text is still treated as private.

## Stored data

- Browser local storage holds one draft per origin under `briefready.draft.v1`. It contains the original message, extraction points, item and answer edits, and an optional hand-edited reply. Reload restores valid storage. Starting a new message keeps the previous draft in memory for undo. That undo state is lost on reload or a successful read of the next message. See [state.ts](../src/web/state.ts) and [App.tsx](../src/web/App.tsx).
- Each Durable Object keeps its latest stored window start and count. The visitor object name is a keyed hash of Cloudflare's connecting IP header (IPv6 grouped by /64) and the UTC day, with an `unknown` bucket when the header is absent. An alarm deletes each count when its window ends. See [worker.ts](../src/server/worker.ts) and [counter.ts](../src/server/counter.ts).
- A client link stores the project in a `ProjectRoom` object, including its points, answers, comments and the client's email if given. An alarm erases it after at most 14 days. See [projects.ts](../src/server/projects.ts).
- A visitor's own AI key is sent with the request, used for that reading only, and not logged or stored by the Worker. See [ownkey.ts](../src/server/ownkey.ts).
- Microsoft Clarity loads only on the home page after consent. See [clarity](../src/web/clarity/clarity.ts).
- Outside client links, the Worker does not persist client messages, extraction results, drafts, or mask maps. API JSON responses use `Cache-Control: no-store`. Cloudflare and Google handle traffic under their own service settings and terms. The repository has no provider retention controls. See [handle.ts](../src/server/handle.ts).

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
| Counter storage down | No AI call is made, so money cannot run away. People get rules. |
| One network floods the API | Refused at 60 a minute before the body is read. |
| A bad release | Roll back to the earlier version. See [RUNBOOK.md](RUNBOOK.md). |
| Cloudflare down | The site does not load. A page already open still reads with rules. There is no second host running. |
| Browser already loaded and network drops | The next Read uses local rules. An uncached result illustration can fail to load, and a fresh visit still needs the site assets. |

## Operations

The Worker writes one log line for each request, with no message text. CI runs typecheck and unit tests, lint and format checks, the build with browser tests and a size budget, a licence and dependency check, a secret scan, and the failure drills with a load simulation. A nightly run repeats the drills and audit and scores the unseen messages with rules only. Staging is deployed by hand. See [RUNBOOK.md](RUNBOOK.md) and [SECURITY.md](SECURITY.md).

## Second host: AWS, not deployed

[infra/aws](../infra/aws/README.md) holds a Node adapter, a container and Terraform for CloudFront, Lambda, DynamoDB and SES. It has run on one computer only. It does not include the client loop. It has not run on AWS.

## Scaling

The caps are 10 reads per network per minute and 100 per day, 100 for everyone per hour and 500 per day, and 3 USD of AI spend per day. Past any of them, people get rules. Limits, the simulation and costs are in [SCALING.md](SCALING.md).
