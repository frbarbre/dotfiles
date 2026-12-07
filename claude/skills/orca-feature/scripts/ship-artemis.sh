#!/usr/bin/env bash
# Usage: ship-artemis.sh <pr> <worktree> <branch> — CI, fast-forward main, then build+release on Artemis.
PR="$1"
WT="$2"
BRANCH="$3"
REPO=frbarbre/orca
HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$WT" || { echo "#$PR: NO WORKTREE"; exit 1; }
git fetch -q origin
if ! git merge-base --is-ancestor origin/main HEAD; then
  OLD=$(git ls-remote origin "refs/heads/$BRANCH" | cut -f1)
  git rebase -q origin/main || { git rebase --abort; echo "#$PR: REBASE FAILED"; exit 1; }
  git push -q --force-with-lease="$BRANCH:$OLD" origin "HEAD:$BRANCH" || { echo "#$PR: PUSH FAILED"; exit 1; }
fi
HEAD_SHA=$(git rev-parse HEAD)
sleep 20
for _ in $(seq 1 120); do
  STATE=$(gh pr checks "$PR" --repo "$REPO" --json name,state -q '[.[] | select(.name != "preview") | .state] | if length == 0 then "NONE" elif any(. == "FAILURE" or . == "ERROR" or . == "CANCELLED") then "FAIL" elif all(. == "SUCCESS" or . == "SKIPPED" or . == "NEUTRAL") then "PASS" else "PENDING" end' 2>/dev/null)
  [ "$STATE" = "PASS" ] && break
  [ "$STATE" = "FAIL" ] && { echo "#$PR: CI FAILED"; exit 1; }
  sleep 30
done
[ "$STATE" = "PASS" ] || { echo "#$PR: CI TIMEOUT"; exit 1; }
git fetch -q origin
[ "$(git rev-parse HEAD)" = "$HEAD_SHA" ] || { echo "#$PR: HEAD MOVED"; exit 1; }
git push -q origin "$HEAD_SHA:main" || { echo "#$PR: FAST-FORWARD FAILED"; exit 1; }
scp -q "$HERE/artemis-release.sh" artemis:/tmp/artemis-release.sh || { echo "#$PR: SCP FAILED"; exit 1; }
ssh artemis 'zsh -lc "zsh /tmp/artemis-release.sh > /tmp/artemis-release.log 2>&1"'
RESULT=$(ssh artemis 'grep -E "^RELEASED|missing|^version=" /tmp/artemis-release.log | tail -2')
echo "#$PR: main=${HEAD_SHA:0:10} $RESULT"
echo "$RESULT" | grep -q RELEASED || { ssh artemis 'tail -20 /tmp/artemis-release.log'; exit 1; }
