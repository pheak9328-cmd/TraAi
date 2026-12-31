package com.music.traspotify.auth.oauth

import com.music.traspotify.data.DebugLog as Log
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.security.SecureRandom

/** What the sign-in row should do with the answer to `begin`. */
sealed interface OAuthStart {

    /** Open [url] in a browser the listener can see the address bar of. */
    data class Open(val provider: OAuthProvider, val url: String) : OAuthStart

    /**
     * Nothing was opened, and why — a build with no client id, or a device
     * whose Keystore cannot hold the PKCE verifier. Said out loud rather than
     * opening a page that can only end in `invalid_client`.
     */
    data class Unavailable(val provider: OAuthProvider, val reason: OAuthFailureReason) : OAuthStart
}

/** The end of a return leg: something to show, or nothing to do. */
sealed interface OAuthOutcome {

    data class Connected(val provider: OAuthProvider, val account: String?) : OAuthOutcome

    /** The listener closed the consent screen or pressed Cancel. Not an error. */
    data class Cancelled(val provider: OAuthProvider) : OAuthOutcome

    data class Failed(
        val provider: OAuthProvider?,
        val reason: OAuthFailureReason,
        val detail: String? = null,
    ) : OAuthOutcome

    /** A deep link for something else entirely. */
    data object Ignored : OAuthOutcome
}

/**
 * The rules of the flow, with every one of them in one file.
 *
 * Deliberately spared any Android type: the Activity only hands it the intent's
 * URI string and asks for a browser to be opened, so state validation, expiry,
 * replay, refresh and logout are all reachable from JVM tests — which is where
 * this belongs, because each of those is a security rule rather than a UI
 * detail.
 *
 * The pieces it owns:
 *
 * - **state**: generated per attempt, compared in constant time, and a response
 *   that does not match is refused *without* consuming the pending request, so
 *   a stray or forged link cannot cancel a real sign-in;
 * - **expiry**: a request older than ten minutes is dead, so a link recovered
 *   from a log tomorrow does nothing;
 * - **replay**: the pending request is cleared the moment it is redeemed, so
 *   the same deep link twice connects once;
 * - **process death**: the pending request lives in the encrypted store, not in
 *   memory, so a kill while Chrome is in front does not lose the return leg;
 * - **refresh**: a token inside its last minute is renewed before use, and a
 *   provider that answers `invalid_grant` (revoked at the provider's own site)
 *   has its local tokens dropped instead of being retried forever.
 */
