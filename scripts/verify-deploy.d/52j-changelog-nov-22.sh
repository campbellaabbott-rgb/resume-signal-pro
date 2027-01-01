# shellcheck shell=bash
# ── 52j. THE CHANGELOG OF 22 NOVEMBER: seven entries for main at 55ea9bc59
# (PR #87), which went live and verified on 22 November (docs/deploy-ledger.json
# verifiedDeploys 55ea9bc5): the application tracker; the board's
# narrow-your-search and fit-order headings, its undecided check and its j/k
# chords; the free report's red flags, headings, title cards, markets and the
# builder's tag inputs; the homepage scan's tailoring notes, the Pro sign-in
# ask and the board's newest scan; the paid analysis' posting requirements and
# the ATS Defense PDF; the Claude connector's answers to a setting it does not
# take; and translated page shells and field page links. They were written on
# 8 December, after every claim was read again on production, read-only: the
# frontend's served commit, the published chunks each entry names, the
# connector's preflight build and the crawler copies of a French guide, a
# field page and a company page. No sign-in, purchase, scan, model call or
# mail. Claims production could not show (the coach reading the posting, the
# paid retry of an analysis with no score, federal postings in the connector)
# are not in the entries.
#
# BEFORE AND AFTER THE PUBLISH, AS 52i. The US English changelog chunk the
# browser loads (scripts/verify-us-english.sh, never en-GB) tells the two
# apart; once it carries this batch's first key the publish has happened.
# Before it, every line about the entries themselves is INFO. Then each title
# is on the crawler page dated 2026-11-22 (or past the newest 30 entries with
# the US chunk carrying it); the page description's newest entry is no older
# than 2026-11-22; one string per description is found in the US strings; and
# each of the other eight languages' changelog chunk carries all seven keys.
#
# WHAT THE ENTRIES CLAIM. The features shipped on 22 November, before the
# entries, so every claim is judged on today's production whether or not the
# entries are published yet. VD52J_CLAIMS lists, for each check, the entry it
# backs and the words of its English description it backs; every sentence of
# each description carries one (the test holds that). The checks read the
# served chunks as the minifier prints them, as the fix1119 lane sections do:
#   A1  the account chunk reads user_applications with an exact count and
#       never the capped read of the newest hundred.
#   A2  the account chunk reads accountView.trackerLoadMore.
#   A3  a saved job moved to another stage is written with applied_at.
#   J1  the Jobs chunk (with its imports) reads the offset_too_deep refusal.
#   J2  it asks for boardUi.orderFitNoResumeTerms.
#   J3  it names page-capped, the only null it tells as the employer's.
#   J4  its keydown handler returns on Cmd, Ctrl, Alt or a composing key.
#   F1  the report's findings builder reads a red flag's issue before its
#       title and flag, and never title||flag alone.
#   F2  the report chunk holds none of the six English card headings and
#       reads freeScanPage.report.breakdown.
#   F3  it reads freeScanPage.detection.body and no English promise that the
#       selector changes every recommendation.
#   F4  the Physician card has no bare specialist, the Sales Representative
#       card no sales director.
#   F5  the scanner's market list holds KW, QA, BH and OM.
#   F6  the builder's tag input carries an aria-label after its placeholder.
#   H1  the tailoring modal reads homeScan.tailoringNotes.download and no
#       longer the to-send button key, the placeholder name, a cover letter
#       opening or application tips.
#   H2  it prints no better ATS keyword match guess.
#   H3  the scanner chunk reads auth.checkout.signInFirstTitle.
#   H4  the scanner chunk names rb_board_resume.
#   P1  the success chunk reads paidAnalysis.alsoAskedInPosting and not
#       analysisResults.jdKeywordsOnResume.
#   P2  the ATS Defense PDF writer draws its arrow in ASCII and passes no
#       check mark, cross, warning sign or arrow glyph to helvetica.
#   M1  agent-mcp answers agent-mcp.2026-11-21.2 or later, the build whose
#       refusals section 99zzzzzzzzzzz (CE3) reads one by one.
#   S1  the crawler copy of /fr/normes-cv/france heads its companies block in
#       French and not in English.
#   S2  the crawler copy of /jobs/field/healthcare links a role it names.
#   S3  the crawler copy of /jobs/company/dominos links a field page.
#
# Its own names only: every variable here starts VD52J_, because the sections
# share one shell and K, RB, B, SITE and UA belong to every section after it.
#
# Read-only: crawler GETs of /changelog and three pages, GETs of the home
# page, /resume-checker, the entry script and its chunks, and one OPTIONS
# preflight of agent-mcp. Nothing is sent, bought or written.
echo "== 52j. changelog of 22 November on the crawler copy of /changelog, and what its entries claim on today's production =="
rm -rf /tmp/vd_52j_*
VD52J_CL=$(curl -s -m 30 -A "$UA" "$SITE/changelog")
curl -s -m 30 "$SITE/" -o /tmp/vd_52j_home.html
VD52J_MAIN=$(grep -oE '/assets/index-[A-Za-z0-9_-]+\.js' /tmp/vd_52j_home.html 2>/dev/null | head -1)
if [ -n "$VD52J_MAIN" ]; then curl -s -m 60 "$SITE$VD52J_MAIN" -o /tmp/vd_52j_entry.js; else : > /tmp/vd_52j_entry.js; fi

