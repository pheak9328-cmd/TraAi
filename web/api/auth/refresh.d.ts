/** Renews a relayed Google access token, where the client secret lives. */
type VercelRequest = { method?: string; url?: string; headers?: Record<string, string | undefined>; body?: unknown };
type VercelResponse = {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
};

declare const handler: (req: VercelRequest, res: VercelResponse) => Promise<void> | void;
export default handler;
