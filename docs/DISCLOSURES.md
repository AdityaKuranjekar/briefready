# Disclosures

| What | Kind | Where used |
|---|---|---|
| Claude Code | AI tool | Research, planning, code, tests, writing and review, including reviews in the role of a judge, freelancer or client |
| Codex and Antigravity (Gemini) | AI tools | Code for separate modules, and the test runs of Gemini models. Reviewed and tested before merging |
| OpenAI image generation | AI tool | Tanka the tailorbird, in every pose |
| OpenAI image generation | AI tool | Redesign, 28 Dec: Dot the clay ink bottle and every clay and paper photo in the art folder of that redesign (since removed) |
| ChatGPT | AI tool | Suggestions for wording on the site and in the PDF |
| Google Gemini 3.5 Flash-Lite | AI service | The product's first AI provider |
| Adaption AI | AI service | Second AI provider. Calls from our Cloudflare server were refused when we last tried, on 30 Dec 2026 |
| Microsoft Clarity | Analytics service | Home page only, after consent |
| Sentry | Error reports | Test site. Error type, file and screen only: no messages, text or addresses |
| UptimeRobot | Uptime check | Opens the health page every 5 minutes |
| Resend | Email service | Email, only when a key is set |
| Cloudflare | Hosting | Workers, Durable Objects and static files |
| Agent skills from gstack, pstack, superpowers, agent-skills and others | Reused open-source instructions | Development process only, on the `skills` branch. Not part of the product |

- Planning notes, research and agent tooling were started in a separate private repository on 27 Dec 2026 at 08:25 IST, before the window opened at 10:00. That repository holds no product code and can be shown to the organisers.
- This repository was created after 10:00 IST on 27 Dec 2026.
- Private-data detectors: on 30 Dec 2026, commit `1758b2c` on the `round3` branch adapted code from the public project briefready-gamma (`server/src/ai/pii.js`). Commit `666f2a2`, 12 minutes later, replaced it with detectors we wrote ourselves, and those are what the product uses. The earlier version stays visible in the history. What still looks alike is public: the GSTIN format, key prefixes and checksum tables.
- Other reused code or templates in the product: none so far, apart from the open-source packages in `package.json`: React, React DOM, pdf.js (`pdfjs-dist`), Vite and its React plugin, Vitest, TypeScript and its React types, Biome and Wrangler.
- Font: Anek Latin and Anek Devanagari, open-source (OFL), installed through Fontsource.
- Evaluation set: 40 client messages written by AI. The current answer key was made by two AI labellers. Labels from two people come next.
- Design ideas studied from our own earlier projects (principles only) and from public websites. No code, art or text copied.

## Public hackathon projects studied for ideas

Behaviour was studied. No code from them is in the product today. One was adapted for 12 minutes, as listed above.

- briefreadygo.cv
- briefready-five-jade
- briefready-finals
- briefready-gamma
- brief-ready-coral
- briefready.zekoylabs.cv (its repository is AGPL-3.0)
