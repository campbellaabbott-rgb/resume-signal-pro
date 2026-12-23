# shellcheck shell=bash
# ── 52k. THE CHANGELOG OF THE 19 DECEMBER ROUND: eight entries written on
# 2026-12-19, before the round they describe was deployed (fix/1219-account-
# value-audit, which carries land/1219-all and the account round, PR #114;
# board/1219-demand-adds; fix/1219-posting-closure). The owner asked for them
# ("Can we update the changelog as well"); the standing rule is that an entry
# follows a verified deploy, dated the day its change went live. So they wait
# in docs/changelog-pending/dec19.json, dated DATE_OF_DEPLOY, and the
# changelog step applies them (node scripts/apply-pending-changelog.mjs
# docs/changelog-pending/dec19.json <the day the round went live>) only once
# this section prints PASS for every claim below.
#
# THREE STATES, read from the checkout and from production:
#   held       the pending file is in the checkout. A claim production holds
#              prints PASS; one it does not hold yet prints INFO HOLD (the
#              entry is a draft, so the run is not red for it), and the
#              closing line says whether the batch may be applied.
#   applied    the pending file is gone and src/data/changelog.ts carries the
#              keys, dated. Every claim production does not hold is a FAIL:
#              the entries say something the site does not do.
#   published  the US English changelog chunk carries the first key. Then
#              each title is on the crawler copy of /changelog with the date
#              changelog.ts gives it (or past the newest 30 entries with the
#              US strings carrying it), and the other eight languages'
#              changelog chunks carry all eight keys, as 52j judges 22 November.
#
# WHAT THE ENTRIES CLAIM. VD52K_CLAIMS lists, for each check, the entry it
# backs and the words of its English description it backs; every sentence of
# each description carries one (src/test/the-changelog-of-19-december-waits-
# for-a-live-read.test.ts holds that). The checks read the served chunks as the
# minifier prints them (the account page with every chunk it reaches, the
# sign-in page, the job board), three function preflights and five job-board
# list calls (x-rb-budget: probe, limit at most 20):
#   A1  the account reaches Jobs for you: accountView.jfyTitle, jfySubNear
#       (the résumé's place), jfySave and jfyEmailMe.
#   A2  it reads a résumé file: accountView.fileUpload, fileCheckTitle.
#   A3  a new account's one box: accountView.welcomeShowJobs.
#   A4  the weekly goal and the follow-up draft: accountView.goalLine,
#       followUpDraftLabel.
#   T1  each tracker row's facts: accountView.intelChecked, intelAgeUnstated,
#       intelHiring, intelPay, and the layoff chip's get_employer_layoff_filings.
#   T2  the employer's pace: accountView.paceFast, paceSlow.
#   T3  the panel over the tracker: accountView.insightsTitle, insightsMonth,
#       and insightsRateNeed shown from five applications.
#   K1  Your market: accountTools.mktTitle, mktTermAdd and mktPayLevelLeftOut
#       (pay at the résumé's level). Who hires most and the work mode were cut
#       from the card on 2026-12-21, and from the entry's copy on 2026-12-22.
#   K2  Know your number: accountTools.negOpen, negRangeTitle, negOfferPlaced,
#       negNoteTitle and negLimits (stated pay, not what people were paid).
#   I1  Interview prep: accountTools.prepMustTitle, prepNiceTitle,
#       prepEvidence, prepQuestionsTitle, prepCopy, prepPrint, prepPrivate.
#   F1  Companies you follow: accountView.followTitle, followSearchPh,
#       followMailOff.
#   E1  Emails & alerts lists every email: settingsCards.notif.otherTitle.
#       (hereTitle was replaced on purpose: its switches moved to Settings,
#       Saved searches and emails.)
#   E2  sign-up: the sign-in page reads auth.confirmAnyDevice,
#       auth.confirm.signupExpired and auth.create.rule, and resends a
#       sign-up confirmation (resend with type signup).
#   E3  a card that fails stays inside its boundary and a failed save says so:
#       accountView.cardFailed, settingsCards.boundary.failed,
#       settingsCards.call.timeout.
#   S1  job-board 2026-09-09.109 or later, and a list for Chicago, IL says it
#       searched Naperville and Schaumburg.
#   S2  a list for Austin, MN searched Austin and nothing in Texas.
#   S3  job-fit 2026-12-19.1 or later (the résumé's place, a degree is not
#       years) and the board reads boardUi.resumePlaceNear.
#   M1  agent-mcp 2026-12-19.1 or later.
#   B1  job-board 2026-09-09.111 or later.
#   B2  the board lists SpotHero's jobs (companies spothero, from greenhouse).
#   B3  Arrive Logistics' jobs come from greenhouse, in Austin or Chicago.
#   B4  Ibotta's jobs come from ashby, in Denver.
#   P1  the home preload list on "/" names more than twelve files (the old
#       cap was twelve, eleven beside the Footer: the rest waited for the
#       entry to run).
#
# Its own names only: every variable here starts VD52K_, because the sections
# share one shell and K, RB, B, SITE and UA belong to every section after it.
#
# Read-only: crawler GETs of /changelog, GETs of the home page, the entry
# script and the chunks it names, three OPTIONS preflights and five job-board
# list calls. Nothing is sent, bought or written; no sign-in, scan or mail.
echo "== 52k. changelog of the 19 December round: held until each claim is read on production =="
rm -rf /tmp/vd_52k_*
mkdir -p /tmp/vd_52k_c
VD52K_PENDING=docs/changelog-pending/dec19.json
VD52K_FIRST=jobsForYouInYourAccountAndANewAccountGetsThereInOneStep
VD52K_KEYS="jobsForYouInYourAccountAndANewAccountGetsThereInOneStep theTrackerShowsWhatTheBoardKnowsAboutEachApplication yourMarketAndKnowYourNumberShowWhatPostingsForYourRoleState interviewPrepFromThePostingAndFollowTheCompaniesYouWant everyEmailYourAccountCanGetIsInOnePlaceAndSignUpLinksWorkOnAnyDevice aChicagoSearchCoversItsSuburbsAndSearchesFromYourResumeLookWhereYouLive ourConnectorInClaudeAndChatGptTakesAJobHoweverItIsSent arriveLogisticsIbottaAndSpotHeroJoinTheBoardAndTheHomepageLoadsSooner"
VD52K_DATE=$(grep -oE "id: \"$VD52K_FIRST\", date: \"[0-9]{4}-[0-9]{2}-[0-9]{2}\"" src/data/changelog.ts 2>/dev/null | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2}' | head -1)
if [ -f "$VD52K_PENDING" ]; then VD52K_HELD=1; else VD52K_HELD=0; fi

