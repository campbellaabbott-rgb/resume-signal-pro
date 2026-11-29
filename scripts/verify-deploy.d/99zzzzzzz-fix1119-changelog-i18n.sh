# shellcheck shell=bash
# ── 99zzzzzzz-fix1119-changelog-i18n. THE BUG RECONCILE OF 2026-11-19, LANE
# CHANGELOG-I18N (branch fix/1119-changelog-i18n): NEW-COPY-I18N-01, which is
# the 18 November sweep's SH-04. Eight older changelog entries (industry
# detection three times, the data and AI split, the market cards, the gap and
# tenure card, the keyword ordering, the phrase-aware matcher) were served in
# English to the German, Spanish, French, Hindi, Dutch, Portuguese and Tagalog
# /changelog. The lane translates them in those seven files. It changes no
# function and no migration; the merge publishes it with the site.
#
# Named 99zzzzzzz-fix1119-* so it sorts after every 99zzzzzz-* file in byte
# order and under a locale that ignores the dash.
#
# THE CHUNK, read from production, never assumed: / names the entry
# (/assets/index-*.js), and the entry names every German string chunk
# (de-XXXXXXXX.js). The German changelog is the one that exports
# changelogEntries. Each of the eight is read at its own key, its title as the
# string literal that key holds, never matched anywhere in the chunk; the
# whole chunk is then searched for the English wordings as well, so an English
# copy under another key is seen too.
#
# THE ENGLISH WORDINGS: each entry's title in the English file, plus the
# shorter English title the keyword-ordering entry carried in the other files
# (no English file ever served that one, so equality with en.json alone would
# miss it). They are read from the English changelog chunk the entry names, as
# it is served, and the shorter one is written here.
#
# THE STAGE: the German changelog serves a translated title for at least one
# of the eight. Until it does, the claim is INFO ("not yet published"); from
# then on it is PASS or FAIL, and a chunk with some of the eight translated
# and some still English is a FAIL (not one commit of the lane).
#
# THE CLAIMS, one line each:
#   L0  the entry, the German and English changelog chunks and the eight keys
#       in both can be read (FAIL when the layout moved).
#   L1  the stage.
#   NEW-COPY-I18N-01  the live German changelog holds no English title of the
#       eight entries.
#   X1  INFO: the other six languages, every description and every other
#       entry are proved in the suite (the-eight-older-changelog-entries-are-
#       translated, no-changelog-entry-reads-in-english-on-a-translated-page).
#
# READ-ONLY. GETs of /, the entry and the German and English string chunks it
# names. Nothing is posted.
echo "== 99zzzzzzz-fix1119-changelog-i18n. bug reconcile, changelog-i18n lane: the eight older entries in German =="

rm -rf /tmp/vd_fci_home.html /tmp/vd_fci_entry.js /tmp/vd_fci_names.txt /tmp/vd_fci_c
mkdir -p /tmp/vd_fci_c
curl -s -m 30 "$SITE/" > /tmp/vd_fci_home.html
VDFCI_ENTRY=$(grep -ao '/assets/index-[A-Za-z0-9_-]*\.js' /tmp/vd_fci_home.html | head -1)
[ -n "$VDFCI_ENTRY" ] && curl -s -m 60 "$SITE$VDFCI_ENTRY" > /tmp/vd_fci_entry.js
# The German and English chunks the entry names: one of each is the changelog.
[ -s /tmp/vd_fci_entry.js ] && grep -ao '\(\./\|assets/\)\(de\|en\)-[A-Za-z0-9_-]\{8\}\.js' /tmp/vd_fci_entry.js | sed -E 's#^(\./|assets/)##' | sort -u > /tmp/vd_fci_names.txt
[ -s /tmp/vd_fci_names.txt ] && xargs -P 6 -I{} curl -s -m 60 -o /tmp/vd_fci_c/{} "$SITE/assets/{}" < /tmp/vd_fci_names.txt

VDFCI_N_ENTRY="$VDFCI_ENTRY" node -e '
const fs = require("fs");
const rd = (p) => { try { return fs.readFileSync(p, "utf8"); } catch { return ""; } };
const E = process.env;
const say = (v, id, m) => console.log(v + "  " + id + " " + m);
const DIR = "/tmp/vd_fci_c/";
const FILES = (() => { try { return fs.readdirSync(DIR).filter((f) => /^(de|en)-[A-Za-z0-9_-]{8}\.js$/.test(f)).sort(); } catch { return []; } })();
const EIGHT = ["industryDetectionAccuracy", "dataAiIndustrySplit", "industryDetectionAccuracy8Fixes", "marketIntelligenceCards",
  "resumeTimelineAnalysis", "gatedKeywordGap", "phraseAwareKeywordMatching", "roleLockDetection"];
// The keyword-ordering entry carried this shorter English title in the other files.
const SHORTER = { gatedKeywordGap: ["Keywords now sorted by how often they appear in job postings"] };

