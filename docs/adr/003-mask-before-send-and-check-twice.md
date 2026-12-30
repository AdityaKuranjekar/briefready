# ADR 003: Mask private details in the browser and verify on the server

## Context

Client messages pasted from WhatsApp or email often contain phone numbers, email addresses, UPI IDs, PAN, Aadhaar, bank details, street addresses, GSTINs, card numbers, secrets, and person names. Sending raw personal data to a third-party AI provider creates privacy risk even when the server does not log requests.

## Decision

Masking runs in the browser before any network request (`src/privacy/mask.ts`, `src/extract/run.ts`). Recognised values are replaced with numbered placeholders (`[EMAIL_1]`, `[PHONE_1]`, and so on), and any user-configured extra hidden words are replaced per tab (`src/web/hidden/store.ts`). The replacement map stays in browser memory for the duration of the extraction and is applied to restore values only after the response returns.

The Worker (`src/server/handle.ts`) treats every incoming request as untrusted and runs `mask()` a second time on the text (ignoring existing placeholders). If it still finds a private detail, it does not call any AI provider; it answers immediately with server-side rules and `problem: "privacy-blocked"`.

## Consequences

- Ordinary visits never send recognised personal details to Gemini or Adaption.
- Direct API callers or bugs in the client cannot accidentally leak recognised PII to an AI provider.
- Regex and pattern masking is heuristic and can miss unusual names or unformatted secrets, so masked text is still treated as private (not logged, `Cache-Control: no-store`).
