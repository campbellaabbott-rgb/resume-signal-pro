// Deterministic, rule-based simulation of how a real ATS text parser would read
// this resume — NOT an AI judgment call. Every check here is a mechanical pattern
// match against the same extracted text the AI analysis also sees, so results are
// reproducible and explainable: "we found 0 date patterns" is a fact, not a guess.
// This exists specifically to give a more honest signal than an LLM's holistic ATS
// score, which estimates compatibility but can't actually tell you what a real
// parser extracted.

export type ParseCheckStatus = "pass" | "warning" | "fail";

export interface ParseCheckResult {
  id: string;
  label: string;
  status: ParseCheckStatus;
  detail: string;
  /**
   * The same finding as translation keys (S14X-057): the free report says it
   * in the reader's language from `key` (the check) and `detailKey` (which
   * branch fired) with `vars`; a section list in vars is a list of section
   * ids. `label` and `detail` stay English for the paid report and the
   * server copy of this file.
   */
  key: string;
  detailKey: string;
  vars?: Record<string, string | number | string[]>;
}

export interface AtsParseSimulationResult {
  overallConfidence: number; // 0-100, deterministic — see computeOverallConfidence
  checks: ParseCheckResult[];
}

const SECTION_PATTERNS: { id: string; label: string; pattern: RegExp }[] = [
  { id: "summary", label: "Summary / Objective", pattern: /\b(summary|profile|objective|about me)\b/i },
  { id: "experience", label: "Experience", pattern: /\b(experience|employment history|work history|professional experience)\b/i },
  { id: "education", label: "Education", pattern: /\b(education|academic background)\b/i },
  { id: "skills", label: "Skills", pattern: /\b(skills|technical skills|core competencies|key skills)\b/i },
];

const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
// The phone number is read by the scanners' rule (SCAN-03): hasPhoneNumber below.
const LINKEDIN_PATTERN = /linkedin\.com\/in\/[A-Za-z0-9-]+/i;

// Matches "Jan 2020", "January 2020", "01/2020", "2020-2023", "2020 - Present", etc.
const DATE_PATTERN = /\b(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{4}|\d{1,2}\/\d{4}|\d{4}\s*[-–—to]+\s*(?:present|current|\d{4})|\b(19|20)\d{2}\b)/gi;

// U+FFFD (replacement character) appears when a PDF's font encoding can't be
// mapped to a real Unicode codepoint — the same failure mode a real ATS text
// extractor would hit, since most use the same category of PDF text layer.
const BROKEN_ENCODING_PATTERN = /�/g;

// Private Use Area codepoints (U+E000–U+F8FF) are where icon fonts (FontAwesome,
// Material Icons, etc.) map their glyphs. Many resume templates — Canva's in
// particular — use an icon font to render the phone/email/LinkedIn icons next to
// contact info. A real text extractor doesn't render the glyph, it emits the raw
// codepoint, which shows up as nothing, a tofu box, or a stray character right
// next to your contact details. Distinct from BROKEN_ENCODING_PATTERN: this is a
// valid Unicode codepoint, so it never produces U+FFFD — it just isn't text.
const PRIVATE_USE_AREA_PATTERN = /[\uE000-\uF8FF]/g;

