# BriefReady

Paste a client's project request. Get an editable brief that shows which items are clear enough to promise, which wait for an answer, and the client's own words behind each one.

Built for CodeOfDuty, 27 Dec 2026 to 6 Jan 2027. **Status: planning. Nothing runs yet.** Run steps and a live link will be added when they work.

- [Problem statement](docs/PROBLEM.md)
- [Disclosures](docs/DISCLOSURES.md): AI tools, reused material and services

## How we use AI to build this

- People choose the problem, the scope and what ships. AI agents help with research, code and review.
- Independent research questions went to separate agents in parallel, each with its own file and source links.
- Planned: a set of client requests labelled by people, to measure how often the product calls something clear when it is not.
- The agent skills we use are on the [`skills`](../../tree/skills) branch, with their licences.
