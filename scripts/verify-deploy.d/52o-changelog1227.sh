# shellcheck shell=bash
# ── 52o. THE CHANGELOG OF 27 DECEMBER: what went live and was verified on
# 2026-12-27.
#
# The owner's rule (2026-10-10): an entry only for a change that is live and
# checked live, dated the day it went live, in nine languages. This round,
# two entries, live with the frontend 98f6c2d29 and job-board 2026-09-09.119:
#   - 31 more employers from searches that came back thin (nurse, accountant,
#     software engineer, maintenance technician, data analyst, working
#     student), on Personio 13, Workable 11, Greenhouse 6, Ashby 1; two
#     healthcare staffing firms carry the agency label (PR 177, job-board
#     .119, catalogue 44,623);
#   - account round 12: Follow-ups to send on Today, the recruiter your notes
#     name greeted in the draft (the notes column, 20261225100000, is
#     applied), the interview ask taking the time and saving on Save, stage
#     and Closed counts over every row, a saved search saying it could not
#     check, Do next naming a row ready to apply and I applied: mark it,
#     Companies you follow retrying once, Unfollow: company (PR 176).
# Left out, as no seeker would notice them: PR 180's crawler-only titles,
# og:locale and breadcrumbs, the admin lockout and owner pages.
# Each title is judged once the US English changelog chunk carries the first
# key: on the crawler copy of /changelog with its date, and the eight other
# languages' changelog chunks carrying both keys. The claims below are read
# every run, and a claim production does not hold is a FAIL:
#   L1  job-board serves 2026-09-09.119 or later, its catalogue holds at least
#       44,623 boards, and the rows of the two staffing firms (vitalhire,
#       workfitstaffing) all carry agency: true. No row from either yet is
#       INFO in that part (a new board waits for its first read).
#   L2  the account lists follow-ups to send and greets a named recruiter,
#       asks the interview time, says a saved search could not be checked,
#       offers I applied: mark it and counts older closed rows:
#       accountView.fuqTitle, followUpHiName, ivAskTime, ssUnchecked,
#       ssQuietUnchecked, readyDoMarkApplied, doReady, closedMoreOlder, and the
#       fallback Unfollow: {{company}}, in the account page and the chunks it
#       reaches. The one quiet retry of Companies you follow has no string of
#       its own, so it is not read here (its test is the round's).
#
# Its own names only: every variable here starts VD52O_, because the sections
# share one shell and K, RB, B, SITE and UA belong to every section after it.
#
# Read-only: crawler GETs of /changelog, GETs of pages, the entry and the
# chunks it names, one OPTIONS preflight, and two job-board reads (status and
# list, x-rb-budget: probe). Nothing is sent, bought or written; no sign-in,
# scan or mail.
echo "== 52o. changelog of 27 December: the round that went live, judged =="
rm -rf /tmp/vd_52o_*
mkdir -p /tmp/vd_52o_c
VD52O_FIRST=thirtyOneMoreEmployersOnTheBoardChosenFromSearchesThatFoundFewJobs
VD52O_KEYS="thirtyOneMoreEmployersOnTheBoardChosenFromSearchesThatFoundFewJobs todayListsEveryFollowUpToSendAndGreetsTheRecruiterYourNotesName"

VD52O_CL=$(curl -s -m 30 -A "$UA" "$SITE/changelog")
curl -s -m 30 "$SITE/" -o /tmp/vd_52o_home.html
VD52O_MAIN=$(grep -oE '/assets/index-[A-Za-z0-9_-]+\.js' /tmp/vd_52o_home.html 2>/dev/null | head -1)
if [ -n "$VD52O_MAIN" ]; then curl -s -m 60 "$SITE$VD52O_MAIN" -o /tmp/vd_52o_entry.js; else : > /tmp/vd_52o_entry.js; fi

# The US English changelog chunk (never en-GB), as 52l finds it.
VD52O_US=""
VD52O_CH=""
for VD52O_CX in $(bash scripts/verify-us-english.sh "$SITE$VD52O_MAIN"); do
  [ -z "$VD52O_CH" ] || break
  VD52O_TRY=$(curl -s -m 60 "$SITE/assets/$VD52O_CX")
  printf '%s' "$VD52O_TRY" | grep -q "workdayCompanyPagesLostTheirFacts" || continue
  VD52O_US=$VD52O_TRY
  VD52O_CH=$VD52O_CX
done

vd52o_date() { grep -oE "id: \"$1\", date: \"[0-9]{4}-[0-9]{2}-[0-9]{2}\"" src/data/changelog.ts 2>/dev/null | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2}' | head -1; }
VD52O_BAD=""
for VD52O_K in $VD52O_KEYS; do [ "$(vd52o_date "$VD52O_K")" = 2026-12-27 ] || VD52O_BAD="$VD52O_BAD $VD52O_K"; done
if [ -n "$VD52O_BAD" ]; then echo "FAIL  src/data/changelog.ts does not date$VD52O_BAD 2026-12-27"; fi

