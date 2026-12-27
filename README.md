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

Nothing is online yet. Paste a message, or pick an example (A bakery, In Hinglish, Almost nothing), and press **Read the message**.

- **They wrote** shows the client's message with the quoted words underlined.
- **Ask first** lists what is still open, with its questions. Answer with a choice, **Something else** or **Not sure**. **Clear, so it goes in your reply** lists the rest.
- **Change** on an item renames it, adds an **Include only if** condition or removes it. You can also add an item, and undo changes.
- **Not used** lists points an AI reading proposed that were refused, because the words are not in the message or the client said no to them.
- **You reply** holds the reply, brief and checklist, each with a copy button. A reply you edited is kept, and you are warned if the brief has changed since or if it holds a price, date or number that is not in the message or answers.

Your draft and edited reply are saved in this browser.

The browser masks recognised sensitive text before sending an extraction request. A deployed Worker would call Google Gemini. The browser checks the returned quotes against your message and uses its own local rules if the API is unavailable, including in local Vite. If reading takes more than six seconds, you can choose the quick local reading.

## Tests

- `npm run typecheck` checks TypeScript.
- `npm test` runs the unit tests.
- `npm run build` builds the production frontend into `dist/`.
- `npm run e2e` builds and checks it in headless Chrome through DevTools using Node 22. It uses the standard Windows Chrome path or `CHROME_PATH` and starts and stops its own Vite preview.

If an isolated test environment prevents Chrome's own sandbox from starting, set `E2E_CHROME_NO_SANDBOX=1` for the e2e command in that environment only.

## Limits

The editor accepts up to 6,000 JavaScript string units per message. The API allows each visitor 10 reads a minute and 30 a day, and 500 reads a day in total. Days and minutes are counted in UTC. Masking and extraction use heuristics. Review the result before sending it. Price, effort, and delivery commitments are yours to decide.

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