VD52K_CL=$(curl -s -m 30 -A "$UA" "$SITE/changelog")
curl -s -m 30 "$SITE/" -o /tmp/vd_52k_home.html
VD52K_MAIN=$(grep -oE '/assets/index-[A-Za-z0-9_-]+\.js' /tmp/vd_52k_home.html 2>/dev/null | head -1)
if [ -n "$VD52K_MAIN" ]; then curl -s -m 60 "$SITE$VD52K_MAIN" -o /tmp/vd_52k_entry.js; else : > /tmp/vd_52k_entry.js; fi

# The US English changelog chunk (never en-GB), as 52j finds it.
VD52K_US=""
VD52K_CH=""
for VD52K_CX in $(bash scripts/verify-us-english.sh "$SITE$VD52K_MAIN"); do
  [ -z "$VD52K_CH" ] || break
  VD52K_TRY=$(curl -s -m 60 "$SITE/assets/$VD52K_CX")
  printf '%s' "$VD52K_TRY" | grep -q "workdayCompanyPagesLostTheirFacts" || continue
  VD52K_US=$VD52K_TRY
  VD52K_CH=$VD52K_CX
done
VD52K_PUB=0
if [ -z "$VD52K_US" ]; then
  echo "FAIL  no US English changelog chunk the served entry names carries workdayCompanyPagesLostTheirFacts (the frontend is not serving, or the bundle layout moved): nothing below can tell a published batch from a held one"