if [ -z "$VD52O_US" ]; then
  echo "FAIL  no US English changelog chunk the served entry names carries workdayCompanyPagesLostTheirFacts (the frontend is not serving, or the bundle layout moved): the 27 December entries cannot be judged"
elif ! printf '%s' "$VD52O_US" | grep -q "$VD52O_FIRST"; then
  echo "INFO  the 27 December entries are applied but the US English changelog chunk ($VD52O_CH) does not carry them yet: the frontend publish has not happened"
else
  echo "PASS  the US English changelog chunk ($VD52O_CH) carries the 27 December entries: every line about them is judged"
  VD52O_DATES=$(printf '%s' "$VD52O_CL" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2} · [A-Za-z ·]*</p><h2' | cut -c1-10)
  VD52O_N=$(printf '%s' "$VD52O_DATES" | grep -c '^[0-9]')
  VD52O_OLDEST=$(printf '%s\n' "$VD52O_DATES" | sort | head -1)
  while IFS='|' read -r VD52O_K VD52O_T; do
    [ -n "$VD52O_T" ] || continue
    VD52O_WANT=$(vd52o_date "$VD52O_K")
    VD52O_TE=$(printf '%s' "$VD52O_T" | sed "s/'/\\&#x27;/g")
    VD52O_ROW=$(printf '%s' "$VD52O_CL" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2} · [A-Za-z ·]*</p><h2[^>]*>[^<]*<' | grep -F -e ">$VD52O_T<" -e ">$VD52O_TE<" | head -1 | cut -c1-10)
    if [ -n "$VD52O_ROW" ] && [ "$VD52O_ROW" = "$VD52O_WANT" ]; then echo "PASS  /changelog serves crawlers \"$VD52O_T\", dated $VD52O_WANT"
    elif [ -n "$VD52O_ROW" ]; then echo "FAIL  /changelog dates \"$VD52O_T\" $VD52O_ROW, want ${VD52O_WANT:-no date}, the date changelog.ts gives it"
    elif ! printf '%s' "$VD52O_US" | grep -qF "$VD52O_T"; then echo "FAIL  the 27 December entries are published, but neither /changelog nor the US English changelog strings carry \"$VD52O_T\""
    elif [ "$VD52O_N" -ge 30 ] && [ ! "$VD52O_OLDEST" \< "$VD52O_WANT" ]; then echo "PASS  \"$VD52O_T\" is past the newest 30 entries the crawler page lists, and the US English changelog strings carry it"
    else echo "FAIL  the US English changelog strings carry \"$VD52O_T\", but the crawler copy of /changelog does not (the prerender did not rebuild)"; fi
  done <<'VD52O_TITLES'
thirtyOneMoreEmployersOnTheBoardChosenFromSearchesThatFoundFewJobs|31 more employers on the board, chosen from searches that found few jobs
todayListsEveryFollowUpToSendAndGreetsTheRecruiterYourNotesName|Today lists every follow-up to send, and greets the recruiter your notes name
VD52O_TITLES
  for VD52O_L in en-GB de es fr hi nl pt tl; do
    VD52O_LC=""
    VD52O_LCH=""
    for VD52O_LCX in $(grep -oE "\"\\./$VD52O_L-[A-Za-z0-9_-]+\\.js\"" /tmp/vd_52o_entry.js | tr -d '"' | sed 's|^\./||' | sort -u); do
      VD52O_TRY=$(curl -s -m 30 "$SITE/assets/$VD52O_LCX")
      printf '%s' "$VD52O_TRY" | grep -q "workdayCompanyPagesLostTheirFacts" || continue
      VD52O_LC=$VD52O_TRY
      VD52O_LCH=$VD52O_LCX
      break
    done
    if [ -z "$VD52O_LC" ]; then echo "FAIL  no $VD52O_L changelog chunk the served entry names carries workdayCompanyPagesLostTheirFacts: the 27 December entries cannot be shown in $VD52O_L"; continue; fi
    VD52O_MISS=""
    for VD52O_K in $VD52O_KEYS; do printf '%s' "$VD52O_LC" | grep -q "$VD52O_K" || VD52O_MISS="$VD52O_MISS $VD52O_K"; done
    if [ -z "$VD52O_MISS" ]; then echo "PASS  the $VD52O_L changelog strings ($VD52O_LCH) carry both 27 December entries"
    else echo "FAIL  the $VD52O_L changelog strings ($VD52O_LCH) lack$VD52O_MISS"; fi
  done
fi

