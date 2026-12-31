package com.music.traspotify

import com.music.traspotify.auth.oauth.OAuthEndpoints
import com.music.traspotify.auth.oauth.OAuthException
import com.music.traspotify.auth.oauth.OAuthFailureReason
import com.music.traspotify.auth.oauth.OAuthGateway
import com.music.traspotify.auth.oauth.OAuthLinks
import com.music.traspotify.auth.oauth.OAuthOutcome
import com.music.traspotify.auth.oauth.OAuthProvider
import com.music.traspotify.auth.oauth.OAuthProviderConfig
import com.music.traspotify.auth.oauth.OAuthRequests
import com.music.traspotify.auth.oauth.OAuthSession
import com.music.traspotify.auth.oauth.OAuthStart
import com.music.traspotify.auth.oauth.OAuthStorageUnavailable
import com.music.traspotify.auth.oauth.OAuthTokenStore
import com.music.traspotify.auth.oauth.OAuthTokens
import com.music.traspotify.auth.oauth.PendingAuthorization
import com.music.traspotify.auth.oauth.PendingAuthorizationStore
import com.music.traspotify.auth.oauth.Pkce
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.security.SecureRandom

/**
 * The rules of the sign-in, one test per rule: state, expiry, replay, cancel,
 * process death, refresh, logout, and the two storage failures that must fail
 * closed rather than write a verifier or a token in the clear.
 */
class OAuthSessionTest {

    // ---- fixtures ----

    private class FakePendingStore : PendingAuthorizationStore {
        val stored = HashMap<OAuthProvider, PendingAuthorization>()
        var failWrite = false

        override fun read(provider: OAuthProvider): PendingAuthorization? = stored[provider]

        override fun write(request: PendingAuthorization) {
            if (failWrite) throw OAuthStorageUnavailable()
            stored[OAuthProvider.fromId(request.provider)!!] = request
        }

        override fun clear(provider: OAuthProvider) {
            stored.remove(provider)
        }
    }

    private class FakeTokenStore : OAuthTokenStore {
        val stored = HashMap<OAuthProvider, OAuthTokens>()
        var failWrite = false

        override fun read(provider: OAuthProvider): OAuthTokens? = stored[provider]

        override fun write(tokens: OAuthTokens) {
            if (failWrite) throw OAuthStorageUnavailable()
            stored[OAuthProvider.fromId(tokens.provider)!!] = tokens
        }

        override fun clear(provider: OAuthProvider) {
            stored.remove(provider)
        }
    }

    private class FakeGateway : OAuthGateway {
        var exchangedCode: String? = null
        var exchangedVerifier: String? = null
        var claimedCode: String? = null
        var claimedSecret: String? = null
        var exchangeFailure: OAuthException? = null
        var claimFailure: OAuthException? = null
        var refreshFailure: OAuthException? = null
        var refreshedWith: String? = null
        var accountLabel: String? = null
        val revoked = mutableListOf<OAuthProvider>()
        var exchangeCount = 0

        override suspend fun exchangeCode(
            config: OAuthProviderConfig.Direct,
            code: String,
            codeVerifier: String,
        ): OAuthTokens {
            exchangeCount++
            exchangeFailure?.let { throw it }
            exchangedCode = code
            exchangedVerifier = codeVerifier
            return tokens(OAuthProvider.SPOTIFY)
        }

        override suspend fun refreshDirect(config: OAuthProviderConfig.Direct, refreshToken: String): OAuthTokens {
            refreshFailure?.let { throw it }
            refreshedWith = refreshToken
            return tokens(config.provider, accessToken = "renewed-access")
        }

        override suspend fun claim(config: OAuthProviderConfig.Relay, code: String, claimSecret: String): OAuthTokens {
            claimFailure?.let { throw it }
            claimedCode = code
            claimedSecret = claimSecret
            return tokens(OAuthProvider.GOOGLE).copy(account = accountLabel)
        }

        override suspend fun refreshRelay(config: OAuthProviderConfig.Relay, refreshToken: String): OAuthTokens {
            refreshFailure?.let { throw it }
            refreshedWith = refreshToken
            return tokens(config.provider, accessToken = "renewed-access")
        }

        override suspend fun revoke(provider: OAuthProvider, tokens: OAuthTokens) {
            revoked += provider
        }

        override suspend fun fetchAccount(provider: OAuthProvider, accessToken: String): String? = accountLabel

        private fun tokens(provider: OAuthProvider, accessToken: String = "access-${provider.id}") = OAuthTokens(
            provider = provider.id,
            accessToken = accessToken,
            refreshToken = "refresh-${provider.id}",
            expiresAtMs = 10_000_000L,
        )
    }

