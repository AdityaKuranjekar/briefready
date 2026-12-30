# Runbook

Run commands from the repository with Node.js 22, Chrome and the locked npm packages. Deploy and secret commands need access to the right Cloudflare account. `SITE` is the site's address. The site is live at https://briefready.briefready.workers.dev since 28 December 2026.

## Deploy

1. `npm ci`, `npm run typecheck`, `npm test`, `npm run e2e` (also builds `dist/`).
2. `npm run lint`, `npm run format:check`, `npm run test:ops`, `npm run budget`, `npm run licences`, `node ops/drills.mjs`, `node ops/load.mjs`, `node ops/secret-scan.mjs`, `npm audit`.
3. `npx wrangler login`, check the account with `npx wrangler whoami`, then `npx wrangler deploy`. The bindings list must show `API_LIMIT`. If the account refuses the rate limit binding, delete `ratelimits` from `wrangler.jsonc` and deploy again; the other limits still apply.
4. Note the version ID.
5. First time: add the key (see Rotate the key) and set a Google budget alert.

## Staging

Not set up yet. It needs a `staging` block in `wrangler.jsonc`, a GitHub environment named `staging` with the secret `CLOUDFLARE_API_TOKEN` and the variable `STAGING_URL`, and the staging Worker's own `GEMINI_API_KEY` if it should use AI. Then run the CI workflow by hand (Actions, CI, Run workflow). It deploys only if every check passes, then runs the smoke check.

## Check

First run `node ops/smoke.mjs SITE`. It only reads: headers, health, 404s and first load weight. It costs nothing and counts against the 60 a minute limit. Then:

1. `curl SITE/api/health` returns 200 and `{"ok":true,"ai":true}`. `ai:false` means no key, the off switch, a used-up budget, hourly or daily share, or a counter that cannot be reached. The answer can be 10 seconds old. Health does not test the key or Google.
2. `curl -I SITE` shows `content-security-policy` and `x-frame-options`.
3. Read an example on the site. It should say "AI read this, and our code checked every quote."

## Roll back

1. `npx wrangler deployments list`, then `npx wrangler rollback <VERSION_ID>`.
2. Repeat Check. Counters and browser drafts are not rolled back. If Cloudflare refuses because of a counter migration, deploy a forward fix. [Rollbacks](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)

## Rotate the key

1. Create a new key in the right Google project.
2. `npx wrangler secret put GEMINI_API_KEY` and paste it at the prompt. Never put it in a command, file or chat.
3. Repeat Check, then delete the old key. If a key leaked, delete it first; people get rules meanwhile.

Visitor counts are hashed with the key, so rotation starts every network's count again. The shared and money counts stay.

## Off switch

`npx wrangler secret put AI_OFF`, enter `1`. No AI call is made; people get "AI is switched off" and a brief from rules. Turn AI back on with `npx wrangler secret delete AI_OFF`.

Change the daily budget the same way with `AI_DAILY_BUDGET_USD` (`0` allows no AI call).

## Spend alarm

There is no automatic alarm in the app.
- Set a budget alert in Google Cloud Billing for the key's project. An alert warns; it does not stop spending.
- `curl SITE/api/health` shows `spentShare`, the share of today's budget used, to one decimal. It is absent at zero.
- If spend looks wrong: off switch first, then check Google's usage page, then rotate the key.

## When something fails

Logs: Cloudflare dashboard, the Worker's Logs tab. Each line has an `outcome`. In every row below the person still gets a brief from rules, unless the last row applies.

| `outcome` | Meaning | Do |
|---|---|---|
| `rate-limited` | Google said 429 | Check quota in AI Studio |
| `unavailable` | Google down or refusing the key, or counter down | Check Google and Cloudflare status, then the key |
| `bad-response` | Unreadable answer or wrong model name | Check `GEMINI_MODEL`; roll back if it follows a deploy |
| `timeout` | No answer in 18 s (the page moves to rules at 12 s) | Check Google status |
| `client-disconnected` | The person left, or the page moved to rules | Look only if it rises sharply |
| `not-set-up` | No key | Add the key |
| `spend-ceiling` | Today's budget is held or used | Check spend; raise the budget only on purpose |
| `spend-unknown` | Money counter unreachable | Check Cloudflare status |
| `visitor-minute-limit`, `visitor-daily-limit` | One network's limit | None; shared offices can hit it |
| `visitor-hourly-limit` | One network read 50 this hour | Resets on the hour |
| `shared-hourly-limit` | 100 reads this hour | Resets on the hour; see Abuse if it keeps happening |
| `shared-daily-limit` | 500 reads today | Resets at midnight UTC; raising it needs a code change |
| `too-many-requests` | One network passed 60 API requests a minute | None; see Abuse if it keeps happening |
| Site shows 429 or error 1027 | Cloudflare free daily limit | Move to Workers Paid |

## Abuse

Watch request counts and outcomes. Record the UTC times and counts. Keep client messages and keys out of notes.

| What you see | Do |
|---|---|
| Many `too-many-requests` | Nothing is being spent. If requests near 100,000 a day, lower `ratelimits` in `wrangler.jsonc` and redeploy, or move to Workers Paid. |
| `shared-hourly-limit` hour after hour | Someone is using the share up. Off switch if the spend or the day matters more than AI. |
| Spend rising fast | Off switch, or `AI_DAILY_BUDGET_USD`. The default ceiling is 3 USD a day. |
| Counter errors (`unavailable`, `spend-unknown`) with high traffic | The free counter limits are used up. No AI call is made; wait for midnight UTC or move to Workers Paid. |
| Key exposed | Rotate it. |

Limits: 60 API requests a minute for one network at each Cloudflare location (`wrangler.jsonc`); 10 reads a minute, 50 an hour and 100 a day for one network (`VISITOR_MINUTE_CAP`, `VISITOR_HOURLY_CAP`, `VISITOR_DAILY_CAP`); 100 reads an hour for everyone (`SHARED_HOURLY_CAP`); 500 a day (code). Raise the four variables only for a benchmark run, then delete them.

An AI-off switch does not stop requests reaching the Worker.

## Nightly run

At 02:00 IST: unseen messages with rules only, drills, load simulation, audit and licences. No key. GitHub mails a failure to whoever last changed the schedule. It does not watch the live site.

## AWS

Not deployed. See [infra/aws](../infra/aws/README.md).

## Practise

`node ops/drills.mjs` runs these failures on your computer with a fake provider. It does not test the deployed site.
