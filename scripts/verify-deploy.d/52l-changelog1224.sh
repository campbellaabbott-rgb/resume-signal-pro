# shellcheck shell=bash
# ── 52l. THE CHANGELOG OF 24 DECEMBER: what went live from 21 to 24 December,
# and what still waits for its deploy.
#
# The owner asked on 2026-12-24 to "update the changelog with everything". The
# standing rule (2026-10-10): an entry is written only for a change that is
# live and checked live, dated the day it went live. So this round has two
# halves.
#
# APPLIED (src/data/changelog.ts, dated): the nine 21 December entries that
# waited in docs/changelog-pending/dec21.json (the 12ed70e2c deploy, recorded
# live 2026-12-21), and seven entries for what merged after it and is served
# without a function deploy: the bug sweep of 21 December (PRs 133 and 134,
# in that deploy), Check fit in place (PR 139) and the account fixes (PRs 136
# to 138) on 22 December, posting titles (PR 141) on 23 December, and Check
# fit rounds 2 to 9 (frontend parts of PRs 140 and 142 to 148), the tracker
# (PR 149) and interviews to a calendar (PR 150) on 24 December. Each is
# judged once the US English changelog chunk carries the first key: its title
# on the crawler copy of /changelog with its date, and the eight other
# languages' changelog chunks carrying all sixteen keys. The claims below that
# can be read signed out are read every run, and a claim production does not
# hold is a FAIL:
#   L1  Check fit's panel: fitCheck.stillAsking, forgetResume, openPosting,
#       retry, needTitle, and the card's jobsPage.notScoredChip, in the board
#       and the chunks it reaches.
#   L2  the tracker: accountView.markNoResponse, notInterested, undo and
#       rowFitPct, in the account page and the chunks it reaches.
#   L3  interviews: accountTools.ivCalAdd, ivCalGoogle, ivCalPrep.
#   L4  a list for Saint Louis searched St. Louis too (job-board .116 or later).
#   L5  YMCA of Greater Boston's jobs are on the board.
#
# HELD (docs/changelog-pending/dec24.json, dated DATE_OF_DEPLOY): three
# entries whose change needs functions that were merged but not deployed on
# 2026-12-24. While the file is in the checkout, a claim production does not
# hold prints INFO HOLD; the closing line says when the batch may be applied
# (node scripts/apply-pending-changelog.mjs docs/changelog-pending/dec24.json
# <the day the functions went live>). Applied, each is a FAIL:
#   P1  real skills and years from date ranges (_shared/fit-score.ts):
#       job-fit 2026-12-22.2, application-fit, agent-mcp, public-api and
#       send-search-digest 2026-12-22.2 or later.
#   P2  Check fit's own hourly allowance: job-fit 2026-12-23.1 or later.
#   P3  a city with its state: job-board 2026-09-09.117, agent-mcp 2026-12-22.1
#       and job-alerts 2026-12-22.1 or later, and a list for nurse in
#       Austin, TX serves no row that names another state.
#
# Its own names only: every variable here starts VD52L_, because the sections
# share one shell and K, RB, B, SITE and UA belong to every section after it.
#
# Read-only: crawler GETs of /changelog, GETs of the home page, the entry and
# the chunks it names, OPTIONS preflights and three job-board list calls
# (x-rb-budget: probe, limit at most 20). Nothing is sent, bought or written;
# no sign-in, scan or mail.
echo "== 52l. changelog of 24 December: the live round judged, the held round waits for its deploy =="
rm -rf /tmp/vd_52l_*
mkdir -p /tmp/vd_52l_c
VD52L_PENDING=docs/changelog-pending/dec24.json
VD52L_FIRST=checkFitRemembersYourResumeForAWeekAndWaitsForASlowDescription
VD52L_KEYS="checkFitRemembersYourResumeForAWeekAndWaitsForASlowDescription yourTrackerChecksYourFitOnEveryJobScoresPastedLinksAndLetsYouUndo interviewsOpenTheirPrepSheetAndAddToYourCalendar jobPagesShowAWholeTitleInSearchResults checkFitScoresAJobRightWhereYouClickedIt downloadedReportsCarryOurNameAndJobsForYouFollowsYourField citySpellingsDayRatesAndAllYourMatchesInJobsForYou yourAccountIsFourShortViewsTodayApplicationsResumeAndSettings addAJobToYourTrackerByPastingItsLink iDidNotApplyTakesBackTheMarkAndSavingASearchIsOneTapOnAPhone hourlyJobsShowUnderTheHourlyFilterAndPayPerVisitIsNoYearlySalary aSearchFromYourResumeStartsInYourCityAndSaysWhenItWidens jobAlertsWorkWithAZipCodeAndLateOrFailedSendsAreFixed signingOutOnASharedComputerClearsMoreAndTheAccountKeepsTheRightDays aRefusedResumeFileSaysWhyAndInterviewQuestionsFitThePosting moreEmployers264WithNursingAndCareJobs"
VD52L_HELDKEYS="checkFitNamesRealSkillsAndCountsYourYearsFromTheDatesOnYourResume browsingTheJobBoardNoLongerUsesUpYourCheckFit aSearchForACityAndItsStateStaysInThatState"
if [ -f "$VD52L_PENDING" ]; then VD52L_HELD=1; else VD52L_HELD=0; fi

