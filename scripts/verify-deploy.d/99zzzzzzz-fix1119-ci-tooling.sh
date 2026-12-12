# shellcheck shell=bash
# ── 99zzzzzzz-fix1119-ci-tooling. THE 2026-11-19 RECONCILE, LANE CI-TOOLING
# (branch fix/1119-ci-tooling): S10-169, S10-171, S10-172, S10-173, S10-174,
# S11-124, S11-126, S11-129, S11-130 and S14X-140. No function, no
# migration: the comment stripper, four guards' anchors, the dist/ skip, a
# stamp guard, the hook check, the push hook, the ledger's shared-import
# reach, the four shared pglite helpers, and the build's /build.json.
#
# Named 99zzzzzzz-* as the bug-round sections are: it sorts after every
# 99zzzzzz-* file in byte order and under a locale that ignores the dash.
#
# THE CLAIMS, one tagged line each:
#   B1  S11-124: the site serves /build.json naming the commit this checkout
#       is (or one that contains it). INFO while this checkout's build writes
#       no build.json (vite.config.ts carries no rb-build-stamp); from then on
#       a missing file, one that names no commit, or one behind this checkout
#       is a FAIL. The ledger reads the same file for its frontend step.
#   B2  HEAD is origin/main, the commit the ledger's message names. INFO when
#       it is not: B1 then judges this checkout, not what Lovable published.
#   T1  the lane's suites, run here: every one green, or a FAIL naming the
#       red ones. Tooling with no live surface is proved by them.
#
# READ-ONLY. One GET of the site's /build.json, git reads of this checkout,
# and the lane's vitest files (which build throwaway repositories under the
# system's temporary folder and read this checkout's files; nothing is
# posted and nothing leaves this machine but the one GET).
echo "== 99zzzzzzz-fix1119-ci-tooling. reconcile lane ci-tooling: the site names the commit it serves, and the tooling's suites are green =="

rm -f /tmp/vd_f19ci_build.json /tmp/vd_f19ci_build.code /tmp/vd_f19ci_suites.json /tmp/vd_f19ci_suites.log

VDF19CI_HEAD=$(git rev-parse HEAD 2>/dev/null)
VDF19CI_MAIN=$(git rev-parse origin/main 2>/dev/null)
VDF19CI_STAMPED=no
grep -q '"rb-build-stamp"' vite.config.ts 2>/dev/null && VDF19CI_STAMPED=yes

curl -s -m 30 -H 'Cache-Control: no-cache' -o /tmp/vd_f19ci_build.json -w '%{http_code}' "$SITE/build.json?vd=$(date +%s)" > /tmp/vd_f19ci_build.code 2>/dev/null
VDF19CI_CODE=$(cat /tmp/vd_f19ci_build.code 2>/dev/null)
VDF19CI_SHA=$(node -e '
let s="";try{s=require("fs").readFileSync("/tmp/vd_f19ci_build.json","utf8")}catch{}
let j=null;try{j=JSON.parse(s)}catch{}
if(!j||typeof j!=="object"){console.log(s.trimStart().startsWith("<")?"HTML":"NONE");process.exit(0)}
const v=typeof j.sha==="string"?j.sha.trim().toLowerCase():"";
console.log(/^[0-9a-f]{7,64}$/.test(v)?v:"NOSHA:"+String(j.source||"").slice(0,60));' 2>/dev/null)

if [ -z "$VDF19CI_HEAD" ]; then
  echo "FAIL  B1 S11-124 this checkout has no readable HEAD, so the commit the site should serve cannot be named"
elif [ "$VDF19CI_STAMPED" = no ]; then
  echo "INFO  B1 S11-124 this checkout's build writes no /build.json (vite.config.ts carries no rb-build-stamp): the site's commit is not judged"
else
  case "$VDF19CI_SHA" in
    HTML|NONE|"")
      echo "FAIL  B1 S11-124 the site serves no /build.json (HTTP ${VDF19CI_CODE:-none}, $( [ "$VDF19CI_SHA" = HTML ] && echo "the host answered its app page" || echo "no JSON")): the frontend published from this checkout writes one, so it is not published, or the file is not served"
      ;;
    NOSHA:*)
      echo "FAIL  B1 S11-124 the site's /build.json names no commit (${VDF19CI_SHA#NOSHA:}): the build that published it could read neither git nor its host's commit"
      ;;
    *)
      VDF19CI_SHORT=$(printf '%s' "$VDF19CI_SHA" | cut -c1-12)
      case "$VDF19CI_HEAD" in
        "$VDF19CI_SHA"*) echo "PASS  B1 S11-124 the site serves this commit: /build.json names $VDF19CI_SHORT" ;;
        *)
          if git cat-file -e "${VDF19CI_SHA}^{commit}" 2>/dev/null && git merge-base --is-ancestor "$VDF19CI_HEAD" "$VDF19CI_SHA" 2>/dev/null; then
            echo "PASS  B1 S11-124 the site serves $VDF19CI_SHORT, which contains this checkout's $(printf '%s' "$VDF19CI_HEAD" | cut -c1-12)"
          elif git cat-file -e "${VDF19CI_SHA}^{commit}" 2>/dev/null; then
            echo "FAIL  B1 S11-124 the site serves $VDF19CI_SHORT, which does not contain this checkout's $(printf '%s' "$VDF19CI_HEAD" | cut -c1-12): publish the frontend (the ledger's message says PUBLISH)"
          else
            echo "FAIL  B1 S11-124 the site serves $VDF19CI_SHORT, a commit this checkout does not have: fetch, or publish the frontend from main"
          fi
          ;;
      esac
      ;;
  esac