# The US English changelog chunk (never en-GB), as 52i finds it.
VD52J_US=""
VD52J_CH=""
for VD52J_CX in $(bash scripts/verify-us-english.sh "$SITE$VD52J_MAIN"); do
  [ -z "$VD52J_CH" ] || break
  VD52J_TRY=$(curl -s -m 60 "$SITE/assets/$VD52J_CX")
  printf '%s' "$VD52J_TRY" | grep -q "workdayCompanyPagesLostTheirFacts" || continue
  VD52J_US=$VD52J_TRY
  VD52J_CH=$VD52J_CX
done
VD52J_PUB=0
if [ -z "$VD52J_US" ]; then
  echo "FAIL  no US English changelog chunk the served entry names carries workdayCompanyPagesLostTheirFacts (the frontend is not serving, or the bundle layout moved): nothing below can tell a published batch from an unpublished one"
elif printf '%s' "$VD52J_US" | grep -q "theTrackerListsEveryApplicationAndDatesAMoveTheDayItMoved"; then
  VD52J_PUB=1
  echo "PASS  the US English changelog chunk ($VD52J_CH) carries the 22 November entries: the frontend publish has happened, so every line about them is judged"
else
  echo "INFO  the US English changelog chunk ($VD52J_CH) does not carry the 22 November entries yet: their frontend publish has not happened, so every line about them is INFO (what they claim is judged below all the same)"
fi

VD52J_DATES=$(printf '%s' "$VD52J_CL" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2} · [A-Za-z ·]*</p><h2' | cut -c1-10)
VD52J_N=$(printf '%s' "$VD52J_DATES" | grep -c '^[0-9]')
VD52J_OLDEST=$(printf '%s\n' "$VD52J_DATES" | sort | head -1)
while IFS='|' read -r VD52J_D VD52J_T; do
  [ -n "$VD52J_T" ] || continue
  # The bake escapes an apostrophe in a title as &#x27;.
  VD52J_TE=$(printf '%s' "$VD52J_T" | sed "s/'/\\&#x27;/g")
  VD52J_ROW=$(printf '%s' "$VD52J_CL" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2} · [A-Za-z ·]*</p><h2[^>]*>[^<]*<' | grep -F -e ">$VD52J_T<" -e ">$VD52J_TE<" | head -1 | cut -c1-10)
  if [ -n "$VD52J_ROW" ] && [ "$VD52J_ROW" = "$VD52J_D" ]; then echo "PASS  /changelog serves crawlers \"$VD52J_T\", dated $VD52J_D"
  elif [ "$VD52J_PUB" != 1 ]; then echo "INFO  /changelog does not serve \"$VD52J_T\" yet (the frontend publish after this batch has not happened)"
  elif [ -n "$VD52J_ROW" ]; then echo "FAIL  /changelog dates \"$VD52J_T\" $VD52J_ROW, want $VD52J_D, the day its deploy went live"
  elif ! printf '%s' "$VD52J_US" | grep -qF "$VD52J_T"; then echo "FAIL  the 22 November entries are published, but neither /changelog nor the US English changelog strings carry \"$VD52J_T\" (an entry was dropped or retitled when it landed)"
  elif [ "$VD52J_N" -ge 30 ] && [ ! "$VD52J_OLDEST" \< "$VD52J_D" ]; then echo "PASS  \"$VD52J_T\" is past the newest 30 entries the crawler page lists, and the US English changelog strings carry it"
  else echo "FAIL  the US English changelog strings carry \"$VD52J_T\", but the crawler copy of /changelog does not (the prerender did not rebuild)"; fi
