# Open engineering work (28 Dec 2026)

Done on 28 Dec: bench loader, daily slot returned when the budget refuses a read, stricter headers, pages served without the Worker, package scripts.

1. **Rules path speed.** `node ops/load.mjs`, this computer, 6,000 characters: about 50 ms CPU. The Workers free plan allows 10 ms. Profile `extractWithRules`, or use Workers Paid (5 USD a month). Not measured on Cloudflare.
2. **Calls in flight.** Each call reserves 0.0212 USD while it runs, mostly for `MAX_OUTPUT_TOKENS = 8_192`, so about 47 fit in 1 USD. Measure real output first, then lower it.
3. **Gemini tier.** On Google's unpaid tier, text may be used to improve its products. Confirm the paid tier before inviting real users, or say so next to the paste box.
4. **Alerts.** Nothing pages anyone when AI fails or the budget runs out; `/api/health` must be watched by hand.
