#!/bin/zsh
# Usage: install-athena.sh — upgrade Icarus on Athena from the tap; quits the app while it installs.
ssh athena 'export PATH=/opt/homebrew/bin:$PATH HOMEBREW_NO_ENV_HINTS=1
git -C "$(brew --repo frbarbre/tap)" pull -q
osascript -e "quit app \"Icarus\"" 2>/dev/null
# open -a only re-activates an instance that is still quitting.
for i in $(seq 1 30); do pgrep -f "Icarus.app/Contents/MacOS/zed" >/dev/null || break; sleep 1; done
pkill -f "Icarus.app/Contents/MacOS/zed"
brew upgrade --cask icarus 2>&1 | tail -1
icarus server restart
open -a /Applications/Icarus.app
sleep 5
icarus --version
pgrep -f "Icarus.app/Contents/MacOS/zed" >/dev/null && echo "app running" || echo "app NOT running"'
