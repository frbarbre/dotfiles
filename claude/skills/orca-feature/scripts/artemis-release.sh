#!/bin/zsh
# Mirrors .github/workflows/fork-release.yml's macOS job on Artemis (unsigned, like CI without secrets).
set -euo pipefail
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
cd ~/Developer/orca
git fetch -q origin
git checkout -q -B release-local origin/main
echo "building $(git log -1 --oneline)"
git remote get-url upstream >/dev/null 2>&1 || git remote add upstream https://github.com/stablyai/orca.git
git fetch upstream main --quiet --no-tags

export GITHUB_REPOSITORY=frbarbre/orca
export GITHUB_OUTPUT=/tmp/orca-release-output
: > "$GITHUB_OUTPUT"
GH_TOKEN=$(gh auth token) node config/scripts/fork-release-notes.mjs --repo frbarbre/orca --version "" --out /tmp/orca-release-notes.md
VERSION=$(grep '^version=' "$GITHUB_OUTPUT" | cut -d= -f2-)
TAG=$(grep '^tag=' "$GITHUB_OUTPUT" | cut -d= -f2-)
TITLE=$(grep '^title=' "$GITHUB_OUTPUT" | cut -d= -f2-)
echo "version=$VERSION tag=$TAG title=$TITLE"

corepack enable >/dev/null 2>&1 || true
pnpm install:release
(cd mobile && pnpm install --frozen-lockfile)
VITE_ORCA_RELEASES_REPO=frbarbre/orca pnpm build:release

unset CSC_LINK CSC_KEY_PASSWORD APPLE_ID APPLE_APP_SPECIFIC_PASSWORD APPLE_TEAM_ID
export CSC_IDENTITY_AUTO_DISCOVERY=false
rm -rf dist
node config/scripts/ensure-native-runtime.mjs --runtime=electron
pnpm exec electron-builder --config config/electron-builder.config.cjs --mac --publish never \
  "-c.extraMetadata.version=$VERSION"

if [ ! -f dist/latest-mac.yml ]; then
  echo "latest-mac.yml missing; not publishing"
  ls -la dist || true
  exit 1
fi
if gh release view "$TAG" --repo frbarbre/orca >/dev/null 2>&1; then
  gh release delete "$TAG" --repo frbarbre/orca --yes --cleanup-tag
fi
gh release create "$TAG" --repo frbarbre/orca --target "$(git rev-parse HEAD)" \
  --title "$TITLE" --notes-file /tmp/orca-release-notes.md --latest \
  dist/latest-mac.yml dist/*.dmg dist/*-mac.zip
gh release upload "$TAG" --repo frbarbre/orca --clobber dist/*.blockmap
gh release view "$TAG" --repo frbarbre/orca --json assets --jq '.assets[].name' | sort
echo "RELEASED $TAG"
