/**
 * Local dev server for the Traspotify API functions, so the bot (and the web
 * app) can be exercised without a Vercel deployment.
 *
 *   node scripts/dev-api.mjs              # http://127.0.0.1:4180
 *   node scripts/dev-api.mjs 8080
 *
 * Routes: /api/song, /api/telegram, /api/download, /api/update
 */

import http from 'node:http';
import { URL } from 'node:url';

const port = Number(process.argv[2] || 4180);

const routes = {
  '/api/song': () => import('../api/song.js'),
  '/api/telegram': () => import('../api/telegram.js'),
  '/api/media': () => import('../api/media.js'),
};

function collectBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(chunks.length ? Buffer.concat(chunks).toString('utf8') : ''));
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const loader = routes[url.pathname];
  if (!loader) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'not_found', path: url.pathname }));
    return;
  }

  const raw = await collectBody(req);
  let body = raw;
  if ((req.headers['content-type'] || '').includes('application/json') && raw) {
    try {
      body = JSON.parse(raw);
    } catch {
      body = raw;
    }
  }

  const query = Object.fromEntries(url.searchParams.entries());
  const responseHeaders = {};
  const mockRes = {
    statusCode: 200,
    setHeader: (k, v) => {
      responseHeaders[k] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      const text = JSON.stringify(payload);
      res.writeHead(this.statusCode, { ...responseHeaders, 'Content-Type': 'application/json; charset=utf-8' });
      res.end(text);
      return this;
    },
    write(chunk) {
      if (!res.headersSent) res.writeHead(this.statusCode, responseHeaders);
      return res.write(chunk);
    },
    destroy() {
      res.destroy();
    },
    get headersSent() {
      return res.headersSent;
    },
    end(payload) {
      res.writeHead(this.statusCode, responseHeaders);
      res.end(payload ?? '');
      return this;
    },
  };

  const { default: handler } = await loader();
  try {
    await handler({ method: req.method, headers: req.headers, query, body }, mockRes);
  } catch (error) {
    if (!res.writableEnded) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: String(error) }));
    }
  }
});

server.listen(port, '0.0.0.0', () => {
  console.log(`Traspotify dev API on http://127.0.0.1:${port}`);
  console.log(`  curl 'http://127.0.0.1:${port}/api/song?q=ស៊ីន ស៊ីសាមុត&limit=5'`);
});
