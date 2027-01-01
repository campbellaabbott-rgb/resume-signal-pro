# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzzzzzzzzzzzzzz-freejobs1230r7. FREE JOBS SEARCH R7: A BOARD ANOTHER HIRING SYSTEM ALREADY NAMES JOINS
# UNDER ITS OWN COMPANY KEY (feat/1230-free-jobs-search-r7; plan row 6, owner 2026-12-30: add every board readable without
# permission). Twenty-six z's: it sorts after 99zzzzzzzzzzzzzzzzzzzzzzzzz-freejobs1230r6.sh. The boards, counts, names,
# vendor board names and apply hosts are read from src/test/fixtures/board-1230-free-jobs-search-r7.json (a checkout
# without it FAILs FJ7-2..FJ7-3 and FJ7-6 as unjudgeable).
#
# THE CLAIMS, one line each:
#   FJ7-0  job-board serves 2026-09-09.128 or later. Until it does, every line below prints INFO and no further call
#          is made;
#   FJ7-1  its catalogue holds at least the boards .128 shipped and the orphan prune is not blocked;
#   FJ7-x  VDFJ7_DEPLOYED_AT (the paste time, ISO) is set: without it the 48 h deadline below cannot fire;
#   FJ7-2  per added board, by its own company key (`${board}-${source}` for the 12 scoped boards, the Ashby name with
#          its space for the other 4): the open rows served are about what the vendor itself had in the 30-day window
#          at the fixture's read (within 3 or 35%), each under the fixture's name. JazzHR and BambooHR lists are undated,
#          so there the served count must be at least 1 and no more than the vendor's open total (+35%, +3). No row at
#          all is INFO until 48 h after VDFJ7_DEPLOYED_AT, then a FAIL (a board whose window was empty at the read is
#          counted, not judged). Seven days after the fixture's read a miss is INFO;
#   FJ7-3  every served row of those boards carries an https apply link on its vendor's own host or on a host the
#          fixture's read saw for that board, never a sandbox or staging host;
#   FJ7-6  no merge: for each scoped board, the carried board(s) that share its vendor name keep their own company
#          page: a list scoped to that bare token serves no row under the new board's name and none from the new board's
#          vendor (Apollo.io never appears on pinpoint:apollo's page, Weave Communications never on Weave's);
#   FJ7-4  on .128 exactly, status's catalogDigest is .128's: the deployed bundle decodes the 45,195 boards byte for
#          byte (a later build may move the catalogue: INFO);
#   FJ7-5  layoff-filings serves 2026-12-30.7 or later (the copy with the same 16 appends and the board field); older
#          is INFO until the owner deploys it.
# .128 repoints nothing, so there is no old-twin line.
#
# READ-ONLY. Two OPTIONS preflights, two status reads, one list read per board (16) and one per bare token a scoped
# board shares (12). No refresh, no write; every job-board call sends x-rb-budget: probe.
echo "== 99zzzzzzzzzzzzzzzzzzzzzzzzzz. 2026-12-31: free jobs search R7, boards under their own company keys serve =="

VDFJ7_FX="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/src/test/fixtures/board-1230-free-jobs-search-r7.json"
VDFJ7_BUILD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/job-board" -H "x-rb-budget: probe" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if ! build_ge job-board "${VDFJ7_BUILD:-none}" 2026-09-09 128; then
  echo "INFO  FJ7-0 job-board ${VDFJ7_BUILD:-none}: this lane needs job-board.2026-09-09.128 or later"
  echo "INFO  FJ7-1..FJ7-6 wait for job-board.2026-09-09.128 (no list call is made before it)"
elif [ ! -f "$VDFJ7_FX" ]; then
  echo "PASS  FJ7-0 job-board $VDFJ7_BUILD: this lane is serving"
  echo "FAIL  FJ7-2..FJ7-3, FJ7-6 unjudgeable: $VDFJ7_FX is not in this checkout"
