# BriefReady for Chrome

Select a client's message on WhatsApp Web, Gmail, Slack or any page. The side panel shows what is confirmed, unclear and missing, and the questions to copy.

## Install

1. In the project folder, run `npm ci`, then `node ops/build-extension.mjs`.
2. Open `chrome://extensions` and turn on Developer mode.
3. Press "Load unpacked" and pick the `extension/dist` folder.

Chrome 116 or newer.

## Use

Select text, then right-click and pick "Check with BriefReady". You can also press Alt+Shift+B or the toolbar button. Change the shortcut at `chrome://extensions/shortcuts`.

## Privacy

- Masking and checking happen on your device. The extension makes no network calls.
- It can read a page only when you ask it to. It has no access to all sites.
- The selected text is held until you close Chrome.
- "Open full brief" opens our website with the text after `#`. That part is not sent to the server, but it can stay in your browser history.