// ── Section headings in the report's languages (SCAN-03) ─────────────────
// The scanners' tables (free-keyword-scan/resume-structure.ts SECTION_WORDS
// and NOT_A_HEADING, which a test holds equal to these), carried here because
// generate-ats-defense bundles this file whole. A good German, Spanish or
// French CV was failed for "no standard section headers" because only the
// English words above were read.
export type SectionWordsOf = { summary: readonly string[]; experience: readonly string[]; education: readonly string[]; skills: readonly string[] };
export const SECTION_WORDS: Record<string, SectionWordsOf> = {
  es: {
    summary: ["resumen", "perfil", "perfil profesional", "objetivo", "sobre mí", "extracto"],
    experience: ["experiencia", "experiencias", "empleo", "empleos", "historial laboral", "trayectoria", "carrera profesional"],
    education: ["educación", "formación", "estudios", "título", "titulación", "universidad", "licenciatura", "grado", "máster", "maestría", "doctorado"],
    skills: ["habilidades", "competencias", "conocimientos", "tecnologías", "técnico", "técnica", "técnicos", "técnicas", "herramientas"],
  },
  fr: {
    summary: ["profil", "profil professionnel", "résumé", "à propos", "objectif", "accroche"],
    experience: ["expérience", "expériences", "emploi", "emplois", "parcours professionnel", "carrière"],
    education: ["éducation", "formation", "formations", "études", "diplôme", "diplômes", "université", "licence", "master", "doctorat"],
    skills: ["compétences", "connaissances", "technologies", "technique", "techniques", "outils", "savoir-faire"],
  },
  de: {
    summary: ["profil", "-profil", "zusammenfassung", "über mich", "zielsetzung"],
    experience: ["-erfahrung", "-erfahrungen", "beschäftigung", "werdegang", "laufbahn", "karriere"],
    education: ["-ausbildung", "bildungsweg", "schulbildung", "-studium", "abschluss", "-universität", "-hochschule", "bachelor", "master", "diplom"],
    skills: ["-kenntnisse", "-fähigkeiten", "-kompetenzen", "kompetenz", "technologien", "technisch", "technische", "technischen", "werkzeuge"],
  },
  pt: {
    summary: ["resumo", "perfil", "perfil profissional", "objetivo", "sobre mim"],
    experience: ["experiência", "experiências", "emprego", "empregos", "histórico profissional", "trajetória", "carreira"],
    education: ["educação", "formação", "escolaridade", "graduação", "universidade", "faculdade", "bacharelado", "licenciatura", "mestrado", "doutorado"],
    skills: ["habilidades", "competências", "conhecimentos", "tecnologias", "técnico", "técnica", "técnicos", "técnicas", "ferramentas"],
  },
  nl: {
    summary: ["profiel", "samenvatting", "over mij", "persoonlijk profiel"],
    experience: ["-ervaring", "werkgeschiedenis", "loopbaan", "carrière"],
    education: ["-opleiding", "-opleidingen", "onderwijs", "diploma", "universiteit", "hogeschool", "bachelor", "master"],
    skills: ["-vaardigheden", "competenties", "kennis", "technologieën", "technisch", "technische", "hulpmiddelen"],
  },
  it: {
    summary: ["profilo", "profilo professionale", "sommario", "riepilogo", "obiettivo", "chi sono"],
    experience: ["esperienza", "esperienze", "impiego", "carriera", "percorso professionale"],
    education: ["istruzione", "formazione", "laurea", "università", "diploma", "master", "dottorato", "titolo di studio"],
    skills: ["competenze", "conoscenze", "capacità", "tecnologie", "tecnico", "tecnica", "tecnici", "tecniche", "strumenti"],
  },
  hi: {
    summary: ["सारांश", "प्रोफ़ाइल", "प्रोफाइल", "परिचय", "उद्देश्य"],
    experience: ["अनुभव", "रोज़गार", "रोजगार", "करियर"],
    education: ["शिक्षा", "डिग्री", "विश्वविद्यालय", "महाविद्यालय", "कॉलेज", "स्नातक"],
    skills: ["कौशल", "तकनीकी", "तकनीक", "उपकरण"],
  },
  tl: {
    summary: ["buod", "layunin", "tungkol sa akin", "pagpapakilala"],
    experience: ["karanasan", "trabaho", "hanapbuhay"],
    education: ["edukasyon", "pag-aaral", "unibersidad", "kolehiyo", "paaralan"],
    skills: ["kasanayan", "kakayahan", "teknikal"],
  },
};

