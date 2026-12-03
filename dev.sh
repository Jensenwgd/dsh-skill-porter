#!/usr/bin/env bash
# dev.sh — local plugin rebuild + reinstall (Git Bash / POSIX)
#
# Equivalent of dev.ps1. Put in the plugin root.
#
#   ./dev.sh              # build, reinstall into host, run checks
#   ./dev.sh -p x         # target a different profile
#   ./dev.sh -n name      # override plugin name (default: dsh-skill-porter)

set -euo pipefail

PROFILE="<你的-profile>"
PLUGIN_NAME="dsh-skill-porter"

while getopts "p:n:" opt; do
  case $opt in
    p) PROFILE="$OPTARG" ;;
    n) PLUGIN_NAME="$OPTARG" ;;
    *) echo "Usage: $0 [-p profile] [-n plugin-name]" >&2; exit 1 ;;
  esac
done

echo "==> build"
pnpm build

echo "==> reinstall into profile '$PROFILE'"
dsh plugin --profile "$PROFILE" remove "$PLUGIN_NAME" 2>/dev/null || true
dsh plugin --profile "$PROFILE" add "file:$(pwd)"

echo "==> verify"
node scripts/doctor.mjs

echo ""
echo "Restart the host to load the plugin: dsh --profile $PROFILE"