elif printf '%s' "$VD52K_US" | grep -q "$VD52K_FIRST"; then
  VD52K_PUB=1
  if [ "$VD52K_HELD" = 1 ]; then echo "FAIL  the US English changelog chunk ($VD52K_CH) carries the 19 December entries while this checkout still holds them in $VD52K_PENDING: they were published without the changelog step"
  else echo "PASS  the US English changelog chunk ($VD52K_CH) carries the 19 December entries: the publish has happened, so every line about them is judged"; fi
elif [ "$VD52K_HELD" = 1 ]; then
  echo "INFO  the 19 December entries are held in $VD52K_PENDING and production does not serve them: each claim below is read now, and the batch may be applied only when every one is PASS"
else
  echo "INFO  the 19 December entries are applied (dated ${VD52K_DATE:-no date}) but the US English changelog chunk ($VD52K_CH) does not carry them yet: the frontend publish has not happened"
fi

if [ "$VD52K_HELD" = 0 ] && [ -z "$VD52K_DATE" ]; then
  echo "FAIL  $VD52K_PENDING is gone but src/data/changelog.ts carries no dated $VD52K_FIRST: the entries were dropped instead of applied"
fi

if [ "$VD52K_PUB" = 1 ] && [ "$VD52K_HELD" = 0 ]; then
  VD52K_DATES=$(printf '%s' "$VD52K_CL" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2} · [A-Za-z ·]*</p><h2' | cut -c1-10)
  VD52K_N=$(printf '%s' "$VD52K_DATES" | grep -c '^[0-9]')
  VD52K_OLDEST=$(printf '%s\n' "$VD52K_DATES" | sort | head -1)
  while IFS= read -r VD52K_T; do
    [ -n "$VD52K_T" ] || continue
    VD52K_TE=$(printf '%s' "$VD52K_T" | sed "s/'/\\&#x27;/g")
    VD52K_ROW=$(printf '%s' "$VD52K_CL" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2} · [A-Za-z ·]*</p><h2[^>]*>[^<]*<' | grep -F -e ">$VD52K_T<" -e ">$VD52K_TE<" | head -1 | cut -c1-10)
    if [ -n "$VD52K_ROW" ] && [ "$VD52K_ROW" = "$VD52K_DATE" ]; then echo "PASS  /changelog serves crawlers \"$VD52K_T\", dated $VD52K_DATE"
    elif [ -n "$VD52K_ROW" ]; then echo "FAIL  /changelog dates \"$VD52K_T\" $VD52K_ROW, want $VD52K_DATE, the date changelog.ts gives it"
    elif ! printf '%s' "$VD52K_US" | grep -qF "$VD52K_T"; then echo "FAIL  the 19 December entries are published, but neither /changelog nor the US English changelog strings carry \"$VD52K_T\""
    elif [ "$VD52K_N" -ge 30 ] && [ ! "$VD52K_OLDEST" \< "$VD52K_DATE" ]; then echo "PASS  \"$VD52K_T\" is past the newest 30 entries the crawler page lists, and the US English changelog strings carry it"
    else echo "FAIL  the US English changelog strings carry \"$VD52K_T\", but the crawler copy of /changelog does not (the prerender did not rebuild)"; fi
  done <<'VD52K_TITLES'
Your account shows live jobs for your résumé, and a new account gets there in one step
Your tracker shows what the board knows about each application, and what your applications are telling you
See what postings for your role pay and ask for, and know your number when an offer comes
Prepare for an interview from the posting, and follow the companies you want to work for
Every email your account can get is in one place, and sign-up links work on any device
A search for Chicago covers its suburbs, and searches from your résumé look where you live
Our connector in Claude and ChatGPT takes a job however it is sent
Jobs at Arrive Logistics, Ibotta and SpotHero join the board, and the homepage loads sooner
VD52K_TITLES
  for VD52K_L in en-GB de es fr hi nl pt tl; do
    VD52K_LC=""
    VD52K_LCH=""
    for VD52K_LCX in $(grep -oE "\"\\./$VD52K_L-[A-Za-z0-9_-]+\\.js\"" /tmp/vd_52k_entry.js | tr -d '"' | sed 's|^\./||' | sort -u); do
      VD52K_TRY=$(curl -s -m 30 "$SITE/assets/$VD52K_LCX")
      printf '%s' "$VD52K_TRY" | grep -q "workdayCompanyPagesLostTheirFacts" || continue
      VD52K_LC=$VD52K_TRY
      VD52K_LCH=$VD52K_LCX
      break
    done
    if [ -z "$VD52K_LC" ]; then echo "FAIL  no $VD52K_L changelog chunk the served entry names carries workdayCompanyPagesLostTheirFacts: the 19 December entries cannot be shown in $VD52K_L"; continue; fi
    VD52K_MISS=""
    for VD52K_K in $VD52K_KEYS; do printf '%s' "$VD52K_LC" | grep -q "$VD52K_K" || VD52K_MISS="$VD52K_MISS $VD52K_K"; done
    if [ -z "$VD52K_MISS" ]; then echo "PASS  the $VD52K_L changelog strings ($VD52K_LCH) carry all eight 19 December entries"
    else echo "FAIL  the $VD52K_L changelog strings ($VD52K_LCH) lack$VD52K_MISS"; fi
  done
