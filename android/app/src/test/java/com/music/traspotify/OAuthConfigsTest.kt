package com.music.traspotify

import com.music.traspotify.auth.oauth.OAuthConfigs
import com.music.traspotify.auth.oauth.OAuthLinks
import com.music.traspotify.auth.oauth.OAuthProvider
import com.music.traspotify.auth.oauth.OAuthProviderConfig
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Which return leg each provider gets, and what happens at the edges: no site
 * URL configured, no Spotify client id, and the relay flag on.
 *
 * The rules are tested through [OAuthConfigs.choose] rather than the real build,
 * because this build's own values are blank in a unit test — and because the
 * interesting cases (flag on, URL missing) are exactly the ones nobody runs
 * locally.
 */
class OAuthConfigsTest {

    private val site = "https://traspotify.vercel.app/"

    @Test
    fun google_isAlwaysRelayed_throughItsOwnCallbackPath() {
        val config = OAuthConfigs.choose(
            provider = OAuthProvider.GOOGLE,
            relayBaseUrl = site,
            relaySpotify = false,
            spotifyClientId = "",
        )

        assertTrue(config is OAuthProviderConfig.Relay)
        config as OAuthProviderConfig.Relay
        // The trailing slash in the configured URL must not become a double slash
        // in the redirect_uri Google compares character for character.
        assertEquals("https://traspotify.vercel.app/api/auth/google/callback", config.redirectUri)
        assertEquals("https://traspotify.vercel.app/api/auth/start", config.startUrl)
        assertEquals("https://traspotify.vercel.app/api/auth/claim", config.claimUrl)
        assertEquals("https://traspotify.vercel.app/api/auth/refresh", config.refreshUrl)
        assertTrue(OAuthConfigs.isConfigured(config))
    }

    @Test
    fun spotify_isDirectByDefault_withTheRegisteredDeepLink() {
        val config = OAuthConfigs.choose(
            provider = OAuthProvider.SPOTIFY,
            relayBaseUrl = site,
            relaySpotify = false,
            spotifyClientId = "  spotify-client-id  ",
        )

        assertTrue(config is OAuthProviderConfig.Direct)
        config as OAuthProviderConfig.Direct
        // Trimmed: a stray space in local.properties is not a client id.
        assertEquals("spotify-client-id", config.clientId)
        assertEquals(OAuthLinks.appRedirectUri(OAuthProvider.SPOTIFY), config.redirectUri)
        assertEquals("traspotify://auth/spotify", config.redirectUri)
        assertEquals("https://accounts.spotify.com/authorize", config.authorizeEndpoint)
        // No secret in the request, ever: PKCE is the whole proof.
        assertFalse(config.extraAuthorizeParams.keys.any { it.contains("secret", ignoreCase = true) })
        assertTrue(OAuthConfigs.isConfigured(config))
    }

    @Test
    fun spotify_goesThroughTheRelayWhenAsked() {
        val config = OAuthConfigs.choose(
            provider = OAuthProvider.SPOTIFY,
            relayBaseUrl = site,
            relaySpotify = true,
            spotifyClientId = "",
        )

        assertTrue(config is OAuthProviderConfig.Relay)
        assertEquals(
            "https://traspotify.vercel.app/api/auth/spotify/callback",
            config.redirectUri,
        )
        // A relayed build needs no client id on the device at all.
        assertTrue(OAuthConfigs.isConfigured(config))
    }

    @Test
    fun askingForTheRelayWithoutASite_FallsBackToDirect() {
        val config = OAuthConfigs.choose(
            provider = OAuthProvider.SPOTIFY,
            relayBaseUrl = "   ",
            relaySpotify = true,
            spotifyClientId = "spotify-client-id",
        )

        assertTrue(config is OAuthProviderConfig.Direct)
        assertTrue(OAuthConfigs.isConfigured(config))
    }

    @Test
    fun aBuildWithNoSpotifyClientId_ReportsUnconfiguredRatherThanOpeningABrokenPage() {
        val config = OAuthConfigs.choose(
            provider = OAuthProvider.SPOTIFY,
            relayBaseUrl = site,
            relaySpotify = false,
            spotifyClientId = "",
        )

        assertFalse(OAuthConfigs.isConfigured(config))
        // Google is still usable in that build: the two providers are independent.
        assertTrue(
            OAuthConfigs.isConfigured(
                OAuthConfigs.choose(OAuthProvider.GOOGLE, site, false, ""),
            ),
        )
    }

    @Test
    fun everyProviderHasItsOwnDeepLink() {
        val links = OAuthProvider.entries.map { OAuthLinks.appRedirectUri(it) }
        assertEquals(listOf("traspotify://auth/google", "traspotify://auth/spotify"), links)
        // The manifest filter and the parser agree on exactly these.
        assertTrue(OAuthLinks.isAuthLink("traspotify", "auth"))
        assertFalse(OAuthLinks.isAuthLink("traspotify", "party"))
    }
}
