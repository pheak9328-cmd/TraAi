/**
 * Traspotify Music Bot — Telegram webhook (v1)
 * ---------------------------------------------------------------------------
 * Flow the user asked for:
 *   1. The listener types a song or artist name.
 *   2. The bot answers with FIVE separate track cards (cover + title + artist
 *      + duration) — five real messages, so each one can be deleted later.
 *   3. The listener taps “រើសបទនេះ” on one of them.
 *   4. The bot deletes all five cards and answers with that one track, ready to
 *      listen / download from Traspotify.
 *
 * Endpoint: POST /api/telegram   (set with scripts/telegram-webhook.mjs)
 * Env:
 *   TELEGRAM_BOT_TOKEN        required — from @BotFather
 *   TELEGRAM_WEBHOOK_SECRET   recommended — same value passed to setWebhook
 *   TRASPOTIFY_BASE_URL       optional — defaults to https://traspotify.vercel.app
 *   AUDIO_LIBRARY_BASE        optional — licensed MP3 library (see api/song.js)
 */

const SITE = (process.env.TRASPOTIFY_BASE_URL || 'https://traspotify.vercel.app').replace(/\/+$/, '');
/** TRASPOTIFY_API_BASE exists so the bot can be pointed at a local server while testing. */
const API = () => (process.env.TRASPOTIFY_API_BASE || `${SITE}/api/song`).replace(/\/+$/, '');
const RESULT_COUNT = 5;

/* --------------------------------------------------------------- Telegram IO */

function token() {
  const t = process.env.TELEGRAM_BOT_TOKEN;
  if (!t) throw new Error('TELEGRAM_BOT_TOKEN is not configured');
  return t;
}

async function tg(method, payload, { form } = {}) {
  const response = await fetch(`https://api.telegram.org/bot${token()}/${method}`, {
    method: 'POST',
    headers: form ? undefined : { 'Content-Type': 'application/json' },
    body: form ?? JSON.stringify(payload),
    signal: AbortSignal.timeout(25000),
  });
  const data = await response.json().catch(() => ({}));
  if (!data.ok) {
    const error = new Error(`${method}: ${data.description || response.status}`);
    error.payload = data;
    throw error;
  }
  return data.result;
}

const answerCallback = (id, text) =>
  tg('answerCallbackQuery', { callback_query_id: id, text, show_alert: false }).catch(() => null);

const chatAction = (chatId, action) => tg('sendChatAction', { chat_id: chatId, action }).catch(() => null);

const deleteMessages = (chatId, ids) =>
  ids.length
    ? tg('deleteMessages', { chat_id: chatId, message_ids: ids }).catch(() =>
        Promise.all(ids.map((id) => tg('deleteMessage', { chat_id: chatId, message_id: id }).catch(() => null))),
      )
    : Promise.resolve(null);

/* --------------------------------------------------------------------- utils */

const b36 = (n) => Number(n).toString(36);
const unb36 = (s) => Number.parseInt(s, 36);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const digits = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣'];

function trackCaption(track, index) {
  const lines = [`${digits[index] ?? '🎵'} <b>${esc(track.title)}</b>`];
  if (track.artist) lines.push(`🎤 ${esc(track.artist)}`);
  if (track.album) lines.push(`💿 ${esc(track.album)}`);
  if (track.durationText) lines.push(`⏱ ${esc(track.durationText)}`);
  return lines.join('\n');
}

function resultKeyboard(index, track, messageIds) {
  const data = `p|${track.id}|${messageIds.map(b36).join(',')}`;
  return {
    inline_keyboard: [[{ text: `🎵 រើសបទនេះ (${index + 1})`, callback_data: data }]],
  };
}

function finalKeyboard(track) {
  return {
    inline_keyboard: [
      [{ text: '▶️ ចាក់ក្នុង Traspotify', url: track.links?.play || `${SITE}/search?q=${encodeURIComponent(track.title)}` }],
      [
        { text: '📲 ទាញយក App (APK)', url: `${SITE}/download` },
        { text: '🔁 ស្វែងរកម្ដងទៀត', callback_data: 'again' },
      ],
    ],
  };
}

