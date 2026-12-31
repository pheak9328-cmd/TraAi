package com.music.traspotify.auth.oauth

/**
 * The two URLs an authorization request can start from.
 *
 * Both are built here rather than inline at the call site so the exact
 * parameter set can be asserted in a unit test — `code_challenge_method`,
 * `response_type=code`, and the absence of anything secret are properties a
 * reviewer should be able to read off a test, not off a string concatenation
 * buried in a composable.
 */
object OAuthRequests {

    /**
     * The provider's own authorization endpoint, for a public client.
     *
     * `response_type=code` and nothing else: no implicit flow, no token in the
     * URL, no client secret (there is no such thing for this client).
     */
    fun authorizeUrl(
        config: OAuthProviderConfig.Direct,
        state: String,
        codeChallenge: String,
    ): String {
        val params = linkedMapOf(
            "client_id" to config.clientId,
            "response_type" to "code",
            "redirect_uri" to config.redirectUri,
            "scope" to config.scopes.joinToString(" "),
            "state" to state,
            "code_challenge_method" to "S256",
            "code_challenge" to codeChallenge,
        )
        config.extraAuthorizeParams.forEach { (key, value) -> params.putIfAbsent(key, value) }
        return config.authorizeEndpoint + "?" + encode(params)
    }

    /**
     * The web backend's start page, for a provider whose secret cannot live in
     * the APK.
     *
     * The app contributes a `state` of its own and the *challenge* for a claim
     * secret it keeps — never the secret itself, which only leaves the device
     * once, in the POST body that redeems the one-time code. [appRedirect] is
     * sent so the backend does not have to guess this build's deep link, and is
     * validated server-side against `traspotify://auth/`.
     */
    fun relayStartUrl(
        config: OAuthProviderConfig.Relay,
        state: String,
        claimChallenge: String,
        appRedirect: String,
    ): String = config.startUrl + "?" + encode(
        linkedMapOf(
            "provider" to config.provider.id,
            "state" to state,
            "claim_challenge" to claimChallenge,
            "app_redirect" to appRedirect,
            "client" to "android",
        ),
    )

    internal fun encode(params: Map<String, String>): String =
        params.entries.joinToString("&") { (key, value) -> "${percent(key)}=${percent(value)}" }

    /**
     * RFC 3986 percent-encoding.
     *
     * Not `URLEncoder`: it encodes a space as `+`, which is right for a form
     * body and wrong for a query string — Google and Spotify both read the
     * scope list back literally, and `+` there becomes part of a scope name.
     */
    internal fun percent(value: String): String {
        val out = StringBuilder(value.length)
        for (byte in value.toByteArray(Charsets.UTF_8)) {
            val char = byte.toInt() and 0xFF
            if (
                char in 'A'.code..'Z'.code || char in 'a'.code..'z'.code ||
                char in '0'.code..'9'.code || char == '-'.code || char == '.'.code ||
                char == '_'.code || char == '~'.code
            ) {
                out.append(char.toChar())
            } else {
                out.append('%').append(HEX[char shr 4]).append(HEX[char and 0x0F])
            }
        }
        return out.toString()
    }

    private const val HEX = "0123456789ABCDEF"
}
