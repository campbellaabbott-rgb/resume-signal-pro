# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzzzzzzzzz-startup1230. STARTUP + CORPORATE R2: 19 BOARDS JOIN, 5 FOLLOW THEIR EMPLOYER, 11 DEAD ONES LEAVE
# (feat/1230-startup-corporate-r2; owner 2026-12-30: "We need to add more startup and corporate jobs"). Twenty-one z's:
# it sorts after 99zzzzzzzzzzzzzzzzzzzz-freejobs1230.sh. The boards, counts and names are read from
# src/test/fixtures/board-1230-startup-corporate.json (a checkout without it FAILs SC2-2..SC2-5 as unjudgeable).
#
# THE CLAIMS, one line each:
#   SC2-0  job-board serves 2026-09-09.123 or later. Until it does, every line below prints INFO and no
#          further call is made;
#   SC2-1  its catalogue holds at least the boards .123 shipped (44,636) and the orphan prune is not blocked;
#   SC2-x  VDSC2_DEPLOYED_AT (the paste time, ISO) is set: without it the 48 h deadlines below cannot fire;
#   SC2-2  per added or repointed board, by its own vendor: the open rows served are about what the vendor itself
#          had in the 30-day window at the fixture's read (within 3 or 35%), each under the fixture's name. Pinpoint
#          and JazzHR lists are undated, so there the served count must be at least 1 and no more than the vendor's
#          open total (+35%). No row at all is INFO until 48 h after VDSC2_DEPLOYED_AT, then a FAIL. Seven days
#          after the fixture's read the counts have moved by themselves, so a miss is INFO from then on;
#   SC2-3  every served row of those boards carries an https apply link on the vendor's own host (Greenhouse may
#          use the employer's own domain, which the fixture names);
#   SC2-4  the pruned boards, the two repoints whose token changed and the three repoints' old vendor twins serve
#          0 open rows. Before VDSC2_DEPLOYED_AT + 48 h (or with it unset) a row left is INFO: the orphan prune and
#          the twin prune run at a pass end;
#   SC2-5  the three renamed namesakes serve under their new names (old-name rows are INFO for 48 h: the name lane
#          renames stored rows at a pass end, NAME_SYNC_VERSION 9).
#
# READ-ONLY. One OPTIONS preflight, one status read, one list read per board (countOnly for the retired ones), one
# get_company_fill_curve read. No refresh, no write; every job-board call sends x-rb-budget: probe.
echo "== 99zzzzzzzzzzzzzzzzzzzzz. 2026-12-30: startup + corporate R2, the new and moved boards serve, the dead ones are gone =="

VDSC2_FX="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/src/test/fixtures/board-1230-startup-corporate.json"
VDSC2_BUILD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/job-board" -H "x-rb-budget: probe" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if ! build_ge job-board "${VDSC2_BUILD:-none}" 2026-09-09 123; then
  echo "INFO  SC2-0 job-board ${VDSC2_BUILD:-none}: this lane needs job-board.2026-09-09.123 or later"
  echo "INFO  SC2-1..SC2-5 wait for job-board.2026-09-09.123 (no list call is made before it)"
elif [ ! -f "$VDSC2_FX" ]; then
  echo "PASS  SC2-0 job-board $VDSC2_BUILD: this lane is serving"
  echo "FAIL  SC2-2..SC2-5 unjudgeable: $VDSC2_FX is not in this checkout"
