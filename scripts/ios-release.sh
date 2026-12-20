#!/usr/bin/env bash
# Compila una app para iOS y la sube a App Store Connect, sin EAS.
# Uso: APPLE_TEAM_ID=XXXXXXXXXX scripts/ios-release.sh <client|business|driver|admin> [--no-upload]
# Requiere: la cuenta de Apple Developer iniciada en Xcode y la app creada en App Store Connect.
set -euo pipefail

app="${1:-}"
case "$app" in client | business | driver | admin) ;; *)
	echo "Uso: APPLE_TEAM_ID=XXXXXXXXXX $0 <client|business|driver|admin> [--no-upload]" >&2
	exit 1
	;;
esac
destination=upload
if [ "${2:-}" = "--no-upload" ]; then destination=export; elif [ -n "${2:-}" ]; then
	echo "Opción desconocida: $2" >&2
	exit 1
fi
team="${APPLE_TEAM_ID:?Falta APPLE_TEAM_ID (developer.apple.com/account, sección Membership)}"

root="$(cd "$(dirname "$0")/.." && pwd)"

build=$(node -e '
const fs = require("fs");
const [file, app] = process.argv.slice(1);
const data = JSON.parse(fs.readFileSync(file, "utf8"));
data.iosBuilds = data.iosBuilds || {};
data.iosBuilds[app] = (data.iosBuilds[app] || 0) + 1;
const line = (o) => "{ " + Object.entries(o).map(([k, v]) => `"${k}": ${v}`).join(", ") + " }";
fs.writeFileSync(file, `{\n  "version": "${data.version}",\n  "builds": ${line(data.builds)},\n  "iosBuilds": ${line(data.iosBuilds)}\n}\n`);
console.log(data.iosBuilds[app]);
' "$root/versions.json" "$app")
echo "== $app: build de iOS $build"

cd "$root/app-$app"
CI=1 npx expo prebuild --platform ios --clean

workspace=$(ls -d ios/*.xcworkspace)
scheme=$(basename "$workspace" .xcworkspace)
out="ios/build/release"
mkdir -p "$out"

xcodebuild -workspace "$workspace" -scheme "$scheme" -configuration Release \
	-destination 'generic/platform=iOS' -archivePath "$out/$scheme.xcarchive" \
	-allowProvisioningUpdates DEVELOPMENT_TEAM="$team" CODE_SIGN_STYLE=Automatic archive

cat >"$out/ExportOptions.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>method</key><string>app-store-connect</string>
	<key>destination</key><string>$destination</string>
	<key>teamID</key><string>$team</string>
	<key>signingStyle</key><string>automatic</string>
	<key>manageAppVersionAndBuildNumber</key><false/>
</dict>
</plist>
PLIST

xcodebuild -exportArchive -archivePath "$out/$scheme.xcarchive" \
	-exportOptionsPlist "$out/ExportOptions.plist" -exportPath "$out/export" -allowProvisioningUpdates

echo "== Listo: $app build $build ($destination). Haz commit de versions.json."
