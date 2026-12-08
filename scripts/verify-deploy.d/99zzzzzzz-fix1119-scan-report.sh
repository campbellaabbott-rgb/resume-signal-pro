# shellcheck shell=bash
# ── 99zzzzzzz-fix1119-scan-report. BUG RECONCILE OF 2026-11-19, LANE
# SCAN-REPORT (branch fix/1119-scan-report). The ATS parse simulator the free
# report and the paid ATS Defense report show reads section headings in the
# report's languages and the scanners' phone rule (SCAN-03), and the local
# standards card cites no unpublished review (ORPH-06's card half). In the
# fix/1129-ship merge the scanners' own rule is origin/main's, the one they
# serve: SCAN-06 (a national number with no "+" and no leading 0) changes
# both resume-structure.ts copies, whose functions' build stamps sit in lane
# free-scan-engine's index.ts files, so it ships with that lane's two build
# bumps and its own section, and this section asks nothing of either
# scanner.
#
# THE CLAIMS, one line each:
#   B   generate-ats-defense (it bundles the simulator) serves 2026-11-21.1 or
#       later. Older, or no x-fn-build, is a FAIL.
#   P   the published parse simulator: the site chunk that holds the
#       simulator (found by its "Contact Info Extraction" label among the
#       scanner page's chunks) no longer holds the North-American-only phone
#       pattern and holds the scanners' phone-run pattern. The line names the
#       pattern it found. FAIL when the old one is still there once
#       generate-ats-defense serves this lane's build (the paste publishes the
#       site); INFO before that.
#   H   the same chunk carries the scanners' section tables (it holds the
#       German summary word zusammenfassung, which no chunk held before);
#       judged like P.
#   R   the local standards card's chunk (found by its "Local standards: "
#       title) prints no attribution to the unpublished review; judged like P.
#   L   FAIL when the scanner page's chunks cannot be read down to the
#       simulator and the card (the bundle layout moved: P, H and R cannot be
#       judged).
#   S   INFO: this section runs no scan (a model call with a body); what a
#       scan reads is judged by the lane's tests.
#
# READ-ONLY. One OPTIONS preflight and GETs of /resume-checker and its
# chunks. Nothing is posted and no scan is run.
echo "== 99zzzzzzz-fix1119-scan-report. bug reconcile 2026-11-19 scan-report: the parse simulator's headings and phone rule =="

VDSR1121_WANT="${VDSR1121_WANT:-generate-ats-defense:2026-11-21:1}"
VDSR1121_LIVE=0

