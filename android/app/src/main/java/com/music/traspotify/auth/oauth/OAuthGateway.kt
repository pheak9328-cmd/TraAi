package com.music.traspotify.auth.oauth

import com.music.traspotify.data.Http
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.Call
import okhttp3.FormBody
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException

/** Why a step of the flow failed, in terms the settings row can put into words. */
enum class OAuthFailureReason {
    /** No client id (or no relay URL) in this build. */
    NOT_CONFIGURED,

    /** The Keystore-backed store could not be opened, so nothing secret can be kept. */
    SECURE_STORAGE,

    /** The device could not reach the provider or the relay. */
    NETWORK,

    /** The provider (or the relay) answered, and the answer was a refusal. */
    PROVIDER_REJECTED,

    /** The `state` in the response is not the one this app generated. */
    STATE_MISMATCH,

    /** The pending request aged out before the browser came back. */
    EXPIRED,

    /** A response arrived with no request behind it — a relaunch, a stray link, a replay. */
    NO_PENDING_REQUEST,

    /** A 2xx with no usable token in it. */
    MALFORMED_RESPONSE,

    UNKNOWN,
}

class OAuthException(
    val reason: OAuthFailureReason,
    val detail: String? = null,
    cause: Throwable? = null,
) : Exception(detail ?: reason.name, cause)

/**
 * The network half of the flow, behind an interface so [OAuthSession]'s rules —
 * state, expiry, replay, refresh — can be tested without a socket, and so the
 * HTTP error mapping has exactly one place to be wrong.
 *
 * Nothing in here takes or returns a client secret. The direct flow is a public
 * client with PKCE; the relayed flow lets the web backend hold the secret and
 * hands back a one-time code instead.
 */
interface OAuthGateway {

    /** Public client + PKCE: code and verifier in, tokens out. */
    suspend fun exchangeCode(
        config: OAuthProviderConfig.Direct,
        code: String,
        codeVerifier: String,
    ): OAuthTokens

    /** Public client + PKCE: the refresh token renews the access token on the device. */
    suspend fun refreshDirect(config: OAuthProviderConfig.Direct, refreshToken: String): OAuthTokens

    /** Redeems the one-time code the relay put in the deep link, proving the claim secret. */
    suspend fun claim(config: OAuthProviderConfig.Relay, code: String, claimSecret: String): OAuthTokens

    /** A relayed provider's token is renewed by whichever side holds the client secret. */
    suspend fun refreshRelay(config: OAuthProviderConfig.Relay, refreshToken: String): OAuthTokens

    /** Best effort: ends the grant at the provider. Local tokens are cleared either way. */
    suspend fun revoke(provider: OAuthProvider, tokens: OAuthTokens)

    /** A human-readable account label for the settings row; null when the token cannot read one. */
    suspend fun fetchAccount(provider: OAuthProvider, accessToken: String): String?
}

/**
 * OkHttp against the providers' own endpoints and the project's relay.
 *
 * [callFactory] is a parameter rather than `Http.client` baked in, purely so
 * MockWebServer can stand in for both during tests. The client is the app's
 * shared one, which already sets the timeouts, connection pool and the
 * WebDAV-authenticated transport the rest of the app uses.
 */
