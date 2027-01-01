# shellcheck shell=bash
# ── 52m. THE CHANGELOG OF 25 DECEMBER: what went live and was verified on
# 2026-12-25.
#
# The owner's rule (2026-10-10): an entry only for a change that is live and
# checked live, dated the day it went live, in nine languages. This round:
#   - the three entries that waited in docs/changelog-pending/dec24.json for
#     their functions (real skills and years from dates, Check fit's own
#     allowance, a city that stays in its state), applied now that those
#     functions are deployed (job-fit at a later build that includes them);
#   - ten entries for what merged and went live on 25 December: faster first
#     loads (PR 155), résumé matching (PR 156, job-fit 2026-12-24.1), Check fit
#     round 10 (PR 157) and account rounds 2 to 9 (PRs 154, 158 to 164; the
#     tracker notes column of PR 164 is applied);
#   - one entry for account round 10 (PR 166), live with 38bd5f537 and the
#     newest of the fourteen: notes that survive closing the tab, a Your notes
#     line on interviews and the prep sheet, a résumé file over a scan with
#     Undo, Do next asking for an interview date, Closed keeping keyboard
#     focus, and the nine-language and screen-reader pass.
# Each title is judged once the US English changelog chunk carries the first
# key: on the crawler copy of /changelog with its date, and the eight other
# languages' changelog chunks carrying all fourteen keys. The claims below are
# read every run, and a claim production does not hold is a FAIL:
#   L1  Check fit says offline, slow and the time checks come back:
#       fitCheck.failedOffline, failedSlow, limitedHourAt in the board and the
#       chunks it reaches.
#   L2  the account rounds: accountView.applyAskLabel, closedRows,
#       jfyNewCount, jfyUpdating, notesSaving, matchingView and
#       accountTools.prepStartFrom in the account page and the chunks it
#       reaches; round 10's accountView.ivhNotes, compareThisScan,
#       doInterviewNoDate, matchingFileOverScan and accountTools.prepNotesTitle
#       there too.
#   L3  sign-in names an address that already has an account:
#       auth.create.existing.title in the sign-in page and its chunks.
#   L4  the builds the entries need: job-fit 2026-12-24.1; application-fit,
#       agent-mcp, public-api and send-search-digest 2026-12-22.2; job-board
#       2026-09-09.117; job-alerts 2026-12-22.1; or later.
#   L5  a list for nurse in Austin, TX serves no row that names another state.
#   L6  /jobs, /resume-checker and /pricing name at least 25 module files to
#       preload in their HTML (61, 52 and 31 files on 25 December).
#
# Its own names only: every variable here starts VD52M_, because the sections
# share one shell and K, RB, B, SITE and UA belong to every section after it.
#
# Read-only: crawler GETs of /changelog, GETs of pages, the entry and the
# chunks it names, OPTIONS preflights and one job-board list call
# (x-rb-budget: probe, limit 20). Nothing is sent, bought or written; no
# sign-in, scan or mail.
echo "== 52m. changelog of 25 December: the round that went live, judged =="
rm -rf /tmp/vd_52m_*
mkdir -p /tmp/vd_52m_c
VD52M_FIRST=notesSaveEvenIfYouCloseTheTabAndYourWholeAccountWasCheckedInNineLanguages
VD52M_KEYS="notesSaveEvenIfYouCloseTheTabAndYourWholeAccountWasCheckedInNineLanguages pagesOpenFasterTheJobBoardLoads61FilesInsteadOf101 matchingReadsYourCityWhatToSearchForAndTheYearsAJobAsksFor checkFitIsEasierOnAPhoneAndSaysWhyACheckDidNotWork signingUpIsClearerAndAMistypedPasswordNoLongerStartsANewAccount yourAccountOpensAtOnceAndJobsForYouShowsYourLastListWhileItUpdates jobsForYouShowsWhatIsNewSinceYesterdayAndSavingAJobHasUndo yourTrackerListsJobsInTheOrderYouActOnThemAndAsksForTheInterviewDate backFromAnEmployersSiteYourAccountAsksIfYouApplied privateNotesOnEveryJobInYourTrackerAndAResumeLineUnderEachInterviewQuestion accountFixesUndoForSavedSearchesReceiptsOnIPhoneAndAMatchingResumeYouCanEdit checkFitNamesRealSkillsAndCountsYourYearsFromTheDatesOnYourResume browsingTheJobBoardNoLongerUsesUpYourCheckFit aSearchForACityAndItsStateStaysInThatState"

