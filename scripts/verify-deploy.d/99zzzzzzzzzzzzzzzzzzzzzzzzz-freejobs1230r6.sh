# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzzzzzzzzzzzzz-freejobs1230r6. FREE JOBS SEARCH R6: H-1B LCA / PERM FILERS' OWN BOARDS JOIN ON CLEARED
# VENDORS (feat/1230-free-jobs-search-r6; owner 2026-12-30: add every board readable without permission). Twenty-five
# z's: it sorts after 99zzzzzzzzzzzzzzzzzzzzzzzz-freejobs1230r4.sh. The boards, counts, names and apply hosts are read
# from src/test/fixtures/board-1230-free-jobs-search-r6.json (a checkout without it FAILs FJ6-2..FJ6-3 as unjudgeable).
#
# THE CLAIMS, one line each:
#   FJ6-0  job-board serves 2026-09-09.127 or later. Until it does, every line below prints INFO and no further call
#          is made;
#   FJ6-1  its catalogue holds at least the boards .127 shipped and the orphan prune is not blocked;
#   FJ6-x  VDFJ6_DEPLOYED_AT (the paste time, ISO) is set: without it the 48 h deadline below cannot fire;
#   FJ6-2  per added board, by its own vendor: the open rows served are about what the vendor itself had in the 30-day
#          window at the fixture's read (within 3 or 35%), each under the fixture's name. JazzHR and BambooHR lists are
#          undated, so there the served count must be at least 1 and no more than the vendor's open total (+35%, +3).
#          No row at all is INFO until 48 h after VDFJ6_DEPLOYED_AT, then a FAIL (a board whose window was empty at the
#          read is counted, not judged: it serves nothing until it posts). Seven days after the fixture's read a miss is
#          INFO;
#   FJ6-3  every served row of those boards carries an https apply link on its vendor's own host (Greenhouse's EU host
#          included: Sahaj Software and The Behavioural Insights Team are eu~ boards), or on a host the fixture's read
#          saw for that board, never a sandbox or staging host (round 6 review: Iron Bow's were all on one, so it waits);
#   FJ6-4  on .127 exactly, status's catalogDigest (sha256 of JSON.stringify(JOB_SOURCES), 16 hex) is .127's: the
#          deployed bundle decodes the 45,179 boards byte for byte (a later build may move the catalogue: INFO);
#   FJ6-5  layoff-filings serves 2026-12-30.6 or later (the copy with the same 356 appends); older is INFO until the
#          owner deploys it.
# .127 repoints nothing, so there is no old-twin line.
#
# READ-ONLY. Two OPTIONS preflights, two status reads, one list read per board (356). No refresh, no write; every
# job-board call sends x-rb-budget: probe.
echo "== 99zzzzzzzzzzzzzzzzzzzzzzzzz. 2026-12-31: free jobs search R6, the LCA / PERM filers' boards serve =="

VDFJ6_FX="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/src/test/fixtures/board-1230-free-jobs-search-r6.json"
VDFJ6_BUILD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/job-board" -H "x-rb-budget: probe" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if ! build_ge job-board "${VDFJ6_BUILD:-none}" 2026-09-09 127; then
  echo "INFO  FJ6-0 job-board ${VDFJ6_BUILD:-none}: this lane needs job-board.2026-09-09.127 or later"
  echo "INFO  FJ6-1..FJ6-4 wait for job-board.2026-09-09.127 (no list call is made before it)"
elif [ ! -f "$VDFJ6_FX" ]; then
  echo "PASS  FJ6-0 job-board $VDFJ6_BUILD: this lane is serving"
  echo "FAIL  FJ6-2..FJ6-3 unjudgeable: $VDFJ6_FX is not in this checkout"
