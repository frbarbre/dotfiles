#!/usr/bin/env bash
# Everything on a new Mac that needs a secret, behind one Bitwarden unlock.
#   ./secrets.sh save      store this Mac's GitHub login, Linear repo path and the MCP tokens
#                          (Backstage, Shopping List) in Bitwarden
#   ./secrets.sh restore   log in to GitHub, write ~/.linear/default-repo, the MCP tokens and
#                          the bws token, join Tailscale, restore Raycast and Orca
#   ./secrets.sh restore-bws   write only the bws token
set -euo pipefail
DOT="$(cd "$(dirname "$0")" && pwd)"
. "$DOT/lib/bw.sh"

GH_ITEM="GitHub CLI Token"
LINEAR_ITEM="Linear Default Repo"
TAILSCALE_ITEM="Tailscale Auth Key"
BACKSTAGE_ITEM="Backstage MCP Token"
# Read by the helios plugin's headersHelper (claude/plugins/helios/bin/backstage-headers).
BACKSTAGE_TOKEN_FILE="$HOME/.config/helios/backstage-mcp-token"
SHOPPING_ITEM="Shopping List MCP Token"
# Likewise, by claude/plugins/helios/bin/shopping-list-headers.
SHOPPING_TOKEN_FILE="$HOME/.config/helios/shopping-list-mcp-token"
BWS_ITEM="bws_dotfiles_access_token"
# Read by the bws function in zsh/.zshrc.
BWS_TOKEN_FILE="$HOME/.config/helios/bws-access-token"

# Create or overwrite a login item's password, or a secure note's notes.
# The secret comes in on stdin so it never shows up in the process list.
bw_put() { # name field(password|notes)
  local name="$1" field="$2" id value
  value="$(cat)"
  # Never blank out a saved secret because reading it here failed.
  if [ -z "$value" ]; then
    echo "!! Nothing to save for \"$name\", left it as it was" >&2
    return 1
  fi
  id="$(bw_item_id "$name")"
  if [ -n "$id" ]; then
    bw get item "$id" | FIELD="$field" VALUE="$value" python3 -c '
import json, os, sys
i = json.load(sys.stdin)
if os.environ["FIELD"] == "password":
    i.setdefault("login", {})["password"] = os.environ["VALUE"]
else:
    i["notes"] = os.environ["VALUE"]
print(json.dumps(i))' | bw encode | bw edit item "$id" >/dev/null
  else
    NAME="$name" FIELD="$field" VALUE="$value" python3 -c '
import json, os
if os.environ["FIELD"] == "password":
    i = {"type": 1, "name": os.environ["NAME"], "login": {"password": os.environ["VALUE"]}}
else:
    i = {"type": 2, "name": os.environ["NAME"], "secureNote": {"type": 0}, "notes": os.environ["VALUE"]}
print(json.dumps(i))' | bw encode | bw create item >/dev/null
  fi
  echo "saved \"$name\""
}

save() {
  local token
  # Over SSH the macOS keychain is locked, so gh may not be able to read its token.
  if token="$(gh auth token)" && [ -n "$token" ]; then
    printf '%s' "$token" | bw_put "$GH_ITEM" password
  else
    echo "!! Could not read the GitHub login, left \"$GH_ITEM\" as it was (over SSH? run this in a terminal on the Mac)" >&2
  fi
  if [ -s "$HOME/.linear/default-repo" ]; then
    bw_put "$LINEAR_ITEM" notes < "$HOME/.linear/default-repo"
  fi
  if [ -s "$BACKSTAGE_TOKEN_FILE" ]; then
    bw_put "$BACKSTAGE_ITEM" password < "$BACKSTAGE_TOKEN_FILE"
  fi
  if [ -s "$SHOPPING_TOKEN_FILE" ]; then
    bw_put "$SHOPPING_ITEM" password < "$SHOPPING_TOKEN_FILE"
  fi
}

restore_bws() {
  local id token
  id="$(bw_item_id "$BWS_ITEM")"
  if [ -z "$id" ]; then
    echo "!! No \"$BWS_ITEM\" in Bitwarden: create a machine account access token and save it under that name" >&2
    return 1
  fi
  token="$(bw get password "$id" 2>/dev/null || bw get notes "$id" 2>/dev/null || true)"
  if [ -z "$token" ]; then
    echo "!! \"$BWS_ITEM\" has no password or notes, left $BWS_TOKEN_FILE as it was" >&2
    return 1
  fi
  mkdir -p "$(dirname "$BWS_TOKEN_FILE")"
  (umask 077 && printf '%s' "$token" > "$BWS_TOKEN_FILE")
  echo "wrote $BWS_TOKEN_FILE"
}

restore() {
  local id tmp

  id="$(bw_item_id "$GH_ITEM")"
  if [ -n "$id" ]; then
    bw get password "$id" | gh auth login --with-token
    gh auth setup-git
    gh extension install github/gh-stack || true
  else
    echo "!! No \"$GH_ITEM\" in Bitwarden: run gh auth login, then ./secrets.sh save"
  fi

  id="$(bw_item_id "$LINEAR_ITEM")"
  if [ -n "$id" ]; then
    mkdir -p "$HOME/.linear"
    bw get notes "$id" > "$HOME/.linear/default-repo"
    echo "wrote ~/.linear/default-repo"
  else
    echo "!! No \"$LINEAR_ITEM\" in Bitwarden: put the work repo's path in ~/.linear/default-repo"
  fi

  id="$(bw_item_id "$BACKSTAGE_ITEM")"
  if [ -n "$id" ]; then
    mkdir -p "$(dirname "$BACKSTAGE_TOKEN_FILE")"
    (umask 077 && bw get password "$id" > "$BACKSTAGE_TOKEN_FILE")
    echo "wrote $BACKSTAGE_TOKEN_FILE"
  else
    echo "!! No \"$BACKSTAGE_ITEM\" in Bitwarden: run ./secrets.sh save on a Mac that has $BACKSTAGE_TOKEN_FILE"
  fi

  id="$(bw_item_id "$SHOPPING_ITEM")"
  if [ -n "$id" ]; then
    mkdir -p "$(dirname "$SHOPPING_TOKEN_FILE")"
    (umask 077 && bw get password "$id" > "$SHOPPING_TOKEN_FILE")
    echo "wrote $SHOPPING_TOKEN_FILE"
  else
    echo "!! No \"$SHOPPING_ITEM\" in Bitwarden: run ./secrets.sh save on a Mac that has $SHOPPING_TOKEN_FILE"
  fi

  restore_bws || true

  id="$(bw_item_id "$TAILSCALE_ITEM")"
  if [ -n "$id" ]; then
    tmp="$(mktemp)"
    trap 'rm -f "$tmp"' RETURN
    bw get password "$id" > "$tmp"
    sudo tailscale up --ssh --auth-key="file:$tmp"
  else
    echo "!! No \"$TAILSCALE_ITEM\" in Bitwarden: run sudo tailscale up --ssh"
  fi

  "$DOT/raycast.sh" || echo "!! Raycast restore failed, see above"
  "$DOT/orca-settings.sh" restore || echo "!! Orca restore failed, see above"
}

bw_unlock
case "${1:-}" in
  save) save ;;
  restore) restore ;;
  restore-bws) restore_bws ;;
  *) echo "usage: $0 save|restore|restore-bws" >&2; exit 1 ;;
esac
bw_done
