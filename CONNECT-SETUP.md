# TraAi Connect — setup and implementation plan

Current status: UI only. GitHub/Vercel buttons are disabled. Agent has no provider access and cannot make changes or deploy. Do not enter tokens in chat or client-side code.

## 1. Register GitHub App
- Go to GitHub Settings → Developer settings → GitHub Apps → New GitHub App. Homepage: https://traai.vercel.app.
- Use callback URL `https://traai.vercel.app/api/connect/github/callback` (planned; this endpoint is not implemented yet). Enable user authorization during installation. Request least-privilege repository permissions: metadata read, contents read; add contents write / pull requests write only for approved changes. Let the user choose repositories. Disable webhooks unless implemented.
- Register the app for installation by other accounts. Record the App ID and client ID. Create a client secret; store it as a sensitive server-side environment variable, never in the frontend or repository. Expiring tokens require server-side refresh support.
- Documentation: https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app

## 2. Create Vercel integration
- In the Vercel Integration Console, create a connectable account integration. Configure redirect URL `https://traai.vercel.app/api/connect/vercel/callback` (planned; not implemented yet). Request only necessary project/deployment scopes. Record integration client ID and configure the client secret securely on the server. External-user availability may require review/publication.
- Documentation: https://vercel.com/docs/integrations/create-integration/vercel-api-integrations

## 3. Engineering required before enabling buttons
- Establish secure, isolated per-user sessions and ownership. Anonymous local history cannot safely identify users across devices. Discuss sign-in or device-bound sessions with the product owner.
- Implement provider OAuth authorization and callback endpoints, random single-use state, CSRF protection, PKCE where supported, strict registered redirect URIs, token exchange on server, and never expose access or refresh tokens to the browser.
- Encrypt tokens at rest with a separately stored server key, access through restricted server-side database roles with RLS, rotate/refresh credentials, revoke/delete on disconnect, enforce session and ownership checks and retain minimal data. No service credentials in the browser.
- Build an Agent tool executor with scoped access to the user's selected repository and Vercel project. Show a detailed proposed diff and target project; require explicit approval tied to that exact action. Never modify or deploy without approval. Track results and failures; avoid destructive actions by default, prevent prompt injection and use operation limits.
- Implement provider-specific permission checking, webhooks where appropriate, auditing, rate limiting and abuse controls, and tests for cross-user access, CSRF, expired credentials, disconnect, approval replay and unauthorized writes. Only then enable the buttons.
