<div align="center">

# BriefReady

**Turn a vague client message into a brief you can price.**

[**Try it live**](https://briefready.briefready.workers.dev) (no sign-in, no API key) · [How it works](#how-it-works) · [Benchmarks](#benchmarks) · [Tools](#tools-we-use) · [Run it](#run-it-yourself) · [Docs](#docs)

![A client message is pasted, read, turned into one question, then a draft brief, a reply and a checklist](docs/images/demo.gif)

</div>

> "Build a modern website quickly."

What is "modern"? Which pages? By when? A freelancer who guesses pays for the guess.

BriefReady reads the message and keeps three things apart:

| | What it means | From the message above |
|---|---|---|
| 🟢 **Confirmed** | The client clearly said it. Their exact words are shown. | Nothing yet |
| 🟠 **Unclear** | They said something, but it could mean many things. | "modern", "website", "quickly" |
| 🔴 **Missing** | They never mentioned it, and it changes the job. | Who sends the text and photos, who approves, who updates the site later |

Then it writes a **reply with at most three questions**, a **project brief** and a **deliverables checklist**. You can edit and copy all of it. It never offers a price or a date for you.

> **The live site now runs a newer version**, on the [`round3`](https://github.com/AdityaKuranjekar/briefready/tree/round3) branch. It adds client links, "what changed", learned questions, screenshots, dictation and a second AI. This page describes the Round 2 code and its tests.

## Who it is for

Freelancers and small teams who get jobs as chat messages and must reply with a price.

1. A client writes on WhatsApp or email. You paste the message, or open a `.docx`, `.pdf` or `.txt` file.
2. You see what is settled, what is unclear and what nobody mentioned, with the client's own words beside each point.
3. You pick what each vague phrase probably means, or leave it as a question.
4. You send a short reply with at most three questions.
5. You keep a project brief and a checklist to work from.

It covers websites, apps, design, video, writing, photos, social media, translation and documents.

**Do I need an API key?** No. Open the [live site](https://briefready.briefready.workers.dev) and paste a message. Our server holds the Gemini key and it never reaches your browser. If the AI is busy or a [limit](#privacy-and-limits) is reached, our own rules read the message instead.

## Why not just ask a chatbot?

Because a chatbot fills the gaps for you, and a wrong "yes, that's settled" costs you the job. Here, **AI only suggests. Plain code decides.**

![Of 276 open points, Gemini alone wrongly called 102 settled and BriefReady 8. Of 31 settled points, Gemini alone held back 3 and BriefReady 20](docs/images/accuracy.svg)

We chose that trade on purpose. An extra question costs a minute.

## How it works

![The message is covered in the browser, passes limits on our server, Gemini suggests points, then our code finds each quote and decides: Confirmed, Unclear or Missing. If AI is down, our own rules read it](docs/images/flow.svg)

The words around each quote matter as much as the quote:

| The client writes | A quick reader hears | BriefReady |
|---|---|---|
| "Budget 5000. Actually 8000 max." | 5000 | Holds it: corrected later |
| "My cousin's shop has online booking." | Add booking | Leaves it out: someone else's shop |
| "2-3 options dikhana" | A fixed count | Does not fix a number: it is a range |
| "I will do the order form myself" | Build a form | Sets it aside: the client does it |
| "Take it over from 1 March" | Due 1 March | Does not call it a due date: work starts then |

It reads English and Hinglish. More of these are in [how we test](docs/EVAL.md#what-each-fix-came-from).

### Architecture

```mermaid
flowchart LR
  subgraph browser[Your browser]
    P[Paste or open a file] --> K[Hide private details]
    Q[Find every quote] --> E[Decide: Confirmed, Unclear, Missing]
    E --> O[Reply, brief, checklist]
    K -. AI off, slow or over a limit .-> F[Our rules]
    F --> Q
  end
  subgraph cf[Cloudflare]
    W[Worker: check, hide again, limit] <--> C[(Durable Objects: counts and money)]
  end
  K -- hidden version only --> W
  W --> G[Gemini 3.5 Flash-Lite]
  G -- points with quotes --> W
  W --> Q
```

Gemini is the only AI step. Everything else is code you can read here. More in [the architecture notes](docs/ARCHITECTURE.md).

## Benchmarks

### Sixty locked messages

We finished this code on 29 December. The next day AI wrote 60 new messages, 35 in English and 25 in Hinglish, and we ran them once with each reader.

![Mistakes on 60 locked messages. With Gemini, four of five limits are met. The table below has every number](docs/images/benchmark.svg)

| Kind of mistake | Our rules, no AI | With Gemini | Most we allow |
|---|---:|---:|---:|
| Open points called settled | 7.1% (4 of 56) ✅ | 5.8% (4 of 69) ✅ | 10% |
| Unclear words missed | 52.7% (29 of 55) ❌ | 20.0% (11 of 55) ✅ | 20% |
| Missing decisions not listed | 12.3% (9 of 73) ❌ | 6.8% (5 of 73) ✅ | 10% |
| Quotes that don't match | 0.0% (0 of 185) ✅ | 0.0% (0 of 192) ✅ | 0% |
| Private details left visible | 20.0% (2 of 10) ❌ | 20.0% (2 of 10) ❌ | 0.01% |

**With Gemini, 4 of 5 limits are met**, and 46 of 60 messages had no mistake in the first four rows. The typical wait was 2.6 seconds.

- **What still fails:** two private details stayed visible, both website links.
- **Read this with care:** AI wrote the messages and the answer key, and no person has checked them yet. It is one run each, on a laptop. Google was busy or too slow several times, so those messages were asked again.
- **Check it:** [Gemini results](docs/benchmarks/round2-gemini.json), [rules results](docs/benchmarks/round2-rules.json), and the [messages](https://github.com/AdityaKuranjekar/briefready/blob/round3/bench/r3/cases.json) on the `round3` branch.

### Gemini alone against BriefReady

40 messages, 307 points, one run each. This is an older set.

| Reading | Wrongly called settled, of 276 | Settled but held back, of 31 | Quotes not in the message |
|---|---:|---:|---:|
| Gemini 3.5 Flash-Lite, plain prompt | 102 | 3 | 1 of 181 |
| **BriefReady, same model** | **8** | 20 | **0** |

Read this with care. AI wrote the messages and the answer key, and we fixed bugs using them. The two rows differ in instructions as well as checks. An earlier build of ours scored 6 and 18, so a few points can be chance. [Full method, and a newer set](docs/EVAL.md).

### A flood of requests

![Of 20,000 simulated requests, 106 reached the AI](docs/images/flood.svg)

### Everything else we check

| Check | Result on 29 December 2026 | Run it |
|---|---|---|
| Unit tests | 1,587 pass | `npm test` |
| Real Chrome: mouse, keyboard, phone width, offline | 63 pass | `npm run e2e` |
| Failure drills: AI down, slow, over budget, bad requests | 24 of 24 | `npm run drills` |
| Counting under load, fake AI and storage | 0 wrong counts | `npm run load` |
| Secrets in files and history | none found | `npm run scan` |

## Tools we use

| Part | Tool | What it does here |
|---|---|---|
| Front end | React 19, TypeScript, Vite | The whole screen, in plain CSS with no UI kit |
| Fonts | Anek Latin, Anek Devanagari | One family for English and Hindi |
| Files | pdf.js | Reads a PDF inside your browser |
| Server | Cloudflare Workers | Checks each request and holds the AI key |
| Counting | Durable Objects | Exact limits for each network, and the daily AI budget |
| AI | Gemini 3.5 Flash-Lite | Suggests points, each with a quote |
| Our own code | Engine and rules in TypeScript | Finds quotes, decides, and reads without AI |
| Unit tests | Vitest | 1,587 tests |
| Browser tests | Real Chrome, driven by Node | 63 scenarios |
| Automatic checks | GitHub Actions | Types, tests, build, secret scan, drills and load |
| Design | Figma | Screens and design system |

## Analytics

This version has no tracking scripts and no advertising cookies. The newer live version uses Microsoft Clarity on the home page only, after you press Allow, and Sentry for errors without message text. The server writes one log line for each request, without the client's words:

```json
{ "outcome": "ok", "ms": 1704, "characters": 71, "pointsKept": 2, "model": "gemini-3.5-flash-lite", "inputTokens": 1590, "outputTokens": 431, "costUsd": 0.001555 }
```

In our 60-message test that gave us:

| Measure | Result |
|---|---:|
| Typical AI answer | 2.9 s |
| Average tokens for each reading | about 2,070 |
| Average AI cost | $1.65 for 1,000 short messages |

These come from our own test, not from visitors. Longer messages take longer, about 7 seconds in an earlier check.

## Run it yourself

You need Node.js 22. No key is needed: without one, our own rules read the message.

```sh
npm ci
npm run dev
```

To use AI or put it on your own Cloudflare account, follow the [runbook](docs/RUNBOOK.md).

## Privacy and limits

- Your browser hides the phone numbers, emails and ID numbers it finds before AI reads the message. It can miss some.
- Our server stores no messages. Your draft stays in your browser.
- Each network gets 10 readings a minute, 50 an hour and 100 a day. Everyone together gets 100 an hour and 500 a day. After that, our own rules read the message.
- Messages can be up to 6,000 characters. Check the brief before you send it. Price, effort and dates are yours to decide.
- Known gaps, such as a very large attack from many networks, are listed in the [threat model](docs/THREATS.md).

## What comes next

Three additions for Round 3. First versions went live on 31 December 2026, from the [`round3`](https://github.com/AdityaKuranjekar/briefready/tree/round3) branch.

1. **The client answers through a private link.** No more pasting their answer back by hand.
2. **Compare two versions of a brief.** See what was added, changed or dropped when a client changes their mind.
3. **It learns your trade.** Your usual questions come first, kept only in your browser.

That branch also tries a second AI, Adaption. On the same 60 messages it was close to Gemini: they tied on 55. Its service still refuses calls from our Cloudflare server, so the live site reads with Gemini.

## Find your way around

```text
src/engine    decides Confirmed, Unclear or Missing
src/extract   reads the message, with AI or with rules
src/privacy   hides personal details
src/server    limits, budget and the call to Gemini
src/web       the screens
bench, e2e, ops   accuracy, browser tests, drills and load
```

## AI assistance

AI agents helped research the problem, plan the project, write and review code, and draw Tanka the tailorbird. People chose the scope, reviewed the work, and decided what shipped. See the [project disclosures](docs/DISCLOSURES.md).

## Docs

- [Architecture and data flow](docs/ARCHITECTURE.md)
- [Deployment and incident runbook](docs/RUNBOOK.md)
- [Threat model](docs/THREATS.md)
- [How we test the reading, with results](docs/EVAL.md)
- [Quality targets and measurements](docs/QUALITY.md)
- [Problem statement](docs/PROBLEM.md)

## Licence

[MIT](LICENSE). Packages and fonts keep their own licences: see the [disclosures](docs/DISCLOSURES.md).