done <<'VD52J_TITLES'
2026-11-22|Your application tracker lists every application, and a job moved to Applied is dated that day
2026-11-22|The board says when to narrow a search, and when your résumé is why it can't order by fit
2026-11-22|The free report counts every red flag, and more job titles get the right advice
2026-11-22|The homepage scan's tailoring is notes, not a résumé to send, and Pro members are asked to sign in before paying
2026-11-22|The paid analysis says what the posting asks for that your résumé doesn't show, and the ATS Defense PDF prints cleanly
2026-11-22|Our connector in Claude says what a search got wrong, and doesn't count it
2026-11-22|Pages in another language have a header and footer in that language, and field pages name their roles
VD52J_TITLES

VD52J_LATEST=$(printf '%s' "$VD52J_CL" | grep -oE 'Latest \([0-9]{4}-[0-9]{2}-[0-9]{2}\)' | head -1 | cut -c9-18)
if [ "$VD52J_PUB" != 1 ]; then echo "INFO  the date of the newest entry the page describes is judged after the publish"
elif [ -z "$VD52J_LATEST" ]; then echo "FAIL  /changelog's description names no newest entry (the bake fell back to its no-entries sentence, or its markup moved)"
elif [ "$VD52J_LATEST" \< "2026-11-22" ]; then echo "FAIL  /changelog's description names an entry of $VD52J_LATEST as the newest, older than this batch's 2026-11-22 (the prerender did not rebuild)"
else echo "PASS  /changelog's description names an entry of $VD52J_LATEST as the newest, no older than this batch's 2026-11-22"; fi

while IFS='|' read -r VD52J_K VD52J_M; do
  [ -n "$VD52J_M" ] || continue
  if [ "$VD52J_PUB" != 1 ]; then echo "INFO  the description of $VD52J_K is judged after the publish"
  elif printf '%s' "$VD52J_US" | grep -qF "$VD52J_M"; then echo "PASS  the US English changelog strings describe $VD52J_K with \"$VD52J_M\""
  else echo "FAIL  the US English changelog strings carry no \"$VD52J_M\" for $VD52J_K: its description is not the one read live on 8 December"; fi
done <<'VD52J_MUST'
theTrackerListsEveryApplicationAndDatesAMoveTheDayItMoved|now counts every application you have saved
theBoardSaysWhenToNarrowASearchAndWhenYourResumeIsWhyItCannotOrderByFit|asks you to narrow your search
theFreeReportCountsEveryRedFlagAndMoreJobTitlesGetTheRightAdvice|now counts every red flag the scan finds
theHomepageScansTailoringIsNotesAndProMembersAreAskedToSignInFirst|asks you to sign in first instead of going straight to checkout
thePaidAnalysisSaysWhatThePostingAsksForAndTheAtsDefensePdfPrintsCleanly|are now listed as asked for in the posting
ourConnectorInClaudeSaysWhatASearchGotWrong|answers with what was wrong and the setting it does take
pagesInAnotherLanguageHaveAHeaderAndFooterInThatLanguageAndFieldPagesNameTheirRoles|whatever language your browser asks for
VD52J_MUST

VD52J_KEYS="theTrackerListsEveryApplicationAndDatesAMoveTheDayItMoved theBoardSaysWhenToNarrowASearchAndWhenYourResumeIsWhyItCannotOrderByFit theFreeReportCountsEveryRedFlagAndMoreJobTitlesGetTheRightAdvice theHomepageScansTailoringIsNotesAndProMembersAreAskedToSignInFirst thePaidAnalysisSaysWhatThePostingAsksForAndTheAtsDefensePdfPrintsCleanly ourConnectorInClaudeSaysWhatASearchGotWrong pagesInAnotherLanguageHaveAHeaderAndFooterInThatLanguageAndFieldPagesNameTheirRoles"
if [ "$VD52J_PUB" != 1 ]; then
  echo "INFO  the other eight languages' changelog strings are judged after the publish"
else
  for VD52J_L in en-GB de es fr hi nl pt tl; do
    VD52J_LC=""
    VD52J_LCH=""
    for VD52J_LCX in $(grep -oE "\"\\./$VD52J_L-[A-Za-z0-9_-]+\\.js\"" /tmp/vd_52j_entry.js | tr -d '"' | sed 's|^\./||' | sort -u); do
      VD52J_TRY=$(curl -s -m 30 "$SITE/assets/$VD52J_LCX")
      printf '%s' "$VD52J_TRY" | grep -q "workdayCompanyPagesLostTheirFacts" || continue
      VD52J_LC=$VD52J_TRY
      VD52J_LCH=$VD52J_LCX
      break
    done
    if [ -z "$VD52J_LC" ]; then echo "FAIL  no $VD52J_L changelog chunk the served entry names carries workdayCompanyPagesLostTheirFacts: the 22 November entries cannot be shown in $VD52J_L"; continue; fi
    VD52J_MISS=""
    for VD52J_K in $VD52J_KEYS; do printf '%s' "$VD52J_LC" | grep -q "$VD52J_K" || VD52J_MISS="$VD52J_MISS $VD52J_K"; done
    if [ -z "$VD52J_MISS" ]; then echo "PASS  the $VD52J_L changelog strings ($VD52J_LCH) carry all seven 22 November entries"
    else echo "FAIL  the $VD52J_L changelog strings ($VD52J_LCH) lack$VD52J_MISS: the publish did not ship the 22 November entries in $VD52J_L"; fi
  done
