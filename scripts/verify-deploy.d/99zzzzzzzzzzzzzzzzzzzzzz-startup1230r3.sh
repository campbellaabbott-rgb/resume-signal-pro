# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzzzzzzzzzz-startup1230r3. STARTUP + CORPORATE R3: THE OPEN-REGISTER BOARDS JOIN ON CLEARED VENDORS, ONE FOLLOWS
# ITS EMPLOYER (feat/1230-startup-corporate-r3; owner 2026-12-30: "We need to add more startup and corporate jobs").
# Twenty-two z's: it sorts after 99zzzzzzzzzzzzzzzzzzzzz-startup1230.sh. The boards, counts, names and apply hosts are read
# from src/test/fixtures/board-1230-startup-corporate-r3.json (a checkout without it FAILs SC3-2..SC3-4 as unjudgeable).
#
# THE CLAIMS, one line each:
#   SC3-0  job-board serves 2026-09-09.124 or later. Until it does, every line below prints INFO and no further call
#          is made;
#   SC3-1  its catalogue holds at least the boards .124 shipped and the orphan prune is not blocked;
#   SC3-x  VDSC3_DEPLOYED_AT (the paste time, ISO) is set: without it the 48 h deadlines below cannot fire;
#   SC3-2  per added or repointed board, by its own vendor: the open rows served are about what the vendor itself had
#          in the 30-day window at the fixture's read (within 3 or 35%), each under the fixture's name. JazzHR and
#          BambooHR lists are undated, so there the served count must be at least 1 and no more than the vendor's open
#          total (+35%, +3). No row at all is INFO until 48 h after VDSC3_DEPLOYED_AT, then a FAIL (a board whose
#          window was empty at the read is counted, not judged: it serves nothing until it posts). Seven days after the fixture's read a miss is INFO;
#   SC3-3  every served row of those boards carries an https apply link on its vendor's own host, or on a host the
#          fixture's read saw for that board (for Greenhouse, the employer's own careers host the feed links);
#   SC3-4  the repoint's old vendor twin (lever:getsquire; Weave was NOT repointed, so greenhouse:weave keeps
#          serving) serves 0 open rows. Before
#          VDSC3_DEPLOYED_AT + 48 h (or with it unset) a row left is INFO: the twin prune runs at a pass end.
#
# READ-ONLY. One OPTIONS preflight, one status read, one list read per board (countOnly for the retired twins). No
# refresh, no write; every job-board call sends x-rb-budget: probe.
echo "== 99zzzzzzzzzzzzzzzzzzzzzz. 2026-12-30: startup + corporate R3, the open-register boards serve, the moved one's old twin is gone =="

VDSC3_FX="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/src/test/fixtures/board-1230-startup-corporate-r3.json"
VDSC3_BUILD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/job-board" -H "x-rb-budget: probe" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if ! build_ge job-board "${VDSC3_BUILD:-none}" 2026-09-09 124; then
  echo "INFO  SC3-0 job-board ${VDSC3_BUILD:-none}: this lane needs job-board.2026-09-09.124 or later"
  echo "INFO  SC3-1..SC3-4 wait for job-board.2026-09-09.124 (no list call is made before it)"
elif [ ! -f "$VDSC3_FX" ]; then
  echo "PASS  SC3-0 job-board $VDSC3_BUILD: this lane is serving"
  echo "FAIL  SC3-2..SC3-4 unjudgeable: $VDSC3_FX is not in this checkout"
else
  echo "PASS  SC3-0 job-board $VDSC3_BUILD: this lane is serving"
  rm -f /tmp/vd_sc3_*
  J '{"action":"status"}' > /tmp/vd_sc3_status.json
  VDSC3_SERVE=$(node -e 'const f=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log([...f.appended.map((a)=>a.key),...f.repointed.map((r)=>r.to)].join(" "))' "$VDSC3_FX")
  VDSC3_TWINS=$(node -e 'const f=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log(f.repointed.filter((r)=>r.twinKey).map((r)=>r.from).join(" "))' "$VDSC3_FX")
  VDSC3_I=0
  for VDSC3_K in $VDSC3_SERVE; do
    VDSC3_I=$((VDSC3_I + 1))
    J "{\"action\":\"list\",\"companies\":[\"${VDSC3_K#*:}\"],\"vendor\":[\"${VDSC3_K%%:*}\"],\"groupSimilar\":false,\"includeFacets\":false,\"limit\":50}" > "/tmp/vd_sc3_b_$VDSC3_I.json"
  done
  VDSC3_I=0
  for VDSC3_K in $VDSC3_TWINS; do
    VDSC3_I=$((VDSC3_I + 1))
    J "{\"action\":\"list\",\"companies\":[\"${VDSC3_K#*:}\"],\"vendor\":[\"${VDSC3_K%%:*}\"],\"countOnly\":true}" > "/tmp/vd_sc3_t_$VDSC3_I.json"
  done
  VDSC3_SERVE="$VDSC3_SERVE" VDSC3_TWINS="$VDSC3_TWINS" VDSC3_DEPLOYED_AT="${VDSC3_DEPLOYED_AT:-}" node -e '
