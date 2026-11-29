# shellcheck shell=bash
# ── 99zzzzzzzzzzzz-fix1122-connector-r2. ROUND 2 OF THE ERRORS PEOPLE MET IN
# THE CONNECTOR AND THE API (lane fix/1122-connector-r2, owner 2026-11-21:
# "people are getting errors when using the mcp and API - lets fix it").
# Twelve z's: it sorts after 99zzzzzzzzzzz-fix1121-connector-errors.sh in byte
# order and under a locale that ignores the dash ('f' < 'z' at the 14th
# character). Round 1's section is not edited.
#
# THE CLAIMS, one line each (the key opens the line):
#   R2-0  agent-mcp and public-api serve this lane's builds or later. Until
#         BOTH do, every line below prints INFO and no further call is made;
#   R2-1  (uncounted) the keyless listing's search_jobs says cards carry no
#         description, and where to get one (d5);
#   R2-2  (uncounted) the same listing declares feedFreshness an object (d11);
#   R2-3  (uncounted) the keyless listing is at most 25,000 bytes; the keyed
#         one too when RB_API_KEY_FRESH is set, else INFO;
#   R2-4  (uncounted) a Streamable HTTP client listening on GET (it names its
#         protocol) is answered 405 with Allow and is not told to change its
#         transport (L3);
#   R2-5  (uncounted) an old sse client is still told the transport, now with
#         Allow;
#   R2-6  (uncounted) key_status with no key says it is never counted against
#         the keyless allowance (a6); INFO while sign-in is on;
#   R2-7  (unmetered) /v1/openapi.json takes a country by name, names a fourth
#         key in key_revoked, names its terms, and declares fit's disclosures;
#   R2-8  the revoked key's own 403 names a fourth key (d9), judged only when
#         the API answers it 403 key_revoked;
#   R2-9  (VERIFY_KEYLESS_CALLS=1, calls A and B, counted) callsLeftToday
#         falls by exactly one between them; once the unkeyed block names
#         them, one six-hex keyId on two workers and addressSource cf on both
#         (CTR-1); INFO, never PASS, while neither answer names them;
#   R2-10 (call A) limit -5 is read as the default page of 10 (a1);
#   R2-11 (call A) the board ran in eu-west-1 (b1), with an INFO timing line;
#   R2-12 (calls A and B) a Workable card links one redirect fewer (c1); a
#         page holding an iCIMS card on *.icims.com says once, naming that
#         host, to hand the person the link, and no card carries it (c2: the
#         sentence per card took a page of ten past 8 KB);
#   R2-14 (VERIFY_KEYLESS_CALLS=1, call C, counted) get_job sent ids [X] reads
#         it as id (N2), and an iCIMS posting's detail says the same (c2);
#   R2-13 (needs RB_API_KEY_FRESH, x-api-key) /v1 takes "Korea, Republic of"
#         as one of five countries and KSA as SA (a7, a8);
#   R2-15 INFO: the claims only unit tests judge.
#
# KEYS, BY THE NAMES THE VERIFIER HOLDS: the revoked key is
# ${RB_REVOKED_KEY:-${RB}} (RB is .env.local's RB_API_KEY, read by
# verify-deploy.sh); the fresh key is RB_API_KEY_FRESH, which the owner mints
# at /data-api. Keys go as headers and are never printed.
#
# READ-ONLY, AND JOB DATA ONLY THROUGH THE CONNECTOR. Two OPTIONS preflights;
# to agent-mcp at most eight requests (JSON-RPC tools/list and read tools, and
# two GETs), each with x-rb-budget: probe and VERIFY_CALL_GAP seconds (1.1 by
# default) after the last; the section sends the connector nothing after its
# first 429. Never a tool that runs a model or reads an employer's form. GETs
# to public-api. No board call, no site page, no employer page. Counted
# keyless calls only with VERIFY_KEYLESS_CALLS=1: three (A, B and C).
echo "== 99zzzzzzzzzzzz. the connector and API round 2 of 2026-11-22: limits, region, counter source, Workable and iCIMS links, docs words, error words, 405 Allow =="

