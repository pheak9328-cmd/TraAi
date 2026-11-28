# TraAi

A chat application with Supabase authentication, RLS-protected conversation storage, and a server-side AI proxy.

## Setup

1. Set `GEMINI_API_KEY_1`, `GEMINI_API_KEY_2`, and `GEMINI_API_KEY_3` as sensitive server-side environment variables in Vercel. Never put it in client code or commit it.
2. Deploy the repository to Vercel and add its URL to the Supabase Auth URL configuration. Enable email signups and configure confirmation email as needed.
3. Run locally: `GEMINI_API_KEY=... npm run dev`.

Each configured key uses the same gemini-3.5-flash-lite model. Keys are selected randomly per request; no automatic retry or quota bypass is implemented.

This MVP validates Supabase user sessions before proxying requests, but does not have rate limits, quotas, abuse detection, or refresh-token handling. Add these before a public launch. User content is sent to the model provider. Streaming performance depends on provider and network.
