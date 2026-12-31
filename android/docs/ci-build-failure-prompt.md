Copy everything below the line into another AI assistant (or send it to a
developer who has a JDK + Android SDK). It is written as a self-contained task:
it states the symptom, the measurements already taken, what has been ruled out,
and what a correct answer has to satisfy.

Khmer version of this hand-off, same content: [`ci-build-failure-prompt-km.md`](ci-build-failure-prompt-km.md).

---

# Task: find why AGP sees no `compileSdk` and no `namespace` for `:app`

**Repository:** `github.com/pheak9328-cmd/TraAi` (`main`, merge commit `5383be3`).
The Android project lives in `android/`.

**Goal:** make `./gradlew :app:assembleProdDebug` (and `:app:assembleProdRelease`)
configure successfully on a GitHub Actions `ubuntu-24.04` runner. Do not
restructure the project, do not change application code, do not delete flavours,
build types, splits or signing configs. A workaround that only patches CI is
acceptable *only* if it is documented as such — the preference is a real fix.

## Symptom

```
* What went wrong:
A problem occurred configuring project ':app'.
> Android Gradle Plugin: project ':app' does not specify `compileSdk` in build.gradle.kts
```

Stack: `com.android.build.gradle.internal.plugins.BasePlugin.createAndroidTasks(BasePlugin.kt:654)`
called from `com.android.build.gradle.internal.plugins.CrashReporting$afterEvaluate`,
wrapped in `org.gradle.api.ProjectConfigurationException`, caused by
`com.android.builder.errors.EvalIssueException`. It is the **only** error in the
log; no warning precedes it.

`android/app/build.gradle.kts` plainly contains, as the first statements of its
`android { }` block:

```kotlin
android {
    namespace = "com.music.traspotify"
    compileSdk = 37
```

## Measurements already taken (all on CI, all reproducible)

* An init script (`gradle.beforeProject { p -> p.afterEvaluate { … } }`, Groovy,
  passed with `-I`) reading the extension reflectively **before** AGP's own
  `afterEvaluate` callback ran:

  ```
  PROBE :app: ext=BaseAppModuleExtension_Decorated
  PROBE :app: CompileSdk=null CompileSdkVersion=null CompileSdkPreview=null
  ```

  So the plugin is applied and the extension exists, but **the `android { }` block
  has not landed in it**.

* The same init script then invoked `compileSdkVersion("android-37")` on that
  extension. AGP accepted it and moved to the next missing value:

  ```
  > Could not create an instance of type com.android.build.api.variant.impl.ApplicationVariantBuilderImpl.
     > Namespace not specified. Specify a namespace in the module's build file
  ```

  `namespace` is the *first* statement of the same block. Both values missing.

* The build prints `> Configure project :app`, i.e. Gradle reports configuring
  that project, and there is **no Kotlin script compilation error** in the log.
  When the script really fails to compile (tested deliberately), Gradle prints
  `e: file:///…/app/build.gradle.kts:LINE:COL: …` — no such line appears in the
  failing runs.

## Ruled out, each with its own CI run

| Hypothesis | Experiment | Outcome |
| --- | --- | --- |
| Runner SDK layout (image ships only `platforms/android-37.0/.1/.2`, no plain `android-37`; `platforms;android-37` installs 0 packages) | built a synthetic `platforms/android-37` (copy of the real one, `MinorApiLevel`/`ExtensionLevel` stripped, `package.xml` and `source.properties` rewritten to `AndroidVersion.ApiLevel=37`) | identical error |
| The value 37 | `sed` to `compileSdk = 36` | identical error |
| Task/variant specific | ran `:app:assembleProdRelease` (the release pipeline's command) | identical error |
| This branch's changes | checked out the app script at its base revision `de6718e` | identical error |
| AGP too old to know API 37 | AGP `8.10.1 → 8.13.0` **and** wrapper `8.11.1 → 8.13` | identical error |
| Stale Gradle cache / poisoned script cache | ran with no Gradle cache restored at all | identical error |
| Commented-out block, duplicated `android { }`, early `return`, unclosed `/*`, triple-quoted string swallowing the block | read the file, counted block comments, listed every top-level statement before line 121 | all clean |

## Environment

* `ubuntu-24.04`, JDK 17 (temurin), `ANDROID_HOME=/usr/local/lib/android/sdk`,
  platforms present: `android-34 … android-36.1, -37.0, -37.1, -37.2`,
  build-tools up to `37.0.0`.
* Versions in the tree: AGP **8.10.1**, Gradle wrapper **8.11.1**, Kotlin
  **2.3.20**, Compose Multiplatform **1.10.3**.
* `android/gradle.properties`: `org.gradle.jvmargs=-Xmx4096m …`,
  `android.useAndroidX=true`, `android.nonTransitiveRClass=true`,
  `android.suppressUnsupportedCompileSdk=36,37`. No configuration cache.
* `compileSdk` per module: `app` 37, `tv` 37, `shared` 36, `sharedUi` 36,
  `wearos` 36. `targetSdk` 36, `minSdk` 26.
* `android/settings.gradle.kts` includes `:app`/`:tv`/`:wearos` **only when**
  `local.properties` `sdk.dir`, `ANDROID_HOME` or `ANDROID_SDK_ROOT` names an
  existing directory; CI writes `local.properties` with `sdk.dir=$ANDROID_HOME`
  before building.
* `android/build.gradle.kts` has a `buildscript { repositories { google() }
  dependencies { classpath("com.android.tools:r8:8.13.23") } }` block (deliberate
  R8 override, see its comment) and a `plugins { … version "8.10.1" apply false }`
  block. It has **no** `subprojects {}` / `allprojects {}`.
* There is no `buildSrc`, no `build-logic`, no `init.gradle` in the repo.
* The API-37 quote in `app/build.gradle.kts` comment ("InnerTubeX's AAR requires
  compiling against 37") is why 37 cannot simply be lowered.

## Constraints on the answer

* Must work on a stock GitHub Actions `ubuntu-24.04` runner with the SDK that is
  installed there, without network access beyond `dl.google.com` / Maven Central
  / the Gradle plugin portal.
* Must keep the existing variant names (`prodDebug`, `prodRelease`), the ABI
  splits, the signing configs and the fixed debug keystore.
* Must not add a client secret to the APK, and must not change OAuth behaviour.
* State the root cause explicitly. If it cannot be determined without an
  interactive session, say which single experiment would decide it, and give the
  exact commands for that experiment (the debugging environment has no JDK).

## Useful verification facts

* Workflows: `.github/workflows/traspotify-ci.yml` (`Verify`: web typecheck +
  tests, then `:app:assembleProdDebug`, `:app:testProdDebugUnitTest`,
  `:sharedUi:jvmTest`) and `.github/workflows/traspotify-apk.yml` (`Traspotify APK`,
  `main` only: `:app:assembleProdRelease`, release unit tests, signature check,
  self-host, release). Both have `workflow_dispatch`, so a run can be started with
  `gh workflow run traspotify-ci.yml --ref <branch>`.
* Last known-good run: **8 December 2026** on `main`, with the same
  `compileSdk = 37` — so the breakage is newer than that date and outside the
  branch that is currently red.
* Raw job logs are sometimes not downloadable (`gh run view --log-failed` returns
  `EOF`); the failure window is mirrored into check-run annotations by the
  workflow's `Annotate failures` step, and `gh api
  repos/{owner}/{repo}/check-runs/{id}/annotations` reads it.
* Prior write-up with the same evidence: `android/docs/ci-build-failure.md`.
