# Official OAuth 2.0 sign-in

Two providers, two shapes, one rule: **no client secret in the APK, and no
token in a URL.**

| Provider | Flow | Returns through |
| --- | --- | --- |
| Spotify | Authorization Code + PKCE, public client | `traspotify://auth/spotify` (straight to the app) |
| Spotify, relayed | Authorization Code + PKCE, still no secret | `https://<site>/api/auth/spotify/callback` → `traspotify://auth/spotify?code=<one-time code>` |
| Google | Authorization Code + PKCE, secret held by the web backend | `https://<site>/api/auth/google/callback` → `traspotify://auth/google?code=<one-time code>` |

This is *additional* to the in-app browser sessions, not a replacement for
them — see [What OAuth cannot replace](#what-oauth-cannot-replace).

## Why the two shapes differ

Google, today (checked December 2026):

* An **Android** OAuth client's redirect must be a reverse-DNS custom scheme
  (`com.googleusercontent.apps.<client-id>:/oauth2redirect`), and since
  October 2023 *"by default, new Android apps will no longer be allowed to use
  Custom URI schemes"* — the scheme has to be switched on in the client's
  **Advanced Settings**. `traspotify://auth/google` is never an accepted value:
  the scheme must contain a period and be reverse-DNS of the client id.
* A **Web application** client may redirect to HTTPS on a domain we own, and
  that type cannot exchange a code without its client secret.

So the secret stays on the server, and the app gets a one-time code instead of
an authorization code. `web/api/auth/*` is that server.

Spotify, today: their redirect-URI documentation still lists custom schemes
for mobile and desktop apps (`my-app-login://callback`) next to the HTTPS rule
for web apps. So Spotify returns straight into the app, the PKCE verifier never
leaves the device, and there is no server in the middle.

## The flow, step by step

### Spotify (direct)

1. `OAuthSession.begin` generates `state` (32 random bytes) and a PKCE verifier
   (64 chars), writes both to the encrypted store, then opens
   `https://accounts.spotify.com/authorize?...&code_challenge_method=S256` in a
   Custom Tab.
2. The listener approves. Spotify redirects to `traspotify://auth/spotify?code=…&state=…`;
   Android hands that to `MainActivity` (`singleTask`), which passes it to
   `OAuthDeepLink` and then to `OAuthSession.complete`.
3. `complete` compares `state` in constant time, checks the ten-minute expiry,
   clears the pending request, and exchanges the code at
   `https://accounts.spotify.com/api/token` with the verifier — client id only,
   no secret.
4. The tokens are written to EncryptedSharedPreferences, and the account label
   is read from `/v1/me` with the new token.

### Spotify (relayed, `oauth.relay.spotify=true`)

Identical to the direct flow from the app's side — `begin`, `state`, expiry,
claim secret, encrypted store — with the same server hop as Google. The only
difference is that Spotify's exchange is still the public-client shape: the
server sends `client_id` and `code_verifier` and **no** client secret, because
there is none to send. It exists for the case where a dashboard refuses the
custom scheme.

1. `begin` opens
   `https://<site>/api/auth/start?provider=spotify&state=…&claim_challenge=…&app_redirect=traspotify%3A%2F%2Fauth%2Fspotify`.
2. The server seals its own verifier into the cookie and redirects to
   `https://accounts.spotify.com/authorize` with the five `user-*` scopes and
   `code_challenge_method=S256`.
3. Spotify returns to `https://<site>/api/auth/spotify/callback`, which
   exchanges the code (no secret), reads `/v1/me` for the account label, and
   seals the tokens into a one-time code.
4. The app redeems that code at `/api/auth/claim` with the claim secret it kept.

### Google (relay)

1. `begin` generates `state` and a **claim secret**; only
   `SHA-256(claim secret)` goes to the server. It opens
   `https://<site>/api/auth/start?provider=google&state=…&claim_challenge=…&app_redirect=traspotify%3A%2F%2Fauth%2Fgoogle`.
2. The server checks those parameters, generates **its own** PKCE verifier and
   seals it (AES-256-GCM) into an `HttpOnly; Secure; SameSite=Lax` cookie scoped
   to `/api/auth`, then redirects to Google with `access_type=offline`.
3. Google redirects to `/api/auth/google/callback`. The server recovers the
   verifier from the cookie, refuses the response if `state` does not match,
   exchanges the code **with the client secret**, seals the tokens into a
   one-time code (two-minute expiry, bound to the app's claim challenge), and
   answers with a page that opens
   `traspotify://auth/google?code=<sealed code>&state=…`.
4. The app calls `POST /api/auth/claim {provider, code, claim}`. The server
   opens the sealed code, proves `SHA-256(claim)` against the challenge the
   request started with, and returns the tokens over TLS.

The sealed code is ciphertext, not a token: a screenshot of that page, a log
line, or another app that intercepts the deep link cannot redeem it without
the claim secret, which never leaves the device.

## Rules this implementation keeps

| Rule | Where | Test |
| --- | --- | --- |
| `state` generated per attempt, compared in constant time | `Pkce.matches`, `OAuthSession.redeem` | `OAuthSessionTest`, `OAuthPkceTest` |
| A response that does not match `state` does **not** cancel the real request | `OAuthSession.redeem` | `a mismatched state is refused and the real request survives` |
| Requests expire after ten minutes | `PendingAuthorization.LIFETIME_MS` | `a request older than ten minutes is dead` |
| A deep link is single-use | `OAuthSession.redeem` clears before returning | `the same link twice connects once` |
| A response with no pending request is refused | `OAuthSession.redeem` | `a response with no request behind it is refused` |
| Cancel is a cancel, not an error | `AuthRedirect.Denied.isUserCancel` | `closing the consent screen is a cancel and not an error` |
| Process death between browser and app is survivable | the pending request is in the encrypted store | `begin writes the PKCE verifier before any browser opens` |
| Tokens are encrypted at rest with a Keystore-wrapped key | `SecureOAuthTokenStore` → `EncryptedPrefs.openSecure` | `OAuthStorageCodecTest` |
| Storage that cannot be encrypted fails closed | `OAuthStorageUnavailable` | `begin refuses when the keystore cannot hold the verifier`, `tokens that cannot be stored are handed back to the provider` |
| No token ever travels in a URL | `AuthRedirectParser` refuses `access_token`/`id_token`/`refresh_token` anywhere in a deep link | `a token in the query is refused rather than stored` |
| Refresh happens before expiry, and a revoked grant is dropped | `OAuthSession.accessToken` | three `accessToken` tests |
| Logout revokes the grant where a revoke endpoint exists | `OkHttpOAuthGateway.revoke` | `disconnect revokes then forgets` |
| Listen Together invites still work | `AuthRedirectParser` returns `NotAnAuthLink` for `traspotify://party` | `a party invite is not an auth return` |

Backup rules exclude `traspotify_oauth_secure.xml` in both `backup_rules.xml`
and `data_extraction_rules.xml`, exactly as the other credential stores are.

## What OAuth cannot replace

The app's music features are not built on these tokens, and this work does not
pretend otherwise.

* **YouTube Music playback and library.** `auth/YtMusicLoginScreen.kt` +
  `WebSession.kt` capture the `music.youtube.com` session cookie, and every
  InnerTube request is signed with `SAPISIDHASH` from it. A Google OAuth access
  token is a *different* credential: it authorises YouTube Data API calls, not
  the InnerTube endpoints playback uses, and it carries no `dataSyncId`, so it
  cannot act as a brand channel either. Asking for the Data API scope does not
  change that. The WebView session stays.
* **Spotify Canvas, and the Spotify library screens.** Both read the `sp_dc`
  cookie out of the in-app Spotify web session. `spclient.wg.spotify.com/canvaz-cache`
  and `api-partner.spotify.com/pathfinder` (SPA GraphQL) are not in the public
  Web API and have no OAuth equivalent at all, so no token — OAuth or
  otherwise — replaces them.

## Review: what would break if `auth/SpotifyLoginScreen.kt` moved to official OAuth

`SpotifyLoginScreen` produces one thing: the `sp_dc` cookie
(`AppSettings.spotifySpdcToken`). Consumers, and what each would lose:

| Consumer | What it does with `sp_dc` | After a move to OAuth |
| --- | --- | --- |
| `data/canvas/SpotifyToken.kt` | mints the web player's bearer token in a hidden WebView | **breaks** — no OAuth endpoint mints a web-player token, and the public API has no equivalent |
| `data/canvas/SpotifyCanvas.kt` | `spclient…/canvaz-cache` canvas clips, plus `api.spotify.com/v1/search` and `/v1/albums/{id}/tracks` | **breaks** for Canvas; the two `api.spotify.com` calls *would* work with an OAuth token, but only as a rewrite behind a different auth object |
| `data/spotify/SpotifyLibrary.kt` (shared) | `api-partner.spotify.com/pathfinder` GraphQL: liked songs, playlists, albums, artists | **breaks** — the SPA GraphQL endpoint rejects Web API tokens |
| `ui/screens/SpotifyLibraryScreen.kt`, `SpotifyCanvasAuthScreen.kt`, the Spotify row in Account settings | read/clear that cookie | would need a token-shaped store instead of a cookie |
| Playback | — | unaffected (Spotify audio is not played by this app) |

So a move is not a swap: it deletes Canvas and Spotify library browsing unless
those two are first rewritten on the Web API (`/me/tracks`, `/me/playlists`,
`/me/albums`, `/v1/search`, `/v1/albums/{id}/tracks`) — which loses Canvas
regardless, because that endpoint is not public. Nothing was replaced; the
official connection was added beside it.

## Configuration

### Android

`local.properties` (or the environment, same names):

```properties
SPOTIFY_OAUTH_CLIENT_ID=<Spotify app client id>
OAUTH_RELAY_URL=https://traspotify.vercel.app
# Optional: send Spotify through the relay instead of straight into the app.
# Only needed if the dashboard refuses traspotify://auth/spotify.
oauth.relay.spotify=false
```

Both are public values. Neither provider's client secret is read by Gradle.
Without `SPOTIFY_OAUTH_CLIENT_ID` the Spotify row says "Not set up in this
build" and never opens a browser that can only fail with `invalid_client`.

### Web (`web/api/auth/*`, Vercel environment)

```properties
GOOGLE_OAUTH_CLIENT_ID=<…>.apps.googleusercontent.com
GOOGLE_OAUTH_CLIENT_SECRET=<…>          # server only, never in the app
AUTH_RELAY_SECRET=<32+ random bytes>    # seals the cookie and the one-time code
AUTH_PUBLIC_URL=https://traspotify.vercel.app
SPOTIFY_OAUTH_CLIENT_ID=<Spotify app client id>   # only for oauth.relay.spotify=true
```

Missing variables are reported on the page by name rather than as a blank
failure — and named *per provider*: a Spotify request missing its id says
`SPOTIFY_OAUTH_CLIENT_ID`, never the Google one.

### Console setup

Google Cloud Console (project → APIs & Services → Credentials):

1. **OAuth consent screen**: External, app name `Traspotify`, your support
   email, and the scopes `openid`, `email`, `profile`,
   `.../auth/youtube.readonly`. While the app is in *Testing*, add your Google
   account under **Test users**.
2. **Create credentials → OAuth client ID → Web application**
   (not "Android" — the secret is what the relay needs):
   * Authorised redirect URI:
     `https://traspotify.vercel.app/api/auth/google/callback`
   * Add `http://127.0.0.1:3000/api/auth/google/callback` only if you run the
     site locally with `AUTH_PUBLIC_URL=http://127.0.0.1:3000`.
3. Optional, only if you later add Google Identity Services or an Android
   client: application type **Android**, package name `com.music.traspotify`
   (dev flavour: `com.dev.traspotify`), SHA-1 of the signing certificate — for
   the committed CI debug key it is
   `A3:CF:F3:12:04:2A:57:31:6F:9A:D1:CC:09:B7:60:12:00:80:0F:1C`; get your own
   with `keytool -list -v -keystore <file>` or Play Console → App integrity.
4. Enable the **YouTube Data API v3** if you intend to call it with the
   `youtube.readonly` scope.

Spotify Developer Dashboard (your app → Settings):

1. Redirect URI, exactly:
   * `traspotify://auth/spotify` — the default, direct flow.
   * `https://traspotify.vercel.app/api/auth/spotify/callback` — **only** if you
     build with `oauth.relay.spotify=true`. Registering both is harmless and lets
     you switch without editing the dashboard.
   *(Spotify compares redirect URIs character for character — no trailing slash,
   no http.)*
2. Copy the **Client ID** into `SPOTIFY_OAUTH_CLIENT_ID`. Do not use the client
   secret anywhere in the app; the flow is a public client with PKCE.
3. Scopes requested: `user-read-email`, `user-read-private`,
   `playlist-read-private`, `playlist-read-collaborative`, `user-library-read`.
4. While the app is in Development mode, add your Spotify account under
   **Users and access**.

## Known limits

* **Stateless one-time codes.** The relay keeps no database, so "one-time"
  means *two-minute expiry bound to a claim secret*, not *burned on first use*.
  A stolen code plus a stolen claim secret, reused within two minutes, would
  work. Adding Vercel KV and a jti check would close it.
* **Google refresh needs the backend.** A Web-application client cannot refresh
  without its secret, so `accessToken(GOOGLE)` calls `/api/auth/refresh`. If the
  site is unreachable, Google tokens stop renewing (Spotify's, and everything
  the WebView session does, keep working).
* **Spotify has no revoke endpoint.** Disconnecting deletes the local tokens and
  leaves the grant for the listener to remove at spotify.com/account/apps.
* **Spotify's redirect rules.** Their documentation still accepts a custom
  scheme, so the app's default is the direct flow. If the dashboard refuses it
  for your account, set `oauth.relay.spotify=true`: the relay already serves
  `/api/auth/spotify/*` with the same state/cookie/claim rules as Google's, and
  `OAuthConfigsTest` covers the switch. Spotify's exchange stays secretless
  either way.
* **Callback paths are files, not rewrites.** Vercel maps
  `api/auth/<provider>/callback.js` to `/api/auth/<provider>/callback` and does
  not fall back to `api/auth/callback.js`, so a redirect URI whose file is
  missing is a 404 in the middle of a sign-in. There is a test for it
  (`has a real file for every provider callback it advertises`) because that is
  exactly what this branch had before it was fixed.
* **No OAuth has been exercised against a live provider from this sandbox.**
  The network here reaches npm and GitHub only. The flows are covered by
  unit tests on both sides (`OAuth*Test.kt`, `app/src/auth/relay.test.ts`) and
  must be finished with the real client ids from the steps above.
* **The Android tasks could not be run in the sandbox this was written in.**
  It has no JDK and no Android SDK (`java`, `javac`, `$ANDROID_HOME` all
  absent), and neither `dl.google.com` nor `api.adoptium.net` is reachable from
  it, so nothing could be installed:

  ```
  $ ./gradlew :app:assembleProdDebug
  ERROR: JAVA_HOME is not set and no 'java' command could be found in your PATH.
  ```

  Everything on the Android side of this document is therefore reviewed and
  parse-checked, not compiled. The web side *was* run:
  `corepack pnpm typecheck` clean, `corepack pnpm test` 196 tests passing
  (27 of them this relay).
