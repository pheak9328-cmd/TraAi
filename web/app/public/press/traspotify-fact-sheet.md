# Traspotify — fact sheet

**Last updated:** 8 December 2026 (release v1.10.23)
**Applies to:** Traspotify v1.10.23, versionCode 65

Every number here can be checked without our help. The commands below use
nothing but `curl` and a browser.

## Release

| Item | Value |
|---|---|
| Version | v1.10.23 |
| versionCode | 65 |
| Release date | 2026-12-08, 14:15 UTC |
| Minimum Android | 8.0 (API 26) |
| APK signing key SHA-256 | `1b04c6c6db3598c136aed5537577a847924a0551e0ada65b8f4065d286d5048f` |
| Download page | https://traspotify.vercel.app/download |

## Package sizes

| File | Bytes | MB |
|---|---|---|
| `Traspotify-v1.10.23_arm64-v8a.apk` | 36,290,010 | 34.6 |
| `Traspotify-v1.10.23_armeabi-v7a.apk` | 29,588,064 | 28.2 |
| `Traspotify.apk` (universal) | 50,429,554 | 48.1 |
| `model_beat_this_final0_q8.onnx` | 23,138,816 | 22.1 |
| `model_vocals_umxhq_int8.onnx` | 9,054,206 | 8.6 |

## How to verify each claim

```bash
# 1. What the site itself reports (version, size, where the binary is):
curl -s "https://traspotify.vercel.app/api/download?info=1"

# 2. The APK the download button serves is on our own domain:
curl -sI https://traspotify.vercel.app/apk/traspotify-arm64.apk
#    → 200, content-length: 36290010

# 3. Version name and code inside that APK:
curl -s https://traspotify.vercel.app/apk/traspotify-arm64.apk -o t.apk
unzip -p t.apk AndroidManifest.xml | strings -el | grep -E "^1\.10\.|^[0-9]+$"

# 4. The Automix models are served from this domain, with the same sizes:
curl -sI https://traspotify.vercel.app/models/beat_this_final0_q8.onnx
curl -sI https://traspotify.vercel.app/models/vocals_umxhq_int8.onnx

# 5. The APK contains no download URL other than ours except one fallback:
unzip -p t.apk "classes*.dex" | strings | grep -o "https://[^\" ]*"
```

## What Traspotify is

A music client for Android phones, Android TV, Wear OS, the web and a browser
extension. Listeners sign in with their own YouTube Music session; it is not an
official Google OAuth integration. Features:

- **Automix** — AI mixing on the device: beat tracking and vocal separation run
  from two ONNX models (the two files above), no audio is sent to a server.
- **Traspotify** — a year-in-listening recap (stories, posters, share cards),
  synced to the listener's own Google Drive.
- **Synced lyrics** — line and word timing.
- **Listen Together** — a shared listening session.
- **Last.fm scrobbling**, **Discord Rich Presence**.

## What changed in v1.10.23

1. Automix models fetch from `traspotify.vercel.app/models/` first; the release
   asset is a fallback only.
2. The arm64 APK is published on the project's own domain; the download button
   links straight at it instead of redirecting into a release asset.
3. Builds run on GitLab CI as well as GitHub Actions, with the SDK installed
   inside the job and every APK verified against the fixed signing key.

## Contact

- Discord: https://discord.gg/pDdKfrdHY6
- Site: https://traspotify.vercel.app

## Sourcing note

The article at https://traspotify.vercel.app/news is a press release from the
project team, dated 8 December 2026. It is not independent reporting. Treat the
figures above — not the prose — as the checkable record, and cite the file sizes,
hashes and the in-APK manifest you verify yourself.