else
  echo "PASS  SC2-0 job-board $VDSC2_BUILD: this lane is serving"
  rm -f /tmp/vd_sc2_*
  J '{"action":"status"}' > /tmp/vd_sc2_status.json
  # Every board to list by its vendor: the appends and repoint targets (rows), the renamed (rows), the retired twins (count).
  VDSC2_SERVE=$(node -e 'const f=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log([...f.appended.map((a)=>a.key),...f.repointed.map((r)=>r.to)].join(" "))' "$VDSC2_FX")
  VDSC2_NAMED=$(node -e 'const f=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log(f.renamed.map((r)=>r.key).join(" "))' "$VDSC2_FX")
  VDSC2_TWINS=$(node -e 'const f=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log(f.repointed.filter((r)=>r.twinKey).map((r)=>r.from).join(" "))' "$VDSC2_FX")
  VDSC2_GONE=$(node -e 'const f=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const t=(k)=>JSON.stringify(k.slice(k.indexOf(":")+1));console.log([...f.pruned.map((p)=>p.key),...f.repointed.filter((r)=>!r.twinKey).map((r)=>r.from)].map(t).join(","))' "$VDSC2_FX")
  VDSC2_I=0
  for VDSC2_K in $VDSC2_SERVE $VDSC2_NAMED; do
    VDSC2_I=$((VDSC2_I + 1))
    J "{\"action\":\"list\",\"companies\":[\"${VDSC2_K#*:}\"],\"vendor\":[\"${VDSC2_K%%:*}\"],\"groupSimilar\":false,\"includeFacets\":false,\"limit\":50}" > "/tmp/vd_sc2_b_$VDSC2_I.json"
  done
  VDSC2_I=0
  for VDSC2_K in $VDSC2_TWINS; do
    VDSC2_I=$((VDSC2_I + 1))
    J "{\"action\":\"list\",\"companies\":[\"${VDSC2_K#*:}\"],\"vendor\":[\"${VDSC2_K%%:*}\"],\"countOnly\":true}" > "/tmp/vd_sc2_t_$VDSC2_I.json"
  done
  R get_company_fill_curve "{\"p_tokens\":[$VDSC2_GONE]}" > /tmp/vd_sc2_curve.json
  VDSC2_SERVE="$VDSC2_SERVE $VDSC2_NAMED" VDSC2_TWINS="$VDSC2_TWINS" VDSC2_DEPLOYED_AT="${VDSC2_DEPLOYED_AT:-}" node -e '
