package com.music.traspotify

import com.music.traspotify.auth.oauth.OAuthProvider
import com.music.traspotify.auth.oauth.OAuthTokens
import com.music.traspotify.auth.oauth.OAuthTokensCodec
import com.music.traspotify.auth.oauth.PendingAuthorization
import com.music.traspotify.auth.oauth.PendingAuthorizationCodec
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * What goes into the encrypted store and what comes back out.
 *
 * The store itself needs a Context and a Keystore, which a JVM test does not
 * have; the encoding around it does not, and that is where a half-written file
 * or a stale record would actually hurt.
 */
class OAuthStorageCodecTest {

    @Test
    fun `tokens survive the round trip`() {
        val tokens = OAuthTokens(
            provider = "spotify",
            accessToken = "access",
            refreshToken = "refresh",
            expiresAtMs = 1_700_000_000_000,
            scope = "user-read-email user-library-read",
            tokenType = "Bearer",
            account = "listener@example.com",
        )
        assertEquals(tokens, OAuthTokensCodec.decode(OAuthTokensCodec.encode(tokens)))
    }

    @Test
    fun `a refresh token that is absent stays absent`() {
        val tokens = OAuthTokens(provider = "google", accessToken = "access", refreshToken = null)
        assertNull(OAuthTokensCodec.decode(OAuthTokensCodec.encode(tokens))!!.refreshToken)
    }

    @Test
    fun `unreadable or absent records read as nothing rather than throwing`() {
        assertNull(OAuthTokensCodec.decode(null))
        assertNull(OAuthTokensCodec.decode(""))
        assertNull(OAuthTokensCodec.decode("{not json"))
        assertNull(OAuthTokensCodec.decode("""{"provider":"spotify"}"""))
    }

    @Test
    fun `unknown fields written by a newer build do not break an older one`() {
        val raw = """{"provider":"google","accessToken":"a","addedLater":true}"""
        assertEquals("a", OAuthTokensCodec.decode(raw)!!.accessToken)
    }

    @Test
    fun `freshness keeps a minute of headroom`() {
        val now = 10_000_000L
        val tokens = OAuthTokens(provider = "spotify", accessToken = "a", expiresAtMs = now + 61_000)
        assertTrue(tokens.isFresh(now))
        assertFalse(tokens.copy(expiresAtMs = now + 59_000).isFresh(now))
        assertFalse("an empty token is never fresh", tokens.copy(accessToken = "").isFresh(now))
    }

    @Test
    fun `pending requests survive the round trip and expire on schedule`() {
        val pending = PendingAuthorization(
            provider = "google",
            state = "state",
            codeVerifier = "",
            redirectUri = "https://relay.example/api/auth/google/callback",
            claimSecret = "claim",
            createdAtMs = 1_000L,
        )
        val decoded = PendingAuthorizationCodec.decode(PendingAuthorizationCodec.encode(pending))!!
        assertEquals(pending, decoded)
        assertEquals(OAuthProvider.GOOGLE, decoded.providerValue)
        assertFalse(decoded.isExpired(1_000L + PendingAuthorization.LIFETIME_MS))
        assertTrue(decoded.isExpired(1_000L + PendingAuthorization.LIFETIME_MS + 1))
    }

    @Test
    fun `a pending request with a provider this build does not know reads as nothing to do`() {
        val raw = """{"provider":"apple","state":"s","redirectUri":"x","createdAtMs":1}"""
        assertNull(PendingAuthorizationCodec.decode(raw)!!.providerValue)
    }
}
