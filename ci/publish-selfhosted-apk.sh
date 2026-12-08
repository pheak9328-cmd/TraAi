#!/usr/bin/env bash
# Publish the current release APK on Traspotify's own domain.
#
# The download button used to redirect into a GitHub release asset, so an
# account or repository going away would take the download with it. This copies
# the arm64 split into `web/app/public/apk/` — served straight from the site by
# Vercel's CDN, permanently cached, with no third party in the path — and
# rewrites the version/size constants in `web/api/download.js` (and the label on
# `web/app/public/download.html`) so `/api/download` and `/api/download?info=1`
# report the copy we actually serve.
#
# The universal and 32-bit APKs stay on the release as a fallback; their sizes
# are refreshed here too when those files are present, so the fallback metadata
# never goes stale either.
#
# Usage (from the repository root, after the APKs are built):
#   ci/publish-selfhosted-apk.sh 1.10.23 out
#
# `out` is the directory holding Traspotify-v<ver>_arm64-v8a.apk,
# Traspotify-v<ver>_armeabi-v7a.apk and Traspotify.apk.
#
# Committing is done here; pushing only happens when WEB_PUSH_TOKEN (or a
# configured remote credential) is available, so a local run never fails just
# because nobody is logged in — the caller pushes as it normally would.
set -euo pipefail

VERSION="${1:?usage: ci/publish-selfhosted-apk.sh <versionName> <out-dir>}"
OUT="${2:-out}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

APK="$OUT/Traspotify-v${VERSION}_arm64-v8a.apk"
if [ ! -f "$APK" ]; then
  echo "::error::missing $APK — cannot publish a self-hosted download without it"
  exit 1
fi

DEST_DIR="web/app/public/apk"
DEST="$DEST_DIR/traspotify-arm64.apk"
mkdir -p "$DEST_DIR"
cp "$APK" "$DEST"
ARM64_SIZE=$(stat -c%s "$DEST")
echo "self-hosted APK: $DEST ($ARM64_SIZE bytes) for v$VERSION"

V7="$OUT/Traspotify-v${VERSION}_armeabi-v7a.apk"
UNI="$OUT/Traspotify.apk"

export VERSION ARM64_SIZE V7 UNI
python3 - <<'PY'
import os, re, pathlib

version = os.environ["VERSION"]
arm64_size = int(os.environ["ARM64_SIZE"])

js = pathlib.Path("web/api/download.js")
src = js.read_text(encoding="utf-8")

# Version strings first (they also appear inside the pinned fallback URLs).
src = re.sub(r"v\d+\.\d+\.\d+", f"v{version}", src)

# arm64 self-hosted copy + the arm64 fallback size.
src = re.sub(r"(selfHosted:\s*\{\s*arm64:\s*\{[^}]*?sizeBytes:\s*)\d+",
             lambda m: m.group(1) + str(arm64_size), src, flags=re.S)
src = re.sub(r"fallbackSizeBytes:\s*\d+",
             f"fallbackSizeBytes: {arm64_size}", src, count=1)

def other(abi, path):
    if not path or not os.path.exists(path):
        return
    size = os.path.getsize(path)
    # fallbackByAbi entries are `abi: { sizeBytes: N, url: ... }`.
    pat = re.compile(r"(" + abi + r":\s*\{\s*sizeBytes:\s*)\d+")
    global src
    src = pat.sub(lambda m: m.group(1) + str(size), src, count=1)

other("universal", os.environ.get("UNI"))
other("armv7", os.environ.get("V7"))

js.write_text(src, encoding="utf-8")

html = pathlib.Path("web/app/public/download.html")
if html.exists():
    h = html.read_text(encoding="utf-8")
    h = re.sub(r"v\d+\.\d+\.\d+ · [\d.]+ MB",
               f"v{version} · {arm64_size / (1024 * 1024):.1f} MB", h)
    html.write_text(h, encoding="utf-8")

print(f"rewrote download.js/download.html for v{version} "
      f"({arm64_size} bytes)")
PY

git add "$DEST" web/api/download.js web/app/public/download.html
if git diff --cached --quiet; then
  echo "self-hosted APK already current for v$VERSION — nothing to commit"
  exit 0
fi
# The author has to be an account the host can recognise: Vercel refuses to
# build a commit whose author it cannot match to a Git user ("couldn't find a
# Git account for the commit author"). CI sets these from the account that
# triggered the run; locally they default to the project's own.
git -c user.name="${GIT_AUTHOR_NAME:-pheak9328-cmd}" \
    -c user.email="${GIT_AUTHOR_EMAIL:-pheak9328@gmail.com}" \
  commit -m "web: self-host Traspotify v$VERSION arm64 APK ($ARM64_SIZE bytes)"

if [ -n "${WEB_PUSH_TOKEN:-}" ]; then
  echo "pushing the self-hosted APK so the site redeploys"
  git push "${WEB_PUSH_REMOTE:-origin}" "HEAD:main"
else
  echo "WEB_PUSH_TOKEN not set — commit kept, push it yourself (the site keeps serving the previous APK meanwhile)"
fi
