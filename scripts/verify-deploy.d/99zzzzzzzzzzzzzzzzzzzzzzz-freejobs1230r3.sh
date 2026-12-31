# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzzzzzzzzzzz-freejobs1230r3. FREE JOBS SEARCH R3: THE UK-REGISTER BOARDS JOIN ON CLEARED VENDORS
# (feat/1230-free-jobs-search-r3; owner 2026-12-30: add every board readable without permission). Twenty-three z's: it
# sorts after 99zzzzzzzzzzzzzzzzzzzzzz-startup1230r3.sh. The boards, counts, names and apply hosts are read from
# src/test/fixtures/board-1230-free-jobs-search-r3.json (a checkout without it FAILs FJ3-2..FJ3-3 as unjudgeable).
#
# THE CLAIMS, one line each:
#   FJ3-0  job-board serves 2026-09-09.125 or later. Until it does, every line below prints INFO and no further call
#          is made;
#   FJ3-1  its catalogue holds at least the boards .125 shipped and the orphan prune is not blocked;
#   FJ3-x  VDFJ3_DEPLOYED_AT (the paste time, ISO) is set: without it the 48 h deadline below cannot fire;
#   FJ3-2  per added board, by its own vendor: the open rows served are about what the vendor itself had in the 30-day
#          window at the fixture's read (within 3 or 35%), each under the fixture's name. JazzHR and BambooHR lists are
#          undated, so there the served count must be at least 1 and no more than the vendor's open total (+35%, +3).
#          No row at all is INFO until 48 h after VDFJ3_DEPLOYED_AT, then a FAIL (a board whose window was empty at the
#          read is counted, not judged: it serves nothing until it posts). Seven days after the fixture's read a miss is
#          INFO;
#   FJ3-3  every served row of those boards carries an https apply link on its vendor's own host (Greenhouse's EU host
#          included: Virgin Active and Nesta are eu~ boards), or on a host the fixture's read saw for that board.
# .125 repoints nothing, so there is no old-twin line.
#
# READ-ONLY. One OPTIONS preflight, one status read, one list read per board. No refresh, no write; every job-board
# call sends x-rb-budget: probe.
echo "== 99zzzzzzzzzzzzzzzzzzzzzzz. 2026-12-31: free jobs search R3, the UK-register boards serve =="

VDFJ3_FX="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/src/test/fixtures/board-1230-free-jobs-search-r3.json"
VDFJ3_BUILD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/job-board" -H "x-rb-budget: probe" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if ! build_ge job-board "${VDFJ3_BUILD:-none}" 2026-09-09 125; then
  echo "INFO  FJ3-0 job-board ${VDFJ3_BUILD:-none}: this lane needs job-board.2026-09-09.125 or later"
  echo "INFO  FJ3-1..FJ3-3 wait for job-board.2026-09-09.125 (no list call is made before it)"
elif [ ! -f "$VDFJ3_FX" ]; then
  echo "PASS  FJ3-0 job-board $VDFJ3_BUILD: this lane is serving"
  echo "FAIL  FJ3-2..FJ3-3 unjudgeable: $VDFJ3_FX is not in this checkout"
else
  echo "PASS  FJ3-0 job-board $VDFJ3_BUILD: this lane is serving"
  rm -f /tmp/vd_fj3_*
  J '{"action":"status"}' > /tmp/vd_fj3_status.json
  VDFJ3_SERVE=$(node -e 'const f=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log([...f.appended.map((a)=>a.key),...f.repointed.map((r)=>r.to)].join(" "))' "$VDFJ3_FX")
  VDFJ3_I=0
  for VDFJ3_K in $VDFJ3_SERVE; do
    VDFJ3_I=$((VDFJ3_I + 1))
    J "{\"action\":\"list\",\"companies\":[\"${VDFJ3_K#*:}\"],\"vendor\":[\"${VDFJ3_K%%:*}\"],\"groupSimilar\":false,\"includeFacets\":false,\"limit\":50}" > "/tmp/vd_fj3_b_$VDFJ3_I.json"
  done
  VDFJ3_SERVE="$VDFJ3_SERVE" VDFJ3_DEPLOYED_AT="${VDFJ3_DEPLOYED_AT:-}" node -e '