// Section words that also open a line that is not a heading: a school, a
// degree ("Universidad de Sevilla", "Master in Finance").
export const NOT_A_HEADING = new Set([
  "universidad", "université", "università", "universidade", "universiteit", "-universität", "-hochschule", "hogeschool", "faculdade",
  "unibersidad", "kolehiyo", "paaralan", "विश्वविद्यालय", "महाविद्यालय", "कॉलेज",
  "título", "titulación", "licenciatura", "grado", "máster", "maestría", "doctorado", "licence", "master", "doctorat", "diplôme", "diplômes",
  "bachelor", "diplom", "abschluss", "laurea", "diploma", "dottorato", "bacharelado", "graduação", "mestrado", "doutorado", "डिग्री", "स्नातक",
]);
// Section words that are English words too: they name a section once the
// résumé is in that language, never to decide that it is ("Technologies" or
// "Formation Evaluation" on an English CV heads nothing French). A French CV's
// "Formation", the whole heading line, does decide it: no English CV heads a
// section with that word alone.
const ENGLISH_TOO = new Set(["formation", "formations", "technologies", "technique", "techniques", "résumé"]);
const TELLING_ALONE = /^formations?$/;
// Adjectives that end a job title ("Director Técnico"): a heading opens with
// them ("Técnicas", "Technische Kenntnisse"), never ends with one.
const ADJECTIVES = new Set(["técnico", "técnica", "técnicos", "técnicas", "technisch", "technische", "technischen", "tecnico", "tecnica", "tecnici", "tecniche", "technique", "techniques", "teknikal", "तकनीकी"]);

export type SectionId = "summary" | "experience" | "education" | "skills";
const SECTION_IDS: readonly SectionId[] = ["summary", "experience", "education", "skills"];
const EDGE = "[\\p{L}\\p{M}\\p{N}]";
const NEVER = /(?!)/;
const escapeRe = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// A heading that opens with the word; a "-" word may end a compound ("Berufserfahrung").
const opensWith = (words: string[]): RegExp => words.length ? new RegExp("^(?:" + words.map((w) => w.startsWith("-")
  ? `[\\p{L}\\p{M}]*${escapeRe(w.slice(1))}(?!${EDGE})`
  : `${escapeRe(w)}(?!${EDGE})`).join("|") + ")", "u") : NEVER;
// A heading's last word that is the word ("Beruflicher Werdegang", "कार्य अनुभव", "EDV-Kenntnisse").
const isWord = (words: string[]): RegExp => words.length ? new RegExp("^(?:" + words.map((w) => w.startsWith("-")
  ? `[\\p{L}\\p{M}\\-]*${escapeRe(w.slice(1))}`
  : escapeRe(w)).join("|") + ")$", "u") : NEVER;
type HeadingReader = { opens: RegExp; ends: RegExp; whole: RegExp };
const readerOf = (words: string[], whole: RegExp = NEVER): HeadingReader => ({
  opens: opensWith(words),
  ends: isWord(words.filter((w) => !ADJECTIVES.has(w) && !w.includes(" "))),
  whole,
});
const HEADING_READERS: Array<Record<SectionId, { any: HeadingReader; telling: HeadingReader }>> = Object.values(SECTION_WORDS).map((table) =>
  Object.fromEntries(SECTION_IDS.map((sec) => {
    const words = table[sec].map((w) => w.normalize("NFC")).filter((w) => !NOT_A_HEADING.has(w));
    const alone = words.some((w) => TELLING_ALONE.test(w)) ? TELLING_ALONE : NEVER;
    return [sec, { any: readerOf(words), telling: readerOf(words.filter((w) => !ENGLISH_TOO.has(w)), alone) }];
  })) as Record<SectionId, { any: HeadingReader; telling: HeadingReader }>);

