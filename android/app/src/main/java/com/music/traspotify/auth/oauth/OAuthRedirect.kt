package com.music.traspotify.auth.oauth

import java.net.URI
import java.net.URLDecoder

/** Why an authorization response was rejected before it reached the network. */
enum class RedirectProblem {
    /** `traspotify://auth/` with something other than a provider this build knows. */
    UNKNOWN_PROVIDER,

    /** No `state`: the response cannot be tied to a request this app started. */
    MISSING_STATE,

    /** Neither `code` nor `error` — nothing to act on. */
    MISSING_CODE,

    /**
     * A token was in the URL. Nothing here produces one — the app asks for
     * `response_type=code` — so it means the response was swapped for an
     * implicit-flow one, and it is refused rather than stored.
     */
    TOKENS_IN_URL,

    /** Not a parseable URI, or not `traspotify://auth/...` at all. */
    MALFORMED,
}

/** The parsed result of an incoming `traspotify://auth/{provider}` link. */
sealed interface AuthRedirect {

    /** The provider consented: [code] is an authorization code or, for a relayed provider, a one-time claim code. */
    data class Code(
        val provider: OAuthProvider,
        val code: String,
        val state: String,
    ) : AuthRedirect

    /** The provider said no, or something on their side failed. `access_denied` is a user cancel. */
    data class Denied(
        val provider: OAuthProvider,
        val error: String,
        val description: String?,
        val state: String?,
    ) : AuthRedirect {
        val isUserCancel: Boolean get() = error == "access_denied" || error == "access_denied_consent"
    }

    data class Malformed(
        val provider: OAuthProvider?,
        val problem: RedirectProblem,
        val detail: String? = null,
    ) : AuthRedirect

    /** A deep link for something else — a party invite, a YouTube Music link. Not ours to touch. */
    data object NotAnAuthLink : AuthRedirect
}

/**
 * Reads the browser's way back into the app.
 *
 * Pure `java.net.URI` and no Android types, for two reasons: the whole thing
 * runs under the JVM unit tests, where `android.net.Uri` is a throwing stub,
 * and validation is the part of the flow most worth testing exhaustively —
 * every branch here is a security decision, not a formatting one.
 *
 * Validation proper (state comparison, expiry, replay) is [OAuthSession]'s;
 * this only refuses what can never be right, and never looks at the network.
 */
object OAuthRedirectParser {

    fun parse(value: String?): AuthRedirect {
        if (value.isNullOrBlank()) return AuthRedirect.NotAnAuthLink
        val uri = runCatching { URI(value) }.getOrNull()
            ?: return AuthRedirect.Malformed(null, RedirectProblem.MALFORMED, value.take(64))

        if (!OAuthLinks.isAuthLink(uri.scheme, uri.host)) return AuthRedirect.NotAnAuthLink

        val provider = OAuthProvider.fromId(pathSegment(uri.path))
            ?: return AuthRedirect.Malformed(null, RedirectProblem.UNKNOWN_PROVIDER, pathSegment(uri.path))

        val query = parseQuery(uri.rawQuery)

        // Nothing in this flow is ever delivered in a fragment, and a token in
        // one is the signature of an implicit-flow response. Refuse before the
        // values are even looked at.
        if (query.keys.any { it in TOKEN_PARAMETERS } || (uri.rawFragment?.isNotEmpty() == true && containsToken(uri.rawFragment))) {
            return AuthRedirect.Malformed(provider, RedirectProblem.TOKENS_IN_URL)
        }

        val state = query["state"]
        val error = query["error"]
        val code = query["code"]

        if (error != null) {
            return AuthRedirect.Denied(
                provider = provider,
                error = error,
                description = query["error_description"],
                // A denial can arrive without state (an open redirect in the
                // provider's own page); the caller still has to match it to a
                // pending request before it says anything on screen.
                state = state,
            )
        }

        if (state.isNullOrBlank()) return AuthRedirect.Malformed(provider, RedirectProblem.MISSING_STATE)
        if (code.isNullOrBlank()) return AuthRedirect.Malformed(provider, RedirectProblem.MISSING_CODE)

        return AuthRedirect.Code(provider = provider, code = code, state = state)
    }

    /** First non-empty path segment: `/google` in `traspotify://auth/google`. */
    internal fun pathSegment(path: String?): String? =
        path?.trim('/')?.substringBefore('/')?.takeIf { it.isNotEmpty() }

    /**
     * Query parameters, percent-decoded, with the first occurrence of a
     * repeated key winning — providers do not repeat keys, and a duplicate
     * `code` is more likely an attempt to smuggle a second value past a
     * first-match check than a legitimate parameter.
     */
    internal fun parseQuery(rawQuery: String?): Map<String, String> {
        if (rawQuery.isNullOrEmpty()) return emptyMap()
        val out = LinkedHashMap<String, String>()
        for (pair in rawQuery.split('&')) {
            if (pair.isEmpty()) continue
            val name = decode(pair.substringBefore('='))
            val value = if (pair.contains('=')) decode(pair.substringAfter('=')) else ""
            if (name.isNotEmpty()) out.putIfAbsent(name, value)
        }
        return out
    }

    private fun decode(value: String): String =
        runCatching { URLDecoder.decode(value, "UTF-8") }.getOrDefault(value)

    private fun containsToken(fragment: String): Boolean =
        parseQuery(fragment).keys.any { it in TOKEN_PARAMETERS }

    private val TOKEN_PARAMETERS = setOf(
        "access_token",
        "refresh_token",
        "id_token",
        "token_type",
        "expires_in",
    )
}
