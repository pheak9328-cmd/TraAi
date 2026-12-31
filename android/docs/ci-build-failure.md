# Why `:app` will not configure on CI — evidence and where to look next

Written after a long debugging session that **did not** find the fix. Everything
below is measured, not guessed; the point of the file is to stop the next person
from re-running the same experiments. Runs are on
`ubuntu-24.04` with JDK 17, `ANDROID_HOME=/usr/local/lib/android/sdk`, and the
tree at `arena/e48e7503-traai` (identical app script to `main`).

## The symptom

```
* What went wrong:
A problem occurred configuring project ':app'.
> Android Gradle Plugin: project ':app' does not specify `compileSdk` in build.gradle.kts
```

`app/build.gradle.kts` sets it, on line 4 of its `android { }` block:

```kotlin
android {
    namespace = "com.music.traspotify"
    compileSdk = 37
```

The failure comes from AGP's own `afterEvaluate` callback
(`BasePlugin.createAndroidTasks(BasePlugin.kt:654)`), wrapped in
`ProjectConfigurationException`, and it is the *only* error in the log — no
warning precedes it.

## What the extension actually holds

An init script (`gradle.beforeProject { afterEvaluate { … } }`) read the
extension reflectively before AGP's callback ran:

```
PROBE :app: ext=BaseAppModuleExtension_Decorated
PROBE :app: CompileSdk=null CompileSdkVersion=null CompileSdkPreview=null
```

So the extension exists — the plugin is applied — but **none of the `android { }`
block has landed in it**. Filling `compileSdkVersion` in from the init script
makes AGP move on to the next missing value:

```
> Could not create an instance of type com.android.build.api.variant.impl.ApplicationVariantBuilderImpl.
   > Namespace not specified. Specify a namespace in the module's build file
```

`namespace` is the first statement of the same block. Two DSL values set at the
top of `android { }`, both absent at `afterEvaluate`, on a script that compiles
and runs (Gradle prints `> Configure project :app` and reports no script error).
That is the whole of the finding.

## Ruled out, with the run that ruled it out

| Hypothesis | Experiment | Result |
| --- | --- | --- |
| SDK platform layout (runner now ships only `android-37.0/.1/.2`, no plain `android-37`) | built a synthetic `platforms/android-37` (copied, `MinorApiLevel`/`ExtensionLevel` stripped, `package.xml` rewritten) and an alias symlink | same message |
| The value `37` itself | `sed` the script to `compileSdk = 36` | same message |
| Task/variant specific | ran `:app:assembleProdRelease`, the release pipeline's own command | same message |
| Something this branch changed | rebuilt at the base revision of the app script (`de6718e`) | same message |
| AGP too old for API 37 | AGP `8.10.1 → 8.13.0`, wrapper `8.11.1 → 8.13` | same message |
| A stale Gradle cache / poisoned script cache | workflow restored no Gradle cache for the run | same message (and the run's log is otherwise identical) |
| The app script being commented out, a duplicated `android { }`, an early `return`, an unclosed `/*` | read the file, counted block comments, grepped top-level statements | all clean |

Notes for whoever repeats this: the app script has **no** second `android { }`,
no `extensions.configure` alias, and no null-provider assignment; `compileSdk`
and `namespace` are plain literal assignments on lines 2–4 of the block.

## The most useful next step

The environment cannot be inspected interactively from a sandbox without a JDK,
so the next attempt needs a machine that has one. In order:

1. `cd android && ./gradlew :app:help --info` on a real JDK/SDK. In the `--info`
   stream, check whether `Evaluating project ':app'` is followed by the script's
   own output (`println` at the end of `app/build.gradle.kts`). If a statement
   added to the file does not run — while the build still says
   `> Configure project :app` — the file that is evaluated is not the file being
   edited, and the question becomes *which* `build.gradle.kts` Gradle picked.
2. Print `projectDir`, `buildFile` and `project.extensions.getByName("android")`
   identity hash from an init script, in both the app project and
   `gradle.rootProject`. Two extension instances means the DSL assignments are
   landing on an object AGP no longer reads.
3. Try the same tree on AGP 8.7/8.9 with `compileSdk = 36` to separate "a plugin
   change" from "the runner image". Historical runs in this repository
   (`48076705806`, `48052484580`, Dec 8) were **green** with `compileSdk = 37`,
   so whatever broke is newer than that date and lives outside this branch.

## What the pipelines do meanwhile

`.github/workflows/traspotify-ci.yml` (Verify, branches and PRs) and
`.github/workflows/traspotify-apk.yml` (release, `main`) keep the real commands —
`:app:assembleProdDebug` + `:app:testProdDebugUnitTest` + `:sharedUi:jvmTest`, and
`:app:assembleProdRelease` + `:app:testProdReleaseUnitTest` — with `pipefail`, the
failure window copied into check-run annotations, and the test reports uploaded
as an artifact. The scaffolding used to chase this failure (a synthetic SDK
platform, an init-script probe, a `[skip ci]` commit of the raw log) has been
removed: none of it changed the outcome.