VDR2_PA="$B/functions/v1/public-api"
VDR2_MCP="$B/functions/v1/agent-mcp"
VDR2_FRESH="${RB_API_KEY_FRESH:-}"
VDR2_REV="${RB_REVOKED_KEY:-${RB:-}}"
VDR2_GAP="${VERIFY_CALL_GAP:-1.1}"
# The lane's builds. The merge sets them to max(2026-11-22.1, live + 1).
VDR2_API_DAY=2026-11-22; VDR2_API_N=1
VDR2_MCP_DAY=2026-11-22; VDR2_MCP_N=1

rm -f /tmp/vd_r2_*

# ── R2-0: the builds ──
VDR2_API_H=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$VDR2_PA/v1" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: GET" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
VDR2_MCP_H=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$VDR2_MCP" -H "apikey: $K" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
VDR2_LIVE=0
if [ -n "$VDR2_API_H" ] && build_ge public-api "$VDR2_API_H" "$VDR2_API_DAY" "$VDR2_API_N" \
  && [ -n "$VDR2_MCP_H" ] && build_ge agent-mcp "$VDR2_MCP_H" "$VDR2_MCP_DAY" "$VDR2_MCP_N"; then
  VDR2_LIVE=1
  echo "PASS  R2-0 public-api x-fn-build = $VDR2_API_H and agent-mcp x-fn-build = $VDR2_MCP_H (public-api.$VDR2_API_DAY.$VDR2_API_N and agent-mcp.$VDR2_MCP_DAY.$VDR2_MCP_N or later: round 2 is serving)"
else
  echo "INFO  R2-0 public-api x-fn-build = ${VDR2_API_H:-none}, agent-mcp x-fn-build = ${VDR2_MCP_H:-none}: round 2 needs public-api.$VDR2_API_DAY.$VDR2_API_N and agent-mcp.$VDR2_MCP_DAY.$VDR2_MCP_N or later"
fi

if [ "$VDR2_LIVE" != 1 ]; then
  echo "INFO  R2-1-R2-15 not run: round 2 is not serving (R2-0), so no connector or API call is made"
