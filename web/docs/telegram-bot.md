# Traspotify Music Bot (Telegram) + Track API

Bot តេឡេក្រាមសម្រាប់ Traspotify៖ អ្នកប្រើវាយ **ឈ្មោះបទ** → bot បង្ហាញ **៥ បទ** → ពេលរើសបទមួយ **បញ្ជីទាំង ៥ លុបចេញវិញ** → បទដែលរើសផ្ញើមកវិញជាមួយប៊ូតុង **ចាក់ / ទាញយកពី Traspotify**។

## ✅ ស្ថានភាព Live

| ធាតុ | តម្លៃ |
| --- | --- |
| Bot | **@Traspotifybot** — https://t.me/Traspotifybot |
| Webhook | `https://traspotify.vercel.app/api/telegram` (secret token បានកំណត់) |
| API | `https://traspotify.vercel.app/api/song` |
| Env នៅ Vercel | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` |

Bot មិនផ្ទុកតន្ត្រីដោយខ្លួនឯងទេ — វាហៅ **Traspotify Track API** (`/api/song`) ដែលជាប្រព័ន្ធរបស់ Traspotify ដើម្បីស្វែងរក និងផ្តល់បទ។

---

## 1. ឯកសារ

| ឯកសារ | មុខងារ |
| --- | --- |
| `web/api/song.js` | **Traspotify Track API** — ស្វែងរក, metadata បទ, និងឯកសារសំឡេងពីបណ្ណាល័យផ្ទាល់ |
| `web/api/telegram.js` | Telegram webhook — ចាត់ចែង `/start`, ការស្វែងរក, កាត ៥ បទ, ការលុប, និងការផ្ញើបទ |
| `web/scripts/telegram-webhook.mjs` | ដំឡើង/ពិនិត្យ/លុប webhook + កំណត់ពាក្យបញ្ជា bot |
| `web/scripts/dev-api.mjs` | Server តូចសម្រាប់សាកល្បង API នៅម៉ាស៊ីនផ្ទាល់ (`:4180`) |
| `web/scripts/telegram-dry-run.mjs` | សាកល្បងលំហូរ bot ទាំងមូល **ដោយគ្មាន token** |
| `web/scripts/test-track-api.mjs` | សាកល្បង `/api/song` ជាមួយ YouTube Music ពិត |

---

## 2. Traspotify Track API

```
GET /api/song                             # ព័ត៌មាន API
GET /api/song?q=<អត្ថបទ>&limit=5          # ស្វែងរកបទ
GET /api/song?id=<videoId>                # metadata បទមួយ
GET /api/song?id=<videoId>&mode=file      # ឯកសារសំឡេង (បណ្ណាល័យផ្ទាល់តែប៉ុណ្ណោះ)
```

ឧទាហរណ៍៖

```bash
curl 'https://traspotify.vercel.app/api/song?q=ស៊ីន ស៊ីសាមុត&limit=5'
```

```json
{
  "ok": true,
  "query": "ស៊ីន ស៊ីសាមុត",
  "count": 5,
  "tracks": [
    {
      "id": "rPgOCNUtTjQ",
      "title": "ឧត្តមដួងចិត្ត",
      "artist": "Sinn Sisamouth",
      "album": "សុីន សុីសាមុត",
      "duration": 239,
      "durationText": "3:59",
      "thumbnail": "https://yt3.googleusercontent.com/…=w544-h544-l90-rj",
      "links": {
        "play": "https://traspotify.vercel.app/search?q=…",
        "watch": "https://music.youtube.com/watch?v=rPgOCNUtTjQ",
        "app": "https://traspotify.vercel.app/download",
        "file": "https://traspotify.vercel.app/api/song?id=rPgOCNUtTjQ&mode=file"
      }
    }
  ]
}
```

`links.play` គឺជាតំណដែលបើកបទនោះនៅក្នុង Traspotify (web app ឬ Android app)។

### អំពី `mode=file` (MP3)

- ប្រសិនបើ track មាននៅក្នុង **បណ្ណាល័យអាជ្ញាបណ្ណ** របស់ Traspotify (`AUDIO_LIBRARY_BASE/<videoId>.mp3`) → API ឆ្លើយ `302` ទៅឯកសារ `.mp3` ហើយ bot ផ្ញើវាជា **Audio / MP3** ឱ្យទាញយកបានផ្ទាល់ក្នុង Telegram។
- បើគ្មានឯកសារក្នុងបណ្ណាល័យ → API ឆ្លើយ `404 { "error": "not_in_library" }` ហើយ bot ផ្ញើកាតបទ + ប៊ូតុងទៅ Traspotify វិញ។

> API នេះ **មិន extract សំឡេងចេញពី YouTube** ទេ។ Track ទូទៅលេងក្នុង Traspotify (តាម YouTube IFrame ផ្លូវការ) — ដូច្នេះគ្មានការចម្លងឯកសារដែលខុសសិទ្ធិ។ ដើម្បីឱ្យ bot ផ្ញើ MP3 ពិត ត្រូវដាក់ឯកសារក្នុង bucket (ឧ. Supabase Storage `tracks/`) ហើយកំណត់ `AUDIO_LIBRARY_BASE`។

---

## 3. ដំឡើង Bot (៣ ជំហាន)

### ជំហាន ១ — យក Token ពី BotFather

1. បើក Telegram → ស្វែងរក **@BotFather** → `/newbot`
2. ដាក់ឈ្មោះ (ឧ. `Traspotify Music`) និង username (ឧ. `traspotify_bot`)
3. ចម្លង **token** (ទម្រង់ `123456789:AAE…`)

### ជំហាន ២ — ដាក់ Env នៅ Vercel

Vercel → Project **traspotify** → *Settings → Environment Variables* (Production):

| Name | Value |
| --- | --- |
| `TELEGRAM_BOT_TOKEN` | token ពី BotFather |
| `TELEGRAM_WEBHOOK_SECRET` | ពាក្យសម្ងាត់ចៃដន្យ (ឧ. `openssl rand -hex 24`) |

បន្ទាប់មក **Redeploy** (ឬ `git push` ធម្មតា)។

### ជំហាន ៣ — ភ្ជាប់ Webhook

```bash
cd web
TELEGRAM_BOT_TOKEN=123456789:AAE… \
TELEGRAM_WEBHOOK_SECRET=<ដូច env ខាងលើ> \
node scripts/telegram-webhook.mjs set
```

ពិនិត្យ៖

```bash
TELEGRAM_BOT_TOKEN=… node scripts/telegram-webhook.mjs info
```

បើឃើញ `"url": "https://traspotify.vercel.app/api/telegram"` → រួចរាល់។ ចូល chat ជាមួយ bot ហើយវាយ `/start`។

---

## 4. លំហូរការងារ (ដូចដែលបានស្នើ)

```
អ្នកប្រើ:  ច័ន្ទចាកមេឃ
   ↓
