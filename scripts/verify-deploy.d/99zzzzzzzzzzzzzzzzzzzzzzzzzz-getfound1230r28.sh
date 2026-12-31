# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzzzzzzzzzzzzzz-getfound1230r28. A PARTNER CREDIT CLICK IS
# COUNTED APART (get-found round 28; owner 2026-12-31: "Carry a campaign tag";
# migration 20261231070000; agent-mcp 2026-12-31.2; analytics-dashboard
# unchanged at 2026-12-31.1, which passes the reader's answer through).
#
# THE CLAIMS, one line each:
#   GF28-1  the published embed.js (v3) tags a credit pasted before the tag
#           (it carries "utm_campaign=credit" and "data-rb-credit");
#   GF28-2  agent-mcp answers x-fn-build agent-mcp.2026-12-31.2 or later (its
#           widget tool prints the tagged credit line);
#   GF28-3  WITH THE OWNER'S PASSWORD ONLY (RB_ADMIN_KEY in the environment of
#           the person running this; never written anywhere): get_found for the
#           last 7 days carries partner_credit and embeds; credit visits +
#           board-link visits + builder-preview clicks = the Partner sites row
#           (a credit source not shaped like a tag is said as INFO: anyone can
#           hand-make such a link). Without it: INFO.
#
# READ-ONLY. GETs and OPTIONS, and with the password one dashboard read (the
# key goes to curl on a file descriptor, never on its command line).
echo "== 99zzzzzzzzzzzzzzzzzzzzzzzzzz-getfound1230r28. a partner credit click is counted apart =="

VGF28_JS=$(curl -s -m 30 "https://resumebooster.work/embed.js")
if printf '%s' "$VGF28_JS" | grep -q 'utm_campaign=credit' && printf '%s' "$VGF28_JS" | grep -q 'data-rb-credit'; then
  echo "PASS  GF28-1 embed.js v3 tags an untagged credit (utm_campaign=credit)"
else
  echo "FAIL  GF28-1 embed.js does not carry the credit tag (not published yet?)"
fi

VGF28_MCP=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/agent-mcp" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if build_ge agent-mcp "${VGF28_MCP:-none}" 2026-12-31 2; then
  echo "PASS  GF28-2 agent-mcp ${VGF28_MCP} (the widget tool's credit is tagged)"
else
  echo "FAIL  GF28-2 agent-mcp answers ${VGF28_MCP:-no build}, not agent-mcp.2026-12-31.2 or later"
fi

VGF28_AD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/analytics-dashboard" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if [ -n "${RB_ADMIN_KEY:-}" ] && build_ge analytics-dashboard "${VGF28_AD:-none}" 2026-12-31 1; then
  rm -f /tmp/vd_gf28.json
  VGF28_NOW=$(node -e 'console.log(new Date().toISOString())')
  VGF28_FROM=$(node -e 'console.log(new Date(Date.now()-7*86400000).toISOString())')
  curl -s -m 60 -X POST "$B/functions/v1/analytics-dashboard" -H "Content-Type: application/json" -H "apikey: $K" -H "Authorization: Bearer $K" \
    -H @<(printf 'x-admin-key: %s\n' "$RB_ADMIN_KEY") -d "{\"view\":\"get_found\",\"from\":\"$VGF28_FROM\",\"to\":\"$VGF28_NOW\"}" > /tmp/vd_gf28.json
  node -e '
const fs=require("fs");let j=null;try{j=JSON.parse(fs.readFileSync("/tmp/vd_gf28.json","utf8"))}catch{}
const d=j&&j.data;
if(!d||!d.totals){console.log("FAIL  GF28-3 get_found unreadable: "+fs.readFileSync("/tmp/vd_gf28.json","utf8").slice(0,200));process.exit(0)}
if(!d.partner_credit||!d.embeds){console.log("FAIL  GF28-3 get_found has no partner_credit/embeds (migration 20261231070000 not applied)");process.exit(0)}
const pc=d.partner_credit,em=d.embeds,bad=[];
const partner=(d.by_group||[]).find((g)=>g.key==="partner")||{visits:0};
if(Number(pc.visits)+Number(pc.board_link_visits)+Number(pc.builder_preview_clicks)!==Number(partner.visits))bad.push("credit+links+preview "+(Number(pc.visits)+Number(pc.board_link_visits)+Number(pc.builder_preview_clicks))+" vs partner row "+partner.visits);
const odd=(pc.by_source||[]).filter((r)=>!/^[a-z0-9-]{1,32}$/.test(String(r.source))).length;
console.log((bad.length?"FAIL":"PASS")+"  GF28-3 last 7 days: "+pc.visits+" credit visit(s) of "+partner.visits+" partner; "+em.frame_loads+" frame load(s) on "+em.partner_hosts+" partner site(s)"+(odd?"; INFO "+odd+" credit source(s) not shaped like a tag (an edited or hand-made link)":"")+(bad.length?"; "+bad.join("; "):""));'
else
  echo "INFO  GF28-3 needs RB_ADMIN_KEY in this shell and analytics-dashboard.2026-12-31.1 or later"
fi