    private val spotifyConfig = OAuthProviderConfig.Direct(
        provider = OAuthProvider.SPOTIFY,
        clientId = "spotify-client",
        authorizeEndpoint = OAuthEndpoints.SPOTIFY_AUTHORIZE,
        tokenEndpoint = OAuthEndpoints.SPOTIFY_TOKEN,
        redirectUri = OAuthLinks.appRedirectUri(OAuthProvider.SPOTIFY),
        scopes = OAuthEndpoints.SPOTIFY_SCOPES,
    )

    private val googleConfig = OAuthProviderConfig.Relay(OAuthProvider.GOOGLE, "https://relay.example")

    private var now = 1_000_000L
    private val pending = FakePendingStore()
    private val tokens = FakeTokenStore()
    private val gateway = FakeGateway()

    private fun session(configured: (OAuthProviderConfig) -> Boolean = { true }) = OAuthSession(
        configFor = { provider ->
            if (provider == OAuthProvider.GOOGLE) googleConfig else spotifyConfig
        },
        configured = configured,
        pendingStore = pending,
        tokenStore = tokens,
        gateway = gateway,
        nowMs = { now },
        random = SecureRandom(),
    )

    private fun redirectUriFor(
        provider: OAuthProvider,
        state: String,
        code: String = "the-code",
    ): String = "traspotify://auth/${provider.id}?code=$code&state=$state"

    // ---- starting a flow ----

    @Test
    fun `begin writes the PKCE verifier before any browser opens`() {
        val session = session()
        val start = session.begin(OAuthProvider.SPOTIFY) as OAuthStart.Open
        val stored = pending.stored[OAuthProvider.SPOTIFY]

        assertNotNull(stored)
        assertEquals(spotifyConfig.redirectUri, stored!!.redirectUri)
        assertTrue(stored.codeVerifier.length >= 43)
        assertNull(stored.claimSecret)
        assertTrue(start.url.contains("code_challenge=${Pkce.challenge(stored.codeVerifier)}"))
        assertTrue(start.url.contains("state=${stored.state}"))
        assertEquals(OAuthProvider.SPOTIFY, session.pending())
    }

    @Test
    fun `begin relays Google and keeps the claim secret on the device`() {
        val session = session()
        val start = session.begin(OAuthProvider.GOOGLE) as OAuthStart.Open
        val stored = pending.stored[OAuthProvider.GOOGLE]!!

        assertEquals("", stored.codeVerifier)
        assertNotNull(stored.claimSecret)
        // The URL carries the challenge for that secret and never the secret.
        assertTrue(start.url.contains("claim_challenge=${Pkce.challenge(stored.claimSecret!!)}"))
        assertTrue(!start.url.contains(stored.claimSecret!!))
        assertTrue(start.url.contains("provider=google"))
    }

    @Test
    fun `begin refuses a build with no client id`() {
        val start = session(configured = { false }).begin(OAuthProvider.GOOGLE)
        assertEquals(
            OAuthStart.Unavailable(OAuthProvider.GOOGLE, OAuthFailureReason.NOT_CONFIGURED),
            start,
        )
        assertTrue(pending.stored.isEmpty())
    }

    @Test
    fun `begin refuses when the keystore cannot hold the verifier`() {
        pending.failWrite = true
        assertEquals(
            OAuthStart.Unavailable(OAuthProvider.SPOTIFY, OAuthFailureReason.SECURE_STORAGE),
            session().begin(OAuthProvider.SPOTIFY),
        )
    }

    // ---- coming back ----

    @Test
    fun `complete exchanges the code with the stored verifier`() = runBlocking {
        val session = session()
        session.begin(OAuthProvider.SPOTIFY)
        val stored = pending.stored[OAuthProvider.SPOTIFY]!!

        val outcome = session.complete(redirectUriFor(OAuthProvider.SPOTIFY, stored.state))

        assertEquals(OAuthOutcome.Connected(OAuthProvider.SPOTIFY, null), outcome)
        assertEquals("the-code", gateway.exchangedCode)
        assertEquals(stored.codeVerifier, gateway.exchangedVerifier)
        assertEquals("access-spotify", tokens.stored[OAuthProvider.SPOTIFY]!!.accessToken)
        assertTrue("the request is single use", pending.stored.isEmpty())
    }

    @Test
    fun `complete redeems the relayed code with the claim secret`() = runBlocking {
        gateway.accountLabel = "listener@example.com"
        val session = session()
        session.begin(OAuthProvider.GOOGLE)
        val stored = pending.stored[OAuthProvider.GOOGLE]!!

        val outcome = session.complete(redirectUriFor(OAuthProvider.GOOGLE, stored.state, code = "one-time"))

        assertEquals(OAuthOutcome.Connected(OAuthProvider.GOOGLE, "listener@example.com"), outcome)
        assertEquals("one-time", gateway.claimedCode)
        assertEquals(stored.claimSecret, gateway.claimedSecret)
        assertEquals(0, gateway.exchangeCount)
        assertTrue(pending.stored.isEmpty())
    }