class OAuthSession(
    private val configFor: (OAuthProvider) -> OAuthProviderConfig = OAuthConfigs::forProvider,
    private val configured: (OAuthProviderConfig) -> Boolean = OAuthConfigs::isConfigured,
    private val pendingStore: PendingAuthorizationStore,
    private val tokenStore: OAuthTokenStore,
    private val gateway: OAuthGateway,
    private val nowMs: () -> Long = System::currentTimeMillis,
    private val random: SecureRandom = SecureRandom(),
    private val pendingLifetimeMs: Long = PendingAuthorization.LIFETIME_MS,
) {

    /** One authorization at a time across the whole app: two browsers is two `state`s to reconcile. */
    private val mutex = Mutex()

    /** Starts a sign-in, persisting what the return leg will need before any browser opens. */
    fun begin(provider: OAuthProvider): OAuthStart {
        val config = configFor(provider)
        if (!configured(config)) {
            return OAuthStart.Unavailable(provider, OAuthFailureReason.NOT_CONFIGURED)
        }
        val state = Pkce.token(random)
        val now = nowMs()

        val (pending, url) = when (config) {
            is OAuthProviderConfig.Direct -> {
                val verifier = Pkce.verifier(random)
                PendingAuthorization(
                    provider = provider.id,
                    state = state,
                    codeVerifier = verifier,
                    redirectUri = config.redirectUri,
                    claimSecret = null,
                    createdAtMs = now,
                ) to OAuthRequests.authorizeUrl(config, state, Pkce.challenge(verifier))
            }

            is OAuthProviderConfig.Relay -> {
                val claimSecret = Pkce.token(random)
                PendingAuthorization(
                    provider = provider.id,
                    state = state,
                    codeVerifier = "",
                    redirectUri = config.redirectUri,
                    claimSecret = claimSecret,
                    createdAtMs = now,
                ) to OAuthRequests.relayStartUrl(
                    config = config,
                    state = state,
                    claimChallenge = Pkce.challenge(claimSecret),
                    appRedirect = OAuthLinks.appRedirectUri(provider),
                )
            }
        }

        return try {
            pendingStore.write(pending)
            OAuthStart.Open(provider, url)
        } catch (e: OAuthStorageUnavailable) {
            Log.w(TAG, "cannot start ${provider.id} sign-in: ${e.message}")
            OAuthStart.Unavailable(provider, OAuthFailureReason.SECURE_STORAGE)
        }
    }

    /** The provider a browser is currently out for, if any. */
    fun pending(): OAuthProvider? =
        OAuthProvider.entries.firstOrNull { runCatching { pendingStore.read(it) }.getOrNull() != null }

    /**
     * Completes a return leg from the intent's URI string.
     *
     * Safe to call for *every* deep link the Activity receives: anything that is
     * not `traspotify://auth/...` is [OAuthOutcome.Ignored], which is what keeps
     * Listen Together invites on their existing path.
     */
    suspend fun complete(uri: String?): OAuthOutcome = when (val parsed = OAuthRedirectParser.parse(uri)) {
        is AuthRedirect.NotAnAuthLink -> OAuthOutcome.Ignored
        is AuthRedirect.Malformed -> OAuthOutcome.Failed(
            provider = parsed.provider,
            reason = parsed.problem.toReason(),
            detail = parsed.detail,
        )
        is AuthRedirect.Denied -> deny(parsed)
        is AuthRedirect.Code -> redeem(parsed)
    }

    /** The token to make a request with, refreshed first if it is about to expire. */
    suspend fun accessToken(provider: OAuthProvider, forceRefresh: Boolean = false): String? = mutex.withLock {
        val stored = runCatching { tokenStore.read(provider) }.getOrNull() ?: return@withLock null
        if (!forceRefresh && stored.isFresh(nowMs())) return@withLock stored.accessToken

        val refreshToken = stored.refreshToken
        if (refreshToken.isNullOrBlank()) return@withLock null

        val config = configFor(provider)
        try {
            val renewed = when (config) {
                is OAuthProviderConfig.Direct -> gateway.refreshDirect(config, refreshToken)
                is OAuthProviderConfig.Relay -> gateway.refreshRelay(config, refreshToken)
            }
            val merged = renewed.copy(
                account = renewed.account ?: stored.account,
                scope = renewed.scope ?: stored.scope,
            )
            tokenStore.write(merged)
            merged.accessToken
        } catch (e: OAuthException) {
            if (e.reason == OAuthFailureReason.PROVIDER_REJECTED) {
                // `invalid_grant`, or a grant the listener removed at the
                // provider's own site: the stored tokens are dead weight, and
                // keeping them would have the app retry on every request.
                Log.w(TAG, "${provider.id} refresh was refused; dropping tokens: ${e.detail}")
                runCatching { tokenStore.clear(provider) }
            } else {
                Log.w(TAG, "${provider.id} refresh failed: ${e.reason} ${e.detail}")
            }
            null
        } catch (e: OAuthStorageUnavailable) {
            Log.w(TAG, "cannot store renewed ${provider.id} tokens: ${e.message}")
            null
        }
    }

    /** Ends the grant as far as this app can, then forgets the tokens. */
    suspend fun disconnect(provider: OAuthProvider) = mutex.withLock {
        val stored = runCatching { tokenStore.read(provider) }.getOrNull()
        if (stored != null) runCatching { gateway.revoke(provider, stored) }
        runCatching { tokenStore.clear(provider) }
        runCatching { pendingStore.clear(provider) }
    }

    fun tokens(provider: OAuthProvider): OAuthTokens? =
        runCatching { tokenStore.read(provider) }.getOrNull()

    fun isConnected(provider: OAuthProvider): Boolean = tokens(provider) != null

    // ---- return legs ----

    private suspend fun deny(denied: AuthRedirect.Denied): OAuthOutcome {
        val pending = runCatching { pendingStore.read(denied.provider) }.getOrNull()
            ?: return OAuthOutcome.Failed(denied.provider, OAuthFailureReason.NO_PENDING_REQUEST, denied.error)

        // A denial that names the wrong `state` did not come from this app's
        // request; leave the real one running and say so.
        if (denied.state != null && !Pkce.matches(pending.state, denied.state)) {
            return OAuthOutcome.Failed(denied.provider, OAuthFailureReason.STATE_MISMATCH, denied.error)
        }
        runCatching { pendingStore.clear(denied.provider) }
        return if (denied.isUserCancel) {
            OAuthOutcome.Cancelled(denied.provider)
        } else {
            OAuthOutcome.Failed(denied.provider, OAuthFailureReason.PROVIDER_REJECTED, denied.describe())
        }
    }

    private suspend fun redeem(code: AuthRedirect.Code): OAuthOutcome = mutex.withLock {
        val provider = code.provider
        val pending = runCatching { pendingStore.read(provider) }.getOrNull()
            ?: return@withLock OAuthOutcome.Failed(provider, OAuthFailureReason.NO_PENDING_REQUEST)

        if (pending.isExpired(nowMs(), pendingLifetimeMs)) {
            runCatching { pendingStore.clear(provider) }
            return@withLock OAuthOutcome.Failed(provider, OAuthFailureReason.EXPIRED)
        }
        if (!Pkce.matches(pending.state, code.state)) {
            return@withLock OAuthOutcome.Failed(provider, OAuthFailureReason.STATE_MISMATCH)
        }

        val config = configFor(provider)
        val tokens = try {
            when (config) {
                is OAuthProviderConfig.Direct -> gateway.exchangeCode(config, code.code, pending.codeVerifier)
                is OAuthProviderConfig.Relay -> {
                    val claimSecret = pending.claimSecret
                        ?: return@withLock OAuthOutcome.Failed(
                            provider,
                            OAuthFailureReason.MALFORMED_RESPONSE,
                            "relay request without a claim secret",
                        )
                    gateway.claim(config, code.code, claimSecret)
                }
            }
        } catch (e: OAuthException) {
            // The code is spent either way — a second attempt with the same one
            // is refused by the provider — so the pending request goes with it.
            runCatching { pendingStore.clear(provider) }
            return@withLock OAuthOutcome.Failed(provider, e.reason, e.detail)
        }

        // Single use: cleared before the token is stored, so a kill in between
        // costs a fresh sign-in rather than leaving a redeemable request behind.
        runCatching { pendingStore.clear(provider) }

        val account = tokens.account
            ?: runCatching { gateway.fetchAccount(provider, tokens.accessToken) }.getOrNull()
        val merged = tokens.copy(account = account)

        return@withLock try {
            tokenStore.write(merged)
            OAuthOutcome.Connected(provider, account)
        } catch (e: OAuthStorageUnavailable) {
            // Nothing was saved, so the grant is useless to this app: hand it
            // back rather than leave a live token in a browser's history.
            runCatching { gateway.revoke(provider, merged) }
            OAuthOutcome.Failed(provider, OAuthFailureReason.SECURE_STORAGE, e.message)
        }
    }

    private fun AuthRedirect.Denied.describe(): String =
        listOfNotNull(error, description).joinToString(": ")

    private fun RedirectProblem.toReason(): OAuthFailureReason = when (this) {
        RedirectProblem.UNKNOWN_PROVIDER -> OAuthFailureReason.MALFORMED_RESPONSE
        RedirectProblem.MISSING_STATE -> OAuthFailureReason.STATE_MISMATCH
        RedirectProblem.MISSING_CODE -> OAuthFailureReason.MALFORMED_RESPONSE
        RedirectProblem.TOKENS_IN_URL -> OAuthFailureReason.PROVIDER_REJECTED
        RedirectProblem.MALFORMED -> OAuthFailureReason.MALFORMED_RESPONSE
    }

    private companion object {
        const val TAG = "OAuthSession"
    }
}
