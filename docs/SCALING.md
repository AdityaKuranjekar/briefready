# Scaling

A "read" is one message turned into a brief. Nothing here was measured on Cloudflare or with the real AI.

## Today's limits

| Limit | Value | Set by |
|---|---|---|
| AI reads for one network | 10 a minute, 50 an hour, 100 a day | `VISITOR_MINUTE_CAP`, `VISITOR_HOURLY_CAP`, `VISITOR_DAILY_CAP` |
| AI reads for everyone | 100 an hour, 500 a day (UTC) | code, `src/server/handle.ts` |
| AI money | 3 USD a day unless set | `AI_DAILY_BUDGET_USD` |
| AI calls in flight at 1 USD | about 47 (calculated) | money held for each call |
| Worker requests, free plan | 100,000 a day | [Cloudflare](https://developers.cloudflare.com/workers/platform/limits/) |
| Worker CPU, free plan | 10 ms a request | same page |
| Counter rows written, free plan | 100,000 a day | [Cloudflare](https://developers.cloudflare.com/durable-objects/platform/pricing/) |
| One counter object | about 1,000 requests a second (soft) | [Cloudflare](https://developers.cloudflare.com/durable-objects/platform/limits/) |

Past an AI limit, people still get a brief from rules.

## Simulation: many visitors at once

`node ops/load.mjs`, 28 Dec 2026. The provider, its delays (1.5 s, plus or minus half) and failures (6% errors, 2% taking 8 s) are made up. The page code, Worker and counter code are real. Times are from this computer. Shares and times move a little between runs.

| Visitors | p50 | p95 | p99 | AI | Rules | Wrong counts |
|---|---|---|---|---|---|---|
| 10 at once | 1.5 s | 4.0 s | 4.0 s | 90% | 10% | 0 |
| 100 at once | 0.2 s | 2.2 s | 4.0 s | 44% | 56% | 0 |
| 1,000, 100 in flight | 0.2 s | 1.4 s | 2.3 s | 7% | 93% | 0 |
| 100 on one network | 0.1 s | 1.3 s | 2.1 s | 9% | 91% | 0 |
| 1,000, budget 50 USD | 0.1 s | 2.3 s | 4.0 s | 48% | 52% | 0 |

The times are low where most people get rules, because rules answer at once. The budget is the first limit in a rush, then the 500 cap. A true burst of 1,000 was not simulated; by calculation only about 47 would get AI at 1 USD.

## By reads a day

Estimates. Assumed: a 1,000 character message, 300 output tokens, no retries, about 8 Worker requests for each visit, 30 days a month. Gemini 3.5 Flash-Lite at 0.30 USD in and 2.50 USD out per million tokens (list prices read 27 Dec 2026): about 0.0012 USD a read.

| Reads a day | What breaks first | AI cost if every read used AI | Cloudflare | Next step |
|---|---|---|---|---|
| 1,000 | The 500 cap: half get rules | 1.19 USD a day, 36 a month | Free plan | Paid Gemini tier; raise the cap and the budget to about 2 USD |
| 10,000 | The same cap. Free Worker requests are nearly full (about 80,000 of 100,000) | 11.86 USD a day, 356 a month | Free plan, little room | Workers Paid; free static files (`ops/REQUESTS.md` 6); Gemini tier with a cap above 356 USD a month |
| 100,000 | On the free plan the site itself answers 429 | 118.59 USD a day, 3,558 a month | about 12 USD a month, CPU time not counted | Workers Paid, a higher Gemini tier, then split the shared counters |

- With today's caps the AI cost stays at or under 3 USD a day whatever the traffic.
- Google lists a monthly cap of 250 USD on Tier 1 and 2,000 USD on Tier 2, and does not publish requests per minute on that page. Check the project's limits in AI Studio ([rate limits](https://aistudio.google.com/docs/rate-limits)).
- The simulation counted up to 7.3 counter writes and alarms for each read, before the later clean-up deletes. Past the 500 cap, a read still writes to the visitor's counters.
- At 100,000 reads a day the average is about 1.2 a second, far under one counter object's limit. Bursts were not tested on Cloudflare.
- The Cloudflare figure uses [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/): 5 USD base, plus extra requests.

## What breaks first, in order

| Order | Breaks | Sign | Next step |
|---|---|---|---|
| 1 | The hourly and daily caps (our setting) | `shared-hourly-limit`, `shared-daily-limit` | Paid Gemini tier, then raise caps and budget |
| 2 | Free Worker requests or counter writes ([limit](https://developers.cloudflare.com/workers/platform/limits/)) | 429 or error 1027 | Workers Paid |
| 3 | 10 ms CPU on the free plan ([limit](https://developers.cloudflare.com/workers/platform/limits/)): rules on 6,000 characters took 35 to 50 ms on our computer in two runs | CPU exceeded errors | Workers Paid or a faster rules path |
| 4 | Gemini requests per minute or monthly cap | `rate-limited` | Higher tier |
| 5 | One shared counter object ([soft limit](https://developers.cloudflare.com/durable-objects/platform/limits/)) | Counter errors in a burst | Split the shared counters |

First load is 293,403 gzip bytes (measured 30 Dec, `npm run budget`). The budget is 340,000.

## Ideas from a larger design, and when we would add them

The reference design we studied has a queue, workflows, an outbox, a dead-letter queue and tracing. One request here is one short call with nothing to lose, so none of them is in yet.

| Idea | Add it when | Why not now |
|---|---|---|
| Event queue | Work must go on after the person leaves, or a burst outruns Gemini | A queue only delays an answer the person is waiting for. Rules answer at once. |
| Workflows | A step must wait days and survive restarts, with more than one timer per project | The client loop's steps are a fixed table. One stored state per project should be enough. |
| Outbox | A state change and an email must never disagree | No email is sent by the service today. Add it with the first automatic send. |
| Dead-letter queue | We have a queue, and one message in it fails again and again | There is no queue. |
| Tracing | One request crosses three or more services, or a slow read cannot be explained from its log line | Each request writes one line with outcome, time and tries. |

## Before raising any cap

1. Measure real output tokens and response time with the paid key.
2. Measure Worker CPU on Cloudflare. On this computer the rules path took 35 to 50 ms for a 6,000 character message in two runs.
3. Set a Google budget alert.
4. Run a small load test on a separate deployment with its own key.
