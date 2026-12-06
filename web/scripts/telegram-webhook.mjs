/**
 * Wires the Traspotify Music Bot to its webhook.
 *
 *   TELEGRAM_BOT_TOKEN=123:abc node scripts/telegram-webhook.mjs set
 *   TELEGRAM_BOT_TOKEN=123:abc node scripts/telegram-webhook.mjs info
 *   TELEGRAM_BOT_TOKEN=123:abc node scripts/telegram-webhook.mjs delete
 *
 * Optional env:
 *   TRASPOTIFY_BASE_URL      default https://traspotify.vercel.app
 *   TELEGRAM_WEBHOOK_SECRET  must equal the Vercel env var of the same name
 */

const token = process.env.TELEGRAM_BOT_TOKEN;
const site = (process.env.TRASPOTIFY_BASE_URL || 'https://traspotify.vercel.app').replace(/\/+$/, '');
const secret = process.env.TELEGRAM_WEBHOOK_SECRET || '';
const command = process.argv[2] || 'set';

if (!token) {
  console.error('TELEGRAM_BOT_TOKEN is required (get it from @BotFather).');
  process.exit(1);
}

const call = async (method, payload) => {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: payload ? JSON.stringify(payload) : undefined,
  });
  const data = await response.json();
  console.log(`${method}:`, JSON.stringify(data.result ?? data, null, 2));
  return data;
};

if (command === 'info') {
  await call('getMe');
  await call('getWebhookInfo');
} else if (command === 'delete') {
  await call('deleteWebhook', { drop_pending_updates: true });
} else {
  await call('getMe');
  await call('setWebhook', {
    url: `${site}/api/telegram`,
    secret_token: secret || undefined,
    allowed_updates: ['message', 'callback_query'],
    drop_pending_updates: true,
    max_connections: 40,
  });
  await call('setMyCommands', {
    commands: [
      { command: 'start', description: 'ចាប់ផ្ដើម / ស្វែងរកបទ' },
      { command: 'help', description: 'របៀបប្រើ bot' },
      { command: 'app', description: 'ទាញយក Traspotify APK' },
      { command: 'privacy', description: 'គោលការណ៍ឯកជនភាព' },
    ],
  });
  await call('setMyShortDescription', {
    short_description: 'វាយឈ្មោះបទ → រើសក្នុង ៥ បទ → ស្តាប់/ទាញយកពី Traspotify 🎵',
  });
  await call('setMyDescription', {
    description:
      'Traspotify Music Bot — វាយឈ្មោះបទ ឬសិល្បករ ហើយ bot បង្ហាញ ៥ បទឱ្យរើស។ ពេលរើសរួច បញ្ជីទាំង ៥ នឹងលុបចេញ ហើយបទដែលរើសនឹងផ្ញើមកជាមួយប៊ូតុងស្តាប់/ទាញយកពី Traspotify។',
  });
  await call('getWebhookInfo');
}
