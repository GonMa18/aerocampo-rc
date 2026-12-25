#!/usr/bin/env bash
# Aerocampo RC — lanzador para Linux y otros sistemas tipo Unix
cd "$(dirname "$0")" || exit 1

if ! command -v node >/dev/null 2>&1; then
  echo
  echo "Aerocampo RC necesita Node.js 20.19 o superior."
  echo "Descárgalo en https://nodejs.org/ y vuelve a intentarlo."
  echo
  exit 1
fi

exec node "Aerocampo RC.mjs" "$@"
