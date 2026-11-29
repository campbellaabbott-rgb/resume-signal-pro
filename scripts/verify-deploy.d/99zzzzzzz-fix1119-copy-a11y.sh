# shellcheck shell=bash
# ── 99zzzzzzz-fix1119-copy-a11y. THE BUG RECONCILE OF 2026-11-19, LANE
# COPY-A11Y (branch fix/1119-copy-a11y): two items of the 2026-11-18 sweep.
# The lane changes no function and no migration; the merge publishes it with
# the page.
#
# THE CHUNKS, read from production with the crawler's user agent, never
# assumed: /resume-checker preloads the scanner's chunk (/assets/Index-*.js),
# which names the report's chunk (FreeKeywordResults-*.js). The posting box
# (src/components/RoleTargeting.tsx) and the save-a-version box
# (src/components/SaveResumeVersion.tsx) ride in the report chunk. The
# interview coach (src/components/InterviewCoach.tsx) is shared with the
# success page, so it rides in the report chunk or in a chunk the report
# imports: the one that reads interviewCoach.answerPlaceholder (on
# 2026-11-29 a shared chunk named after ATSParseSimulator).
#
# THE STAGE: the save-a-version box's hint reads the account page's key for
# naming a version (accountPage.namePlaceholder) instead of an English
# literal. Until the report chunk carries that key every claim below is INFO
# ("not yet published", with what holds today); from then on PASS or FAIL.
#
# THE CLAIMS, one line each:
#   L0     every chunk below can be read (FAIL when the layout moved).
#   L1     the stage.
#   SH-07  each of the three text boxes is named: the props of the input or
#          textarea that holds its hint also hold a name, so the box still
#          says what goes in it once the reader has typed.
#   SH-09  INFO: the local price beside a dollar price (src/hooks/use-currency.ts)
#          has no crawler-served surface; it is judged by the suite
#          (a-local-price-is-formatted-the-locales-way-and-hidden-where-its-rate-is-stale).
#
# THE RECORD, as built (for the deploy message and the changelog): the
# posting box under the free report, the interview coach's answer box and
# the box that names a saved résumé version keep their names after the
# reader types, in the reader's language; the version box's hint is in the
# reader's language too. A local price beside a dollar price is written the
# reader's language's way (German "5 €", Dutch "€ 5"), and for fourteen
# currencies whose fixed rates go stale within months (among them the Turkish
# lira, the Argentine and Nigerian currencies, the Egyptian pound and the
# Venezuelan bolívar) the page shows the dollar price alone, which is what
# checkout charges them.
#
# READ-ONLY. GETs of /resume-checker and its chunks. Nothing is posted and no
# scan is run.
echo "== 99zzzzzzz-fix1119-copy-a11y. bug reconcile 2026-11-19, copy-a11y lane: the report's text boxes keep their names; local prices =="

rm -f /tmp/vd_f19ca_page.html /tmp/vd_f19ca_idx.js /tmp/vd_f19ca_fkr.js /tmp/vd_f19ca_coach.js /tmp/vd_f19ca_cand.js
curl -s -m 30 -A "$UA" "$SITE/resume-checker" > /tmp/vd_f19ca_page.html
VDF19CA_IDX=$(grep -ao '/assets/Index-[A-Za-z0-9_-]*\.js' /tmp/vd_f19ca_page.html | head -1)
[ -n "$VDF19CA_IDX" ] && curl -s -m 60 -A "$UA" "$SITE$VDF19CA_IDX" > /tmp/vd_f19ca_idx.js
VDF19CA_FKR=$( { [ -f /tmp/vd_f19ca_idx.js ] && grep -ao 'FreeKeywordResults-[A-Za-z0-9_-]*\.js' /tmp/vd_f19ca_idx.js; } | head -1)
[ -n "$VDF19CA_FKR" ] && curl -s -m 60 -A "$UA" "$SITE/assets/$VDF19CA_FKR" > /tmp/vd_f19ca_fkr.js

# The interview coach: the report chunk itself, or a chunk it imports.
VDF19CA_COACH=""
if [ -s /tmp/vd_f19ca_fkr.js ]; then
  if grep -qF 'interviewCoach.answerPlaceholder' /tmp/vd_f19ca_fkr.js; then VDF19CA_COACH=$VDF19CA_FKR; cp /tmp/vd_f19ca_fkr.js /tmp/vd_f19ca_coach.js
  else
    for VDF19CA_C in $(grep -aoE 'from"\./[A-Za-z0-9_-]+\.js"' /tmp/vd_f19ca_fkr.js | sed -E 's/^from"\.\/(.*)"$/\1/' | sort -u); do
      case "$VDF19CA_C" in index-*) continue;; esac
      rm -f /tmp/vd_f19ca_cand.js
      curl -s -m 30 -A "$UA" "$SITE/assets/$VDF19CA_C" > /tmp/vd_f19ca_cand.js
      if grep -qF 'interviewCoach.answerPlaceholder' /tmp/vd_f19ca_cand.js; then VDF19CA_COACH=$VDF19CA_C; cp /tmp/vd_f19ca_cand.js /tmp/vd_f19ca_coach.js; break; fi
    done
  fi