# B: the build.
for VDSR1121_W in $VDSR1121_WANT; do
  VDSR1121_F=${VDSR1121_W%%:*}; VDSR1121_R=${VDSR1121_W#*:}; VDSR1121_D=${VDSR1121_R%%:*}; VDSR1121_N=${VDSR1121_R#*:}
  rm -f /tmp/vd_sr1121_hdr
  curl -s -m 30 -D /tmp/vd_sr1121_hdr -o /dev/null -X OPTIONS "$B/functions/v1/$VDSR1121_F" -H "apikey: $K" -H "Authorization: Bearer $K" \
    -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST"
  VDSR1121_H=$(tr -d '\r' < /tmp/vd_sr1121_hdr 2>/dev/null | grep -ai '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
  if [ -z "$VDSR1121_H" ]; then
    echo "FAIL  B $VDSR1121_F preflight carries no x-fn-build (not deployed, or its preflight does not answer; want $VDSR1121_F.$VDSR1121_D.$VDSR1121_N or later)"
  elif build_ge "$VDSR1121_F" "$VDSR1121_H" "$VDSR1121_D" "$VDSR1121_N"; then
    echo "PASS  B $VDSR1121_F preflight x-fn-build = $VDSR1121_H ($VDSR1121_D.$VDSR1121_N or later: the scan-report lane's simulator and phone rule)"
    [ "$VDSR1121_F" = generate-ats-defense ] && VDSR1121_LIVE=1
  else
    echo "FAIL  B $VDSR1121_F preflight x-fn-build = $VDSR1121_H, older than the scan-report lane needs (want $VDSR1121_F.$VDSR1121_D.$VDSR1121_N or later)"
  fi
done
rm -f /tmp/vd_sr1121_hdr

# The chunks: /resume-checker names the scanner's chunk (Index-*), which names
# the report's (FreeKeywordResults-*) and the parse simulator's
# (ATSParseSimulator-*). The simulator's code and the standards card may sit
# in any chunk those three import, so every chunk they name is read (at most
# 60), and each claim reads the chunk that holds its own code: the simulator
# by its "Contact Info Extraction" label, the card by its "Local standards: "
# title.
rm -rf /tmp/vd_sr1121_chunks; mkdir -p /tmp/vd_sr1121_chunks
curl -s -m 30 "$SITE/resume-checker" > /tmp/vd_sr1121_chunks/page.html
VDSR1121_IDX=$(grep -ao '/assets/Index-[A-Za-z0-9_-]*\.js' /tmp/vd_sr1121_chunks/page.html | head -1)
[ -n "$VDSR1121_IDX" ] && curl -s -m 60 "$SITE$VDSR1121_IDX" > "/tmp/vd_sr1121_chunks/$(basename "$VDSR1121_IDX")"
for VDSR1121_C in $(cat /tmp/vd_sr1121_chunks/Index-*.js 2>/dev/null | grep -aoE '(FreeKeywordResults|ATSParseSimulator)-[A-Za-z0-9_-]+\.js' | sort -u); do
  curl -s -m 60 "$SITE/assets/$VDSR1121_C" > "/tmp/vd_sr1121_chunks/$VDSR1121_C"
done
for VDSR1121_C in $(cat /tmp/vd_sr1121_chunks/Index-*.js /tmp/vd_sr1121_chunks/FreeKeywordResults-*.js /tmp/vd_sr1121_chunks/ATSParseSimulator-*.js 2>/dev/null \
    | grep -aoE '[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8}\.js' | sort -u | head -60); do
  [ -f "/tmp/vd_sr1121_chunks/$VDSR1121_C" ] || curl -s -m 60 "$SITE/assets/$VDSR1121_C" > "/tmp/vd_sr1121_chunks/$VDSR1121_C"
done
VDSR1121_SIM=$(grep -alF 'Contact Info Extraction' /tmp/vd_sr1121_chunks/*.js 2>/dev/null | head -1)
VDSR1121_CARD=$(grep -alF 'Local standards: ' /tmp/vd_sr1121_chunks/*.js 2>/dev/null | head -1)

VDSR1121_OLD='(\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b'
VDSR1121_NEW='(?<![\p{L}\p{N}+])(?:\+|00)?[ \t]?\(?\d[\d \t.()\-]{6,22}\d(?!\d)'
VDSR1121_REVIEW='52-country standards review'
vdsr1121_judge() { # $1 claim, $2 1 when it holds, $3 what holds, $4 what does not
  if [ "$2" = 1 ]; then echo "PASS  $1 $3"
  elif [ "$VDSR1121_LIVE" = 1 ]; then echo "FAIL  $1 $4, while generate-ats-defense serves the lane's build (the paste publishes the site with it)"
  else echo "INFO  $1 $4: the lane is not pasted yet (judged once generate-ats-defense serves 2026-11-21.1)"; fi
}

if [ -z "$VDSR1121_IDX" ] || [ -z "$VDSR1121_SIM" ] || [ -z "$VDSR1121_CARD" ]; then
  echo "FAIL  L /resume-checker could not be read down to the parse simulator's code and the standards card's (Index chunk: ${VDSR1121_IDX:-none}; simulator chunk: ${VDSR1121_SIM:+found}${VDSR1121_SIM:-none}; card chunk: ${VDSR1121_CARD:+found}${VDSR1121_CARD:-none}): the bundle layout moved, so P, H and R cannot be judged"
else
  VDSR1121_SIMNAME=$(basename "$VDSR1121_SIM")
  VDSR1121_CARDNAME=$(basename "$VDSR1121_CARD")
  echo "INFO  L the parse simulator's code is in /assets/$VDSR1121_SIMNAME and the standards card's in /assets/$VDSR1121_CARDNAME"
  # P: the phone pattern, named as built.
  VDSR1121_BUILT=$(grep -aoE '[A-Za-z_$][A-Za-z0-9_$]*=/\(\\\+\?\\d\{1,3\}[^/]*\\b/' "$VDSR1121_SIM" | head -1)
  if grep -aqF "$VDSR1121_OLD" "$VDSR1121_SIM"; then VDSR1121_P=0; else VDSR1121_P=1; fi
  grep -aqF "$VDSR1121_NEW" "$VDSR1121_SIM" || VDSR1121_P=0
  vdsr1121_judge P "$VDSR1121_P" \
    "the published simulator (/assets/$VDSR1121_SIMNAME) holds the scanners' phone-run pattern /$VDSR1121_NEW/ and not the North-American-only one (SCAN-03)" \
    "the published simulator (/assets/$VDSR1121_SIMNAME) still holds the North-American-only phone pattern ${VDSR1121_BUILT:-/$VDSR1121_OLD/} or lacks the scanners' phone-run pattern (SCAN-03)"
  # H: the section tables (the word alone: the build may quote it with " or `).
  if grep -aqF 'zusammenfassung' "$VDSR1121_SIM"; then VDSR1121_HT=1; else VDSR1121_HT=0; fi
  vdsr1121_judge H "$VDSR1121_HT" \
    "the published simulator carries the scanners' section tables (it holds zusammenfassung), so a German, Spanish or French CV's headings are read (SCAN-03)" \
    "the published simulator carries no section table (no zusammenfassung), so a German, Spanish or French CV is still failed for its headings (SCAN-03)"
  # R: the unpublished review, in the card's own chunk.
  if grep -aqF "$VDSR1121_REVIEW" "$VDSR1121_CARD"; then VDSR1121_RR=0; else VDSR1121_RR=1; fi
  vdsr1121_judge R "$VDSR1121_RR" \
    "the local standards card (/assets/$VDSR1121_CARDNAME) prints no attribution to the unpublished '$VDSR1121_REVIEW' (ORPH-06, the card's half)" \
    "the local standards card (/assets/$VDSR1121_CARDNAME) still prints the attribution to the unpublished '$VDSR1121_REVIEW' (ORPH-06, the card's half)"
fi
rm -rf /tmp/vd_sr1121_chunks

# S: what this section does not see.
echo "INFO  S the scan-report lane changes how the parse simulator reads headings and phone numbers, and leaves the scanners on the rule and the builds they serve (SCAN-06 ships with lane free-scan-engine); this verifier runs no scan (a model call with a body), so that behaviour is judged by the lane's tests (src/test/a-german-cv-and-a-uk-number-pass-the-ats-simulator.test.ts, src/test/an-international-phone-number-is-not-reported-missing.test.ts), not here"
