# Traspotify

Traspotify is a music client project with Android phone, Android TV, and Wear OS apps, plus a web player and companion browser extension. The Android app requires users to sign in to YouTube Music before using its music features. The sign-in flow uses the YouTube Music website session in the app; this is not official Google OAuth.

## Project areas

- [`android/`](android/): Kotlin/Jetpack Compose apps, shared Kotlin Multiplatform UI and logic, and native audio/analysis code.
- [`web/`](web/README.md): React web player, browser extension, and shared page-to-extension bridge.
- [GitHub releases](https://github.com/pheak9328-cmd/TraAi/releases): installable Android APKs and release assets.

## Build Android

Use JDK 17 and Android SDK platform 37. The CI configuration uses Android build-tools 36.0.0, CMake 3.22.1, and NDK 27.0.12077973.

```bash
cd android
./gradlew :app:assembleProdDebug
./gradlew :sharedUi:jvmTest
```

Other app targets are in the `:tv` and `:wearos` Gradle modules. Local signing keys, API keys, and machine-specific SDK paths belong in ignored local configuration files, not in Git.

## APK builds and user updates

Pushes to `main` build an APK artifact for administrators but do not publish a GitHub Release. An administrator must manually run the **Traspotify APK** GitHub Actions workflow with `publish_release` enabled to publish a release. Users are notified only after an administrator separately publishes an update in the site's `/admin` dashboard. The app does not show an automatic popup or install updates silently; users must choose to download and install.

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