VD52M_CL=$(curl -s -m 30 -A "$UA" "$SITE/changelog")
curl -s -m 30 "$SITE/" -o /tmp/vd_52m_home.html
VD52M_MAIN=$(grep -oE '/assets/index-[A-Za-z0-9_-]+\.js' /tmp/vd_52m_home.html 2>/dev/null | head -1)
if [ -n "$VD52M_MAIN" ]; then curl -s -m 60 "$SITE$VD52M_MAIN" -o /tmp/vd_52m_entry.js; else : > /tmp/vd_52m_entry.js; fi

# The US English changelog chunk (never en-GB), as 52l finds it.
VD52M_US=""
VD52M_CH=""
for VD52M_CX in $(bash scripts/verify-us-english.sh "$SITE$VD52M_MAIN"); do
  [ -z "$VD52M_CH" ] || break
  VD52M_TRY=$(curl -s -m 60 "$SITE/assets/$VD52M_CX")
  printf '%s' "$VD52M_TRY" | grep -q "workdayCompanyPagesLostTheirFacts" || continue
  VD52M_US=$VD52M_TRY
  VD52M_CH=$VD52M_CX
done

vd52m_date() { grep -oE "id: \"$1\", date: \"[0-9]{4}-[0-9]{2}-[0-9]{2}\"" src/data/changelog.ts 2>/dev/null | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2}' | head -1; }
VD52M_BAD=""
for VD52M_K in $VD52M_KEYS; do [ "$(vd52m_date "$VD52M_K")" = 2026-12-25 ] || VD52M_BAD="$VD52M_BAD $VD52M_K"; done
if [ -n "$VD52M_BAD" ]; then echo "FAIL  src/data/changelog.ts does not date$VD52M_BAD 2026-12-25"; fi
if [ -f docs/changelog-pending/dec24.json ]; then echo "FAIL  docs/changelog-pending/dec24.json is back in the checkout although its entries are applied"; fi

if [ -z "$VD52M_US" ]; then
  echo "FAIL  no US English changelog chunk the served entry names carries workdayCompanyPagesLostTheirFacts (the frontend is not serving, or the bundle layout moved): the 25 December entries cannot be judged"
elif ! printf '%s' "$VD52M_US" | grep -q "$VD52M_FIRST"; then
  echo "INFO  the 25 December entries are applied but the US English changelog chunk ($VD52M_CH) does not carry them yet: the frontend publish has not happened"
else
  echo "PASS  the US English changelog chunk ($VD52M_CH) carries the 25 December entries: every line about them is judged"
  VD52M_DATES=$(printf '%s' "$VD52M_CL" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2} · [A-Za-z ·]*</p><h2' | cut -c1-10)
  VD52M_N=$(printf '%s' "$VD52M_DATES" | grep -c '^[0-9]')
  VD52M_OLDEST=$(printf '%s\n' "$VD52M_DATES" | sort | head -1)
  while IFS='|' read -r VD52M_K VD52M_T; do
    [ -n "$VD52M_T" ] || continue
    VD52M_WANT=$(vd52m_date "$VD52M_K")
    VD52M_TE=$(printf '%s' "$VD52M_T" | sed "s/'/\\&#x27;/g")
    VD52M_ROW=$(printf '%s' "$VD52M_CL" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2} · [A-Za-z ·]*</p><h2[^>]*>[^<]*<' | grep -F -e ">$VD52M_T<" -e ">$VD52M_TE<" | head -1 | cut -c1-10)
    if [ -n "$VD52M_ROW" ] && [ "$VD52M_ROW" = "$VD52M_WANT" ]; then echo "PASS  /changelog serves crawlers \"$VD52M_T\", dated $VD52M_WANT"
    elif [ -n "$VD52M_ROW" ]; then echo "FAIL  /changelog dates \"$VD52M_T\" $VD52M_ROW, want ${VD52M_WANT:-no date}, the date changelog.ts gives it"
    elif ! printf '%s' "$VD52M_US" | grep -qF "$VD52M_T"; then echo "FAIL  the 25 December entries are published, but neither /changelog nor the US English changelog strings carry \"$VD52M_T\""
    elif [ "$VD52M_N" -ge 30 ] && [ ! "$VD52M_OLDEST" \< "$VD52M_WANT" ]; then echo "PASS  \"$VD52M_T\" is past the newest 30 entries the crawler page lists, and the US English changelog strings carry it"
    else echo "FAIL  the US English changelog strings carry \"$VD52M_T\", but the crawler copy of /changelog does not (the prerender did not rebuild)"; fi
  done <<'VD52M_TITLES'