/* -------------------------------------------------------------- Traspotify API */

async function searchTracks(query) {
  const url = `${API()}?q=${encodeURIComponent(query)}&limit=${RESULT_COUNT}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`search ${response.status}`);
  const data = await response.json();
  return Array.isArray(data.tracks) ? data.tracks : [];
}

async function getTrack(id) {
  const response = await fetch(`${API()}?id=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(12000) });
  const data = await response.json().catch(() => ({}));
  return data.track ?? null;
}

/**
 * Audio file for a track — ONLY when the licensed Traspotify library has it.
 * `mode=file` answers 404/not_in_library for streamed catalogue tracks; the bot
 * then hands the listener the Traspotify player instead of a file.
 */
async function trackFile(id) {
  try {
    const head = await fetch(`${API()}?id=${encodeURIComponent(id)}&mode=file`, {
      redirect: 'manual',
      signal: AbortSignal.timeout(12000),
    });
    if (head.status === 302 || head.status === 200) {
      const location = head.headers.get('location');
      const url = location || `${API()}?id=${encodeURIComponent(id)}&mode=file`;
      const audio = await fetch(url, { signal: AbortSignal.timeout(25000) });
      if (!audio.ok) return null;
      const contentType = audio.headers.get('content-type') || 'audio/mpeg';
      if (!contentType.startsWith('audio')) return null;
      const buffer = Buffer.from(await audio.arrayBuffer());
      if (buffer.length < 2048 || buffer.length > 48 * 1024 * 1024) return null;
      return { buffer, contentType };
    }
  } catch {
    /* treated as "no file" */
  }
  return null;
}

/* -------------------------------------------------------------------- replies */

const WELCOME = [
  '🎵 <b>Traspotify Music Bot</b>',
  '',
  'វាយ <b>ឈ្មោះបទ</b> ឬ <b>ឈ្មោះសិល្បករ</b> ដែលអ្នកចង់ស្តាប់ — ខ្ញុំនឹងបង្ហាញ <b>៥ បទ</b> ឱ្យរើស។',
  '',
  '👉 រើសបទមួយ → ខ្ញុំលុបបញ្ជីទាំង ៥ ចោល ហើយបើកបទនោះឱ្យស្តាប់/ទាញយកពី Traspotify។',
  '',
  '<i>ឧទាហរណ៍:</i> ស៊ីន ស៊ីសាមុត · ព្រាប សុវត្ថិ · ច័ន្ទចាកមេឃ',
].join('\n');

const HELP = [
  '❓ <b>របៀបប្រើ</b>',
  '',
  '1. វាយឈ្មោះបទ ឬសិល្បករ (ខ្មែរ ឬអង់គ្លេស)។',
  '2. Bot ផ្ញើ ៥ បទមកជាកាតដាច់ដោយឡែក។',
  '3. ចុច «🎵 រើសបទនេះ» លើបទដែលចង់ — ៥ កាតនោះនឹងលុបចេញវិញ។',
  '4. បទដែលរើស នឹងផ្ញើមកជាមួយប៊ូតុង «ចាក់ក្នុង Traspotify»។',
  '',
  '<b>ពាក្យបញ្ជា</b>',
  '/start — ចាប់ផ្ដើម',
  '/help — ជំនួយ',
  '/app — ទាញយក Traspotify APK',
  '/privacy — គោលការណ៍ឯកជនភាព',
].join('\n');

function notFound(query) {
  return [
    `😕 រកមិនឃើញបទសម្រាប់ «${esc(query)}» ទេ។`,
    '',
    'សូមសាកល្បងវាយខុសពីមុនបន្តិច — ឧ. ឈ្មោះសិល្បករតែម្នាក់ ឬចំណងជើងខ្លីជាងនេះ។',
  ].join('\n');
}

/* -------------------------------------------------------------------- handlers */

