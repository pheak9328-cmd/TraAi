/**
 * Local smoke test for /api/song (the Traspotify Track API) and the Telegram
 * bot's message rendering. No network mocking: it really talks to YouTube
 * Music, so run it only when you want to check the pipeline end to end.
 *
 *   node scripts/test-track-api.mjs
 *   node scripts/test-track-api.mjs "ស៊ីន ស៊ីសាមុត"
 */

import songHandler from '../api/song.js';

function mockRes() {
  const headers = new Map();
  const res = {
    statusCode: 200,
    body: null,
    headers,
    setHeader: (k, v) => headers.set(k, v),
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    end(payload) {
      if (payload) this.body = payload;
      return this;
    },
  };
  return res;
}

async function call(query) {
  const res = mockRes();
  await songHandler({ method: 'GET', query }, res);
  return res;
}

const query = process.argv[2] || 'ស៊ីន ស៊ីសាមុត';
console.log(`\n▸ GET /api/song?q=${query}&limit=5`);
const searchRes = await call({ q: query, limit: '5' });
if (!searchRes.body?.ok) {
  console.error('✗ search failed', searchRes.statusCode, searchRes.body);
  process.exit(1);
}
searchRes.body.tracks.forEach((t, i) => {
  console.log(`  ${i + 1}. ${t.title} — ${t.artist} · ${t.album} (${t.durationText || '?'}) [${t.id}]`);
  console.log(`     ${t.links.play}`);
});

const pick = searchRes.body.tracks[0];
console.log(`\n▸ GET /api/song?id=${pick.id}`);
const trackRes = await call({ id: pick.id });
console.log('  ', trackRes.body?.track?.title, '—', trackRes.body?.track?.artist, trackRes.body?.track?.durationText);

console.log(`\n▸ GET /api/song?id=${pick.id}&mode=file`);
const fileRes = await call({ id: pick.id, mode: 'file' });
console.log('  status', fileRes.statusCode, fileRes.body?.error || fileRes.headers.get('Location'));

console.log('\n▸ GET /api/song (API description)');
const rootRes = await call({});
console.log('  ', JSON.stringify(rootRes.body.endpoints));
console.log('\n✓ done\n');