# ── What the entries claim, on today's production. ──────────────────────────
vd52o_closure() { # $1 page chunk prefix, $2 out file; prints the seed's name
  local seed q next c n=0 seen=" "
  seed=$(grep -oE "/$1-[A-Za-z0-9_-]+\\.js" /tmp/vd_52o_entry.js 2>/dev/null | head -1 | sed 's#^/##')
  : > "/tmp/vd_52o_$2.js"
  q="$seed"
  while [ -n "$q" ] && [ "$n" -lt 140 ]; do
    next=""
    for c in $q; do
      case "$seen" in *" $c "*) continue;; esac
      seen="$seen$c "
      n=$((n + 1))
      curl -s -m 30 "$SITE/assets/$c" -o "/tmp/vd_52o_c/$c"
      { echo; cat "/tmp/vd_52o_c/$c" 2>/dev/null; } >> "/tmp/vd_52o_$2.js"
      next="$next $(grep -oE '(\./|assets/)[A-Za-z0-9_-]+\.js' "/tmp/vd_52o_c/$c" 2>/dev/null | sed -E 's#^(\./|assets/)##' | grep -vE '^(index|rb|en|en-GB|de|es|fr|hi|nl|pt|tl)-' | sort -u | tr '\n' ' ')"
    done
    q=$(printf '%s\n' $next | sort -u | tr '\n' ' ' | sed 's/^ *//; s/ *$//')
  done
  printf '%s' "$seed"
}
VD52O_ACCN=$(vd52o_closure Account acc)

VD52O_JB=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/job-board" -H "x-rb-budget: probe" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
VD52O_JBOK=""
rm -f /tmp/vd_52o_status.json /tmp/vd_52o_agency.json
if build_ge job-board "${VD52O_JB:-none}" 2026-09-09 119; then
  VD52O_JBOK=1
  J '{"action":"status"}' > /tmp/vd_52o_status.json
  J '{"action":"list","companies":["vitalhire","workfitstaffing"],"limit":100,"sort":"newest"}' > /tmp/vd_52o_agency.json
fi

VD52O_P=/tmp/vd_52o_ VD52O_ACCN="$VD52O_ACCN" VD52O_JB="${VD52O_JB:-none}" VD52O_JBOK="$VD52O_JBOK" node -e '
const fs = require("fs");
const E = process.env, P = E.VD52O_P;
const txt = (f) => { try { return fs.readFileSync(P + f, "utf8"); } catch { return ""; } };
const js = (f) => { try { return JSON.parse(txt(f)); } catch { return null; } };
const out = [];
const live = (id, pass, yes, no) => out.push((pass ? "PASS  " : "FAIL  ") + id + " " + (pass ? yes : no));
if (!E.VD52O_JBOK) live("L1", false, "", "job-board answers " + E.VD52O_JB + ", not yet 2026-09-09.119, so the 31 employers are not served");
else {
  const st = js("status.json"), li = js("agency.json");
  if (!st || typeof st.catalogSize !== "number") live("L1", false, "", "job-board " + E.VD52O_JB + " answered no catalogue size: " + JSON.stringify(txt("status.json").slice(0, 140)));
  else if (st.catalogSize < 44623) live("L1", false, "", "job-board " + E.VD52O_JB + " carries " + st.catalogSize + " boards, fewer than the 44,623 the entry counts on");
  else if (!li || !Array.isArray(li.jobs)) live("L1", false, "", "job-board " + E.VD52O_JB + " carries " + st.catalogSize + " boards, but the staffing firms read answered no jobs array: " + JSON.stringify(txt("agency.json").slice(0, 140)));
  else {
    const bad = li.jobs.filter((r) => r.agency !== true);
    const names = [...new Set(li.jobs.map((r) => r.company))].join(", ");
    if (bad.length) live("L1", false, "", bad.length + " of " + li.jobs.length + " rows from the two staffing firms do not carry the agency label (first: " + JSON.stringify(bad[0].company) + ")");
    else {
      live("L1", true, "job-board " + E.VD52O_JB + " carries " + st.catalogSize + " boards; " + (li.jobs.length ? li.jobs.length + " rows from " + names + ", every one labelled agency" : "no row yet from either staffing firm"), "");
      if (!li.jobs.length) out.push("INFO  L1 neither staffing firm (vitalhire, workfitstaffing) serves a row yet: a new board waits for its first read, so the agency label is not seen this run");
    }
  }
}
const src = txt("acc.js");
const KEYS = ["accountView.fuqTitle", "accountView.followUpHiName", "accountView.ivAskTime", "accountView.ssUnchecked", "accountView.ssQuietUnchecked", "accountView.readyDoMarkApplied", "accountView.doReady", "accountView.closedMoreOlder", "Unfollow: {{company}}"];
if (!src.trim()) live("L2", false, "", "the account chunk " + (E.VD52O_ACCN || "(none named)") + " could not be read, so the claim cannot be judged");
else {
  const miss = KEYS.filter((k) => !src.includes("\"" + k + "\""));
  live("L2", !miss.length, "the account lists follow-ups to send with the recruiter named, asks the interview time, says a saved search could not be checked, offers I applied: mark it, counts older closed rows and names Unfollow with the company", "the account and the chunks it reaches never read " + miss.join(", "));
}
for (const l of out) console.log(l);
'
