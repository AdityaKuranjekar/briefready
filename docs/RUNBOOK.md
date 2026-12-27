# Runbook

Run commands from the repository with Node.js 22, Chrome, and the locked npm dependencies. Deploy and secret commands require access to the intended Cloudflare account and Worker.

## Deploy

1. Run `npm ci`, `npm run typecheck`, `npm test`, and `npm run e2e`. The e2e command also builds `dist/`.
2. Authenticate with `npx wrangler login`, confirm the account with `npx wrangler whoami`, and run `npx wrangler deploy`. The checked-in `wrangler.jsonc` deploys the assets and Worker and declares the Durable Object migration. [Wrangler Worker commands](https://developers.cloudflare.com/workers/wrangler/commands/workers/)
3. Record the version ID and site URL. Open the URL and read the bakery example. Check `GET /api/health` for HTTP 200 and `{"ok":true,"ai":false}` if the key has yet to be set. Follow the key procedure to enable AI.
4. For an AI smoke test, start a new message if a draft is open, read the bakery example, and look for the AI-read notice. Confirm `POST /api/extract` returned 200 and the quoted text matches the example. Health reports key presence only.

## Roll back

1. Use `npx wrangler deployments list` or the Cloudflare dashboard to find the last verified version. Run `npx wrangler rollback <VERSION_ID>`.
2. Recheck health and the example. Rollback changes the deployed code and configuration. Durable Object storage and browser drafts persist across versions. Cloudflare can reject rollback across a Durable Object lifecycle change. If blocked, prepare and deploy a forward fix that works with the current migration. [Cloudflare rollbacks](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)

## Rotate the Gemini key

1. Create a replacement key for the correct Google project with access to the Gemini API. [Gemini API keys](https://ai.google.dev/gemini-api/docs/api-key)
2. Run `npx wrangler secret put GEMINI_API_KEY` and enter the key at the prompt. This deploys a new Worker version. [Workers secrets](https://developers.cloudflare.com/workers/configuration/secrets/)
3. Confirm health says `"ai":true` and run the AI smoke test. Revoke the previous key once the replacement works. For a compromised key, revoke it immediately and let the browser rules serve users while replacing it.

## Model down

1. Check `GET /api/health`, then repeat the example with the Network tab open. A 503 can mean a missing key, a counter problem, or upstream unavailability. A 502 means the adapter rejected an upstream response. A 504 or browser timeout means the request ran too long.
2. Confirm the browser reports that rules read the message and still produces an editable brief. Check the key and model ID if provider access changed. Check the provider status and quota if the key is present.
3. If deliberately switching the site to rules-only during the incident, remove the Worker secret with `npx wrangler secret delete GEMINI_API_KEY`. Restore it through the rotation procedure and repeat the AI smoke test. [Wrangler secret commands](https://developers.cloudflare.com/workers/wrangler/commands/workers/#secret)

## Limit hit

- The API uses the same 429 code for the IP cap, daily cap, and Gemini rate limit. Check the Google project's usage and quota to distinguish an upstream limit. An isolated IP bucket can admit requests in the next UTC minute. The daily bucket resets at UTC midnight.
- Confirm the rules-read notice after a 429. The browser keeps the user working locally. A shared connecting IP can use the minute allowance for several people.

## Abuse

Use request rates and status codes from the deployment and Google usage to identify unusual traffic. For containment, remove the Worker key if necessary so requests stop reaching Gemini and the app uses local rules. Rotate the key if exposed. Record the UTC incident window and aggregate counts. Keep client messages and keys out of incident notes. Automated alerts and additional edge controls are planned.