const fs=require("fs");const E=process.env;const F=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));
const rd=(f)=>{try{return JSON.parse(fs.readFileSync(f,"utf8"))}catch{return null}};
const out=(s,m)=>console.log(s+"  "+m);const words=(s)=>String(s||"").split(/\s+/).filter(Boolean);
const now=Date.now(),DAY=86400000;const fresh=now-Date.parse(F.readOn)<=7*DAY;
const dep=Date.parse(E.VDSC2_DEPLOYED_AT||"");const due=Number.isFinite(dep)&&now-dep>2*DAY;
if(!Number.isFinite(dep))out("FAIL","SC2-x VDSC2_DEPLOYED_AT is unset: SC2-2, SC2-4 and SC2-5 can only print INFO without it; set it to the paste time (ISO) and run again");
const st=rd("/tmp/vd_sc2_status.json");
if(!st||typeof st.catalogSize!=="number")out("FAIL","SC2-1 status unreadable: "+JSON.stringify(st).slice(0,160));
else out(st.catalogSize>=F.catalogue.after&&st.orphanPruneBlocked!==true?"PASS":"FAIL","SC2-1 catalogSize "+st.catalogSize+" (at least "+F.catalogue.after+", the catalogue .123 shipped), orphanPruneBlocked "+st.orphanPruneBlocked);
// SC2-2 and SC2-3
const SERVE=words(E.VDSC2_SERVE);const want=new Map();
for(const a of F.appended)want.set(a.key,{name:a.name,inWindow:a.inWindow,total:a.total,domain:a.domain});
for(const r of F.repointed)want.set(r.to,{name:r.name,inWindow:r.inWindow,total:r.total});
const HOST={ashby:/^jobs\.ashbyhq\.com$/,lever:/^jobs\.lever\.co$/,smartrecruiters:/^jobs\.smartrecruiters\.com$/,jazzhr:/\.applytojob\.com$/,pinpoint:/^(jobs\.aligntech\.com|[a-z0-9-]+\.pinpointhq\.com)$/,greenhouse:/^(job-boards|boards)(\.eu)?\.greenhouse\.io$/,oracle:/\.oraclecloud\.com$/,workday:/\.myworkdayjobs\.com$/};
let badApply=[],checked=0;const renamed=new Map(F.renamed.map((r)=>[r.key,r]));
SERVE.forEach((k,i)=>{const li=rd("/tmp/vd_sc2_b_"+(i+1)+".json");const src=k.slice(0,k.indexOf(":"));
  const rn=renamed.get(k);const w=want.get(k);
  if(!li||!Array.isArray(li.jobs)){out("FAIL",(rn?"SC2-5 ":"SC2-2 ")+k+" list unreadable: "+JSON.stringify(li).slice(0,140));return;}
  const n=typeof li.total==="number"?li.total:li.jobs.length;
  if(rn){const old=li.jobs.filter((j)=>j.company!==rn.to);
    if(!li.jobs.length)out("INFO","SC2-5 "+k+" serves no row to name");
    else if(!old.length)out("PASS","SC2-5 "+k+" serves "+n+" row(s), all under "+JSON.stringify(rn.to));
    else out(due?"FAIL":"INFO","SC2-5 "+k+": "+old.length+" of "+li.jobs.length+" rows still under "+JSON.stringify(old[0].company)+", not "+JSON.stringify(rn.to)+(due?" 48 h after the deploy":" (the name lane renames them at a pass end)"));
    return;}
  if(!w){out("FAIL","SC2-2 "+k+" is not in the fixture");return;}
  if(!n){const had=w.inWindow===null?w.total:w.inWindow;out(due&&had>0?"FAIL":"INFO","SC2-2 "+k+" serves no row"+(due&&had>0?" 48 h after the deploy, while the vendor had "+had+": a wrong token, vendor or name":" yet: the bootstrap lane has not read it; run again in an hour"));return;}
  const other=li.jobs.filter((j)=>j.company!==w.name);
  let ok,said;
  if(w.inWindow===null){ok=n<=Math.ceil(w.total*1.35)+3;said=n+" served, the undated list held "+w.total;}
  else{const tol=Math.max(3,Math.ceil(0.35*w.inWindow));ok=Math.abs(n-w.inWindow)<=tol;said=n+" served, the vendor had "+w.inWindow+" in the window ("+F.readOn+", tolerance "+tol+")";}
  out(other.length?"FAIL":ok?"PASS":fresh?"FAIL":"INFO","SC2-2 "+k+" "+said+(other.length?"; "+other.length+" row(s) under "+JSON.stringify(other[0].company)+", not "+JSON.stringify(w.name):"")+(!ok&&!fresh?" (the fixture is over 7 days old, so a miss is a record)":""));
  const dom=w.domain?new RegExp("(^|\\.)"+w.domain.replace(/[.]/g,"\\.")+"$"):null;
  for(const j of li.jobs){checked++;let u;try{u=new URL(j.applyUrl)}catch{badApply.push(k+" "+JSON.stringify(j.applyUrl));continue}
    const hostOk=(HOST[src]&&HOST[src].test(u.hostname))||(src==="greenhouse"&&dom&&dom.test(u.hostname));
    if(u.protocol!=="https:"||!hostOk)badApply.push(k+" "+u.href.slice(0,90));}
});
if(!checked)out("INFO","SC2-3 no served row of the new or moved boards to check yet");
else out(badApply.length?"FAIL":"PASS","SC2-3 "+(checked-badApply.length)+" of "+checked+" apply links are https on the vendor\x27s own host"+(badApply.length?"; e.g. "+badApply.slice(0,3).join(" | "):""));
// SC2-4
const C=rd("/tmp/vd_sc2_curve.json");const gone=[...F.pruned.map((p)=>p.key),...F.repointed.filter((r)=>!r.twinKey).map((r)=>r.from)];
const tk=(k)=>k.slice(k.indexOf(":")+1);let left=[];
if(!Array.isArray(C))out("FAIL","SC2-4 get_company_fill_curve is unreadable: "+JSON.stringify(C).slice(0,140));
else{const open=new Map(C.filter((r)=>r&&typeof r.company_token==="string").map((r)=>[r.company_token,Number(r.open_roles)]));
  const absent=gone.filter((k)=>!open.has(tk(k))||!Number.isFinite(open.get(tk(k))));
  if(absent.length)out("FAIL","SC2-4 get_company_fill_curve answered no open_roles for "+absent.slice(0,6).join(", ")+": a token that kept its rows could hide behind that");
  else left=gone.filter((k)=>open.get(tk(k))>0).map((k)=>k+" "+open.get(tk(k)));}
words(E.VDSC2_TWINS).forEach((k,i)=>{const t=rd("/tmp/vd_sc2_t_"+(i+1)+".json");
  if(!t||typeof t.total!=="number")left.push(k+" unreadable");else if(t.total>0)left.push(k+" "+t.total);});
if(Array.isArray(C)){const n=gone.length+words(E.VDSC2_TWINS).length;
  if(!left.length)out("PASS","SC2-4 the "+n+" retired boards (11 pruned, 2 old tokens, 3 old vendor twins) serve 0 open rows");
  else out(due?"FAIL":"INFO","SC2-4 "+left.length+" retired board(s) still serve: "+left.slice(0,6).join(", ")+(due?" 48 h after the deploy (is status.orphanPruneBlocked true, or did the pass end skip the prune?)":" (judged 48 h after VDSC2_DEPLOYED_AT"+(Number.isFinite(dep)?"":", which is unset")+")"));}
' "$VDSC2_FX"
fi
