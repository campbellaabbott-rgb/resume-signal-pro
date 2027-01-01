# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz-freejobs0101r14. FREE JOBS SEARCH R14: THE NON-TECH TAIL OF THE H-1B LCA / PERM
# FILERS' OWN BOARDS JOIN ON CLEARED VENDORS (feat/0101-free-jobs-search-r14; owner 2026-12-30: add every board readable
# without permission). Thirty-one z's: it sorts after 99zzzzzzzzzzzzzzzzzzzzzzzzzzzzzz-freejobs0101r13.sh. The boards,
# counts, names and apply hosts are read from src/test/fixtures/board-1230-free-jobs-search-r14.json (a checkout
# without it FAILs FJ14-2..FJ14-3 as unjudgeable).
#
# THE CLAIMS, one line each:
#   FJ14-0  job-board serves 2026-09-09.139 or later. Until it does, every line below prints INFO and no further call
#           is made;
#   FJ14-1  its catalogue holds at least the boards .139 ships (45,585) and the orphan prune is not blocked;
#   FJ14-x  VDFJ14_DEPLOYED_AT (the paste time, ISO) is set: without it the 48 h deadline below cannot fire;
#   FJ14-2  per added board (117), by its own vendor: the open rows served are at least what the vendor itself had
#           in the 30-day window at the fixture's read (less 3 or 35%) and at most its open total (+3 or 35%), each
#           under the fixture's name. The upper bound is the open total, not the 30-day count, so a board window widened
#           by the 90-day programme does not FAIL a board for serving its older rows. JazzHR and BambooHR lists are
#           undated, so there the served count must be no more than the vendor's open total (+35%, +3). No row at all
#           is INFO until 48 h after VDFJ14_DEPLOYED_AT, then a FAIL (a board whose window was empty at the read is
#           counted, not judged). Seven days after the fixture's read a miss is INFO;
#   FJ14-3  every served row of those boards carries an https apply link on its vendor's own host, or on a host the
#           fixture's read saw for that board; never a sandbox or staging host;
#   FJ14-4  on .139 exactly, status's catalogDigest (sha256 of JSON.stringify(JOB_SOURCES), 16 hex) is .139's: the
#           deployed bundle decodes the 45,585 boards byte for byte (a later build may move the catalogue: INFO);
#   FJ14-5  layoff-filings serves 2027-01-01.4 or later (the copy with the same 117 appends); older is INFO until the
#           owner deploys it.
# .139 repoints nothing, so there is no old-twin line; no shared module moved, so public-api and agent-mcp are not judged.
#
# READ-ONLY. Two OPTIONS preflights, two status reads, one list read per board (117). No refresh, no write; every
# job-board call sends x-rb-budget: probe.
echo "== 99zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz. 2027-01-01: free jobs search R14, the non-tech LCA / PERM filers' boards serve =="

VDFJ14_FX="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/src/test/fixtures/board-1230-free-jobs-search-r14.json"
VDFJ14_BUILD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/job-board" -H "x-rb-budget: probe" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if ! build_ge job-board "${VDFJ14_BUILD:-none}" 2026-09-09 139; then
  echo "INFO  FJ14-0 job-board ${VDFJ14_BUILD:-none}: this lane needs job-board.2026-09-09.139 or later"
  echo "INFO  FJ14-1..FJ14-4 wait for job-board.2026-09-09.139 (no list call is made before it)"
elif [ ! -f "$VDFJ14_FX" ]; then
  echo "PASS  FJ14-0 job-board $VDFJ14_BUILD: this lane is serving"
  echo "FAIL  FJ14-2..FJ14-3 unjudgeable: $VDFJ14_FX is not in this checkout"
