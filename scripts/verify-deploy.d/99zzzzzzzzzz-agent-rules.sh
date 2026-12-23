# shellcheck shell=bash
# ── 99zzzzzzzzzz-agent-rules. AI AGENTS MUST USE THE CONNECTOR (branch
# fix/1129-agent-rules; owner, 2026-11-28: "make agent rules that tell agents
# to strictly use the connector"). The "Rules for AI agents" section of
# /llms.txt now REQUIRES every AI agent and automated program to get job data
# through the AI connector (its MCP address is printed in the rule) or the
# /v1 API, and forbids loading or scraping the job pages, automated or headless
# browsers, and calls to the addresses the site's own pages call; one page a
# person hands their AI is the only exception. /robots.txt's comment block says
# the same. Search crawlers keep their robots.txt groups unchanged. Frontend
# only (two static files): no function, no migration.
#
# Named 99zzzzzzzzzz so it sorts before 99zzzzzzzzzzz-fix1121-connector-errors,
# which must read last (its own test says so).
#
# THE CLAIM:
#   R1 the live /llms.txt carries the required rule, at the connector's own
#      address, before the price list. No rules section at all (the file from
#      before 93d6798b4) or Lovable's earlier wording ("Preferred way in") is
#      INFO (not published yet); a rules section with neither is a FAIL.
#   R2 the live /llms.txt's first line linking "(…/agents)" is the "Connect
#      your agent" entry (it prints the MCP server address), not a rules line.
#   R3 the live /robots.txt carries the "AI AGENTS MUST USE THE CONNECTOR"
#      comment; no CODE OF CONDUCT block, or the old comment, is INFO (not
#      published yet); a CODE OF CONDUCT block with neither is a FAIL.
#
# WHAT THIS SECTION CANNOT SEE. Whether agents obey: rules ask, they do not
# enforce. Enforcement is the rate limits and bot challenges.
#
# READ-ONLY. Two GETs of static files.
echo "== 99zzzzzzzzzz. agent rules: AI agents must use the connector =="

rm -f /tmp/vd_agr_llms /tmp/vd_agr_robots
curl -s -m 30 -A "$UA" -H "x-rb-caller: maintenance" -o /tmp/vd_agr_llms "$SITE/llms.txt"
curl -s -m 30 -A "$UA" -H "x-rb-caller: maintenance" -o /tmp/vd_agr_robots "$SITE/robots.txt"
node -e '
const fs = require("fs");
const read = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return ""; } };
// The test hands its own copies by these two variables; a deploy run reads the two GETs above.
const llms = read(process.env.VD_AGR_LLMS || "/tmp/vd_agr_llms"), robots = read(process.env.VD_AGR_ROBOTS || "/tmp/vd_agr_robots");
if (!/^# Resume Booster/m.test(llms)) { console.log(`FAIL  R1 /llms.txt did not come back as the llms file (${llms.length} bytes: ${JSON.stringify(llms.slice(0, 80))})`); process.exit(0); }
const at = llms.indexOf("## Rules for AI agents"), prices = llms.indexOf("## Prices and limits");
const rules = at < 0 ? "" : llms.slice(at, llms.indexOf("\n## ", at + 1));
const mcp = (llms.match(/MCP server address \(Streamable HTTP\): (https:\/\/[^\s,;)]+?)\.?(?=[\s,;)]|$)/) || [])[1] || "";
if (/Required way in:[^\n]*MUST use[^\n]*\/agents/.test(rules) && mcp && rules.includes(mcp) && at < prices && /Do not load the job pages to get job data/.test(rules) && /One exception: when a person gives you one link/.test(rules))
  console.log(`PASS  R1 /llms.txt requires the connector (${mcp}) or the API, rules out scraping, headless browsers and the page endpoints, keeps the one-shared-page exception, before the price list`);
else if (at < 0) console.log("INFO  R1 /llms.txt has no Rules for AI agents section yet (the file from before 93d6798b4): the rules are not published yet");
else if (/Preferred way in:/.test(rules)) console.log("INFO  R1 /llms.txt still serves the earlier \"Preferred way in\" rules: the required-connector rules are not published yet");
else console.log(`FAIL  R1 /llms.txt has a Rules for AI agents section with neither the required-connector rules nor the earlier ones (MCP address ${mcp ? "found" : "missing"})`);
const first = llms.split("\n").find((l) => /\((?:https:\/\/resumebooster\.work)?\/agents\)/.test(l)) || "";
if (/MCP server address \(Streamable HTTP\)/.test(first)) console.log("PASS  R2 the first line linking (…/agents) in /llms.txt is the Connect your agent entry, which the connector guards read");
else console.log(`FAIL  R2 the first line linking (…/agents) in /llms.txt is not the Connect your agent entry: ${JSON.stringify(first.slice(0, 100))}`);
if (!/^User-agent:/m.test(robots)) console.log(`FAIL  R3 /robots.txt did not come back as a robots file (${robots.length} bytes)`);
else if (/# AI AGENTS MUST USE THE CONNECTOR/.test(robots) && /"Rules for AI agents" in \/llms\.txt/.test(robots)) console.log("PASS  R3 /robots.txt says AI agents must use the connector and points at the full rules in /llms.txt");
else if (!/# CODE OF CONDUCT FOR AI/.test(robots)) console.log("INFO  R3 /robots.txt has no CODE OF CONDUCT FOR AI block yet (the file from before 93d6798b4): not published yet");
else if (/should use the AI connector/.test(robots)) console.log("INFO  R3 /robots.txt still serves the earlier \"should use the AI connector\" comment: not published yet");
else console.log("FAIL  R3 /robots.txt has a CODE OF CONDUCT FOR AI block with no connector rule");
'
