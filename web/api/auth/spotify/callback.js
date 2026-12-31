import { callbackHandler } from '../../_handlers.js';

/**
 * GET /api/auth/spotify/callback — Spotify's registered redirect URI, used only
 * when the app is built with `oauth.relay.spotify=true`.
 *
 * Spotify accepts a custom-scheme redirect for mobile apps, so the app's default
 * is the direct PKCE flow with no server in the middle; this path exists because
 * Spotify has refused custom schemes for some developers, and switching to it
 * should be a Gradle flag rather than a rewrite.
 */
export default callbackHandler('spotify');
