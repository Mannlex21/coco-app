#!/usr/bin/env bash
# Compila una app para iOS y la sube a App Store Connect, sin EAS.
# Uso: APPLE_TEAM_ID=XXXXXXXXXX scripts/ios-release.sh <client|business|driver|admin> [--no-upload]
# Requiere: la app creada en App Store Connect y UNA de estas dos formas de firmar:
#  - (recomendada) llave de API de App Store Connect: ASC_KEY_ID, ASC_ISSUER_ID y ASC_KEY_PATH (ruta al .p8).
#    No depende del llavero ni de la sesión de Xcode.
#  - la cuenta de Apple Developer iniciada en Xcode (la sesión puede caducar a mitad de varios builds).
set -euo pipefail

# Credenciales locales (fuera de git): APPLE_TEAM_ID, ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH.
# shellcheck disable=SC1091
[ -f "$HOME/.coco-asc.env" ] && . "$HOME/.coco-asc.env"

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

auth=()
if [ -n "${ASC_KEY_ID:-}" ] || [ -n "${ASC_ISSUER_ID:-}" ] || [ -n "${ASC_KEY_PATH:-}" ]; then
	: "${ASC_KEY_ID:?Falta ASC_KEY_ID}" "${ASC_ISSUER_ID:?Falta ASC_ISSUER_ID}" "${ASC_KEY_PATH:?Falta ASC_KEY_PATH}"
	[ -f "$ASC_KEY_PATH" ] || { echo "No existe ASC_KEY_PATH: $ASC_KEY_PATH" >&2; exit 1; }
	auth=(-authenticationKeyPath "$ASC_KEY_PATH" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID")
	echo "== Firmando con la llave de API de App Store Connect"
fi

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
	-allowProvisioningUpdates ${auth[@]+"${auth[@]}"} DEVELOPMENT_TEAM="$team" CODE_SIGN_STYLE=Automatic archive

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
	-exportOptionsPlist "$out/ExportOptions.plist" -exportPath "$out/export" -allowProvisioningUpdates ${auth[@]+"${auth[@]}"}

echo "== Listo: $app build $build ($destination). Haz commit de versions.json."