const fs=require("fs");const E=process.env;const F=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));
const rd=(f)=>{try{return JSON.parse(fs.readFileSync(f,"utf8"))}catch{return null}};
const out=(s,m)=>console.log(s+"  "+m);const words=(s)=>String(s||"").split(/\s+/).filter(Boolean);
const now=Date.now(),DAY=86400000;const fresh=now-Date.parse(F.readOn)<=7*DAY;
const dep=Date.parse(E.VDSC3_DEPLOYED_AT||"");const due=Number.isFinite(dep)&&now-dep>2*DAY;
if(!Number.isFinite(dep))out("FAIL","SC3-x VDSC3_DEPLOYED_AT is unset: SC3-2 and SC3-4 can only print INFO without it; set it to the paste time (ISO) and run again");
const st=rd("/tmp/vd_sc3_status.json");
if(!st||typeof st.catalogSize!=="number")out("FAIL","SC3-1 status unreadable: "+JSON.stringify(st).slice(0,160));
else out(st.catalogSize>=F.catalogue.after&&st.orphanPruneBlocked!==true?"PASS":"FAIL","SC3-1 catalogSize "+st.catalogSize+" (at least "+F.catalogue.after+", the catalogue .124 shipped), orphanPruneBlocked "+st.orphanPruneBlocked);
const SERVE=words(E.VDSC3_SERVE);const want=new Map();
for(const a of F.appended)want.set(a.key,a);for(const r of F.repointed)want.set(r.to,r);
let badApply=[],checked=0,passN=0,quiet=0;
SERVE.forEach((k,i)=>{const li=rd("/tmp/vd_sc3_b_"+(i+1)+".json");const w=want.get(k);
  if(!w){out("FAIL","SC3-2 "+k+" is not in the fixture");return;}
  if(!li||!Array.isArray(li.jobs)){out("FAIL","SC3-2 "+k+" list unreadable: "+JSON.stringify(li).slice(0,140));return;}
  const n=typeof li.total==="number"?li.total:li.jobs.length;
  if(!n){const had=w.inWindow===null?w.total:w.inWindow;if(had===0){quiet++;return;}out(due&&had>0?"FAIL":"INFO","SC3-2 "+k+" serves no row"+(due?" 48 h after the deploy, while the vendor had "+had+": a wrong token, vendor or name":" yet: the bootstrap lane has not read it; run again in an hour"));return;}
  const other=li.jobs.filter((j)=>j.company!==w.name);
  let ok,said;
  if(w.inWindow===null){ok=n<=Math.ceil(w.total*1.35)+3;said=n+" served, the undated list held "+w.total;}
  else{const tol=Math.max(3,Math.ceil(0.35*w.inWindow));ok=Math.abs(n-w.inWindow)<=tol;said=n+" served, the vendor had "+w.inWindow+" in the window ("+F.readOn+", tolerance "+tol+")";}
  const s=other.length?"FAIL":ok?"PASS":fresh?"FAIL":"INFO";if(s==="PASS")passN++;
  if(s!=="PASS")out(s,"SC3-2 "+k+" "+said+(other.length?"; "+other.length+" row(s) under "+JSON.stringify(other[0].company)+", not "+JSON.stringify(w.name):"")+(!ok&&!fresh?" (the fixture is over 7 days old, so a miss is a record)":""));
  const hosts=new Set(w.applyHosts||[]);const src=k.slice(0,k.indexOf(":"));
  const VH={greenhouse:/^(job-boards|boards)(\.eu)?\.greenhouse\.io$/,ashby:/^jobs\.ashbyhq\.com$/,lever:/^jobs(\.eu)?\.lever\.co$/,jazzhr:/\.applytojob\.com$/,bamboohr:/\.bamboohr\.com$/}[src];
  for(const j of li.jobs){checked++;let u;try{u=new URL(j.applyUrl)}catch{badApply.push(k+" "+JSON.stringify(j.applyUrl));continue}
    if(u.protocol!=="https:"||!(hosts.has(u.hostname)||(VH&&VH.test(u.hostname))))badApply.push(k+" "+u.href.slice(0,90));}
});
out("INFO","SC3-2 "+passN+" of "+SERVE.length+" boards matched their vendor; "+quiet+" had no role in the window at the read and serve none yet (each other board has its own line above)");
if(!checked)out("INFO","SC3-3 no served row of the new or moved boards to check yet");
else out(badApply.length?"FAIL":"PASS","SC3-3 "+(checked-badApply.length)+" of "+checked+" apply links are https on their vendor\x27s host or a host the read saw for their board"+(badApply.length?"; e.g. "+badApply.slice(0,3).join(" | "):""));
const left=[];
words(E.VDSC3_TWINS).forEach((k,i)=>{const t=rd("/tmp/vd_sc3_t_"+(i+1)+".json");
  if(!t||typeof t.total!=="number")left.push(k+" unreadable");else if(t.total>0)left.push(k+" "+t.total);});
const nT=words(E.VDSC3_TWINS).length;
if(!left.length)out("PASS","SC3-4 the "+nT+" old vendor twins serve 0 open rows");
else out(due?"FAIL":"INFO","SC3-4 "+left.length+" old vendor twin(s) still serve: "+left.join(", ")+(due?" 48 h after the deploy (did the pass end skip the twin prune?)":" (judged 48 h after VDSC3_DEPLOYED_AT"+(Number.isFinite(dep)?"":", which is unset")+")"));
' "$VDSC3_FX"
fi
