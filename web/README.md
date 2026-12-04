# Traspotify Web

The web workspace contains the Traspotify music player, its companion browser extension, and the shared page-to-extension bridge used by both.

| Package | Purpose |
|---|---|
| `app/` (`@traspotify/app`) | React/Vite web player and site |
| `extension/` (`@traspotify/extension`) | Manifest V3 extension for Chromium and Firefox |
| `shared/` (`@traspotify/shared`) | Bridge protocol and client shared by the app and extension |
| `docs/`, `fixtures/`, `scripts/` | Implementation notes, parser fixtures, and fixture capture tooling |

## Setup

Use Node.js 22 or newer. Corepack supplies the workspace's pnpm version:

```bash
corepack pnpm install
```

## Run the site

```bash
corepack pnpm --filter @traspotify/app dev
```

The Vite server uses `http://localhost:5173`; the extension's development configuration trusts that exact origin.

## Run and package the extension

Build both Chromium and Firefox targets:

```bash
corepack pnpm --filter @traspotify/extension build
```

For local loading, use `extension/.output/chrome-mv3` in Chrome/Edge/Brave's `chrome://extensions` page, or the generated Firefox manifest in `extension/.output/firefox-mv3/manifest.json` through `about:debugging`.

Package the extension for the site's download page with:

```bash
corepack pnpm --filter @traspotify/extension package
```

This writes browser archives and a version manifest into `app/public/downloads/` (generated and git-ignored). `VITE_EXTENSION_CHROME_URL`, `VITE_EXTENSION_FIREFOX_URL`, and `VITE_EXTENSION_MANIFEST_URL` can override the download links.

## Configuration

| Variable | Used by | Purpose |
|---|---|---|
| `TRASPOTIFY_SITE_ORIGINS` | Extension build | Comma-separated origins allowed to communicate with the extension. By default this includes `https://traspotify.vercel.app`, `https://traspotify-tra-ai-9122.vercel.app`, and the local dev origin (except for store builds). |
| `TRASPOTIFY_STORE_BUILD=1` | Extension build | Omits the development key and localhost origin for a Chrome Web Store build. |
| `VITE_EXTENSION_ID_CHROMIUM` | Web app | Overrides the Chromium extension ID for a store build. |
| `VITE_ANDROID_APP_URL` | Web app | Overrides the Android release-page link. |
| `VITE_PARTY_SERVER_URL` | Web app build/runtime | Listen Together server URL; configure this for your deployment. |

The existing Listen Together invite host and server protocols are external dependencies, not web workspace identifiers. Set `VITE_PARTY_SERVER_URL` and Android's `LISTEN_TOGETHER_SERVER` to infrastructure you operate before launching a new deployment. Do not change the existing invite host or wire protocol without updating its server implementation and Android app links together.

## Deploy

For Vercel or Cloudflare Pages, set the root directory to `web`, build with `pnpm build:site`, and publish `app/dist`. Configure `VITE_PARTY_SERVER_URL` in the deployment environment. `build:site` packages the extension before building the site, so the generated archives and manifest are included in the output.

## Checks

```bash
corepack pnpm typecheck
corepack pnpm test
VITE_PARTY_SERVER_URL="<your-party-server-url>" corepack pnpm --filter @traspotify/app build
```

Third-party license, copyright, and upstream attribution notices are retained in the project.
