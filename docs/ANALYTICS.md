# Landing Page Analytics (Microsoft Clarity)

We use Microsoft Clarity on the home screen only, and only after the visitor clicks **Allow**. Default is off.

## What is collected

When a visitor opts in on the home screen (and does not have Do Not Track or Global Privacy Control enabled):

- Page views, scroll depth, and clicks on the landing page.
- Device type, screen size, and browser version.
- Masked session replays and heatmaps of the landing page layout.

## What is never collected

- Client messages typed or pasted into the box.
- Uploaded files, filenames, or extracted text.
- Anything on the reading, questions, or result screens.
- Anything when Do Not Track (`DNT: 1`) or Global Privacy Control (`navigator.globalPrivacyControl === true`) is on.
- Anything before the visitor clicks **Allow**, or after they click **No thanks**.

`stopClarity()` must be called before any screen with typed or pasted text (and as soon as the user leaves `home` or starts entering a message).

## Masking guidance (`data-clarity-mask="true"`)

As defense in depth on the home screen, `data-clarity-mask="true"` is on both forms where people type or see a file name:

1. The message `<textarea id="message">` in `src/web/home/PasteBox.tsx` and its form container.
2. The uploaded file pill, file name, and file error elements in `src/web/home/PasteBox.tsx`.
3. Any restored-draft notice or inline error banner on `Home.tsx` / `Start.tsx` / `End.tsx`.

Reference: [Clarity Masking](https://learn.microsoft.com/en-us/clarity/setup-and-installation/clarity-masking)

## Headers

`public/_headers` and `src/server/handle.ts` allow Clarity's own addresses (`clarity.ms`) and use `Cross-Origin-Embedder-Policy: credentialless`, because `require-corp` blocks it. Nothing loads from there until the visitor presses **Allow**.

## Cross-Origin-Embedder-Policy (COEP)

Our current headers set:

```http
Cross-Origin-Embedder-Policy: credentialless
```

**Yes, `require-corp` blocks Microsoft Clarity.** Clarity loads `https://www.clarity.ms/tag/<id>` and secondary scripts/beacons on `https://*.clarity.ms` without `Cross-Origin-Resource-Policy: cross-origin` headers on every response, so the browser blocks them under `require-corp`.

**Smallest safe change:** switch `require-corp` to `credentialless` in `public/_headers` and `src/server/handle.ts`:

```http
Cross-Origin-Embedder-Policy: credentialless
```

Keep `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Resource-Policy: same-origin`. `credentialless` keeps cross-origin isolation while loading third-party scripts without cookies or credentials.
