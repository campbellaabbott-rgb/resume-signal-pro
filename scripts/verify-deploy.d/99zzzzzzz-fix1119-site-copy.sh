# shellcheck shell=bash
# ── 99zzzzzzz-fix1119-site-copy. THE BUG RECONCILE OF 2026-11-19, LANE
# SITE-COPY (branch fix/1119-site-copy): visitor-read copy in nine languages.
# The lane changes no function and no migration; the merge publishes it with
# the page.
#
# THE CHUNKS, read from production with the crawler's user agent, never
# assumed. The home page names the entry (/assets/index-*.js), which carries
# the English homepage strings and names: the whole English bundle
# (rb-en_all-*.js), the board's English namespace (rb-en_ns_jobsPage-*.js),
# the main-locale chunk of each other language (the loader map whose first
# key is "en-GB"; each must hold entryLevelIndex), the Success page's chunk,
# and the Entry-Level Index page's chunk. The recovery form rides in the
# Success chunk or in a chunk it imports: the one that reads
# resumeRecovery.title.
#
# THE STAGE: four marks, one per surface: the en-GB chunk's "Live openings
# matching this CV", the German chunk's agentConnect.pickerHeading, the
# recovery form's resumeRecovery.removeFile and the leaderboard chunk's new
# heading. Until all four are published every claim is INFO ("not yet
# published", with what holds today); from then on PASS or FAIL.
#
# THE CLAIMS, one line each:
#   L0       every chunk below can be read (FAIL when the layout moved).
#   L1       the stage; FAIL when only some of the four marks are published.
#   ORPH-06  no bundle read holds a Fortune 500 share (the entry included).
#   L4-16    the en-GB chunk holds no "matching this resume" or "Scan your
#            resume first".
#   ORPH-11b the recovery form holds "Upload File" and "Paste Text" only as
#            the English file's values, never as JSX text.
#   SH-06/07 the recovery form's file-removal button and paste box are named
#            through t().
#   S11-064  no bundle's jobsPage.fieldMedian or hhMedian calls a takedown a
#            fill, in its own language, and the board's own chunk
#            (Jobs-*.js) no longer carries main's English fallback for it.
#   S14X-291 no bundle's jobsPage.fitRankingNote calls the order coverage, in
#            its own language.
#   S11-111  no bundle's jobsPage.dropRateLimited sends the reader to sign in.
#   SH-03    the German chunk carries agentConnect.pickerHeading, not the
#            English value.
#   AR-05    the German shared-view delete note says du, with no formal form.
#   FACTS-06 no bundle's entryLevelIndex.leadersHeading, and nothing in the
#            leaderboard chunk, tells a beginner where their chance is best.
#   BAKE     INFO until lane bake lands: what the prerendered
#            /entry-level-index heading and the baked /agents question say.
#   X1       INFO: the rest is proved in the suite.
#
# THE RECORD, as built (for the deploy message and the changelog): the UK
# pages say CV; the scanner's ATS explainer and tooltip no longer cite a
# Fortune 500 share, and the How It Works grid counts the checks it lists;
# the payment recovery form, the agents page's question and help lines, and
# the server test's report are in the reader's language; the board's median
# line says taken down for good, its for-you note names the keyword fit
# score, and its rate-limit line no longer offers signing in; the leaderboard
# heading names the share it is ranked on.
#
# READ-ONLY. GETs of the home page, /entry-level-index, /agents and their
# chunks. Nothing is posted.
echo "== 99zzzzzzz-fix1119-site-copy. bug reconcile 2026-11-19, site-copy lane: visitor copy in nine languages =="

rm -f /tmp/vd_f19sc_home.html /tmp/vd_f19sc_entry.js /tmp/vd_f19sc_enall.js /tmp/vd_f19sc_enjobs.js /tmp/vd_f19sc_jobs.js \
  /tmp/vd_f19sc_success.js /tmp/vd_f19sc_recovery.js /tmp/vd_f19sc_cand.js /tmp/vd_f19sc_eli.js \
  /tmp/vd_f19sc_eli.html /tmp/vd_f19sc_agents.html
