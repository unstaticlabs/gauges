#!/bin/sh
# Builds the iOS app for the App Store on this Mac.
#
#   scripts/build-ios.sh              # archive and export a signed .ipa
#   scripts/build-ios.sh --upload     # the same, then upload it to App Store Connect
#   scripts/build-ios.sh --unsigned   # only check that Release compiles, no signing
#
# It needs the config of your deployment: GoogleService-Info.plist and
# .env.local with APPLE_TEAM_ID (see README.md). It refuses to build in
# demo mode. --unsigned needs no team ID.
#
# Steps: a clean prebuild (with CocoaPods), `xcodebuild archive` for Release
# with automatic signing for your team, then an export for App Store
# Connect. The output goes to mobile/build/.
#
# Signing uses an App Store Connect API key when .env.local sets
# ASC_KEY_ID, ASC_ISSUER_ID, and ASC_KEY_PATH (the AuthKey_<id>.p8 file).
# Else Xcode uses the Apple account that is logged in to Xcode (Xcode >
# Settings > Accounts). --upload needs the key. Without --upload, upload
# the .ipa with the Transporter app.
set -eu

cd "$(dirname "$0")/.."
MOBILE=$(pwd)
OUT="$MOBILE/build"
SCHEME=Gauges
UNSIGNED=0
UPLOAD=0
for arg in "$@"; do
  case "$arg" in
    --unsigned) UNSIGNED=1 ;;
    --upload) UPLOAD=1 ;;
    -h|--help) sed -n '2,21p' "$0"; exit 0 ;;
    *) echo "Unknown option: $arg" >&2; exit 2 ;;
  esac
done

say() { printf '\n== %s\n' "$1"; }
stop() { printf '\nSTOP: %s\n' "$1" >&2; exit 1; }

# 1. A release build must use the config of your deployment, never the
# demo project or the emulator.
if [ -n "${EXPO_PUBLIC_FIREBASE_EMULATOR_HOST:-}" ]; then
  stop "EXPO_PUBLIC_FIREBASE_EMULATOR_HOST is set. Run 'unset EXPO_PUBLIC_FIREBASE_EMULATOR_HOST' first."
fi
[ -f GoogleService-Info.plist ] || stop "GoogleService-Info.plist is missing. Download it from your Firebase project (see README.md)."
[ -f .env.local ] || stop ".env.local is missing. Copy .env.example to .env.local and fill it in."
for name in EXPO_PUBLIC_FIREBASE_API_KEY EXPO_PUBLIC_FIREBASE_PROJECT_ID EXPO_PUBLIC_FIREBASE_APP_ID EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID EXPO_PUBLIC_WEBSITE_URL; do
  grep -q "^$name=." .env.local || stop "$name has no value in .env.local."
done
grep -q '^EXPO_PUBLIC_FIREBASE_EMULATOR_HOST=' .env.local && stop ".env.local sets EXPO_PUBLIC_FIREBASE_EMULATOR_HOST. Remove the line."
# The feedback endpoint is optional. Each message carries the sign-in proof
# of the user, so a release build must use https. The app refuses http in a
# release build too; this check stops the build before it starts. It reads
# the env files with the loader of Expo, so it checks the address that the
# build will hold, from any .env* file. The value of the shell wins, as in
# Expo.
FEEDBACK_URL=$(node scripts/feedback-origin.mjs --release-url) ||
  stop "Could not read EXPO_PUBLIC_FEEDBACK_URL from the env files. Run 'npm ci' first."
case "$FEEDBACK_URL" in
  ''|https://*) ;;
  *) stop "EXPO_PUBLIC_FEEDBACK_URL must be an https address in a release build." ;;
esac
TEAM=$(sed -n 's/^APPLE_TEAM_ID=//p' .env.local | head -n 1)
if [ "$UNSIGNED" = 0 ] && [ -z "$TEAM" ]; then
  stop "APPLE_TEAM_ID has no value in .env.local. Set your Apple Developer team ID, or use --unsigned."
fi
[ "$UNSIGNED" = 1 ] && [ "$UPLOAD" = 1 ] && stop "--upload needs a signed build. Do not use it with --unsigned."

# The optional App Store Connect API key. With all three values and the key
# file, the archive and the export sign with the key, so Xcode needs no
# logged-in account. The script never prints the key or its path.
envValue() { sed -n "s/^$1=//p" .env.local | head -n 1; }
ASC_KEY_ID=$(envValue ASC_KEY_ID)
ASC_ISSUER_ID=$(envValue ASC_ISSUER_ID)
ASC_KEY_PATH=$(envValue ASC_KEY_PATH)
case "$ASC_KEY_PATH" in "~/"*) ASC_KEY_PATH="$HOME/${ASC_KEY_PATH#"~/"}" ;; esac
USE_KEY=0
if [ -n "$ASC_KEY_ID" ] && [ -n "$ASC_ISSUER_ID" ] && [ -n "$ASC_KEY_PATH" ]; then
  [ -r "$ASC_KEY_PATH" ] || stop "ASC_KEY_PATH in .env.local does not name a readable file."
  USE_KEY=1