VD52L_CL=$(curl -s -m 30 -A "$UA" "$SITE/changelog")
curl -s -m 30 "$SITE/" -o /tmp/vd_52l_home.html
VD52L_MAIN=$(grep -oE '/assets/index-[A-Za-z0-9_-]+\.js' /tmp/vd_52l_home.html 2>/dev/null | head -1)
if [ -n "$VD52L_MAIN" ]; then curl -s -m 60 "$SITE$VD52L_MAIN" -o /tmp/vd_52l_entry.js; else : > /tmp/vd_52l_entry.js; fi

# The US English changelog chunk (never en-GB), as 52k finds it.
VD52L_US=""
VD52L_CH=""
for VD52L_CX in $(bash scripts/verify-us-english.sh "$SITE$VD52L_MAIN"); do
  [ -z "$VD52L_CH" ] || break
  VD52L_TRY=$(curl -s -m 60 "$SITE/assets/$VD52L_CX")
  printf '%s' "$VD52L_TRY" | grep -q "workdayCompanyPagesLostTheirFacts" || continue
  VD52L_US=$VD52L_TRY
  VD52L_CH=$VD52L_CX
done

vd52l_date() { grep -oE "id: \"$1\", date: \"[0-9]{4}-[0-9]{2}-[0-9]{2}\"" src/data/changelog.ts 2>/dev/null | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2}' | head -1; }
VD52L_UNDATED=""
for VD52L_K in $VD52L_KEYS; do [ -n "$(vd52l_date "$VD52L_K")" ] || VD52L_UNDATED="$VD52L_UNDATED $VD52L_K"; done
if [ -n "$VD52L_UNDATED" ]; then echo "FAIL  src/data/changelog.ts carries no dated entry for$VD52L_UNDATED: the round was dropped instead of applied"; fi

if [ -z "$VD52L_US" ]; then
  echo "FAIL  no US English changelog chunk the served entry names carries workdayCompanyPagesLostTheirFacts (the frontend is not serving, or the bundle layout moved): the 24 December entries cannot be judged"
elif ! printf '%s' "$VD52L_US" | grep -q "$VD52L_FIRST"; then
  echo "INFO  the 24 December entries are applied but the US English changelog chunk ($VD52L_CH) does not carry them yet: the frontend publish has not happened"