else
  echo "PASS  FJ6-0 job-board $VDFJ6_BUILD: this lane is serving"
  rm -f /tmp/vd_fj6_*
  J '{"action":"status"}' > /tmp/vd_fj6_status.json
  VDFJ6_SERVE=$(node -e 'const f=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log([...f.appended.map((a)=>a.key),...f.repointed.map((r)=>r.to)].join(" "))' "$VDFJ6_FX")
  VDFJ6_I=0
  for VDFJ6_K in $VDFJ6_SERVE; do
    VDFJ6_I=$((VDFJ6_I + 1))
    J "{\"action\":\"list\",\"companies\":[\"${VDFJ6_K#*:}\"],\"vendor\":[\"${VDFJ6_K%%:*}\"],\"groupSimilar\":false,\"includeFacets\":false,\"limit\":50}" > "/tmp/vd_fj6_b_$VDFJ6_I.json"
  done
  VDFJ6_SERVE="$VDFJ6_SERVE" VDFJ6_DEPLOYED_AT="${VDFJ6_DEPLOYED_AT:-}" node -e '
const fs=require("fs");const E=process.env;const F=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));
const rd=(f)=>{try{return JSON.parse(fs.readFileSync(f,"utf8"))}catch{return null}};
const out=(s,m)=>console.log(s+"  "+m);const words=(s)=>String(s||"").split(/\s+/).filter(Boolean);
const now=Date.now(),DAY=86400000;const fresh=now-Date.parse(F.readOn)<=7*DAY;
const dep=Date.parse(E.VDFJ6_DEPLOYED_AT||"");const due=Number.isFinite(dep)&&now-dep>2*DAY;
if(!Number.isFinite(dep))out("FAIL","FJ6-x VDFJ6_DEPLOYED_AT is unset: FJ6-2 can only print INFO without it; set it to the paste time (ISO) and run again");
const st=rd("/tmp/vd_fj6_status.json");
if(!st||typeof st.catalogSize!=="number")out("FAIL","FJ6-1 status unreadable: "+JSON.stringify(st).slice(0,160));
else out(st.catalogSize>=F.catalogue.after&&st.orphanPruneBlocked!==true?"PASS":"FAIL","FJ6-1 catalogSize "+st.catalogSize+" (at least "+F.catalogue.after+", the catalogue .127 shipped), orphanPruneBlocked "+st.orphanPruneBlocked);
const SERVE=words(E.VDFJ6_SERVE);const want=new Map();
for(const a of F.appended)want.set(a.key,a);for(const r of F.repointed)want.set(r.to,r);
let badApply=[],checked=0,passN=0,quiet=0;
SERVE.forEach((k,i)=>{const li=rd("/tmp/vd_fj6_b_"+(i+1)+".json");const w=want.get(k);
  if(!w){out("FAIL","FJ6-2 "+k+" is not in the fixture");return;}
  if(!li||!Array.isArray(li.jobs)){out("FAIL","FJ6-2 "+k+" list unreadable: "+JSON.stringify(li).slice(0,140));return;}
  const n=typeof li.total==="number"?li.total:li.jobs.length;
  if(!n){const had=w.inWindow===null?w.total:w.inWindow;if(had===0){quiet++;return;}out(due&&had>0?"FAIL":"INFO","FJ6-2 "+k+" serves no row"+(due?" 48 h after the deploy, while the vendor had "+had+": a wrong token, vendor or name":" yet: the bootstrap lane has not read it; run again in an hour"));return;}
  const other=li.jobs.filter((j)=>j.company!==w.name);
  let ok,said;
  if(w.inWindow===null){ok=n<=Math.ceil(w.total*1.35)+3;said=n+" served, the undated list held "+w.total;}
  else{const tol=Math.max(3,Math.ceil(0.35*w.inWindow));ok=Math.abs(n-w.inWindow)<=tol;said=n+" served, the vendor had "+w.inWindow+" in the window ("+F.readOn+", tolerance "+tol+")";}
  const s=other.length?"FAIL":ok?"PASS":fresh?"FAIL":"INFO";if(s==="PASS")passN++;
  if(s!=="PASS")out(s,"FJ6-2 "+k+" "+said+(other.length?"; "+other.length+" row(s) under "+JSON.stringify(other[0].company)+", not "+JSON.stringify(w.name):"")+(!ok&&!fresh?" (the fixture is over 7 days old, so a miss is a record)":""));
  const hosts=new Set(w.applyHosts||[]);const src=k.slice(0,k.indexOf(":"));
  const VH={greenhouse:/^(job-boards|boards)(\.eu)?\.greenhouse\.io$/,ashby:/^jobs\.ashbyhq\.com$/,lever:/^jobs(\.eu)?\.lever\.co$/,jazzhr:/\.applytojob\.com$/,bamboohr:/\.bamboohr\.com$/}[src];
  for(const j of li.jobs){checked++;let u;try{u=new URL(j.applyUrl)}catch{badApply.push(k+" "+JSON.stringify(j.applyUrl));continue}
    if(u.protocol!=="https:"||/sandbox|staging|hs-sites\.com/.test(u.hostname)||!(hosts.has(u.hostname)||(VH&&VH.test(u.hostname))))badApply.push(k+" "+u.href.slice(0,90));}
});
out("INFO","FJ6-2 "+passN+" of "+SERVE.length+" boards matched their vendor; "+quiet+" had no role in the window at the read and serve none yet (each other board has its own line above)");
if(!checked)out("INFO","FJ6-3 no served row of the new or moved boards to check yet");
else out(badApply.length?"FAIL":"PASS","FJ6-3 "+(checked-badApply.length)+" of "+checked+" apply links are https on their vendor\x27s host or a host the read saw for their board"+(badApply.length?"; e.g. "+badApply.slice(0,3).join(" | "):""));
' "$VDFJ6_FX"
fi
VDFJ6_DIGEST_127=924be033da6eb7d3
if build_ge job-board "${VDFJ6_BUILD:-none}" 2026-09-09 127; then
  rm -f /tmp/vd_fj6_digest.json
  J '{"action":"status"}' > /tmp/vd_fj6_digest.json
  VDFJ6_DIGEST_127=$VDFJ6_DIGEST_127 node -e '
