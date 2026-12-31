package com.music.traspotify.auth.oauth

import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.core.net.toUri
import com.music.traspotify.data.DebugLog as Log
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * The process-wide sign-in session, and the deep link handover from the
 * Activity to Compose.
 *
 * One session for the app because the encrypted stores and the Keystore are
 * per process anyway — a second instance would be a second view of the same
 * tokens — and because the return leg can arrive at any Activity instance:
 * after a process death, `MainActivity.onCreate` sees the intent, after a warm
 * return, `onNewIntent` does. Both funnel through [OAuthDeepLink].
 *
 * The outcome of a return leg is published here rather than returned to the
 * screen that started it, because there may be no such screen any more: the
 * listener can be on the Now Playing screen when the browser closes.
 */
object OAuthHost {

    @Volatile
    private var session: OAuthSession? = null

    private val _outcome = MutableStateFlow<OAuthOutcome?>(null)

    /** The last completed return leg, for whichever screen is on top to report. */
    val outcome: StateFlow<OAuthOutcome?> = _outcome.asStateFlow()

    private val _revision = MutableStateFlow(0)

    /** Bumped whenever stored tokens change, so a settings row can re-read them. */
    val revision: StateFlow<Int> = _revision.asStateFlow()

    /** Called once from the Application, before any screen can ask to sign in. */
    fun init(context: Context) {
        if (session != null) return
        val app = context.applicationContext
        session = OAuthSession(
            pendingStore = SecurePendingAuthorizationStore(app),
            tokenStore = SecureOAuthTokenStore(app),
            gateway = OkHttpOAuthGateway(),
        )
    }

    /** Null only if a screen somehow ran before [init]; callers degrade rather than crash. */
    fun session(): OAuthSession? = session

    fun begin(provider: OAuthProvider): OAuthStart =
        session?.begin(provider) ?: OAuthStart.Unavailable(provider, OAuthFailureReason.SECURE_STORAGE)

    /**
     * Finishes a return leg and publishes what happened.
     *
     * Serialized by the session's own mutex; a second delivery of the same link
     * finds the pending request gone and reports it, which is the correct
     * answer to a replay.
     */
    suspend fun complete(uri: String?): OAuthOutcome {
        val active = session ?: return OAuthOutcome.Failed(null, OAuthFailureReason.SECURE_STORAGE)
        val outcome = active.complete(uri)
        Log.d(TAG, "return leg: $outcome")
        _outcome.value = outcome
        if (outcome is OAuthOutcome.Connected) _revision.value++
        return outcome
    }

    fun clearOutcome() {
        _outcome.value = null
    }

    suspend fun disconnect(provider: OAuthProvider) {
        session?.disconnect(provider)
        _revision.value++
    }

    /**
     * The token to make a request with. Deliberately does not bump [revision]:
     * a refresh changes the token, not the *connection*, and every caller of
     * this would otherwise recompose the settings row that reads it.
     */
    suspend fun accessToken(provider: OAuthProvider, forceRefresh: Boolean = false): String? =
        session?.accessToken(provider, forceRefresh)

    fun tokens(provider: OAuthProvider): OAuthTokens? = session?.tokens(provider)

    fun isConnected(provider: OAuthProvider): Boolean = tokens(provider) != null

    fun isConfigured(provider: OAuthProvider): Boolean = OAuthConfigs.isConfigured(provider)

    private const val TAG = "OAuthHost"
}

/**
 * A `traspotify://auth/...` link that arrived before Compose was there to act
 * on it — the same shape as [com.music.traspotify.data.listentogether.JamInviteLink],
 * for the same reason: `onCreate`/`onNewIntent` run before a screen exists.
 *
 * Only the raw URI is carried. Nothing is parsed, exchanged or claimed here;
 * that is [OAuthSession]'s job, and keeping it out of the Activity is what
 * makes the return leg testable.
 */
object OAuthDeepLink {

    private const val EXTRA_CONSUMED = "traspotify.oauthReturnConsumed"

