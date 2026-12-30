# Security questions

Answers for a client's security team, as of 28 Dec 2026. The app has not been checked by an outside party and holds no certification. Threats are listed in [THREATS.md](THREATS.md).

**Where does a client's message go?**
The browser hides the emails, phone numbers, names, addresses and ID numbers it recognises. The masked message goes to our Cloudflare Worker, then to Google Gemini. Google processes the text.

**Can masking miss something?**
Yes. It works by patterns. Project details, company names and anything it does not recognise go through. Do not paste what you may not share with Google.

**What does Google do with it?**
It depends on the key's billing ([Google's terms](https://aistudio.google.com/docs/terms)).
- Unpaid: Google uses the text and answers to improve its products, and people may read them. Google says not to send sensitive or personal information.
- Paid: not used to improve products, but logged for a limited time to detect misuse.
- Users in the EEA, UK or Switzerland may only be served on the paid tier.
- Google requires users to be 18 or older.

The live key's tier has not been confirmed. Treat it as unpaid until it is.

**What do you store?**
Nothing, unless you make a client link. A client link keeps the title, the points with private details masked, the questions and the answers for up to 14 days, and you can erase it at any time. The draft, with the original message, stays in your browser's local storage until it is replaced or you clear site data. Counters hold a number under a keyed hash of the network address and the day, and delete it when the window ends.

**What do error reports contain?**
The kind of error, the place in our own code, the screen name and the browser family. The error text is replaced with "[hidden]" unless it is on a fixed safe list. They go through our server to Sentry, without the visitor's address.

**What is logged?**
One line for each request: random ID, outcome, time taken, attempts, message length, points kept and dropped, model, prompt version, tokens and cost. No message text, address or key. `ops/drills.mjs` checks this. Cloudflare's own per-request log is switched off in `wrangler.jsonc`; Cloudflare still handles the traffic under its own terms.

**Who can read the Gemini key?**
It is a Worker secret, sent only to Google. It is never sent to the browser. People with access to the Cloudflare account can replace it.

**Can another website use your API?**
A browser on another site is refused. A script can fake that header, so limits also apply per network, for everyone together, and on money. There is no login.

**What stops a large bill?**
500 AI reads a day, a daily budget (3 USD unless changed) and an off switch. If the counter cannot be reached, no AI call is made. The budget is our own estimate from token counts; also set a Google budget alert.

**Which browser protections are set?**
Content-Security-Policy that allows only this site's files and blocks framing, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, a Permissions-Policy that turns off camera and location and allows the microphone only for this site (for Dictate), `Strict-Transport-Security`, `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy: credentialless`. Clarity's addresses are allowed in the policy, but it loads only after consent.

**What about oversized or bad input?**
Bodies over 32 KiB and messages over 9,000 characters are refused. Errors are short codes with no internal detail.

**Can a message trick the AI?**
It can try. The message is sent as data, code checks that quotes exist in the message, and nothing is sent to a client without you. These checks are not a guarantee. Test cases are in `bench/`.

**Dependencies and secrets?**
`npm audit` found 0 known vulnerabilities on 28 Dec 2026. `ops/secret-scan.mjs` found no key in the files or history it scanned; it matches common key shapes only. The CI file runs both on each push.

**What is missing?**
No login, no alerting, no bot protection, no data processing agreement, no choice of data region, no security contact published.
