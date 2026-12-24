#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

VERSION="$(sed -n 's/^version = "\(.*\)"/\1/p' Cargo.toml | head -1)"
HOST="${CAIRN_TARGET:-$(rustc -vV | sed -n 's/^host: //p')}"
case "$HOST" in
  x86_64-unknown-linux-gnu) TARGET="linux-x86_64"; DEB_ARCH="amd64" ;;
  aarch64-unknown-linux-gnu) TARGET="linux-aarch64"; DEB_ARCH="arm64" ;;
  x86_64-apple-darwin) TARGET="macos-x86_64"; DEB_ARCH="" ;;
  aarch64-apple-darwin) TARGET="macos-aarch64"; DEB_ARCH="" ;;
  *) TARGET="$HOST"; DEB_ARCH="" ;;
esac
NAME="cairn-${VERSION}-${TARGET}"
BIN="${CAIRN_BIN:-$ROOT/target/release/cairn}"
DIST="$ROOT/dist"
STAGE="$DIST/$NAME"

if [ ! -x "$BIN" ]; then
  echo "Binaire release introuvable : $BIN" >&2
  echo "Lancez d'abord : pnpm -C ui build && cargo build --release" >&2
  exit 1
fi

rm -rf "$STAGE"
mkdir -p "$STAGE/landing"
install -m 755 "$BIN" "$STAGE/cairn"
install -m 644 "$ROOT/icons/128x128@2x.png" "$STAGE/cairn.png"
install -m 755 "$ROOT/packaging/install.sh" "$STAGE/install.sh"
install -m 644 "$ROOT/packaging/README.md" "$STAGE/README.md"
if [ -d "$ROOT/landing" ]; then
  cp -r "$ROOT/landing/." "$STAGE/landing/"
fi
if [ -n "$DEB_ARCH" ]; then
  install -m 644 "$ROOT/packaging/cairn.desktop" "$STAGE/cairn.desktop"
fi

tar -C "$DIST" -czf "$DIST/$NAME.tar.gz" "$NAME"
cp "$STAGE/cairn" "$DIST/cairn"
cp "$STAGE/cairn.png" "$DIST/cairn.png"
if [ -n "$DEB_ARCH" ]; then
  cp "$STAGE/cairn.desktop" "$DIST/cairn.desktop"
fi
rm -rf "$STAGE"

# Paquet Debian (Linux uniquement, si dpkg-deb est disponible).
DEB_FILE=""
if [ -n "$DEB_ARCH" ] && command -v dpkg-deb >/dev/null 2>&1; then
  DEB_NAME="cairn_${VERSION}_${DEB_ARCH}"
  DEB_DIR="$DIST/$DEB_NAME"
  DEB_FILE="cairn_${VERSION}_${DEB_ARCH}.deb"
  rm -rf "$DEB_DIR"
  mkdir -p "$DEB_DIR/DEBIAN" "$DEB_DIR/usr/bin" "$DEB_DIR/usr/share/applications" \
    "$DEB_DIR/usr/share/icons/hicolor/256x256/apps" "$DEB_DIR/usr/share/doc/cairn" "$DEB_DIR/usr/share/cairn/landing"
  install -m 755 "$BIN" "$DEB_DIR/usr/bin/cairn"
  install -m 644 "$ROOT/packaging/cairn.desktop" "$DEB_DIR/usr/share/applications/cairn.desktop"
  install -m 644 "$ROOT/icons/128x128@2x.png" "$DEB_DIR/usr/share/icons/hicolor/256x256/apps/cairn.png"
  install -m 644 "$ROOT/packaging/README.md" "$DEB_DIR/usr/share/doc/cairn/README.md"
  if [ -d "$ROOT/landing" ]; then
    cp -r "$ROOT/landing/." "$DEB_DIR/usr/share/cairn/landing/"
  fi
  cat > "$DEB_DIR/DEBIAN/control" <<EOF
Package: cairn
Version: ${VERSION}
Section: devel
Priority: optional
Architecture: ${DEB_ARCH}
Depends: libwebkit2gtk-4.1-0 | libwebkit2gtk-4.1-0t64, libgtk-3-0 | libgtk-3-0t64
Maintainer: Cairn <cairn@localhost>
Installed-Size: $(du -sk "$DEB_DIR" | cut -f1)
Description: Local-first memory of coding agents
 Cairn is a local workspace where coding agents (Claude Code, OpenCode,
 Codex, Cursor, Windsurf, Gemini CLI) record their PRD, design,
 architecture, tasks and journal. It ships a desktop app, a local API,
 an MCP stdio server and a CLI. No cloud, no account.
EOF
  dpkg-deb --build --root-owner-group "$DEB_DIR" "$DIST/$DEB_FILE" >/dev/null
  rm -rf "$DEB_DIR"
fi

hash_file() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1"
  else
    shasum -a 256 "$1"
  fi
}
(
  cd "$DIST"
  FILES=("$NAME.tar.gz" cairn cairn.png)
  [ -n "$DEB_ARCH" ] && FILES+=(cairn.desktop)
  [ -n "$DEB_FILE" ] && FILES+=("$DEB_FILE")
  for file in "${FILES[@]}"; do
    hash_file "$file"
  done > "SHA256SUMS-${TARGET}"
)

echo "Archive  : $DIST/$NAME.tar.gz"
[ -n "$DEB_FILE" ] && echo "Paquet   : $DIST/$DEB_FILE"
echo "Sommes   : $DIST/SHA256SUMS-${TARGET}"
ls -lh "$DIST"