const fs=require("fs");const E=process.env;const F=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));
const rd=(f)=>{try{return JSON.parse(fs.readFileSync(f,"utf8"))}catch{return null}};
const out=(s,m)=>console.log(s+"  "+m);const words=(s)=>String(s||"").split(/\s+/).filter(Boolean);
const now=Date.now(),DAY=86400000;const fresh=now-Date.parse(F.readOn)<=7*DAY;
const dep=Date.parse(E.VDFJ3_DEPLOYED_AT||"");const due=Number.isFinite(dep)&&now-dep>2*DAY;
if(!Number.isFinite(dep))out("FAIL","FJ3-x VDFJ3_DEPLOYED_AT is unset: FJ3-2 can only print INFO without it; set it to the paste time (ISO) and run again");
const st=rd("/tmp/vd_fj3_status.json");
if(!st||typeof st.catalogSize!=="number")out("FAIL","FJ3-1 status unreadable: "+JSON.stringify(st).slice(0,160));
else out(st.catalogSize>=F.catalogue.after&&st.orphanPruneBlocked!==true?"PASS":"FAIL","FJ3-1 catalogSize "+st.catalogSize+" (at least "+F.catalogue.after+", the catalogue .125 shipped), orphanPruneBlocked "+st.orphanPruneBlocked);
const SERVE=words(E.VDFJ3_SERVE);const want=new Map();
for(const a of F.appended)want.set(a.key,a);for(const r of F.repointed)want.set(r.to,r);
let badApply=[],checked=0,passN=0,quiet=0;
SERVE.forEach((k,i)=>{const li=rd("/tmp/vd_fj3_b_"+(i+1)+".json");const w=want.get(k);
  if(!w){out("FAIL","FJ3-2 "+k+" is not in the fixture");return;}
  if(!li||!Array.isArray(li.jobs)){out("FAIL","FJ3-2 "+k+" list unreadable: "+JSON.stringify(li).slice(0,140));return;}
  const n=typeof li.total==="number"?li.total:li.jobs.length;
  if(!n){const had=w.inWindow===null?w.total:w.inWindow;if(had===0){quiet++;return;}out(due&&had>0?"FAIL":"INFO","FJ3-2 "+k+" serves no row"+(due?" 48 h after the deploy, while the vendor had "+had+": a wrong token, vendor or name":" yet: the bootstrap lane has not read it; run again in an hour"));return;}
  const other=li.jobs.filter((j)=>j.company!==w.name);
  let ok,said;
  if(w.inWindow===null){ok=n<=Math.ceil(w.total*1.35)+3;said=n+" served, the undated list held "+w.total;}
  else{const tol=Math.max(3,Math.ceil(0.35*w.inWindow));ok=Math.abs(n-w.inWindow)<=tol;said=n+" served, the vendor had "+w.inWindow+" in the window ("+F.readOn+", tolerance "+tol+")";}
  const s=other.length?"FAIL":ok?"PASS":fresh?"FAIL":"INFO";if(s==="PASS")passN++;
  if(s!=="PASS")out(s,"FJ3-2 "+k+" "+said+(other.length?"; "+other.length+" row(s) under "+JSON.stringify(other[0].company)+", not "+JSON.stringify(w.name):"")+(!ok&&!fresh?" (the fixture is over 7 days old, so a miss is a record)":""));
  const hosts=new Set(w.applyHosts||[]);const src=k.slice(0,k.indexOf(":"));
  const VH={greenhouse:/^(job-boards|boards)(\.eu)?\.greenhouse\.io$/,ashby:/^jobs\.ashbyhq\.com$/,lever:/^jobs(\.eu)?\.lever\.co$/,jazzhr:/\.applytojob\.com$/,bamboohr:/\.bamboohr\.com$/}[src];
  for(const j of li.jobs){checked++;let u;try{u=new URL(j.applyUrl)}catch{badApply.push(k+" "+JSON.stringify(j.applyUrl));continue}
    if(u.protocol!=="https:"||!(hosts.has(u.hostname)||(VH&&VH.test(u.hostname))))badApply.push(k+" "+u.href.slice(0,90));}
});
out("INFO","FJ3-2 "+passN+" of "+SERVE.length+" boards matched their vendor; "+quiet+" had no role in the window at the read and serve none yet (each other board has its own line above)");
if(!checked)out("INFO","FJ3-3 no served row of the new or moved boards to check yet");
else out(badApply.length?"FAIL":"PASS","FJ3-3 "+(checked-badApply.length)+" of "+checked+" apply links are https on their vendor\x27s host or a host the read saw for their board"+(badApply.length?"; e.g. "+badApply.slice(0,3).join(" | "):""));
' "$VDFJ3_FX"
fi
