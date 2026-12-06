#!/bin/bash
# Builds "Dev Server Manager.app" -- a real standalone macOS app bundle made
# from the Electron framework in node_modules, with our code embedded and a
# proper Info.plist so the menu bar shows "Dev Server Manager" (not "Electron").
# Run: bash scripts/create-app.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP_NAME="Dev Server Manager"
APP="$ROOT/$APP_NAME.app"
SRC_BUNDLE="$ROOT/node_modules/electron/dist/Electron.app"
RES="$APP/Contents/Resources"
PLIST="$APP/Contents/Info.plist"
PB=/usr/libexec/PlistBuddy

if [ ! -d "$SRC_BUNDLE" ]; then
  echo "ERROR: Electron not found. Run 'npm install' first." >&2
  exit 1
fi

echo "==> Building $APP_NAME.app"

# 1. Icon (generate if missing)
if [ ! -f "$ROOT/build/icon.png" ]; then
  echo "==> Generating icon.png"
  (cd "$ROOT" && node scripts/generate-icon.js)
fi

# 2. Start from a copy of the Electron framework bundle
rm -rf "$APP"
cp -R "$SRC_BUNDLE" "$APP"

# 3. Embed our app code (Electron loads Contents/Resources/app automatically)
mkdir -p "$RES/app"
cp "$ROOT/main.js" "$ROOT/preload.js" "$ROOT/package.json" "$RES/app/"
cp -R "$ROOT/renderer" "$RES/app/"
# Remove the default Electron demo app so ours is unambiguous
rm -f "$RES/default_app.asar"

# 4. Patch Info.plist: app name, id, icon
plist_set() {
  "$PB" -c "Set :$1 $2" "$PLIST" 2>/dev/null || \
  "$PB" -c "Add :$1 string $2" "$PLIST"
}
plist_set CFBundleName "$APP_NAME"
plist_set CFBundleDisplayName "$APP_NAME"
plist_set CFBundleIdentifier "com.local.devservermanager"
plist_set CFBundleIconFile "icon.icns"

# 5. Compile the .icns icon set
ICONSET="$ROOT/build/AppIcon.iconset"
rm -rf "$ICONSET" && mkdir -p "$ICONSET"
declare -a NAMES=(
  "icon_16x16.png:16"
  "icon_16x16@2x.png:32"
  "icon_32x32.png:32"
  "icon_32x32@2x.png:64"
  "icon_128x128.png:128"
  "icon_128x128@2x.png:256"
  "icon_256x256.png:256"
  "icon_256x256@2x.png:512"
  "icon_512x512.png:512"
  "icon_512x512@2x.png:1024"
)
for entry in "${NAMES[@]}"; do
  name="${entry%%:*}"; px="${entry##*:}"
  sips -z "$px" "$px" "$ROOT/build/icon.png" --out "$ICONSET/$name" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$RES/icon.icns"
rm -rf "$ICONSET"

# 6. Ad-hoc sign (required after modifying the bundle)
codesign --force --deep --sign - "$APP" 2>/dev/null || true

touch "$APP"
echo "==> Done: $APP"
echo "    Drag it to your Dock or Applications folder, then double-click to run."