else
  echo "PASS  FJ14-0 job-board $VDFJ14_BUILD: this lane is serving"
  rm -f /tmp/vd_fj14_*
  J '{"action":"status"}' > /tmp/vd_fj14_status.json
  VDFJ14_SERVE=$(node -e 'const f=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log([...f.appended.map((a)=>a.key),...f.repointed.map((r)=>r.to)].join("\n"))' "$VDFJ14_FX")
  VDFJ14_I=0
  # one key a line: an Ashby token may hold a space (ashby:Karman Industries)
  while IFS= read -r VDFJ14_K; do
    [ -n "$VDFJ14_K" ] || continue
    VDFJ14_I=$((VDFJ14_I + 1))
    J "{\"action\":\"list\",\"companies\":[\"${VDFJ14_K#*:}\"],\"vendor\":[\"${VDFJ14_K%%:*}\"],\"groupSimilar\":false,\"includeFacets\":false,\"limit\":50}" > "/tmp/vd_fj14_b_$VDFJ14_I.json"
  done <<< "$VDFJ14_SERVE"
  VDFJ14_SERVE="$VDFJ14_SERVE" VDFJ14_DEPLOYED_AT="${VDFJ14_DEPLOYED_AT:-}" node -e '
const fs=require("fs");const E=process.env;const F=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));
const rd=(f)=>{try{return JSON.parse(fs.readFileSync(f,"utf8"))}catch{return null}};
const out=(s,m)=>console.log(s+"  "+m);const words=(s)=>String(s||"").split("\n").filter(Boolean);
const now=Date.now(),DAY=86400000;const fresh=now-Date.parse(F.readOn)<=7*DAY;
const dep=Date.parse(E.VDFJ14_DEPLOYED_AT||"");const due=Number.isFinite(dep)&&now-dep>2*DAY;
if(!Number.isFinite(dep))out("FAIL","FJ14-x VDFJ14_DEPLOYED_AT is unset: FJ14-2 can only print INFO without it; set it to the paste time (ISO) and run again");
const st=rd("/tmp/vd_fj14_status.json");
if(!st||typeof st.catalogSize!=="number")out("FAIL","FJ14-1 status unreadable: "+JSON.stringify(st).slice(0,160));
else out(st.catalogSize>=F.catalogue.after&&st.orphanPruneBlocked!==true?"PASS":"FAIL","FJ14-1 catalogSize "+st.catalogSize+" (at least "+F.catalogue.after+", the catalogue .139 ships), orphanPruneBlocked "+st.orphanPruneBlocked);
const SERVE=words(E.VDFJ14_SERVE);const want=new Map();
for(const a of F.appended)want.set(a.key,a);for(const r of F.repointed)want.set(r.to,r);
let badApply=[],checked=0,passN=0,quiet=0;
SERVE.forEach((k,i)=>{const li=rd("/tmp/vd_fj14_b_"+(i+1)+".json");const w=want.get(k);
  if(!w){out("FAIL","FJ14-2 "+k+" is not in the fixture");return;}
  if(!li||!Array.isArray(li.jobs)){out("FAIL","FJ14-2 "+k+" list unreadable: "+JSON.stringify(li).slice(0,140));return;}
  const n=typeof li.total==="number"?li.total:li.jobs.length;
  if(!n){const had=w.inWindow===null?w.total:w.inWindow;if(had===0){quiet++;return;}out(due&&had>0?"FAIL":"INFO","FJ14-2 "+k+" serves no row"+(due?" 48 h after the deploy, while the vendor had "+had+": a wrong token, vendor or name":" yet: the bootstrap lane has not read it; run again in an hour"));return;}
  const other=li.jobs.filter((j)=>j.company!==w.name);
  let ok,said;
  if(w.inWindow===null){ok=n<=Math.ceil(w.total*1.35)+3;said=n+" served, the undated list held "+w.total;}
  else{const tol=Math.max(3,Math.ceil(0.35*w.inWindow));const cap=w.more===true?Infinity:Math.max(w.total+3,Math.ceil(1.35*w.total));ok=n>=w.inWindow-tol&&n<=cap;said=n+" served, the vendor had "+w.inWindow+" in the 30-day window and "+w.total+" open"+(w.more?" on its first page of 100":"")+" ("+F.readOn+"; at least "+Math.max(0,w.inWindow-tol)+(cap===Infinity?"":", at most "+cap)+")";}
  const s=other.length?"FAIL":ok?"PASS":fresh?"FAIL":"INFO";if(s==="PASS")passN++;
  if(s!=="PASS")out(s,"FJ14-2 "+k+" "+said+(other.length?"; "+other.length+" row(s) under "+JSON.stringify(other[0].company)+", not "+JSON.stringify(w.name):"")+(!ok&&!fresh?" (the fixture is over 7 days old, so a miss is a record)":""));
  const hosts=new Set(w.applyHosts||[]);const src=k.slice(0,k.indexOf(":"));
  const VH={greenhouse:/^(job-boards|boards)(\.eu)?\.greenhouse\.io$/,ashby:/^jobs\.ashbyhq\.com$/,lever:/^jobs(\.eu)?\.lever\.co$/,teamtailor:/\.teamtailor\.com$/,personio:/\.jobs\.personio\.(de|com)$/,recruitee:/\.recruitee\.com$/,jazzhr:/\.applytojob\.com$/,bamboohr:/\.bamboohr\.com$/}[src];if(w.host)hosts.add(w.host);
  for(const j of li.jobs){checked++;let u;try{u=new URL(j.applyUrl)}catch{badApply.push(k+" "+JSON.stringify(j.applyUrl));continue}
    if(u.protocol!=="https:"||/sandbox|staging|hs-sites\.com/.test(u.hostname)||!(hosts.has(u.hostname)||(VH&&VH.test(u.hostname))))badApply.push(k+" "+u.href.slice(0,90));}
});
out("INFO","FJ14-2 "+passN+" of "+SERVE.length+" boards matched their vendor; "+quiet+" had no role in the window at the read and serve none yet (each other board has its own line above)");
if(!checked)out("INFO","FJ14-3 no served row of the new or moved boards to check yet");
else out(badApply.length?"FAIL":"PASS","FJ14-3 "+(checked-badApply.length)+" of "+checked+" apply links are https on their vendor\x27s host or a host the read saw for their board"+(badApply.length?"; e.g. "+badApply.slice(0,3).join(" | "):""));
' "$VDFJ14_FX"
fi
# sha256 of JSON.stringify(JOB_SOURCES) on .139 (bcbc2d5e...43b0b000, computed under Deno).
VDFJ14_DIGEST=bcbc2d5eeb1f451d
if build_ge job-board "${VDFJ14_BUILD:-none}" 2026-09-09 139; then
  rm -f /tmp/vd_fj14_digest.json
  J '{"action":"status"}' > /tmp/vd_fj14_digest.json
  VDFJ14_DIGEST=$VDFJ14_DIGEST node -e '