    private val _pending = MutableStateFlow<String?>(null)

    /** The URI of the return leg waiting to be completed. */
    val pending: StateFlow<String?> = _pending.asStateFlow()

    /**
     * Takes a return leg out of [intent] if it is one.
     *
     * Returns false for every other deep link, so the caller's existing
     * `PlayerDeepLink`/`JamInviteLink`/`MusicLink` handling is untouched — and
     * the flag written back onto the intent is what stops the same link being
     * handled twice when `onCreate` and a re-delivered intent both see it.
     */
    fun consume(intent: Intent?): Boolean {
        if (intent == null || intent.action != Intent.ACTION_VIEW) return false
        if (intent.getBooleanExtra(EXTRA_CONSUMED, false)) return false
        val data = intent.dataString ?: return false
        if (OAuthRedirectParser.parse(data) is AuthRedirect.NotAnAuthLink) return false
        intent.putExtra(EXTRA_CONSUMED, true)
        _pending.value = data
        return true
    }

    /** The screen has taken it; the next link starts clean. */
    fun handled() {
        _pending.value = null
    }
}

/**
 * Opens the consent screen in a browser the listener can see.
 *
 * A Custom Tab, not an embedded WebView: Google blocks OAuth in an embedded
 * WebView outright, Spotify's guidance says the same, and both are right — a
 * page rendered inside the app can be shown a login form the app itself drew.
 * The tab shares Chrome's cookies and shows its address bar, so the listener can
 * see that it really is accounts.google.com.
 *
 * Built with the support library's documented intent extras rather than
 * `androidx.browser`: the whole protocol is a few extras, and the app does not
 * need a new dependency to send them.
 */
object OAuthBrowser {

    private const val ACTION_CUSTOM_TABS_SERVICE = "android.support.customtabs.action.CustomTabsService"
    private const val EXTRA_SESSION = "android.support.customtabs.extra.SESSION"
    private const val EXTRA_TOOLBAR_COLOR = "android.support.customtabs.extra.TOOLBAR_COLOR"
    private const val EXTRA_ENABLE_INSTANT_APPS = "android.support.customtabs.extra.EXTRA_ENABLE_INSTANT_APPS"

    /** The app's dark surface, so the tab does not flash white before the page loads. */
    private const val TOOLBAR_COLOR = 0xFF121212.toInt()

    /** True when a browser took the intent; false when the device has none installed. */
    fun open(context: Context, url: String): Boolean {
        val view = Intent(Intent.ACTION_VIEW, url.toUri()).apply {
            // Says which app sent the listener, without leaking anything: the
            // provider's own logs then show a package name, not a bare URL.
            putExtra(Intent.EXTRA_REFERRER, "android-app://${context.packageName}".toUri())
            if (hasCustomTabsProvider(context)) {
                // `Intent.putExtra` has no overload that takes a null binder, and
                // a null one is exactly what marks the intent as "open in a tab"
                // rather than in a bare browser; the bundle form accepts it.
                putExtras(Bundle().apply { putBinder(EXTRA_SESSION, null) })
                putExtra(EXTRA_ENABLE_INSTANT_APPS, true)
                putExtra(EXTRA_TOOLBAR_COLOR, TOOLBAR_COLOR)
            }
        }
        return runCatching {
            context.startActivity(view)
            true
        }.getOrElse {
            Log.w(TAG, "no browser to open the consent screen: ${it.message}")
            false
        }
    }

    /**
     * Whether a Custom Tabs implementation is installed. Without Chrome (or any
     * other provider) the intent still works — it opens as an ordinary browser
     * tab, which returns through the same deep link.
     */
    @Suppress("DEPRECATION")
    fun hasCustomTabsProvider(context: Context): Boolean = runCatching {
        context.packageManager
            .queryIntentServices(Intent(ACTION_CUSTOM_TABS_SERVICE), 0)
            .isNotEmpty()
    }.getOrDefault(false)

    private const val TAG = "OAuthBrowser"
}
