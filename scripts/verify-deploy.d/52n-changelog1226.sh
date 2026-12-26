# shellcheck shell=bash
# ── 52n. THE CHANGELOG OF 26 DECEMBER: what went live and was verified on
# 2026-12-26.
#
# The owner's rule (2026-10-10): an entry only for a change that is live and
# checked live, dated the day it went live, in nine languages. This round,
# three entries, live with 180d463bb:
#   - job alert emails list up to ten jobs in three parts, new matches, still
#     open and matching, similar roles near you, with a plain-text part (PR
#     171, job-alerts and send-search-digest 2026-12-25.1);
#   - Check fit round 11: skill chips without generic words or the job's
#     title, a plain message for a posting with no description, 320 px,
#     saving from the board linking the score, no Get started for members,
#     and Try a similar search on a thin search (PR 172, job-fit 2026-12-26.1);
#   - account round 11: Ready to apply on saved jobs, interviews that keep
#     their time of day in your own time zone, a heading that counts what is
#     due today, and screen-reader and voice-control names (PR 173).
# Each title is judged once the US English changelog chunk carries the first
# key: on the crawler copy of /changelog with its date, and the eight other
# languages' changelog chunks carrying all three keys. The claims below are
# read every run, and a claim production does not hold is a FAIL:
#   L1  the builds the entries need: job-alerts 2026-12-25.1,
#       send-search-digest 2026-12-25.1, job-fit 2026-12-26.1; or later.
#   L2  the board offers a similar search and says when a posting has no
#       description: boardUi.trySimilarSearch and listing.fitNoDescriptionSite
#       in the board and the chunks it reaches.
#   L3  the account says Ready to apply and counts what is due today:
#       accountView.readyAll, accountView.readyCount and
#       accountView.pageTitleToDo in the account page and the chunks it
#       reaches.
#
# Its own names only: every variable here starts VD52N_, because the sections
# share one shell and K, RB, B, SITE and UA belong to every section after it.
#
# Read-only: crawler GETs of /changelog, GETs of pages, the entry and the
# chunks it names, and OPTIONS preflights. Nothing is sent, bought or written;
# no sign-in, scan or mail.
echo "== 52n. changelog of 26 December: the round that went live, judged =="
rm -rf /tmp/vd_52n_*
mkdir -p /tmp/vd_52n_c
VD52N_FIRST=jobAlertEmailsShowUpTo10JobsNewMatchesStillOpenOnesAndSimilarRoles
VD52N_KEYS="jobAlertEmailsShowUpTo10JobsNewMatchesStillOpenOnesAndSimilarRoles checkFitShowsRealSkillsSaysWhenAJobHasNoDescriptionAndSuggestsASimilarSearch savedJobsSayWhenYouAreReadyToApplyAndInterviewsKeepTheirTimeOfDay"

VD52N_CL=$(curl -s -m 30 -A "$UA" "$SITE/changelog")
curl -s -m 30 "$SITE/" -o /tmp/vd_52n_home.html
VD52N_MAIN=$(grep -oE '/assets/index-[A-Za-z0-9_-]+\.js' /tmp/vd_52n_home.html 2>/dev/null | head -1)
if [ -n "$VD52N_MAIN" ]; then curl -s -m 60 "$SITE$VD52N_MAIN" -o /tmp/vd_52n_entry.js; else : > /tmp/vd_52n_entry.js; fi

# The US English changelog chunk (never en-GB), as 52l finds it.
VD52N_US=""
VD52N_CH=""
for VD52N_CX in $(bash scripts/verify-us-english.sh "$SITE$VD52N_MAIN"); do
  [ -z "$VD52N_CH" ] || break
  VD52N_TRY=$(curl -s -m 60 "$SITE/assets/$VD52N_CX")
  printf '%s' "$VD52N_TRY" | grep -q "workdayCompanyPagesLostTheirFacts" || continue
  VD52N_US=$VD52N_TRY
  VD52N_CH=$VD52N_CX
done

vd52n_date() { grep -oE "id: \"$1\", date: \"[0-9]{4}-[0-9]{2}-[0-9]{2}\"" src/data/changelog.ts 2>/dev/null | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2}' | head -1; }
VD52N_BAD=""
for VD52N_K in $VD52N_KEYS; do [ "$(vd52n_date "$VD52N_K")" = 2026-12-26 ] || VD52N_BAD="$VD52N_BAD $VD52N_K"; done
if [ -n "$VD52N_BAD" ]; then echo "FAIL  src/data/changelog.ts does not date$VD52N_BAD 2026-12-26"; fi

if [ -z "$VD52N_US" ]; then
  echo "FAIL  no US English changelog chunk the served entry names carries workdayCompanyPagesLostTheirFacts (the frontend is not serving, or the bundle layout moved): the 26 December entries cannot be judged"
