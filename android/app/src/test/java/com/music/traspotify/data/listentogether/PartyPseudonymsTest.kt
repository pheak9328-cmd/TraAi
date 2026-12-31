package com.music.traspotify.data.listentogether

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test

class PartyPseudonymsTest {

    @Test
    fun sameServerAndSubjectStayStableAcrossCalls() {
        val first = PartyPseudonyms.derive("secret", "https://parties.example", "user:a:profile")
        val second = PartyPseudonyms.derive("secret", "HTTPS://Parties.Example:443/", "user:a:profile")
        assertEquals(first, second)
    }

    /**
     * The construction, pinned: HMAC-SHA-256 under the key `secret` over the
     * length-framed message
     *
     * ```
     * 29:traspotify/party-pseudonym/v1 23:https://parties.example 14:user:a:profile
     * ```
     *
     * (the numbers are each field's length in characters), truncated to 32 hex
     * characters. The value was recomputed against an independent HMAC
     * implementation; the previous constant in this test was wrong, and had
     * never been run because CI did not execute tests.
     */
    @Test
    fun fixedVectorPinsTheHmacConstruction() {
        assertEquals(
            "a76ba62768b5cb302e8ca07ab63bfbad",
            PartyPseudonyms.derive("secret", "https://parties.example", "user:a:profile"),
        )
    }

    @Test
    fun differentServersCannotCorrelateTheSameSubject() {
        val a = PartyPseudonyms.derive("secret", "https://a.example", "user:a:profile")
        val b = PartyPseudonyms.derive("secret", "https://b.example", "user:a:profile")
        assertNotEquals(a, b)
    }

    @Test
    fun differentAccountsStayDistinctOnOneServer() {
        val a = PartyPseudonyms.derive("secret", "https://a.example", "user:a:profile")
        val b = PartyPseudonyms.derive("secret", "https://a.example", "user:b:profile")
        assertNotEquals(a, b)
    }

    @Test
    fun theOutputFitsTheExistingThirtyTwoCharacterWireField() {
        val value = PartyPseudonyms.derive("secret", "https://a.example", "device:install")
        assertEquals(32, value.length)
    }
}
