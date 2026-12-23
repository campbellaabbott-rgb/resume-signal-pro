// deploy-stamp: 2026-10-09T14:00Z
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { clientAddressOr } from "../_shared/client-address.ts";

// Provable from outside without saving a lead: every response carries it.
// 2026-11-01.1: _shared/industry-detection.ts is now the scanner's detector byte
// for byte (register S13-097). This function reads only INDUSTRY_KEYWORDS, which
// did not change, so what it answers is the same; its bundle differs, so it
// takes a new build.
// 2026-11-03.1 (S13-067): the owner's lead alert has a daily count per address
// and an hourly ceiling; the country lookup waits for validation and the limit;
// the limit counts a network, not an address.
// 2026-11-09.1 (cost wave, lane ci-edge, cost audit 2026-11-08 Do first #10): the CORS answer says Access-Control-Max-Age 7200, so a browser asks the preflight once per two hours instead of before every call.
// 2026-11-12.1 (bug round of 2026-11-08, part A, free-scan-page lane, owner S14X-101 'remove'): the lead alert names only the industry, the score and an eight-character reference, with no address, IP or country or reply link, and the performance alert carries no IP. And no address is kept: the request no longer calls the lead-saving function (20261112103000 empties free_scan_leads and makes that function keep nothing), so a tab still running the old page, or a script, stores no address that nothing would ever mail.
// 2026-11-21.1 (bug reconcile of 2026-11-19, lane scan-server, the sweep's REG-03): retired. No page has called this function since the weekly-tips box went (S14X-101), and nothing it received was stored, so the only thing a POST still did was mail the owner a lead alert for a lead kept nowhere, after a database count and a country lookup on the quota the free scanner shares. Now every request but the preflight answers 410 before it reads the body, and calls nothing: no mail, no lookup, no database. The preflight answers as before, with this build. The one edge log line a call wrote (the platform's address for the caller) stays, so no record of a caller is lost. If lead capture comes back, it comes back through the owner's user-data design, which reopens this function.
const FN_BUILD = "save-lead.2026-11-21.1";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Max-Age': '7200',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Expose-Headers': 'x-fn-build',
  'x-fn-build': FN_BUILD,
};

/**
 * A RETIRED ADDRESS IS GONE, NOT BROKEN (REG-03). 410 tells a script, a crawler
 * or a tab left open on a page from before 2026-11-12 that there is nothing to
 * retry. The answer is a code, not a sentence: no page shows it.
 */
serve((req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  // The platform's address for the caller: cf-connecting-ip, else the LAST
  // forwarded hop (the first is whatever the caller wrote).
  console.log(`[SAVE-LEAD] Retired: ${req.method} answered 410 for IP: ${clientAddressOr(req.headers)}`);

  return new Response(
    JSON.stringify({ error: 'retired' }),
    { status: 410, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
  );
});