else
  echo "PASS  FJ7-0 job-board $VDFJ7_BUILD: this lane is serving"
  rm -f /tmp/vd_fj7_*
  J '{"action":"status"}' > /tmp/vd_fj7_status.json
  # One key a line: four Ashby names hold a space ("ashby:Protex AI"), so the keys are never split on spaces.
  VDFJ7_SERVE=$(node -e 'const f=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log([...f.appended.map((a)=>a.key),...f.repointed.map((r)=>r.to)].join("\n"))' "$VDFJ7_FX")
  VDFJ7_I=0
  while IFS= read -r VDFJ7_K; do
    [ -n "$VDFJ7_K" ] || continue
    VDFJ7_I=$((VDFJ7_I + 1))
    J "{\"action\":\"list\",\"companies\":[\"${VDFJ7_K#*:}\"],\"vendor\":[\"${VDFJ7_K%%:*}\"],\"groupSimilar\":false,\"includeFacets\":false,\"limit\":50}" > "/tmp/vd_fj7_b_$VDFJ7_I.json"
  done <<< "$VDFJ7_SERVE"
  VDFJ7_BARE=$(node -e 'const f=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log(f.appended.filter((a)=>a.board).map((a)=>a.board).join("\n"))' "$VDFJ7_FX")
  VDFJ7_I=0
  while IFS= read -r VDFJ7_T; do
    [ -n "$VDFJ7_T" ] || continue
    VDFJ7_I=$((VDFJ7_I + 1))
    J "{\"action\":\"list\",\"companies\":[\"$VDFJ7_T\"],\"groupSimilar\":false,\"includeFacets\":false,\"limit\":50}" > "/tmp/vd_fj7_s_$VDFJ7_I.json"
  done <<< "$VDFJ7_BARE"
  VDFJ7_SERVE="$VDFJ7_SERVE" VDFJ7_DEPLOYED_AT="${VDFJ7_DEPLOYED_AT:-}" node -e '
const fs=require("fs");const E=process.env;const F=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));
const rd=(f)=>{try{return JSON.parse(fs.readFileSync(f,"utf8"))}catch{return null}};
const out=(s,m)=>console.log(s+"  "+m);const words=(s)=>String(s||"").split(/\s+/).filter(Boolean);
const now=Date.now(),DAY=86400000;const fresh=now-Date.parse(F.readOn)<=7*DAY;
const dep=Date.parse(E.VDFJ7_DEPLOYED_AT||"");const due=Number.isFinite(dep)&&now-dep>2*DAY;
if(!Number.isFinite(dep))out("FAIL","FJ7-x VDFJ7_DEPLOYED_AT is unset: FJ7-2 can only print INFO without it; set it to the paste time (ISO) and run again");
const st=rd("/tmp/vd_fj7_status.json");
if(!st||typeof st.catalogSize!=="number")out("FAIL","FJ7-1 status unreadable: "+JSON.stringify(st).slice(0,160));
else out(st.catalogSize>=F.catalogue.after&&st.orphanPruneBlocked!==true?"PASS":"FAIL","FJ7-1 catalogSize "+st.catalogSize+" (at least "+F.catalogue.after+", the catalogue .128 shipped), orphanPruneBlocked "+st.orphanPruneBlocked);
const SERVE=String(E.VDFJ7_SERVE||"").split("\n").filter(Boolean);const want=new Map();
for(const a of F.appended)want.set(a.key,a);for(const r of F.repointed)want.set(r.to,r);
let badApply=[],checked=0,passN=0,quiet=0;
SERVE.forEach((k,i)=>{const li=rd("/tmp/vd_fj7_b_"+(i+1)+".json");const w=want.get(k);
  if(!w){out("FAIL","FJ7-2 "+k+" is not in the fixture");return;}
  if(!li||!Array.isArray(li.jobs)){out("FAIL","FJ7-2 "+k+" list unreadable: "+JSON.stringify(li).slice(0,140));return;}
  const n=typeof li.total==="number"?li.total:li.jobs.length;
  if(!n){const had=w.inWindow===null?w.total:w.inWindow;if(had===0){quiet++;return;}out(due&&had>0?"FAIL":"INFO","FJ7-2 "+k+" serves no row"+(due?" 48 h after the deploy, while the vendor had "+had+": a wrong token, vendor or name":" yet: the bootstrap lane has not read it; run again in an hour"));return;}
  const other=li.jobs.filter((j)=>j.company!==w.name);
  let ok,said;
  if(w.inWindow===null){ok=n<=Math.ceil(w.total*1.35)+3;said=n+" served, the undated list held "+w.total;}
  else{const tol=Math.max(3,Math.ceil(0.35*w.inWindow));ok=Math.abs(n-w.inWindow)<=tol;said=n+" served, the vendor had "+w.inWindow+" in the window ("+F.readOn+", tolerance "+tol+")";}
  const s=other.length?"FAIL":ok?"PASS":fresh?"FAIL":"INFO";if(s==="PASS")passN++;
  if(s!=="PASS")out(s,"FJ7-2 "+k+" "+said+(other.length?"; "+other.length+" row(s) under "+JSON.stringify(other[0].company)+", not "+JSON.stringify(w.name):"")+(!ok&&!fresh?" (the fixture is over 7 days old, so a miss is a record)":""));
  const hosts=new Set(w.applyHosts||[]);const src=k.slice(0,k.indexOf(":"));
  const VH={greenhouse:/^(job-boards|boards)(\.eu)?\.greenhouse\.io$/,ashby:/^jobs\.ashbyhq\.com$/,lever:/^jobs(\.eu)?\.lever\.co$/,jazzhr:/\.applytojob\.com$/,bamboohr:/\.bamboohr\.com$/}[src];
  for(const j of li.jobs){checked++;let u;try{u=new URL(j.applyUrl)}catch{badApply.push(k+" "+JSON.stringify(j.applyUrl));continue}
    if(u.protocol!=="https:"||/sandbox|staging|hs-sites\.com/.test(u.hostname)||!(hosts.has(u.hostname)||(VH&&VH.test(u.hostname))))badApply.push(k+" "+u.href.slice(0,90));}
});
out("INFO","FJ7-2 "+passN+" of "+SERVE.length+" boards matched their vendor; "+quiet+" had no role in the window at the read and serve none yet (each other board has its own line above)");
if(!checked)out("INFO","FJ7-3 no served row of the new or moved boards to check yet");
else out(badApply.length?"FAIL":"PASS","FJ7-3 "+(checked-badApply.length)+" of "+checked+" apply links are https on their vendor\x27s host or a host the read saw for their board"+(badApply.length?"; e.g. "+badApply.slice(0,3).join(" | "):""));
const scoped=F.appended.filter((a)=>a.board);let merged=[];let read=0;const empty=[];
scoped.forEach((a,i)=>{const li=rd("/tmp/vd_fj7_s_"+(i+1)+".json");if(!li||!Array.isArray(li.jobs)){out("FAIL","FJ7-6 "+a.board+" (bare token) list unreadable: "+JSON.stringify(li).slice(0,140));return;}if(!li.jobs.length){empty.push(a.board);return;}read++;
  const src=a.key.slice(0,a.key.indexOf(":"));const bad=li.jobs.filter((j)=>j.company===a.name||j.source===src||String(j.id||"").startsWith(src+":"+a.board+":"));
  if(bad.length)merged.push(a.board+": "+bad.length+" row(s) of "+a.key+" on the bare token\x27s page, e.g. "+JSON.stringify(bad[0].company));});
