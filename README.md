# BriefReady

A client writes: "a modern website, plus online orders". Is that a WhatsApp button, an order form or a cart with payment? A freelancer who guesses pays for the guess.

**Open it: https://briefready.briefready.workers.dev** (no sign-in)

Paste the message. BriefReady drafts a brief that keeps three things apart: what the client confirmed, in their own words, what is unclear, and what is missing. It adds a deliverables checklist and a reply with at most three questions. You can edit and copy all of it. It never guesses, and it never promises a price or a date for you.

![The result page: the client's message on the left with the draft brief in three groups, and the reply with questions on the right](docs/images/result.jpg)

![The question screen: the client wrote "order online", and the graph branches into three choices and "I'm not sure"](docs/images/ask.jpg)

## Why not just ask an AI?

AI suggests points here, but plain code decides. Every quote must exist in the message, and the words around it are checked: a "no", a "maybe", a later correction, someone else's shop. On our 40 test messages, Gemini 3.5 Flash-Lite with a plain prompt called 102 of 276 unsettled points clear. BriefReady, with the same model, made that mistake 8 times, and held back 20 of 31 settled points in return (3 for the model alone). The answer key was made by AI, and we tuned on these messages: read [how we test](docs/EVAL.md) before quoting this.

## Run locally

With Node.js 22, run these from the project folder and open the URL Vite prints.

```sh
npm ci
npm run typecheck
npm run dev
```

## How it works

The site is live at https://briefready.briefready.workers.dev, with no sign-in. Paste a message and press **Check this message**. Answer up to three questions, or press **Skip to the reply**. The result page has:

- **They wrote**: the client's message, with the quoted words underlined.
- **Draft brief**: every point, kept apart as confirmed, unclear or missing, with the client's words under it. **Change** renames a point, adds an **Include only if** condition or removes it.
- **Questions to send**: the reply with its questions, ready to edit and copy.
- **Project brief** and **Checklist**: both can be edited and copied. What is not settled stays "To be confirmed".
- **Not used**: points set aside because the words are not in the message, the client said no, or they will do it themselves.

An edited reply is kept. You are warned if the brief changed since, or if the reply holds a price, date or number that is not in the message or answers.

Your draft and edited reply are saved in this browser.

The browser masks recognised sensitive text before sending an extraction request. The deployed Worker calls Google Gemini. The browser checks the returned quotes against your message and uses its own local rules if the API is unavailable, including in local Vite. If reading takes more than six seconds, you can choose the quick local reading.

## Tests

- `npm run typecheck` checks TypeScript.
- `npm test` runs the unit tests.
- `npm run build` builds the production frontend into `dist/`.
- `npm run e2e` builds and checks it in headless Chrome through DevTools using Node 22. It uses the standard Windows Chrome path or `CHROME_PATH` and starts and stops its own Vite preview.

If an isolated test environment prevents Chrome's own sandbox from starting, set `E2E_CHROME_NO_SANDBOX=1` for the e2e command in that environment only.

## Limits

The editor accepts up to 6,000 JavaScript string units per message. The API allows each visitor 10 reads a minute, 50 an hour and 100 a day, and everyone together 100 an hour and 500 a day in total. Days and minutes are counted in UTC. Masking and extraction use heuristics. Review the result before sending it. Price, effort, and delivery commitments are yours to decide.

## What comes next

Three additions are planned for Round 3. None of them is built yet.

1. **The client answers through a private link.** Today you paste their answer back by hand.
2. **Compare two versions of a brief.** See each point as added, changed or dropped when a client changes their mind.
3. **It learns your trade.** Your usual questions come first, kept only in your browser.

## AI assistance

AI agents helped research the problem, plan the project, write and review code, and draw Tanka the tailorbird. People chose the scope, reviewed the work, and decided what shipped. See the [project disclosures](docs/DISCLOSURES.md).

## Docs

- [Architecture and data flow](docs/ARCHITECTURE.md)
- [Deployment and incident runbook](docs/RUNBOOK.md)
- [Threat model](docs/THREATS.md)
- [How we test the reading, with results](docs/EVAL.md)
- [Quality targets and measurements](docs/QUALITY.md)
- [Problem statement](docs/PROBLEM.md)
