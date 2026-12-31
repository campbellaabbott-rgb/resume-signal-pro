/**
 * Text normalisation for the self-post checks (design §4): every phrase rule
 * reads the poster's title + description + pay note through these views, so
 * `crypt0`, `w​hatsapp` (zero-width), `W h a t s A p p`, `bіtcoin` (Cyrillic і)
 * and `TELEGRAM` all meet the same pattern.
 *
 * Views (all lower case, accents stripped from Latin letters, zero-width gone,
 * Cyrillic/Greek lookalikes folded to Latin, whitespace collapsed):
 *   plain    the text as written
 *   squashed runs of single letters split by a space/dot/dash joined up
 *   leetA    squashed, with digits/symbols inside a lettered word folded (1→i, 7→t)
 *   leetB    the same with the other common readings (1→l, 7→y)
 * Pure: no I/O.
 */

const ZERO_WIDTH = /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0]/gu;

/** Cyrillic and Greek letters that render like a Latin letter (lower case, after toLowerCase). */
const HOMOGLYPHS: Record<string, string> = {
  // Cyrillic
  "а": "a", "б": "b", "в": "b", "г": "r", "д": "d", "е": "e", "ё": "e", "ж": "x", "з": "3", "и": "u", "й": "u",
  "к": "k", "л": "n", "м": "m", "н": "h", "о": "o", "п": "n", "р": "p", "с": "c", "т": "t", "у": "y", "ф": "f",
  "х": "x", "ц": "u", "ч": "4", "ш": "w", "щ": "w", "ъ": "b", "ы": "bl", "ь": "b", "э": "e", "ю": "io", "я": "r",
  "є": "e", "і": "i", "ї": "i", "ј": "j", "ѕ": "s", "ԁ": "d", "ӏ": "l", "ү": "y", "һ": "h", "ԛ": "q", "ԝ": "w",
  "ɡ": "g", "ɑ": "a", "ο": "o",
  // Greek
  "α": "a", "β": "b", "γ": "y", "δ": "d", "ε": "e", "ζ": "z", "η": "n", "θ": "o", "ι": "i", "κ": "k", "λ": "l",
  "μ": "u", "ν": "v", "ξ": "e", "π": "n", "ρ": "p", "σ": "o", "ς": "c", "τ": "t", "υ": "u", "φ": "f", "χ": "x",
  "ψ": "w", "ω": "w", "ά": "a", "έ": "e", "ή": "n", "ί": "i", "ό": "o", "ύ": "u", "ώ": "w",
  // Latin oddities NFKC keeps
  "ß": "ss", "ı": "i", "ł": "l", "ø": "o", "đ": "d", "æ": "ae", "œ": "oe", "ŀ": "l",
  // Latin small capitals (NFKC keeps them)
  "ᴀ": "a", "ʙ": "b", "ᴄ": "c", "ᴅ": "d", "ᴇ": "e", "ꜰ": "f", "ɢ": "g", "ʜ": "h", "ɪ": "i", "ᴊ": "j", "ᴋ": "k", "ʟ": "l",
  "ᴍ": "m", "ɴ": "n", "ᴏ": "o", "ᴘ": "p", "ʀ": "r", "ꜱ": "s", "ᴛ": "t", "ᴜ": "u", "ᴠ": "v", "ᴡ": "w", "ʏ": "y", "ᴢ": "z",
  // Armenian lower-case look-alikes
  "օ": "o", "ս": "u", "հ": "h", "ո": "n", "ց": "g", "զ": "q",
};
// Cherokee capitals that read as Latin, and their lower-case forms (toLowerCase maps U+13A0.. to U+AB70..).
for (const [ch, lat] of Object.entries({ "Ꭺ": "a", "Ᏼ": "b", "Ꮯ": "c", "Ꭼ": "e", "Ꮐ": "g", "Ꮋ": "h", "Ꭵ": "i", "Ꭻ": "j", "Ꮶ": "k", "Ꮮ": "l", "Ꮇ": "m", "Ꮎ": "o", "Ꮲ": "p", "Ꮪ": "s", "Ꭲ": "t", "Ꮩ": "v", "Ꮃ": "w", "Ꮓ": "z" })) {
  HOMOGLYPHS[ch] = lat;
  HOMOGLYPHS[String.fromCodePoint(ch.codePointAt(0)! + 0x97d0)] = lat;
}
const HOMOGLYPH_RE = new RegExp(`[${Object.keys(HOMOGLYPHS).join("")}]`, "gu");