notesSaveEvenIfYouCloseTheTabAndYourWholeAccountWasCheckedInNineLanguages|Notes save even if you close the tab, and your whole account was checked in all nine languages
pagesOpenFasterTheJobBoardLoads61FilesInsteadOf101|Pages open faster: the job board now loads 61 files instead of 101
matchingReadsYourCityWhatToSearchForAndTheYearsAJobAsksFor|Matching reads more of your résumé: your city, what to search for, and the years a job asks for
checkFitIsEasierOnAPhoneAndSaysWhyACheckDidNotWork|Check fit is easier on a phone, and says why a check didn't work
signingUpIsClearerAndAMistypedPasswordNoLongerStartsANewAccount|Signing up is clearer, and a mistyped password no longer starts a new account
yourAccountOpensAtOnceAndJobsForYouShowsYourLastListWhileItUpdates|Your account opens at once, and Jobs for you shows your last list while it updates
jobsForYouShowsWhatIsNewSinceYesterdayAndSavingAJobHasUndo|Jobs for you shows what's new since yesterday, and saving a job has Undo
yourTrackerListsJobsInTheOrderYouActOnThemAndAsksForTheInterviewDate|Your tracker lists jobs in the order you act on them, and asks for the interview date
backFromAnEmployersSiteYourAccountAsksIfYouApplied|Back from an employer's site? Your account asks if you applied
privateNotesOnEveryJobInYourTrackerAndAResumeLineUnderEachInterviewQuestion|Private notes on every job in your tracker, and a line from your résumé under each interview question
accountFixesUndoForSavedSearchesReceiptsOnIPhoneAndAMatchingResumeYouCanEdit|Account fixes: Undo for saved searches, receipts that open on iPhone, and a matching résumé you can edit
checkFitNamesRealSkillsAndCountsYourYearsFromTheDatesOnYourResume|Check fit names real skills to add, and counts your years from the dates on your résumé
browsingTheJobBoardNoLongerUsesUpYourCheckFit|Browsing the job board no longer uses up your Check fit
aSearchForACityAndItsStateStaysInThatState|A search for a city and its state stays in that state, in our connector too
VD52M_TITLES
  for VD52M_L in en-GB de es fr hi nl pt tl; do
    VD52M_LC=""
    VD52M_LCH=""
    for VD52M_LCX in $(grep -oE "\"\\./$VD52M_L-[A-Za-z0-9_-]+\\.js\"" /tmp/vd_52m_entry.js | tr -d '"' | sed 's|^\./||' | sort -u); do
      VD52M_TRY=$(curl -s -m 30 "$SITE/assets/$VD52M_LCX")
      printf '%s' "$VD52M_TRY" | grep -q "workdayCompanyPagesLostTheirFacts" || continue
      VD52M_LC=$VD52M_TRY
      VD52M_LCH=$VD52M_LCX
      break
    done
    if [ -z "$VD52M_LC" ]; then echo "FAIL  no $VD52M_L changelog chunk the served entry names carries workdayCompanyPagesLostTheirFacts: the 25 December entries cannot be shown in $VD52M_L"; continue; fi
    VD52M_MISS=""
    for VD52M_K in $VD52M_KEYS; do printf '%s' "$VD52M_LC" | grep -q "$VD52M_K" || VD52M_MISS="$VD52M_MISS $VD52M_K"; done
    if [ -z "$VD52M_MISS" ]; then echo "PASS  the $VD52M_L changelog strings ($VD52M_LCH) carry all fourteen 25 December entries"
    else echo "FAIL  the $VD52M_L changelog strings ($VD52M_LCH) lack$VD52M_MISS"; fi
  done
