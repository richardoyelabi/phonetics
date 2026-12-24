# Phonetics

A small Android app that shows the IPA transcription, pronunciation audio and English meaning of French and German words, with a guide to every sound.

- **Offline:** transcriptions (about 277,000 French and 800,000 German spellings), English translations and the sound guide.
- **Online:** human recordings from Wikimedia Commons, and Wiktionary transcriptions for words missing offline.
- **Phone voice:** used for phrases and for words nobody has recorded. It needs a French or German voice in Android's text-to-speech settings.
- Select text in another app and choose *Phonetics*, or share text to it, to look it up.

Phrases are transcribed word by word. French elision and obligatory liaisons after common small words are applied. Optional liaisons are not.

## Build

On Ubuntu, without Android Studio:

    sudo apt install openjdk-21-jdk-headless aapt apksigner zipalign dalvik-exchange espeak-ng zip curl python3
    KEYSTORE=/path/to/key.jks KEYPASS=... ./build.sh     # writes build/phonetics.apk

The first build downloads the dictionary data and creates `assets/dict.db`. Android only installs an update over the old app if it is signed with the same key, so keep the keystore safe. It is not in this repository.

If the data changes, raise `VERSION` in `Dict.java`. For every release, raise `versionCode` in `AndroidManifest.xml`.

## Test

    python3 test/server.py &
    npm install playwright && node test/ui.js /tmp       # writes screenshots there

The test checks hand-written reference transcriptions, liaison cases and that each guide example contains its sound.

## Layout

- `assets/core.js` lookup, phrases, liaison. `assets/online.js` Wiktionary and Commons. `assets/phonemes.js` sound guide. `assets/app.js` screens.
- `src/` Android shell: unpacks the dictionary, runs queries and speaks text.
- `tools/` downloads the data and builds the dictionary.

## Data and licences

- [ipa-dict](https://github.com/open-dict-data/ipa-dict): main transcriptions (German part CC BY-SA, from Wiktionary).
- [WikiPron](https://github.com/CUNY-CL/wikipron): extra variants, from Wiktionary (CC BY-SA).
- [Wiktionary-Dictionaries](https://github.com/Vuizur/Wiktionary-Dictionaries): translations, from English Wiktionary (CC BY-SA and GFDL).
- Recordings: Wikimedia Commons, each under the licence shown in the app.
- `assets/ipa.woff2`: a subset of Noto Sans (SIL Open Font License).