else
  echo "INFO  the crawler copy of /changelog and the other eight languages are judged once the entries are applied and published"
fi

# ── What the entries claim, on today's production. ──────────────────────────
# A page chunk the entry names, with every chunk it reaches (static imports,
# lazy imports and preload lists), never the entry or a strings chunk.
vd52k_closure() { # $1 page chunk prefix, $2 out file; prints the seed's name
  local seed q next c n=0 seen=" "
  seed=$(grep -oE "/$1-[A-Za-z0-9_-]+\\.js" /tmp/vd_52k_entry.js 2>/dev/null | head -1 | sed 's#^/##')
  : > "/tmp/vd_52k_$2.js"
  q="$seed"
  while [ -n "$q" ] && [ "$n" -lt 80 ]; do
    next=""
    for c in $q; do
      case "$seen" in *" $c "*) continue;; esac
      seen="$seen$c "
      n=$((n + 1))
      curl -s -m 30 "$SITE/assets/$c" -o "/tmp/vd_52k_c/$c"
      { echo; cat "/tmp/vd_52k_c/$c" 2>/dev/null; } >> "/tmp/vd_52k_$2.js"
      next="$next $(grep -oE '(\./|assets/)[A-Za-z0-9_-]+\.js' "/tmp/vd_52k_c/$c" 2>/dev/null | sed -E 's#^(\./|assets/)##' | grep -vE '^(index|rb|en|en-GB|de|es|fr|hi|nl|pt|tl)-' | sort -u | tr '\n' ' ')"
    done
    q=$(printf '%s\n' $next | sort -u | tr '\n' ' ' | sed 's/^ *//; s/ *$//')
  done
  printf '%s' "$seed"
}
VD52K_ACCN=$(vd52k_closure Account acc)
VD52K_AUTHN=$(vd52k_closure Auth auth)
VD52K_JOBSN=$(vd52k_closure Jobs jobs)

vd52k_build() { # $1 function: its x-fn-build, from a preflight (no tool runs, nothing is counted)
  curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/$1" -H "x-rb-budget: probe" -H "apikey: $K" \
    -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g'
}
VD52K_JB=$(vd52k_build job-board)
VD52K_JF=$(vd52k_build job-fit)
VD52K_MCP=$(vd52k_build agent-mcp)
build_ge job-board "${VD52K_JB:-none}" 2026-09-09 109 && VD52K_JB109=1 || VD52K_JB109=0
build_ge job-board "${VD52K_JB:-none}" 2026-09-09 111 && VD52K_JB111=1 || VD52K_JB111=0
build_ge job-fit "${VD52K_JF:-none}" 2026-12-19 1 && VD52K_JF1=1 || VD52K_JF1=0
build_ge agent-mcp "${VD52K_MCP:-none}" 2026-12-19 1 && VD52K_MCP1=1 || VD52K_MCP1=0

J '{"action":"list","q":"accountant","location":"Chicago, IL","limit":1}' > /tmp/vd_52k_chi.json
J '{"action":"list","q":"nurse","location":"Austin, MN","limit":1}' > /tmp/vd_52k_aus.json
J '{"action":"list","companies":["spothero"],"limit":20,"groupSimilar":false}' > /tmp/vd_52k_spothero.json
J '{"action":"list","companies":["arrivelogistics"],"limit":20,"groupSimilar":false}' > /tmp/vd_52k_arrive.json
J '{"action":"list","companies":["ibotta"],"limit":20,"groupSimilar":false}' > /tmp/vd_52k_ibotta.json

