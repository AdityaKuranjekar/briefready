# Contributing to BriefReady

Thank you for helping improve BriefReady. Keep changes small, easy to review and backed by tests.

## Local setup

You need Node.js 22. No AI key is needed to develop locally: without one, the local rules read messages.

```sh
npm ci
npm run dev
```

## Checks before opening a pull request

Run these from the repository root:

```sh
npm run typecheck
npm test
npm run test:ops
npm run lint
npm run format:check
npm run doc:links
```

If you changed the UI, build or extension, also run:

```sh
npm run e2e
npm run budget
npm run bundle:check
node ops/build-extension.mjs
npm run extension:check
```

Before pushing, check that no secrets slipped in:

```sh
npm run scan
```

## Rules to follow

- Write visitor-facing copy in plain short English.
- Never commit `.env`, `.dev.vars`, API keys, real client messages or personal data.
- Keep the first-load bundle inside the size budget (`npm run budget`).
- Keep private client text out of server logs, error reports and test fixtures.
- Do not copy code from other projects without checking licences (`npm run licences`).
- Update `docs/` when you change limits, security headers, data flow or deploy steps.

## Reporting a security issue

Do not open a public issue or pull request for a security bug.

Read [docs/SECURITY.md](docs/SECURITY.md) and [docs/THREATS.md](docs/THREATS.md) first to see what is covered and what is known to be missing. No security email address is published yet. Use GitHub private vulnerability reporting on this repository if it is enabled, or wait for the maintainers to publish a private reporting channel before sharing exploit details.

## Licence

By contributing, you agree that your work will be licensed under the [MIT License](LICENSE).