else
  VDR2_STOP=0
  # After every connector call: a 429 stops the section calling the
  # connector; then the gap.
  vdr2_after() {
    if [ "$(cat "$1.code" 2>/dev/null)" = "429" ]; then
      VDR2_STOP=1
      echo "INFO  a connector call answered HTTP 429: the section sends the connector nothing more (the keyless allowance or its minute is spent)"
    fi
    sleep "$VDR2_GAP"
  }
  # One JSON-RPC call to the connector: the answer in $1, its headers in $1.h
  # and its status in $1.code; the body is $2; further arguments go to curl.
  vdr2_mc() {
    local f="$1" body="$2"
    shift 2
    if [ "$VDR2_STOP" = 1 ]; then return 0; fi
    MC -H "x-rb-budget: probe" -D "$f.h" -o "$f" -w '%{http_code}' "$@" -d "$body" > "$f.code"
    vdr2_after "$f"
  }
  # One GET to the connector's address, with the headers given.
  vdr2_get() {
    local f="$1"
    shift
    if [ "$VDR2_STOP" = 1 ]; then return 0; fi
    curl -s -m 60 "$VDR2_MCP" -D "$f.h" -o "$f" -w '%{http_code}' -H "apikey: $K" -H "x-rb-budget: probe" "$@" > "$f.code"
    vdr2_after "$f"
  }

  # ── R2-1, R2-2, R2-3: the listings, uncounted ──
  vdr2_mc /tmp/vd_r2_list.json '{"jsonrpc":"2.0","id":201,"method":"tools/list","params":{}}'
  VDR2_K3=0
  if [ -n "$VDR2_FRESH" ]; then
    VDR2_K3=1
    vdr2_mc /tmp/vd_r2_list_keyed.json '{"jsonrpc":"2.0","id":203,"method":"tools/list","params":{}}' -H "Authorization: Bearer $VDR2_FRESH"
  fi

  # ── R2-4, R2-5: a GET asking for an event stream, uncounted ──
  vdr2_get /tmp/vd_r2_listen.json -H "Accept: text/event-stream" -H "MCP-Protocol-Version: 2025-06-18"
  vdr2_get /tmp/vd_r2_sse.json -H "Accept: text/event-stream"

  # ── R2-6: key_status with no key, uncounted ──
  vdr2_mc /tmp/vd_r2_keystatus.json '{"jsonrpc":"2.0","id":206,"method":"tools/call","params":{"name":"key_status","arguments":{}}}'

  # ── R2-9 to R2-12 and R2-14: the three counted calls, only when asked for ──
  VDR2_KEYLESS=0
  VDR2_X=""
  if [ "${VERIFY_KEYLESS_CALLS:-0}" = 1 ]; then
    VDR2_KEYLESS=1
    # Call A, on the bare path.
    vdr2_mc /tmp/vd_r2_a.json '{"jsonrpc":"2.0","id":209,"method":"tools/call","params":{"name":"search_jobs","arguments":{"query":"manager","vendor":"workable","limit":-5}}}'
    # Call B, on a worker in eu-west-1: the section's own curl, so the path carries the region.
    if [ "$VDR2_STOP" != 1 ]; then
      curl -s -m 60 -X POST "$VDR2_MCP?forceFunctionRegion=eu-west-1" -H "Content-Type: application/json" -H "apikey: $K" \
        -H "mcp-protocol-version: 2025-06-18" -H "x-rb-budget: probe" -D /tmp/vd_r2_b.json.h -o /tmp/vd_r2_b.json -w '%{http_code}' \
        -d '{"jsonrpc":"2.0","id":210,"method":"tools/call","params":{"name":"search_jobs","arguments":{"query":"manager","vendor":"icims","country":"US","limit":-5}}}' > /tmp/vd_r2_b.json.code
      vdr2_after /tmp/vd_r2_b.json
    fi
    # X: the first iCIMS card of call B on *.icims.com, else the first card of call A.
    VDR2_X=$(node -e 'const fs=require("fs");const SHAPE=/^[a-z0-9_-]+:[^\s,"\\]+:[^\s,"\\]+$/;const cards=(f)=>{try{const j=JSON.parse(fs.readFileSync(f,"utf8"));const s=j.result.structuredContent||JSON.parse(j.result.content[j.result.content.length-1].text);return Array.isArray(s.jobs)?s.jobs:[]}catch{return[]}};const host=(u)=>{try{return new URL(String(u)).hostname.toLowerCase()}catch{return""}};const b=cards(process.argv[2]).find((c)=>c&&SHAPE.test(String(c.id))&&String(c.id).startsWith("icims:")&&host(c.applyUrl).endsWith(".icims.com"));if(b){process.stdout.write("ICIMS "+b.id);process.exit(0)}const a=cards(process.argv[1]).find((c)=>c&&SHAPE.test(String(c.id)));if(a)process.stdout.write("ANY "+a.id)' /tmp/vd_r2_a.json /tmp/vd_r2_b.json)
    if [ -n "$VDR2_X" ]; then
      vdr2_mc /tmp/vd_r2_c.json "{\"jsonrpc\":\"2.0\",\"id\":214,\"method\":\"tools/call\",\"params\":{\"name\":\"get_job\",\"arguments\":{\"ids\":[\"${VDR2_X#* }\"]}}}"
    fi
  fi

  # ── R2-7: the API's own description, with no key (unmetered) ──
  VDR2_DOC=$(curl -s -m 60 -o /tmp/vd_r2_doc.json -w '%{http_code}' "$VDR2_PA/v1/openapi.json" -H "apikey: $K")

  # ── R2-8: the revoked key's own answer ──
  VDR2_RC=""
  if [ -n "$VDR2_REV" ]; then
    VDR2_RC=$(curl -s -m 60 -o /tmp/vd_r2_rev.json -w '%{http_code}' "$VDR2_PA/v1/stats" -H "Authorization: Bearer $VDR2_REV" -H "apikey: $K")
  fi

  # ── R2-13: the API with a fresh key in x-api-key ──
  VDR2_K13=0
  if [ -n "$VDR2_FRESH" ]; then
    VDR2_K13=1
    VDR2_KR=$(curl -s -m 60 -o /tmp/vd_r2_k_kr.json -w '%{http_code}' "$VDR2_PA/v1/jobs?country=Korea%2C%20Republic%20of,IE,FR,DE,ES&limit=1" -H "x-api-key: $VDR2_FRESH" -H "apikey: $K")
    VDR2_SA=$(curl -s -m 60 -o /tmp/vd_r2_k_sa.json -w '%{http_code}' "$VDR2_PA/v1/jobs?country=KSA&limit=1" -H "x-api-key: $VDR2_FRESH" -H "apikey: $K")
  fi

  VDR2_KEYLESS="$VDR2_KEYLESS" VDR2_K3="$VDR2_K3" VDR2_K13="$VDR2_K13" VDR2_STOP="$VDR2_STOP" VDR2_X="$VDR2_X" \
  VDR2_DOC="$VDR2_DOC" VDR2_RC="$VDR2_RC" VDR2_KR="${VDR2_KR:-}" VDR2_SA="${VDR2_SA:-}" \
  node - /tmp/vd_r2_ <<'NODE'
