<div align="center">

# BriefReady

**Turn a vague client message into a brief you can price.**

[**Try it live**](https://briefready.briefready.workers.dev) (no sign-in) · [How it works](#how-it-works) · [Benchmarks](#benchmarks) · [Run it](#run-it-yourself) · [Docs](#docs)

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

## Why not just ask a chatbot?

Because a chatbot fills the gaps for you, and a wrong "yes, that's settled" costs you the job. Here, **AI only suggests. Plain code decides.**

![Of 276 open points, Gemini alone wrongly called 102 settled and BriefReady 8. Of 31 settled points, Gemini alone held back 3 and BriefReady 20](docs/images/accuracy.svg)

We chose that trade on purpose. An extra question costs a minute.

## How it works

```mermaid
flowchart LR
    A([Client message<br/>or PDF]) --> B[Hide phones,<br/>emails, IDs]
    subgraph Browser
      B
      E{Is the quote<br/>in the message?}
      F{Did the client<br/>settle it?}
      G([Brief, reply,<br/>checklist])
    end
    B -->|covered text only| C[Limits and<br/>$3 a day budget]
    subgraph Cloudflare Worker
      C
    end
    C --> D[Gemini<br/>suggests points]
    D --> E
    C -. AI down, slow<br/>or over a limit .-> R[Our own rules]
    B -. offline .-> R
    R --> E
    E -->|no| X[Dropped]
    E -->|yes| F
    F -->|yes| G1[Confirmed] --> G
    F -->|not quite| G2[Unclear] --> G
    F -->|never said| G3[Missing] --> G
```

The words around each quote matter as much as the quote:

| The client writes | A quick reader hears | BriefReady |
|---|---|---|
| "Budget 5000. Actually 8000 max." | 5000 | Holds it: corrected later |
| "My cousin's shop has online booking." | Add booking | Leaves it out: someone else's shop |
| "2-3 options dikhana" | A fixed count | Does not fix a number: it is a range |
| "I will do the order form myself" | Build a form | Sets it aside: the client does it |
| "Take it over from 1 March" | Due 1 March | Does not call it a due date: work starts then |

It reads English and Hinglish. More of these are in [how we test](docs/EVAL.md#what-each-fix-came-from).

## Benchmarks

**Reading accuracy.** 40 messages, 307 points, one run each.

| Reading | Wrongly called settled, of 276 | Settled but held back, of 31 | Quotes not in the message |
|---|---:|---:|---:|
| Gemini 3.5 Flash-Lite, plain prompt | 102 | 3 | 1 of 181 |
| **BriefReady, same model** | **8** | 20 | **0** |

Read this with care. AI wrote the messages and the answer key, and we fixed bugs using them. The two rows differ in instructions as well as checks. An earlier build of ours scored 6 and 18, so a few points can be chance. [Full method, and a newer set](docs/EVAL.md).

**A flood of requests.**

![Of 20,000 simulated requests, 106 reached the AI](docs/images/flood.svg)

**Everything else we check.**

| Check | Result on 29 December 2026 | Run it |
|---|---|---|
| Unit tests | 1,587 pass | `npm test` |
| Real Chrome: mouse, keyboard, phone width, offline | 63 pass | `npm run e2e` |
| Failure drills: AI down, slow, over budget, bad requests | 24 of 24 | `npm run drills` |
| Counting under load, fake AI and storage | 0 wrong counts | `npm run load` |
| Secrets in files and history | none found | `npm run scan` |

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

Three additions are planned. None of them is built yet.

1. **The client answers through a private link.** Today you paste their answer back by hand.
2. **Compare two versions of a brief.** See what was added, changed or dropped when a client changes their mind.
3. **It learns your trade.** Your usual questions come first, kept only in your browser.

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
