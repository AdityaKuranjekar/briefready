# How we test the reading

The worst mistake BriefReady can make is a **wrong Clear**: telling the freelancer something is settled when it is not. That is the main number. A needless question is the second.

## 25 new messages, our rules only, 29 December 2026

Messages and expected labels were written by AI (Claude) and saved before the rules were run on any of them. No person labelled them, and no model was called. The author had just worked on the same code, so this is not a blind set. Labels are per type of point, so a right type with the wrong quote is not caught. Cases are in `bench/unseen-cases.json`; run `npx vitest run bench/unseen.test.ts --silent=false`.

| Run | Wrong Clears | Settled points held back, of 20 | Open points not listed, of 36 | Refused or absent work listed, of 28 |
|---|---|---|---|---|
| First run | 2 | 5 | 2 | 1 |
| Tuned, after fixing what it showed | 2 | 2 | 0 | 0 |

The first row is the fairer one, and the second is a tuning result. The two wrong Clears left are a video with its count and length, and posts with their count, platform and captions writer. The rules mark that core point Confirmed and list the other details apart; our labels had called the whole point open. We kept the labels. The two points still held back are cash on delivery said straight after a refusal, and a date changed with "make that".

## Result on the model we ship, 29 December 2026

Gemini 3.5 Flash-Lite over its API, one run each, the same 40 messages and answer key as below.

| Reading | Wrong Clears, of 276 | Still held back although settled, of 31 | Quotes not in the message |
|---|---|---|---|
| Gemini 3.5 Flash-Lite alone, plain prompt, 28 December | 102 | 3 | 1 of 181 |
| BriefReady on 28 December | 6 | 18 | 0 |
| BriefReady on 29 December, the Round 2 build | 8 | 20 | 0 |

The Round 2 build is not better on this set. With one run each, a change of two points can be chance. One of the eight was a real mistake: "take it over from 1 March" read as a finish date. We fixed it after this run and did not run the set again.

The two rows differ in the prompt as well as the checks, so this measures the whole reading step, not the checks alone. Holding back 20 of 31 settled points is the price, and it is the next thing to improve. These messages were used to fix bugs, so expect a new set to be harder.

## Earlier result with two other models, 27 December 2026

40 messages we made with AI, 307 points in the answer key: 276 not settled, 31 settled.

| Reading | Wrong Clears, of 276 | Still held back although settled, of 31 | Quotes not in the message |
|---|---|---|---|
| Gemini Hydrogen (Low) alone | 67 | 2 | not compared |
| Gemini Hydrogen (Low) with our checks | 16 | 12 | 0 |
| Gemini Neon (Low) alone | 63 | 3 | not compared |
| Gemini Neon (Low) with our checks | 14 | 14 | 0 |
| Our rules, no AI | 5 | 25 | 0 |

On the 10 messages held back until the end, the first run gave 18 to 10 and 17 to 10 wrong Clears of 73.

## Read this before quoting a number

- The answer key was made by two AI labellers and a fixed rule for disagreements. No person has labelled it yet. The two agreed on clear or waiting for 175 of 195 points they both found.
- We fixed bugs after reading these messages, including the held-back ones. The full-set numbers are tuning results. A new unseen set and human labels are needed for a fair score.
- Every model ran once. The two earlier models ran through a command-line tool, not through the API.
- Asking about everything would score zero wrong Clears. That is why both columns are printed.

## What each fix came from

| What the message said | What went wrong | Now |
|---|---|---|
| "Budget 5000. Actually 8000 max." | Kept 5000 | Held: corrected later |
| "My cousin's shop has online booking." | Added booking | Held: someone else's shop |
| "Online payments would be a headache for us." | Added payments | Held: a dislike |
| "…, or a form. I'll confirm." | Settled the first half | Held: taken back in the next sentence |
| "2-3 options dikhana" | Read as a settled count | Held: a range |
| "I will do the order form myself" | Listed as our work | Set aside: the client does it |
| "Online payment later, not in this version." | Listed as our work | Held: postponed |
| "We'll send the photos and the menu text." | A model's title put it under our work | Stated as the client's side |
| "Need it before 15 February" | A model's title made the reply ungrammatical | Repeated as a wish, never a promise |
| "Keep it simple", skipped by a model | Vague word lost | Put back by our word list |

Each row is a permanent test in `src/engine/falseClear.test.ts`, `src/engine/settledDetail.test.ts`, `src/promises.test.ts`, `src/reply.test.ts` or `src/extract/run.test.ts`.

## Other checks

- The 27 and 28 December results were run before the 29 December changes to the rules and the prompt (an updates-after-launch decision). The 29 December row includes them.
- `npm test`: unit and pipeline tests.
- `STRESS=1 npx vitest run bench/invariants.test.ts`: 20,000 generated messages; every quote must exist in its message, and nothing refused may be promised.
- `npm run e2e`: the built site in real Chrome, by mouse, by keyboard, at phone width, offline and with broken drafts.