const fs = require("fs");
const P = process.argv[2];
const E = process.env;
const say = (v, m) => console.log(`${v}  ${m}`);
const raw = (f) => { try { return fs.readFileSync(P + f, "utf8"); } catch { return ""; } };
const rd = (f) => { try { return JSON.parse(raw(f)); } catch { return null; } };
const code = (f) => raw(`${f}.code`).trim();
const hdr = (f, name) => {
  const line = raw(f).replace(/\r/g, "").split("\n").find((l) => l.toLowerCase().startsWith(`${name.toLowerCase()}:`));
  return line === undefined ? null : line.slice(line.indexOf(":") + 1).trim();
};
const short = (x) => JSON.stringify(x === undefined ? null : x).slice(0, 180);
// A tool's answer: its structured content (or its JSON text block read), and
// all its text. A not-applied line may come as a text block ahead of the JSON.
const tool = (f) => {
  const j = rd(f);
  if (!j || !j.result) return null;
  const blocks = Array.isArray(j.result.content) ? j.result.content.map((b) => (b && typeof b.text === "string" ? b.text : "")) : [];
  let data = j.result.structuredContent || null;
  if (!data) { for (const b of blocks) { if (b.trimStart().startsWith("{")) { try { data = JSON.parse(b); break; } catch { /* the next block */ } } } }
  return { isError: j.result.isError === true, data: data || {}, text: `${blocks.join("\n")} ${JSON.stringify(j.result.structuredContent || "")}` };
};
const stopped = E.VDR2_STOP === "1";
const unsent = (key, f) => {
  if (code(f) === "429") { say("INFO", `${key} answered HTTP 429: the keyless allowance or its minute is spent, so it is not judged`); return true; }
  if (stopped && !raw(f)) { say("INFO", `${key} not sent: the section stopped calling the connector at a 429`); return true; }
  return false;
};
const host = (u) => { try { return new URL(String(u)).hostname.toLowerCase(); } catch { return ""; } };
const SENTENCE = "Cards carry no description: get_job returns one whole, and get_jobs returns up to 10.";
const TRANSPORT = "set the transport type to http, not sse";

// R2-1, R2-2
if (!unsent("R2-1 tools/list", "list.json")) {
  const j = rd("list.json");
  const tools = j && j.result && Array.isArray(j.result.tools) ? j.result.tools : null;
  const s = tools ? tools.find((t) => t && t.name === "search_jobs") : null;
  if (!s) {
    say("FAIL", `R2-1 the keyless tools/list has no search_jobs: HTTP ${code("list.json") || "none"} ${short(raw("list.json").slice(0, 160))}`);
    say("FAIL", "R2-2 the keyless tools/list has no search_jobs, so feedFreshness is not declared");
  } else {
    if (String(s.description || "").includes(SENTENCE)) say("PASS", "R2-1 search_jobs says cards carry no description: get_job returns one whole, and get_jobs returns up to 10");
    else say("FAIL", `R2-1 search_jobs' description does not say where a description is: ${short(String(s.description || "").slice(-160))}`);
    const ff = s.outputSchema && s.outputSchema.properties && s.outputSchema.properties.feedFreshness;
    if (ff && ff.type === "object") say("PASS", "R2-2 search_jobs' outputSchema declares feedFreshness, an object");
    else say("FAIL", `R2-2 search_jobs' outputSchema declares feedFreshness as ${short(ff)} (want type object)`);
  }
  // R2-3: the guard's measure, the body's byte length.
  const bytes = Buffer.byteLength(raw("list.json"));
  if (!tools) say("FAIL", `R2-3 the keyless tools/list answered no tool list (${bytes} bytes), so its size is not the listing's`);
  else if (bytes > 25000) say("FAIL", `R2-3 the keyless tools/list is ${bytes.toLocaleString("en-US")} bytes (the guard is 25,000)`);
  else say("PASS", `R2-3 the keyless tools/list is ${bytes.toLocaleString("en-US")} bytes, within the 25,000 guard`);
}
if (E.VDR2_K3 !== "1") say("INFO", "R2-3 the keyed listing is not read: RB_API_KEY_FRESH is not set (the unit guard measures it)");
else if (!unsent("R2-3 the keyed tools/list", "list_keyed.json")) {
  const j = rd("list_keyed.json");
  const bytes = Buffer.byteLength(raw("list_keyed.json"));
  if (!(j && j.result && Array.isArray(j.result.tools))) say("FAIL", `R2-3 the keyed tools/list answered no tool list: ${short(raw("list_keyed.json").slice(0, 160))}`);
  else if (bytes > 25000) say("FAIL", `R2-3 the keyed tools/list is ${bytes.toLocaleString("en-US")} bytes (the guard is 25,000)`);
  else say("PASS", `R2-3 the keyed tools/list is ${bytes.toLocaleString("en-US")} bytes, within the 25,000 guard`);
}

