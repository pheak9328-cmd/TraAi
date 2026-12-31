# Code-quality audit — December 2026

Status of every finding below is one of: **fixed** (in this branch), **reported**
(needs a product or infrastructure decision), or **accepted** (deliberate, and
the source says so).

## How this was produced, and what it did not cover

Scanned: the auth layer (`app/src/main/java/com/music/traspotify/auth/**`,
`data/canvas/SpotifyToken.kt`, `data/backup/DriveAuth.kt`,
`data/sources/addon/AddonAuth.kt`), the manifest and backup rules, the deep-link
handlers, the update/download path, every `PendingIntent` construction site,
every WebView sink (`addJavascriptInterface`, `shouldOverrideUrlLoading`), and
the whole of the web workspace's TypeScript (`corepack pnpm typecheck` is clean).

Not audited, and not claimed to be: `MainActivity.kt` (6,715 lines of
composition), the playback engine (`PlaybackService`, crossfade/automix,
`smart/**`), the native C++ tree, the React app's runtime behaviour, and the
SQLite/DataStore layer. A finding count from this pass says nothing about those.

Method for the crash candidates: every `.first()` / `[0]` / `!!` flagged by
grep was read in context before being called a bug. Two looked like crashes and
were not — `paletteOf` always returns a four-colour fallback, so
`drawBackdrop`'s `colors.first()` cannot throw, and `TrackAnalyzer.beatSide`
returns null when `bpm <= 0`, which is the only way `toGrid` would divide by
zero or take `beats.first()` of an empty list. Both are recorded here so the
next reader does not have to re-derive it.

## High

### H1 — The unit-test suite cannot pass as checked in *(reported)*

`app/src/test/java/com/music/traspotify/LocaleStringsTest.kt` is parameterised
over `SUPPORTED_LANGUAGES` (17 tags besides `en`) and asserts, for each,

```kotlin
val localeFile = File(resDir, "values-$qualifier/strings.xml")
assertTrue("values-$qualifier/strings.xml must exist …", localeFile.exists())
```

The repository contains `android/app/src/main/res/values/strings.xml` and no
`values-<locale>` directory at all:

```
$ git ls-files android/app/src/main/res | grep -c 'values-'
0
$ ls android/app/src/main/res
drawable  drawable-anydpi-v4  font  layout  mipmap-*  values  values-night  values-v31  xml
```

It has stayed invisible because CI only builds — `.github/workflows/traspotify-apk.yml`
runs `:app:assembleProdRelease` and nothing else — so no test task has ever
executed in the pipeline.

Two honest fixes, and which one is right is a product decision, not a code one:

1. Translate the base strings into the 17 advertised languages, or
2. trim `SUPPORTED_LANGUAGES` in `ui/components/AppLanguageDialog.kt` to the
   languages that actually exist, since today the picker offers 17 choices that
   change nothing on screen.

Not done here: either changes what users see, and the task said to keep the UI
unchanged unless a fix requires it. This is also why
`:app:testProdDebugUnitTest` cannot be claimed green from this branch.

### H2 — The Last.fm API secret is compiled into the APK *(reported)*

`app/build.gradle.kts` writes `LASTFM_SECRET` into `BuildConfig`, so the value
is a plain string in `classes.dex`:

```
$ grep -n 'LASTFM_SECRET' android/app/build.gradle.kts
33:    localProps.getProperty("LASTFM_SECRET")        # read from local.properties / env
118:        buildConfigField("String", "LASTFM_SECRET", …)   # and written into the APK
```

Anyone can extract it with `apktool d` and sign scrobbles as this application,
which is what the Last.fm API signature is supposed to prevent. The comment in
the build file ("supplied locally and never committed") is true of *git*, and
not of the artifact.

Fix is architectural, and deliberately not attempted here: move request signing
to a `web/api/lastfm.js` endpoint, exactly as the OAuth relay does for Google's
secret. Until then, treat the key as public and rotate it if it has been
shipped with a production build.

## Medium

### M1 — The YouTube cookie falls back to plaintext prefs *(accepted)*

`auth/EncryptedPrefs.kt` degrades to `traspotify_auth_plain` when the device's
Keystore cannot be used at all — a real state on a handful of OEM builds — which
puts a full `music.youtube.com` session in a readable file.

The trade is deliberate and documented (a crash-free launch on those devices vs.
a credential at rest in the clear), and the fallback file is excluded from
backup. Recorded here because it is the one credential path in the app that is
not encrypted, so it should be a considered exception rather than a surprise.

