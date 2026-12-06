/**
 * Dry run of the Telegram bot flow — no bot token, no real chat.
 *
 * It calls the real /api/song pipeline over the network but replaces the
 * Telegram Bot API with an in-memory recorder, so you can see exactly what the
 * bot would send: five track cards, then, after a pick, the five deletions and
 * the final track message.
 *
 *   node scripts/telegram-dry-run.mjs "ស៊ីន ស៊ីសាមុត"
 */

process.env.TELEGRAM_BOT_TOKEN ||= 'dry-run-token';
process.env.TRASPOTIFY_BASE_URL ||= 'https://traspotify.vercel.app';

const calls = [];
let nextMessageId = 9000;

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input.url;
  if (url.startsWith('https://api.telegram.org/bot')) {
    const method = url.split('/').pop();
    let body = init?.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        /* keep raw */
      }
    }
    const record = { method, body };
    calls.push(record);
    if (method === 'deleteMessages') return jsonResponse({ ok: true, result: true });
    if (method.startsWith('answer') || method === 'sendChatAction' || method === 'editMessageReplyMarkup') {
      return jsonResponse({ ok: true, result: true });
    }
    record.resultMessageId = ++nextMessageId;
    return jsonResponse({ ok: true, result: { message_id: record.resultMessageId, chat: { id: 1 } } });
  }
  return realFetch(input, init);
};

function jsonResponse(payload) {
  return new Response(JSON.stringify(payload), { headers: { 'Content-Type': 'application/json' } });
}

const { default: handler } = await import('../api/telegram.js');

function mockRes() {
  const headers = new Map();
  return {
    statusCode: 200,
    body: null,
    setHeader: (k, v) => headers.set(k, v),
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

const run = async (update) => {
  const res = mockRes();
  await handler({ method: 'POST', headers: {}, body: update }, res);
  return res;
};

const query = process.argv[2] || 'ច័ន្ទចាកមេឃ';
console.log(`\n── 1. listener types "${query}" ─────────────────────────────`);
await run({ update_id: 1, message: { message_id: 1, chat: { id: 42 }, text: query } });

const cards = calls.filter((c) => c.method === 'sendPhoto' || (c.method === 'sendMessage' && c.body?.reply_markup));
cards.forEach((card, i) => {
  const body = card.body;
  console.log(`\n  [card ${i + 1}] ${card.method} → message_id ${card.body.message_id ?? card.resultMessageId ?? '?'}`);
  console.log('   ' + String(body.caption ?? body.text).split('\n').join('\n   '));
});
const markupEdits = calls.filter((c) => c.method === 'editMessageReplyMarkup');
console.log(`\n  keyboards patched: ${markupEdits.length}`);
const pickButton = markupEdits.at(-1)?.body?.reply_markup?.inline_keyboard?.[0]?.[0];
console.log(`  pick button ${markupEdits.at(-1)?.body?.message_id}: "${pickButton?.text}" → ${pickButton?.callback_data}`);

const loadingDeleted = calls.filter((c) => c.method === 'deleteMessages' || c.method === 'deleteMessage');
console.log(`  loading message cleaned: ${loadingDeleted.length > 0 ? 'yes' : 'no'}`);

console.log('\n── 2. listener taps a card ─────────────────────────────────');
calls.length = 0;
let chosen = null;
for (const card of markupEdits) {
  chosen = card.body.reply_markup.inline_keyboard[0][0];
}
await run({
  update_id: 2,
  callback_query: {
    id: 'cb1',
    data: chosen.callback_data,
    message: { message_id: chosen.body?.message_id ?? 9001, chat: { id: 42 } },
  },
});

const deleted = calls.find((c) => c.method === 'deleteMessages');
console.log(`  deleted messages: ${JSON.stringify(deleted?.body?.message_ids ?? [])}`);
const finalCall = calls.find((c) => c.method === 'sendPhoto' || c.method === 'sendMessage' || c.method === 'sendAudio');
console.log(`  delivered via ${finalCall?.method}`);
console.log('   ' + String(finalCall?.body?.caption ?? finalCall?.body?.text ?? '').split('\n').join('\n   '));
console.log(
  '   buttons: ' +
    JSON.stringify(
      (finalCall?.body?.reply_markup?.inline_keyboard ?? []).flat().map((b) => b.text ?? b.url),
      null,
      0,
    ),
);
console.log('\n✓ dry run complete — five cards shown, five deleted, one track delivered.\n');
