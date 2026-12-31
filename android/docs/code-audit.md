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

### H0 — The registered Google redirect URI had no handler *(fixed)*

`OAuthProviderConfig.Relay.redirectUri` — and the URI in the console steps —
was `https://<site>/api/auth/google/callback`, and the relay shipped only
`api/auth/callback.js`. Vercel maps a request to `api/<path>.js` and does not
fall back to a neighbouring file, so that address was a 404 in the middle of
every Google sign-in. Found while adding the Spotify callback, which is the only
reason the second provider got it right the first time.

Fixed by giving each provider its own file — `api/auth/google/callback.js` and
`api/auth/spotify/callback.js`, both thin wrappers over `api/_handlers.js` — and
keeping `api/auth/callback.js` as a Google alias so an already-registered URL
keeps working. The regression test resolves each provider's advertised callback
URL against the filesystem, so a URI without a file fails the suite rather than
a user's sign-in.

### H1 — The language list offered translations that do not exist *(fixed)*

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

Fixed by making the three declarations agree with the tree instead of with a
plan:

* `IMPLEMENTED_LANGUAGE_TAGS` (`ui/components/AppLanguageDialog.kt`) names the
  languages that have a catalogue. It is `setOf("en")`, because that is what the
  repository contains.
* `availableLanguages` is `SUPPORTED_LANGUAGES` narrowed to that set, and the
  picker renders it. With one entry the Settings row is not shown at all, so the
  app no longer offers a language list that changes nothing.
* `res/xml/locales_config.xml` now lists only `en` — the same lie was visible in
  Android's own per-app language screen, which read that file.
* `LocaleStringsTest` no longer hard-codes seventeen languages. It discovers the
  real `values-<qualifier>/strings.xml` files and holds three things together:
  every catalogue is complete, every declared language has one, and every
  catalogue belongs to a language the picker offers. A half-translated
  `values-es` fails it; a complete one that nobody exposed fails it too.
  `LocalizationTest` asserts the same set reaches `locales_config.xml`.

Translating into the other sixteen languages is still the better outcome, and
still a translation job rather than a code one. When a catalogue lands, add its
tag to `IMPLEMENTED_LANGUAGE_TAGS` and its `<locale>` line, and the tests above
start enforcing it.

### H2 — The Last.fm API secret is compiled into the APK *(server half done, opt-in)*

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

Signing now has a home on the server: `web/api/lastfm.js` computes
`api_sig = MD5(sorted(k + v) + secret)` with a secret that never leaves the
deployment, and `LastFM.kt` sends unsigned parameters there when
`lastfm.relay=true` is set at build time. The endpoint is deliberately narrow —
a fixed upstream (no proxy), an allowlist of `track.scrobble`,
`track.updateNowPlaying`, `auth.getSession` and `user.getInfo`, so it cannot
mint signatures for arbitrary calls, and `auth.getMobileSession` refused so a
password can never be routed through it. Ten vitest cases cover the signature
against an independent implementation, the allowlist, the password refusal, the
missing-variable answer and the upstream failure.

**Left off by default, on purpose.** A relayed call carries the user's session
key (`sk` is inside the signature), so enabling it moves where a credential
travels — a decision for the maintainer, not a free win, and the reason
`lastfm.relay` defaults to false. Until it is switched on, the secret is still
in the APK: rotate the key if a production build has shipped with it.

### H3 — Nothing builds or tests the Android app in CI *(reported, blocks shipping)*

`main`'s release pipeline is red at Gradle configuration, and so is every branch:
`:app` fails with `Android Gradle Plugin: project ':app' does not specify
`compileSdk``, thrown from AGP's `afterEvaluate` before any task runs. The
extension is reachable but **empty** — `CompileSdk=null`, and filling it in by
hand moves the error to `Namespace not specified`, the first statement of the
same `android { }` block — on a script that compiles and for which Gradle prints
`> Configure project :app`.

Ruled out by experiment (each with its own CI run): the runner's SDK layout
(synthetic `platforms/android-37`), the value 37 (`compileSdk = 36`), the task
(`assembleProdRelease`), this branch's changes (base revision of the script),
AGP/Gradle version (8.13.0/8.13), and a stale Gradle cache. Full evidence and the
three next steps for a machine with a JDK are in
[`ci-build-failure.md`](ci-build-failure.md).

Not caused by anything in this audit's fixes: the failure reproduces on the app
script at its base revision, and runs from 8 December were green with the same
`compileSdk = 37`.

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

## Second pass: the parts a grep can still reach

`MainActivity.kt`, `PlaybackService` and the native tree were out of scope for
the first pass, so a second one went after the defects that are visible in a
pattern even at that size — and found nothing above Low:

| Pattern | What was found |
| --- | --- |
| Exported components | 3 services and 24 activity aliases are exported. Every one is justified where it is declared: `PlaybackService` needs `MediaLibraryService` for Android Auto and the watch; `WearCommandService` is gated by Wearable's own delivery rules and a path prefix; `PlaybackTile` requires `BIND_QUICK_SETTINGS_TILE`. No exported receiver takes an unprotected action (`PlaybackSyncApproval`, `MediaWidgetActions` are `exported="false"` and reached only by this app's PendingIntents) |
| Foreground services | `dataSync` and `mediaPlayback` types are declared **and** their permissions (`FOREGROUND_SERVICE_DATA_SYNC`, `…_MEDIA_PLAYBACK`) — the Android 14 crash this usually causes is not present, including on the merged WorkManager service |
| `rawQuery` / `execSQL` | none in the app; the only SQL is Room-generated |
| `CoroutineScope(...)` without a parent job | 15 sites, all long-lived singletons with `SupervisorJob` + `Dispatchers.IO`, plus `rememberCoroutineScope` in composition. The one detached scope (`CrossfadeController:4488`, `NonCancellable` for cleanup after cancellation) is deliberate |
| `catch (Throwable)` | 44 sites, sampled: they clean up and rethrow (`throw e`) rather than swallowing, so `CancellationException` still propagates |
| Receivers | registered and unregistered in pairs (`BluetoothAudioTracker`, `AudioOutput`, `UsbDirectDevices`), with the API 33 `RECEIVER_NOT_EXPORTED`/`EXPORTED` flag handled per case |
| Bitmap decoding | one embedded-artwork decode without `inSampleSize` — **L4, fixed** |
| `intent.data!!` / `getStringExtra(…)!!` | none |

### L4 — Embedded artwork was decoded at full resolution *(fixed)*

`download/MediaTagger.kt` decoded a cover at full size and then downscaled it,
so a release with a 20-megapixel cover allocated ~80 MB to keep the last 1000
pixels. It now reads the bounds first and decodes with the smallest power-of-two
`inSampleSize` that still leaves at least `COVER_MAX_SIDE` pixels, so the
allocation is bounded by twice the size that gets written and the final
`downscale` still does the exact fit.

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
