package com.music.traspotify.ui.screens

import android.widget.Toast
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.music.traspotify.R
import com.music.traspotify.auth.oauth.OAuthBrowser
import com.music.traspotify.auth.oauth.OAuthFailureReason
import com.music.traspotify.auth.oauth.OAuthHost
import com.music.traspotify.auth.oauth.OAuthOutcome
import com.music.traspotify.auth.oauth.OAuthProvider
import com.music.traspotify.auth.oauth.OAuthStart
import com.music.traspotify.sharedui.resources.Res
import com.music.traspotify.sharedui.resources.spotify_logo
import com.music.traspotify.ui.icons.SfIcons
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.painterResource as composePainterResource

/**
 * The official OAuth connections, as a settings group of their own.
 *
 * Kept separate from the account card above it on purpose: that card is the
 * YouTube Music session, which is not official OAuth and never was. Mixing the
 * two would suggest the OAuth connection is what plays music, and it is not —
 * see the footer text and `docs/oauth.md`.
 *
 * Every state has words: waiting for the browser, no client id in this build,
 * the Keystore refusing to store anything. What this does not do is pretend —
 * an unconfigured provider says so instead of opening a page that can only end
 * in `invalid_client`.
 */
@Composable
fun OAuthConnectionsGroup() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val revision by OAuthHost.revision.collectAsStateWithLifecycle()
    val outcome by OAuthHost.outcome.collectAsStateWithLifecycle()

    // Re-read the stored tokens whenever a sign-in or a disconnect changes
    // them; the revision is what lets a row update while it is on screen.
    val tokens = remember(revision) {
        OAuthProvider.entries.associateWith { provider -> OAuthHost.tokens(provider) }
    }
    val configured = remember { OAuthProvider.entries.associateWith(OAuthHost::isConfigured) }
    var awaiting by remember { mutableStateOf<OAuthProvider?>(null) }

    // The return leg is completed in MainActivity, wherever the listener
    // happens to be; this only reports it, once.
    LaunchedEffect(outcome) {
        val result = outcome ?: return@LaunchedEffect
        awaiting = null
        Toast.makeText(context, outcomeMessage(context, result), Toast.LENGTH_LONG).show()
        OAuthHost.clearOutcome()
    }

    SettingsGroup(
        header = stringResource(R.string.oauth_group_header),
        footer = stringResource(R.string.oauth_group_footer),
    ) {
        OAuthProvider.entries.forEachIndexed { index, provider ->
            if (index > 0) RowDivider()
            val stored = tokens[provider]
            SettingsRow(
                icon = providerIcon(provider),
                iconPainter = if (provider == OAuthProvider.SPOTIFY) {
                    composePainterResource(Res.drawable.spotify_logo)
                } else {
                    null
                },
                title = providerTitle(provider),
                subtitle = when {
                    awaiting == provider -> stringResource(R.string.oauth_waiting_for_browser)
                    stored != null -> stored.account ?: stringResource(R.string.connected)
                    configured[provider] != true -> stringResource(R.string.oauth_not_configured)
                    else -> stringResource(R.string.oauth_tap_to_connect)
                },
                enabled = configured[provider] == true || stored != null,
                onClick = if (stored != null) null else ({ connect(context, provider) { awaiting = it } }),
            )
            if (stored != null) {
                RowDivider()
                DestructiveRow(
                    label = stringResource(R.string.oauth_disconnect_provider, providerTitle(provider)),
                    onClick = { scope.launch { OAuthHost.disconnect(provider) } },
                )
            }
        }
    }
}

/** Starts a flow and reports a browser that is not there. */
private fun connect(
    context: android.content.Context,
    provider: OAuthProvider,
    awaiting: (OAuthProvider?) -> Unit,
) {
    when (val start = OAuthHost.begin(provider)) {
        is OAuthStart.Open -> {
            awaiting(provider)
            if (!OAuthBrowser.open(context, start.url)) {
                awaiting(null)
                Toast.makeText(context, R.string.oauth_no_browser, Toast.LENGTH_LONG).show()
            }
        }
        is OAuthStart.Unavailable -> Toast.makeText(
            context,
            reasonMessage(start.reason),
            Toast.LENGTH_LONG,
        ).show()
    }
}

@Composable
private fun providerTitle(provider: OAuthProvider): String = when (provider) {
    OAuthProvider.GOOGLE -> stringResource(R.string.oauth_provider_google)
    OAuthProvider.SPOTIFY -> stringResource(R.string.spotify)
}

@Composable
private fun providerIcon(provider: OAuthProvider): ImageVector? = when (provider) {
    // Named after the credential rather than the brand: the Spotify row already
    // draws the Spotify mark, and two identical glyphs would read as one setting.
    OAuthProvider.GOOGLE -> SfIcons.Cloud
    OAuthProvider.SPOTIFY -> null
}

/**
 * The outcome as words, for a Toast.
 *
 * Takes a Context rather than reading `stringResource`: this runs in a
 * `LaunchedEffect`, which is not a composition, and the same strings are what
 * the rows above show. `providerTitle` has a Context form for the same reason.
 */
private fun outcomeMessage(context: android.content.Context, outcome: OAuthOutcome): String =
    when (outcome) {
        is OAuthOutcome.Connected -> context.getString(
            R.string.oauth_connected_provider,
            outcome.account ?: providerTitle(context, outcome.provider),
        )
        is OAuthOutcome.Cancelled -> context.getString(R.string.oauth_cancelled)
        is OAuthOutcome.Failed -> context.getString(reasonMessage(outcome.reason))
        OAuthOutcome.Ignored -> context.getString(R.string.oauth_error_generic)
    }

/** The provider's name without a composition, for the same Toast. */
private fun providerTitle(context: android.content.Context, provider: OAuthProvider): String =
    context.getString(
        when (provider) {
            OAuthProvider.GOOGLE -> R.string.oauth_provider_google
            OAuthProvider.SPOTIFY -> R.string.spotify
        },
    )

private fun reasonMessage(reason: OAuthFailureReason): Int = when (reason) {
    OAuthFailureReason.NOT_CONFIGURED -> R.string.oauth_not_configured
    OAuthFailureReason.SECURE_STORAGE -> R.string.oauth_error_secure_storage
    OAuthFailureReason.NETWORK -> R.string.oauth_error_network
    OAuthFailureReason.PROVIDER_REJECTED -> R.string.oauth_error_provider
    OAuthFailureReason.STATE_MISMATCH -> R.string.oauth_error_state
    OAuthFailureReason.EXPIRED -> R.string.oauth_error_expired
    OAuthFailureReason.NO_PENDING_REQUEST -> R.string.oauth_error_already_used
    OAuthFailureReason.MALFORMED_RESPONSE -> R.string.oauth_error_generic
    OAuthFailureReason.UNKNOWN -> R.string.oauth_error_generic
}
