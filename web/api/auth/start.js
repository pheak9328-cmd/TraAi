import { startHandler } from '../_handlers.js';

/**
 * GET /api/auth/start?provider=google|spotify&state=…&claim_challenge=…&app_redirect=…
 *
 * The first half of the relayed flow, for either provider. See
 * `api/_handlers.js` for what it validates and why the verifier rides in a
 * sealed cookie rather than the URL.
 */
export default startHandler();
