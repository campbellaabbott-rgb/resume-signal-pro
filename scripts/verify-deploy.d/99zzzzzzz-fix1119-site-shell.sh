# shellcheck shell=bash
# ── 99zzzzzzz-fix1119-site-shell. THE BUG BUILD OF 2026-11-21, LANE
# SITE-SHELL (branch fix/1119-site-shell): the reconcile's NB-40, L4-15,
# AR-03 and S10-152, and the 18 November sweep's AUTH-RLS-03 and REG-02.
# Frontend only: no function and no migration changes in this lane, so all of
# it is published by the merge itself.
#
# Named 99zzzzzzz-fix1119-* so it sorts after the 99zzzzzzz-bugs-* sections
# ("f" after "b") and before 99zzzzzzzz-board-103 (one more "z"), in byte
# order and under a collating locale.
#
# THE STAGE, read from production, never assumed: the published entry bundle
# carries either of this lane's two marks below, so the merge published.
# Until then both claims are INFO; from then on a mark still missing is FAIL.
#
# THE CLAIMS, one line each:
#   SS1 NB-40: the route boundary's resetKey is not the pathname alone. The
#       built form before this lane is `{pathname:t}=…;return …({resetKey:t,
#       source:"page"`; this lane's reads the path and the query and counts
#       history moves (popstate) beside it. A boundary the read cannot find,
#       or a shape that is neither, is FAIL: it cannot be judged.
#   SS2 AR-03: the account guard's auth-signed-in call has a timer beside it
#       (a setTimeout, a Promise.race and the "timeout" answer within the
#       stretch before the call), and that clock is the Terms write's: the
#       function that makes the call is never itself the one raced. A clock
#       that races the call settles the guard for every caller, so a
#       password could be set while the guard still clears the old one (the
#       lane review's form, never published): FAIL. A clock no code calls is
#       FAIL too. No call found is FAIL.
#   SS3 L4-15 is INFO: a Googlebot-UA GET of /fr/normes-cv/* runs no script,
#       so the late languageChanged it is about cannot happen in it.
#   SS4 S10-152, AUTH-RLS-03 and REG-02 are INFO: none has a surface a
#       read-only GET can exercise, so the suite judges them.
#
# READ-ONLY. GETs of the homepage and its entry bundle. Nothing is posted, no
# function is called, nothing is written.
echo "== 99zzzzzzz-fix1119-site-shell. bug build, site shell: Back leaves a crashed posting pane, a hung guard does not hold the Terms record =="

VDSS_MAIN=$(curl -s -m 30 "$SITE/" | grep -o '/assets/index-[^"]*\.js' | head -1)
VDSS_JS=/tmp/vd_fix1119_site_shell_entry.js
rm -f "$VDSS_JS"
[ -n "$VDSS_MAIN" ] && curl -s -m 60 "$SITE$VDSS_MAIN" -o "$VDSS_JS"

if [ -z "$VDSS_MAIN" ] || [ ! -s "$VDSS_JS" ]; then
  echo "FAIL  SS1 the homepage names no entry bundle, or it could not be read (${VDSS_MAIN:-none found}): the frontend is not serving, so the site shell cannot be judged"
  echo "FAIL  SS2 the entry bundle could not be read (${VDSS_MAIN:-none found}), so the account guard's clock cannot be judged"