if(empty.length)out("INFO","FJ7-6 "+empty.length+" bare token(s) serve no row, so they prove nothing about a merge: "+empty.join(", "));
if(!read)out("INFO","FJ7-6 no bare token a scoped board shares serves a row yet: nothing to judge");
else out(merged.length?"FAIL":"PASS","FJ7-6 "+read+" of "+scoped.length+" bare tokens a scoped board shares serve rows"+(merged.length?"; a scoped board\x27s rows sit on another employer\x27s page: "+merged.slice(0,3).join(" | "):", none of them the scoped board\x27s: no two employers merged"));
' "$VDFJ7_FX"
fi
VDFJ7_DIGEST_128=7519a1e69c38323c
if build_ge job-board "${VDFJ7_BUILD:-none}" 2026-09-09 128; then
  rm -f /tmp/vd_fj7_digest.json
  J '{"action":"status"}' > /tmp/vd_fj7_digest.json
  VDFJ7_DIGEST_128=$VDFJ7_DIGEST_128 node -e '
const fs=require("fs");const out=(s,m)=>console.log(s+"  "+m);let st=null;try{st=JSON.parse(fs.readFileSync("/tmp/vd_fj7_digest.json","utf8"))}catch{}
const want=process.env.VDFJ7_DIGEST_128;
if(!st||typeof st.version!=="string")out("FAIL","FJ7-4 status unreadable, so the catalogue digest cannot be read");
else if(!/^2026-09-09\.(12[8-9]|1[3-9][0-9]|[2-9][0-9]{2}|[0-9]{4,})$/.test(st.version))out("INFO","FJ7-4 this status read was answered by "+st.version+" (an isolate still on the old build): run again");
else if(st.version!=="2026-09-09.128")out("INFO","FJ7-4 catalogDigest "+JSON.stringify(st.catalogDigest??null)+": a build after .128 may move the catalogue, so the digest is not judged here");
else out(st.catalogDigest===want?"PASS":"FAIL","FJ7-4 catalogDigest "+JSON.stringify(st.catalogDigest??null)+(st.catalogDigest===want?" is .128\x27s: the bundle decodes the same 45,195 boards":" is not .128\x27s "+want+": the deployed bundle decoded a different catalogue (or status degraded)"));
'
else
  echo "INFO  FJ7-4 waits for job-board.2026-09-09.128 (no status call is made before it)"
fi
VDFJ7_LF=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/layoff-filings" -H "apikey: $K" -H "Authorization: Bearer $K" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if build_ge layoff-filings "${VDFJ7_LF:-none}" 2026-12-30 7; then echo "PASS  FJ7-5 layoff-filings $VDFJ7_LF: the catalogue copy carries .128's appends and board field (2026-12-30.7 or later)"
else echo "INFO  FJ7-5 layoff-filings ${VDFJ7_LF:-none}: the copy with .128's appends ships as layoff-filings.2026-12-30.7"; fi