fi

# ── What the entries claim, on today's production. ──────────────────────────
vd52m_closure() { # $1 page chunk prefix, $2 out file; prints the seed's name
  local seed q next c n=0 seen=" "
  seed=$(grep -oE "/$1-[A-Za-z0-9_-]+\\.js" /tmp/vd_52m_entry.js 2>/dev/null | head -1 | sed 's#^/##')
  : > "/tmp/vd_52m_$2.js"
  q="$seed"
  while [ -n "$q" ] && [ "$n" -lt 140 ]; do
    next=""
    for c in $q; do
      case "$seen" in *" $c "*) continue;; esac
      seen="$seen$c "
      n=$((n + 1))
      curl -s -m 30 "$SITE/assets/$c" -o "/tmp/vd_52m_c/$c"
      { echo; cat "/tmp/vd_52m_c/$c" 2>/dev/null; } >> "/tmp/vd_52m_$2.js"
      next="$next $(grep -oE '(\./|assets/)[A-Za-z0-9_-]+\.js' "/tmp/vd_52m_c/$c" 2>/dev/null | sed -E 's#^(\./|assets/)##' | grep -vE '^(index|rb|en|en-GB|de|es|fr|hi|nl|pt|tl)-' | sort -u | tr '\n' ' ')"
    done
    q=$(printf '%s\n' $next | sort -u | tr '\n' ' ' | sed 's/^ *//; s/ *$//')
  done
  printf '%s' "$seed"
}
VD52M_JOBSN=$(vd52m_closure Jobs jobs)
VD52M_ACCN=$(vd52m_closure Account acc)
VD52M_AUTHN=$(vd52m_closure Auth auth)