elif ! printf '%s' "$VD52N_US" | grep -q "$VD52N_FIRST"; then
  echo "INFO  the 26 December entries are applied but the US English changelog chunk ($VD52N_CH) does not carry them yet: the frontend publish has not happened"
else
  echo "PASS  the US English changelog chunk ($VD52N_CH) carries the 26 December entries: every line about them is judged"
  VD52N_DATES=$(printf '%s' "$VD52N_CL" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2} · [A-Za-z ·]*</p><h2' | cut -c1-10)
  VD52N_N=$(printf '%s' "$VD52N_DATES" | grep -c '^[0-9]')
  VD52N_OLDEST=$(printf '%s\n' "$VD52N_DATES" | sort | head -1)
  while IFS='|' read -r VD52N_K VD52N_T; do
    [ -n "$VD52N_T" ] || continue
    VD52N_WANT=$(vd52n_date "$VD52N_K")
    VD52N_TE=$(printf '%s' "$VD52N_T" | sed "s/'/\\&#x27;/g")
    VD52N_ROW=$(printf '%s' "$VD52N_CL" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2} · [A-Za-z ·]*</p><h2[^>]*>[^<]*<' | grep -F -e ">$VD52N_T<" -e ">$VD52N_TE<" | head -1 | cut -c1-10)
    if [ -n "$VD52N_ROW" ] && [ "$VD52N_ROW" = "$VD52N_WANT" ]; then echo "PASS  /changelog serves crawlers \"$VD52N_T\", dated $VD52N_WANT"
    elif [ -n "$VD52N_ROW" ]; then echo "FAIL  /changelog dates \"$VD52N_T\" $VD52N_ROW, want ${VD52N_WANT:-no date}, the date changelog.ts gives it"
    elif ! printf '%s' "$VD52N_US" | grep -qF "$VD52N_T"; then echo "FAIL  the 26 December entries are published, but neither /changelog nor the US English changelog strings carry \"$VD52N_T\""
    elif [ "$VD52N_N" -ge 30 ] && [ ! "$VD52N_OLDEST" \< "$VD52N_WANT" ]; then echo "PASS  \"$VD52N_T\" is past the newest 30 entries the crawler page lists, and the US English changelog strings carry it"
    else echo "FAIL  the US English changelog strings carry \"$VD52N_T\", but the crawler copy of /changelog does not (the prerender did not rebuild)"; fi
  done <<'VD52N_TITLES'
jobAlertEmailsShowUpTo10JobsNewMatchesStillOpenOnesAndSimilarRoles|Job alert emails show up to 10 jobs: new matches, ones still open, and similar roles near you
checkFitShowsRealSkillsSaysWhenAJobHasNoDescriptionAndSuggestsASimilarSearch|Check fit shows real skills, says when a job has no description, and suggests a similar search
savedJobsSayWhenYouAreReadyToApplyAndInterviewsKeepTheirTimeOfDay|Saved jobs show when you are ready to apply, and interviews keep their time of day
VD52N_TITLES
  for VD52N_L in en-GB de es fr hi nl pt tl; do
    VD52N_LC=""
    VD52N_LCH=""
    for VD52N_LCX in $(grep -oE "\"\\./$VD52N_L-[A-Za-z0-9_-]+\\.js\"" /tmp/vd_52n_entry.js | tr -d '"' | sed 's|^\./||' | sort -u); do
      VD52N_TRY=$(curl -s -m 30 "$SITE/assets/$VD52N_LCX")
      printf '%s' "$VD52N_TRY" | grep -q "workdayCompanyPagesLostTheirFacts" || continue
      VD52N_LC=$VD52N_TRY
      VD52N_LCH=$VD52N_LCX
      break
    done
    if [ -z "$VD52N_LC" ]; then echo "FAIL  no $VD52N_L changelog chunk the served entry names carries workdayCompanyPagesLostTheirFacts: the 26 December entries cannot be shown in $VD52N_L"; continue; fi
    VD52N_MISS=""
    for VD52N_K in $VD52N_KEYS; do printf '%s' "$VD52N_LC" | grep -q "$VD52N_K" || VD52N_MISS="$VD52N_MISS $VD52N_K"; done
    if [ -z "$VD52N_MISS" ]; then echo "PASS  the $VD52N_L changelog strings ($VD52N_LCH) carry all three 26 December entries"
    else echo "FAIL  the $VD52N_L changelog strings ($VD52N_LCH) lack$VD52N_MISS"; fi
  done
fi

