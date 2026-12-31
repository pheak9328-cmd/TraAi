/**
 * Types for the relay's shared module.
 *
 * The module itself is plain ESM so a Vercel Node function can import it
 * without a build step; this declaration is what lets the TypeScript tests in
 * `app/src/auth` import it with real types.
 */

export interface RelayConfig {
  provider?: 'google' | 'spotify';
  clientId: string;
  clientSecret: string;
  key: Buffer | null;
  publicUrl: string;
}

export type ProviderId = 'google' | 'spotify';

export interface ProviderSpec {
  id: ProviderId;
  authorize: string;
  token: string;
  scopes: string[];
  /** Whether the code exchange must carry a client secret. */
  usesSecret: boolean;
}

export interface StartPayload {
  v: number;
  kind: 'google-start' | 'spotify-start';
  provider: string;
  state: string;
  verifier: string;
  claimChallenge: string;
  appRedirect: string;
  exp: number;
}

export interface ClaimPayload {
  v: number;
  kind: 'google-claim' | 'spotify-claim';
  provider: string;
  state: string;
  claimChallenge: string;
  tokens: {
    access_token: string;
    refresh_token: string;
    scope: string;
    token_type: string;
    expires_at: number;
  };
  account: string | null;
  exp: number;
}

export const DEEP_LINK_PREFIX: string;
export const STATE_COOKIE: string;
export const STATE_TTL_SECONDS: number;
export const CLAIM_TTL_SECONDS: number;
export const GOOGLE_AUTHORIZE_ENDPOINT: string;
export const GOOGLE_TOKEN_ENDPOINT: string;
export const GOOGLE_SCOPES: string[];
export const SPOTIFY_AUTHORIZE_ENDPOINT: string;
export const SPOTIFY_TOKEN_ENDPOINT: string;
export const SPOTIFY_ME_ENDPOINT: string;
export const SPOTIFY_SCOPES: string[];
export const PROVIDERS: Record<ProviderId, ProviderSpec>;
export const SUPPORTED_PROVIDERS: Set<string>;

export function base64url(value: string | Buffer): string;
export function randomToken(bytes?: number): string;
export function sha256Base64url(value: string): string;
export function pkceChallenge(verifier: string): string;
export function pkceVerifier(): string;
export function secretMatches(expected: unknown, actual: unknown): boolean;
export function isOpaque(value: unknown, options?: { min?: number; max?: number }): boolean;
export function isAllowedAppRedirect(value: unknown): boolean;
export function buildDeepLink(appRedirect: string, params: Record<string, string | undefined | null>): string;

export function deriveKey(secret: string): Buffer | null;
export function seal(key: Buffer, payload: object): string;
export function open(key: Buffer, token: string): (StartPayload | ClaimPayload | Record<string, unknown>) | null;

export function parseCookieHeader(header: string | undefined, name: string): string | null;
export function stateCookie(value: string, options?: { maxAgeSeconds?: number }): string;
export function clearedStateCookie(): string;

export function buildGoogleAuthorizeUrl(input: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  scopes?: string[];
}): string;

export function exchangeGoogleCode(input: {
  clientId: string;
  clientSecret: string;
  code: string;
  codeVerifier: string;
  redirectUri: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; status: number; body: any; text: string }>;

export function refreshGoogleToken(input: {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; status: number; body: any; text: string }>;

export function fetchGoogleEmail(input: {
  accessToken: string;
  fetchImpl?: typeof fetch;
}): Promise<string | null>;

export function buildAuthorizeUrl(input: {
  provider: ProviderId;
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  scopes?: string[];
}): string;

export function exchangeCode(input: {
  provider: ProviderId;
  clientId: string;
  clientSecret?: string;
  code: string;
  codeVerifier: string;
  redirectUri: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; status: number; body: any; text: string }>;

export function refreshAccessToken(input: {
  provider: ProviderId;
  clientId: string;
  clientSecret?: string;
  refreshToken: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; status: number; body: any; text: string }>;

export function fetchAccount(input: {
  provider: ProviderId;
  accessToken: string;
  fetchImpl?: typeof fetch;
}): Promise<string | null>;

export function readConfig(env?: Record<string, string | undefined>): RelayConfig;
export function readProviderConfig(
  provider?: ProviderId,
  env?: Record<string, string | undefined>,
): RelayConfig;
export function isConfigured(config: RelayConfig): boolean;
export function missingEnv(provider: ProviderId, config: RelayConfig): string[];
export function callbackUri(config: RelayConfig, provider?: ProviderId): string;

export function returnPageHtml(input: { deepLink: string; title: string; message: string }): string;
export function escapeHtml(value: unknown): string;
export function sendHtml(res: any, status: number, html: string): void;
export function sendJson(res: any, status: number, body: unknown): void;
export function notConfiguredPage(missing: string[]): string;
export function readJsonBody(req: any): any;

export default function handler(req: any, res: any): void;
