# BriefReady

BriefReady turns a pasted client message into an editable project brief, checklist, and reply. It quotes the request and separates work you can include from decisions that still need an answer.

## Run locally

With Node.js 22, run these from the project folder and open the URL Vite prints.

```sh
npm ci
npm run typecheck
npm run dev
```

## How it works

Paste a message or try the bakery example. Read it, check the quoted evidence, then answer questions or edit the items. You can add conditions and copy the reply, brief, or checklist. Your draft and hand-edited reply are saved in this browser.

The browser masks recognised sensitive text before sending an extraction request. The deployed Worker can call Google Gemini. The browser checks the returned quotes against your message and uses local rules if the API is unavailable, including in local Vite.

## Tests

- `npm run typecheck` checks TypeScript.
- `npm test` runs the unit tests.
- `npm run build` builds the production frontend into `dist/`.
- `npm run e2e` builds and checks it in headless Chrome through DevTools using Node 22. It uses the standard Windows Chrome path or `CHROME_PATH` and starts and stops its own Vite preview.

If an isolated test environment prevents Chrome's own sandbox from starting, set `E2E_CHROME_NO_SANDBOX=1` for the e2e command in that environment only.

## Limits

The editor accepts up to 6,000 JavaScript string units per message. The deployed API admits up to 10 requests per connecting IP per UTC minute and 500 across the Worker per UTC day. Masking and extraction use heuristics. Review the result before sending it. Price, effort, and delivery commitments are yours to decide.

## AI assistance

AI agents helped research the problem, plan the project, write and review code, and sketch the mascot. People chose the scope, reviewed the work, and decided what shipped. See the [project disclosures](docs/DISCLOSURES.md).

## Docs

- [Architecture and data flow](docs/ARCHITECTURE.md)
- [Deployment and incident runbook](docs/RUNBOOK.md)
- [Threat model](docs/THREATS.md)
- [Quality targets and measurements](docs/QUALITY.md)
- [Problem statement](docs/PROBLEM.md)

<!-- Screenshot slots
- Paste screen with the bakery example
- Reviewed brief with an example reply
-->
