# ការធ្វើឱ្យ Traspotify រលូន (v1.10.19 → v1.10.21)

«រលូន» មានន័យថា **រាល់ frame ត្រូវចេញទាន់ពេល**។ ឯកសារនេះកត់ត្រាអ្វីដែលយើងបានធ្វើ
នៅ v1.10.19 និងអ្វីដែលមានស្រាប់តាំងពីមុន។

## ១. អ្វីដែលមានស្រាប់ (មិនបានប៉ះ)

ពិនិត្យកូដហើយ ឃើញថាមូលដ្ឋានល្អរួចហើយ ដូច្នេះមិនកែឡើងវិញទេ៖

- **Baseline Profile**: `android/app/src/main/baseline-prof.txt` គ្របលើ package ទាំងអស់របស់យើង
  (`HSPLcom/music/traspotify/**->**(**)**`) ហើយ APK មាន `assets/dexopt/baseline.prof` +
  `.profm` — កូដត្រូវ compile AOT តាំងពីដំឡើង មិនរត់តាម interpreter ។
- **R8 full mode + `isShrinkResources`** បើករួច។
- **Haze** សាមញ្ញត្រឹម `inputScale = 0.33` (មិនមែន full-res)។
- **Mesh gradient** មិនវិលជុំពេញអេក្រង់ (settle តែម្តង) — ការបិទមួយធំជាងគេ។
- **`ComposeUiFlags.isAdaptiveRefreshRateEnabled = false`** (កាត់ stack walk របស់ Samsung ២ ដង/frame)។
- **High performance mode** ជា default បើក → ស្នើ refresh rate ខ្ពស់ (90/120Hz)។
- **Startup**: init ធ្ងន់ៗ (SourceRegistry, Downloads, CanvasCache) រត់លើ thread ដោយឡែក។

## ២. អ្វីដែលបានបន្ថែម — 「Smooth mode」ស្វ័យប្រវត្តិ

បញ្ហាពិត៖ app មិនដែលដឹងថាឧបករណ៍ខ្សោយ។ `highPerformanceMode` default ជា **បើក**
ដែល *បង្ខំ* ឱ្យប្រើ blur ផ្ទាល់រស់ និង mesh វិល — លើទូរស័ព្ទ ២GB នោះជាការធ្វើឱ្យ
ដំណើរការធ្ងន់ជាងគេតាំងពីដំបូង។

### ២.១ `DeviceBudget` — ជ្រើស default តាមឧបករណ៍

`android/app/src/main/java/com/music/traspotify/perf/DeviceBudget.kt`
វាស់ម្តងពេលចាប់ផ្តើម (`ActivityManager.isLowRamDevice`, RAM < 3.5GB, battery saver)។
បើខ្សោយ → default ថ្មី (អ្នកប្រើប្តូរវិញបានគ្រប់ពេលក្នុង Settings)៖

| Setting | ឧបករណ៍ធម្មតា | ឧបករណ៍ខ្សោយ |
|---|---|---|
| `highPerformanceMode` | បើក | **បិទ** |
| `reduceAnimation` | បិទ | **បើក** |
| `reduceDynamicBlur` | បិទ | **បើក** (គ្មាន live backdrop sampling) |
| `glassPerformance` | បិទ | **បើក** |

### ២.២ FPS នៅលើអេក្រង់ (v1.10.20)

ជ្រុងខាងស្តាំខាងលើ បង្ហាញ៖

```
● 118 FPS · 2% · 11.4ms
```

- **FPS** — វាស់ចន្លោះរវាង frame (ចន្លោះ 16.7ms = 60FPS) មិនមែនរាប់ frame ក្នុង ១ វិនាទី
  ទេ — ព្រោះការរាប់បែបនោះឱ្យលេខ «៣០ FPS» ពេលអេក្រង់នៅស្ងៀមពាក់កណ្តាលវិនាទី
  ទោះ frame ទាំងអស់មកទាន់ពេល (នេះជាមូលហេតុលេខលោតរវាង 60 និង 48)
- **%** — ភាគរយ frame ដែលធ្លាក់ vsync
- **ms** — frame យឺតបំផុតក្នុងវិនាទីនោះ
- **ចំណុចពណ៌** — បៃតង = ធម្មតា · លឿង = smooth mode កំពុងធ្វើការ

បើក/បិទបានក្នុង Settings → Performance → «បង្ហាញ FPS» (default បើក)។