const fs=require("fs");const out=(s,m)=>console.log(s+"  "+m);let st=null;try{st=JSON.parse(fs.readFileSync("/tmp/vd_fj6_digest.json","utf8"))}catch{}
const want=process.env.VDFJ6_DIGEST_127;
if(!st||typeof st.version!=="string")out("FAIL","FJ6-4 status unreadable, so the catalogue digest cannot be read");
else if(!/^2026-09-09\.(12[7-9]|1[3-9][0-9]|[2-9][0-9]{2}|[0-9]{4,})$/.test(st.version))out("INFO","FJ6-4 this status read was answered by "+st.version+" (an isolate still on the old build): run again");
else if(st.version!=="2026-09-09.127")out("INFO","FJ6-4 catalogDigest "+JSON.stringify(st.catalogDigest??null)+": a build after .127 may move the catalogue, so the digest is not judged here");
else out(st.catalogDigest===want?"PASS":"FAIL","FJ6-4 catalogDigest "+JSON.stringify(st.catalogDigest??null)+(st.catalogDigest===want?" is .127\x27s: the bundle decodes the same 45,179 boards":" is not .127\x27s "+want+": the deployed bundle decoded a different catalogue (or status degraded)"));
'
else
  echo "INFO  FJ6-4 waits for job-board.2026-09-09.127 (no status call is made before it)"
fi
VDFJ6_LF=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/layoff-filings" -H "apikey: $K" -H "Authorization: Bearer $K" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if build_ge layoff-filings "${VDFJ6_LF:-none}" 2026-12-30 6; then echo "PASS  FJ6-5 layoff-filings $VDFJ6_LF: the catalogue copy carries .127's appends (2026-12-30.6 or later)"
else echo "INFO  FJ6-5 layoff-filings ${VDFJ6_LF:-none}: the copy with .127's appends ships as layoff-filings.2026-12-30.6"; fi