async function sendResults(chatId, query) {
  const tracks = await searchTracks(query);
  if (tracks.length === 0) {
    await tg('sendMessage', { chat_id: chatId, text: notFound(query), parse_mode: 'HTML' });
    return;
  }

  const sent = [];
  for (const [index, track] of tracks.entries()) {
    const placeholderIds = [];
    const caption = trackCaption(track, index);
    let message;

    // First pass: we do not know this message's id yet, so the keyboard carries
    // the ids of the cards already sent; it is rewritten right after sending.
    const keyboard = resultKeyboard(index, track, placeholderIds);
    try {
      message = track.thumbnail
        ? await tg('sendPhoto', {
            chat_id: chatId,
            photo: track.thumbnail,
            caption,
            parse_mode: 'HTML',
            reply_markup: keyboard,
          })
        : await tg('sendMessage', {
            chat_id: chatId,
            text: caption,
            parse_mode: 'HTML',
            reply_markup: keyboard,
          });
    } catch {
      // Some covers are blocked for hotlinking — fall back to a text card.
      message = await tg('sendMessage', {
        chat_id: chatId,
        text: caption,
        parse_mode: 'HTML',
        reply_markup: keyboard,
      });
    }
    sent.push({ message, track });
  }

  // Second pass: every card's button now knows every card's id, so a single tap
  // can remove the whole shelf.
  const ids = sent.map((s) => s.message.message_id);
  await Promise.all(
    sent.map((s, index) =>
      tg('editMessageReplyMarkup', {
        chat_id: chatId,
        message_id: s.message.message_id,
        reply_markup: resultKeyboard(index, s.track, ids),
      }).catch(() => null),
    ),
  );
}

async function deliverTrack(chatId, videoId, ids) {
  await chatAction(chatId, 'upload_audio');

  const track = (await getTrack(videoId)) ?? { id: videoId, title: videoId, links: null };
  const file = await trackFile(videoId);

  if (file) {
    const form = new FormData();
    form.append('chat_id', String(chatId));
    form.append('audio', new Blob([file.buffer], { type: file.contentType }), `${sanitize(track.title)}.mp3`);
    form.append('title', track.title ?? 'Traspotify');
    if (track.artist) form.append('performer', track.artist);
    if (track.duration) form.append('duration', String(track.duration));
    form.append('caption', `🎧 <b>${esc(track.title)}</b>${track.artist ? `\n🎤 ${esc(track.artist)}` : ''}`);
    form.append('parse_mode', 'HTML');
    form.append('reply_markup', JSON.stringify(finalKeyboard(track)));
    return tg('sendAudio', null, { form });
  }

  const caption = [
    `🎧 <b>${esc(track.title)}</b>`,
    track.artist ? `🎤 ${esc(track.artist)}` : null,
    track.album ? `💿 ${esc(track.album)}` : null,
    track.durationText ? `⏱ ${esc(track.durationText)}` : null,
    '',
    '▶️ ចុចប៊ូតុងខាងក្រោម ដើម្បីស្តាប់ និងទាញយកពី Traspotify។',
  ]
    .filter(Boolean)
    .join('\n');

  const keyboard = finalKeyboard(track);
  try {
    return await tg('sendPhoto', {
      chat_id: chatId,
      photo: track.thumbnail || `${SITE}/favicon.svg`,
      caption,
      parse_mode: 'HTML',
      reply_markup: keyboard,
    });
  } catch {
    return tg('sendMessage', { chat_id: chatId, text: caption, parse_mode: 'HTML', reply_markup: keyboard });
  }
}

const sanitize = (s) => String(s || 'track').replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 60).trim() || 'track';