// R2-4, R2-5
if (!unsent("R2-4 the listening GET", "listen.json")) {
  const st = code("listen.json"), allow = hdr("listen.json.h", "allow") || "", body = raw("listen.json");
  const why = [];
  if (st !== "405") why.push(`HTTP ${st || "none"}`);
  if (!(/\bPOST\b/.test(allow) && /\bOPTIONS\b/.test(allow))) why.push(`Allow ${short(allow)}`);
  if (body.includes(TRANSPORT)) why.push("the body tells it to change its transport");
  if (why.length) say("FAIL", `R2-4 a GET with Accept text/event-stream and MCP-Protocol-Version 2025-06-18: ${why.join("; ")} (want 405, Allow naming POST and OPTIONS, and no transport sentence)`);
  else say("PASS", `R2-4 a Streamable HTTP client listening on GET is answered 405 with Allow ${allow}, and is not told to change its transport`);
}
if (!unsent("R2-5 the old sse GET", "sse.json")) {
  const st = code("sse.json"), allow = hdr("sse.json.h", "allow") || "", body = raw("sse.json");
  if (st === "405" && body.includes(TRANSPORT) && /\bPOST\b/.test(allow)) say("PASS", `R2-5 an sse client's GET is still told the transport, with Allow ${allow}`);
  else say("FAIL", `R2-5 a GET with Accept text/event-stream and no protocol header answered HTTP ${st || "none"}, Allow ${short(allow)}, ${body.includes(TRANSPORT) ? "with" : "without"} the transport sentence (want 405, the sentence and Allow naming POST)`);
}

// R2-6
if (!unsent("R2-6 key_status", "keystatus.json")) {
  const st = code("keystatus.json");
  const t = tool("keystatus.json");
  if (st === "401" && /^Bearer/i.test(hdr("keystatus.json.h", "www-authenticate") || "")) say("INFO", "R2-6 key_status with no key answered the sign-in challenge: sign-in is on, so its words are not judged");
  else if (!t || t.isError) say("FAIL", `R2-6 key_status with no key answered ${t ? "isError" : `HTTP ${st || "none"}`}: ${short(t ? t.text : raw("keystatus.json").slice(0, 160))}`);
  else if (/never counted against the keyless allowance/.test(String(t.data.counted || ""))) say("PASS", "R2-6 key_status with no key says it is never counted against the keyless allowance");
  else say("FAIL", `R2-6 key_status with no key says ${short(t.data.counted)} (want: never counted against the keyless allowance)`);
}

