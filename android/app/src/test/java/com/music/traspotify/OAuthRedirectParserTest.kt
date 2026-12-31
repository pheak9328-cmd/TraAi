package com.music.traspotify

import com.music.traspotify.auth.oauth.AuthRedirect
import com.music.traspotify.auth.oauth.OAuthProvider
import com.music.traspotify.auth.oauth.OAuthRedirectParser
import com.music.traspotify.auth.oauth.RedirectProblem
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Every branch here is a security decision rather than a formatting one: what
 * the app is willing to act on when a browser, another app, or a log line hands
 * it a URI.
 */
class OAuthRedirectParserTest {

    @Test
    fun `reads the code and state of a Spotify return`() {
        val parsed = OAuthRedirectParser.parse("traspotify://auth/spotify?code=AQD123&state=xyz")
        assertEquals(
            AuthRedirect.Code(OAuthProvider.SPOTIFY, "AQD123", "xyz"),
            parsed,
        )
    }

    @Test
    fun `reads the one-time code of a relayed Google return`() {
        val parsed = OAuthRedirectParser.parse(
            "traspotify://auth/google?code=one.time.code&state=abc",
        )
        assertEquals(AuthRedirect.Code(OAuthProvider.GOOGLE, "one.time.code", "abc"), parsed)
    }

    @Test
    fun `percent-decoding happens before the values are compared`() {
        val parsed = OAuthRedirectParser.parse("traspotify://auth/google?code=a%2Bb&state=x%3Dy")
        assertEquals(AuthRedirect.Code(OAuthProvider.GOOGLE, "a+b", "x=y"), parsed)
    }

    @Test
    fun `access_denied is a cancel rather than an error`() {
        val parsed = OAuthRedirectParser.parse(
            "traspotify://auth/spotify?error=access_denied&state=xyz",
        )
        assertTrue(parsed is AuthRedirect.Denied)
        assertTrue((parsed as AuthRedirect.Denied).isUserCancel)
        assertEquals(OAuthProvider.SPOTIFY, parsed.provider)
    }

    @Test
    fun `a provider error keeps its description for the report`() {
        val parsed = OAuthRedirectParser.parse(
            "traspotify://auth/google?error=invalid_request&error_description=Missing+scope&state=s",
        ) as AuthRedirect.Denied
        assertEquals("invalid_request", parsed.error)
        assertEquals("Missing scope", parsed.description)
    }

    @Test
    fun `an unknown provider is refused`() {
        val parsed = OAuthRedirectParser.parse("traspotify://auth/apple?code=1&state=2")
        assertEquals(
            AuthRedirect.Malformed(null, RedirectProblem.UNKNOWN_PROVIDER, "apple"),
            parsed,
        )
    }

    @Test
    fun `a response without state is refused`() {
        val parsed = OAuthRedirectParser.parse("traspotify://auth/google?code=1")
        assertEquals(OAuthProvider.GOOGLE, (parsed as AuthRedirect.Malformed).provider)
        assertEquals(RedirectProblem.MISSING_STATE, parsed.problem)
    }

    @Test
    fun `a response with neither code nor error is refused`() {
        val parsed = OAuthRedirectParser.parse("traspotify://auth/google?state=x")
        assertEquals(RedirectProblem.MISSING_CODE, (parsed as AuthRedirect.Malformed).problem)
    }

    @Test
    fun `a token in the query is refused rather than stored`() {
        val parsed = OAuthRedirectParser.parse(
            "traspotify://auth/spotify?access_token=live-token&state=x",
        )
        assertEquals(RedirectProblem.TOKENS_IN_URL, (parsed as AuthRedirect.Malformed).problem)
        assertEquals(OAuthProvider.SPOTIFY, parsed.provider)
    }

    @Test
    fun `an implicit-flow fragment is refused`() {
        val parsed = OAuthRedirectParser.parse(
            "traspotify://auth/spotify?state=x#access_token=live-token&token_type=Bearer",
        )
        assertEquals(RedirectProblem.TOKENS_IN_URL, (parsed as AuthRedirect.Malformed).problem)
    }

    @Test
    fun `a repeated parameter cannot smuggle a second code past the first`() {
        val parsed = OAuthRedirectParser.parse(
            "traspotify://auth/google?code=first&code=second&state=x",
        )
        assertEquals("first", (parsed as AuthRedirect.Code).code)
    }

    @Test
    fun `other deep links are left alone`() {
        assertEquals(
            AuthRedirect.NotAnAuthLink,
            OAuthRedirectParser.parse("traspotify://party/A1B2C3?server=https%3A%2F%2Fexample.com"),
        )
        assertEquals(
            AuthRedirect.NotAnAuthLink,
            OAuthRedirectParser.parse("https://bitchord.kushagrasingh.in/invite/A1B2C3"),
        )
        assertEquals(AuthRedirect.NotAnAuthLink, OAuthRedirectParser.parse(""))
        // Ours, but with no provider in the path: refused rather than ignored,
        // because the caller has a pending request it should hear about.
        assertEquals(
            RedirectProblem.UNKNOWN_PROVIDER,
            (OAuthRedirectParser.parse("traspotify://auth") as AuthRedirect.Malformed).problem,
        )
        assertEquals(AuthRedirect.NotAnAuthLink, OAuthRedirectParser.parse(null))
    }

    @Test
    fun `a non-URI is malformed rather than ignored`() {
        val parsed = OAuthRedirectParser.parse("traspotify://auth/goog le?code=1&state=2")
        assertEquals(RedirectProblem.MALFORMED, (parsed as AuthRedirect.Malformed).problem)
        assertNull(parsed.provider)
    }
}