Bot: 🔎 កំពុងរក «ច័ន្ទចាកមេឃ» …
Bot: [កាត ១] 1️⃣ ច័ន្ទចាកមេឃ — Sinn Sisamouth & Ros Sereysothea · 3:30   [🎵 រើសបទនេះ (1)]
     [កាត ២] …
     [កាត ៣] …
     [កាត ៤] …
     [កាត ៥] …
   ↓ (អ្នកប្រើចុចកាតទី ៣)
Bot: លុបកាតទាំង ៥ (និងសារ «កំពុងរក»)
Bot: 🎧 ច័ន្ទចាកមេឃ + រូបក្រប + [▶️ ចាក់ក្នុង Traspotify] [📲 ទាញយក APK] [🔁 ស្វែងរកម្ដងទៀត]
```

- ប៊ូតុងរើសប្រើ `callback_data` ខ្លី (`p|<videoId>|<messageIds base36>`) ដូច្នេះ bot ដឹងលេខសារទាំង ៥ ដើម្បីលុប — មិនត្រូវការ database ទេ។
- បើ Telegram មិនអនុញ្ញាតលុបសារ (ឧ. ក្នុង group ដែល bot ជា admin មិនបាន) វានឹងខ្សោះសារនោះបាត់ដោយស្ងាត់ៗ ហើយបន្តផ្ញើបទជាធម្មតា។

---

## 5. សាកល្បងដោយគ្មាន Token

```bash
cd web
node scripts/dev-api.mjs 4180          # terminal ទី ១
TRASPOTIFY_API_BASE=http://127.0.0.1:4180/api/song \
  node scripts/telegram-dry-run.mjs "ច័ន្ទចាកមេឃ"   # terminal ទី ២
```

លទ្ធផលបង្ហាញកាត ៥ បទ, ប៊ូតុងរើស, ការលុបសារទាំង ៥, និងសារបទចុងក្រោយ — ទាំងអស់ដោយមិនប៉ះ Telegram ពិត។

សាកល្បង API ជាមួយ YouTube Music ពិត៖

```bash
node scripts/test-track-api.mjs "ស៊ីន ស៊ីសាមុត"
```

---

## 6. ពាក្យបញ្ជា Bot

| ពាក្យបញ្ជា | មុខងារ |
| --- | --- |
| `/start` | ស្វាគមន៍ + របៀបប្រើ |
| `/help` | ជំនួយ |
| `/app` | ទាញយក Traspotify APK |
| `/privacy` | គោលការណ៍ឯកជនភាព |

---

## 7. YouTube Data API v3 (ជាជម្រើស)

`/api/song` គាំទ្រ **YouTube Data API v3** ផ្លូវការ។ បើកំណត់ `YOUTUBE_API_KEY` នោះការស្វែងរកនឹងប្រើ `search.list` + `videos.list` ហើយបើ key អត់មាន/អស់ quota/មិនត្រឹមត្រូវ → ត្រឡប់ទៅ InnerTube ដោយស្វ័យប្រវត្តិ (មិនខូចសេវា)។

**របៀបយក key (៣ នាទី):**
1. https://console.cloud.google.com → បង្កើត Project
2. *APIs & Services → Library* → ស្វែងរក **YouTube Data API v3** → **Enable**
3. *APIs & Services → Credentials → Create credentials → API key*
4. ដាក់ក្នុង Vercel → Environment Variables: `YOUTUBE_API_KEY` = key នោះ → Redeploy

**តេស្ត:** `curl 'https://traspotify.vercel.app/api/song?q=test&limit=5'` → មើល field `"source"` (`innertube` ឬ `youtube-data-api`)។

**សំខាន់:** Data API ផ្ដល់តែ **metadata** (ចំណងជើង, ឆានែល, រយៈពេល, thumbnail, ស្ថិតិ) — **គ្មាន endpoint សម្រាប់ទាញសំឡេង/វីដេអូទេ** ហើយលក្ខខណ្ឌ YouTube ហាមមិនឱ្យបំបែកសំឡេងចេញពីវីដេអូ។ ដូច្នេះ API នេះជួយឱ្យការស្វែងរក/បញ្ជីបទឆ្លើយតបលឿន និងត្រឹមត្រូវជាង — មិនមែនជាផ្លូវសម្រាប់បម្លែងជា MP3 ទេ។
