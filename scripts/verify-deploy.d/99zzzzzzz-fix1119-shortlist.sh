# shellcheck shell=bash
# ── 99zzzzzzz-fix1119-shortlist. THE 2026-11-19 RECONCILE, LANE SHORTLIST
# (branch fix/1119-shortlist): S11-111, S14X-105, S14X-106 and SH-M1.
# shortlist-evaluate's redactor (its build stamp is bumped by the integration
# lane), the Shortlist page, and the page's own string shard in nine
# languages (src/i18n/shards/shortlist, root shortlistPage).
#
# Named 99zzzzzzz-* as the bug-round sections are: it sorts after every
# 99zzzzzz-* file in byte order and under a locale that ignores the dash.
#
# THE CLAIMS, one line each:
#   F1  S14X-105/106: shortlist-evaluate's preflight serves
#       shortlist-evaluate.2026-11-21.1 or later, the build whose redactor
#       masks a name's kana reading, a team named by its players' sex and
#       "I am 66 and ...". FAIL on any older build or none.
#   U1  S11-111: once the Shortlist chunk reads its strings from the shard
#       (the stage), its upload handler reads the refusal's status and code:
#       FAIL while the chunk still prints the too-little-text sentence as a
#       literal, the handler that told every refusal, a 429 included, that
#       the file had too little text. Before the stage: INFO.
#   D1  SH-M1: the live entry maps ./shards/shortlist/de.json to a chunk that
#       carries the shortlistPage group in German. FAIL unless it does.
#
# NOT PROVABLE FROM OUTSIDE without an employer session and a model call,
# which this verifier never makes, so INFO here and proved in the suite:
#   S14X-105/106 a-name-in-kana-a-womens-team-and-i-am-66-are-masked
#   S11-111      a-rate-limited-upload-says-so-on-the-shortlist
#   SH-M1        the-shortlist-page-speaks-the-readers-language
#
# READ-ONLY. One OPTIONS preflight (it runs no function logic) and GETs of
# the homepage, its entry, the Shortlist chunk and the German shard chunk.
# No evaluate call is made and nothing is posted.
echo "== 99zzzzzzz-fix1119-shortlist. reconcile lane shortlist: a refused upload says what refused it, a name's kana reading is masked, the page speaks German =="

rm -f /tmp/vd_f19sl_home.html /tmp/vd_f19sl_entry.js /tmp/vd_f19sl_page.js /tmp/vd_f19sl_cand.js /tmp/vd_f19sl_de.js

# ---- F1: the redactor's build ----
VDF19SL_H=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/shortlist-evaluate" -H "apikey: $K" -H "Authorization: Bearer $K" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if [ -z "$VDF19SL_H" ]; then
  echo "FAIL  F1 shortlist-evaluate preflight carries no x-fn-build (the function is not deployed, or its preflight does not answer): the kana, team and age masking cannot be shown live"
elif build_ge shortlist-evaluate "$VDF19SL_H" "2026-11-21" "1"; then
  echo "PASS  F1 S14X-105/106 shortlist-evaluate preflight x-fn-build = $VDF19SL_H (shortlist-evaluate.2026-11-21.1 or later: a name's kana reading, a team named by its players' sex and \"I am 66 and ...\" are masked)"
else
  echo "FAIL  F1 S14X-105/106 shortlist-evaluate preflight x-fn-build = $VDF19SL_H, older than shortlist-evaluate.2026-11-21.1: the reading printed beside a Japanese name and \"Women's Basketball Team\" still reach the scorer"
fi

# ---- the site ----
curl -s -m 30 "$SITE/" > /tmp/vd_f19sl_home.html
VDF19SL_MAIN=$(grep -o '/assets/index-[^"]*\.js' /tmp/vd_f19sl_home.html | head -1)
[ -n "$VDF19SL_MAIN" ] && curl -s -m 60 "$SITE$VDF19SL_MAIN" > /tmp/vd_f19sl_entry.js
# The Shortlist chunk is the one that decides through shortlist_decide.
VDF19SL_PAGEN=""
for VDF19SL_C in $( { [ -f /tmp/vd_f19sl_entry.js ] && grep -oE 'Shortlist-[A-Za-z0-9_-]+\.js' /tmp/vd_f19sl_entry.js; } | sort -u); do
  rm -f /tmp/vd_f19sl_cand.js
  curl -s -m 30 "$SITE/assets/$VDF19SL_C" > /tmp/vd_f19sl_cand.js
  if grep -qF 'shortlist_decide' /tmp/vd_f19sl_cand.js; then VDF19SL_PAGEN=$VDF19SL_C; cp /tmp/vd_f19sl_cand.js /tmp/vd_f19sl_page.js; break; fi