else
  # One word per claim: NEW (this lane's form), OLD (main's), or why it cannot be judged.
  VDSS_READ=$(node -e '
const s=require("fs").readFileSync(process.argv[1],"utf8");
const id="[A-Za-z_$][\\w$]*";
// SS1: each route boundary is a `source:"page"` with a resetKey just before it.
let b="NOBOUNDARY";
for(let i=s.indexOf("source:\"page\"");i>=0;i=s.indexOf("source:\"page\"",i+1)){
  const w=s.slice(Math.max(0,i-500),i);
  const k=w.lastIndexOf("resetKey:");
  if(k<0)continue;
  const v=w.slice(k+9).replace(/,\s*$/,"");
  const alone=new RegExp("\\{pathname:("+id+")\\}=").exec(w);
  const both=new RegExp("\\{(?:pathname:"+id+",search:"+id+"|search:"+id+",pathname:"+id+")[,}]").test(w);
  if(alone&&v===alone[1]){b="OLD";break}
  if(both&&w.includes("\"popstate\"")){b="NEW";break}
  b="SHAPE";
}
// SS2: the stretch before the guard call holds its clock, the clock races
// no call of the function that asks the guard, and some code calls it.
let g="NOCALL";
const c=s.indexOf("\"auth-signed-in\"");
if(c>=0){
  const w=s.slice(Math.max(0,c-900),c);
  const esc=(x)=>x.replace(/\$/g,"\\$");
  const fns=[...w.matchAll(new RegExp("function ("+id+")\\(","g"))];
  const ask=fns.length?fns[fns.length-1][1]:null;
  const r=w.lastIndexOf("Promise.race(");
  if(!(/setTimeout\(/.test(w)&&r>=0&&/"timeout"/.test(w)))g="OLD";
  else if(ask&&new RegExp("Promise\\.race\\(\\["+esc(ask)+"\\(").test(s))g="WRAPPED";
  else{
    const defs=[...w.slice(0,r).matchAll(new RegExp("function ("+id+")\\(","g"))];
    const clock=defs.length?defs[defs.length-1][1]:null;
    const uses=clock?(s.match(new RegExp("(?:^|[^\\w$.])"+esc(clock)+"\\(","g"))||[]).length:0;
    g=clock&&uses>=2?"NEW":"UNUSED";
  }
}
console.log(b+" "+g);' "$VDSS_JS" 2>/dev/null)
  VDSS_B=${VDSS_READ%% *}
  VDSS_G=${VDSS_READ##* }
  VDSS_PUB=0
  { [ "$VDSS_B" = NEW ] || [ "$VDSS_G" = NEW ]; } && VDSS_PUB=1

  case "$VDSS_B" in
    NEW) echo "PASS  SS1 NB-40 the published route boundary ($VDSS_MAIN) keys its reset on the path, the query and the history moves (popstate): Back from a crashed posting pane on /jobs?job=… to /jobs clears the crash screen" ;;
    OLD)
      if [ "$VDSS_PUB" = 1 ]; then echo "FAIL  SS1 NB-40 the published route boundary ($VDSS_MAIN) still passes the pathname alone as its resetKey while this lane's guard clock is published: Back from a crashed posting pane to /jobs keeps the crash screen"
      else echo "INFO  SS1 NB-40 the published route boundary ($VDSS_MAIN) still passes the pathname alone as its resetKey: this lane's frontend has not published yet"; fi ;;
    SHAPE) echo "FAIL  SS1 NB-40 the published route boundary ($VDSS_MAIN) passes a resetKey that is neither the pathname alone nor the path, query and history moves: the boundary changed shape, so the claim cannot be judged" ;;
    *) echo "FAIL  SS1 NB-40 the published entry ($VDSS_MAIN) holds no route boundary (no resetKey before source:\"page\"; read: ${VDSS_READ:-nothing}): the bundle layout moved, so the claim cannot be judged" ;;
  esac

  case "$VDSS_G" in
    NEW) echo "PASS  SS2 AR-03 the published account guard ($VDSS_MAIN) has a clock beside its auth-signed-in call that answers \"timeout\" to the Terms write alone: a hung call no longer holds a Google account's Terms record, and the guard's own answer is still waited for before a password is set" ;;
    WRAPPED) echo "FAIL  SS2 AR-03 the published account guard ($VDSS_MAIN) races the auth-signed-in call itself against the clock: the timeout settles the guard for every caller, so the account page's password change and a reset can set a password while the guard still clears the old one" ;;
    UNUSED) echo "FAIL  SS2 AR-03 the published account guard ($VDSS_MAIN) carries the clock beside its auth-signed-in call, and no code calls it: the Terms write still waits on a hung guard" ;;
    OLD)
      if [ "$VDSS_PUB" = 1 ]; then echo "FAIL  SS2 AR-03 the published auth-signed-in call ($VDSS_MAIN) has no timer beside it while this lane's route boundary is published: a hung guard still holds the Terms record for good"
      else echo "INFO  SS2 AR-03 the published auth-signed-in call ($VDSS_MAIN) has no timer beside it: this lane's frontend has not published yet"; fi ;;
    *) echo "FAIL  SS2 AR-03 the published entry ($VDSS_MAIN) makes no auth-signed-in call (read: ${VDSS_READ:-nothing}): the account guard moved, so the claim cannot be judged" ;;
  esac
fi
rm -f "$VDSS_JS"

echo "INFO  SS3 L4-15 not provable here: a Googlebot-UA GET of /fr/normes-cv/* runs no script, so the reader's late languageChanged cannot race the page in it; proven in a-german-reader-on-a-french-page-keeps-the-pages-language-tag"
echo "INFO  SS4 proven in the suite, never here (each needs a phone-width page, a signed-in browser or a missing chunk): the help button rises above the /agent console's phone tab bar (S10-152, the-help-button-does-not-cover-the-agent-consoles-last-tab); a failed cross-account link handover gives the first account its work back (AUTH-RLS-03, a-link-for-another-account-clears-the-first-accounts-browser-data); a chunk still missing after the reload is the crash screen and is filed (REG-02, a-chunk-that-stays-missing-is-filed-and-not-called-a-new-version)"