/** A heading line's words: no leading bullet, no trailing colon or rule, spaces collapsed, lower case. */
const headingPhraseOf = (line: string) => line.normalize("NFC").replace(/^[\s•·▪●■#*\-]+/, "").replace(/[\s:：.\-–—_=]+$/, "")
  .replace(/\s+/g, " ").trim().toLowerCase();
const heads = (phrase: string, r: HeadingReader) => {
  if (r.whole.test(phrase) || r.opens.test(phrase)) return true;
  const words = phrase.split(" ");
  return words.length <= 3 && r.ends.test(words[words.length - 1]);
};

/**
 * The sections a résumé heads in one of SECTION_WORDS' languages (SCAN-03): a
 * short line (four words at most, 40 characters, no digits) that opens with
 * that language's word for the section ("Experiencia profesional",
 * "Berufserfahrung"), or, at three words or fewer, ends with one ("Beruflicher
 * Werdegang", "कार्य अनुभव"). A language counts only when its headings name
 * two sections or more by words that are not English words too (or a whole
 * "Formation" line), so an English CV's "Technologies" heads nothing. English
 * headings are read by the patterns above, and this adds to them, never
 * takes away.
 */
export function nativeHeadingSections(text: string): Set<SectionId> {
  const found = new Set<SectionId>();
  const phrases = text.split(/\r?\n/).map(headingPhraseOf)
    .filter((p) => p && p.length <= 40 && !/\d/.test(p) && p.split(" ").length <= 4);
  if (!phrases.length) return found;
  for (const readers of HEADING_READERS) {
    const telling = SECTION_IDS.filter((sec) => phrases.some((p) => heads(p, readers[sec].telling)));
    if (telling.length < 2) continue;
    for (const sec of SECTION_IDS) if (phrases.some((p) => heads(p, readers[sec].any))) found.add(sec);
  }
  return found;
}

// ── Phone numbers, as the world writes them (NB-8, SCAN-06) ───────────────
// One block, byte for byte the same in both scanners' resume-structure.ts and
// in src/lib/ats-parse-simulator.ts (and generate-ats-defense's copy of it),
// from the line above to the end of hasPhoneNumber: the scanners and the
// parse simulator read a number one way, and a test holds the copies equal.
const NANP_PHONE = /(\+?1[\s.\-]?)?\(?\d{3}\)?[\s.\-]?\d{3}[\s.\-]?\d{4}/;
const PHONE_RUN = /(?<![\p{L}\p{N}+])(?:\+|00)?[ \t]?\(?\d[\d \t.()\-]{6,22}\d(?!\d)/gu;
// "01.2019 - 2021", a German month and year, is a date, not a number to dial.
const MONTH_YEAR = /(?:^|\D)(?:0?[1-9]|1[0-2])\.(?:19|20)\d\d(?!\d)/;
// "06 2019 - 2021": a year beside a spaced dash is a date range.
const DATE_RANGE = /(?:^|\D)(?:19|20)\d\d\s+-\s+|\s+-\s+(?:19|20)\d\d(?!\d)/;
// IDs by their shape: Brazil's CPF and RG, the Philippines' SSS, a US social
// security number.
const ID_SHAPE = /^(?:\d{3}\.\d{3}\.\d{3}-\d{2}|\d{2}\.\d{3}\.\d{3}-\d|\d{2}-\d{7}-\d|\d{3}-\d{2}-\d{4})$/;
// A ZIP+4. One that opens with 0 is also how a German number with a five-digit
// area code is written ("04523-1234"), so that one is a ZIP only after a state
// ("MA 02139-4307").
const ZIP_PLUS_4 = /^\d{5}-\d{4}$/;
const STATE_BEFORE = /(?:^|[^\p{L}])[A-Z]{2}[ \t]*$/u;
// What a résumé writes before its number, in the report's languages:
// "Tel.", "Móvil:", "Handy", "Phone No.", "T:", "📞".
const PHONE_LABEL = /(?:^|[^\p{L}])(?:phone|telephone|ph|tel|tél|téléphone|telefon|telefono|teléfono|telefone|telefoon|telepono|tlf|tfno|telf|fono|mobile|mobil|mobiel|mob|móvil|movil|cell|cellphone|cellulare|celular|cel|handy|portable|telemóvel|telemovel|whatsapp|contact|contacto|contato|contatto|kontakt|тел|телефон|моб|फ़ोन|फोन|मोबाइल|दूरभाष)\.?(?:\s*(?:no|nr|number|número|numero|n[°º])\.?)?[^\p{L}\p{N}]{0,5}$|(?:^|[^\p{L}])[tmpc][:：][^\p{L}\p{N}]{0,3}$|(?:📞|☎|📱)[^\p{L}\p{N}]{0,4}$/iu;
// What a résumé writes before an ID: such a number is never read as a phone.
// A short label that is also a name ("Wei Pan", "Tin", "Nie") counts only
// with a colon, a dot or a "#" after it; a word that names an ID only beside
// a number word ("Student No.", "Roll No.", "Employee Number") counts only
// with one; and any of them may carry one ("Passport No.:", "ID Nr.").
// ID_WORD is a word that names an ID by itself ("Passport", "Licence").
const ID_WORD = String.raw`(?:dni|nif|cpf|cnpj|ssn|sss|bsn|nss|aadhaar|aadhar|passport|pasaporte|passaporte|passeport|reisepass|licen[cs]e|licencia|matr[íi]cula|matricule|philhealth|pag-?ibig|hdmf|umid|gsis|curp|rfc|ctps|steuernummer|iban|account|cuenta|conta)\.?`;
const NUMBER_WORD = String.raw`(?:no|nr|number|número|numero|n[°º])`;
const ID_LABEL = new RegExp(String.raw`(?:^|[^\p{L}])(?:${ID_WORD}(?:\s*${NUMBER_WORD}\.?)?|(?:student|employee|emp|staff|roll|registration|enrol{1,2}ment|admission|membership|member|payroll|personnel|policy|candidate|seat|badge|certificate|security|insurance)\.?\s*${NUMBER_WORD}\.?)[^\p{L}\p{N}]{0,5}$|(?:^|[^\p{L}])(?:id|nie|rg|tin|pan|prc|pis|ref|reg)\.?(?:\s*${NUMBER_WORD})?\s*[.:#：][^\p{L}\p{N}]{0,4}$`, "iu");
// An ID_WORD with no colon, no "#" and no number word after it, only a
// separator. Before a 0 or 00 number, which is how a phone is dialled, the
// word names what the person holds and the number is their phone ("HGV Class
// 1 Licence | 07700 900123", "Passport | 022 2345 6789"); with a colon or a
// number word it is the ID's own number ("Licence No.: 012345678",
// "Passport: 012345678").
const ID_WORD_BARE = new RegExp(String.raw`(?:^|[^\p{L}])${ID_WORD}[^\p{L}\p{N}:#：]{0,5}$`, "iu");
// A number word with no phone word and no ID word before it ("No.:", "Nr.",
// "Número:", "Office No.:", "Home No:"). A 0 or 00 number after it is a phone,
// as it always was; a number with no 0 after it is not guessed at.
const NUMBER_LABEL = /(?:^|[^\p{L}])(?:no|nr|number|número|numero|n[°º])\s*[.:#：][^\p{L}\p{N}]{0,4}$/iu;
const YEAR_GROUP = /^(?:19|20)\d\d$/;
const THOUSANDS = /^\d{1,3}(?:[. ]\d{3})+$/;
const CURRENCY_BEFORE = /(?:[$€£¥₹₱₫₩₦₺₽]|r\$|(?:^|[^\p{L}])(?:rp|idr|vnd|cop|clp|ars|mxn|brl|inr|php|eur|usd|gbp|pesos?|reais|rupees?))\s*$/iu;
const CURRENCY_AFTER = /^\s*(?:[$€£¥₹₱₫₩₦₺₽đ]|(?:vnđ|vnd|idr|eur|usd|gbp|cop|clp|ars|mxn|brl|inr|php|pesos?|reais|rupees?|euros?|dollars?)(?!\p{L}))/iu;
// The header lines: the first eight with text in them, at most 400 characters.
const HEADER_LINES = 8;
const HEADER_CHARS = 400;

function headerEndOf(text: string): number {
  let seen = 0;
  let at = 0;
  for (const line of text.split("\n")) {
    at += line.length + 1;
    if (line.trim() && ++seen >= HEADER_LINES) break;
  }
  return Math.min(at, HEADER_CHARS);
}

/**
 * True when the text carries a phone number: a North American one as the
 * scanners always read, an international one ("+" or "00", then 8 to 15
 * digits with spaces, dots, dashes or brackets between them: "+44 7700
 * 900123", "+49 (0)30 1234567"), a national one that opens with 0 and runs
 * 9 to 11 digits ("07700 900123", "06 12 34 56 78", "030 1234567"), or
 * (SCAN-06) a national one with no "+" and no 0 that runs 9 to 11 digits:
 * Spain's "612 345 678", Brazil's "(11) 98765-4321", Mexico's "55 1234 5678",
 * India's "98765 43210". That last kind counts after a phone label, or in the
 * header lines when it is written in groups of five digits or fewer (a bare
 * run of digits there is as likely an ID), and never when it is a date (a
 * 19xx or 20xx group), an amount (thousands, or a currency beside it), an
 * ID by its shape or its label (a phone label wins over the shape), or after
 * a bare number word ("Office No.:", "Nr."). A date range or an ID is not
 * read as a 0 or 00 number either, but a bare number word does not make one
 * an ID: "Office No.: 020 7946 0958", "Home No: 01632 960123", "Nr.: 030 12
 * 34 56 78" and "Número: 0412 345 678" are phones, as the scanners always
 * read them; "Student No.: 012345678" and "Passport No.: 012345678" are not.
 * An ID word with only a separator after it does not make a 0 or 00 number
 * an ID either: "SIA Licence | 07700 900123" and "Full clean driving
 * licence" above "07700 900123" carry a phone, as the scanners always read.
 */
export function hasPhoneNumber(text: string): boolean {
  if (NANP_PHONE.test(text)) return true;
  const headerEnd = headerEndOf(text);
  for (const m of text.matchAll(PHONE_RUN)) {
    const run = m[0].trim();
    if (MONTH_YEAR.test(run)) continue;
    const digits = run.replace(/\D/g, "").length;
    if (run.startsWith("+")) { if (digits >= 8 && digits <= 15) return true; continue; }
    if (DATE_RANGE.test(run)) continue;
    const at = (m.index ?? 0) + m[0].length - m[0].trimStart().length;
    const from = Math.max(0, at - 40);
    const before = from > 0 ? text.slice(from, at).replace(/^[\p{L}\p{M}]+/u, "") : text.slice(0, at);
    const labelled = PHONE_LABEL.test(before);
    const zip = ZIP_PLUS_4.test(run) && (!run.startsWith("0") || STATE_BEFORE.test(before));
    const dialled = /^\(?0/.test(run);
    const idLabelled = ID_LABEL.test(before) && !(dialled && ID_WORD_BARE.test(before));
    if (!labelled && (ID_SHAPE.test(run) || zip || idLabelled)) continue;
    // "00" dials out only to a country code, which never opens with 0 ("0000-0002-1825-0097" is an ORCID).
    if (run.startsWith("00")) { if (/^00[ \t]?\(?[1-9]/.test(run) && digits - 2 >= 8 && digits - 2 <= 15) return true; continue; }
    if (dialled) { if (digits >= 9 && digits <= 11) return true; continue; }
    if (digits < 9 || digits > 11 || (!labelled && NUMBER_LABEL.test(before))) continue;
    const groups = run.split(/\D+/).filter(Boolean);
    if (groups.some((g) => YEAR_GROUP.test(g)) || (THOUSANDS.test(run) && run.endsWith("000"))) continue;
    if (CURRENCY_BEFORE.test(before) || CURRENCY_AFTER.test(text.slice(at + run.length, at + run.length + 8))) continue;
    if (labelled) return true;
    if (at < headerEnd && groups.length >= 2 && groups.every((g) => g.length <= 5)) return true;
  }
  return false;
}

function checkSections(text: string): ParseCheckResult {
  // English words anywhere, as always, or a heading in a language the report is written for.
  const native = nativeHeadingSections(text);
  const has = (s: (typeof SECTION_PATTERNS)[number]) => s.pattern.test(text) || native.has(s.id as SectionId);
  const found = SECTION_PATTERNS.filter(has);
  const missing = SECTION_PATTERNS.filter((s) => !has(s));

  if (missing.length === 0) {
    return {
      id: "sections",
      label: "Section Headers",
      status: "pass",
      key: "sections",
      detailKey: "sectionsAll",
      vars: { n: SECTION_PATTERNS.length, found: found.map((s) => s.id) },
      detail: `All ${SECTION_PATTERNS.length} standard section headers detected (${found.map((s) => s.label).join(", ")}).`,
    };
  }

  if (found.length === 0) {
    return {
      id: "sections",
      label: "Section Headers",
      status: "fail",
      key: "sections",
      detailKey: "sectionsNone",
      detail: "No standard section headers detected. Most ATS parsers segment a resume by recognizing labels like \"Experience\" or \"Education\" — without them, your content may get dumped into one unstructured block.",
    };
  }

  return {
    id: "sections",
    label: "Section Headers",
    status: "warning",
    key: "sections",
    detailKey: "sectionsSome",
    vars: { found: found.map((s) => s.id), missing: missing.map((s) => s.id) },
    detail: `Detected: ${found.map((s) => s.label).join(", ")}. Missing a recognizable header for: ${missing.map((s) => s.label).join(", ")}.`,
  };
}

function checkContactInfo(text: string, contactOnlyInHeader?: boolean): ParseCheckResult {
  const hasEmail = EMAIL_PATTERN.test(text);
  const hasPhone = hasPhoneNumber(text);
  const hasLinkedIn = LINKEDIN_PATTERN.test(text);

  // A DOCX whose email and phone sit only in the page header (RC-S13-036):
  // our reader merges header lines into the text, so they were found here,
  // but some ATS skip headers and footers entirely. A warning, not a pass.
  if (contactOnlyInHeader && (hasEmail || hasPhone)) {
    return {
      id: "contact",
      label: "Contact Info Extraction",
      status: "warning",
      key: "contact",
      detailKey: "contactHeaderOnly",
      detail: "Your contact details sit only in the page header, which some ATS skip. Put your email and phone in the body of the first page too.",
    };
  }

  if (hasEmail && hasPhone) {
    return {
      id: "contact",
      label: "Contact Info Extraction",
      status: "pass",
      key: "contact",
      detailKey: hasLinkedIn ? "contactBothLinkedIn" : "contactBoth",
      detail: `Email and phone number were both extractable via standard pattern matching.${hasLinkedIn ? " LinkedIn URL also found." : ""}`,
    };
  }

  if (!hasEmail && !hasPhone) {
    return {
      id: "contact",
      label: "Contact Info Extraction",
      status: "fail",
      key: "contact",
      detailKey: "contactNone",
      detail: "No email or phone number could be extracted from the text. If these are present in your file but not detected, they may be in an image, text box, or header/footer that text extraction skips.",
    };
  }

  return {
    id: "contact",
    label: "Contact Info Extraction",
    status: "warning",
    key: "contact",
    detailKey: hasEmail ? "contactEmailOnly" : "contactPhoneOnly",
    detail: `${hasEmail ? "Email" : "Phone number"} was extractable, but ${hasEmail ? "no phone number" : "no email"} was found in a standard format.`,
  };
}

function checkDateParsing(text: string): ParseCheckResult {
  const matches = text.match(DATE_PATTERN) || [];
  const uniqueDates = new Set(matches.map((m) => m.toLowerCase()));

  if (uniqueDates.size >= 2) {
    return {
      id: "dates",
      label: "Date Parsing",
      status: "pass",
      key: "dates",
      detailKey: "datesMany",
      vars: { n: uniqueDates.size },
      detail: `Found ${uniqueDates.size} distinct date patterns — an ATS can likely determine your employment timeline and tenure at each role.`,
    };
  }

  if (uniqueDates.size === 0) {
    return {
      id: "dates",
      label: "Date Parsing",
      status: "fail",
      key: "dates",
      detailKey: "datesNone",
      detail: "No recognizable date patterns (e.g. \"Jan 2020\", \"2020-2023\") were found. ATS systems use dates to calculate experience duration and gaps — without them, that calculation fails silently.",
    };
  }

  return {
    id: "dates",
    label: "Date Parsing",
    status: "warning",
    key: "dates",
    detailKey: "datesOne",
    vars: { n: uniqueDates.size },
    detail: `Only ${uniqueDates.size} date pattern found. If you have multiple roles, most of them may be missing parseable start/end dates.`,
  };
}

function checkEncoding(text: string): ParseCheckResult {
  const matches = text.match(BROKEN_ENCODING_PATTERN);
  if (!matches || matches.length === 0) {
    return {
      id: "encoding",
      label: "Character Encoding",
      status: "pass",
      key: "encoding",
      detailKey: "encodingOk",
      detail: "No broken character encoding detected in the extracted text.",
    };
  }

  return {
    id: "encoding",
    label: "Character Encoding",
    status: "fail",
    key: "encoding",
    detailKey: "encodingBroken",
    vars: { n: matches.length },
    detail: `${matches.length} character(s) failed to decode during text extraction (shown as replacement characters). This usually means an embedded font in your PDF isn't mapped to standard Unicode — likely from a template with custom icon fonts or unusual symbols, and a real ATS using the same extraction method would see the same garbled text.`,
  };
}

function checkIconFontGlyphs(text: string): ParseCheckResult {
  const matches = text.match(PRIVATE_USE_AREA_PATTERN);
  if (!matches || matches.length === 0) {
    return {
      id: "icon-glyphs",
      label: "Icon Font Glyphs",
      status: "pass",
      key: "iconGlyphs",
      detailKey: "iconsNone",
      detail: "No icon-font characters detected in the extracted text.",
    };
  }

  return {
    id: "icon-glyphs",
    label: "Icon Font Glyphs",
    status: "warning",
    key: "iconGlyphs",
    detailKey: "iconsFound",
    vars: { n: matches.length },
    detail: `${matches.length} icon-font character(s) found in the extracted text — common in templates that use an icon font for the phone/email/LinkedIn symbols next to your contact info. A real ATS sees the raw codepoint, not the icon, which can leave stray characters or gaps right where your contact details should be.`,
  };
}

function checkTextFlattening(text: string): ParseCheckResult | null {
  const trimmed = text.trim();
  if (trimmed.length < 200) {
    return null; // Too short to reliably assess line structure either way.
  }

  const lineBreaks = (trimmed.match(/\n/g) || []).length;
  const charsPerLine = trimmed.length / (lineBreaks + 1);

  if (charsPerLine <= 120) {
    return {
      id: "flattening",
      label: "Line Structure",
      status: "pass",
      key: "lines",
      detailKey: "linesNormal",
      vars: { chars: Math.round(charsPerLine) },
      detail: `Text extracted with normal line breaks (~${Math.round(charsPerLine)} characters per line) — content is segmented the way it visually appears.`,
    };
  }

  if (charsPerLine <= 250) {
    return {
      id: "flattening",
      label: "Line Structure",
      status: "warning",
      key: "lines",
      detailKey: "linesLong",
      vars: { chars: Math.round(charsPerLine) },
      detail: `Text extracted with unusually long lines (~${Math.round(charsPerLine)} characters per line). This can happen when a table or text box collapses multiple visual lines into one — worth double-checking that your bullet points aren't running together.`,
    };
  }

  return {
    id: "flattening",
    label: "Line Structure",
    status: "fail",
    key: "lines",
    detailKey: "linesFlat",
    vars: { chars: Math.round(charsPerLine) },
    detail: `Text extracted with almost no line breaks (~${Math.round(charsPerLine)} characters per line). This is the signature of a table-based layout or text boxes being flattened into one block — a real ATS parser would likely see your entire resume as one undifferentiated wall of text, losing all section and bullet structure.`,
  };
}

function checkLayout(multiColumnDetected: boolean | undefined): ParseCheckResult | null {
  if (multiColumnDetected === undefined) {
    return null; // Not applicable — only computed for PDF uploads with position data.
  }

  if (!multiColumnDetected) {
    return {
      id: "layout",
      label: "Column Layout",
      status: "pass",
      key: "layout",
      detailKey: "layoutSingle",
      detail: "No multi-column layout detected — text extracts in a single, linear reading order.",
    };
  }

  return {
    id: "layout",
    label: "Column Layout",
    status: "fail",
    key: "layout",
    detailKey: "layoutColumns",
    detail: "A multi-column layout was detected in your PDF. Text extractors (including most ATS systems) read PDFs in the order content appears in the file, not visual reading order — a two-column resume often gets its columns interleaved or read out of sequence, scrambling your actual content.",
  };
}

function computeOverallConfidence(checks: ParseCheckResult[]): number {
  if (checks.length === 0) return 0;
  const weights: Record<ParseCheckStatus, number> = { pass: 100, warning: 55, fail: 0 };
  const total = checks.reduce((sum, c) => sum + weights[c.status], 0);
  return Math.round(total / checks.length);
}

export function simulateAtsParse(
  resumeText: string,
  options?: { multiColumnDetected?: boolean; contactOnlyInHeader?: boolean }
): AtsParseSimulationResult {
  const checks: ParseCheckResult[] = [
    checkSections(resumeText),
    checkContactInfo(resumeText, options?.contactOnlyInHeader),
    checkDateParsing(resumeText),
    checkEncoding(resumeText),
    checkIconFontGlyphs(resumeText),
  ];

  const flatteningCheck = checkTextFlattening(resumeText);
  if (flatteningCheck) checks.push(flatteningCheck);

  const layoutCheck = checkLayout(options?.multiColumnDetected);
  if (layoutCheck) checks.push(layoutCheck);

  return {
    overallConfidence: computeOverallConfidence(checks),
    checks,
  };
}
