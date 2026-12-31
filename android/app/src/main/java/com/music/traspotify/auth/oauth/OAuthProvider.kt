package com.music.traspotify.auth.oauth

/**
 * The two accounts Traspotify can sign in to with official OAuth 2.0.
 *
 * Deliberately *not* a replacement for anything: the YouTube Music features
 * still run on the in-app browser session ([com.music.traspotify.auth.WebSession]),
 * and Spotify's Canvas and library still run on the web player's own cookie
 * ([com.music.traspotify.data.canvas.SpotifyToken]). Neither asks for a
 * password and neither is official OAuth. What this adds is a real,
 * standards-shaped sign-in the listener can grant, revoke and sign out of
 * without the app ever touching a password — see [OAuthSession] and
 * `docs/oauth.md`.
 */
enum class OAuthProvider(val id: String) {

    /**
     * Google. Android apps are no longer allowed to use an arbitrary custom URI
     * scheme, and the one Google does still accept for the installed-app client
     * type (`com.googleusercontent.apps.<client-id>:/oauth2redirect`) is off by
     * default for new clients; so the consent screen is handed back through the
     * project's own HTTPS callback and the app receives a one-time code. See
     * [OAuthProviderConfig.Relay].
     */
    GOOGLE("google"),

    /**
     * Spotify. Its dashboard still accepts a custom scheme redirect for mobile
     * apps — `my-app-login://callback` is the documented shape — so the browser
     * returns straight into the app with the authorization code, PKCE verifier
     * still on the device, and no server in the middle.
     */
    SPOTIFY("spotify");

    companion object {
        /** The `{provider}` segment of `traspotify://auth/{provider}`. */
        fun fromId(id: String?): OAuthProvider? {
            val wanted = id?.lowercase() ?: return null
            return OAuthProvider.entries.firstOrNull { it.id == wanted }
        }
    }
}

/**
 * How a provider's authorization response gets back into the app.
 *
 * Two shapes, because the two providers' rules differ and the difference is
 * the whole reason this type exists rather than one hard-coded redirect string.
 */
sealed interface OAuthProviderConfig {

    val provider: OAuthProvider

    /** Exactly what is sent as `redirect_uri`; must match the dashboard character for character. */
    val redirectUri: String

    /**
     * The browser returns straight to `traspotify://auth/{provider}` with an
     * authorization code, and the app exchanges it itself — a public client,
     * PKCE, no secret anywhere.
     */
    data class Direct(
        override val provider: OAuthProvider,
        val clientId: String,
        val authorizeEndpoint: String,
        val tokenEndpoint: String,
        override val redirectUri: String,
        val scopes: List<String>,
        val extraAuthorizeParams: Map<String, String> = emptyMap(),
    ) : OAuthProviderConfig

    /**
     * The browser returns to the web backend's HTTPS callback, which holds the
     * client secret, exchanges the code, and redirects to
     * `traspotify://auth/{provider}?code=<one-time code>`. The app redeems that
     * code for tokens over TLS. No secret is in the APK and no token is ever in
     * a URL.
     */
    data class Relay(
        override val provider: OAuthProvider,
        val baseUrl: String,
    ) : OAuthProviderConfig {

        override val redirectUri: String
            get() = "${baseUrl.trimEnd('/')}/api/auth/${provider.id}/callback"

        val startUrl: String
            get() = "${baseUrl.trimEnd('/')}/api/auth/start"

        val claimUrl: String
            get() = "${baseUrl.trimEnd('/')}/api/auth/claim"

        val refreshUrl: String
            get() = "${baseUrl.trimEnd('/')}/api/auth/refresh"

        val revokeUrl: String
            get() = "${baseUrl.trimEnd('/')}/api/auth/revoke"
    }
}

/**
 * The endpoints the app itself calls.
 *
 * Google's authorize and token endpoints are deliberately absent: they are
 * called by the web backend, which is where the client secret lives
 * (`web/api/auth/start.js` and `callback.js`). The revoke endpoint is here
 * because it needs no secret — handing it the refresh token ends the grant.
 */
object OAuthEndpoints {

    const val GOOGLE_REVOKE = "https://oauth2.googleapis.com/revoke"

    const val SPOTIFY_AUTHORIZE = "https://accounts.spotify.com/authorize"
    const val SPOTIFY_TOKEN = "https://accounts.spotify.com/api/token"
    const val SPOTIFY_ME = "https://api.spotify.com/v1/me"

    /**
     * Identity, plus read access to the listener's own YouTube account.
     *
     * `youtube.readonly` is the narrowest scope that answers "which channel is
     * this and what is in its library" through the Data API. It is *not* a
     * playback credential: streams and the YT Music library still come from the
     * in-app browser session, which is why this list stays this short.
     */
    val GOOGLE_SCOPES = listOf(
        "openid",
        "email",
        "profile",
        "https://www.googleapis.com/auth/youtube.readonly",
    )

    /**
     * Profile and library reads. No playback and no Canvas: Spotify's public
     * Web API does not expose either, and pretending otherwise is what the
     * in-app web session is for (see docs/oauth.md).
     */
    val SPOTIFY_SCOPES = listOf(
        "user-read-email",
        "user-read-private",
        "playlist-read-private",
        "playlist-read-collaborative",
        "user-library-read",
    )
}

/** The deep link shape the task and the manifest agree on: `traspotify://auth/{provider}`. */
object OAuthLinks {

    const val SCHEME = "traspotify"
    const val HOST = "auth"

    fun appRedirectUri(provider: OAuthProvider): String = "$SCHEME://$HOST/${provider.id}"

    /**
     * Whether [provider] is the one this link names. The parser needs no
     * Android `Uri` for this, which is what lets it be unit-tested on the JVM.
     */
    fun isAuthLink(scheme: String?, host: String?): Boolean =
        scheme.equals(SCHEME, ignoreCase = true) && host.equals(HOST, ignoreCase = true)
}
