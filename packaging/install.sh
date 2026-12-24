#!/usr/bin/env bash
set -euo pipefail

# Installe Cairn pour l'utilisateur courant, sans root.
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BIN_DIR="${CAIRN_BIN_DIR:-$HOME/.local/bin}"
DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
APP_DIR="$DATA_HOME/applications"
ICON_DIR="$DATA_HOME/icons/hicolor/256x256/apps"
LANDING_DIR="$DATA_HOME/cairn/landing"

mkdir -p "$BIN_DIR" "$APP_DIR" "$ICON_DIR" "$LANDING_DIR"
install -m 755 "$DIR/cairn" "$BIN_DIR/cairn"
install -m 644 "$DIR/cairn.png" "$ICON_DIR/cairn.png"
sed "s|^Exec=.*|Exec=$BIN_DIR/cairn app|" "$DIR/cairn.desktop" > "$APP_DIR/cairn.desktop"
chmod 644 "$APP_DIR/cairn.desktop"
if [ -d "$DIR/landing" ]; then
  cp -r "$DIR/landing/." "$LANDING_DIR/"
fi
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$APP_DIR" >/dev/null 2>&1 || true
fi

echo "Cairn installé : $BIN_DIR/cairn"
case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *) echo "Ajoutez $BIN_DIR à votre PATH : export PATH=\"$BIN_DIR:\$PATH\"" ;;
esac
echo
echo "Étapes suivantes :"
echo "  cairn app"
echo "  cd <votre-dépôt> && cairn install --harness all"
echo "  cairn check --path \"\$PWD\" --agent claude"
