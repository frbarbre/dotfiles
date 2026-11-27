#!/bin/zsh
# Usage: release.sh <version> — build the release on Artemis from the pushed tag v<version>, publish it, clone the tap.
set -uo pipefail
V=$1
REPO=frbarbre/icarus
SRC=$HOME/Developer/icarus
WT=/tmp/icarus-rel BIN=/tmp/icarus-rel-bin DIST=/tmp/icarus-rel-dist LINUX=/tmp/icarus-rel-linux
fail() { echo "FAILED: $*"; exit 1; }

export ICARUS_VERSION=$V
export PATH="$HOME/.cargo/bin:$(/opt/homebrew/bin/mise bin-paths | tr '\n' ':')$PATH"
rm -rf $WT $BIN $DIST $LINUX
cd $SRC && git worktree prune && git worktree add -q --detach $WT v$V || fail "no tag v$V"
mkdir -p $SRC/app/target $BIN $DIST

cd $WT
CARGO_TARGET_DIR=$SRC/target cargo build --release --locked -p icarus-cli -p icarus-server \
  --bin icarus --bin icarus-server --target aarch64-apple-darwin --target x86_64-apple-darwin 2>&1 | tail -1
for b in icarus icarus-server; do
  lipo -create -output $BIN/$b $SRC/target/{aarch64,x86_64}-apple-darwin/release/$b || fail "lipo $b"
  strip -x $BIN/$b
done
$BIN/icarus --version | grep -q " $V$" || fail "binary reports $($BIN/icarus --version)"
tar -C $BIN -czf $DIST/icarus-$V-universal-apple-darwin.tar.gz icarus icarus-server

# bundle-mac.sh needs ./app/target, not CARGO_TARGET_DIR.
ln -s $SRC/app/target $WT/app/target
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer RUSTUP_TOOLCHAIN=1.98.1 ZED_COMMIT_SHA=$(git rev-parse HEAD) \
  PATH="$HOME/.cargo/bin:$PATH" /opt/homebrew/bin/mise exec cmake@latest -- \
  scripts/release/bundle-mac.sh aarch64-apple-darwin $V $BIN $DIST > /tmp/bundle-$V.log 2>&1 || fail "bundle, see /tmp/bundle-$V.log"
grep -E "^signed" /tmp/bundle-$V.log | head -1

RUN=$(gh run list -R $REPO -L 10 --json databaseId,name,headBranch --jq ".[] | select(.name==\"release\" and .headBranch==\"v$V\") | .databaseId")
[[ -n $RUN ]] || fail "no CI release run for v$V"
LINUX_JOBS='[.jobs[] | select(.name|test("binaries .*linux"))]'
until [[ $(gh run view $RUN -R $REPO --json jobs --jq "$LINUX_JOBS | (length == 2 and all(.status==\"completed\"))" 2>/dev/null) == true ]]; do sleep 30; done
gh run view $RUN -R $REPO --json jobs --jq ".jobs[] | select(.name|test(\"binaries .*linux\")) | \"\(.name) \(.conclusion)\""
gh run cancel $RUN -R $REPO >/dev/null 2>&1
mkdir -p $LINUX && (cd $LINUX && gh run download $RUN -R $REPO -p 'binaries-*linux*') || fail "linux artifacts"

STAGE=$(mktemp -d)
cp $DIST/*$V* $STAGE/
find $LINUX -name "*$V*.tar.gz" -exec cp {} $STAGE/ \;
(cd $STAGE && shasum -a 256 * > SHA256SUMS)
if ! ID=$(gh api "repos/$REPO/releases/tags/v$V" --jq .id 2>/dev/null); then
  ID=$(gh api -X POST "repos/$REPO/releases" -f tag_name="v$V" -f name="Icarus $V" -F generate_release_notes=true -f make_latest=true --jq .id)
fi
TOKEN=$(gh auth token)
for f in $STAGE/*; do
  curl -sf -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/octet-stream" \
    --data-binary @"$f" "https://uploads.github.com/repos/$REPO/releases/$ID/assets?name=${f:t}" >/dev/null || fail "upload ${f:t}"
done
echo "release $ID assets: $(gh api "repos/$REPO/releases/$ID" --jq '.assets|length')"
SHA=$(shasum -a 256 $STAGE/Icarus-$V-macos-aarch64.zip | cut -d' ' -f1)
rm -rf /tmp/tap && git clone -q https://github.com/frbarbre/homebrew-tap /tmp/tap

cd $SRC && git worktree remove --force $WT
rm -rf $SRC/target/{aarch64,x86_64}-apple-darwin $SRC/app/target/release $SRC/target/debug/incremental $SRC/app/target/debug/incremental $STAGE
echo "free: $(df -h ~ | tail -1 | awk '{print $4}')"
echo "zip sha256=$SHA"