    @Test
    fun `a mismatched state is refused and the real request survives`() = runBlocking {
        val session = session()
        session.begin(OAuthProvider.SPOTIFY)

        val outcome = session.complete(redirectUriFor(OAuthProvider.SPOTIFY, state = "not-the-state"))

        assertEquals(OAuthOutcome.Failed(OAuthProvider.SPOTIFY, OAuthFailureReason.STATE_MISMATCH), outcome)
        assertNull(gateway.exchangedCode)
        assertNotNull("a forged link must not cancel the sign-in", pending.stored[OAuthProvider.SPOTIFY])
    }

    @Test
    fun `a request older than ten minutes is dead`() = runBlocking {
        val session = session()
        session.begin(OAuthProvider.SPOTIFY)
        val stored = pending.stored[OAuthProvider.SPOTIFY]!!
        now += PendingAuthorization.LIFETIME_MS + 1

        val outcome = session.complete(redirectUriFor(OAuthProvider.SPOTIFY, stored.state))

        assertEquals(OAuthOutcome.Failed(OAuthProvider.SPOTIFY, OAuthFailureReason.EXPIRED), outcome)
        assertTrue(pending.stored.isEmpty())
        assertNull(gateway.exchangedCode)
    }

    @Test
    fun `the same link twice connects once`() = runBlocking {
        val session = session()
        session.begin(OAuthProvider.SPOTIFY)
        val uri = redirectUriFor(OAuthProvider.SPOTIFY, pending.stored[OAuthProvider.SPOTIFY]!!.state)

        assertTrue(session.complete(uri) is OAuthOutcome.Connected)
        assertEquals(
            OAuthOutcome.Failed(OAuthProvider.SPOTIFY, OAuthFailureReason.NO_PENDING_REQUEST),
            session.complete(uri),
        )
        assertEquals(1, gateway.exchangeCount)
    }

    @Test
    fun `a response with no request behind it is refused`() = runBlocking {
        val session = session()
        assertEquals(
            OAuthOutcome.Failed(OAuthProvider.GOOGLE, OAuthFailureReason.NO_PENDING_REQUEST),
            session.complete(redirectUriFor(OAuthProvider.GOOGLE, "whatever")),
        )
    }

    @Test
    fun `closing the consent screen is a cancel and not an error`() = runBlocking {
        val session = session()
        session.begin(OAuthProvider.SPOTIFY)
        val state = pending.stored[OAuthProvider.SPOTIFY]!!.state

        assertEquals(
            OAuthOutcome.Cancelled(OAuthProvider.SPOTIFY),
            session.complete("traspotify://auth/spotify?error=access_denied&state=$state"),
        )
        assertTrue(pending.stored.isEmpty())
        assertNull(gateway.exchangedCode)
    }

    @Test
    fun `a refusal from the provider keeps its error code for the report`() = runBlocking {
        val session = session()
        session.begin(OAuthProvider.GOOGLE)
        val state = pending.stored[OAuthProvider.GOOGLE]!!.state

        val outcome = session.complete("traspotify://auth/google?error=server_error&state=$state") as OAuthOutcome.Failed
        assertEquals(OAuthFailureReason.PROVIDER_REJECTED, outcome.reason)
        assertEquals("server_error", outcome.detail)
    }

    @Test
    fun `a refusal that names the wrong state leaves the real request alone`() = runBlocking {
        // Same rule as the code path above: only a return leg that quotes this
        // app's `state` may end the request. A forged `error=` parameter is a
        // way to cancel somebody's sign-in, so it must not clear the pending
        // authorisation - it is reported as the mismatch it is.
        val session = session()
        session.begin(OAuthProvider.GOOGLE)

        val outcome = session.complete("traspotify://auth/google?error=server_error&state=not-the-state")

        assertEquals(
            OAuthOutcome.Failed(OAuthProvider.GOOGLE, OAuthFailureReason.STATE_MISMATCH, "server_error"),
            outcome,
        )
        assertNotNull("a forged refusal must not cancel the sign-in", pending.stored[OAuthProvider.GOOGLE])
    }

    @Test
    fun `a party invite is not an auth return`() = runBlocking {
        assertEquals(OAuthOutcome.Ignored, session().complete("traspotify://party/A1B2C3"))
        assertEquals(OAuthOutcome.Ignored, session().complete(null))
    }