vd52m_build() { # $1 function: its x-fn-build, from a preflight (no tool runs, nothing is counted)
  curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/$1" -H "x-rb-budget: probe" -H "apikey: $K" \
    -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g'
}
VD52M_BUILDS=""
VD52M_OK=""
for VD52M_SPEC in job-fit:2026-12-24:1 application-fit:2026-12-22:2 agent-mcp:2026-12-22:2 public-api:2026-12-22:2 send-search-digest:2026-12-22:2 job-board:2026-09-09:117 job-alerts:2026-12-22:1; do
  VD52M_FN=${VD52M_SPEC%%:*}; VD52M_REST=${VD52M_SPEC#*:}; VD52M_D=${VD52M_REST%%:*}; VD52M_NUM=${VD52M_REST#*:}
  VD52M_GOT=$(vd52m_build "$VD52M_FN")
  VD52M_BUILDS="$VD52M_BUILDS
$VD52M_FN=${VD52M_GOT:-none}"
  if build_ge "$VD52M_FN" "${VD52M_GOT:-none}" "$VD52M_D" "$VD52M_NUM"; then VD52M_OK="$VD52M_OK $VD52M_FN.$VD52M_D.$VD52M_NUM"; fi
done

J '{"action":"list","q":"nurse","location":"Austin, TX","limit":20,"groupSimilar":false}' > /tmp/vd_52m_austx.json
for VD52M_PG in jobs resume-checker pricing; do curl -s -m 30 "$SITE/$VD52M_PG" -o "/tmp/vd_52m_page_$VD52M_PG.html"; done

VD52M_P=/tmp/vd_52m_ VD52M_JOBSN="$VD52M_JOBSN" VD52M_ACCN="$VD52M_ACCN" VD52M_AUTHN="$VD52M_AUTHN" VD52M_BUILDS="$VD52M_BUILDS" VD52M_OK="$VD52M_OK" node -e '
const fs = require("fs");
const E = process.env, P = E.VD52M_P;
const txt = (f) => { try { return fs.readFileSync(P + f, "utf8"); } catch { return ""; } };
const json = (f) => { try { return JSON.parse(txt(f)); } catch { return null; } };
const ok = new Set(E.VD52M_OK.split(" ").filter(Boolean));
const builds = Object.fromEntries(E.VD52M_BUILDS.split("\n").filter(Boolean).map((l) => l.split("=")));
const out = [];
const live = (id, pass, yes, no) => out.push((pass ? "PASS  " : "FAIL  ") + id + " " + (pass ? yes : no));
const keys = (id, src, name, seed, list, yes) => {
  if (!src.trim()) return live(id, false, "", "the " + name + " chunk " + (seed || "(none named)") + " could not be read, so the claim cannot be judged");
  const miss = list.filter((k) => !src.includes("\"" + k + "\""));
  live(id, !miss.length, yes, "the " + name + " and the chunks it reaches never read " + miss.join(", "));
};
keys("L1", txt("jobs.js"), "board", E.VD52M_JOBSN, ["fitCheck.failedOffline", "fitCheck.failedSlow", "fitCheck.limitedHourAt"], "Check fit says when you are offline or slow, and the time your checks come back");
keys("L2", txt("acc.js"), "account", E.VD52M_ACCN, ["accountView.applyAskLabel", "accountView.closedRows", "accountView.jfyNewCount", "accountView.jfyUpdating", "accountView.notesSaving", "accountView.matchingView", "accountTools.prepStartFrom", "accountView.ivhNotes", "accountView.compareThisScan", "accountView.doInterviewNoDate", "accountView.matchingFileOverScan", "accountTools.prepNotesTitle"], "the account asks Did you apply, folds Closed, counts new since yesterday, keeps the last list, saves notes, opens the matching résumé and puts a résumé line under interview questions; your notes show on interviews and the prep sheet, a résumé file over a scan says so, Do next asks for a missing interview date and each compare box names its scan");
keys("L3", txt("auth.js"), "sign-in", E.VD52M_AUTHN, ["auth.create.existing.title"], "the sign-in page says when an address already has an account");
const want = ["job-fit.2026-12-24.1", "application-fit.2026-12-22.2", "agent-mcp.2026-12-22.2", "public-api.2026-12-22.2", "send-search-digest.2026-12-22.2", "job-board.2026-09-09.117", "job-alerts.2026-12-22.1"];
const short = want.filter((b) => !ok.has(b));
const desc = (f) => f + " answers " + (builds[f] && builds[f] !== "none" ? builds[f] : "no build");
live("L4", !short.length, "every function the entries describe is live: " + Object.keys(builds).map((f) => builds[f]).join(", "), "not yet at " + short.join(", ") + " (" + short.map((b) => desc(b.split(".")[0])).join("; ") + ")");
const a = json("austx.json"), arows = a && Array.isArray(a.jobs) ? a.jobs : null;
const STATES = new Set("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN UT VT VA WA WV WI WY".split(" "));
const other = (arows || []).filter((r) => { const loc = String(r.location ?? ""); if (/\bTX\b|Texas/.test(loc)) return false; return [...loc.matchAll(/,\s*([A-Z]{2})\b/g)].some((m) => STATES.has(m[1])); });
live("L5", !!arows && !other.length, "a list for nurse in Austin, TX serves " + (arows || []).length + " rows, none naming another state", !arows ? "the Austin, TX list answered no jobs array" : other.length + " Austin, TX rows name another state: " + other.slice(0, 3).map((r) => r.location).join("; "));
const pre = (pg) => {
  const s = txt("page_" + pg + ".html");
  const tags = (s.match(/<link[^>]*rel="?modulepreload"?[^>]*>/g) || []).length;
  const listed = [...s.matchAll(/\[([^\[\]]*)\]\.forEach\(function\(f\)\{var l=document\.createElement\("link"\);l\.rel="modulepreload"/g)].reduce((n, m) => n + (m[1].match(/\/assets\//g) || []).length, 0);
  return tags + listed;
};
const counts = ["jobs", "resume-checker", "pricing"].map((pg) => [pg, pre(pg)]);
const thin = counts.filter(([, n]) => n < 25);
live("L6", !thin.length, "the pages name their code in the HTML: " + counts.map(([pg, n]) => "/" + pg + " " + n).join(", ") + " files to preload", thin.map(([pg, n]) => "/" + pg + " names only " + n).join(", ") + " files to preload (want at least 25)");
for (const l of out) console.log(l);
'