// R2-7
{
  const doc = rd("doc.json");
  if (E.VDR2_DOC !== "200" || !doc || typeof doc !== "object") {
    say("FAIL", `R2-7 GET /v1/openapi.json answered HTTP ${E.VDR2_DOC || "none"} ${short(raw("doc.json").slice(0, 160))}, so none of its four claims is judged`);
  } else {
    const params = [];
    const walk = (v) => {
      if (Array.isArray(v)) return v.forEach(walk);
      if (!v || typeof v !== "object") return;
      if (v.name === "country" && v.in === "query") params.push(v);
      Object.values(v).forEach(walk);
    };
    walk(doc);
    const bad = params.filter((p) => { const it = (p.schema && (p.schema.items || p.schema)) || {}; return it.pattern !== undefined || it.minLength !== 1; });
    if (!params.length) say("FAIL", "R2-7 the document declares no query parameter named country");
    else if (bad.length) say("FAIL", `R2-7 ${bad.length} of ${params.length} country parameters still declare ${short((bad[0].schema && (bad[0].schema.items || bad[0].schema)))} (want no pattern and minLength 1: a name is a value)`);
    else say("PASS", `R2-7 all ${params.length} country parameters take a name: no pattern, minLength 1`);
    const txt = JSON.stringify(doc);
    const at = txt.indexOf("The key was revoked:");
    const rev = at >= 0 ? txt.slice(at, at + 400) : "";
    if (/fourth key/.test(rev)) say("PASS", "R2-7 key_revoked's description names a fourth key confirmed for the same mailbox");
    else say("FAIL", `R2-7 key_revoked's description does not name a fourth key: ${short(rev.slice(0, 160) || "no key_revoked description")}`);
    const tos = doc.info && doc.info.termsOfService;
    if (tos === "https://resumebooster.work/terms") say("PASS", "R2-7 info.termsOfService is https://resumebooster.work/terms");
    else say("FAIL", `R2-7 info.termsOfService is ${short(tos)} (want https://resumebooster.work/terms)`);
    const fit = doc.components && doc.components.schemas && doc.components.schemas.FitResult;
    const d = fit && fit.properties && fit.properties.disclosures;
    const keys = d && d.properties ? Object.keys(d.properties).sort().join(",") : "";
    if (keys === "countryRead,droppedTerms,excludedSources,ignoredFilters") say("PASS", "R2-7 FitResult declares disclosures: countryRead, ignoredFilters, droppedTerms and excludedSources");
    else say("FAIL", `R2-7 FitResult declares disclosures ${short(keys || d)} (want countryRead, droppedTerms, excludedSources and ignoredFilters)`);
  }
}

// R2-8
{
  const r = rd("rev.json");
  const c = r && r.error ? r.error.code : null;
  if (!(E.VDR2_RC === "403" && c === "key_revoked")) say("INFO", `R2-8 no key confirmed revoked (RB_REVOKED_KEY or .env.local's RB_API_KEY answering 403 key_revoked; got HTTP ${E.VDR2_RC || "none"} ${short(c)}): the words are judged by unit tests`);
  else {
    const m = String(r.error.message || "");
    if (m.startsWith("This key has been revoked.") && /fourth key/.test(m)) say("PASS", "R2-8 the revoked key's 403 keeps its prefix and names a fourth key confirmed for the same mailbox");
    else say("FAIL", `R2-8 the revoked key's 403 says ${short(m.slice(0, 160))} (want the prefix 'This key has been revoked.' and a fourth key)`);
  }
}