elif [ -n "$ASC_KEY_ID$ASC_ISSUER_ID$ASC_KEY_PATH" ]; then
  stop "Set all three of ASC_KEY_ID, ASC_ISSUER_ID, and ASC_KEY_PATH in .env.local, or none."
fi
if [ "$UPLOAD" = 1 ] && [ "$USE_KEY" = 0 ]; then
  stop "--upload needs an App Store Connect API key. Set ASC_KEY_ID, ASC_ISSUER_ID, and ASC_KEY_PATH in .env.local."
fi
# The arguments of xcodebuild for the key, in the positional parameters.
if [ "$USE_KEY" = 1 ]; then
  set -- -authenticationKeyPath "$ASC_KEY_PATH" -authenticationKeyID "$ASC_KEY_ID" \
    -authenticationKeyIssuerID "$ASC_ISSUER_ID"
else
  set --
fi

command -v xcodebuild >/dev/null || stop "xcodebuild is missing. Install Xcode."
command -v pod >/dev/null || stop "CocoaPods is missing."

# 2. A clean prebuild. Prebuild changes the android and ios scripts of
# package.json, so the script puts the file back.
say "Prebuild and pods"
PKG_BACKUP=$(mktemp)
cp package.json "$PKG_BACKUP"
restore() { if [ -f "$PKG_BACKUP" ]; then mv "$PKG_BACKUP" package.json; fi; }
trap restore EXIT
CI=1 npx expo prebuild --platform ios --clean
restore
trap - EXIT

VERSION=$(node -p "require('./app.json').expo.version")
BUILD=$(node -p "require('./app.json').expo.ios.buildNumber")
ARCHIVE="$OUT/Gauges-$VERSION-$BUILD.xcarchive"
mkdir -p "$OUT"
rm -rf "$ARCHIVE"

# 3. Archive.
if [ "$UNSIGNED" = 1 ]; then
  say "Archive Release without signing (compile check only)"
  xcodebuild archive -workspace ios/$SCHEME.xcworkspace -scheme $SCHEME -configuration Release \
    -destination 'generic/platform=iOS' -archivePath "$ARCHIVE" \
    CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" | tail -n 30
  [ -d "$ARCHIVE/Products/Applications/$SCHEME.app" ] || stop "The archive has no app."
  /usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' -c 'Print :CFBundleVersion' -c 'Print :CFBundleIdentifier' \
    "$ARCHIVE/Products/Applications/$SCHEME.app/Info.plist"
  echo
  echo "The Release configuration compiles. The archive is NOT signed and cannot go to the App Store:"
  echo "$ARCHIVE"
  exit 0
fi

if [ "$USE_KEY" = 1 ]; then
  say "Archive Release with automatic signing for team $TEAM (App Store Connect API key $ASC_KEY_ID)"
else
  say "Archive Release with automatic signing for team $TEAM (the account in Xcode)"
fi
xcodebuild archive -workspace ios/$SCHEME.xcworkspace -scheme $SCHEME -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$ARCHIVE" \
  -allowProvisioningUpdates "$@" \
  DEVELOPMENT_TEAM="$TEAM" CODE_SIGN_STYLE=Automatic | tail -n 30
[ -d "$ARCHIVE" ] || stop "The archive failed."

# 4. Export.
DESTINATION=export
OPTIONS="$OUT/ExportOptions.plist"
cat > "$OPTIONS" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key><string>app-store-connect</string>
  <key>teamID</key><string>$TEAM</string>
  <key>signingStyle</key><string>automatic</string>
  <key>destination</key><string>$DESTINATION</string>
  <key>uploadSymbols</key><true/>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict>
</plist>
EOF

say "Export ($DESTINATION)"
EXPORT="$OUT/Gauges-$VERSION-$BUILD"
rm -rf "$EXPORT"
xcodebuild -exportArchive -archivePath "$ARCHIVE" -exportPath "$EXPORT" -exportOptionsPlist "$OPTIONS" \
  -allowProvisioningUpdates "$@" | tail -n 20

say "Result"
echo "Version $VERSION, build $BUILD"
IPA=$(ls "$EXPORT"/*.ipa 2>/dev/null | head -n 1)
[ -n "$IPA" ] || stop "The export made no .ipa."
echo "$IPA"
if [ "$UPLOAD" = 0 ]; then
  echo "Upload it with the Transporter app, or run this script with --upload."
  exit 0
fi

# 5. Upload with the same key. altool reads the key file from --p8-file-path.
say "Upload to App Store Connect"
UPLOAD_LOG="$OUT/upload-$VERSION-$BUILD.log"
if xcrun altool --upload-package "$IPA" --api-key "$ASC_KEY_ID" --api-issuer "$ASC_ISSUER_ID" \
  --p8-file-path "$ASC_KEY_PATH" --output-format normal >"$UPLOAD_LOG" 2>&1; then
  tail -n 20 "$UPLOAD_LOG"
  echo
  echo "UPLOAD OK: version $VERSION, build $BUILD is on App Store Connect. Apple processes it before it shows in TestFlight."
else
  tail -n 40 "$UPLOAD_LOG" >&2
  stop "The upload failed. See $UPLOAD_LOG. A build number can go up one time only: if this one is there already, set a new build number."
fi
