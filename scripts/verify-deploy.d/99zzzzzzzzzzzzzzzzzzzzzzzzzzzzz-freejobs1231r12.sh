# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzzzzzzzzzzzzzzzzz-freejobs1231r12. FREE JOBS SEARCH R12: THE REST OF THE H-1B LCA / PERM FILERS' OWN
# BOARDS JOIN ON CLEARED VENDORS (feat/1231-free-jobs-search-r12; owner 2026-12-30: add every board readable without
# permission). Twenty-nine z's: it sorts after 99zzzzzzzzzzzzzzzzzzzzzzzzzzzz-freejobs1231r11.sh. The boards, counts,
# names and apply hosts are read from src/test/fixtures/board-1230-free-jobs-search-r12.json (a checkout without it
# FAILs FJ12-2..FJ12-3 as unjudgeable).
#
# THE CLAIMS, one line each:
#   FJ12-0  job-board serves 2026-09-09.137 or later (first stamped .133, re-stamped on top of .135 and .136). Until
#           it does, every line below prints INFO and no further call is made;
#   FJ12-1  its catalogue holds at least the boards .137 ships (45,399) and the orphan prune is not blocked;
#   FJ12-x  VDFJ12_DEPLOYED_AT (the paste time, ISO) is set: without it the 48 h deadline below cannot fire;
#   FJ12-2  per added board (204), by its own vendor: the open rows served are about what the vendor itself had in the
#           30-day window at the fixture's read (within 3 or 35%), each under the fixture's name. JazzHR and BambooHR
#           lists are undated, so there the served count must be no more than the vendor's open total (+35%, +3). No
#           row at all is INFO until 48 h after VDFJ12_DEPLOYED_AT, then a FAIL (a board whose window was empty at the
#           read is counted, not judged). Seven days after the fixture's read a miss is INFO;
#   FJ12-3  every served row of those boards carries an https apply link on its vendor's own host (Greenhouse's EU
#           host included: NcodiN is an eu~ board), or on a host the fixture's read saw for that board, never a
#           sandbox or staging host;
#   FJ12-4  on .137 exactly, status's catalogDigest (sha256 of JSON.stringify(JOB_SOURCES), 16 hex) is .137's: the
#           deployed bundle decodes the 45,399 boards byte for byte (a later build may move the catalogue: INFO);
#   FJ12-5  layoff-filings serves 2027-01-01.2 or later (the copy with the same 204 appends); older is INFO until the
#           owner deploys it.
# .137 repoints nothing, so there is no old-twin line.
#
# READ-ONLY. Two OPTIONS preflights, two status reads, one list read per board (204). No refresh, no write; every
# job-board call sends x-rb-budget: probe.
echo "== 99zzzzzzzzzzzzzzzzzzzzzzzzzzzzz. 2027-01-01: free jobs search R12, the rest of the LCA / PERM filers' boards serve =="

VDFJ12_FX="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/src/test/fixtures/board-1230-free-jobs-search-r12.json"
VDFJ12_BUILD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/job-board" -H "x-rb-budget: probe" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if ! build_ge job-board "${VDFJ12_BUILD:-none}" 2026-09-09 137; then
  echo "INFO  FJ12-0 job-board ${VDFJ12_BUILD:-none}: this lane needs job-board.2026-09-09.137 or later"
  echo "INFO  FJ12-1..FJ12-4 wait for job-board.2026-09-09.137 (no list call is made before it)"
elif [ ! -f "$VDFJ12_FX" ]; then
  echo "PASS  FJ12-0 job-board $VDFJ12_BUILD: this lane is serving"
  echo "FAIL  FJ12-2..FJ12-3 unjudgeable: $VDFJ12_FX is not in this checkout"
