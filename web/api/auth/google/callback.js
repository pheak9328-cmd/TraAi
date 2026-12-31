import { callbackHandler } from '../../_handlers.js';

/**
 * GET /api/auth/google/callback — Google's registered redirect URI.
 *
 * This file is what makes that path exist: Vercel maps `api/auth/google/callback.js`
 * to `/api/auth/google/callback` and does not fall back to `api/auth/callback.js`,
 * so without it the URI the app sends as `redirect_uri` would 404.
 */
export default callbackHandler('google');
