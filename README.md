<div align="center">

# BriefReady

**Turn a vague client message into a brief you can price.**

[**Try it live**](https://briefready.briefready.workers.dev) (no sign-in) · [Features](#features) · [Quick start](#quick-start) · [Docs](#docs)

![A client message is pasted, read, turned into one question, then a draft brief, a reply and a checklist](docs/images/demo.gif)

</div>

## What it does

BriefReady reads a client message in English or Hinglish and keeps three things apart:

- **Confirmed:** the client clearly said it. Their exact words are shown.
- **Unclear:** they said something that could mean many things.
- **Missing:** they never mentioned it, and it changes the job.

Then it writes a short reply, a project brief and a checklist. AI only suggests. Plain code decides. It never offers a price or a date for you.

## Features

| Feature | Where in the code |
|---|---|
| Reading, quote checks and decisions | `src/extract`, `src/engine` |
| Hiding personal details | `src/privacy/mask.ts`, `src/privacy/detectors.ts` |
| Second AI provider (Adaption) | `src/extract/adaption.ts` |
| Extra readers that look for disagreements | `src/readers` |
| Client loop: private link, answers, sign off, changes | `src/loop`, `src/server/projects.ts`, `src/web/loop` |
| Email to the client (needs Resend) | `src/server/mail.ts` |
| Bring in a file, email, WhatsApp export or dictation | `src/web/bringin`, `src/web/readFile.ts` |
| Screenshots, with areas you can hide | `src/web/media`, `src/server/screens.ts` |
| Copy or export to WhatsApp, email, Markdown, Jira, Linear, Notion | `src/web/takeout` |
| Send to a Slack or Discord webhook | `src/server/push.ts` |
| Your own AI key and other settings | `src/web/settings`, `src/server/ownkey.ts` |
| Extra words to hide from AI and from anything you send out | `src/web/hidden` |
| Price sheet from the brief, using your own rate and hours | `src/web/estimate` |
| One-page agreement to print, and a calendar reminder | `src/web/agree` |
| Client page in English and Hindi (questions stay in the language they were written in) | `src/web/i18n` |
| Recovery when a file is missing during an update | `public/start.js`, `src/web/later.tsx` |
| Saved briefs, quick menu, dark panel, price check | `src/web/desk` |
| Home page | `src/web/home` |
| Learns which questions you usually ask, on your device only | `src/web/learn` |
| "What changed" after a follow-up | `src/web/changes`, `src/engine/compare.ts` |
| Payment and scope traps, and your standard terms | `src/engine/risks.ts`, `src/web/terms` |
| Accuracy page | `src/web/trust` |
| Analytics consent | `src/web/clarity` |
| Tamper-evident record and signed receipt | `src/loop/ledger.ts`, `src/web/receipt`, [docs/LEDGER.md](docs/LEDGER.md) |
| MCP server at `/mcp` | `src/server/mcp.ts` |
| Page that shows the MCP server and the extension | `src/web/tools` |
| Error reports without any client text | `src/web/errors`, `src/server/errors.ts` |
| Chrome extension (not in the store) | `extension/` |
| Benchmark | `bench/r3` |
| AWS files (not deployed) | `infra/aws` |

## Quick start

You need Node.js 22. No key is needed: without one, our own rules read the message.

```sh
npm ci
npm run dev
```

To use AI or deploy to your own Cloudflare account, follow the [runbook](docs/RUNBOOK.md).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Local development server |
| `npm run build` | Type check and build |
| `npm test` | Unit tests |
| `npm run test:ops` | Platform and AWS adapter tests |
| `npm run e2e` | Build, then browser tests |
| `npm run typecheck` | TypeScript only |
| `npm run lint`, `npm run format:check` | Biome checks |
| `npm run drills` | Failure drills |
| `npm run load` | Load simulation with fake AI and storage |
| `npm run scan` | Secret scan |
| `npm run budget`, `npm run licences`, `npm run smoke` | Size budget, licence check, smoke test |

## Architecture

```mermaid
flowchart LR
  subgraph device[Your device]
    UI[React app: mask, check quotes, decide] --- S[(Local storage)]
    X[Chrome extension: checks on device]
  end
  subgraph cf[Cloudflare]
    W[Worker: limits, budget, mask check]
    D[(Durable Objects: counters, project rooms)]
  end
  UI -- masked text --> W
  W --- D
  W --> G[Gemini]
  W -. second .-> A[Adaption]
  W -. if set up .-> R[Resend]
  UI -- webhook send --> W
  W -.-> H[Slack or Discord]
  M[MCP client] --> W
```

More detail is in [the architecture notes](docs/ARCHITECTURE.md).

## Privacy and data flow

- Your browser hides the phone numbers, emails and ID numbers it finds before AI reads a typed message. It can miss some.
- Screenshots are sent to AI as images, so automatic text hiding does not apply. Cover private areas before sending.
- Gemini is the first AI provider and Adaption is the second. The extra readers try Adaption first.
- With your own key, the reading goes only to that provider. The key passes through our server for that request and is not logged or kept there.
- Microsoft Clarity loads only on the home page, and only after you consent.
- A reading is not stored on our server. Your draft stays in your browser.
- If you create a client link, the project is stored on our server so the client can answer. It is kept up to 14 days.

## Accuracy

Copied from [`src/web/trust/result.json`](src/web/trust/result.json). Mode: rules only, without AI. Its 60 messages were kept locked while we built and used once. They are AI-written, with an AI-made answer key that people have not checked yet.

| Measure | Wrong | Most we allow | Met |
|---|---:|---:|---|
| Wrongly marked confirmed | 4 of 57 | 10% | Yes |
| Unclear words we did not flag | 13 of 55 | 20% | **No** |
| Missing decisions we did not list | 9 of 73 | 10% | **No** |
| Private details left visible | 2 of 10 | 0.01% | **No** |
| Quotes that do not match | 0 of 203 | 0% | Yes |

The AI path has not been measured on this set. The targets were chosen after a first run on 60 other messages.

## Tools used

React, TypeScript, Vite, Vitest, Biome, pdf.js, Cloudflare Workers and Durable Objects, GitHub Actions, MCP, Docker and Terraform files for AWS.

## Needs a login or key to switch on

| Item | What it switches on |
|---|---|
| `GEMINI_API_KEY` | AI reading with Gemini |
| `ADAPTION_API_KEY` | Second AI provider |
| `RESEND_API_KEY` | Email |
| AWS account | Deploying `infra/aws` |
| Chrome Web Store account | Publishing the extension |
| Slack or Discord webhook | Sending a brief to a channel. You paste your own. |

## What is not live

- The AWS files are written but not deployed.
- The extension is not in the Chrome Web Store. You can load it unpacked: see [its notes](extension/README.md).
- The Adaption call from our Cloudflare server currently gets HTTP 403 from an endpoint that is itself behind Cloudflare.

## AI assistance

AI agents helped research, plan, write and review code, and draw the art. People chose the scope, reviewed the work and decided what shipped. See the [disclosures](docs/DISCLOSURES.md).

## Docs

- [Architecture and data flow](docs/ARCHITECTURE.md)
- [Deployment and incident runbook](docs/RUNBOOK.md)
- [Threat model](docs/THREATS.md)
- [MCP](docs/MCP.md)
- [How we test the reading](docs/EVAL.md)
- [Quality targets](docs/QUALITY.md)
- [Problem statement](docs/PROBLEM.md)

## Licence

[MIT](LICENSE). Packages and fonts keep their own licences.