// R2-9 to R2-12, R2-14
if (E.VDR2_KEYLESS !== "1") {
  say("INFO", "R2-9 to R2-12 and R2-14 are not run: VERIFY_KEYLESS_CALLS=1 runs them, three of today's keyless allowance");
} else {
  // A counted search's answer, or null with its line printed: INFO when it
  // was not sent or met a 429, FAIL when it answered no tool result.
  const judged = (key, f) => {
    if (unsent(key, f)) return null;
    const t = tool(f);
    if (!t) say("FAIL", `${key} answered HTTP ${code(f) || "none"} with no tool result: ${short(raw(f).slice(0, 160))}`);
    return t;
  };
  const A = judged("R2-9 call A", "a.json");
  const Bc = judged("R2-9 call B", "b.json");
  // R2-9
  if (A && Bc) {
    const ua = (A.data && A.data.unkeyed) || {}, ub = (Bc.data && Bc.data.unkeyed) || {};
    const why = [];
    if (A.isError || Bc.isError) why.push(`call ${A.isError ? "A" : "B"} answered isError: ${short((A.isError ? A : Bc).text.slice(0, 120))}`);
    // The keyId and addressSource half is judged once either answer carries
    // it; while neither does (that half is held), the counter is still
    // judged, and the line is INFO, never PASS, so D37 keeps waiting.
    const named = ["keyId", "addressSource"].some((k) => k in ua || k in ub);
    if (named && (!/^[0-9a-f]{6}$/.test(String(ua.keyId || "")) || ua.keyId !== ub.keyId)) why.push(`keyId ${short(ua.keyId)} on A and ${short(ub.keyId)} on B`);
    if (named && (ua.addressSource !== "cf" || ub.addressSource !== "cf")) why.push(`addressSource ${short(ua.addressSource)} on A and ${short(ub.addressSource)} on B`);
    if (!(Number.isInteger(ua.callsLeftToday) && Number.isInteger(ub.callsLeftToday) && ua.callsLeftToday - ub.callsLeftToday === 1)) why.push(`callsLeftToday ${short(ua.callsLeftToday)} then ${short(ub.callsLeftToday)}`);
    if (why.length) say("FAIL", `R2-9 the two counted searches: ${why.join("; ")} (want ${named ? "one six-hex keyId, addressSource cf on both, and " : ""}callsLeftToday falling by exactly one)`);
    else if (named) say("PASS", `R2-9 one keyId ${ua.keyId} on the bare path and on eu-west-1, addressSource cf on both, callsLeftToday ${ua.callsLeftToday} then ${ub.callsLeftToday}`);
    else say("INFO", `R2-9 callsLeftToday ${ua.callsLeftToday} then ${ub.callsLeftToday}, falling by exactly one; neither answer names keyId or addressSource (that half of CTR-1 is held), so D37 still waits`);
  } else if (!A && !Bc) say("INFO", "R2-9 neither counted search was judged");
  else say("INFO", "R2-9 only one of the two counted searches answered, so the counter is not compared");
  // R2-10, R2-11, R2-12a on call A
  if (A) {
    const d = A.data || {};
    const jobs = Array.isArray(d.jobs) ? d.jobs : [];
    if (A.isError) say("FAIL", `R2-10 search_jobs {limit: -5} answered isError: ${short(A.text.slice(0, 160))} (want the default page)`);
    else if (!(typeof d.total === "number" && d.total > 1)) say("INFO", `R2-10 call A's total is ${short(d.total)}: with one row or none, the page size is not judged`);
    else if (d.limitApplied === 10 && jobs.length > 1) say("PASS", `R2-10 limit -5 is read as the default page: limitApplied 10, ${jobs.length} rows of ${d.total}`);
    else say("FAIL", `R2-10 limit -5 answered limitApplied ${short(d.limitApplied)} and ${jobs.length} rows of ${d.total} (want 10, and more than one row)`);
    const region = hdr("a.json.h", "x-rb-board-region");
    if (region === "eu-west-1") say("PASS", "R2-11 call A's board read ran in eu-west-1 (x-rb-board-region)");
    else say("FAIL", `R2-11 call A's x-rb-board-region is ${short(region)} (want eu-west-1: the board beside the database)`);
    say("INFO", `R2-11 call A's x-envoy-upstream-service-time is ${hdr("a.json.h", "x-envoy-upstream-service-time") || "absent"} ms (the 2026-11-21 median from us-east-1 was 1,245 ms)`);
    const TOKEN = /^[a-z0-9][a-z0-9-]*$/;
    const wk = jobs.map((j) => ({ j, m: /^workable:([^:]+):([^:]+)$/.exec(String(j && j.id)) })).filter((x) => x.m && TOKEN.test(x.m[1]));
    const bare = wk.filter(({ j, m }) => String(j.applyUrl) === `https://apply.workable.com/j/${m[2]}`);
    const account = wk.filter(({ j, m }) => String(j.applyUrl) === `https://apply.workable.com/${m[1]}/j/${m[2]}`);
    if (bare.length) say("FAIL", `R2-12a ${bare.length} of ${wk.length} Workable cards still link the short form, ${short(bare[0].j.applyUrl)} (want the account link, one redirect fewer)`);
    else if (account.length) say("PASS", `R2-12a ${account.length} Workable card${account.length === 1 ? "" : "s"} link the account address, one redirect fewer, and none the short form`);
    else say("INFO", `R2-12a call A holds ${wk.length ? "Workable cards whose stored link is another form" : "no Workable card"}: nothing to judge`);
  }
  // R2-12b on call B
  if (Bc) {
    const jobs = Array.isArray(Bc.data.jobs) ? Bc.data.jobs : [];
    // An iCIMS card on *.icims.com, the code's rule (a custom-domain iCIMS site says nothing).
    const isOn = (j) => !!j && String(j.id).startsWith("icims:") && host(j.applyUrl).endsWith(".icims.com");
    const on = jobs.filter(isOn);
    // Said once on the page, naming the host; never on a card.
    const said = Bc.data.openYourself;
    const names = typeof said === "string" && said.includes("*.icims.com");
    const carded = jobs.filter((j) => j && j.openYourself !== undefined);
    if (carded.length) say("FAIL", `R2-12b ${carded.length} card${carded.length === 1 ? "" : "s"} carry openYourself, ${short(carded[0].applyUrl)} (want it said once on the page: per card it took a page of ten past 8 KB)`);
    else if (on.length && !names) say("FAIL", `R2-12b call B holds ${on.length} *.icims.com card${on.length === 1 ? "" : "s"} and its openYourself is ${short(said)} (want one sentence naming *.icims.com)`);
    else if (!on.length && said !== undefined) say("FAIL", `R2-12b call B holds no *.icims.com card and still says openYourself: ${short(said)}`);
    else if (on.length) say("PASS", `R2-12b the page with ${on.length} *.icims.com card${on.length === 1 ? "" : "s"} says once, naming that host, to hand the person the link (openYourself), and no card carries it`);
    else say("INFO", "R2-12b call B holds no iCIMS card on *.icims.com: nothing to judge");
  }
  // R2-14
  const X = String(E.VDR2_X || "");
  if (!X) say("INFO", stopped ? "R2-14 not sent: the section stopped calling the connector at a 429" : "R2-14 not sent: neither page held a card to read");
  else if (!unsent("R2-14 call C", "c.json")) {
    const id = X.slice(X.indexOf(" ") + 1);
    const icims = X.startsWith("ICIMS ");
    const t = tool("c.json");
    const d = (t && t.data) || {};
    if (!t || t.isError) say("FAIL", `R2-14 get_job {ids: [${id}]} answered ${t ? "isError" : `HTTP ${code("c.json") || "none"}`}: ${short(t ? t.text.slice(0, 160) : raw("c.json").slice(0, 160))} (want the posting, ids read as id)`);
    else if (d.id !== id || !d.argumentsRead || d.argumentsRead.ids !== "id") say("FAIL", `R2-14 get_job {ids: [${id}]} answered id ${short(d.id)} with argumentsRead ${short(d.argumentsRead)} (want the posting, and ids read as id)`);
    else {
      say("PASS", `R2-14 get_job sent ids [${id}] answers the posting and says ids was read as id`);
      if (!icims) say("INFO", "R2-14 the card read is not an iCIMS card on *.icims.com, so the detail's openYourself is not judged");
      else if (typeof d.openYourself === "string" && d.openYourself.includes("*.icims.com")) say("PASS", "R2-14 the iCIMS posting's detail says to hand the person the link (openYourself)");
      else say("FAIL", `R2-14 the iCIMS posting's detail, ${short(d.applyUrl)}, carries openYourself ${short(d.openYourself)} (want the sentence naming *.icims.com)`);
    }
  }
}

