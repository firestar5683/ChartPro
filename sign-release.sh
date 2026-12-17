#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.build"
info=ChartPro.app/Contents/Info.plist
field(){ plutil -extract "$1" raw "$info"; }
version=$(field CFBundleShortVersionString)
build=$(field CFBundleVersion)
sign(){
  if [[ -n "${SPARKLE_PRIVATE_KEY:-}" ]]; then
    printf '%s\n' "$SPARKLE_PRIVATE_KEY" | sparkle/bin/sign_update --ed-key-file - "$@"
  else
    sparkle/bin/sign_update --account "$(field CFBundleIdentifier)" "$@"
  fi
}
signature=$(sign -p ChartPro.zip)
node - "$(field SUPublicEDKey)" "$signature" <<'JS'
const fs=require('node:fs'), crypto=require('node:crypto')
const key=crypto.createPublicKey({key:{kty:'OKP',crv:'Ed25519',x:Buffer.from(process.argv[2],'base64').toString('base64url')},format:'jwk'})
if(!crypto.verify(null,fs.readFileSync('ChartPro.zip'),key,Buffer.from(process.argv[3],'base64')))throw Error('Archive does not match the update key in the app.')
JS
cat > appcast.xml <<XML
<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle">
  <channel>
    <title>ChartPro</title>
    <sparkle:bundleIdentifier>$(field CFBundleIdentifier)</sparkle:bundleIdentifier>
    <item>
      <title>ChartPro $version</title>
      <sparkle:version>$build</sparkle:version>
      <sparkle:shortVersionString>$version</sparkle:shortVersionString>
      <sparkle:minimumSystemVersion>$(field LSMinimumSystemVersion)</sparkle:minimumSystemVersion>
      <enclosure url="https://github.com/firestar5683/ChartPro/releases/download/v$version/ChartPro.zip" type="application/octet-stream" length="$(stat -f %z ChartPro.zip)" sparkle:edSignature="$signature" />
    </item>
  </channel>
</rss>
XML
sign appcast.xml
sign --verify appcast.xml
if [[ -f ChartPro-Setup.exe ]]; then
  digest=$(shasum -a 256 ChartPro-Setup.exe | cut -d' ' -f1)
  printf '%s %s' "$version" "$digest" > windows-payload
  printf '{"version":"%s","sha256":"%s","signature":"%s"}\n' "$version" "$digest" "$(sign -p windows-payload)" > windows.json
  node -e "require('../windows/verify')(require('./windows.json'),process.argv[1])" "$(field SUPublicEDKey)"
fi