else
  echo "PASS  FJ12-0 job-board $VDFJ12_BUILD: this lane is serving"
  rm -f /tmp/vd_fj12_*
  J '{"action":"status"}' > /tmp/vd_fj12_status.json
  VDFJ12_SERVE=$(node -e 'const f=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log([...f.appended.map((a)=>a.key),...f.repointed.map((r)=>r.to)].join(" "))' "$VDFJ12_FX")
  VDFJ12_I=0
  for VDFJ12_K in $VDFJ12_SERVE; do
    VDFJ12_I=$((VDFJ12_I + 1))
    J "{\"action\":\"list\",\"companies\":[\"${VDFJ12_K#*:}\"],\"vendor\":[\"${VDFJ12_K%%:*}\"],\"groupSimilar\":false,\"includeFacets\":false,\"limit\":50}" > "/tmp/vd_fj12_b_$VDFJ12_I.json"
  done
  VDFJ12_SERVE="$VDFJ12_SERVE" VDFJ12_DEPLOYED_AT="${VDFJ12_DEPLOYED_AT:-}" node -e '
const fs=require("fs");const E=process.env;const F=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));
const rd=(f)=>{try{return JSON.parse(fs.readFileSync(f,"utf8"))}catch{return null}};
const out=(s,m)=>console.log(s+"  "+m);const words=(s)=>String(s||"").split(/\s+/).filter(Boolean);
const now=Date.now(),DAY=86400000;const fresh=now-Date.parse(F.readOn)<=7*DAY;
const dep=Date.parse(E.VDFJ12_DEPLOYED_AT||"");const due=Number.isFinite(dep)&&now-dep>2*DAY;
if(!Number.isFinite(dep))out("FAIL","FJ12-x VDFJ12_DEPLOYED_AT is unset: FJ12-2 can only print INFO without it; set it to the paste time (ISO) and run again");
const st=rd("/tmp/vd_fj12_status.json");
if(!st||typeof st.catalogSize!=="number")out("FAIL","FJ12-1 status unreadable: "+JSON.stringify(st).slice(0,160));
else out(st.catalogSize>=F.catalogue.after&&st.orphanPruneBlocked!==true?"PASS":"FAIL","FJ12-1 catalogSize "+st.catalogSize+" (at least "+F.catalogue.after+", the catalogue .137 ships), orphanPruneBlocked "+st.orphanPruneBlocked);
const SERVE=words(E.VDFJ12_SERVE);const want=new Map();
for(const a of F.appended)want.set(a.key,a);for(const r of F.repointed)want.set(r.to,r);
let badApply=[],checked=0,passN=0,quiet=0;
SERVE.forEach((k,i)=>{const li=rd("/tmp/vd_fj12_b_"+(i+1)+".json");const w=want.get(k);
  if(!w){out("FAIL","FJ12-2 "+k+" is not in the fixture");return;}
  if(!li||!Array.isArray(li.jobs)){out("FAIL","FJ12-2 "+k+" list unreadable: "+JSON.stringify(li).slice(0,140));return;}
  const n=typeof li.total==="number"?li.total:li.jobs.length;
  if(!n){const had=w.inWindow===null?w.total:w.inWindow;if(had===0){quiet++;return;}out(due&&had>0?"FAIL":"INFO","FJ12-2 "+k+" serves no row"+(due?" 48 h after the deploy, while the vendor had "+had+": a wrong token, vendor or name":" yet: the bootstrap lane has not read it; run again in an hour"));return;}
  const other=li.jobs.filter((j)=>j.company!==w.name);
  let ok,said;
  if(w.inWindow===null){ok=n<=Math.ceil(w.total*1.35)+3;said=n+" served, the undated list held "+w.total;}
  else{const tol=Math.max(3,Math.ceil(0.35*w.inWindow));ok=Math.abs(n-w.inWindow)<=tol;said=n+" served, the vendor had "+w.inWindow+" in the window ("+F.readOn+", tolerance "+tol+")";}
  const s=other.length?"FAIL":ok?"PASS":fresh?"FAIL":"INFO";if(s==="PASS")passN++;
  if(s!=="PASS")out(s,"FJ12-2 "+k+" "+said+(other.length?"; "+other.length+" row(s) under "+JSON.stringify(other[0].company)+", not "+JSON.stringify(w.name):"")+(!ok&&!fresh?" (the fixture is over 7 days old, so a miss is a record)":""));
  const hosts=new Set(w.applyHosts||[]);const src=k.slice(0,k.indexOf(":"));
  const VH={greenhouse:/^(job-boards|boards)(\.eu)?\.greenhouse\.io$/,ashby:/^jobs\.ashbyhq\.com$/,lever:/^jobs(\.eu)?\.lever\.co$/,jazzhr:/\.applytojob\.com$/,bamboohr:/\.bamboohr\.com$/}[src];
  for(const j of li.jobs){checked++;let u;try{u=new URL(j.applyUrl)}catch{badApply.push(k+" "+JSON.stringify(j.applyUrl));continue}
    if(u.protocol!=="https:"||/sandbox|staging|hs-sites\.com/.test(u.hostname)||!(hosts.has(u.hostname)||(VH&&VH.test(u.hostname))))badApply.push(k+" "+u.href.slice(0,90));}
});
out("INFO","FJ12-2 "+passN+" of "+SERVE.length+" boards matched their vendor; "+quiet+" had no role in the window at the read and serve none yet (each other board has its own line above)");
if(!checked)out("INFO","FJ12-3 no served row of the new or moved boards to check yet");
else out(badApply.length?"FAIL":"PASS","FJ12-3 "+(checked-badApply.length)+" of "+checked+" apply links are https on their vendor\x27s host or a host the read saw for their board"+(badApply.length?"; e.g. "+badApply.slice(0,3).join(" | "):""));
' "$VDFJ12_FX"
fi
# sha256 of JSON.stringify(JOB_SOURCES) on .137, recomputed after the respell: the same boards decode to the same string,
# so it equals .133's (fe531881...9f98f97).
VDFJ12_DIGEST=fe531881af3a053a
if build_ge job-board "${VDFJ12_BUILD:-none}" 2026-09-09 137; then
  rm -f /tmp/vd_fj12_digest.json
  J '{"action":"status"}' > /tmp/vd_fj12_digest.json
  VDFJ12_DIGEST=$VDFJ12_DIGEST node -e '