// R2-13
if (E.VDR2_K13 !== "1") {
  say("INFO", "R2-13 not run: RB_API_KEY_FRESH is not set, so /v1's country reading is judged by unit tests only (a-country-name-with-a-comma-takes-one-of-five-places-on-v1, a-country-typed-the-way-people-type-it-is-read-and-the-table-never-reads-worse-than-main)");
} else {
  const kr = rd("k_kr.json");
  if (E.VDR2_KR === "200" && kr && Array.isArray(kr.data)) say("PASS", "R2-13 /v1/jobs?country=Korea, Republic of,IE,FR,DE,ES answers 200: the name takes one of five places");
  else say("FAIL", `R2-13 /v1/jobs?country=Korea, Republic of,IE,FR,DE,ES answered HTTP ${E.VDR2_KR || "none"} ${short(kr && kr.error)} (want 200)`);
  const sa = rd("k_sa.json");
  const cr = sa && sa.disclosures && sa.disclosures.countryRead;
  const read = cr && cr.read ? cr.read.KSA : undefined;
  if (E.VDR2_SA === "200" && read === "SA") say("PASS", "R2-13 /v1/jobs?country=KSA answers 200 and says it was read as SA");
  else say("FAIL", `R2-13 /v1/jobs?country=KSA answered HTTP ${E.VDR2_SA || "none"} with countryRead ${short(cr)} (want 200 and KSA read as SA)`);
  say("INFO", "R2-13 b2 (engine=ranked asks the board for eu-west-1) needs a paid key: the unit test is the judge; L1 changes nothing on /v1");
}

// R2-15
say("INFO", "R2-15 judged by unit tests only: a2, a3, a4, a5, a9, d6, d7 (the listing carries output schemas without their words), L1, L2's body, N1, N3, N5, N6, N7");
NODE
fi
