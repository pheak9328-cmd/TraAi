package com.music.traspotify

import com.music.traspotify.auth.oauth.Pkce
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.security.SecureRandom

/**
 * PKCE is the only thing standing between a code intercepted by another app on
 * the device (the custom scheme is claimable by anyone) and a live token, so
 * the shape of the verifier and the challenge digest are checked rather than
 * assumed.
 */
class OAuthPkceTest {

    @Test
    fun `challenge matches the RFC 7636 appendix B vector`() {
        assertEquals(
            "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
            Pkce.challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
        )
    }

    @Test
    fun `verifier uses only unreserved characters and the requested length`() {
        val verifier = Pkce.verifier(SecureRandom(), length = 64)
        assertEquals(64, verifier.length)
        assertTrue(
            "unexpected character in $verifier",
            verifier.all { it.isLetterOrDigit() && it.code < 128 || it in "-._~" },
        )
        assertTrue(verifier.all { it in "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~" })
    }

    @Test
    fun `verifiers differ between attempts`() {
        val random = SecureRandom()
        assertNotEquals(Pkce.verifier(random), Pkce.verifier(random))
        assertNotEquals(Pkce.token(random), Pkce.token(random))
    }

    @Test
    fun `verifier length below the RFC minimum is refused`() {
        val failure = runCatching { Pkce.verifier(SecureRandom(), length = 20) }.exceptionOrNull()
        assertTrue(failure is IllegalArgumentException)
    }

    @Test
    fun `state tokens are 32 bytes of base64url without padding`() {
        val token = Pkce.token()
        assertEquals(43, token.length)
        assertFalse(token.contains('='))
        assertFalse(token.contains('+'))
        assertFalse(token.contains('/'))
    }

    @Test
    fun `state comparison rejects a mismatch and a missing side`() {
        assertTrue(Pkce.matches("abc", "abc"))
        assertFalse(Pkce.matches("abc", "abd"))
        assertFalse(Pkce.matches("abc", "abcd"))
        assertFalse(Pkce.matches(null, "abc"))
        assertFalse(Pkce.matches("abc", null))
    }
}