for VDF19SC_L in en-GB de es fr hi nl pt tl; do rm -f "/tmp/vd_f19sc_loc_$VDF19SC_L.js"; done

curl -s -m 30 -A "$UA" "$SITE/" > /tmp/vd_f19sc_home.html
VDF19SC_MAIN=$(grep -ao '/assets/index-[^"]*\.js' /tmp/vd_f19sc_home.html | head -1)
[ -n "$VDF19SC_MAIN" ] && curl -s -m 60 -A "$UA" "$SITE$VDF19SC_MAIN" > /tmp/vd_f19sc_entry.js
VDF19SC_ENALL=$( { [ -f /tmp/vd_f19sc_entry.js ] && grep -aoE 'rb-en_all-[A-Za-z0-9_-]+\.js' /tmp/vd_f19sc_entry.js; } | head -1)
VDF19SC_ENJOBS=$( { [ -f /tmp/vd_f19sc_entry.js ] && grep -aoE 'rb-en_ns_jobsPage-[A-Za-z0-9_-]+\.js' /tmp/vd_f19sc_entry.js; } | head -1)
VDF19SC_SUCCESS=$( { [ -f /tmp/vd_f19sc_entry.js ] && grep -aoE '"\./Success-[A-Za-z0-9_-]+\.js' /tmp/vd_f19sc_entry.js; } | head -1 | sed 's/^"\.\///')
VDF19SC_ELI=$( { [ -f /tmp/vd_f19sc_entry.js ] && grep -aoE '"\./EntryLevelIndex-[A-Za-z0-9_-]+\.js' /tmp/vd_f19sc_entry.js; } | head -1 | sed 's/^"\.\///')
VDF19SC_JOBS=$( { [ -f /tmp/vd_f19sc_entry.js ] && grep -aoE 'assets/Jobs-[A-Za-z0-9_-]+\.js|"\./Jobs-[A-Za-z0-9_-]+\.js' /tmp/vd_f19sc_entry.js; } | head -1 | sed -e 's#^assets/##' -e 's/^"\.\///')
[ -n "$VDF19SC_ENALL" ] && curl -s -m 60 -A "$UA" "$SITE/assets/$VDF19SC_ENALL" > /tmp/vd_f19sc_enall.js
[ -n "$VDF19SC_ENJOBS" ] && curl -s -m 60 -A "$UA" "$SITE/assets/$VDF19SC_ENJOBS" > /tmp/vd_f19sc_enjobs.js
[ -n "$VDF19SC_SUCCESS" ] && curl -s -m 60 -A "$UA" "$SITE/assets/$VDF19SC_SUCCESS" > /tmp/vd_f19sc_success.js
[ -n "$VDF19SC_ELI" ] && curl -s -m 60 -A "$UA" "$SITE/assets/$VDF19SC_ELI" > /tmp/vd_f19sc_eli.js
[ -n "$VDF19SC_JOBS" ] && curl -s -m 60 -A "$UA" "$SITE/assets/$VDF19SC_JOBS" > /tmp/vd_f19sc_jobs.js

