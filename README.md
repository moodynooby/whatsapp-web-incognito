# WAIncognito — Firefox & Chrome Extension

Clean extension-only fork of [tomer8007/whatsapp-web-incognito](https://github.com/tomer8007/whatsapp-web-incognito) for Firefox and Chrome.

- **Firefox Add-ons (AMO)**: https://addons.mozilla.org/en-US/firefox/addon/whatsapp-incognito/
- **Original Chrome Web Store**: https://chrome.google.com/webstore/detail/waincognito/alhmbbnlcggfcjjfihglopfopcbigmil
- **Desktop (Electron / Tauri) & Android**: https://github.com/moodynooby/whatsapp-web-incognito-app

## Build

No third-party npm dependencies are required — only Node.js.

```bash
node scripts/build.mjs              # build both Firefox & Chrome
node scripts/build.mjs --target=firefox
node scripts/build.mjs --target=chrome
node scripts/package-ext.mjs        # emit release/extensions/*.zip & Firefox .xpi
```

Outputs:
- `dist/extension/firefox` — load via `about:debugging` → Load Temporary Add-on
- `dist/extension/chrome` — load via `chrome://extensions` → Load unpacked

## Keeping in sync with upstream

This repository keeps desktop shells (Electron, Tauri, Android) out of its history so upstream merges stay minimal:

```bash
git fetch upstream
git merge upstream/master
```