# ── What the entries claim, on today's production. ──────────────────────────
vd52n_closure() { # $1 page chunk prefix, $2 out file; prints the seed's name
  local seed q next c n=0 seen=" "
  seed=$(grep -oE "/$1-[A-Za-z0-9_-]+\\.js" /tmp/vd_52n_entry.js 2>/dev/null | head -1 | sed 's#^/##')
  : > "/tmp/vd_52n_$2.js"
  q="$seed"
  while [ -n "$q" ] && [ "$n" -lt 140 ]; do
    next=""
    for c in $q; do
      case "$seen" in *" $c "*) continue;; esac
      seen="$seen$c "
      n=$((n + 1))
      curl -s -m 30 "$SITE/assets/$c" -o "/tmp/vd_52n_c/$c"
      { echo; cat "/tmp/vd_52n_c/$c" 2>/dev/null; } >> "/tmp/vd_52n_$2.js"
      next="$next $(grep -oE '(\./|assets/)[A-Za-z0-9_-]+\.js' "/tmp/vd_52n_c/$c" 2>/dev/null | sed -E 's#^(\./|assets/)##' | grep -vE '^(index|rb|en|en-GB|de|es|fr|hi|nl|pt|tl)-' | sort -u | tr '\n' ' ')"
    done
    q=$(printf '%s\n' $next | sort -u | tr '\n' ' ' | sed 's/^ *//; s/ *$//')
  done
  printf '%s' "$seed"
}
VD52N_JOBSN=$(vd52n_closure Jobs jobs)
VD52N_ACCN=$(vd52n_closure Account acc)

vd52n_build() { # $1 function: its x-fn-build, from a preflight (no tool runs, nothing is counted)
  curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/$1" -H "x-rb-budget: probe" -H "apikey: $K" \
    -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g'
}
VD52N_BUILDS=""
VD52N_OK=""
for VD52N_SPEC in job-alerts:2026-12-25:1 send-search-digest:2026-12-25:1 job-fit:2026-12-26:1; do
  VD52N_FN=${VD52N_SPEC%%:*}; VD52N_REST=${VD52N_SPEC#*:}; VD52N_D=${VD52N_REST%%:*}; VD52N_NUM=${VD52N_REST#*:}
  VD52N_GOT=$(vd52n_build "$VD52N_FN")
  VD52N_BUILDS="$VD52N_BUILDS
$VD52N_FN=${VD52N_GOT:-none}"
  if build_ge "$VD52N_FN" "${VD52N_GOT:-none}" "$VD52N_D" "$VD52N_NUM"; then VD52N_OK="$VD52N_OK $VD52N_FN.$VD52N_D.$VD52N_NUM"; fi
done

VD52N_P=/tmp/vd_52n_ VD52N_JOBSN="$VD52N_JOBSN" VD52N_ACCN="$VD52N_ACCN" VD52N_BUILDS="$VD52N_BUILDS" VD52N_OK="$VD52N_OK" node -e '
const fs = require("fs");
const E = process.env, P = E.VD52N_P;
const txt = (f) => { try { return fs.readFileSync(P + f, "utf8"); } catch { return ""; } };
const ok = new Set(E.VD52N_OK.split(" ").filter(Boolean));
const builds = Object.fromEntries(E.VD52N_BUILDS.split("\n").filter(Boolean).map((l) => l.split("=")));
const out = [];
const live = (id, pass, yes, no) => out.push((pass ? "PASS  " : "FAIL  ") + id + " " + (pass ? yes : no));
const keys = (id, src, name, seed, list, yes) => {
  if (!src.trim()) return live(id, false, "", "the " + name + " chunk " + (seed || "(none named)") + " could not be read, so the claim cannot be judged");
  const miss = list.filter((k) => !src.includes("\"" + k + "\""));
  live(id, !miss.length, yes, "the " + name + " and the chunks it reaches never read " + miss.join(", "));
};
const want = ["job-alerts.2026-12-25.1", "send-search-digest.2026-12-25.1", "job-fit.2026-12-26.1"];
const short = want.filter((b) => !ok.has(b));
const desc = (f) => f + " answers " + (builds[f] && builds[f] !== "none" ? builds[f] : "no build");
live("L1", !short.length, "every function the entries describe is live: " + Object.keys(builds).map((f) => builds[f]).join(", "), "not yet at " + short.join(", ") + " (" + short.map((b) => desc(b.split(".")[0])).join("; ") + ")");
keys("L2", txt("jobs.js"), "board", E.VD52N_JOBSN, ["boardUi.trySimilarSearch", "listing.fitNoDescriptionSite"], "the board offers Try a similar search, and Check fit says when a posting has no description");
keys("L3", txt("acc.js"), "account", E.VD52N_ACCN, ["accountView.readyAll", "accountView.readyCount", "accountView.pageTitleToDo"], "saved jobs say Ready to apply with what is done, and the heading counts what is due today");
for (const l of out) console.log(l);
'
