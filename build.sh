#!/bin/sh
# Build a signed APK without Android Studio.
# Needs: JDK 17+, aapt2, dalvik-exchange, zipalign, apksigner (all in Ubuntu apt), python3, espeak-ng.
# usage: KEYSTORE=path KEYPASS=secret ./build.sh
set -e
cd "$(dirname "$0")"
: "${DATA:=build/data}" "${PLATFORM:=build/android-34.jar}" "${KEYSTORE:?set KEYSTORE}" "${KEYPASS:?set KEYPASS}"
export KEYPASS
V=14-robolectric-10818077
mkdir -p build/classes
[ -s "$PLATFORM" ] || curl -fsSL -o "$PLATFORM" "https://repo1.maven.org/maven2/org/robolectric/android-all/$V/android-all-$V.jar"
[ -s assets/dict.db ] || { sh tools/fetch_data.sh "$DATA"; python3 tools/build_db.py "$DATA" assets/dict.db; }
rm -rf build/classes/* build/*.apk build/res.zip
aapt2 compile --dir res -o build/res.zip
aapt2 link -I "$PLATFORM" --manifest AndroidManifest.xml -A assets -o build/raw.apk build/res.zip
javac -nowarn --release 8 -cp "$PLATFORM" -d build/classes src/com/richard/phonetics/*.java
dalvik-exchange --dex --min-sdk-version=26 --output=build/classes.dex build/classes
(cd build && zip -qj raw.apk classes.dex)
zipalign -f 4 build/raw.apk build/aligned.apk
apksigner sign --ks "$KEYSTORE" --ks-pass env:KEYPASS --out build/phonetics.apk build/aligned.apk
apksigner verify --verbose build/phonetics.apk | head -4
ls -l build/phonetics.apk
