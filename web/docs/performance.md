# ទំហំ និងល្បឿន (Performance)

គោលដៅ៖ បើកលឿន ប្រើ data តិច ហើយដំណើរការបានលើ 4G ខ្សោយ។ ឯកសារនេះកត់ត្រាអ្វីដែល **បានធ្វើរួច** និង លេខវាស់ពិតៗ។

---

## 1. Minify ពេល Build (បានធ្វើរួច)

Vite minify app bundle ស្រាប់ ប៉ុន្តែឯកសារនៅ `app/public/` (download.html, privacy.html, convert.html) និង Service Worker ត្រូវចម្លងទាំង comment និង indent។

`web/scripts/minify-dist.mjs` រត់ **ក្រោយ** `vite build` ហើយកែតែឯកសារក្នុង `app/dist/` (source នៅអានបានដូចដើម)៖

- HTML — លុប comment, indentation, បន្ទាត់ទទេ, និង whitespace រវាង tag ដែលមាន line break
- CSS — លុប comment, បង្រួម rule, លុប space ជុំវិញ `{ } ; ,` និងក្រោយ `:` ក្នុង declaration
- JS — លុប comment និង indentation, **រក្សា line break** (ព្រោះ ASI ពឹងលើវា)

```bash
pnpm build:site     # build + minify
node scripts/minify-dist.mjs --report   # មើលលេខវាស់
```

### លទ្ធផលវាស់ (bytes ពិត, មិនមែនចំនួនតួអក្សរ)

| ឯកសារ | មុន (raw) | ក្រោយ (raw) | មុន (gzip) | ក្រោយ (gzip) |
| --- | --- | --- | --- | --- |
| convert.html | 26,449 B | 23,644 B | 8.4 kB | 7.7 kB |
| download.html | 12,366 B | 11,086 B | 4.1 kB | 3.9 kB |
| index.html | 3,8xx B | 3,322 B | 1.4 kB | 1.2 kB |
| privacy.html | 3,8xx B | 3,5xx B | 1.7 kB | 1.7 kB |
| sw.js | 4,4xx B | 3,312 B | 1.5 kB | 1.1 kB |

សរុប៖ **−6.0 kB raw · −1.5 kB gzipped** ក្នុងមួយដងផ្ទុកទំព័រ static។

### លើ Production (Vercel, brotli)

| ទំព័រ | Transfer មុន | Transfer ក្រោយ | សន្សំ |
| --- | --- | --- | --- |
| `/convert` | 9,210 B | **8,464 B** | −746 B (−8.1%) |
| `/download` | 4,428 B | **4,200 B** | −228 B (−5.1%) |
| `/home` (HTML) | 1,676 B | **1,304 B** | −372 B (−22.2%) |

## 2. លុប Google Fonts (បានធ្វើរួច)

ដក `fonts.googleapis.com` (preconnect ×2, preload, stylesheet, noscript) និង `DM Sans` ចេញពី `app/index.html`។
ផលប្រយោជន៍៖ មិនមាន DNS + TLS ទៅ third-party, មិនមាន render dependency ខាងក្រៅ, សន្សំ font payload លើ 4G។
អក្សរខ្មែរមិនពាក់ព័ន្ធ — SF Pro woff2 មាន `unicode-range` មិនគ្របដណ្តប់ U+1780–17FF, ដូច្នេះខ្មែរប្រើ font ប្រព័ន្ធដូចដើម។

## 3. អ្វីដែលមានស្រាប់ (ពិនិត្យហើយ)

- **Brotli** បើកលើ Vercel (`content-encoding: br`) — `/home` HTML ត្រឹម 1.3 kB
- **App startup**៖ 18 assets = **~206 kB brotli** (index + react + player + queries …)
- **Shaka player** (756 kB raw / ~247 kB gzip) — **lazy**: `state/player.ts` ធ្វើ `await import('@/playback/youtube/engine')` តែពេលចាក់បទដំបូង
- **ffmpeg.wasm 32 MB** — load តែពេលចុចបម្លែងក្នុង `/convert`, cache ១ ឆ្នាំ (`immutable`)
- **/assets, /ffmpeg, /models** — `Cache-Control: immutable, max-age=31536000`
- **Service Worker** `traspotify-shell-v9` — cache-first សម្រាប់ assets, SWR សម្រាប់ shell

## 4. ជំហានបន្ទាប់ (មិនទាន់ធ្វើ — ត្រូវការការសម្រេច)

| # | ការងារ | សន្សំបាន |
| --- | --- | --- |
| 1 | បំបែក playback engine ជា 2៖ `IframeEngine` (ស្រាល, គ្មាន shaka) និង `YouTubeEngine` (មាន shaka) — អ្នកប្រើគ្មាន extension នឹងមិនទាញ shaka ទាល់តែសោះ | ~247 kB ក្នុងចាក់បទដំបូង |
| 2 | Subset SF Pro woff2 ត្រឹម Latin (បច្ចុប្បន្ន 96 kB + 110 kB) | ~150 kB |
| 3 | បង្ហាញ “ប្រើ data ~32 MB” មុនចុចបម្លែងក្នុង `/convert` (សម្រាប់អ្នកប្រើ 4G) | បទពិសោធន៍ |