const fs=require("fs");const out=(s,m)=>console.log(s+"  "+m);let st=null;try{st=JSON.parse(fs.readFileSync("/tmp/vd_fj14_digest.json","utf8"))}catch{}
const want=process.env.VDFJ14_DIGEST;
if(!st||typeof st.version!=="string")out("FAIL","FJ14-4 status unreadable, so the catalogue digest cannot be read");
else if(!/^2026-09-09\.(139|1[4-9][0-9]|[2-9][0-9]{2}|[0-9]{4,})$/.test(st.version))out("INFO","FJ14-4 this status read was answered by "+st.version+" (an isolate still on the old build): run again");
else if(st.version!=="2026-09-09.139")out("INFO","FJ14-4 catalogDigest "+JSON.stringify(st.catalogDigest??null)+": a build after .139 may move the catalogue, so the digest is not judged here");
else out(st.catalogDigest===want?"PASS":"FAIL","FJ14-4 catalogDigest "+JSON.stringify(st.catalogDigest??null)+(st.catalogDigest===want?" is .139\x27s: the bundle decodes the same 45,585 boards":" is not .139\x27s "+want+": the deployed bundle decoded a different catalogue (or status degraded)"));
'
else
  echo "INFO  FJ14-4 waits for job-board.2026-09-09.139 (no status call is made before it)"
fi
VDFJ14_LF=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/layoff-filings" -H "apikey: $K" -H "Authorization: Bearer $K" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if build_ge layoff-filings "${VDFJ14_LF:-none}" 2027-01-01 4; then echo "PASS  FJ14-5 layoff-filings $VDFJ14_LF: the catalogue copy carries .139's appends (2027-01-01.4 or later)"
else echo "INFO  FJ14-5 layoff-filings ${VDFJ14_LF:-none}: the copy with .139's appends ships as layoff-filings.2027-01-01.4"; fi
