package com.music.traspotify.auth.oauth

import android.content.Context
import android.content.SharedPreferences
import com.music.traspotify.auth.EncryptedPrefs
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * One authorization request, remembered from the moment the browser opens to
 * the moment it comes back.
 *
 * It has to survive process death: Android kills a backgrounded app whenever it
 * wants to, and switching to Chrome for a consent screen is exactly such a
 * moment on a low-memory device. If this lived in a `remember` the return leg
 * would find nothing to compare `state` against, and the listener would see a
 * sign-in that silently did nothing. So it is written to the encrypted store
 * before the browser is opened.
 */
@Serializable
data class PendingAuthorization(
    val provider: String,
    val state: String,
    /** PKCE verifier; empty when the exchange happens on the web backend instead. */
    val codeVerifier: String = "",
    val redirectUri: String,
    /** Relay only: the secret that redeems the one-time code. Never sent before [claimChallenge] proves it. */
    val claimSecret: String? = null,
    val createdAtMs: Long,
) {

    val providerValue: OAuthProvider? get() = OAuthProvider.fromId(provider)

    /**
     * Ten minutes. Long enough for a first-time consent screen with a password
     * reset in the middle, short enough that a link that leaks out of a log
     * six months later has already expired.
     */
    fun isExpired(nowMs: Long): Boolean = nowMs - createdAtMs > LIFETIME_MS

    fun isExpired(nowMs: Long, lifetimeMs: Long): Boolean = nowMs - createdAtMs > lifetimeMs

    companion object {
        const val LIFETIME_MS = 10 * 60 * 1000L
    }
}

/** JSON for the pending request, kept apart so it can be tested without a Keystore. */
object PendingAuthorizationCodec {

    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
    }

    fun encode(request: PendingAuthorization): String = json.encodeToString(serializer(), request)

    /** Null for anything unreadable — a half-written file must not crash a sign-in. */
    fun decode(value: String?): PendingAuthorization? {
        if (value.isNullOrBlank()) return null
        return runCatching { json.decodeFromString(serializer(), value) }.getOrNull()
    }

    private fun serializer() = PendingAuthorization.serializer()
}

/** Where an in-flight request waits. One per provider: two at once is two browsers. */
interface PendingAuthorizationStore {
    fun read(provider: OAuthProvider): PendingAuthorization?
    fun write(request: PendingAuthorization)
    fun clear(provider: OAuthProvider)
}

/**
 * The pending request, in the encrypted store.
 *
 * [EncryptedPrefs.openSecure] and not the degrades-to-plain variant: a PKCE
 * verifier and a claim secret in cleartext prefs would defeat both of them, so
 * when the Keystore cannot be used this store reports [OAuthStorageUnavailable]
 * and sign-in refuses to start rather than writing them down.
 */
class SecurePendingAuthorizationStore(context: Context) : PendingAuthorizationStore {

    private val prefs: SharedPreferences? =
        runCatching { EncryptedPrefs.openSecure(context.applicationContext, STORE_NAME) }.getOrNull()

    override fun read(provider: OAuthProvider): PendingAuthorization? {
        val request = PendingAuthorizationCodec.decode(requirePrefs().getString(key(provider), null))
            ?: return null
        // A request for one provider under the other's key means the file was
        // edited; treat it as absent rather than as a match.
        return request.takeIf { it.providerValue == provider }
    }

    override fun write(request: PendingAuthorization) {
        val provider = request.providerValue ?: throw OAuthStorageUnavailable()
        requirePrefs().edit().putString(key(provider), PendingAuthorizationCodec.encode(request)).commit()
    }

    override fun clear(provider: OAuthProvider) {
        requirePrefs().edit().remove(key(provider)).commit()
    }

    private fun key(provider: OAuthProvider) = "pending_${provider.id}"

    private fun requirePrefs(): SharedPreferences = prefs ?: throw OAuthStorageUnavailable()

    companion object {
        const val STORE_NAME = "traspotify_oauth_secure"
    }
}

/**
 * The device's Keystore is unusable, so nothing secret can be stored.
 *
 * Thrown instead of falling back to plain prefs: a token in a readable file is
 * worse than a sign-in that says it cannot be saved.
 */
class OAuthStorageUnavailable : IllegalStateException("encrypted storage unavailable")
