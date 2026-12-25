/**
 * THE YEARS A POSTING ASKS FOR, WHEN THE STORED COLUMN IS EMPTY (match1224).
 *
 * fit-batch hands the scorer `min_years`, which job-board's ingest reads with
 * job-board/experience.ts parseMinYears. Measured 2026-12-24 (fit-accuracy
 * report, min_years audit): 315 of 478 sampled postings held null, and some
 * of those state the years plainly. Rows ingested before experience.ts
 * existed were never re-read, and parseMinYears reads English only.
 *
 * So at score time, when the column is null: parseMinYears on the
 * description (the same pure function ingest uses), then a narrow reader for the years
 * sentence in Spanish, French, Dutch, German and Portuguese. That reader
 * takes only "<n> años de experiencia" / "<n> ans d'expérience" /
 * "minimaal <n> jaar" / "<n> Jahre Berufserfahrung" / "<n> anos de
 * experiência" shapes, never an age ("mayores de 18 años", "18 Jahre alt"),
 * a company's history ("una empresa con más de 25 años de experiencia",
 * "seit über 30 Jahren") or a wish ("souhaitée", "deseable", "von Vorteil").
 * A stored number is never replaced. No number, null: the scorer then reads
 * no requirement, as before.
 *
 * Corpus: src/test/match-1224/min-years-corpus.json.
 */
// A BYTE-FOR-BYTE COPY of job-board/experience.ts, not an import of it: the
// platform uploads one function's folder plus _shared, so a ../job-board
// import does not resolve at bundle time (layoff-filings, 2026-09-21; see
// src/test/a-copy-of-the-catalogue-drifts-the-day-the-catalogue-moves.test.ts).
// src/test/match-1224 holds the copy identical: when it fails, re-copy, never edit.
import { parseMinYears } from "./board-experience.ts";

/** "3", "3-5", "3 à 7", "entre 3 y 5", "3+": the low end is the minimum. */
const N = String.raw`(\d{1,2})\s*\+?(?:\s*(?:-|–|à|a|y|bis|tot|e)\s*\d{1,2})?`;
const SHAPES: RegExp[] = [
  // es / pt: "3 años de experiencia", "5 anos de experiência", "al menos 2 años en contabilidad"
  new RegExp(String.raw`(?:^|[^\d])${N}\s*(?:años|año|anos|ano)\s+(?:de\s+)?(?:experiencia|experiência|exp\.)`, "giu"),
  new RegExp(String.raw`(?:al menos|como mínimo|mínimo|minimo|pelo menos|no mínimo)\s+(?:de\s+)?${N}\s*(?:años|año|anos|ano)\b`, "giu"),
  new RegExp(String.raw`(?:experiencia|experiência)\s*(?:mínima|minima|requerida|demostrable|comprobable|previa)?\s*(?::|de)\s*(?:al menos\s+|mínimo\s+)?${N}\s*(?:años|año|anos|ano)\b`, "giu"),
  // fr: "5 ans d'expérience", "expérience de 5 ans minimum", "Expérience : 3 à 7 ans"
  new RegExp(String.raw`(?:^|[^\d])${N}\s*ans?\s+(?:minimum\s+)?d['’]\s?exp[ée]rience`, "giu"),
  new RegExp(String.raw`exp[ée]rience\s*(?:minimum|significative|réussie|confirmée|professionnelle)?\s*(?::|de|d['’]au moins)\s*(?:au moins\s+|minimum\s+)?${N}\s*ans\b`, "giu"),
  // nl: "minimaal 5 jaar", "3 jaar werkervaring"
  new RegExp(String.raw`(?:minimaal|minstens|ten minste|tenminste)\s+${N}\s*jaar\b`, "giu"),
  new RegExp(String.raw`(?:^|[^\d])${N}\s*jaar\s+(?:relevante\s+|aantoonbare\s+)?(?:werk)?ervaring`, "giu"),
  // de: "mindestens 3 Jahre", "3 Jahre Berufserfahrung"
  new RegExp(String.raw`(?:mindestens|min\.)\s+${N}\s*jahre?n?\b`, "giu"),
  new RegExp(String.raw`(?:^|[^\d])${N}\s*jahre?n?\s+(?:relevante\s+|einschlägige\s+|praktische\s+)?(?:berufserfahrung|erfahrung)`, "giu"),
];
/** An age, not experience. */
const AGE = /(?<![\p{L}])(?:mayor(?:es)? de|edad|âg[ée]e?s? de|alt(?![\p{L}])|oud(?![\p{L}])|idade|age|aged)(?![\p{L}])|(?<![\p{L}])(?:jahre|jaar|ans|años|anos)\s+(?:alt|oud|ou plus|o más|cumplidos)(?![\p{L}])/iu;
/** The employer's own history, in the same sentence before the number. */
const HISTORY = /(?<![\p{L}])(?:empresa|compañía|grupo|somos|contamos|tenemos|llevamos|cumplimos|nuestra|nous|notre|entreprise|société|wir|unser\w*|unternehmen|firma|bedrijf|wij|onze|companhia|desde|depuis|seit|sinds|since|fundad\w*|fond[ée]e?|gegründet|opgericht|über|gmbh|ist ein|sind ein|etabliert\w*|trayectoria|historia|histoire|geschichte)(?![\p{L}])/iu;
/** A wish in the same clause. */
const WISH = /(?<![\p{L}])(?:deseable|valorable|se valorará|valoraremos|souhait[ée]e?s?|appr[ée]ci[ée]e?s?|un plus|un atout|id[ée]alement|de preferencia|preferiblemente|wünschenswert|von vorteil|idealerweise|wäre schön|pr[ée](?![\p{L}])|bij voorkeur|is een pr[ée]|desej[áa]vel|diferencial)(?![\p{L}])/iu;

function otherLanguageMinYears(description: string): number | null {
  const t = description.replace(/\s+/g, " ");
  const found: number[] = [];
  for (const re of SHAPES) {
    re.lastIndex = 0;
    for (const m of t.matchAll(re)) {
      const at = m.index ?? 0;
      const n = Number(m[1]);
      // Past twelve years a figure is a company's age far more often than a requirement.
      if (!Number.isFinite(n) || n < 1 || n > 12) continue;
      const s0 = Math.max(t.lastIndexOf(".", at), t.lastIndexOf("!", at), t.lastIndexOf("?", at), t.lastIndexOf("•", at)) + 1;
      const before = t.slice(s0, at);
      const end = at + m[0].length;
      const cut = t.slice(end).search(/[.,;!?•]/);
      const clause = t.slice(end, cut < 0 ? end + 60 : end + Math.min(cut, 60));
      if (AGE.test(t.slice(Math.max(0, at - 20), end + 12))) continue;
      if (HISTORY.test(before.slice(-80))) continue;
      if (WISH.test(clause) || WISH.test(before.slice(-30))) continue;
      found.push(n);
    }
  }
  return found.length ? Math.max(...found) : null;
}

/** The stored minimum when there is one; else what the description states; else null. */
export function postingMinYears(stored: unknown, description: string): number | null {
  if (typeof stored === "number") return stored;
  return parseMinYears(description) ?? otherLanguageMinYears(description);
}