fi

# ── What the entries claim, on today's production. ──────────────────────────
# M1: agent-mcp's build, from its preflight (no tool runs, nothing is counted).
curl -s -m 30 -X OPTIONS -D /tmp/vd_52j_mcp.hdr -o /dev/null "$B/functions/v1/agent-mcp"
VD52J_BUILD=$(grep -i '^x-fn-build:' /tmp/vd_52j_mcp.hdr 2>/dev/null | head -1 | cut -d: -f2- | tr -d ' \r')
if build_ge agent-mcp "$VD52J_BUILD" 2026-11-21 2; then
  VD52J_M1="PASS  M1 agent-mcp answers ${VD52J_BUILD} (agent-mcp.2026-11-21.2 or later): the connector that names a setting it does not take, counts no such search and names both places for a country that is also a US state"
else
  VD52J_M1="FAIL  M1 agent-mcp answers ${VD52J_BUILD:-no build} (want agent-mcp.2026-11-21.2 or later): the connector is not the one the connector entry describes"
fi

# The page chunks the entry names, and one chunk a page imports when the
# mark it needs is not in the page chunk itself.
vd52j_page() { # $1 page chunk prefix, $2 file
  local n
  n=$(grep -oE "/$1-[A-Za-z0-9_-]+\\.js" /tmp/vd_52j_entry.js 2>/dev/null | head -1 | sed 's#^/##')
  if [ -n "$n" ]; then curl -s -m 60 "$SITE/assets/$n" -o "/tmp/vd_52j_$2.js"; else : > "/tmp/vd_52j_$2.js"; fi
  printf '%s' "$n"
}
vd52j_withimports() { # $1 file, $2 out file: the chunk and every chunk it imports
  local c
  cat "/tmp/vd_52j_$1.js" > "/tmp/vd_52j_$2.js" 2>/dev/null
  for c in $(grep -oE '(from|import)"\./[A-Za-z0-9_-]+\.js"' "/tmp/vd_52j_$1.js" 2>/dev/null | sed -E 's/^(from|import)"\.\/(.*)"$/\2/' | sort -u); do
    case "$c" in index-*) continue;; esac
    curl -s -m 30 "$SITE/assets/$c" -o /tmp/vd_52j_dep.js
    { echo; cat /tmp/vd_52j_dep.js 2>/dev/null; } >> "/tmp/vd_52j_$2.js"
  done
}
VD52J_ACCN=$(vd52j_page Account acc)
VD52J_JOBSN=$(vd52j_page Jobs jobs)
vd52j_withimports jobs board
VD52J_SUCN=$(vd52j_page Success suc)
VD52J_PSN=$(vd52j_page ProductSuccess ps)
VD52J_RBN=$(vd52j_page ResumeBuilder rb)
vd52j_withimports rb rball
# The scanner /resume-checker preloads, its report (with the role cards it
# imports) and the tailoring modal.
curl -s -m 30 "$SITE/resume-checker" -o /tmp/vd_52j_rc.html
VD52J_IDX=$(grep -ao '/assets/Index-[A-Za-z0-9_-]*\.js' /tmp/vd_52j_rc.html 2>/dev/null | head -1)
if [ -n "$VD52J_IDX" ]; then curl -s -m 60 "$SITE$VD52J_IDX" -o /tmp/vd_52j_idx.js; else : > /tmp/vd_52j_idx.js; fi
VD52J_FKR=$(grep -ao 'FreeKeywordResults-[A-Za-z0-9_-]*\.js' /tmp/vd_52j_idx.js 2>/dev/null | head -1)
if [ -n "$VD52J_FKR" ]; then curl -s -m 60 "$SITE/assets/$VD52J_FKR" -o /tmp/vd_52j_fkr.js; else : > /tmp/vd_52j_fkr.js; fi
vd52j_withimports fkr fkrall
VD52J_TRM=$(grep -ao 'TailoredResumeModal-[A-Za-z0-9_-]*\.js' /tmp/vd_52j_idx.js 2>/dev/null | head -1)
if [ -n "$VD52J_TRM" ]; then curl -s -m 60 "$SITE/assets/$VD52J_TRM" -o /tmp/vd_52j_trm.js; else : > /tmp/vd_52j_trm.js; fi