else
  echo "PASS  the US English changelog chunk ($VD52L_CH) carries the 24 December entries: every line about them is judged"
  VD52L_DATES=$(printf '%s' "$VD52L_CL" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2} · [A-Za-z ·]*</p><h2' | cut -c1-10)
  VD52L_N=$(printf '%s' "$VD52L_DATES" | grep -c '^[0-9]')
  VD52L_OLDEST=$(printf '%s\n' "$VD52L_DATES" | sort | head -1)
  while IFS='|' read -r VD52L_K VD52L_T; do
    [ -n "$VD52L_T" ] || continue
    VD52L_WANT=$(vd52l_date "$VD52L_K")
    VD52L_TE=$(printf '%s' "$VD52L_T" | sed "s/'/\\&#x27;/g")
    VD52L_ROW=$(printf '%s' "$VD52L_CL" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2} · [A-Za-z ·]*</p><h2[^>]*>[^<]*<' | grep -F -e ">$VD52L_T<" -e ">$VD52L_TE<" | head -1 | cut -c1-10)
    if [ -n "$VD52L_ROW" ] && [ "$VD52L_ROW" = "$VD52L_WANT" ]; then echo "PASS  /changelog serves crawlers \"$VD52L_T\", dated $VD52L_WANT"
    elif [ -n "$VD52L_ROW" ]; then echo "FAIL  /changelog dates \"$VD52L_T\" $VD52L_ROW, want ${VD52L_WANT:-no date}, the date changelog.ts gives it"
    elif ! printf '%s' "$VD52L_US" | grep -qF "$VD52L_T"; then echo "FAIL  the 24 December entries are published, but neither /changelog nor the US English changelog strings carry \"$VD52L_T\""
    elif [ "$VD52L_N" -ge 30 ] && [ ! "$VD52L_OLDEST" \< "$VD52L_WANT" ]; then echo "PASS  \"$VD52L_T\" is past the newest 30 entries the crawler page lists, and the US English changelog strings carry it"
    else echo "FAIL  the US English changelog strings carry \"$VD52L_T\", but the crawler copy of /changelog does not (the prerender did not rebuild)"; fi
  done <<'VD52L_TITLES'
checkFitRemembersYourResumeForAWeekAndWaitsForASlowDescription|Check fit remembers your résumé for a week and waits for a slow job description
yourTrackerChecksYourFitOnEveryJobScoresPastedLinksAndLetsYouUndo|Your tracker checks your fit on every job, scores pasted links, and lets you undo
interviewsOpenTheirPrepSheetAndAddToYourCalendar|Interviews open their prep sheet and add to your calendar
jobPagesShowAWholeTitleInSearchResults|Job pages show a whole title in search results
checkFitScoresAJobRightWhereYouClickedIt|Check fit scores a job right where you clicked it
downloadedReportsCarryOurNameAndJobsForYouFollowsYourField|Downloaded reports carry our name, and Jobs for you follows your field
citySpellingsDayRatesAndAllYourMatchesInJobsForYou|City searches understand more spellings, day rates are no longer shown as hourly, and Jobs for you shows all your matches
yourAccountIsFourShortViewsTodayApplicationsResumeAndSettings|Your account is now four short views: Today, Applications, Résumé and Settings
addAJobToYourTrackerByPastingItsLink|Add a job to your tracker by pasting its link
iDidNotApplyTakesBackTheMarkAndSavingASearchIsOneTapOnAPhone|Clicked Apply but didn't apply? Undo it in one tap, and save a search in one tap on your phone
hourlyJobsShowUnderTheHourlyFilterAndPayPerVisitIsNoYearlySalary|The hourly pay filter finds the hourly jobs it was missing, and pay per visit is no longer shown as a yearly salary
aSearchFromYourResumeStartsInYourCityAndSaysWhenItWidens|A job search from your résumé starts in your city, and tells you when it looks further
jobAlertsWorkWithAZipCodeAndLateOrFailedSendsAreFixed|Job alerts work with a ZIP code, delayed ones go out sooner, and Claude and ChatGPT can check a longer list of job links
signingOutOnASharedComputerClearsMoreAndTheAccountKeepsTheRightDays|Account fixes: more privacy on a shared computer, the right interview day, and changes that didn't save now say so
aRefusedResumeFileSaysWhyAndInterviewQuestionsFitThePosting|If we can't read your résumé file we tell you why, and interview questions fit the job you opened
moreEmployers264WithNursingAndCareJobs|264 more employers on the job board, with many nursing and care jobs
VD52L_TITLES
  for VD52L_L in en-GB de es fr hi nl pt tl; do
    VD52L_LC=""
    VD52L_LCH=""
    for VD52L_LCX in $(grep -oE "\"\\./$VD52L_L-[A-Za-z0-9_-]+\\.js\"" /tmp/vd_52l_entry.js | tr -d '"' | sed 's|^\./||' | sort -u); do
      VD52L_TRY=$(curl -s -m 30 "$SITE/assets/$VD52L_LCX")
      printf '%s' "$VD52L_TRY" | grep -q "workdayCompanyPagesLostTheirFacts" || continue
      VD52L_LC=$VD52L_TRY
      VD52L_LCH=$VD52L_LCX
      break
    done
    if [ -z "$VD52L_LC" ]; then echo "FAIL  no $VD52L_L changelog chunk the served entry names carries workdayCompanyPagesLostTheirFacts: the 24 December entries cannot be shown in $VD52L_L"; continue; fi
    VD52L_MISS=""
    for VD52L_K in $VD52L_KEYS; do printf '%s' "$VD52L_LC" | grep -q "$VD52L_K" || VD52L_MISS="$VD52L_MISS $VD52L_K"; done
    if [ -z "$VD52L_MISS" ]; then echo "PASS  the $VD52L_L changelog strings ($VD52L_LCH) carry all sixteen 24 December entries"
    else echo "FAIL  the $VD52L_L changelog strings ($VD52L_LCH) lack$VD52L_MISS"; fi
  done