// A string literal as esbuild prints one, in any quote; throws on a template expression.
function str(s, i) {
  const q = s[i]; let out = ""; i++;
  if (q !== "\"" && q !== "\x27" && q !== "`") throw new Error("no string at " + i);
  while (i < s.length) {
    const c = s[i];
    if (c === q) return out;
    if (c === "\\") {
      const n = s[i + 1];
      if (n === "n") out += "\n"; else if (n === "t") out += "\t"; else if (n === "r") out += "\r";
      else if (n === "x") { out += String.fromCharCode(parseInt(s.substr(i + 2, 2), 16)); i += 4; continue; }
      else if (n === "u") {
        if (s[i + 2] === "{") { const j = s.indexOf("}", i + 3); out += String.fromCodePoint(parseInt(s.slice(i + 3, j), 16)); i = j + 1; continue; }
        out += String.fromCharCode(parseInt(s.substr(i + 2, 4), 16)); i += 6; continue;
      }
      else if (n === "\n") { /* a line continuation */ }
      else out += n;
      i += 2; continue;
    }
    if (q === "`" && c === "$" && s[i + 1] === "{") throw new Error("a template expression at " + i);
    out += c; i++;
  }
  throw new Error("an unterminated string");
}
// The title an entry key holds: <key>:{title:"..."}, the key bare or quoted.
function titleAt(t, key) {
  const m = new RegExp("[{,]\\s*(?:" + key + "|\"" + key + "\"):\\s*\\{\\s*(?:title|\"title\"):\\s*").exec(t);
  if (!m) return null;
  try { return str(t, m.index + m[0].length); } catch { return null; }
}
const isChangelog = (t) => /\bas changelogEntries\b|[{,]changelogEntries:/.test(t) && !/\bas jobsPage\b/.test(t);
const changelogOf = (lng) => FILES.filter((f) => f.startsWith(lng + "-")).map((f) => [f, rd(DIR + f)]).filter(([, t]) => isChangelog(t));
const DE = changelogOf("de"), EN = changelogOf("en");

// L0: the layout.
const unread = [];
if (!E.VDFCI_N_ENTRY) unread.push("the entry (/ names no /assets/index-*.js)");
else if (!FILES.length) unread.push("any German or English string chunk the entry names");
else {
  if (DE.length !== 1) unread.push(DE.length ? "one German changelog (" + DE.length + " chunks export changelogEntries: " + DE.map(([f]) => f).join(", ") + ")" : "the German changelog (no de-*.js chunk the entry names exports changelogEntries)");
  if (EN.length !== 1) unread.push(EN.length ? "one English changelog (" + EN.length + " chunks export changelogEntries: " + EN.map(([f]) => f).join(", ") + ")" : "the English changelog (no en-*.js chunk the entry names exports changelogEntries)");
}
const deText = DE.length === 1 ? DE[0][1] : "", enText = EN.length === 1 ? EN[0][1] : "";
const de = {}, en = {};
if (!unread.length) {
  for (const k of EIGHT) { de[k] = titleAt(deText, k); en[k] = titleAt(enText, k); }
  const noDe = EIGHT.filter((k) => de[k] === null), noEn = EIGHT.filter((k) => en[k] === null);
  if (noDe.length) unread.push("the title of " + noDe.join(", ") + " in the German changelog " + DE[0][0]);
  if (noEn.length) unread.push("the title of " + noEn.join(", ") + " in the English changelog " + EN[0][0]);
}
if (unread.length) {
  say("FAIL", "L0", "could not read " + unread.join("; ") + ": the bundle layout moved, so the lane cannot be judged");
  process.exit(0);
}
say("INFO", "L0", "chunks read: the entry " + E.VDFCI_N_ENTRY.replace("/assets/", "") + ", the German changelog " + DE[0][0] + ", the English changelog " + EN[0][0] + "; the eight keys in both");

// The English wordings of each of the eight, and what the German chunk serves.
const WORDINGS = Object.fromEntries(EIGHT.map((k) => [k, [en[k], ...(SHORTER[k] || [])]]));
const english = EIGHT.filter((k) => WORDINGS[k].includes(de[k]));
const translated = EIGHT.filter((k) => !english.includes(k));
const elsewhere = EIGHT.filter((k) => !english.includes(k) && WORDINGS[k].some((w) => deText.includes(w)));

// L1: the stage.
const live = translated.length > 0;
if (live) say("PASS", "L1", "the German changelog serves a translated title for " + translated.length + " of the eight: the merge carrying the lane published");
else say("INFO", "L1", "the German changelog serves all eight in English: the merge carrying the lane has not published, so the claim below is INFO");

// NEW-COPY-I18N-01.
const why = [english.length ? english.map((k) => k + " (" + JSON.stringify(de[k]) + ")").join(", ") + " still carr" + (english.length === 1 ? "ies" : "y") + " the English title" : "",
  elsewhere.length ? "the chunk still holds the English title of " + elsewhere.join(", ") + " elsewhere in its text" : ""].filter(Boolean).join("; ");
const what = "the live German changelog holds no English title of the eight older entries (industry detection three times, the data and AI split, the market cards, the gap and tenure card, the keyword ordering, the phrase-aware matcher)";
if (live) say(why ? "FAIL" : "PASS", "NEW-COPY-I18N-01", what + (why ? " — but " + why : ""));
else say("INFO", "NEW-COPY-I18N-01", what + ": not yet published (today: " + (why || "already holds") + ")");

say("INFO", "X1", "proved in the suite, not from outside: the other six languages, every description and every other entry (the-eight-older-changelog-entries-are-translated, no-changelog-entry-reads-in-english-on-a-translated-page)");
'