# S1-S3: three pages, as a crawler reads them.
curl -s -m 60 -A "$UA" "$SITE/fr/normes-cv/france" -o /tmp/vd_52j_fr.html
curl -s -m 60 -A "$UA" "$SITE/jobs/field/healthcare" -o /tmp/vd_52j_field.html
curl -s -m 60 -A "$UA" "$SITE/jobs/company/dominos" -o /tmp/vd_52j_company.html

# Each claim, the entry it backs, and the words of that entry's English
# description it backs. Every sentence of each description carries one.
cat > /tmp/vd_52j_claims.txt <<'VD52J_CLAIMS'
A1|theTrackerListsEveryApplicationAndDatesAMoveTheDayItMoved|showed only your most recent applications and counted only those
A1|theTrackerListsEveryApplicationAndDatesAMoveTheDayItMoved|now counts every application you have saved
A2|theTrackerListsEveryApplicationAndDatesAMoveTheDayItMoved|with a Load older applications button at the bottom
A3|theTrackerListsEveryApplicationAndDatesAMoveTheDayItMoved|the tracker now records the day you moved it
J1|theBoardSaysWhenToNarrowASearchAndWhenYourResumeIsWhyItCannotOrderByFit|asks you to narrow your search
J2|theBoardSaysWhenToNarrowASearchAndWhenYourResumeIsWhyItCannotOrderByFit|the heading now says your résumé is the reason
J3|theBoardSaysWhenToNarrowASearchAndWhenYourResumeIsWhyItCannotOrderByFit|no longer suggests the employer's listing is at fault
J4|theBoardSaysWhenToNarrowASearchAndWhenYourResumeIsWhyItCannotOrderByFit|the j and k keyboard shortcuts no longer fire
F1|theFreeReportCountsEveryRedFlagAndMoreJobTitlesGetTheRightAdvice|now counts every red flag the scan finds
F2|theFreeReportCountsEveryRedFlagAndMoreJobTitlesGetTheRightAdvice|its score breakdown now have headings in your language
F3|theFreeReportCountsEveryRedFlagAndMoreJobTitlesGetTheRightAdvice|what correcting it changes
F4|theFreeReportCountsEveryRedFlagAndMoreJobTitlesGetTheRightAdvice|could get the advice meant for physicians
F4|theFreeReportCountsEveryRedFlagAndMoreJobTitlesGetTheRightAdvice|They now get advice for their own work
F5|theFreeReportCountsEveryRedFlagAndMoreJobTitlesGetTheRightAdvice|now includes Kuwait, Qatar, Bahrain and Oman
F6|theFreeReportCountsEveryRedFlagAndMoreJobTitlesGetTheRightAdvice|named by their section heading for screen readers
H1|theHomepageScansTailoringIsNotesAndProMembersAreAskedToSignInFirst|the tailoring you can download is now notes for your résumé
H1|theHomepageScansTailoringIsNotesAndProMembersAreAskedToSignInFirst|It no longer offers itself as a résumé to send
H2|theHomepageScansTailoringIsNotesAndProMembersAreAskedToSignInFirst|no longer shows a guessed improvement in keyword match
H3|theHomepageScansTailoringIsNotesAndProMembersAreAskedToSignInFirst|asks you to sign in first instead of going straight to checkout
H4|theHomepageScansTailoringIsNotesAndProMembersAreAskedToSignInFirst|the job board ranks jobs by that newest scan
P1|thePaidAnalysisSaysWhatThePostingAsksForAndTheAtsDefensePdfPrintsCleanly|are now listed as asked for in the posting
P2|thePaidAnalysisSaysWhatThePostingAsksForAndTheAtsDefensePdfPrintsCleanly|no longer prints broken characters
M1|ourConnectorInClaudeSaysWhatASearchGotWrong|answers with what was wrong and the setting it does take
M1|ourConnectorInClaudeSaysWhatASearchGotWrong|doesn't count against your daily allowance
M1|ourConnectorInClaudeSaysWhatASearchGotWrong|the answer names both
S1|pagesInAnotherLanguageHaveAHeaderAndFooterInThatLanguageAndFieldPagesNameTheirRoles|the header and footer are now in that page's language
S2|pagesInAnotherLanguageHaveAHeaderAndFooterInThatLanguageAndFieldPagesNameTheirRoles|now name the roles they cover and link to them
S3|pagesInAnotherLanguageHaveAHeaderAndFooterInThatLanguageAndFieldPagesNameTheirRoles|company and data pages link to the field pages
VD52J_CLAIMS
VD52J_P=/tmp/vd_52j_ VD52J_M1="$VD52J_M1" VD52J_ACCN="$VD52J_ACCN" VD52J_JOBSN="$VD52J_JOBSN" VD52J_SUCN="$VD52J_SUCN" VD52J_PSN="$VD52J_PSN" VD52J_RBN="$VD52J_RBN" VD52J_IDX="$VD52J_IDX" VD52J_FKR="$VD52J_FKR" VD52J_TRM="$VD52J_TRM" node -e '
const fs = require("fs");
const E = process.env, P = E.VD52J_P;
const txt = (f) => { try { return fs.readFileSync(P + f, "utf8"); } catch { return ""; } };
const out = { M1: E.VD52J_M1 };
const judge = (id, ok, yes, no) => { out[id] = (ok ? "PASS" : "FAIL") + "  " + id + " " + (ok ? yes : no); };
const named = (n) => n || "(none named)";
const ACC = txt("acc.js"), BOARD = txt("board.js"), SUC = txt("suc.js"), PS = txt("ps.js"), RB = txt("rball.js");
const IDX = txt("idx.js"), FKR = txt("fkr.js"), ROLES = txt("fkrall.js"), TRM = txt("trm.js");
const FR = txt("fr.html"), FIELD = txt("field.html"), COMPANY = txt("company.html");
const unread = (what, name) => what + " " + named(name) + " could not be read, so the claim cannot be judged";

