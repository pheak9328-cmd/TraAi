# Traspotify ships v1.10.23: a music client that no longer depends on one GitHub account

**Press release**
**Date:** 8 December 2026 (14:15 UTC)
**Issued by:** The Traspotify project team
**Contact:** https://discord.gg/pDdKfrdHY6
**Press kit:** https://traspotify.vercel.app/press

---

**PHNOM PENH —** Traspotify, a music client for Android, Android TV, Wear OS, the web and a browser extension, released version **v1.10.23** on 8 December 2026. The release moves every URL the app reaches at runtime off a single GitHub account and onto the project's own domain, so neither the app download nor the AI models behind its Automix feature depend on one account or repository staying online.

Earlier versions fetched the two on-device AI models from a GitHub account belonging to the developer, and the download button on the website sent listeners to an APK attached to a GitHub release. Losing that account would have broken both the download and Automix, even for listeners who already had the app installed.

## Automix now fetches its models from the project's own domain first

Automix runs two models entirely on the phone — no audio leaves the device: a beat-tracking model (23,138,816 bytes) and a vocal-separation model (9,054,206 bytes). From v1.10.23 the app fetches both from `https://traspotify.vercel.app/models/` first, and falls back to the GitHub copy only if that host cannot be reached.

The files on the new host are byte-identical to the released ones — same sizes, same SHA-256 — and the server supports HTTP range requests and serves them with a one-year immutable cache. A download that drops can resume, and a phone that has fetched them once never fetches them again. The app still verifies size and SHA-256 before keeping a file, so a mirror that serves the wrong bytes is rejected.

## The download button is served by the project itself

The arm64 APK (34.6 MB) is now published on Traspotify's own domain as well as in the release, and the download button links straight at it: one click, one request, no redirect to a third-party page.

## Builds no longer depend on GitHub either

The build pipeline now runs on GitLab CI in addition to GitHub Actions. On GitLab the job installs the Android SDK itself, signs with the same fixed key every release uses — so in-app updates over an existing install keep working — and verifies the signature of every APK before publishing.

## Also in v1.10.23

- Lazy lists (artist carousels, shelf cards, lyric rows) now carry stable item keys, so a refresh redraws only the rows that changed.
- The “Suggestions” shelf on a playlist page is now detected from the data's structure rather than from its English heading, so it keeps working when the phone's UI language is not English.

## Release figures

| Item | Value |
|---|---|
| Version | v1.10.23 (versionCode 65) |
| Release date | 8 December 2026 |
| APK arm64-v8a | 34.6 MB (36,290,010 bytes) |
| APK armeabi-v7a | 28.2 MB (29,588,064 bytes) |
| APK universal | 48.1 MB (50,429,554 bytes) |
| Minimum OS | Android 8.0 |
| Automix models | 23,138,816 + 9,054,206 bytes, run on-device |
| Download | https://traspotify.vercel.app/download |

## About Traspotify

Traspotify is a music client for Android, Android TV, Wear OS, the web and a browser extension. Listeners sign in with their own YouTube Music session rather than an official Google OAuth flow. Features include Automix (on-device AI mixing), word-level synced lyrics, Listen Together, Last.fm scrobbling, Discord Rich Presence and “Traspotify”, a year-in-listening recap synced to Google Drive.

## Note on sourcing

This document is a **press release** issued by the Traspotify project team. It is not independent reporting and should not be cited as an independent source. Every figure above can be verified directly from the files served on https://traspotify.vercel.app — file sizes, SHA-256 sums and the manifest inside the APK.
