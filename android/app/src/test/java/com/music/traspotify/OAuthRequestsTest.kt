package com.music.traspotify

import com.music.traspotify.auth.oauth.OAuthEndpoints
import com.music.traspotify.auth.oauth.OAuthLinks
import com.music.traspotify.auth.oauth.OAuthProvider
import com.music.traspotify.auth.oauth.OAuthProviderConfig
import com.music.traspotify.auth.oauth.OAuthRequests
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.net.URI

/**
 * The authorization request itself: what is sent to the provider, asserted
 * parameter by parameter, because a missing `code_challenge_method` or a
 * `response_type=token` here would be invisible until a token leaked.
 */
class OAuthRequestsTest {

    private val spotify = OAuthProviderConfig.Direct(
        provider = OAuthProvider.SPOTIFY,
        clientId = "client-id-123",
        authorizeEndpoint = OAuthEndpoints.SPOTIFY_AUTHORIZE,
        tokenEndpoint = OAuthEndpoints.SPOTIFY_TOKEN,
        redirectUri = OAuthLinks.appRedirectUri(OAuthProvider.SPOTIFY),
        scopes = listOf("user-read-email", "user-library-read"),
    )

    @Test
    fun `direct request carries PKCE S256 and no secret`() {
        val url = OAuthRequests.authorizeUrl(spotify, state = "state-abc", codeChallenge = "challenge-xyz")
        val query = queryOf(url)

        assertEquals("code", query["response_type"])
        assertEquals("client-id-123", query["client_id"])
        assertEquals("S256", query["code_challenge_method"])
        assertEquals("challenge-xyz", query["code_challenge"])
        assertEquals("state-abc", query["state"])
        assertEquals("traspotify://auth/spotify", query["redirect_uri"])
        assertEquals("user-read-email user-library-read", query["scope"])
        assertFalse("a public client sends no secret", query.containsKey("client_secret"))
        assertTrue(url.startsWith("https://accounts.spotify.com/authorize?"))
    }

    @Test
    fun `scopes are encoded with percent escapes and not with plus signs`() {
        val url = OAuthRequests.authorizeUrl(spotify, state = "s", codeChallenge = "c")
        assertTrue(url.contains("scope=user-read-email%20user-library-read"))
        assertFalse(url.contains("scope=user-read-email+user-library-read"))
        // The redirect URI is encoded as a value, so its own colon and slashes
        // survive the trip intact.
        assertTrue(url.contains("redirect_uri=traspotify%3A%2F%2Fauth%2Fspotify"))
    }

    @Test
    fun `relay request names the provider its claim challenge and this build's deep link`() {
        val relay = OAuthProviderConfig.Relay(OAuthProvider.GOOGLE, "https://traspotify.vercel.app/")
        val url = OAuthRequests.relayStartUrl(
            config = relay,
            state = "state-1",
            claimChallenge = "claim-challenge",
            appRedirect = OAuthLinks.appRedirectUri(OAuthProvider.GOOGLE),
        )
        val query = queryOf(url)

        assertEquals("https://traspotify.vercel.app/api/auth/start", url.substringBefore('?'))
        assertEquals("google", query["provider"])
        assertEquals("state-1", query["state"])
        assertEquals("claim-challenge", query["claim_challenge"])
        assertEquals("traspotify://auth/google", query["app_redirect"])
        assertEquals("android", query["client"])
        assertFalse(query.containsKey("client_secret"))
        assertFalse(query.containsKey("claim"))
    }

    @Test
    fun `the relay's callback is the provider's redirect uri`() {
        val relay = OAuthProviderConfig.Relay(OAuthProvider.GOOGLE, "https://traspotify.vercel.app")
        assertEquals(
            "https://traspotify.vercel.app/api/auth/google/callback",
            relay.redirectUri,
        )
    }

    @Test
    fun `deep link shape matches the provider id the manifest routes on`() {
        assertEquals("traspotify://auth/google", OAuthLinks.appRedirectUri(OAuthProvider.GOOGLE))
        assertEquals("traspotify://auth/spotify", OAuthLinks.appRedirectUri(OAuthProvider.SPOTIFY))
        assertTrue(OAuthLinks.isAuthLink("traspotify", "auth"))
        assertTrue(OAuthLinks.isAuthLink("TRASPOTIFY", "AUTH"))
        assertFalse(OAuthLinks.isAuthLink("traspotify", "party"))
        assertFalse(OAuthLinks.isAuthLink("https", "auth"))
    }

    private fun queryOf(url: String): Map<String, String> {
        val raw = URI(url).rawQuery ?: return emptyMap()
        return raw.split('&').associate { pair ->
            val (name, value) = pair.split('=', limit = 2)
            java.net.URLDecoder.decode(name, "UTF-8") to java.net.URLDecoder.decode(value, "UTF-8")
        }
    }
}