done

# ---- U1: the upload handler reads the refusal ----
if [ -z "$VDF19SL_MAIN" ]; then
  echo "FAIL  U1 the homepage names no /assets/index-*.js entry: the published app cannot be read"
elif [ -z "$VDF19SL_PAGEN" ]; then
  echo "FAIL  U1 the entry $VDF19SL_MAIN names no Shortlist chunk that decides through shortlist_decide: the bundle layout moved, so the upload handler cannot be judged"
else
  VDF19SL_STAGE=old; grep -qF 'shortlistPage.' /tmp/vd_f19sl_page.js && VDF19SL_STAGE=published
  VDF19SL_OLD=no; grep -qF "Couldn't extract enough text from that file" /tmp/vd_f19sl_page.js && VDF19SL_OLD=yes
  VDF19SL_READS=no
  grep -qF 'shortlistPage.upload.retryIn' /tmp/vd_f19sl_page.js && grep -qF 'rate_limited_function' /tmp/vd_f19sl_page.js && grep -qF 'shortlistPage.upload.tooLittleText' /tmp/vd_f19sl_page.js && VDF19SL_READS=yes
  if [ "$VDF19SL_STAGE" = old ]; then
    echo "INFO  U1 S11-111 $VDF19SL_PAGEN reads no shortlistPage strings: the page is not published yet (until then a rate-limited upload still says the file had too little text)"
  elif [ "$VDF19SL_OLD" = yes ]; then
    echo "FAIL  U1 S11-111 $VDF19SL_PAGEN reads the shortlistPage strings but its upload handler still prints the too-little-text sentence as a literal: a 429 tells the employer the file had too little text"
  elif [ "$VDF19SL_READS" = yes ]; then
    echo "PASS  U1 S11-111 $VDF19SL_PAGEN's upload handler reads the refusal's status and code (rate_limited_function, the retry wait) and keeps the too-little-text sentence for an answer under 100 characters"
  else
    echo "FAIL  U1 S11-111 $VDF19SL_PAGEN reads the shortlistPage strings but carries no upload handler that reads a refusal's status (no retry wait or rate-limit code): the handler changed shape or the refusal is not read"
  fi
fi

# ---- D1: the German shard ----
VDF19SL_DEF=$( { [ -f /tmp/vd_f19sl_entry.js ] && grep -oE '"\./shards/shortlist/de\.json":\(\)=>[A-Za-z_$]+\(\(\)=>import\("\./[A-Za-z0-9_-]+\.js"' /tmp/vd_f19sl_entry.js; } | head -1 | grep -oE '[A-Za-z0-9_-]+\.js"$' | tr -d '"')
if [ -z "$VDF19SL_MAIN" ]; then
  echo "FAIL  D1 the homepage names no entry, so the German Shortlist strings cannot be read"
elif [ -z "$VDF19SL_DEF" ]; then
  echo "FAIL  D1 SH-M1 the entry $VDF19SL_MAIN maps no ./shards/shortlist/de.json: a German employer reads /shortlist in English"
else
  curl -s -m 30 "$SITE/assets/$VDF19SL_DEF" > /tmp/vd_f19sl_de.js
  if grep -qF 'shortlistPage' /tmp/vd_f19sl_de.js && grep -qF 'So funktioniert Shortlist' /tmp/vd_f19sl_de.js && grep -qF 'Neue Stelle' /tmp/vd_f19sl_de.js && ! grep -qF 'How Shortlist works' /tmp/vd_f19sl_de.js; then
    echo "PASS  D1 SH-M1 $VDF19SL_DEF carries the shortlistPage group in German (So funktioniert Shortlist, Neue Stelle) and none of its English"
  else
    echo "FAIL  D1 SH-M1 $VDF19SL_DEF is mapped as ./shards/shortlist/de.json but carries no shortlistPage group with its German values"
  fi
fi

echo "INFO  S1 S14X-105, S14X-106 and S11-111 need an employer session and an upload or a model call, which this verifier never makes: a name's furigana, labelled or a bare hiragana line above it, is masked while a katakana title above it (システム エンジニア) and a company joined by a middle dot (ケイ・エス株式会社) are kept, a women's or men's team keeps its sport and loses the possessive, \"I am 66 and ...\" is masked while \"I'm 15.2% ahead\" is kept (a-name-in-kana-a-womens-team-and-i-am-66-are-masked), and a 429 upload says the limit is reached and when it opens again (a-rate-limited-upload-says-so-on-the-shortlist), all proved in the suite"
