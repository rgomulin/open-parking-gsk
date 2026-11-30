#!/usr/bin/env bash
# Downloads the unsigned iphoneos build from a GitHub release, signs it with
# a local Apple Development identity + Personal Team provisioning profile,
# and installs it on the owner's iPhone. No rebuild on the Mac.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO="${IOS_REPO:-rgomulin/opengsk}"
TAG="${1:-${IOS_RELEASE_TAG:-}}"
BUNDLE_ID="${IOS_BUNDLE_ID:-ru.opengsk.mobile}"
APP_NAME="${IOS_APP_NAME:-GSKParking}"
ASSET_PATTERN="${IOS_ASSET_PATTERN:-opengsk-ios-device-unsigned.zip}"
WORK_DIR="${IOS_SIGN_WORK_DIR:-${ROOT_DIR}/.ios-sign}"
DEVICE_UDID="${IOS_DEVICE_UDID:-}"
IDENTITY="${APPLE_DEVELOPMENT_IDENTITY:-}"
PROFILE="${IOS_PROVISIONING_PROFILE:-}"

die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
log() { printf '[sign-ios] %s\n' "$*"; }
usage() {
  cat <<'USAGE'
Usage: scripts/sign-ios-device.sh [release-tag]

Environment variables:
  IOS_RELEASE_TAG            release tag (or first argument); default: latest release
  IOS_REPO                   GitHub repo, default: rgomulin/opengsk
  IOS_BUNDLE_ID              default: ru.opengsk.mobile
  IOS_APP_NAME               default: GSKParking
  IOS_ASSET_PATTERN          default: opengsk-ios-device-unsigned.zip
  IOS_DEVICE_UDID            UDID of your iPhone (xcrun devicectl list devices)
  APPLE_DEVELOPMENT_IDENTITY  codesign identity; default: first Apple Development in keychain
  IOS_PROVISIONING_PROFILE    path to .mobileprovision; default: newest matching profile

One-time preparation (Personal Team, free Apple ID):
  In Xcode, sign in with your Apple ID and run any app once on your iPhone.
  Xcode creates an Apple Development certificate and a provisioning profile
  for this bundle id that contains your device UDID. The profile lives in
  ~/Library/MobileDevice/Provisioning Profiles/. Personal Team profiles expire
  in 7 days; rebuild/re-sign weekly.
USAGE
}

case "${1:-}" in
  --help|-h) usage; exit 0 ;;
esac

for tool in gh unzip security codesign xcrun /usr/libexec/PlistBuddy; do
  command -v "$tool" >/dev/null 2>&1 || die "Missing tool: $tool"
done
gh auth status >/dev/null 2>&1 || die "Run 'gh auth login' first"

if [[ -z "$TAG" ]]; then
  TAG="$(gh release view --repo "$REPO" --json tagName --jq .tagName 2>/dev/null || true)"
fi
[[ -n "$TAG" ]] || die "No release tag. Pass it as an argument or set IOS_RELEASE_TAG."

mkdir -p "$WORK_DIR"
log "Downloading unsigned app from release $TAG"
gh release download "$TAG" --repo "$REPO" --pattern "$ASSET_PATTERN" --dir "$WORK_DIR" --clobber

ARCHIVE="${WORK_DIR}/${ASSET_PATTERN}"
[[ -f "$ARCHIVE" ]] || die "Downloaded archive not found: $ARCHIVE"
unzip -oq "$ARCHIVE" -d "$WORK_DIR"

APP_PATH="$(find "$WORK_DIR" -maxdepth 3 -type d -name "${APP_NAME}.app" -print -quit)"
[[ -n "$APP_PATH" ]] || die "No ${APP_NAME}.app inside the archive"
[[ -f "$APP_PATH/main.jsbundle" ]] || die "Archive is a simulator build (no iphoneos bundle). Use ${ASSET_PATTERN}."

if [[ -z "$IDENTITY" ]]; then
  IDENTITY="$(security find-identity -v -p codesigning 2>/dev/null \
    | grep -m1 'Apple Development' \
    | sed -E 's/^[[:space:]]*[0-9]+\)[^"]*"([^"]+)".*/\1/')"
fi
[[ -n "$IDENTITY" ]] || die "No Apple Development identity found. Set APPLE_DEVELOPMENT_IDENTITY."

if [[ -z "$PROFILE" ]]; then
  PROFILE="$(find "$HOME/Library/MobileDevice/Provisioning Profiles" -maxdepth 1 \
    -name '*.mobileprovision' -type f -print 2>/dev/null | while read -r candidate; do
      if security cms -D -i "$candidate" 2>/dev/null | grep -q "$BUNDLE_ID"; then
        printf '%s\n' "$candidate"
        break
      fi
    done)"
fi
[[ -n "$PROFILE" && -f "$PROFILE" ]] || die "No provisioning profile for $BUNDLE_ID. Set IOS_PROVISIONING_PROFILE (see --help)."

log "Signing with an Apple Development identity from the local keychain"
log "Using a provisioning profile from the local keychain"

ENTITLEMENTS="${WORK_DIR}/entitlements.plist"
security cms -D -i "$PROFILE" > "${WORK_DIR}/profile.plist"
/usr/libexec/PlistBuddy -c 'Print :Entitlements' -x "${WORK_DIR}/profile.plist" > "$ENTITLEMENTS"

cp "$PROFILE" "${APP_PATH}/embedded.mobileprovision"
# Expo apps contain nested frameworks/dylibs; --deep signs them in one pass.
codesign --force --deep --sign "$IDENTITY" --entitlements "$ENTITLEMENTS" "$APP_PATH"
codesign --verify --deep --verbose=2 "$APP_PATH"

if [[ -z "$DEVICE_UDID" ]]; then
  die "Set IOS_DEVICE_UDID to your iPhone UDID (see: xcrun devicectl list devices)."
fi

if xcrun devicectl --help >/dev/null 2>&1; then
  log "Installing on device $DEVICE_UDID"
  xcrun devicectl device install app --device "$DEVICE_UDID" "$APP_PATH"
elif command -v ios-deploy >/dev/null 2>&1; then
  log "Installing with ios-deploy"
  ios-deploy --bundle "$APP_PATH" --id "$DEVICE_UDID"
else
  die "No installer found. Install $APP_PATH via Xcode Devices, or install ios-deploy."
fi

log "Done. On the iPhone: Settings → General → VPN & Device Management → trust the developer."
log "Personal Team apps stop launching after 7 days — re-run this script with a fresh profile."