// A1-A3: the application tracker.
if (!ACC) for (const id of ["A1", "A2", "A3"]) judge(id, false, "", unread("the Account chunk", E.VD52J_ACCN));
else {
  const exact = /from\("user_applications"\)\.select\("\*",\{count:"exact"\}\)/.test(ACC);
  const capped = /from\("user_applications"\)\.select\("\*"\)\.order\("created_at",\{ascending:!1\}\)\.limit\(100\)/.test(ACC);
  judge("A1", exact && !capped, "the tracker in " + E.VD52J_ACCN + " reads user_applications with its exact count, and the read capped at the newest hundred is gone", capped ? "the tracker in " + E.VD52J_ACCN + " still reads only the newest hundred applications" : "the tracker in " + E.VD52J_ACCN + " reads no exact count of user_applications");
  judge("A2", ACC.includes("accountView.trackerLoadMore"), "the tracker in " + E.VD52J_ACCN + " offers Load older applications (accountView.trackerLoadMore)", E.VD52J_ACCN + " never reads accountView.trackerLoadMore: no Load older applications button");
  judge("A3", /\{status:[A-Za-z_$][A-Za-z0-9_$]*,applied_at:[A-Za-z_$][A-Za-z0-9_$]*\(/.test(ACC), "a saved job moved to another stage is written with applied_at in " + E.VD52J_ACCN, E.VD52J_ACCN + " writes no applied_at with a stage change: a moved job keeps the day it was saved");
}

// J1-J4: the board.
if (!BOARD) for (const id of ["J1", "J2", "J3", "J4"]) judge(id, false, "", unread("the Jobs chunk", E.VD52J_JOBSN));
else {
  judge("J1", BOARD.includes("offset_too_deep"), "the board (" + E.VD52J_JOBSN + ") reads the offset_too_deep refusal: a page past the deepest takes Load more away and asks to narrow the search", "the board (" + E.VD52J_JOBSN + ") never reads offset_too_deep: a page past the deepest fails instead of asking to narrow");
  judge("J2", BOARD.includes("boardUi.orderFitNoResumeTerms"), "the board\x27s fit heading asks for boardUi.orderFitNoResumeTerms: an unranked page names the résumé when it is the cause", "the board never reads boardUi.orderFitNoResumeTerms: an unranked page does not say the résumé is the cause");
  judge("J3", BOARD.includes("page-capped"), "the board tells an undecided check as the employer\x27s listing only when the board names it page-capped", "the board never names page-capped: an undecided check cannot be told apart from our own check not going through");
  const ID = "[A-Za-z_$][A-Za-z0-9_$]*";
  const chord = new RegExp("\\.metaKey\\|\\|" + ID + "\\.ctrlKey\\|\\|" + ID + "\\.altKey\\|\\|" + ID + "\\.isComposing\\)return").test(BOARD);
  judge("J4", chord, "the board\x27s keydown handler returns on Cmd, Ctrl, Alt or a composing key before its j and k test", "the board\x27s keydown handler has no Cmd, Ctrl, Alt or composing guard before its j and k test");
}

// F1-F6: the free report, the scanner and the builder.
if (!FKR) for (const id of ["F1", "F2", "F3", "F4"]) judge(id, false, "", unread("the report chunk", E.VD52J_FKR));
else {
  const oldRead = /([\w$]+)\.title\|\|\1\.flag/.test(FKR) || /([\w$]+)\.title\|\|([\w$]+)\.flag\b/.test(FKR);
  const newRead = /\[([\w$]+)\.issue,\1\.title,\1\.flag\]/.test(FKR);
  judge("F1", newRead && !oldRead, "the findings builder in " + E.VD52J_FKR + " reads a red flag\x27s issue before its title and flag, so every red flag the scanner sends is counted", oldRead ? "the findings builder still reads title||flag with no issue before it" : "the findings builder\x27s read of issue, title and flag is not in " + E.VD52J_FKR);
  const HEADINGS = ["Skills Freshness", "Career Trajectory", "Keywords Expected at Your Level", "Employment Timeline", "Employment gap detected", "Score Breakdown"];
  const left = HEADINGS.filter((h) => FKR.includes(h));
  const bd = FKR.includes("freeScanPage.report.breakdown");
  judge("F2", !left.length && bd, "the report\x27s deeper cards and its score breakdown head themselves from the strings (freeScanPage.report.breakdown), with no English heading left in " + E.VD52J_FKR, left.length ? "the report chunk still holds " + left.map((h) => JSON.stringify(h)).join(", ") : "the report chunk never reads freeScanPage.report.breakdown");
  const note = FKR.includes("freeScanPage.detection.body"), promise = FKR.includes("it changes every recommendation below");
  judge("F3", note && !promise, "the note under a low-confidence industry reads freeScanPage.detection.body, the reader\x27s language", promise ? "the report chunk still promises in English that the selector changes every recommendation" : "the report chunk never reads freeScanPage.detection.body");
  const aliasesOf = (name) => { const m = ROLES.match(new RegExp("name:\"" + name + "\",aliases:\\[([^\\]]*)\\]")); return m ? (m[1].match(/"([^"]*)"/g) || []).map((s) => s.slice(1, -1)) : null; };
  const physician = aliasesOf("Physician"), seller = aliasesOf("Sales Representative");
  if (!physician || !seller) judge("F4", false, "", "no alias list the check can read for the Physician or the Sales Representative card in " + E.VD52J_FKR + " or its imports: the cards moved, so the claim cannot be judged");
  else judge("F4", !physician.includes("specialist") && !seller.includes("sales director"), "the Physician card catches no bare specialist and the Sales Representative card no sales director", [physician.includes("specialist") ? "the Physician card still catches a bare specialist" : "", seller.includes("sales director") ? "the Sales Representative card still catches a sales director" : ""].filter(Boolean).join("; "));
}
if (!IDX) judge("F5", false, "", unread("the scanner chunk", E.VD52J_IDX));
else {
  const missing = ["KW", "QA", "BH", "OM"].filter((c) => !new RegExp("\\[\"" + c + "\",\"[^\"]+\"\\]").test(IDX));
  judge("F5", !missing.length, "the scanner\x27s list of countries applied in offers Kuwait, Qatar, Bahrain and Oman", "the scanner\x27s market list lacks " + missing.join(", "));
}
{
  const at = RB.indexOf("resumeBuilder.tagList.typeToAdd");
  if (at < 0) judge("F6", false, "", unread("the builder\x27s tag input (resumeBuilder.tagList.typeToAdd) in ResumeBuilder", E.VD52J_RBN));
  else judge("F6", /^[^}]*"aria-label":/.test(RB.slice(at, at + 160)), "the builder\x27s skills and certifications inputs carry an aria-label beside their placeholder", "the builder\x27s tag input has a placeholder and no aria-label");
}

// H1-H4: the homepage scan.
if (!TRM) for (const id of ["H1", "H2"]) judge(id, false, "", unread("the tailoring modal", E.VD52J_TRM));
else {
  const why = [];
  if (!TRM.includes("homeScan.tailoringNotes.download")) why.push("the modal never reads homeScan.tailoringNotes.download");
  if (TRM.includes("\"tailoredResumeModal.downloadPdfToSend\"")) why.push("the modal still reads the to-send button key");
  if (/"Your Name"/.test(TRM)) why.push("the modal still holds the placeholder name");
  if (/[\w$]\("Cover Letter Opening"\)/.test(TRM)) why.push("the file still gets a cover letter opening");
  if (/[\w$]\("Application Tips"\)/.test(TRM)) why.push("the file still gets application tips");
  judge("H1", !why.length, "the tailoring file in " + E.VD52J_TRM + " is notes: no to-send button, no placeholder name, no cover letter opening and no application tips", why.join("; "));
  judge("H2", !/better ATS keyword match/.test(TRM), "the tailoring card prints no guessed improvement in keyword match", "the modal still prints its unmeasured keyword match gain");
}
if (!IDX) for (const id of ["H3", "H4"]) judge(id, false, "", unread("the scanner chunk", E.VD52J_IDX));
else {
  judge("H3", IDX.includes("\"auth.checkout.signInFirstTitle\""), "the scanner\x27s Full Analysis press asks a Pro member whose session ended to sign in first (auth.checkout.signInFirstTitle)", "the scanner chunk never reads auth.checkout.signInFirstTitle: a signed-out member goes straight to checkout");
  judge("H4", IDX.includes("rb_board_resume"), "a fresh scan takes the board\x27s résumé drop out of the tab (rb_board_resume), so the board ranks by the newest scan", "the scanner chunk never names rb_board_resume: the board keeps ranking by an older résumé");
}

// P1-P2: the paid analysis and the ATS Defense PDF.
if (!SUC) judge("P1", false, "", unread("the Success chunk", E.VD52J_SUCN));
else judge("P1", SUC.includes("paidAnalysis.alsoAskedInPosting") && !SUC.includes("analysisResults.jdKeywordsOnResume"), "the success page (" + E.VD52J_SUCN + ") heads the posting\x27s other requirements as asked for in the posting", SUC.includes("analysisResults.jdKeywordsOnResume") ? "the success page still heads them as already on the résumé" : "the success page never reads paidAnalysis.alsoAskedInPosting");
{
  const m = /\.text\(\s*["\x27`]ATS Defense Complete Report["\x27`]/.exec(PS), end = PS.indexOf("ats-defense-report.pdf");
  if (!m || end < m.index) judge("P2", false, "", unread("the ATS Defense PDF writer in ProductSuccess", E.VD52J_PSN));
  else {
    const w = PS.slice(m.index, end), found = [];
    for (const cp of [0x2713, 0x2714, 0x2717, 0x2718, 0x26a0, 0x2192]) { const hex = cp.toString(16); if (w.includes(String.fromCodePoint(cp)) || new RegExp("\\\\u\\{?0*" + hex + "\\}?", "i").test(w)) found.push("U+" + hex.toUpperCase().padStart(4, "0")); }
    judge("P2", !found.length && w.includes("% -> Target: "), "the ATS Defense PDF writer in " + E.VD52J_PSN + " passes no check mark, cross, warning sign or arrow to helvetica and draws its arrow in ASCII", found.length ? "the writer still passes " + found.join(", ") + " to helvetica" : "the writer draws no ASCII arrow: it changed shape, so the claim cannot be judged");
  }
}

// S1-S3: the pages.
judge("S1", FR.includes("Entreprises qui recrutent") && !FR.includes("Companies hiring"), "the crawler copy of /fr/normes-cv/france heads its companies block in French, and no English heading is left", !FR ? "/fr/normes-cv/france could not be read" : "/fr/normes-cv/france " + (FR.includes("Companies hiring") ? "still carries the English Companies hiring" : "lacks the French Entreprises qui recrutent"));
const roleLink = /<a href="\/jobs\/posting\/[^"]+">registered nurse<\/a>/i.test(FIELD);
judge("S2", roleLink, "the crawler copy of /jobs/field/healthcare names a role it covers (registered nurse) and links it", !FIELD ? "/jobs/field/healthcare could not be read" : "/jobs/field/healthcare names no linked role registered nurse");
judge("S3", /href="\/jobs\/field\/[a-z_]+"/.test(COMPANY), "the crawler copy of /jobs/company/dominos links a field page", !COMPANY ? "/jobs/company/dominos could not be read" : "/jobs/company/dominos links no /jobs/field/ page");

// Every claim the entries make, in the order VD52J_CLAIMS lists them.
const ids = [...new Set(txt("claims.txt").split("\n").filter(Boolean).map((l) => l.split("|")[0]))];
for (const id of ids) console.log(out[id] || "FAIL  " + id + " has no check in this section: the entry claims it, and nothing here reads it");
'
