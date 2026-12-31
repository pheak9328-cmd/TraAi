package com.music.traspotify.auth.oauth

import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

/**
 * PKCE (RFC 7636) and the random values an authorization request is built on.
 *
 * The point of PKCE is that the authorization code on its own is worthless:
 * only the process holding the original verifier can turn it into a token. On
 * Android the code comes back through a custom scheme, and a custom scheme can
 * be claimed by any app that declares it, so this is not decoration — it is
 * what stops another app on the device from redeeming a code it intercepted.
 *
 * Everything here is plain `java.security` and `java.util.Base64` (API 26, the
 * app's minimum) rather than `android.util.Base64`, so the whole of it runs
 * under the JVM unit tests, where the framework's stubs would only throw.
 */
object Pkce {

    /** RFC 7636 §4.1 allows 43..128 characters; 64 random ones is the usual middle. */
    const val VERIFIER_LENGTH = 64

    /** `unreserved` from RFC 3986 §2.3 — the only characters a verifier may use. */
    private const val ALPHABET =
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~"

    /** Base64url without padding, as the challenge and every token here are encoded. */
    private val URL_SAFE: Base64.Encoder = Base64.getUrlEncoder().withoutPadding()

    /**
     * A verifier of [length] characters drawn uniformly from the unreserved set.
     *
     * Uniform per character rather than a truncated base64 blob: `ALPHABET`
     * length (66) is not a power of two, so this rejects bytes past the last
     * whole multiple of 66 instead of folding them back with `%`, which would
     * make the first few characters measurably likelier.
     */
    fun verifier(random: SecureRandom = SecureRandom(), length: Int = VERIFIER_LENGTH): String {
        require(length in 43..128) { "PKCE verifiers are 43..128 characters, not $length" }
        val limit = 256 - (256 % ALPHABET.length)
        val out = StringBuilder(length)
        val buffer = ByteArray(1)
        while (out.length < length) {
            random.nextBytes(buffer)
            val value = buffer[0].toInt() and 0xFF
            if (value < limit) out.append(ALPHABET[value % ALPHABET.length])
        }
        return out.toString()
    }

    /** `BASE64URL-ENCODE(SHA256(ASCII(verifier)))`, the S256 challenge. */
    fun challenge(verifier: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray(Charsets.US_ASCII))
        return URL_SAFE.encodeToString(digest)
    }

    /** An opaque value for `state`, or for the relay's claim secret: 32 random bytes. */
    fun token(random: SecureRandom = SecureRandom(), bytes: Int = 32): String {
        val buffer = ByteArray(bytes)
        random.nextBytes(buffer)
        return URL_SAFE.encodeToString(buffer)
    }

    /**
     * Compares two secrets without leaking where they first differ.
     *
     * `==` on `String` stops at the first mismatched character, which is a
     * timing side channel on a value an attacker gets to choose — and `state`
     * is exactly that. Length differences leak nothing useful here.
     */
    fun matches(expected: String?, actual: String?): Boolean {
        if (expected == null || actual == null) return false
        return MessageDigest.isEqual(
            expected.toByteArray(Charsets.UTF_8),
            actual.toByteArray(Charsets.UTF_8),
        )
    }
}
