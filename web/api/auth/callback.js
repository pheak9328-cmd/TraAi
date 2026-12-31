import { callbackHandler } from '../_handlers.js';

/**
 * GET /api/auth/callback — the Google return leg, kept for the URI that was
 * registered first.
 *
 * The canonical address is `api/auth/google/callback`, which is the path every
 * current build sends as `redirect_uri` (`OAuthProviderConfig.Relay.redirectUri`).
 * This file stays so an already-registered callback URL keeps working instead of
 * 404ing; both are the same handler.
 */
export default callbackHandler('google');
