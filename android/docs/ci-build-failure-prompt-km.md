# Prompt អំពីបញ្ហា — កំណែជាភាសាខ្មែរ

ចម្លងអត្ថបទក្រោមបន្ទាត់ ទៅឲ្យ AI មួយផ្សេង ឬ developer ដែលមាន JDK + Android SDK។
វាគ្រប់គ្រាន់ដោយខ្លួនឯង៖ រៀបរាប់ symptom, ការវាស់វែងដែលបានធ្វើរួច, អ្វីដែលបានបដិសេធ
ហើយ និងលក្ខខណ្ឌដែលចម្លើយត្រឹមត្រូវត្រូវបំពេញ។ (កំណែអង់គ្លេស៖
[`ci-build-failure-prompt.md`](ci-build-failure-prompt.md))

---

# ការងារ៖ រកមូលហេតុដែល AGP មិនឃើញ `compileSdk` និង `namespace` របស់ `:app`

**Repository:** `github.com/pheak9328-cmd/TraAi` (`main`, merge commit `5383be3`)។
Project Android ស្ថិតក្នុង `android/`។

**គោលដៅ:** ធ្វើឲ្យ `./gradlew :app:assembleProdDebug` (និង `:app:assembleProdRelease`)
ឆ្លងកាត់ដំណាក់កាល configure ដោយជោគជ័យ នៅលើ GitHub Actions runner `ubuntu-24.04`។
**មិនត្រូវ** រៀបចំ project ឡើងវិញ, មិនត្រូវកែកូដកម្មវិធី, មិនត្រូវលុប flavour,
build type, ABI split ឬ signing config ណាមួយឡើយ។ ដំណោះស្រាយដែលកែតែ CI អាចទទួលយកបាន
**លុះត្រា** មានឯកសារបញ្ជាក់ច្បាស់ថាជា workaround — ចំណង់ចំណូលចិត្តគឺដំណោះស្រាយពិត។

## រោគសញ្ញា (Symptom)

```
* What went wrong:
A problem occurred configuring project ':app'.
> Android Gradle Plugin: project ':app' does not specify `compileSdk` in build.gradle.kts
```

Stack: `com.android.build.gradle.internal.plugins.BasePlugin.createAndroidTasks(BasePlugin.kt:654)`
ហៅចេញពី `com.android.build.gradle.internal.plugins.CrashReporting$afterEvaluate`,
រុំដោយ `org.gradle.api.ProjectConfigurationException`, បង្កដោយ
`com.android.builder.errors.EvalIssueException`។ វាជា **error តែមួយគត់** ក្នុង log;
គ្មាន warning ណាមួយមុនវាទេ។

`android/app/build.gradle.kts` មានយ៉ាងច្បាស់ ជាប្រយោគដំបូងៗនៃ `android { }`៖

```kotlin
android {
    namespace = "com.music.traspotify"
    compileSdk = 37
```

## ការវាស់វែងដែលបានធ្វើរួច (លើ CI, អាចបង្កើតឡើងវិញបាន)

* Init script មួយ (`gradle.beforeProject { p -> p.afterEvaluate { … } }`, ជា Groovy, ដាក់តាម `-I`)
  អាន extension ដោយ reflection **មុន** callback `afterEvaluate` របស់ AGP៖

  ```
  PROBE :app: ext=BaseAppModuleExtension_Decorated
  PROBE :app: CompileSdk=null CompileSdkVersion=null CompileSdkPreview=null
  ```

  ដូច្នេះ plugin ត្រូវបាន apply ហើយ extension មាន — ប៉ុន្តែ **block `android { }` មិនបានចូលទៅក្នុងវា**។

* Init script ដដែលនោះ បន្ទាប់មកហៅ `compileSdkVersion("android-37")` លើ extension នោះ។
  AGP ទទួលយក ហើយបន្តទៅតម្លៃដែលខ្វះបន្ទាប់៖

  ```
  > Could not create an instance of type com.android.build.api.variant.impl.ApplicationVariantBuilderImpl.
     > Namespace not specified. Specify a namespace in the module's build file
  ```

  `namespace` គឺជា **ប្រយោគទីមួយ** នៃ block ដដែល។ តម្លៃទាំងពីរខ្វះ។

* Build print `> Configure project :app` — មានន័យថា Gradle កំពុង configure project នោះ —
  ហើយ **គ្មាន error compile Kotlin script** ក្នុង log។ ពេល script compile បរាជ័យពិតប្រាកដ
  (បានសាកដោយចេតនា) Gradle print `e: file:///…/app/build.gradle.kts:LINE:COL: …` —
  បន្ទាត់បែបនោះមិនមាននៅក្នុង run ដែលក្រហមទេ។

## អ្វីដែលបានបដិសេធ នីមួយៗដោយ run ដាច់ដោយឡែក

