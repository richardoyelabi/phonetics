#!/bin/sh
# Download the open dictionary data. usage: fetch_data.sh DATA_DIR
set -e
R=https://raw.githubusercontent.com; mkdir -p "$1/ipadict" "$1/wikipron" "$1/vuizur"
get() { [ -s "$1" ] || curl -fsSL -o "$1" "$2"; }
for f in fr_FR de; do get "$1/ipadict/$f.txt" "$R/open-dict-data/ipa-dict/master/data/$f.txt"; done
for f in fra deu; do get "$1/wikipron/${f}_latn_broad.tsv" "$R/CUNY-CL/wikipron/master/data/scrape/tsv/${f}_latn_broad.tsv"; done
for f in French German; do get "$1/vuizur/$f.tsv" "$R/Vuizur/Wiktionary-Dictionaries/master/$f-English%20Wiktionary%20dictionary.tsv"; done
