#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
sparkle=.build/sparkle
mkdir -p "$sparkle"
archive="$sparkle/archive.tar.xz"
if [[ ! -f "$archive" ]]; then
  curl --fail --location --retry 3 --silent --show-error https://github.com/sparkle-project/Sparkle/releases/download/2.11.0/Sparkle-2.11.0.tar.xz -o "$archive.part"
  mv "$archive.part" "$archive"
fi
echo "34940e60a4f8a0b1c3bcbb8a6ecc15a0708b55d0b667e9a3bfc732df354bb89e  $archive" | shasum -a 256 -c -
tar -xf "$archive" -C "$sparkle" Sparkle.framework LICENSE bin
app=.build/ChartPro.app
rm -rf "$app"
res="$app/Contents/Resources"
mkdir -p "$res" "$app/Contents/MacOS" "$app/Contents/Frameworks"
cp Info.plist "$app/Contents/"
if [[ -n "${GITHUB_RUN_NUMBER:-}" ]]; then
  plutil -replace CFBundleVersion -string "$((999+GITHUB_RUN_NUMBER))" "$app/Contents/Info.plist"
  plutil -replace CFBundleShortVersionString -string "1.0.$((GITHUB_RUN_NUMBER-1))" "$app/Contents/Info.plist"
fi
cp "Rhythmic Markings.pdf" listen.html app.js planning.js editor.js home.js import.js layout.js music.js songselect.js style.css Chart.icns Credits.rtf vendor/piano/Piano-LICENSE vendor/pdfjs-LICENSE "$res/"
cp "$sparkle/LICENSE" "$res/Sparkle-LICENSE"
ditto --norsrc --noextattr "$sparkle/Sparkle.framework" "$app/Contents/Frameworks/Sparkle.framework"
python3 - "$res" <<'PY'
import sys,pathlib,base64,json
read=lambda s:pathlib.Path(s).read_text()
samples=[base64.b64encode(pathlib.Path(f'vendor/piano/{n}.m4a').read_bytes()).decode() for n in range(48,73,3)]
s=read('index.html').replace('<!-- piano -->',json.dumps(samples))
controls=read('listen.html')
s=s.replace('<!-- transport -->',controls[controls.index('<style>'):controls.index('<div id="video"')]+controls[controls.index('<main>'):controls.index('</main>')+7])
for name in ('pdf.worker','pdf'):
    s=s.replace('<!-- '+name+' -->','<script type="module">'+read('vendor/'+name+'.min.mjs')+'</script>')
pathlib.Path(sys.argv[1],'index.html').write_text(s)
PY
xcrun clang -arch arm64 -arch x86_64 -isysroot "$(xcrun --show-sdk-path)" -O2 -fobjc-arc -mmacosx-version-min=15.0 -framework AuthenticationServices -framework Security -framework CoreImage -framework PDFKit -framework Cocoa -framework WebKit -F"$sparkle" -framework Sparkle -Wl,-rpath,@executable_path/../Frameworks main.m -o "$app/Contents/MacOS/ChartPro"
xattr -cr "$app"
codesign --force --sign - "$app"
codesign --verify --strict --deep "$app"
ditto -c -k --keepParent --norsrc --noextattr "$app" .build/ChartPro.zip
