#!/bin/bash
# Aerocampo RC — lanzador para macOS (doble clic)
cd "$(dirname "$0")" || exit 1

if ! command -v node >/dev/null 2>&1; then
  echo
  echo "Aerocampo RC necesita Node.js 20.19 o superior."
  echo "Descárgalo en https://nodejs.org/ y vuelve a intentarlo."
  echo
  read -r -p "Pulsa Enter para cerrar..."
  exit 1
fi

node "Aerocampo RC.mjs" "$@"
status=$?
if [ "$status" -ne 0 ]; then
  read -r -p "Pulsa Enter para cerrar..."
fi