fi

if [ -n "$VDF19CI_MAIN" ] && [ "$VDF19CI_HEAD" = "$VDF19CI_MAIN" ]; then
  echo "PASS  B2 this checkout is origin/main ($(printf '%s' "$VDF19CI_HEAD" | cut -c1-12)), the commit the ledger's message names"
else
  echo "INFO  B2 this checkout ($(printf '%s' "$VDF19CI_HEAD" | cut -c1-12)) is not origin/main ($(printf '%s' "${VDF19CI_MAIN:-unread}" | cut -c1-12)): B1 judges this checkout, not what the ledger's message names"
fi

# T1. The lane's suites, through the machine's test gate when it has one.
VDF19CI_SUITES="src/test/a-nested-template-does-not-hide-a-comment-from-the-stripper.test.ts src/test/no-two-migrations-share-a-stamp.test.ts src/test/the-ledger-flags-a-shared-module-reached-through-another.test.ts src/test/the-site-says-which-commit-it-serves.test.ts src/test/the-push-hook-tests-the-commit-being-pushed.test.ts src/test/a-filter-the-api-takes-and-the-page-cannot-send.test.ts src/test/either-mode-and-a-band-that-keeps-its-widening.test.ts src/test/an-email-in-the-body-is-not-a-proof-of-purchase.test.ts src/test/harness-gate.test.ts src/test/a-red-test-step-hid-the-build-and-the-harness.test.ts src/test/every-pglite-harness-that-creates-the-client-roles-starts-from-supabases-default-grants.test.ts"
VDF19CI_MISSING=""
for VDF19CI_F in $VDF19CI_SUITES; do [ -f "$VDF19CI_F" ] || VDF19CI_MISSING="$VDF19CI_MISSING $VDF19CI_F"; done
VDF19CI_GATE=""
[ -f "$HOME/.config/resumebooster/heavy.sh" ] && VDF19CI_GATE="bash $HOME/.config/resumebooster/heavy.sh"
if [ -n "$VDF19CI_MISSING" ] && [ "$VDF19CI_STAMPED" = no ]; then
  echo "INFO  T1 this checkout predates the lane (missing:$VDF19CI_MISSING): its suites are not run here"
elif [ -n "$VDF19CI_MISSING" ]; then
  echo "FAIL  T1 the lane's suites are missing from this checkout:$VDF19CI_MISSING"
elif [ ! -d node_modules ]; then
  echo "FAIL  T1 this checkout has no node_modules, so the lane's suites cannot run: npm ci, then run this section again"
else
  # shellcheck disable=SC2086
  $VDF19CI_GATE npx vitest run $VDF19CI_SUITES --reporter=json --outputFile=/tmp/vd_f19ci_suites.json > /tmp/vd_f19ci_suites.log 2>&1
  node -e '
let j=null;try{j=JSON.parse(require("fs").readFileSync("/tmp/vd_f19ci_suites.json","utf8"))}catch{}
if(!j||!Array.isArray(j.testResults)){console.log("FAIL  T1 the lane'"'"'s suites printed no result (vitest did not run: /tmp/vd_f19ci_suites.log)");process.exit(0)}
const red=j.testResults.filter((r)=>r.status!=="passed").map((r)=>r.name.split("/").pop());
const n=j.numPassedTests||0, f=j.numFailedTests||0, files=j.testResults.length;
if(red.length||f) console.log("FAIL  T1 the lane'"'"'s suites are red: "+f+" test(s) failed in "+red.join(", ")+" (a timeout on a loaded machine is re-run alone before it is believed)");
else if(!n||files<11) console.log("FAIL  T1 the lane'"'"'s suites ran "+n+" test(s) in "+files+" file(s), not the 11 files named: a run over too little is not a pass");
else console.log("PASS  T1 the lane'"'"'s suites are green: "+n+" tests in "+files+" files (the stripper, the stamp guard, the shared-import reach, /build.json, the push hook, the re-anchored guards, the stale dist/ skip, the hook check and the four helpers on Supabase'"'"'s grants)");'
fi