const fs=require("fs");const out=(s,m)=>console.log(s+"  "+m);let st=null;try{st=JSON.parse(fs.readFileSync("/tmp/vd_fj12_digest.json","utf8"))}catch{}
const want=process.env.VDFJ12_DIGEST;
if(!st||typeof st.version!=="string")out("FAIL","FJ12-4 status unreadable, so the catalogue digest cannot be read");
else if(!/^2026-09-09\.(13[7-9]|1[4-9][0-9]|[2-9][0-9]{2}|[0-9]{4,})$/.test(st.version))out("INFO","FJ12-4 this status read was answered by "+st.version+" (an isolate still on the old build): run again");
else if(st.version!=="2026-09-09.137")out("INFO","FJ12-4 catalogDigest "+JSON.stringify(st.catalogDigest??null)+": a build after .137 may move the catalogue, so the digest is not judged here");
else out(st.catalogDigest===want?"PASS":"FAIL","FJ12-4 catalogDigest "+JSON.stringify(st.catalogDigest??null)+(st.catalogDigest===want?" is .137\x27s: the bundle decodes the same 45,399 boards":" is not .137\x27s "+want+": the deployed bundle decoded a different catalogue (or status degraded)"));
'
else
  echo "INFO  FJ12-4 waits for job-board.2026-09-09.137 (no status call is made before it)"
fi
VDFJ12_LF=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/layoff-filings" -H "apikey: $K" -H "Authorization: Bearer $K" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if build_ge layoff-filings "${VDFJ12_LF:-none}" 2027-01-01 2; then echo "PASS  FJ12-5 layoff-filings $VDFJ12_LF: the catalogue copy carries .137's appends (2027-01-01.2 or later)"
else echo "INFO  FJ12-5 layoff-filings ${VDFJ12_LF:-none}: the copy with .137's appends ships as layoff-filings.2027-01-01.2"; fi