# The main-locale chunks: the loader map whose first key is "en-GB", as lng=chunk words.
VDF19SC_PAIRS=$(node -e '
const fs = require("fs");
let s = ""; try { s = fs.readFileSync("/tmp/vd_f19sc_entry.js", "utf8"); } catch { process.exit(0); }
const at = s.indexOf("{\"en-GB\":()=>");
if (at < 0) process.exit(0);
const map = s.slice(at, s.indexOf("}", at));
const out = [];
for (const m of map.matchAll(/(?:"([A-Za-z-]+)"|([A-Za-z]+)):\(\)=>[A-Za-z_$][\w$]*\(\(\)=>import\("\.\/([A-Za-z0-9_-]+\.js)"\)/g)) {
  const lng = m[1] || m[2];
  if (["en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"].includes(lng)) out.push(lng + "=" + m[3]);
}
console.log(out.join(" "));
')
for VDF19SC_P in $VDF19SC_PAIRS; do
  VDF19SC_L=${VDF19SC_P%%=*}
  VDF19SC_C=${VDF19SC_P#*=}
  curl -s -m 60 -A "$UA" "$SITE/assets/$VDF19SC_C" > "/tmp/vd_f19sc_loc_$VDF19SC_L.js"
done

# The recovery form: the Success chunk itself, or a chunk it imports.
VDF19SC_RECOVERY=""
if [ -s /tmp/vd_f19sc_success.js ]; then
  if grep -qF 'resumeRecovery.title' /tmp/vd_f19sc_success.js; then VDF19SC_RECOVERY=$VDF19SC_SUCCESS; cp /tmp/vd_f19sc_success.js /tmp/vd_f19sc_recovery.js
  else
    for VDF19SC_C in $(grep -aoE 'from"\./[A-Za-z0-9_-]+\.js"' /tmp/vd_f19sc_success.js | sed -E 's/^from"\.\/(.*)"$/\1/' | sort -u); do
      case "$VDF19SC_C" in index-*) continue;; esac
      rm -f /tmp/vd_f19sc_cand.js
      curl -s -m 30 -A "$UA" "$SITE/assets/$VDF19SC_C" > /tmp/vd_f19sc_cand.js
      if grep -qF 'resumeRecovery.title' /tmp/vd_f19sc_cand.js; then VDF19SC_RECOVERY=$VDF19SC_C; cp /tmp/vd_f19sc_cand.js /tmp/vd_f19sc_recovery.js; break; fi
    done
  fi
fi

# The baked pages, for the INFO lines lane bake will turn into claims.
curl -s -m 30 -A "$UA" "$SITE/entry-level-index" > /tmp/vd_f19sc_eli.html
curl -s -m 30 -A "$UA" "$SITE/agents" > /tmp/vd_f19sc_agents.html

VDF19SC_N_MAIN="$VDF19SC_MAIN" VDF19SC_N_ENALL="$VDF19SC_ENALL" VDF19SC_N_ENJOBS="$VDF19SC_ENJOBS" VDF19SC_N_SUCCESS="$VDF19SC_SUCCESS" \
VDF19SC_N_RECOVERY="$VDF19SC_RECOVERY" VDF19SC_N_ELI="$VDF19SC_ELI" VDF19SC_N_JOBS="$VDF19SC_JOBS" VDF19SC_N_PAIRS="$VDF19SC_PAIRS" node -e '
const fs = require("fs");
const rd = (p) => { try { return fs.readFileSync(p, "utf8"); } catch { return ""; } };
const E = process.env;
const say = (v, id, m) => console.log(v + "  " + id + " " + m);
const LNGS = ["en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
const entry = rd("/tmp/vd_f19sc_entry.js"), enall = rd("/tmp/vd_f19sc_enall.js"), enjobs = rd("/tmp/vd_f19sc_enjobs.js");
const recovery = rd("/tmp/vd_f19sc_recovery.js"), eli = rd("/tmp/vd_f19sc_eli.js"), jobs = rd("/tmp/vd_f19sc_jobs.js");
const loc = Object.fromEntries(LNGS.map((l) => [l, rd("/tmp/vd_f19sc_loc_" + l + ".js")]));

// L0: the layout.
const unread = [];
if (!E.VDF19SC_N_MAIN || !entry) unread.push("the entry (the home page names no readable /assets/index-*.js)");
else {
  if (!E.VDF19SC_N_ENALL || !enall) unread.push("the English bundle (the entry names no readable rb-en_all-*.js)");
  if (!E.VDF19SC_N_ENJOBS || !enjobs) unread.push("the board\x27s English namespace (no readable rb-en_ns_jobsPage-*.js)");
  if (!E.VDF19SC_N_SUCCESS) unread.push("the Success page (the entry names no Success-*.js)");
  else if (!E.VDF19SC_N_RECOVERY || !recovery) unread.push("the recovery form (neither the Success chunk nor a chunk it imports reads resumeRecovery.title)");
  if (!E.VDF19SC_N_ELI || !eli) unread.push("the Entry-Level Index page (no readable EntryLevelIndex-*.js)");
  if (!E.VDF19SC_N_JOBS || !jobs) unread.push("the board page (the entry names no readable Jobs-*.js)");
  const missing = LNGS.filter((l) => !loc[l] || !loc[l].includes("entryLevelIndex"));
  if (missing.length) unread.push("the main-locale chunk of " + missing.join(", ") + " (the loader map whose first key is en-GB names none that holds entryLevelIndex)");
}
if (unread.length) {
  say("FAIL", "L0", "could not read " + unread.join("; ") + ": the bundle layout moved, so this lane cannot be judged");
  process.exit(0);
}
say("INFO", "L0", "chunks read: " + [E.VDF19SC_N_MAIN.replace("/assets/", ""), E.VDF19SC_N_ENALL, E.VDF19SC_N_ENJOBS, E.VDF19SC_N_RECOVERY, E.VDF19SC_N_ELI, E.VDF19SC_N_JOBS].join(", ") + ", and " + E.VDF19SC_N_PAIRS);

/** Every value a bundle gives one key, quoted keys (JSON) or bare (an object literal). */
const values = (src, key) => {
  const out = [];
  const re = new RegExp("[{,]\"?" + key + "\"?:([\"\x27`])((?:(?!\\1)[^\\\\]|\\\\.)*)\\1", "g");
  for (const m of src.matchAll(re)) out.push(m[2]);
  return out;
};
const BUNDLES = [["en (rb-en_all)", "en", enall], ["en (rb-en_ns_jobsPage)", "en", enjobs], ...LNGS.map((l) => [l, l, loc[l]])];

// L1: the stage.
const marks = {
  "the en-GB chunk\x27s CV line": loc["en-GB"].includes("Live openings matching this CV"),
  "the German chunk\x27s picker heading": /[{,]"?pickerHeading"?:/.test(loc.de),
  "the recovery form\x27s file-removal name": recovery.includes("resumeRecovery.removeFile"),
  "the leaderboard\x27s new heading": eli.includes("largest early-career share"),
};
const on = Object.keys(marks).filter((k) => marks[k]);
const live = on.length === Object.keys(marks).length;
if (live) say("PASS", "L1", "all four of the lane\x27s marks are published: the merge carrying fix/1119-site-copy published");
else if (on.length) say("FAIL", "L1", "only " + on.join(", ") + " published, not " + Object.keys(marks).filter((k) => !marks[k]).join(", ") + ": the site was not built from one commit of the lane");
else say("INFO", "L1", "none of the lane\x27s four marks is published: the merge has not published, so the lane\x27s claims below are INFO");

const verdict = (id, holds, what, why) => {
  if (live) say(holds ? "PASS" : "FAIL", id, what + (holds ? "" : " — but " + why));
  else say("INFO", id, what + ": not yet published (" + (holds ? "already holds today" : "today: " + why) + ")");
};

// ORPH-06: a Fortune 500 share, in the entry or any bundle read.
const FORTUNE = /Fortune[\s-]?500/i;
const fortune = [["the entry", entry], ...BUNDLES.map(([n, , s]) => [n, s])].filter(([, s]) => FORTUNE.test(s)).map(([n]) => n);
verdict("ORPH-06", fortune.length === 0, "the scanner\x27s ATS explainer and tooltip cite no Fortune 500 share in any language", "a Fortune 500 share is still in " + fortune.join(", "));

// L4-16: the UK pages say CV.
const gbNoun = ["matching this resume", "Scan your resume first"].filter((s) => loc["en-GB"].includes(s));
verdict("L4-16", gbNoun.length === 0, "the en-GB bundle says CV on the free report\x27s live openings and the board\x27s fit prompt", "the en-GB chunk still holds " + gbNoun.map((s) => JSON.stringify(s)).join(", "));

// ORPH-11b: the mode labels as JSX text, not the English file\x27s values.
const jsx = [["Upload File", "uploadFile"], ["Paste Text", "pasteText"], ["Browse Files", "browseFiles"]]
  .filter(([text, key]) => new RegExp("(?<!" + key + "\"?:)\"" + text + "\"").test(recovery)).map(([text]) => text);
verdict("ORPH-11b", jsx.length === 0, "the recovery form names its modes and file button through t()", E.VDF19SC_N_RECOVERY + " still renders " + jsx.map((s) => JSON.stringify(s)).join(", ") + " as text");

// SH-06/07: the two controls with no name of their own.
const named = ["removeFile", "pastePlaceholder"].filter((k) => new RegExp("\"aria-label\":[A-Za-z_$][\\w$]*\\(\"resumeRecovery\\." + k + "\"\\)").test(recovery));
verdict("SH-06/07", named.length === 2, "the recovery form\x27s file-removal button and paste box have names through t()", (named.length ? "only " + named.join(", ") + " is" : "neither is") + " named");

// S11-064, S14X-291, S11-111, FACTS-06: per-language words, per bundle.
const FILLED = { en: /\bfill(?:ed|s|ing)?\b/i, "en-GB": /\bfill(?:ed|s|ing)?\b/i, de: /besetz/i, es: /\bcubr|\bcubiert/i, fr: /pourvu/i, hi: /भर (?:जाते|जाती|गए|गई|दिए)/, nl: /vervuld|ingevuld|\bbezet/i, pt: /preench/i, tl: /napupunan|napunan|mapunan/i };
const COVERAGE = { en: /coverage|deterministic/i, "en-GB": /coverage|deterministic/i, de: /Abdeckung|deterministisch/i, es: /cobertura|determinista/i, fr: /couverture|déterministe/i, hi: /कवरेज|नियतात्मक/, nl: /dekking|deterministisch/i, pt: /cobertura|determinístic/i, tl: /coverage|deterministiko/i };
const SIGN_IN = { en: /sign(?:ing)?[\s-]in|log[\s-]?in/i, "en-GB": /sign(?:ing)?[\s-]in|log[\s-]?in/i, de: /melde dich an|anmelden|einloggen/i, es: /inicia(?:r)? sesión/i, fr: /connectez-vous|vous connecter|connexion/i, hi: /साइन इन|लॉग इन/, nl: /log in|inloggen|aanmelden/i, pt: /faça login|fazer login|entre na sua conta/i, tl: /sign[\s-]in|mag-log in/i };
const ODDS = { en: /\bbest chance|\bchance\b/i, "en-GB": /\bbest chance|\bchance\b/i, de: /\bChancen?\b/i, es: /posibilidad/i, fr: /\bchances?\b/i, hi: /मौका|संभावना/, nl: /\bkans(?:en)?\b/i, pt: /\bchances?\b/i, tl: /tsansa|pagkakataon/i };
const judge = (keys, words, need) => {
  const bad = [], unseen = [];
  for (const [name, lng, src] of BUNDLES) {
    if (need && !need(name)) continue;
    for (const k of keys) {
      const vs = values(src, k);
      if (!vs.length) { unseen.push(name + " " + k); continue; }
      for (const v of vs) if (words[lng].test(v)) bad.push(name + " " + k + ": " + JSON.stringify(v.slice(0, 70)));
    }
  }
  return { bad, unseen };
};
const report = (id, what, r) => {
  if (r.unseen.length) say("FAIL", id, "no value to judge for " + r.unseen.join(", ") + ": the bundle layout moved, so the claim cannot be judged");
  else verdict(id, r.bad.length === 0, what, r.bad.join("; "));
};
const jobsBundles = () => true;
const s11064 = judge(["fieldMedian", "hhMedian"], FILLED, jobsBundles);
// The English half: the inline default of both renderers, in the board chunk.
if (/Half of these roles are filled by day/.test(jobs)) s11064.bad.push(E.VDF19SC_N_JOBS + " (the fieldMedian English fallback)");
report("S11-064", "no language\x27s jobsPage.fieldMedian or hhMedian, and no English fallback in the board\x27s chunk, calls a takedown a fill", s11064);
report("S14X-291", "no language\x27s jobsPage.fitRankingNote calls the order coverage", judge(["fitRankingNote"], COVERAGE, jobsBundles));
report("S11-111", "no language\x27s jobsPage.dropRateLimited sends the reader to sign in", judge(["dropRateLimited"], SIGN_IN, jobsBundles));
const odds = judge(["leadersHeading"], ODDS, (n) => n !== "en (rb-en_ns_jobsPage)");
if (ODDS.en.test(eli)) odds.bad.push(E.VDF19SC_N_ELI + " (the page\x27s own English and fallback)");
report("FACTS-06", "no language\x27s leaderboard heading tells a beginner where their chance is best", odds);

// SH-03: the German question.
const enPick = values(enall, "pickerHeading")[0] || "Which agent do you use?";
const dePick = values(loc.de, "pickerHeading");
verdict("SH-03", dePick.length > 0 && dePick.every((v) => v !== enPick), "the German chunk asks which agent in German (" + JSON.stringify(dePick[0] || "") + ")", dePick.length ? "its value is the English one" : "the German chunk carries no agentConnect.pickerHeading");

// AR-05: the German delete note.
const note = values(loc.de, "sharedViewDeleteNote");
const FORMAL = /(?<!^|[.!?:;„“"(\n]\s*)(?<![A-Za-zÄÖÜäöüß])(?:Sie|Ihnen|Ihr|Ihre|Ihren|Ihrem|Ihrer|Ihres)(?![A-Za-zÄÖÜäöüß])/;
const DU = /(?<![A-Za-zÄÖÜäöüß])[dD](?:u|ich|ir|ein|eine|einen|einem|einer|eines)(?![A-Za-zÄÖÜäöüß])/;
if (!note.length) say("FAIL", "AR-05", "the German chunk carries no success.sharedViewDeleteNote: the bundle layout moved, so the claim cannot be judged");
else verdict("AR-05", note.every((v) => !FORMAL.test(v) && DU.test(v)), "the German shared-view delete note speaks to the buyer as du", "it still uses the formal register: " + JSON.stringify(note[0].slice(0, 90)));

// BAKE: INFO until lane bake lands.
const eliHtml = rd("/tmp/vd_f19sc_eli.html"), agentsHtml = rd("/tmp/vd_f19sc_agents.html");
const bakedOdds = (eliHtml.match(/[^<>]{0,60}\bbest chance[^<>]{0,40}/i) || [""])[0].trim();
const bakedShare = eliHtml.includes("largest early-career share");
say("INFO", "BAKE", "the prerendered /entry-level-index " + (bakedOdds ? "still tells a beginner their chance (" + JSON.stringify(bakedOdds) + "): lane bake owns scripts/prerender-seo.mjs" : bakedShare ? "heads its leaderboard by the share it is ranked on" : "holds neither heading (" + eliHtml.length + " bytes read)") + "; the baked /agents " + (agentsHtml.includes(enPick) ? "asks " + JSON.stringify(enPick) + " in English, as the bake writes the English page" : "holds no question the English file holds (" + agentsHtml.length + " bytes read)"));

say("INFO", "X1", "the rest is proved in the suite: the-uk-pages-say-cv-and-every-key-a-page-asks-for-exists, the-homepage-claims-no-fortune-500-share-and-no-unpublished-review, the-recovery-form-labels-its-two-modes-in-the-readers-language, german-addresses-the-reader-one-way, the-field-curve-says-taken-down-not-filled-in-nine-languages, the-for-you-note-calls-the-score-a-fit-score-not-coverage, the-agents-page-asks-which-agent-in-the-readers-language, seo-react-entry-level-heading-says-ranked-by-share, and src/i18n/index.test.ts");
'
