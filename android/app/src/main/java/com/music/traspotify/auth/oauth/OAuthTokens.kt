package com.music.traspotify.auth.oauth

import android.content.Context
import android.content.SharedPreferences
import com.music.traspotify.auth.EncryptedPrefs
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * What a completed authorization grants: a bearer token with a lifetime, and —
 * for a first-time consent — the refresh token that mints the next one.
 *
 * [account] is a label for the settings row ("who is connected"), read from the
 * provider's own profile endpoint with this token. It is display only; nothing
 * is authorised by it.
 */
@Serializable
data class OAuthTokens(
    val provider: String,
    val accessToken: String,
    val refreshToken: String? = null,
    val expiresAtMs: Long = 0L,
    val scope: String? = null,
    val tokenType: String = "Bearer",
    val account: String? = null,
) {

    val providerValue: OAuthProvider? get() = OAuthProvider.fromId(provider)

    /**
     * Whether the token is still good for a request made now.
     *
     * The skew is a minute, not a second: a token that expires while the
     * request is in flight is a 401 either way, and refresh costs one round
     * trip that would have been made a moment later regardless.
     */
    fun isFresh(nowMs: Long, skewMs: Long = EXPIRY_SKEW_MS): Boolean =
        accessToken.isNotBlank() && expiresAtMs - skewMs > nowMs

    companion object {
        const val EXPIRY_SKEW_MS = 60_000L
    }
}

/** JSON for the token record; separate from the store so both sides can be tested. */
object OAuthTokensCodec {

    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
    }

    fun encode(tokens: OAuthTokens): String = json.encodeToString(OAuthTokens.serializer(), tokens)

    fun decode(value: String?): OAuthTokens? {
        if (value.isNullOrBlank()) return null
        return runCatching { json.decodeFromString(OAuthTokens.serializer(), value) }.getOrNull()
    }
}

/**
 * Where signed-in tokens live between launches.
 *
 * Kept an interface so the whole session — refresh, logout, process death —
 * can be tested on the JVM, where there is no Keystore and no `Context`.
 */
interface OAuthTokenStore {
    fun read(provider: OAuthProvider): OAuthTokens?
    fun write(tokens: OAuthTokens)
    fun clear(provider: OAuthProvider)
}

/**
 * Tokens in EncryptedSharedPreferences, whose key is wrapped by an Android
 * Keystore key that never leaves the device — so a copy of the file, through
 * backup, ADB or a rooted file manager, is not a usable token.
 *
 * Fails closed, like the pending store: see [OAuthStorageUnavailable].
 */
class SecureOAuthTokenStore(context: Context) : OAuthTokenStore {

    private val prefs: SharedPreferences? =
        runCatching { EncryptedPrefs.openSecure(context.applicationContext, STORE_NAME) }.getOrNull()

    override fun read(provider: OAuthProvider): OAuthTokens? {
        val tokens = OAuthTokensCodec.decode(requirePrefs().getString(key(provider), null))
        return tokens?.takeIf { it.providerValue == provider }
    }

    override fun write(tokens: OAuthTokens) {
        val provider = tokens.providerValue ?: throw OAuthStorageUnavailable()
        // commit(), not apply(): the caller has just been told "connected", and
        // a token lost to a kill in the next frame would contradict that.
        requirePrefs().edit().putString(key(provider), OAuthTokensCodec.encode(tokens)).commit()
    }

    override fun clear(provider: OAuthProvider) {
        requirePrefs().edit().remove(key(provider)).commit()
    }

    private fun key(provider: OAuthProvider) = "tokens_${provider.id}"

    private fun requirePrefs(): SharedPreferences = prefs ?: throw OAuthStorageUnavailable()

    companion object {
        const val STORE_NAME = "traspotify_oauth_secure"
    }
}
