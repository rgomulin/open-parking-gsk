#!/usr/bin/env bash
# Creates an annotated SemVer tag and a GitHub Release from a given commit/tag.
# Version and build number are never written into source: app.config.js reads
# them from the release at build time.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO="${IOS_REPO:-${GSK_REPO:-rgomulin/opengsk}}"
REF=""
VERSION=""
YES=false

die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
log() { printf '[release] %s\n' "$*"; }
usage() {
  cat <<'USAGE'
Usage: scripts/release.sh [--yes] [commit-or-tag] [version]

  commit-or-tag  ref to release from (default: HEAD)
  version        vMAJOR.MINOR.PATCH or MAJOR.MINOR.PATCH (default: next minor)

  --yes          do not ask before pushing the tag and publishing the release

Numbering:
  vMAJOR.MINOR.PATCH  GitHub tag and human-facing app version
  build number        monotonically increasing integer, stored in the release
                      body marker and read by app.config.js during CI builds

  MINOR is bumped by default; PATCH is used for fixes you still ship as a new
  binary; MAJOR for incompatible changes. Every release increments build.

Examples:
  scripts/release.sh                         # v1.0.0 -> v1.1.0, build +1
  scripts/release.sh HEAD 1.2.0               # explicit version
  scripts/release.sh sprint-13 1.3.0          # release from an existing tag
USAGE
}

for arg in "$@"; do
  case "$arg" in
    --yes|-y) YES=true ;;
    --help|-h) usage; exit 0 ;;
    '')
      ;;
    *)
      if [[ -z "$REF" ]]; then
        REF="$arg"
      elif [[ -z "$VERSION" ]]; then
        VERSION="$arg"
      else
        die "Too many arguments: $arg. See --help"
      fi
      ;;
  esac
done

command -v gh >/dev/null 2>&1 || die "GitHub CLI (gh) is required"
command -v git >/dev/null 2>&1 || die "git is required"
gh auth status >/dev/null 2>&1 || die "Run 'gh auth login' first"

REF="${REF:-HEAD}"
COMMIT="$(git -C "$ROOT_DIR" rev-parse --verify "${REF}^{commit}" 2>/dev/null || true)"
[[ -n "$COMMIT" ]] || die "Not a commit or tag: $REF"

LATEST_TAG="$(gh release list --repo "$REPO" --limit 100 --json tagName --jq '.[].tagName' 2>/dev/null \
  | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -n 1 || true)"

if [[ -z "$VERSION" ]]; then
  if [[ -z "$LATEST_TAG" ]]; then
    VERSION="1.0.0"
  else
    IFS='.' read -r major minor _patch <<< "${LATEST_TAG#v}"
    VERSION="${major}.$((minor + 1)).0"
  fi
fi

VERSION="${VERSION#v}"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "Invalid version: $VERSION"
TAG="v${VERSION}"
git -C "$ROOT_DIR" rev-parse --verify "refs/tags/${TAG}" >/dev/null 2>&1 && die "Local tag exists: $TAG"
gh release view "$TAG" --repo "$REPO" >/dev/null 2>&1 && die "Release exists: $TAG"

BUILD=1
if [[ -n "$LATEST_TAG" ]]; then
  BODY="$(gh release view "$LATEST_TAG" --repo "$REPO" --json body --jq .body 2>/dev/null || true)"
  PREV_BUILD="$(printf '%s\n' "$BODY" | sed -n 's/.*<!-- gsk-build: \([0-9][0-9]*\) -->.*/\1/p' | head -n 1)"
  [[ -n "$PREV_BUILD" ]] && BUILD="$((PREV_BUILD + 1))"
fi

NOTES="$(gh api "repos/${REPO}/releases/generate-notes" \
  -f "tag_name=${TAG}" -f "target_commitish=${COMMIT}" --jq .body 2>/dev/null || true)"
BODY="Build: ${BUILD}"$'\n\n'"${NOTES}"$'\n\n'"<!-- gsk-build: ${BUILD} -->"

log "Tag:     $TAG"
log "Commit:  $COMMIT"
log "Build:   $BUILD"

if [[ "$YES" != true ]]; then
  printf 'Push tag %s and publish the GitHub release? [y/N] ' "$TAG"
  read -r answer
  [[ "$answer" =~ ^[Yy] ]] || die "Aborted; nothing was pushed or published."
fi

git -C "$ROOT_DIR" tag -a "$TAG" "$COMMIT" -m "Release ${TAG} (build ${BUILD})"
git -C "$ROOT_DIR" push origin "$TAG"
gh release create "$TAG" --repo "$REPO" --title "${TAG} (build ${BUILD})" \
  --notes "$BODY" --verify-tag

log "Done. GitHub Actions will attach the APK and iOS artifacts to $TAG."