fi
# A held entry served before its deploy is a promise the functions do not keep.
if [ "$VD52L_HELD" = 1 ] && [ -n "$VD52L_US" ]; then
  VD52L_EARLY=""
  for VD52L_K in $VD52L_HELDKEYS; do printf '%s' "$VD52L_US" | grep -q "$VD52L_K" && VD52L_EARLY="$VD52L_EARLY $VD52L_K"; done
  if [ -n "$VD52L_EARLY" ]; then echo "FAIL  the US English changelog chunk carries$VD52L_EARLY while this checkout still holds them in $VD52L_PENDING: they were published without the changelog step"; fi
fi

# ── What the entries claim, on today's production. ──────────────────────────
vd52l_closure() { # $1 page chunk prefix, $2 out file; prints the seed's name
  local seed q next c n=0 seen=" "
  seed=$(grep -oE "/$1-[A-Za-z0-9_-]+\\.js" /tmp/vd_52l_entry.js 2>/dev/null | head -1 | sed 's#^/##')
  : > "/tmp/vd_52l_$2.js"
  q="$seed"
  while [ -n "$q" ] && [ "$n" -lt 140 ]; do
    next=""
    for c in $q; do
      case "$seen" in *" $c "*) continue;; esac
      seen="$seen$c "
      n=$((n + 1))
      curl -s -m 30 "$SITE/assets/$c" -o "/tmp/vd_52l_c/$c"
      { echo; cat "/tmp/vd_52l_c/$c" 2>/dev/null; } >> "/tmp/vd_52l_$2.js"
      next="$next $(grep -oE '(\./|assets/)[A-Za-z0-9_-]+\.js' "/tmp/vd_52l_c/$c" 2>/dev/null | sed -E 's#^(\./|assets/)##' | grep -vE '^(index|rb|en|en-GB|de|es|fr|hi|nl|pt|tl)-' | sort -u | tr '\n' ' ')"
    done
    q=$(printf '%s\n' $next | sort -u | tr '\n' ' ' | sed 's/^ *//; s/ *$//')
  done
  printf '%s' "$seed"
}
VD52L_JOBSN=$(vd52l_closure Jobs jobs)
VD52L_ACCN=$(vd52l_closure Account acc)