| សម្មតិកម្ម | ការពិសោធន៍ | លទ្ធផល |
| --- | --- | --- |
| ការរៀបចំ SDK លើ runner (image មានតែ `platforms/android-37.0/.1/.2`, គ្មាន `android-37` ធម្មតា; `platforms;android-37` ដំឡើងបាន 0 package) | បង្កើត `platforms/android-37` សិប្បនិម្មិត (copy របស់ពិត, លុប `MinorApiLevel`/`ExtensionLevel`, សរសេរ `package.xml` និង `source.properties` ជា `AndroidVersion.ApiLevel=37`) | error ដូចគ្នា |
| តម្លៃ 37 | `sed` ទៅ `compileSdk = 36` | error ដូចគ្នា |
| អាស្រ័យលើ task/variant | រត់ `:app:assembleProdRelease` (command របស់ release pipeline) | error ដូចគ្នា |
| ការផ្លាស់ប្ដូររបស់ branch នេះ | យក script ត្រឡប់ទៅ base revision `de6718e` | error ដូចគ្នា |
| AGP ចាស់ពេកមិនស្គាល់ API 37 | AGP `8.10.1 → 8.13.0` **និង** wrapper `8.11.1 → 8.13` | error ដូចគ្នា |
| Gradle cache ចាស់ / script cache ខូច | រត់ដោយមិន restore Gradle cache ទាល់តែសោះ | error ដូចគ្នា |
| Block ត្រូវ comment, `android { }` ស្ទួន, `return` មុនកាល, `/*` មិនបិទ, string បីសញ្ញាកាត់ block | អាន file, រាប់ block comment, រាយគ្រប់ statement កម្រិតកំពូលមុនបន្ទាត់ 121 | ស្អាតទាំងអស់ |

## Environment

* `ubuntu-24.04`, JDK 17 (temurin), `ANDROID_HOME=/usr/local/lib/android/sdk`,
  platforms មាន៖ `android-34 … android-36.1, -37.0, -37.1, -37.2`, build-tools ដល់ `37.0.0`។
* Version ក្នុង tree៖ AGP **8.10.1**, Gradle wrapper **8.11.1**, Kotlin **2.3.20**,
  Compose Multiplatform **1.10.3**។
* `android/gradle.properties`: `org.gradle.jvmargs=-Xmx4096m …`,
  `android.useAndroidX=true`, `android.nonTransitiveRClass=true`,
  `android.suppressUnsupportedCompileSdk=36,37`។ គ្មាន configuration cache។
* `compileSdk` តាម module៖ `app` 37, `tv` 37, `shared` 36, `sharedUi` 36, `wearos` 36។
  `targetSdk` 36, `minSdk` 26។
* `android/settings.gradle.kts` include `:app`/`:tv`/`:wearos` **តែពេល**
  `local.properties` `sdk.dir`, `ANDROID_HOME` ឬ `ANDROID_SDK_ROOT` ចង្អុលទៅ directory ដែលមានពិត;
  CI សរសេរ `local.properties` ជាមួយ `sdk.dir=$ANDROID_HOME` មុន build។
* `android/build.gradle.kts` មាន block `buildscript { repositories { google() }
  dependencies { classpath("com.android.tools:r8:8.13.23") } }` (override R8 ដោយចេតនា,
  មើល comment ក្នុងឯកសារ) និង block `plugins { … version "8.10.1" apply false }`។
  **គ្មាន** `subprojects {}` / `allprojects {}`។
* គ្មាន `buildSrc`, គ្មាន `build-logic`, គ្មាន `init.gradle` ក្នុង repo។
* ហេតុដែលមិនអាចបន្ថយ 37 បាន៖ comment ក្នុង `app/build.gradle.kts` បញ្ជាក់ថា
  AAR របស់ InnerTubeX តម្រូវឲ្យ compile លើ 37។

## លក្ខខណ្ឌចំពោះចម្លើយ

* ត្រូវរត់បានលើ GitHub Actions `ubuntu-24.04` ធម្មតា ជាមួយ SDK ដែលមានស្រាប់
  ដោយគ្មាន network ក្រៅពី `dl.google.com` / Maven Central / Gradle plugin portal។
* ត្រូវរក្សា variant ដែលមាន (`prodDebug`, `prodRelease`), ABI splits, signing configs
  និង fixed debug keystore។
* មិនត្រូវដាក់ client secret ក្នុង APK, មិនត្រូវប្ដូរឥរិយាបថ OAuth។
* ត្រូវបញ្ជាក់ **root cause** ឲ្យច្បាស់។ បើមិនអាចកំណត់បានដោយគ្មាន interactive session,
  ត្រូវប្រាប់ **ការពិសោធន៍តែមួយ** ដែលអាចសម្រេចរឿងនេះ ព្រមទាំង command ជាក់លាក់
  (បរិស្ថាន debug បច្ចុប្បន្នគ្មាន JDK)។

## ព័ត៌មានសម្រាប់ verify

* Workflow៖ `.github/workflows/traspotify-ci.yml` (`Verify`៖ web typecheck + tests,
  បន្ទាប់មក `:app:assembleProdDebug`, `:app:testProdDebugUnitTest`, `:sharedUi:jvmTest`)
  និង `.github/workflows/traspotify-apk.yml` (`Traspotify APK`, តែ `main`៖
  `:app:assembleProdRelease`, release unit tests, signature check, self-host, release)។
  ទាំងពីរមាន `workflow_dispatch` ដូច្នេះអាចបើក run ដោយ
  `gh workflow run traspotify-ci.yml --ref <branch>`។
* Run ចុងក្រោយដែលជោគជ័យ៖ **8 ធ្នូ 2026** លើ `main` ជាមួយ `compileSdk = 37` ដូចគ្នា —
  ដូច្នេះបញ្ហាកើតក្រោយថ្ងៃនោះ និងនៅក្រៅ branch ដែលក្រហមตอนនេះ។
* ជួនកាល log មិនអាច download បាន (`gh run view --log-failed` ត្រឡប់ `EOF`);
  step `Annotate failures` ក្នុង workflow បញ្ចូលផ្នែកសំខាន់ទៅ check-run annotation
  ហើយអានវាបានតាម `gh api repos/{owner}/{repo}/check-runs/{id}/annotations`។
* ឯកសារភស្តុតាងមុន៖ `android/docs/ci-build-failure.md`។