The new OAuth store does **not** repeat it: `SecureOAuthTokenStore` and
`SecurePendingAuthorizationStore` use `EncryptedPrefs.openSecure`, which has no
plaintext fallback, and the flow refuses to start when it cannot be opened
(`OAuthStorageUnavailable` → "secure storage is unavailable" in the settings
row).

### M2 — Spotify Canvas and library depend on non-public endpoints *(accepted)*

`data/canvas/SpotifyCanvas.kt` calls `spclient.wg.spotify.com/canvaz-cache` and
`api-partner.spotify.com/pathfinder`, authenticated by a web-player token minted
from the `sp_dc` cookie in a hidden WebView. Neither endpoint is in Spotify's
public Web API, and `sp_dc` is a whole-account session cookie with no scope and
no expiry. The practical consequences: the feature can break without notice, it
cannot be granted as a limited permission, and it cannot be replaced by OAuth.
Both files say so; the new OAuth connection explicitly does not claim otherwise
(`android/docs/oauth.md` → "What OAuth cannot replace").

### M3 — Google sign-in runs in a WebView and is not OAuth *(reported, by design)*

`auth/YtMusicLoginScreen.kt` renders `accounts.google.com` inside the app so the
`SAPISID`-based session can be captured. Google's own policy forbids OAuth in
embedded WebViews; this is a website login rather than an OAuth request, which is
why it works, and it remains outside any grant the user can review or revoke in
one place. The task asked for it to be kept, so it was: the official connection
was added beside it, and nothing reads cookies out of the external browser.

## Low

### L1 — Account removal left blank pointers in the encrypted store *(fixed)*

`AuthStore.removeAccount` called `select(fallback?.accountId.orEmpty(), …)` and
`putString(KEY_COOKIE, null)` on the last account, which stored `""` for
`active_google_account_id_v2` and `active_youtube_profile_id_v2`. Nothing read
them back as an account, so behaviour was unchanged, but a stored `""` is a
value every later migration has to special-case. Now the keys are removed when
no account remains. `AuthStore` is Android-bound, so this is covered by reading,
not by a new test.

### L2 — The relay's "one-time" code is expired, not burned *(reported)*

`web/api/auth/claim.js` is stateless, so a code stays redeemable for its
two-minute `exp` window instead of being consumed on first use. It is bound to
the device's claim secret (`SHA-256` of it was the only thing sent at `/start`),
so a stolen code alone is useless. Closing the gap properly needs a small KV
store and a `jti` ledger; documented in `android/docs/oauth.md` under "Known
limits" rather than papered over.

### L3 — Reading a token recomposed the settings row *(fixed)*

`OAuthHost.accessToken` bumped the revision counter that the OAuth settings
group collects, so every token read — including background refreshes — looked
like a connection change. It no longer does; only a completed sign-in or a
disconnect bumps it.

## Checked and clean (recorded so it need not be re-checked)

| Class of issue | Result |
| --- | --- |
| TLS bypass in a WebView (`onReceivedSslError` + `proceed()`) | none — no override anywhere |
| Custom `X509TrustManager` / `HostnameVerifier` | none |
| `setWebContentsDebuggingEnabled` in a release path | none |
| `Runtime.exec` / `ProcessBuilder` with app input | none |
| `MODE_WORLD_READABLE` / `MODE_WORLD_WRITEABLE` | none |
| Cleartext HTTP | `android:usesCleartextTraffic="false"` in the manifest |
| `PendingIntent` mutability (Android 12+) | 7 of 8 are `FLAG_IMMUTABLE`; the eighth (`UsbDirectDevices`) is `FLAG_MUTABLE` on API 31+, which `UsbManager.requestPermission` requires — the correct exception |
| `GlobalScope` | none |
| `allowMainThreadQueries` | none |
| Credential leak through `MusicLink` (external intents) | it can only produce Track / Page / Search / Resume / LocalFile — no `smb://` or WebDAV scheme, so an external app cannot point the player at its own server and harvest the saved SMB/WebDAV credentials |
| `FileProvider` scope | `file_paths.xml` exposes only `cache/shared/` and `cache/updates/` |
| Backup of credential stores | `backup_rules.xml` and `data_extraction_rules.xml` exclude every credential file, including the new `traspotify_oauth_secure.xml` |
| APK update integrity | `AppUpdateChecker` verifies the published SHA-256 and the asset size before handing the file to the installer |
| Web workspace type safety | `corepack pnpm typecheck` clean across `shared`, `app`, `extension` |