vd52l_build() { # $1 function: its x-fn-build, from a preflight (no tool runs, nothing is counted)
  curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/$1" -H "x-rb-budget: probe" -H "apikey: $K" \
    -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g'
}
VD52L_BUILDS=""
VD52L_OK=""
for VD52L_SPEC in job-board:2026-09-09:116 job-board:2026-09-09:117 job-fit:2026-12-22:2 job-fit:2026-12-23:1 application-fit:2026-12-22:2 agent-mcp:2026-12-22:1 agent-mcp:2026-12-22:2 public-api:2026-12-22:2 send-search-digest:2026-12-22:2 job-alerts:2026-12-22:1; do
  VD52L_FN=${VD52L_SPEC%%:*}; VD52L_REST=${VD52L_SPEC#*:}; VD52L_D=${VD52L_REST%%:*}; VD52L_NUM=${VD52L_REST#*:}
  VD52L_GOT=$(printf '%s\n' "$VD52L_BUILDS" | grep "^$VD52L_FN=" | head -1 | cut -d= -f2)
  if [ -z "$VD52L_GOT" ]; then VD52L_GOT=$(vd52l_build "$VD52L_FN"); VD52L_BUILDS="$VD52L_BUILDS
$VD52L_FN=${VD52L_GOT:-none}"; fi
  if build_ge "$VD52L_FN" "${VD52L_GOT:-none}" "$VD52L_D" "$VD52L_NUM"; then VD52L_OK="$VD52L_OK $VD52L_FN.$VD52L_D.$VD52L_NUM"; fi
done

J '{"action":"list","q":"","location":"Saint Louis","limit":3}' > /tmp/vd_52l_stl.json
J '{"action":"list","q":"YMCA of Greater Boston","limit":5}' > /tmp/vd_52l_ymca.json
J '{"action":"list","q":"nurse","location":"Austin, TX","limit":20,"groupSimilar":false}' > /tmp/vd_52l_austx.json

VD52L_P=/tmp/vd_52l_ VD52L_HELD="$VD52L_HELD" VD52L_JOBSN="$VD52L_JOBSN" VD52L_ACCN="$VD52L_ACCN" VD52L_BUILDS="$VD52L_BUILDS" VD52L_OK="$VD52L_OK" node -e '
const fs = require("fs");
const E = process.env, P = E.VD52L_P, HELD = E.VD52L_HELD === "1";
const txt = (f) => { try { return fs.readFileSync(P + f, "utf8"); } catch { return ""; } };
const json = (f) => { try { return JSON.parse(txt(f)); } catch { return null; } };
const ok = new Set(E.VD52L_OK.split(" ").filter(Boolean));
const builds = Object.fromEntries(E.VD52L_BUILDS.split("\n").filter(Boolean).map((l) => l.split("=")));
const out = [];
// Live claims: a FAIL when production does not hold them.
const live = (id, pass, yes, no) => out.push((pass ? "PASS  " : "FAIL  ") + id + " " + (pass ? yes : no));
// Held claims: INFO HOLD while the pending file is in the checkout.
const held = (id, pass, yes, no) => out.push((pass ? "PASS  " : HELD ? "INFO  HOLD " : "FAIL  ") + id + " " + (pass ? yes : no));
const JOBS = txt("jobs.js"), ACC = txt("acc.js");
const keys = (id, src, name, list, yes) => {
  if (!src.trim()) return live(id, false, "", "the " + name + " chunk " + (name === "board" ? E.VD52L_JOBSN : E.VD52L_ACCN || "(none named)") + " could not be read, so the claim cannot be judged");
  const miss = list.filter((k) => !src.includes("\"" + k + "\""));
  live(id, !miss.length, yes, "the " + name + " and the chunks it reaches never read " + miss.join(", "));
};
keys("L1", JOBS, "board", ["fitCheck.stillAsking", "fitCheck.forgetResume", "fitCheck.openPosting", "fitCheck.retry", "fitCheck.needTitle", "jobsPage.notScoredChip"], "Check fit waits for a late description, forgets the résumé in one press, offers the posting and Try again, and a card says Not scored");
keys("L2", ACC, "account", ["accountView.markNoResponse", "accountView.notInterested", "accountView.undo", "accountView.rowFitPct"], "the tracker offers Mark no response, Not interested and Undo, and shows a pasted link\x27s fit");
keys("L3", ACC, "account", ["accountTools.ivCalAdd", "accountTools.ivCalGoogle", "accountTools.ivCalPrep"], "an interview links to its prep sheet and adds to a calendar");
const desc = (b) => (b ? b : "no build");
if (!ok.has("job-board.2026-09-09.116")) { live("L4", false, "", "job-board answers " + desc(builds["job-board"]) + " (want job-board.2026-09-09.116 or later)"); }
else {
  const s = json("stl.json"), where = s && Array.isArray(s.locationSearched) ? s.locationSearched.map(String) : null;
  live("L4", !!where && where.some((x) => /St\. Louis/.test(x)), "a list for Saint Louis searched " + (where || []).join(", "), where ? "a list for Saint Louis searched " + where.join(", ") + ": no St. Louis" : "the Saint Louis list answered no locationSearched");
}
const y = json("ymca.json"), yrows = y && Array.isArray(y.jobs) ? y.jobs : [];
live("L5", yrows.some((r) => /YMCA of Greater Boston/.test(String(r.company ?? ""))), "the board lists YMCA of Greater Boston (" + (y && y.total) + " for the search)", "no YMCA of Greater Boston row in a list for its name");
const need = (list) => list.filter((b) => !ok.has(b));
const P1 = need(["job-fit.2026-12-22.2", "application-fit.2026-12-22.2", "agent-mcp.2026-12-22.2", "public-api.2026-12-22.2", "send-search-digest.2026-12-22.2"]);
held("P1", !P1.length, "every scorer carries the real-skill filter and month ranges", "not yet at " + P1.join(", ") + " (" + ["job-fit", "application-fit", "agent-mcp", "public-api", "send-search-digest"].map((f) => f + " answers " + desc(builds[f])).join("; ") + ")");
held("P2", ok.has("job-fit.2026-12-23.1"), "job-fit answers " + builds["job-fit"] + ": a reader\x27s own Check fit spends its own hourly row", "job-fit answers " + desc(builds["job-fit"]) + " (want job-fit.2026-12-23.1 or later)");
const P3 = need(["job-board.2026-09-09.117", "agent-mcp.2026-12-22.1", "job-alerts.2026-12-22.1"]);
const a = json("austx.json"), arows = a && Array.isArray(a.jobs) ? a.jobs : null;
const STATES = new Set("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN UT VT VA WA WV WI WY".split(" "));
const other = (arows || []).filter((r) => { const loc = String(r.location ?? ""); if (/\bTX\b|Texas/.test(loc)) return false; return [...loc.matchAll(/,\s*([A-Z]{2})\b/g)].some((m) => STATES.has(m[1])); });
held("P3", !P3.length && !!arows && !other.length, "the builds are live and a list for nurse in Austin, TX serves " + (arows || []).length + " rows, none naming another state", P3.length ? "not yet at " + P3.join(", ") + " (job-board answers " + desc(builds["job-board"]) + ", agent-mcp " + desc(builds["agent-mcp"]) + ", job-alerts " + desc(builds["job-alerts"]) + ")" : !arows ? "the Austin, TX list answered no jobs array" : other.length + " Austin, TX rows name another state: " + other.slice(0, 3).map((r) => r.location).join("; "));
for (const l of out) console.log(l);
const heldIds = ["P1", "P2", "P3"], unmet = out.filter((l) => /^(INFO  HOLD |FAIL  )P\d /.test(l)).length;
if (HELD) console.log(unmet ? "INFO  the 24 December pending entries stay held: " + unmet + " of " + heldIds.length + " claims are not live yet" : "PASS  every claim the held 24 December entries make is live: apply them with node scripts/apply-pending-changelog.mjs docs/changelog-pending/dec24.json <the day the functions went live>");
'