/** Lower-case, NFKC, zero-width removal, homoglyph folding, Latin accents stripped, spaces collapsed. */
export function foldText(input: string): string {
  let s = String(input ?? "").normalize("NFKC").replace(ZERO_WIDTH, "").toLowerCase();
  s = s.replace(HOMOGLYPH_RE, (c) => HOMOGLYPHS[c] ?? c).replace(/[’‘`´ʼ]/g, "'").replace(/[“”„«»]/g, '"').replace(/[‐‑‒–—―−]/g, "-");
  // Strip accents from Latin letters only: Devanagari vowel signs are marks too and must stay.
  s = s.normalize("NFD").replace(/([a-z])[\u0300-\u036f]+/g, "$1").normalize("NFC");
  return s.replace(/[\t\r\f\v ]+/g, " ").replace(/ *\n[\n ]*/g, "\n").trim();
}

/** `w h a t s a p p`, `t.e.l.e.g.r.a.m`, `s-s-n` → one word. Three or more single letters/digits in a row. */
export function squashSpacedLetters(s: string): string {
  return s.replace(/(?<![\p{L}\p{N}])(?:[\p{L}\p{N}][ .\-_*·|/]{1,2}){2,}[\p{L}\p{N}](?![\p{L}\p{N}])/gu, (run) => {
    // A run of digits only ("1 2 3", a phone number) is not a hidden word.
    if (!/\p{L}/u.test(run)) return run;
    return run.replace(/[ .\-_*·|/]/g, "");
  });
}

function leet(s: string, one: string, seven: string): string {
  return s.replace(/[\p{L}\p{N}@$|!]+/gu, (w) => {
    if (!/[a-z]/.test(w) || !/[0-9@$|!]/.test(w)) return w;
    // A word that is mostly digits ("2026", "5k", "24h", "h1b") is not leetspeak.
    const letters = (w.match(/[a-z]/g) ?? []).length;
    if (letters < (w.length - letters)) return w;
    return w.replace(/0/g, "o").replace(/1/g, one).replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s")
      .replace(/7/g, seven).replace(/8/g, "b").replace(/@/g, "a").replace(/\$/g, "s").replace(/[|!]/g, "i");
  });
}

export interface TextViews {
  plain: string;
  squashed: string;
  leetA: string;
  leetB: string;
}

export function textViews(input: string): TextViews {
  const plain = foldText(input);
  // Also join letters split by in-word punctuation: "Tele-gram", "Te.le.gr.am", "Tel_egram", "Whats|App".
  // An email address keeps its dots (its domain is evidence of its own).
  const squashed = squashSpacedLetters(plain).replace(/\S+/g, (tok) => tok.includes("@") ? tok.replace(/(?<=\p{L})[-_|*·]+(?=\p{L})/gu, "") : tok.replace(/(?<=\p{L})[-._|*/·]+(?=\p{L})/gu, ""));
  return { plain, squashed, leetA: leet(squashed, "i", "t"), leetB: leet(squashed, "l", "y") };
}

export const VIEW_NAMES = ["plain", "squashed", "leetA", "leetB"] as const;

/**
 * Clauses: the unit a negation ("we never ask for a fee") covers. Split on
 * sentence ends, semicolons, line breaks and a ", but"/", however" turn.
 */
export function clauses(view: string): string[] {
  return view.split(/(?<=[.!?。।])\s+|[;\n•]+|,\s*(?:but|however|aber|pero|mais|maar|mas|pero)\s/u).map((c) => c.trim()).filter(Boolean);
}

/** Letters-and-digits skeleton used for names and domains: `Acme Robotics, Inc.` → `acmerobotics`. */
export function nameKey(s: string): string {
  return foldText(s).replace(/\b(inc|llc|ltd|limited|gmbh|bv|b\.v|sa|s\.a|sarl|srl|plc|pty|co|corp|corporation|company|group|holdings|pvt|private)\b\.?/g, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
}
