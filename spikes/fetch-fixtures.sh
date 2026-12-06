#!/bin/sh
# Fetch the sample-encodings corpus files the e2e scripts and spikes open
# into fixtures/. They are committed, so this finds them present; it fetches
# only one that is missing. From the repo root:  sh spikes/fetch-fixtures.sh
# The Brandenburg in fixtures/ is repaired (see fixtures/README.md); a fresh
# fetch gives the collection's unrepaired file.
set -e
cd "$(dirname "$0")/.."
BASE="https://raw.githubusercontent.com/music-encoding/sample-encodings/master/MEI_5.0/Music/Complete_examples"
for f in Bach-JS_Ein_feste_Burg Borodin_StringTrio_g-minor Beethoven_Hymn_to_joy Bach-JS_BrandenburgConcert_No2_I_BWV1047; do
  if [ -s "fixtures/$f.mei" ]; then echo "have   fixtures/$f.mei"; continue; fi
  echo "fetch  fixtures/$f.mei"
  curl -sSf --max-time 300 -o "fixtures/$f.mei" "$BASE/$f.mei"
done
echo "fixtures ready: $(ls fixtures/*.mei | wc -l | tr -d ' ') scores"