class OkHttpOAuthGateway(
    private val callFactory: Call.Factory = Http.client,
    private val nowMs: () -> Long = System::currentTimeMillis,
) : OAuthGateway {

    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
    }

    override suspend fun exchangeCode(
        config: OAuthProviderConfig.Direct,
        code: String,
        codeVerifier: String,
    ): OAuthTokens {
        val form = FormBody.Builder()
            .add("grant_type", "authorization_code")
            .add("code", code)
            .add("redirect_uri", config.redirectUri)
            .add("client_id", config.clientId)
            .add("code_verifier", codeVerifier)
            .build()
        val payload = postForm(config.tokenEndpoint, form)
        return payload.toTokens(config.provider, previousRefreshToken = null)
    }

    override suspend fun refreshDirect(
        config: OAuthProviderConfig.Direct,
        refreshToken: String,
    ): OAuthTokens {
        val form = FormBody.Builder()
            .add("grant_type", "refresh_token")
            .add("refresh_token", refreshToken)
            .add("client_id", config.clientId)
            .build()
        val payload = postForm(config.tokenEndpoint, form)
        return payload.toTokens(config.provider, previousRefreshToken = refreshToken)
    }

    override suspend fun claim(
        config: OAuthProviderConfig.Relay,
        code: String,
        claimSecret: String,
    ): OAuthTokens {
        val body = json.encodeToString(
            ClaimRequest.serializer(),
            ClaimRequest(provider = config.provider.id, code = code, claim = claimSecret),
        )
        val payload = postJson(config.claimUrl, body)
        return payload.toTokens(config.provider, previousRefreshToken = null)
    }

    override suspend fun refreshRelay(
        config: OAuthProviderConfig.Relay,
        refreshToken: String,
    ): OAuthTokens {
        val body = json.encodeToString(
            RefreshRequest.serializer(),
            RefreshRequest(provider = config.provider.id, refreshToken = refreshToken),
        )
        val payload = postJson(config.refreshUrl, body)
        // Google rotates nothing here: the refresh token stays the one we hold
        // unless the relay hands back a new one.
        return payload.toTokens(config.provider, previousRefreshToken = refreshToken)
    }

    override suspend fun revoke(provider: OAuthProvider, tokens: OAuthTokens) {
        // Google's revoke endpoint needs no secret and takes either token —
        // handing it the refresh token ends the whole grant, which is what
        // "Disconnect" promises. Spotify has no public revoke endpoint at all:
        // its dashboard sends the listener to their own account page instead,
        // so the local tokens are dropped and nothing is called.
        if (provider != OAuthProvider.GOOGLE) return
        val token = tokens.refreshToken ?: tokens.accessToken
        if (token.isBlank()) return
        val url = OAuthEndpoints.GOOGLE_REVOKE.toHttpUrl().newBuilder()
            .addQueryParameter("token", token)
            .build()
        val request = Request.Builder().url(url).post(EMPTY_BODY).build()
        // Best effort by design: a revocation that fails leaves a grant the
        // listener can still remove at myaccount.google.com, and is not a
        // reason to keep the tokens on the device.
        runCatching { execute(request).close() }
    }

    override suspend fun fetchAccount(provider: OAuthProvider, accessToken: String): String? {
        if (provider != OAuthProvider.SPOTIFY) return null
        val request = Request.Builder()
            .url(OAuthEndpoints.SPOTIFY_ME)
            .header("Authorization", "Bearer $accessToken")
            .get()
            .build()
        val text = withContext(Dispatchers.IO) {
            runCatching {
                execute(request).use { response ->
                    // `?.` rather than `.`: the app's OkHttp artifact types the
                    // body as nullable, and a body is only absent where the
                    // label is absent anyway.
                    if (!response.isSuccessful) null else response.body?.string()
                }
            }.getOrNull()
        } ?: return null
        val profile = runCatching { json.decodeFromString(SpotifyProfile.serializer(), text) }.getOrNull()
        return profile?.email?.takeIf { it.isNotBlank() }
            ?: profile?.displayName?.takeIf { it.isNotBlank() }
            ?: profile?.id?.takeIf { it.isNotBlank() }
    }

    // ---- transport ----

    private suspend fun postForm(url: String, form: FormBody): TokenPayload {
        val request = Request.Builder().url(url).post(form).build()
        return parse(executeForText(request), "token")
    }

    private suspend fun postJson(url: String, body: String): TokenPayload {
        val request = Request.Builder().url(url).post(body.toRequestBody(JSON)).build()
        return parse(executeForText(request), "relay")
    }

    private suspend fun executeForText(request: Request): Pair<Int, String> = withContext(Dispatchers.IO) {
        val response = try {
            execute(request)
        } catch (e: IOException) {
            throw OAuthException(OAuthFailureReason.NETWORK, e.message, e)
        }
        response.use { Pair(it.code, it.body?.string().orEmpty()) }
    }

    private fun execute(request: Request) = callFactory.newCall(request).execute()

    private fun parse(response: Pair<Int, String>, kind: String): TokenPayload {
        val (code, text) = response
        val payload = runCatching { json.decodeFromString(TokenPayload.serializer(), text) }.getOrNull()
        if (code in 200..299) {
            if (payload?.accessToken.isNullOrBlank()) {
                throw OAuthException(OAuthFailureReason.MALFORMED_RESPONSE, "$kind: no access_token")
            }
            return payload!!
        }
        val error = payload?.error ?: "http_$code"
        throw OAuthException(
            OAuthFailureReason.PROVIDER_REJECTED,
            "$kind: $error${payload?.errorDescription?.let { ": $it" }.orEmpty()}",
        )
    }

    private fun TokenPayload.toTokens(provider: OAuthProvider, previousRefreshToken: String?): OAuthTokens {
        val access = accessToken ?: throw OAuthException(OAuthFailureReason.MALFORMED_RESPONSE, "no access_token")
        return OAuthTokens(
            provider = provider.id,
            accessToken = access,
            // A refresh response legitimately omits the refresh token; keeping
            // the stored one is what stops the second refresh from failing.
            refreshToken = refreshToken?.takeIf { it.isNotBlank() } ?: previousRefreshToken,
            expiresAtMs = nowMs() + (expiresIn ?: 3600L) * 1000L,
            scope = scope,
            tokenType = tokenType ?: "Bearer",
            account = account,
        )
    }

    @Serializable
    private data class TokenPayload(
        @SerialName("access_token") val accessToken: String? = null,
        @SerialName("refresh_token") val refreshToken: String? = null,
        @SerialName("expires_in") val expiresIn: Long? = null,
        @SerialName("scope") val scope: String? = null,
        @SerialName("token_type") val tokenType: String? = null,
        /** The relay names the account it just connected. */
        @SerialName("account") val account: String? = null,
        @SerialName("error") val error: String? = null,
        @SerialName("error_description") val errorDescription: String? = null,
    )

    @Serializable
    private data class ClaimRequest(
        val provider: String,
        val code: String,
        val claim: String,
    )

    @Serializable
    private data class RefreshRequest(
        val provider: String,
        @SerialName("refresh_token") val refreshToken: String,
    )

    @Serializable
    private data class SpotifyProfile(
        val id: String? = null,
        val email: String? = null,
        @SerialName("display_name") val displayName: String? = null,
    )

    private companion object {
        val JSON = "application/json; charset=utf-8".toMediaType()
        val EMPTY_BODY = ByteArray(0).toRequestBody()
    }
}