**ហេតុអ្វីប្រើ `Window.OnFrameMetricsAvailableListener` មិនមែន `Choreographer`:**
meter បែប Choreographer *សុំ* frame មួយរាល់ vsync ដូច្នេះ app មិនដែលទំនេរ
ហើយលេខដែលបានគឺ refresh rate របស់អេក្រង់ មិនមែនអ្វីដែល UI គូរទេ។
FrameMetrics ប្រាប់តែ frame ដែល *គូរពិត* ហើយមកលើ thread ដោយឡែក
(`HandlerThread`) ដូច្នេះការវាស់មិនយកពេលពី frame ដែលវាវាស់។

### ២.៣ `FrameWatchdog` — វាស់ frame ពិត ហើយបន្ថយភ្លាម

`android/app/src/main/java/com/music/traspotify/perf/FrameWatchdog.kt` +
`sharedUi/.../ui/components/FrameBudget.kt`

- ប្រើ `Choreographer.FrameCallback` — នាឡិកា vsync ដូច Compose ដែរ ដូច្នេះវាស់
  ចន្លោះ frame ពិត រួមទាំង frame ដែលធ្លាក់។
- frame ចាត់ថាធ្លាក់ បើលើស **1.35×** vsync (60Hz → 22.5ms; 120Hz → 11.2ms)។
- សម្រេចរាល់ **24 frame** ម្តង៖ បើ ≥ **25%** ធ្លាក់ → បន្ថយ; បើ ≤ **5%** → ត្រឡប់ធម្មតា។
- ចន្លោះ > 200ms (app ទៅ background) → មិនរាប់បញ្ចូល។
- រត់តែពេល `ON_RESUME` (មិនវាស់ពេលនៅ background)។

មាន **ពីរថ្នាក់** (v1.10.21)៖

| ផ្ទៃ | ធម្មតា | ថ្នាក់ ១ (លឿង) | ថ្នាក់ ២ (ក្រហម) |
|---|---|---|---|
| Haze (mini player, nav bar, dialog) | sample `0.33` | `0.22` | `0.22` |
| Mesh gradient | រសាត់/ផ្លាស់ពណ៌ | នៅស្ងៀម + blur 0.6× | នៅស្ងៀម + blur **0.35×** |
| Page ត្រូវ record ជា layer ឱ្យ glass sample | បើក | បើក | **បិទ** (សន្សំ draw pass ទាំងមូល) |
| ស្នើ refresh rate ខ្ពស់ | បើក | បើក | **បិទ** (ចៀសវាង mode switch) |

- ថ្នាក់ ១៖ jank ≥ 20% ក្នុងវិនាទីមួយ
- ថ្នាក់ ២៖ jank ≥ 20% បីវិនាទីជាប់គ្នា
- ត្រឡប់មកវិញ៖ jank ≤ 5% បីវិនាទីជាប់គ្នា (ម្តងមួយថ្នាក់)

ក៏មាន switch «**Smooth អតិបរមា**» ក្នុង Settings → Performance (v1.10.21)
សម្រាប់បង្ខំឱ្យប្រើផ្លូវស្រាលទាំងអស់ភ្លាមៗ។

រូបរាងដូចដើម ព្រោះ blur ធំលាក់ភាពខុសគ្នានៃ resolution ។

### ២.៤ អ្វីដែលបន្ថែមសម្រាប់ការអូស (v1.10.20)

| ការផ្លាស់ប្តូរ | ហេតុអ្វី |
|---|---|
| Coil memory cache `0.25 → 0.35` នៃ heap (ឧបករណ៍ធម្មតា) | រូបភាពនៅក្នុង memory = គ្មាន decode ពេលអូសត្រឡប់; ឧបករណ៍ខ្សោយរក្សា 0.25 |
| Coil disk cache `150 → 250 MB` | រូបភាពចាស់មិនបាច់ទាញពី network ម្តងទៀត |
| `android:largeHeap="true"` | cache ធំដោយគ្មាន GC pause កណ្តាលការអូស |

## ៣. អ្វីដែលនៅសល់ (ត្រូវវាស់លើឧបករណ៍ពិត)

- **Macrobenchmark** (`androidx.benchmark.macro`) លើ API 33+: វាស់ cold start និង
  frame timing ពិត ដើម្បីកំណត់ threshold របស់ watchdog ឱ្យត្រូវ។
- **`LoadingStrategy.CacheFirst`/shared element** ក្នុង list ធំ — ត្រូវមើល jank trace សិន។
- **onnxruntime**: ការផ្ទុក runtime ធំ (12.9MB) មិនប៉ះពាល់ frame តែប៉ះពាល់
  ពេលដំឡើង/ចាប់ផ្តើម (មើល `android/docs/size.md`)។
