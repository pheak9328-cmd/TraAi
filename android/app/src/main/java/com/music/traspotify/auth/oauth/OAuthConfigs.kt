package com.music.traspotify.auth.oauth

import com.music.traspotify.BuildConfig

/**
 * Where each provider's client id and redirect actually point for *this*
 * build, read from `local.properties` / the environment (see app/build.gradle.kts).
 *
 * The client ids are public values — they identify the app, they do not
 * authenticate it — so they are fine in BuildConfig. The Spotify client secret
 * and the Google client secret are not here at all: Spotify's flow is a public
 * client with PKCE, and Google's exchange happens on the web backend.
 *
 * A blank value is a supported state, not a crash: the row simply reports that
 * this build has not been pointed at a provider yet, instead of opening a
 * browser page that can only fail with `invalid_client`.
 */
object OAuthConfigs {

    /** The site that serves the `/api/auth/` routes; also the Google callback's origin. */
    fun relayBaseUrl(): String = BuildConfig.OAUTH_RELAY_URL.trim().trimEnd('/')

    fun forProvider(provider: OAuthProvider): OAuthProviderConfig = choose(
        provider = provider,
        relayBaseUrl = relayBaseUrl(),
        relaySpotify = BuildConfig.OAUTH_RELAY_SPOTIFY,
        spotifyClientId = BuildConfig.SPOTIFY_OAUTH_CLIENT_ID,
    )

    /**
     * Which shape a provider uses, with every input passed in rather than read
     * from [BuildConfig] — the switching rules are worth a JVM test, and this
     * build's own values are blank in a test run.
     *
     * Google is always relayed: its installed-app client cannot use this app's
     * custom scheme, and the one it can use is off by default for new clients.
     * Spotify is direct unless `oauth.relay.spotify=true` asks for the relay,
     * which exists for the case where the dashboard refuses the custom scheme.
     * Asking for the relay without a site URL falls back to direct rather than
     * to a browser page that can only fail.
     */
    fun choose(
        provider: OAuthProvider,
        relayBaseUrl: String,
        relaySpotify: Boolean,
        spotifyClientId: String,
    ): OAuthProviderConfig {
        val base = relayBaseUrl.trim().trimEnd('/')
        if (provider == OAuthProvider.GOOGLE) return OAuthProviderConfig.Relay(provider, base)
        if (relaySpotify && base.isNotBlank()) return OAuthProviderConfig.Relay(provider, base)
        return OAuthProviderConfig.Direct(
            provider = provider,
            clientId = spotifyClientId.trim(),
            authorizeEndpoint = OAuthEndpoints.SPOTIFY_AUTHORIZE,
            tokenEndpoint = OAuthEndpoints.SPOTIFY_TOKEN,
            // Registered in the Spotify dashboard exactly like this, scheme and
            // host and case: Spotify compares redirect URIs character for
            // character, and a trailing slash is a mismatch.
            redirectUri = OAuthLinks.appRedirectUri(provider),
            scopes = OAuthEndpoints.SPOTIFY_SCOPES,
        )
    }

    /**
     * Whether [config] can start a flow at all in this build.
     *
     * Google's relay needs only the site URL; the backend refuses with a clear
     * page when its own client id is missing, so there is nothing else to check
     * on this side. Spotify's direct flow cannot start without a client id.
     */
    fun isConfigured(config: OAuthProviderConfig): Boolean = when (config) {
        is OAuthProviderConfig.Relay -> config.baseUrl.isNotBlank()
        is OAuthProviderConfig.Direct -> config.clientId.isNotBlank()
    }

    fun isConfigured(provider: OAuthProvider): Boolean = isConfigured(forProvider(provider))
}
