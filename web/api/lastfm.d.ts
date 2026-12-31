/**
 * Types for the Last.fm signing relay.
 *
 * The module is plain ESM so a Vercel Node function can import it without a
 * build step; this declaration is what lets the TypeScript tests import it with
 * real types.
 */

export const LASTFM_ENDPOINT: string;
export const ALLOWED_METHODS: Set<string>;

export function md5Hex(value: string): string;
export function signParams(params: Record<string, string>, secret: string): string;
export function readFormBody(req: any): Record<string, string> | null;
export function readLastfmConfig(env?: Record<string, string | undefined>): {
  apiKey: string;
  secret: string;
};
export function lastfmConfigured(config: { apiKey: string; secret: string }): boolean;

declare const handler: (req: any, res: any) => Promise<void>;
export default handler;
