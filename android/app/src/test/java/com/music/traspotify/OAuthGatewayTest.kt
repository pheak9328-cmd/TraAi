package com.music.traspotify

import com.music.traspotify.auth.oauth.OAuthException
import com.music.traspotify.auth.oauth.OAuthFailureReason
import com.music.traspotify.auth.oauth.OAuthLinks
import com.music.traspotify.auth.oauth.OAuthProvider
import com.music.traspotify.auth.oauth.OAuthProviderConfig
import com.music.traspotify.auth.oauth.OAuthTokens
import com.music.traspotify.auth.oauth.OkHttpOAuthGateway
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/**
 * The HTTP half: exactly what goes on the wire, and what each kind of failure
 * from a token endpoint turns into.
 *
 * MockWebServer stands in for Spotify, Google and the project's relay, so a
 * test never touches a real account and never depends on one.
 */
class OAuthGatewayTest {

    private lateinit var server: MockWebServer

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
    }

    @After
    fun tearDown() {
        server.shutdown()
    }

    private val now = 1_000_000L

    private fun gateway() = OkHttpOAuthGateway(OkHttpClient(), nowMs = { now })

    private fun direct(tokenPath: String = "/api/token") = OAuthProviderConfig.Direct(
        provider = OAuthProvider.SPOTIFY,
        clientId = "client-id",
        authorizeEndpoint = server.url("/authorize").toString(),
        tokenEndpoint = server.url(tokenPath).toString(),
        redirectUri = OAuthLinks.appRedirectUri(OAuthProvider.SPOTIFY),
        scopes = listOf("user-read-email"),
    )

    private fun relay() = OAuthProviderConfig.Relay(OAuthProvider.GOOGLE, server.url("/").toString().trimEnd('/'))

    @Test
    fun `exchange sends a PKCE form and no secret`() = runBlocking {
        server.enqueue(
            MockResponse().setBody(
                """{"access_token":"at","refresh_token":"rt","expires_in":3600,"scope":"user-read-email","token_type":"Bearer"}""",
            ),
        )

        val tokens = gateway().exchangeCode(direct(), code = "the-code", codeVerifier = "the-verifier")
        val request = server.takeRequest()
        val body = request.body.readUtf8()

        assertEquals("/api/token", request.path)
        assertTrue(body.contains("grant_type=authorization_code"))
        assertTrue(body.contains("code=the-code"))
        assertTrue(body.contains("code_verifier=the-verifier"))
        assertTrue(body.contains("client_id=client-id"))
        assertTrue(body.contains("redirect_uri=traspotify%3A%2F%2Fauth%2Fspotify"))
        assertFalse("a public client has no secret to send", body.contains("client_secret"))
        assertNull("the token endpoint is not called with credentials", request.getHeader("Authorization"))

        assertEquals("at", tokens.accessToken)
        assertEquals("rt", tokens.refreshToken)
        assertEquals(now + 3_600_000, tokens.expiresAtMs)
        assertEquals("spotify", tokens.provider)
    }

    @Test
    fun `refresh keeps the stored refresh token when the response omits it`() = runBlocking {
        server.enqueue(MockResponse().setBody("""{"access_token":"at2","expires_in":60}"""))

        val tokens = gateway().refreshDirect(direct(), refreshToken = "kept-rt")
        val body = server.takeRequest().body.readUtf8()

        assertTrue(body.contains("grant_type=refresh_token"))
        assertTrue(body.contains("refresh_token=kept-rt"))
        assertEquals("kept-rt", tokens.refreshToken)
        assertEquals(now + 60_000, tokens.expiresAtMs)
    }

    @Test
    fun `a refused grant is a provider rejection with its error code`() = runBlocking {
        server.enqueue(
            MockResponse().setResponseCode(400)
                .setBody("""{"error":"invalid_grant","error_description":"Refresh token revoked"}"""),
        )

        val failure = runCatching { gateway().refreshDirect(direct(), "rt") }.exceptionOrNull()

        assertTrue(failure is OAuthException)
        assertEquals(OAuthFailureReason.PROVIDER_REJECTED, (failure as OAuthException).reason)
        assertTrue(failure.detail.orEmpty().contains("invalid_grant"))
    }

    @Test
    fun `an empty 2xx is a malformed response rather than a blank token`() = runBlocking {
        server.enqueue(MockResponse().setBody("""{"token_type":"Bearer"}"""))

        val failure = runCatching { gateway().exchangeCode(direct(), "c", "v") }.exceptionOrNull()

        assertEquals(OAuthFailureReason.MALFORMED_RESPONSE, (failure as OAuthException).reason)
    }

    @Test
    fun `an unreachable endpoint is a network failure`() = runBlocking {
        server.shutdown()

        val failure = runCatching { gateway().exchangeCode(direct(), "c", "v") }.exceptionOrNull()

        assertEquals(OAuthFailureReason.NETWORK, (failure as OAuthException).reason)
    }

    @Test
    fun `claim posts the one-time code and the claim secret as JSON`() = runBlocking {
        server.enqueue(
            MockResponse().setBody(
                """{"access_token":"google-at","refresh_token":"google-rt","expires_in":3599,"account":"listener@example.com"}""",
            ),
        )

        val tokens = gateway().claim(relay(), code = "one-time", claimSecret = "the-claim")
        val request = server.takeRequest()
        val body = request.body.readUtf8()

        assertEquals("/api/auth/claim", request.path)
        assertEquals("POST", request.method)
        assertTrue(request.getHeader("Content-Type").orEmpty().startsWith("application/json"))
        assertTrue(body.contains("\"provider\":\"google\""))
        assertTrue(body.contains("\"code\":\"one-time\""))
        assertTrue(body.contains("\"claim\":\"the-claim\""))
        assertEquals("listener@example.com", tokens.account)
        assertEquals("google-at", tokens.accessToken)
    }

    @Test
    fun `a relay refusal is reported with the message it sent`() = runBlocking {
        server.enqueue(
            MockResponse().setResponseCode(410).setBody("""{"error":"code_expired","message":"code expired"}"""),
        )

        val failure = runCatching { gateway().claim(relay(), "c", "s") }.exceptionOrNull()

        assertEquals(OAuthFailureReason.PROVIDER_REJECTED, (failure as OAuthException).reason)
        assertTrue(failure.detail.orEmpty().contains("code_expired"))
    }

    @Test
    fun `Google's account label comes from the relay rather than a second call`() = runBlocking {
        // Nothing here may call out to Google: the relay already names the
        // account in the claim response, and a profile fetch would be a second
        // round trip for a string that is already known.
        assertNull(gateway().fetchAccount(OAuthProvider.GOOGLE, "google-at"))
        assertEquals(0, server.requestCount)
    }

    @Test
    fun `Spotify disconnect does not call a revoke endpoint that does not exist`() = runBlocking {
        gateway().revoke(
            OAuthProvider.SPOTIFY,
            OAuthTokens(provider = "spotify", accessToken = "at", refreshToken = "rt"),
        )
        assertEquals(0, server.requestCount)
    }

    @Test
    fun `a token expiry timestamp is computed from the gateway's clock`() {
        val tokens = OAuthTokens(provider = "spotify", accessToken = "at", expiresAtMs = now + 59_000)
        assertFalse(tokens.isFresh(now))
        assertTrue(tokens.isFresh(now, skewMs = 0))
    }
}