    @Test
    fun `a failed exchange is reported and the spent request is dropped`() = runBlocking {
        val session = session()
        session.begin(OAuthProvider.SPOTIFY)
        val stored = pending.stored[OAuthProvider.SPOTIFY]!!
        gateway.exchangeFailure = OAuthException(OAuthFailureReason.PROVIDER_REJECTED, "invalid_grant")

        val outcome = session.complete(redirectUriFor(OAuthProvider.SPOTIFY, stored.state))

        assertEquals(
            OAuthOutcome.Failed(OAuthProvider.SPOTIFY, OAuthFailureReason.PROVIDER_REJECTED, "invalid_grant"),
            outcome,
        )
        assertTrue(pending.stored.isEmpty())
        assertNull(tokens.stored[OAuthProvider.SPOTIFY])
    }

    @Test
    fun `tokens that cannot be stored are handed back to the provider`() = runBlocking {
        val session = session()
        tokens.failWrite = true
        session.begin(OAuthProvider.GOOGLE)
        val stored = pending.stored[OAuthProvider.GOOGLE]!!

        val outcome = session.complete(redirectUriFor(OAuthProvider.GOOGLE, stored.state))

        assertEquals(
            OAuthOutcome.Failed(OAuthProvider.GOOGLE, OAuthFailureReason.SECURE_STORAGE, "encrypted storage unavailable"),
            outcome,
        )
        assertEquals(listOf(OAuthProvider.GOOGLE), gateway.revoked)
    }

    // ---- refresh and logout ----

    @Test
    fun `a token inside its last minute is renewed before use`() = runBlocking {
        val session = session()
        tokens.stored[OAuthProvider.SPOTIFY] = OAuthTokens(
            provider = "spotify",
            accessToken = "old",
            refreshToken = "refresh-spotify",
            expiresAtMs = now + 30_000,
        )

        assertEquals("renewed-access", session.accessToken(OAuthProvider.SPOTIFY))
        assertEquals("refresh-spotify", gateway.refreshedWith)
        assertEquals("renewed-access", tokens.stored[OAuthProvider.SPOTIFY]!!.accessToken)
        assertEquals("refresh-spotify", tokens.stored[OAuthProvider.SPOTIFY]!!.refreshToken)
    }

    @Test
    fun `a fresh token is used without a round trip`() = runBlocking {
        val session = session()
        tokens.stored[OAuthProvider.SPOTIFY] = OAuthTokens(
            provider = "spotify",
            accessToken = "still-good",
            refreshToken = "refresh-spotify",
            expiresAtMs = now + 600_000,
        )

        assertEquals("still-good", session.accessToken(OAuthProvider.SPOTIFY))
        assertNull(gateway.refreshedWith)
    }

    @Test
    fun `revoked-at-the-provider tokens are dropped instead of retried`() = runBlocking {
        val session = session()
        tokens.stored[OAuthProvider.GOOGLE] = OAuthTokens(
            provider = "google",
            accessToken = "old",
            refreshToken = "revoked",
            expiresAtMs = now - 1,
        )
        gateway.refreshFailure = OAuthException(OAuthFailureReason.PROVIDER_REJECTED, "invalid_grant")

        assertNull(session.accessToken(OAuthProvider.GOOGLE))
        assertNull(tokens.stored[OAuthProvider.GOOGLE])
    }

    @Test
    fun `a network failure keeps the tokens for the next attempt`() = runBlocking {
        val session = session()
        tokens.stored[OAuthProvider.GOOGLE] = OAuthTokens(
            provider = "google",
            accessToken = "old",
            refreshToken = "refresh-google",
            expiresAtMs = now - 1,
        )
        gateway.refreshFailure = OAuthException(OAuthFailureReason.NETWORK, "timeout")

        assertNull(session.accessToken(OAuthProvider.GOOGLE))
        assertNotNull("a flaky network is not a revoked grant", tokens.stored[OAuthProvider.GOOGLE])
    }

    @Test
    fun `disconnect revokes then forgets`() = runBlocking {
        val session = session()
        tokens.stored[OAuthProvider.GOOGLE] = OAuthTokens(provider = "google", accessToken = "a", refreshToken = "r")
        pending.stored[OAuthProvider.GOOGLE] = PendingAuthorization(
            provider = "google",
            state = "s",
            redirectUri = googleConfig.redirectUri,
            createdAtMs = now,
        )

        session.disconnect(OAuthProvider.GOOGLE)

        assertEquals(listOf(OAuthProvider.GOOGLE), gateway.revoked)
        assertNull(tokens.stored[OAuthProvider.GOOGLE])
        assertTrue(pending.stored.isEmpty())
    }
}
