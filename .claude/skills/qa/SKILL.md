---
name: qa
description: Use automatically when asked to test, check if the app works, or before a demo or release: run the app like a user at phone width, try failures.
---

# QA

Goal: find what breaks for a first-time user before a judge does. Test the running app, not just the code.

1. Start the app (or get the URL) and confirm it loads. Use the `run` skill if unsure how to start it. Read docs/PS.md so you know the core journey the demo must show.
2. Pick a browser driver: the claude-in-chrome tools (load them first) or Playwright. Take screenshots as evidence.
3. Walk the core journey end to end as a user would: open the link cold, complete the main journey, reach the result. Note every confusing label, dead end or wrong number.
4. Repeat at phone width (390 px wide) and at a laptop width. Check nothing overflows, buttons are tappable, text is readable.
5. Hit the edge states: no data yet, no results, empty fields, very long names, double clicks, back button, page refresh in the middle of the flow.
6. Check slow and broken states: throttle the network, then make external API and model calls fail (offline, timeout, auth expired, empty reply). Each should show a clear message and a working fallback, never a blank page or endless spinner.
7. Read the browser console and network log. Any red error or failed request is a bug even if the page looks fine.
8. Run the `break-ui` skill on the main screens for worst-case data.
9. For every bug, reproduce it twice. Write the bug list: title, steps, expected, actual, severity (blocks demo, annoying, cosmetic). Keep it short, worst first.
10. After fixes, retest each bug and use `verification-before-completion` before claiming it is fixed.

## Done when
- [ ] Core journey completed or the blocker is written down
- [ ] Phone width and laptop width both checked
- [ ] Empty, error, slow and API-failure states checked
- [ ] Console and network checked
- [ ] Bug list written with steps and severity
- [ ] Fixed bugs retested with evidence
