// fetch-job-posting: the scanner's "Job URL" tab (sweep S11-032). What it
// does and in which order: handler.ts. The fence: hosts.ts and net-guard.ts.
import { getServiceClient } from "../_shared/supabase-client.ts";
import { stamped } from "../_shared/fn-build.ts";
import { metaGateStore, type GateDeps } from "../_shared/host-gate.ts";
import { pacedFetch, slotDeps } from "./extract.ts";
import { handleFetchJobPosting } from "./handler.ts";
import { runtimeResolver } from "./net-guard.ts";

// The build every response names (x-fn-build); see _shared/fn-build.ts.
// .27 (the merge recheck, 2026-10-25): an Oracle requisition id with letters (REQ_820519) is read through the ById finder.
// 2026-10-28.1 (S12-147 finished, fix/full-analysis-timeout): htmlToText drops hidden elements (display:none, visibility:hidden,
// hidden, aria-hidden, font-size:0) with everything inside them before it strips the tags, through _shared/posting-text.ts
// dropHiddenElements, one linear pass; nothing of main's past f8d72a9b rides along. Tags are read as a browser tokenizes
// them (a quoted '>' is not the end, '/>' closes only a void element, attributes read by name, so "hidden" in a title or
// class list hides nothing); !important and visibility:collapse hide; framework hiding classes (d-none, sr-only, a
// Tailwind hidden with no responsive class beside it) and classes the page's own <style> hides unconditionally hide; a
// <p>, <li>, <dt>/<dd>, <td>/<th>, <tr> or <option> whose end tag is left out ends where a browser ends it.
// Recheck of that pass: a self-closing svg icon, or a page that leaves out its closing head tag, no longer drops the
// visible posting after it (the live .27 kept it; a browser closes the icon at once and ends a head at its first body
// content); character references in an attribute value are decoded before it is read; an end tag closes only an element
// in scope, as a browser's does; and a hidden formatting element a paragraph's end closes keeps hiding the text after it
// until its own end tag or the end of its table cell, as a browser rebuilds it.
// 2026-11-09.1 (cost wave, lane ci-edge, cost audit 2026-11-08 Do first #10): the CORS answer says Access-Control-Max-Age 7200, so a browser asks the preflight once per two hours instead of before every call.
// 2026-11-12.1 (bug round of 2026-11-08, part A, writing-tools lane, S14X-048, S14X-270): the posting is clipped at 17,000 characters, so the uploader's header still fits under the writers' 20,000.
// 2026-11-19.1 (board .104, lane 104-lever-gate): every request to a host whose robots state a crawl-delay (Lever's two
// API hosts are the ones the host list admits) takes its slot on job-board's shared gate row first; a slot not reached
// in 4 s is answered busy and nothing is sent (the read falls back to the posting's own page, which states no delay).
// The host is judged without its trailing dots, which the host list forgives: a link or redirect that spells a paced
// host with one takes the same slot and is sent under the bare name; a paced host on a port of its own is not sent.
// 2026-12-19.1: re-stamp only, so a deploy of what changed since 2026-11-19.1 (extract.ts, this file) can be told from the live build.
const FN_BUILD = "fetch-job-posting.2026-12-19.1";

const fetchImpl = (url: string, init: RequestInit) => fetch(url, init);
// The resolver's DNS-over-HTTPS host is fixed and paced by no one; every request the handler sends is gated.
const resolve = runtimeResolver(fetchImpl);
let gate: GateDeps | null = null;
const send = pacedFetch(fetchImpl, () => (gate ??= slotDeps(metaGateStore(getServiceClient()))));

Deno.serve(stamped(FN_BUILD, (req) => {
  // deno-lint-ignore no-explicit-any
  const client: any = getServiceClient();
  return handleFetchJobPosting(req, {
    fetch: send,
    resolve,
    rpc: (fn, args) => client.rpc(fn, args),
    serviceKey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  });
}));
