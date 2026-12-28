# Runbook

Run commands from the repository with Node.js 22, Chrome and the locked npm packages. Deploy and secret commands need access to the right Cloudflare account. `SITE` is the site's address. The site is live at https://briefready.briefready.workers.dev since 28 December 2026.

## Deploy

1. `npm ci`, `npm run typecheck`, `npm test`, `npm run e2e` (also builds `dist/`).
2. `node ops/drills.mjs`, `node ops/load.mjs`, `node ops/secret-scan.mjs`, `npm audit`.
3. `npx wrangler login`, check the account with `npx wrangler whoami`, then `npx wrangler deploy`.
4. Note the version ID.
5. First time: add the key (see Rotate the key) and set a Google budget alert.

## Check

1. `curl SITE/api/health` returns 200 and `{"ok":true,"ai":true}`. `ai:false` means no key or the off switch. Health does not test the key or Google.
2. `curl -I SITE` shows `content-security-policy` and `x-frame-options`.
3. Read an example on the site. It should say "Read by AI. Our code checked every quote."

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
| `timeout` | No answer in 18 s (the page moves to rules at 4 s) | Check Google status |
| `client-disconnected` | The person left, or the page moved to rules | Look only if it rises sharply |
| `not-set-up` | No key | Add the key |
| `spend-ceiling` | Today's budget is held or used | Check spend; raise the budget only on purpose |
| `spend-unknown` | Money counter unreachable | Check Cloudflare status |
| `visitor-minute-limit`, `visitor-daily-limit` | One network's limit | None; shared offices can hit it |
| `shared-daily-limit` | 500 reads today | Resets at midnight UTC; raising it needs a code change |
| Site shows 429 or error 1027 | Cloudflare free daily limit | Move to Workers Paid |

## Abuse

Watch request counts and outcomes. To contain: off switch. If the key is exposed: rotate it. Record the UTC times and counts. Keep client messages and keys out of notes.

## Practise

`node ops/drills.mjs` runs these failures on your computer with a fake provider. It does not test the deployed site.