fi

VDF19CA_N_IDX="$VDF19CA_IDX" VDF19CA_N_FKR="$VDF19CA_FKR" VDF19CA_N_COACH="$VDF19CA_COACH" node -e '
const fs = require("fs");
const rd = (p) => { try { return fs.readFileSync(p, "utf8"); } catch { return ""; } };
const E = process.env;
const idx = rd("/tmp/vd_f19ca_idx.js"), fkr = rd("/tmp/vd_f19ca_fkr.js"), coach = rd("/tmp/vd_f19ca_coach.js");
const say = (v, id, m) => console.log(v + "  " + id + " " + m);

// L0: the layout.
const unread = [];
if (!E.VDF19CA_N_IDX || !idx) unread.push("the scanner chunk (/resume-checker preloads no readable /assets/Index-*.js)");
else if (!E.VDF19CA_N_FKR || !fkr) unread.push("the report chunk (the scanner chunk names no readable FreeKeywordResults-*.js)");
else if (!E.VDF19CA_N_COACH || !coach) unread.push("the interview coach (neither the report chunk nor a chunk it imports reads interviewCoach.answerPlaceholder)");
if (unread.length) {
  say("FAIL", "L0", "could not read " + unread.join("; ") + ": the bundle layout moved, so this lane cannot be judged");
  process.exit(0);
}
say("INFO", "L0", "chunks read: " + [E.VDF19CA_N_IDX.replace("/assets/", ""), E.VDF19CA_N_FKR, E.VDF19CA_N_COACH].join(", "));

// L1: the stage.
const live = fkr.includes("accountPage.namePlaceholder");
if (live) say("PASS", "L1", "the report chunk\x27s save-a-version box reads accountPage.namePlaceholder: the merge carrying fix/1119-copy-a11y published");
else say("INFO", "L1", "the report chunk\x27s save-a-version box does not read accountPage.namePlaceholder yet: the merge has not published, so the claim below is INFO");

const verdict = (id, holds, what, why) => {
  if (live) say(holds ? "PASS" : "FAIL", id, what + (holds ? "" : " — but " + why));
  else say("INFO", id, what + ": not yet published (" + (holds ? "already holds today" : "today: " + why) + ")");
};

/**
 * The props object of the input or textarea whose props hold `anchor`, as
 * the production build writes it: jsx("textarea",{...}). Strings are
 * skipped while the braces are counted, so a brace inside a hint cannot end
 * the object early. Null when no such element holds the anchor.
 */
function propsAround(code, anchor) {
  const at = code.indexOf(anchor);
  if (at < 0) return null;
  const opens = [...code.slice(0, at).matchAll(/\(\s*"(?:input|textarea)"\s*,\s*\{/g)];
  if (!opens.length) return null;
  const start = opens[opens.length - 1].index + opens[opens.length - 1][0].length - 1;
  let depth = 0, quote = null;
  for (let i = start; i < code.length; i++) {
    const c = code[i];
    if (quote) { if (c === "\\") i++; else if (c === quote) quote = null; continue; }
    if (c === "\"" || c === "\x27" || c === "`") quote = c;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return at < i ? code.slice(start, i + 1) : null;
  }
  return null;
}

// SH-07: the three boxes. Before the publish the version box\x27s hint is the
// English literal, so it is found by that.
const BOXES = [
  ["the posting box under the free report", fkr, "\"freeResults.posting.placeholder\"", E.VDF19CA_N_FKR],
  ["the interview coach\x27s answer box", coach, "\"interviewCoach.answerPlaceholder\"", E.VDF19CA_N_COACH],
  ["the box that names a saved résumé version", fkr, live ? "\"accountPage.namePlaceholder\"" : "placeholder:\"Version label\"", E.VDF19CA_N_FKR],
];
const lost = [], unnamed = [];
for (const [name, code, anchor, chunk] of BOXES) {
  const props = propsAround(code, anchor);
  if (!props) { lost.push(name + " (no input or textarea in " + chunk + " holds " + anchor + ")"); continue; }
  if (!/(?:^|[{,])placeholder:/.test(props)) { lost.push(name + " (its props in " + chunk + " hold no hint)"); continue; }
  if (!/"aria-label":/.test(props)) unnamed.push(name + " in " + chunk);
}
if (lost.length) say("FAIL", "SH-07", "could not find " + lost.join("; ") + ": the boxes moved, so the claim cannot be judged");
else verdict("SH-07", unnamed.length === 0, "the posting box, the interview coach\x27s answer box and the save-a-version box each carry a name beside their hint, so each still says what goes in it once the reader types", "a box with a hint and no name: " + unnamed.join("; "));

say("INFO", "SH-09", "the local price beside a dollar price is written the reader\x27s language\x27s way, and for currencies whose fixed rate goes stale within months (TRY, ARS, NGN, EGP, VES among fourteen) the page shows the dollar price alone, which checkout charges; the price is drawn in the browser from its time zone, so a crawler sees none, and the claim is proved in the suite (a-local-price-is-formatted-the-locales-way-and-hidden-where-its-rate-is-stale)");
'
