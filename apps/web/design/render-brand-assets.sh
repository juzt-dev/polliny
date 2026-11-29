#!/usr/bin/env bash
# Renders the raster brand assets from design/brand-assets.html:
#   public/og.png (share image), app/apple-icon.png, app/favicon.ico.
# Needs Google Chrome and ImageMagick (`magick`). Run from anywhere:
#   apps/web/design/render-brand-assets.sh [out-dir]   (out-dir: everything in one folder, for a dry run)
set -euo pipefail

cd "$(dirname "$0")/.."
APP="${1:-app}"
PUBLIC="${1:-public}"
SRC="file://$PWD/design/brand-assets.html"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
TMP="$(mktemp -d)"
trap 'rm -r "$TMP"' EXIT

shot() { # hash width height file
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --allow-file-access-from-files \
    --force-device-scale-factor=1 --default-background-color=00000000 \
    --virtual-time-budget=3000 --window-size="$2,$3" --screenshot="$4" "$SRC#$1" 2>/dev/null
}

shot og 1200 630 "$PUBLIC/og.png"
shot apple 180 180 "$APP/apple-icon.png"
shot tile 256 256 "$TMP/tile.png"
magick "$TMP/tile.png" -define icon:auto-resize=48,32,16 "$APP/favicon.ico"

echo "Wrote $PUBLIC/og.png, $APP/apple-icon.png and $APP/favicon.ico"
