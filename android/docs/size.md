# ការបង្រួមទំហំ APK របស់ Traspotify (v1.10.14 → v1.10.16)

ឯកសារនេះកត់ត្រាការវាស់វែងពិត និងអ្វីដែលបានកាត់ចេញ ដើម្បីកុំឱ្យមានការថយក្រោយ
(regression) នៅជំនាន់បន្ទាប់។

## លទ្ធផលសង្ខេប

| ឯកសារ | ទំហំ | ធៀបនឹង v1.10.14 |
| --- | --- | --- |
| `Traspotify.apk` (universal) v1.10.14 | 87,605,041 B (83.5 MB) | — |
| `Traspotify.apk` (universal) v1.10.16 | 54,011,510 B (51.5 MB) | **−33.6 MB (−38%)** |
| `Traspotify-v1.10.16_arm64-v8a.apk` | 39,871,966 B (38.0 MB) | **−47.7 MB (−54%)** |
| `Traspotify-v1.10.16_armeabi-v7a.apk` | 33,170,020 B (31.6 MB) | −56.1 MB (−64%) |

គេហទំព័រ `/download` ចុចរួចទាញយក **arm64-v8a split** ជាលំនាំដើម (ទូរស័ព្ទភាគច្រើន
ចាប់ពីឆ្នាំ ២០១៧ គឺ 64-bit)។ អ្នកដែលមានទូរស័ព្ទចាស់ 32-bit អាចប្រើតំណ
`/api/download?abi=universal` ឬ `?abi=armv7` នៅក្រោមប៊ូតុងទាញយក។

## អ្វីដែលបានកាត់ — v1.10.15

1. **ABI របស់ emulator (x86 / x86_64)** — `splits.abi` បានកំណត់ត្រឹម
   `armeabi-v7a`, `arm64-v8a` ហើយ `packaging.jniLibs.excludes` កាត់
   `lib/x86/**`, `lib/x86_64/**` ចេញពី universal APK (ព្រោះ
   `isUniversalApk` ទាញ ABI ទាំងអស់ពី dependency)។
   **សន្សំ ~25 MB** (`lib/x86_64` 22.15 MB + `lib/x86` 2.99 MB)។
2. **ពុម្ពអក្សរ SF Pro Display** — កាត់ចេញតែ glyph ដែល UI ប្រើពិត
   (Latin + Cyrillic + Greek, សញ្ញាកាកបាទ, រូបិយប័ណ្ណ, ព្រួញ, U+2700–27BF)
   ដោយ `fonttools pyftsubset`។ 10.95 MB → 1.54 MB, **សន្សំ ~9.4 MB**។
   (ភាសាខ្មែរប្រើពុម្ពអក្សរប្រព័ន្ធ Android ដូចដើម។)

## អ្វីដែលបានកាត់ — v1.10.16

3. **Per-ABI split ត្រូវបានផ្សព្វផ្សាយ** — កាលពីមុន release មានតែ universal
   APK ដែលដាក់ native lib ទាំង 32-bit និង 64-bit។ ឥឡូវ release មាន
   `Traspotify-v…_arm64-v8a.apk` និង `_armeabi-v7a.apk` ហើយគេហទំព័រ
   ព្រមទាំង in-app updater (`AppUpdateChecker.selectUpdateApk`) ជ្រើសយក
   split ដែលត្រូវនឹង ABI របស់ឧបករណ៍។ **សន្សំ ~14 MB សម្រាប់ arm64**។

## ទម្ងន់ដែលនៅសល់ (v1.10.16, universal, ទំហំបង្ហាប់ក្នុង APK)

| ផ្នែក | ទំហំ | កំណត់សម្គាល់ |
| --- | --- | --- |
| `lib/arm64-v8a` | 19.77 MB | `libonnxruntime.so` 12.88 MB + `libffmpegJNI.so` 2.01 MB + `libconscrypt_jni.so` 2.01 MB + … |
| `lib/armeabi-v7a` | 13.40 MB | onnxruntime 8.50 MB + ffmpeg 1.84 MB + conscrypt 1.22 MB |
| `classes*.dex` | 8.29 MB | R8 + `isShrinkResources` បើករួច |
| `res/` | 4.24 MB | ពុម្ពអក្សរ subset នៅក្នុងនេះ |
| `resources.arsc` | 2.92 MB | មាន 20 `values-*` locale |
| `assets/wear/TraspotifyWear.apk` | 2.16 MB | កម្មវិធីនាឡិកា ដាក់បញ្ចូលដើម្បីដំឡើងតាម Data Layer |

## ឱកាសបន្ថែម (មិនទាន់ធ្វើ)

- **`assets/wear/TraspotifyWear.apk` (2.16 MB)**: ផ្ទុកជា release asset ដោយឡែក
  ហើយទាញយកពេលអ្នកប្រើភ្ជាប់នាឡិកា។ ត្រូវកែ `WatchInstaller`.
- **`libconscrypt_jni.so` (3.2 MB ទាំងពីរ ABI)**: បើ TLS របស់ប្រព័ន្ធគ្រប់គ្រាន់
  សម្រាប់ minSdk 26 អាចដក Conscrypt ចេញបាន — ត្រូវសាកល្បង handshake
  ជាមួយ server ពិតជាមុន។
- **`resources.arsc` (~1 MB)**: កាត់ locale មកត្រឹម `km` + `en`
  (`androidResources.localeFilters`) — ប៉ុន្តែបាត់បង់ការបកប្រែ ១៩ ភាសា។
- **onnxruntime (21.4 MB ទាំងពីរ ABI)**: ៤២% នៃ APK។ បើ build ORT កំណែ
  minimal/reduced-ops សម្រាប់តែ Automix អាចថយចុះច្រើន ប៉ុន្តែត្រូវ build ដោយឡែក
  (យូរម៉ោង) និងត្រូវសាកល្បង model ទាំងពីរ។

## របៀបវាស់ឡើងវិញ

```bash
curl -sSL -o /tmp/t.apk \
  https://github.com/pheak9328-cmd/TraAi/releases/download/v1.10.16/Traspotify.apk
python3 - <<'EOF'
import zipfile, collections
z = zipfile.ZipFile('/tmp/t.apk'); g = collections.Counter(); tot = 0
for fi in z.infolist():
    p = fi.filename.split('/'); tot += fi.compress_size
    k = 'lib/' + p[1] if p[0] == 'lib' else (p[0] if p[0] != 'res' else 'res')
    g[k] += fi.compress_size
print('TOTAL %.2f MB' % (tot / 1048576))
for k, v in g.most_common(8): print('%8.2f MB  %s' % (v / 1048576, k))
EOF
```