cat > /tmp/vd_52k_claims.txt <<'VD52K_CLAIMS'
A1|jobsForYouInYourAccountAndANewAccountGetsThereInOneStep|lists live jobs that fit your résumé near the place your résumé gives
A1|jobsForYouInYourAccountAndANewAccountGetsThereInOneStep|lets you save each one to your tracker or get new matches like them by email
A2|jobsForYouInYourAccountAndANewAccountGetsThereInOneStep|upload your résumé as a PDF or Word file, and check the text we read from it
A3|jobsForYouInYourAccountAndANewAccountGetsThereInOneStep|A new account starts with one box for your résumé and a Show my jobs button
A4|jobsForYouInYourAccountAndANewAccountGetsThereInOneStep|keeps a weekly goal for applications
A4|jobsForYouInYourAccountAndANewAccountGetsThereInOneStep|it offers a follow-up email draft
T1|theTrackerShowsWhatTheBoardKnowsAboutEachApplication|now shows when we last checked its posting
T1|theTrackerShowsWhatTheBoardKnowsAboutEachApplication|any layoff filing on record for the employer, and the pay the posting states
T2|theTrackerShowsWhatTheBoardKnowsAboutEachApplication|says how fast that employer usually takes its postings down
T3|theTrackerShowsWhatTheBoardKnowsAboutEachApplication|once you have logged five, your reply rate
K1|yourMarketAndKnowYourNumberShowWhatPostingsForYourRoleState|shows the pay those postings state at your level
K1|yourMarketAndKnowYourNumberShowWhatPostingsForYourRoleState|marking the ones your résumé doesn't name yet
K2|yourMarketAndKnowYourNumberShowWhatPostingsForYourRoleState|Know your number shows the pay that postings for the same role and place state
K2|yourMarketAndKnowYourNumberShowWhatPostingsForYourRoleState|These figures are stated pay in public postings, not what people were paid
I1|interviewPrepFromThePostingAndFollowTheCompaniesYouWant|Interview prep lists what the posting requires and what it would like
I1|interviewPrepFromThePostingAndFollowTheCompaniesYouWant|You can copy the prep sheet or print it, and it is sent to no one
F1|interviewPrepFromThePostingAndFollowTheCompaniesYouWant|You can also follow a company now, from a job or by typing its name
E1|everyEmailYourAccountCanGetIsInOnePlaceAndSignUpLinksWorkOnAnyDevice|now lists every email we may send you
E2|everyEmailYourAccountCanGetIsInOnePlaceAndSignUpLinksWorkOnAnyDevice|now works on any device, and if it has expired
E2|everyEmailYourAccountCanGetIsInOnePlaceAndSignUpLinksWorkOnAnyDevice|the rule a new password must meet is shown before you choose one
E3|everyEmailYourAccountCanGetIsInOnePlaceAndSignUpLinksWorkOnAnyDevice|no longer takes the page down with it
S1|aChicagoSearchCoversItsSuburbsAndSearchesFromYourResumeLookWhereYouLive|also finds jobs their employers list in the suburbs
S2|aChicagoSearchCoversItsSuburbsAndSearchesFromYourResumeLookWhereYouLive|such as Austin, MN, stays in that state
S3|aChicagoSearchCoversItsSuburbsAndSearchesFromYourResumeLookWhereYouLive|we now read where you live from the top of your résumé and search there
S3|aChicagoSearchCoversItsSuburbsAndSearchesFromYourResumeLookWhereYouLive|no longer counts as years of experience
M1|ourConnectorInClaudeAndChatGptTakesAJobHoweverItIsSent|finds it from its apply link, its ID or the whole job
M1|ourConnectorInClaudeAndChatGptTakesAJobHoweverItIsSent|returns the newest jobs and says so
M1|ourConnectorInClaudeAndChatGptTakesAJobHoweverItIsSent|now includes an example that works
B1|arriveLogisticsIbottaAndSpotHeroJoinTheBoardAndTheHomepageLoadsSooner|The board now reads Arrive Logistics and Ibotta from the hiring systems they post on today
B2|arriveLogisticsIbottaAndSpotHeroJoinTheBoardAndTheHomepageLoadsSooner|it now lists SpotHero's jobs
B3|arriveLogisticsIbottaAndSpotHeroJoinTheBoardAndTheHomepageLoadsSooner|their jobs in Austin, Chicago and Denver are on the board
B4|arriveLogisticsIbottaAndSpotHeroJoinTheBoardAndTheHomepageLoadsSooner|their jobs in Austin, Chicago and Denver are on the board
P1|arriveLogisticsIbottaAndSpotHeroJoinTheBoardAndTheHomepageLoadsSooner|the homepage now starts fetching the files it needs along with the page itself
VD52K_CLAIMS
VD52K_P=/tmp/vd_52k_ VD52K_HELD="$VD52K_HELD" VD52K_ACCN="$VD52K_ACCN" VD52K_AUTHN="$VD52K_AUTHN" VD52K_JOBSN="$VD52K_JOBSN" \
VD52K_JB="$VD52K_JB" VD52K_JF="$VD52K_JF" VD52K_MCP="$VD52K_MCP" VD52K_JB109="$VD52K_JB109" VD52K_JB111="$VD52K_JB111" VD52K_JF1="$VD52K_JF1" VD52K_MCP1="$VD52K_MCP1" node -e '
const fs = require("fs");
const E = process.env, P = E.VD52K_P, HELD = E.VD52K_HELD === "1";
const txt = (f) => { try { return fs.readFileSync(P + f, "utf8"); } catch { return ""; } };
const json = (f) => { try { return JSON.parse(txt(f)); } catch { return null; } };
const out = {};
// Held, a claim production does not hold yet keeps its entry a draft (INFO HOLD); applied, it is a FAIL.
const judge = (id, ok, yes, no) => { out[id] = (ok ? "PASS  " : HELD ? "INFO  HOLD " : "FAIL  ") + id + " " + (ok ? yes : no); };
const named = (n) => n || "(none named)";
const ACC = txt("acc.js"), AUTH = txt("auth.js"), JOBS = txt("jobs.js"), HOME = txt("home.html");
const lacks = (src, keys) => keys.filter((k) => !src.includes("\"" + k + "\""));
const keysCheck = (id, src, chunk, keys, yes) => {
  if (!src.trim()) return judge(id, false, "", "the " + chunk + " chunk " + named(E["VD52K_" + chunk.toUpperCase() + "N"]) + " could not be read, so the claim cannot be judged");
  const miss = lacks(src, keys);
  judge(id, !miss.length, yes, "the " + chunk + " page and the chunks it reaches never read " + miss.join(", "));
};
const A = (k) => "accountView." + k, T = (k) => "accountTools." + k;
keysCheck("A1", ACC, "acc", [A("jfyTitle"), A("jfySubNear"), A("jfySave"), A("jfyEmailMe")], "the account reaches Jobs for you, near the résumé\x27s place, with save to tracker and email me new matches");
keysCheck("A2", ACC, "acc", [A("fileUpload"), A("fileCheckTitle")], "the account reads a PDF or Word résumé and shows the text it read before use");
keysCheck("A3", ACC, "acc", [A("welcomeShowJobs")], "a new account gets one box and Show my jobs");
keysCheck("A4", ACC, "acc", [A("goalLine"), A("followUpDraftLabel")], "the account keeps a weekly goal and drafts a follow-up email");
if (!ACC.trim()) judge("T1", false, "", "the account chunk could not be read, so the claim cannot be judged");
else {
  const miss = lacks(ACC, [A("intelChecked"), A("intelAgeUnstated"), A("intelHiring"), A("intelPay")]);
  if (!ACC.includes("get_employer_layoff_filings")) miss.push("get_employer_layoff_filings");
  judge("T1", !miss.length, "each tracker row reads when its posting was checked, an unstated posting date, Actively hiring, a layoff filing and the stated pay", "the tracker never reads " + miss.join(", "));
}
keysCheck("T2", ACC, "acc", [A("paceFast"), A("paceSlow")], "a saved job says how fast its employer takes postings down");
if (!ACC.trim()) judge("T3", false, "", "the account chunk could not be read, so the claim cannot be judged");
else {
  const miss = lacks(ACC, [A("insightsTitle"), A("insightsMonth"), A("insightsRateNeed")]);
  const m = /"accountView\.insightsRateNeed"[^;]{0,200}?\bmin:\s*([A-Za-z_$][\w$]*|\d+)/.exec(ACC);
  let five = false;
  if (m) five = /^\d+$/.test(m[1]) ? m[1] === "5" : new RegExp("(?:^|[^\\w$])" + m[1].replace(/\$/g, "\\$") + "=5(?![\\d.])").test(ACC);
  judge("T3", !miss.length && five, "the panel over the tracker counts this month and shows the reply rate from five applications", miss.length ? "the account never reads " + miss.join(", ") : "the reply rate is not shown from five applications (" + (m ? "min is " + m[1] : "no min read beside insightsRateNeed") + ")");
}
keysCheck("K1", ACC, "acc", [T("mktTitle"), T("mktTermAdd"), T("mktPayLevelLeftOut")], "Your market shows pay at the résumé\x27s level and the asked-for skills the résumé lacks");
keysCheck("K2", ACC, "acc", [T("negOpen"), T("negRangeTitle"), T("negOfferPlaced"), T("negNoteTitle"), T("negLimits")], "Know your number places the offer in what postings state and drafts a counter-offer note, as stated pay");
keysCheck("I1", ACC, "acc", [T("prepMustTitle"), T("prepNiceTitle"), T("prepEvidence"), T("prepQuestionsTitle"), T("prepCopy"), T("prepPrint"), T("prepPrivate")], "Interview prep lists required and nice-to-have lines beside the résumé, questions, copy, print, sent to no one");
keysCheck("F1", ACC, "acc", [A("followTitle"), A("followSearchPh"), A("followMailOff")], "an account follows a company by name and can email its new roles");
keysCheck("E1", ACC, "acc", ["settingsCards.notif.otherTitle"], "Emails & alerts lists every email we may send");
if (!AUTH.trim()) judge("E2", false, "", "the sign-in chunk " + named(E.VD52K_AUTHN) + " could not be read, so the claim cannot be judged");
else {
  const miss = lacks(AUTH, ["auth.confirmAnyDevice", "auth.confirm.signupExpired", "auth.create.rule"]);
  if (!/\.resend\(\{type:"signup"/.test(AUTH)) miss.push("a sign-up resend");
  judge("E2", !miss.length, "the sign-in page says the link works on any device, offers a new one when it expired, and states the password rule", "the sign-in page lacks " + miss.join(", "));
}
keysCheck("E3", ACC, "acc", [A("cardFailed"), "settingsCards.boundary.failed", "settingsCards.call.timeout"], "a card that fails stays in its own boundary, and a save that times out says so");
const searched = (f) => { const j = json(f); return j && Array.isArray(j.locationSearched) ? j.locationSearched.map(String) : null; };
if (E.VD52K_JB109 !== "1") { judge("S1", false, "", "job-board answers " + (E.VD52K_JB || "no build") + " (want job-board.2026-09-09.109 or later)"); judge("S2", false, "", "job-board answers " + (E.VD52K_JB || "no build") + " (want job-board.2026-09-09.109 or later)"); }
else {
  const chi = searched("chi.json"), aus = searched("aus.json");
  judge("S1", !!chi && chi.some((s) => /Naperville/.test(s)) && chi.some((s) => /Schaumburg/.test(s)), "a list for Chicago, IL searched " + (chi || []).slice(0, 6).join(", ") + ", Naperville and Schaumburg among them", chi ? "a list for Chicago, IL searched " + chi.join(", ") + ": no Naperville and Schaumburg" : "the Chicago, IL list answered no locationSearched");
  judge("S2", !!aus && aus.some((s) => /Austin/.test(s)) && !aus.some((s) => /\bTX\b|Texas|Round Rock|Cedar Park/.test(s)), "a list for Austin, MN searched " + (aus || []).join(", ") + ": nothing in Texas", aus ? "a list for Austin, MN searched " + aus.join(", ") : "the Austin, MN list answered no locationSearched");
}
judge("S3", E.VD52K_JF1 === "1" && JOBS.includes("\"boardUi.resumePlaceNear\""), "job-fit answers " + E.VD52K_JF + " and the board names the résumé\x27s place as a filter you can clear", E.VD52K_JF1 !== "1" ? "job-fit answers " + (E.VD52K_JF || "no build") + " (want job-fit.2026-12-19.1 or later: the résumé\x27s place and years)" : "the board " + named(E.VD52K_JOBSN) + " never reads boardUi.resumePlaceNear");
judge("M1", E.VD52K_MCP1 === "1", "agent-mcp answers " + E.VD52K_MCP + ": a job by apply link, id or card, the newest jobs for an empty search, and an example in every refusal", "agent-mcp answers " + (E.VD52K_MCP || "no build") + " (want agent-mcp.2026-12-19.1 or later)");
judge("B1", E.VD52K_JB111 === "1", "job-board answers " + E.VD52K_JB + ": Arrive Logistics and Ibotta are read from the systems they post on", "job-board answers " + (E.VD52K_JB || "no build") + " (want job-board.2026-09-09.111 or later)");
const board = (f, name, source, place) => {
  const j = json(f);
  if (!j || !Array.isArray(j.jobs)) return [false, "the list for " + name + " answered no jobs array"];
  const rows = j.jobs, wrong = rows.filter((r) => r.source !== source), here = rows.filter((r) => place.test(String(r.location ?? "")));
  if (!rows.length) return [false, "the board lists no " + name + " jobs"];
  if (wrong.length) return [false, wrong.length + " of " + rows.length + " " + name + " rows come from " + [...new Set(wrong.map((r) => r.source))].join(", ") + ", not " + source];
  if (!here.length) return [false, "none of " + rows.length + " " + name + " rows is in " + place.source];
  return [true, name + ": " + (j.total ?? rows.length) + " jobs from " + source + ", " + here.length + " of the first " + rows.length + " in " + place.source];
};
for (const [id, f, name, src, place] of [["B2", "spothero.json", "SpotHero", "greenhouse", /./], ["B3", "arrive.json", "Arrive Logistics", "greenhouse", /Austin|Chicago/], ["B4", "ibotta.json", "Ibotta", "ashby", /Denver/]]) {
  const [ok, why] = board(f, name, src, place);
  judge(id, ok, why, why);
}
// The list the home preload script adds on "/" (scripts/prerender-preload.mjs
// fallbackPreloadHtml): the last array before its forEach, the homepage list
// and never the scanner list beside it. Capped at twelve it named eleven, the
// head naming the Footer; the whole static closure is longer.
const homeScript = (/<script data-home-preload="1">([\s\S]*?)<\/script>/.exec(HOME) || [])[1] || "";
let homeList = null;
try { const m = /(\[[^\[\]]*\])\)?\.forEach/.exec(homeScript); homeList = m ? JSON.parse(m[1]) : null; } catch { homeList = null; }
const pre = Array.isArray(homeList) ? new Set(homeList).size : 0;
judge("P1", pre > 12, "the baked homepage preloads " + pre + " files with the page, past the old cap of twelve", !HOME ? "the homepage could not be read" : !homeList ? "the homepage carries no home preload list the check can read" : "the baked homepage preloads " + pre + " files with the page, within the old cap of twelve: the rest wait for the entry to run");
const ids = [...new Set(txt("claims.txt").split("\n").filter(Boolean).map((l) => l.split("|")[0]))];
let unmet = 0;
for (const id of ids) { const l = out[id] || ((HELD ? "INFO  HOLD " : "FAIL  ") + id + " has no check in this section: the entry claims it, and nothing here reads it"); if (!l.startsWith("PASS")) unmet++; console.log(l); }
if (HELD) console.log(unmet ? "INFO  the 19 December entries stay held: " + unmet + " of " + ids.length + " claims are not live yet" : "PASS  every claim the 19 December entries make is live: apply them with node scripts/apply-pending-changelog.mjs docs/changelog-pending/dec19.json <the day the round went live>");
'
