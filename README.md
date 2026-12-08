# Traspotify

Traspotify is a music client project with Android phone, Android TV, and Wear OS apps, plus a web player and companion browser extension. The Android app requires users to sign in to YouTube Music before using its music features. The sign-in flow uses the YouTube Music website session in the app; this is not official Google OAuth.

## Project areas

- [`android/`](android/): Kotlin/Jetpack Compose apps, shared Kotlin Multiplatform UI and logic, and native audio/analysis code.
- [`web/`](web/README.md): React web player, browser extension, and shared page-to-extension bridge.
- [traspotify.vercel.app/download](https://traspotify.vercel.app/download): installable Android APKs, served straight from our own domain.

## Build Android

Use JDK 17 and Android SDK platform 37. The CI configuration uses Android build-tools 36.0.0, CMake 3.22.1, and NDK 27.0.12077973.

```bash
cd android
./gradlew :app:assembleProdDebug
./gradlew :sharedUi:jvmTest
```

Other app targets are in the `:tv` and `:wearos` Gradle modules. Local signing keys, API keys, and machine-specific SDK paths belong in ignored local configuration files, not in Git.

## APK builds and user updates

Pushes to `main` automatically build the APKs and publish them two ways: the
arm64 split is committed to `web/app/public/apk/` and served from
`https://traspotify.vercel.app/apk/traspotify-arm64.apk` (that is what the
download button and `/api/download` hand out), and the full set is also attached
to a tagged release. `ci/publish-selfhosted-apk.sh` keeps the site's copy and
the version/size constants in `web/api/download.js` in step with each build, so
the download never depends on a third-party hosting account staying reachable.

The same pipeline exists twice and either one is enough:

- `.github/workflows/traspotify-apk.yml` — GitHub Actions;
- `.gitlab-ci.yml` — GitLab CI (`build-apk` → `self-host-apk` → `deploy-site`,
  plus a GitLab release on tags). It installs the SDK from Google's
  command-line tools inside the job, so it needs no GitHub token or GitHub
  account at all.

Automix weights are downloaded by the app from the site first
(`https://traspotify.vercel.app/models/…`, byte-identical to the release copies,
same SHA-256) and only fall back to a release asset if that fails.

The in-app update notice is still controlled separately: users see it only after
an administrator publishes an active update in the site's `/admin` dashboard.
The app does not show an automatic popup or install updates silently; users must
choose to download and install.

## Build the web workspace

Use Node.js 22 or newer with Corepack:

```bash
cd web
corepack pnpm install
corepack pnpm typecheck
corepack pnpm test
VITE_PARTY_SERVER_URL="<your-party-server-url>" corepack pnpm build:site
```

See [`web/README.md`](web/README.md) for extension and deployment details.

## External services and attribution

Listen Together, add-on authentication, and invite links currently depend on existing external service deployments and their established API/wire formats. Configure service URLs for infrastructure you control before launching a new deployment; this repository does not invent replacement hosts or contain those server implementations. Third-party licenses, copyright notices, and required upstream attribution are preserved in the source tree.