async function onMessage(message) {
  const chatId = message.chat?.id;
  if (!chatId) return;
  const text = (message.text || '').trim();
  if (!text) return;

  const command = text.split(/\s+/)[0].toLowerCase().split('@')[0];

  if (command === '/start') {
    return tg('sendMessage', {
      chat_id: chatId,
      text: WELCOME,
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [[{ text: '📲 ទាញយក Traspotify App', url: `${SITE}/download` }]],
      },
    });
  }
  if (command === '/help') return tg('sendMessage', { chat_id: chatId, text: HELP, parse_mode: 'HTML' });
  if (command === '/app' || command === '/apk' || command === '/download') {
    return tg('sendMessage', {
      chat_id: chatId,
      text: '📲 <b>Traspotify for Android</b>\n\nទាញយក APK ដោយផ្ទាល់ (គ្មាន GitHub, គ្មានការរង់ចាំ):',
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: [[{ text: '⬇️ ទាញយក APK', url: `${SITE}/download` }]] },
    });
  }
  if (command === '/privacy') {
    return tg('sendMessage', {
      chat_id: chatId,
      text: '🔒 គោលការណ៍ឯកជនភាព Traspotify',
      reply_markup: { inline_keyboard: [[{ text: 'បើកមើល', url: `${SITE}/privacy` }]] },
    });
  }
  if (text.startsWith('/')) return;

  const loading = await tg('sendMessage', {
    chat_id: chatId,
    text: `🔎 កំពុងរក «${esc(text)}» …`,
    parse_mode: 'HTML',
  }).catch(() => null);

  try {
    await sendResults(chatId, text);
  } catch (error) {
    await tg('sendMessage', {
      chat_id: chatId,
      text: `⚠️ មានបញ្ហាក្នុងការទាញបញ្ជីបទ (${esc(String(error?.message || error))})។ សូមសាកល្បងម្ដងទៀត។`,
      parse_mode: 'HTML',
    }).catch(() => null);
  } finally {
    if (loading) await deleteMessages(chatId, [loading.message_id]);
  }
}

async function onCallback(callback) {
  const chatId = callback.message?.chat?.id;
  const [kind, videoId, idsRaw] = String(callback.data || '').split('|');

  if (kind === 'again') {
    await answerCallback(callback.id, 'វាយឈ្មោះបទថ្មី 👇');
    if (chatId) {
      await tg('sendMessage', {
        chat_id: chatId,
        text: '🔎 វាយ <b>ឈ្មោះបទ</b> ឬ <b>ឈ្មោះសិល្បករ</b> ដែលអ្នកចង់ស្តាប់…',
        parse_mode: 'HTML',
      }).catch(() => null);
    }
    return;
  }

  if (kind !== 'p' || !chatId || !videoId) {
    return answerCallback(callback.id, 'សូមសាកល្បងម្ដងទៀត');
  }

  await answerCallback(callback.id, 'កំពុងរៀបចំបទរបស់អ្នក…');

  // The five cards disappear the moment a pick is made.
  const ids = String(idsRaw || '')
    .split(',')
    .map((s) => unb36(s.trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
  await deleteMessages(chatId, ids);

  try {
    await deliverTrack(chatId, videoId, ids);
  } catch (error) {
    await tg('sendMessage', {
      chat_id: chatId,
      text: `⚠️ មិនអាចបើកបទនេះបានទេ (${esc(String(error?.message || error))})។`,
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: [[{ text: '▶️ បើក Traspotify', url: `${SITE}/search` }]] },
    }).catch(() => null);
  }
}

/* --------------------------------------------------------------------- entry */

export default async function handler(req, res) {
  if (req.method === 'GET') {
    return res.status(200).json({
      ok: true,
      bot: 'traspotify-telegram',
      webhook: 'POST updates here',
      configured: Boolean(process.env.TELEGRAM_BOT_TOKEN),
    });
  }
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method_not_allowed' });

  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (secret && req.headers['x-telegram-bot-api-secret-token'] !== secret) {
    return res.status(401).json({ ok: false });
  }

  let update = req.body;
  if (typeof update === 'string') {
    try {
      update = JSON.parse(update);
    } catch {
      update = null;
    }
  }
  if (!update) return res.status(400).json({ ok: false, error: 'bad_update' });

  try {
    if (update.callback_query) await onCallback(update.callback_query);
    else if (update.message) await onMessage(update.message);
  } catch (error) {
    console.error('telegram update failed', error);
  }

  return res.status(200).json({ ok: true });
}
