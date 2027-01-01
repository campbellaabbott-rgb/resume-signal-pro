// EVERY STUDY KEEPS ITS EARLIER EDITIONS (get found, round 25).
//
// Each month a study gets a new dated edition beside the old ones, on the
// same page. The page shows the newest edition in full; below it, a short
// list of the earlier editions, each under its OWN stable anchor
// (#study-YYYY-MM, #laws-YYYY-MM), with its headline figure, its CSV and its
// citation line. So a link someone cited last month still lands on that
// edition, and its CSV (never deleted) still downloads.
//
// "What changed since the last edition" lines print ONLY when the two
// editions were counted on the same basis (the same source, the same rules,
// the same hiring systems and fields making up the total). Otherwise the
// block says the basis changed and compares nothing: two shares over
// different denominators are not a change, they are two different numbers.
//
// The block is marked <div data-study-editions ...> ... <!--/study-editions-->
// so each study's number-provenance test can check the edition's own section
// apart from the figures of earlier editions (the round-25 test checks those).
//
// Pure: no DOM, no network, no import of a study module (they import this).

const escHtml = (s: unknown) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Stable JSON (sorted keys) so two bases compare by content, never by key order. */
export function stableJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v as Record<string, unknown>).sort().map((k) => `${JSON.stringify(k)}:${stableJson((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}
export const sameBasis = (a: unknown, b: unknown) => stableJson(a) === stableJson(b);

/** The editions older than `e`, newest first (an edition is "YYYY-MM", so text order is month order). */
export function olderEditions<T extends { edition: string }>(e: T, all: readonly T[]): T[] {
  return all.filter((x) => x.edition < e.edition).sort((a, b) => (a.edition < b.edition ? 1 : -1));
}

/** A share's change in points, to one decimal, as the stored one-decimal shares give it. */
export const pointsDelta = (from: number, to: number) => Math.round((to - from) * 10) / 10;

/** "+1.2", "−0.4", "0" in the reader's convention. */
export function signedFormat(lang = "en-US") {
  let tag = "en-US";
  try { tag = new Intl.NumberFormat(lang).resolvedOptions().locale; } catch { /* keep en-US */ }
  const f = new Intl.NumberFormat(tag, { maximumFractionDigits: 1, signDisplay: "exceptZero" });
  return (n: number) => f.format(n);
}

export interface EditionStub {
  /** The earlier edition's own anchor, kept on the page for good. */
  anchor: string;
  edition: string;
  /** Plain text (escaped here). */
  headline: string;
  csvPath: string;
  csvLabel: string;
  cite: string;
  /** The data-cite value the edition's full section carried (e.g. "laws-2026-12"), kept so a selector still finds it. */
  citeKey: string;
  /** A dormant part stored for that month (age bands, level bands, place split): its own anchor and CSV, kept too. */
  extras?: Array<{ anchor: string; csvPath: string; label: string }>;
}

export type EditionChanges =
  | { kind: "compared"; heading: string; lines: string[]; note: string }
  | { kind: "basis_changed"; heading: string; text: string };

/** One field's move between two editions (a share in both, above the floor in both). */
export interface FieldMove { key: string; label: string; from: number; to: number; delta: number }

/** The largest rise and the largest fall among rows present (and above `min`) in both editions; null where none moved that way. */
export function fieldMoves(prev: Array<{ key: string; label: string; pct: number; n: number }>, now: Array<{ key: string; label: string; pct: number; n: number }>, min: number): { up: FieldMove | null; down: FieldMove | null } {
  const before = new Map(prev.filter((r) => r.n >= min).map((r) => [r.key, r]));
  const moves = now.filter((r) => r.n >= min && before.has(r.key)).map((r) => {
    const p = before.get(r.key)!;
    return { key: r.key, label: r.label, from: p.pct, to: r.pct, delta: pointsDelta(p.pct, r.pct) };
  });
  const up = moves.filter((m) => m.delta > 0).sort((a, b) => b.delta - a.delta || a.key.localeCompare(b.key))[0] ?? null;
  const down = moves.filter((m) => m.delta < 0).sort((a, b) => a.delta - b.delta || a.key.localeCompare(b.key))[0] ?? null;
  return { up, down };
}

/**
 * The earlier-editions block (and the change lines, when given), or "" when
 * there is no earlier edition: a study with one edition prints exactly what
 * it printed before round 25.
 */
export function editionsBlockHtml(o: { key: string; heading: string; intro: string; stubs: EditionStub[]; changes: EditionChanges | null }): string {
  if (!o.stubs.length) return "";
  const changes = !o.changes ? "" : o.changes.kind === "compared"
    ? `<h3 class="text-lg font-semibold mt-6 mb-2">${escHtml(o.changes.heading)}</h3>
<ul class="list-disc pl-5 text-sm space-y-1">${o.changes.lines.map((l) => `<li>${escHtml(l)}</li>`).join("")}</ul>
<p class="text-xs text-muted-foreground mt-1">${escHtml(o.changes.note)}</p>`
    : `<h3 class="text-lg font-semibold mt-6 mb-2">${escHtml(o.changes.heading)}</h3>
<p class="text-sm text-muted-foreground mb-2" data-basis-changed="true">${escHtml(o.changes.text)}</p>`;
  const items = o.stubs.map((s) => `<li id="${escHtml(s.anchor)}" data-edition="${escHtml(s.edition)}" class="scroll-mt-24">${escHtml(s.headline)} <a href="${escHtml(s.csvPath)}" download class="text-primary underline">${escHtml(s.csvLabel)}</a><br><span class="text-xs text-muted-foreground" data-cite="${escHtml(s.citeKey)}">${escHtml(s.cite)}</span>${(s.extras ?? []).map((x) => `<br><span id="${escHtml(x.anchor)}" class="scroll-mt-24"><a href="${escHtml(x.csvPath)}" download class="text-primary underline">${escHtml(x.label)}</a></span>`).join("")}</li>`).join("");
  return `\n<div data-study-editions="${escHtml(o.key)}" class="mt-8">
${changes}
<h3 class="text-lg font-semibold mt-6 mb-2">${escHtml(o.heading)}</h3>
<p class="text-sm text-muted-foreground mb-2">${escHtml(o.intro)}</p>
<ul class="list-disc pl-5 text-sm space-y-2">${items}</ul>
</div><!--/study-editions-->`;
}

/** The section without its earlier-editions block (what each study's own number test reads). */
export const withoutEditionsBlock = (html: string) => html.replace(/<div data-study-editions="[^"]*"[\s\S]*?<!--\/study-editions-->/g, "");
