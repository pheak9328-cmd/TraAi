/**
 * The relayed flow's two halves, shared by the endpoints under `api/auth`.
 */
type VercelRequest = { method?: string; url?: string; headers?: Record<string, string | undefined>; body?: unknown };
type VercelResponse = {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
};

export function startHandler(fixedProvider?: 'google' | 'spotify'): (req: VercelRequest, res: VercelResponse) => Promise<void>;
export function callbackHandler(provider: 'google' | 'spotify'): (req: VercelRequest, res: VercelResponse) => Promise<void>;

declare const handler: (req: VercelRequest, res: VercelResponse) => void;
export default handler;
