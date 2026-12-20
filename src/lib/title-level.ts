/**
 * A JOB TITLE'S STATED LEVEL (account tools audit, 2026-12-19).
 *
 * A pay range read from "software engineer" postings mixed interns, "II"s,
 * staff engineers and managers: $53k to $290k for one search, which told a
 * nine-year engineer nothing and told an offer it sat "in the middle". The
 * pay figures the account tools print are now read only from postings at the
 * same stated level as the person (the résumé's years) or the tracked role
 * (its own title).
 *
 * Only words a title STATES count. A title with no level word is "unstated"
 * and is always kept: most postings name no level, and leaving them out
 * would empty every sample. A level word that is part of the searched role
 * itself ("shift lead", "marketing manager") is the role, not a level.
 */

export type TitleLevel = "entry" | "mid" | "senior" | "manager";

// "Early career" is entry level, spelled with a hyphen or not, and so is a
// title that ends "(Entry)" or "- Entry" ("Data Entry" is a role, not a level).
const ENTRY = /\b(?:intern(?:ship)?|entry[- ]level|new grad(?:uate)?|graduate|early[- ]career|junior|jr\.?|trainee|apprentice|student)\b|\(\s*entry\s*\)|[-–—|]\s*entry\s*$|\b(?:i|1)\s*$|\bi\b(?=\s*[-–,(/])|\b(?:level|grade)\s*(?:i|1)\b/i;
const MID = /\b(?:ii|2)\s*$|\b(?:ii|2)\b(?=\s*[-–,(/]|\s*$)|\b(?:level|grade)\s*(?:ii|2)\b|\bmid[- ]level\b|\bintermediate\b/i;
const SENIOR = /\b(?:senior|sr\.?|lead|principal|supervisor|iii|iv|v|3|4|5)\b|\bstaff\s+(?:software|engineer|data|machine|product|design|scientist|research|ml|backend|front|full|site|security|platform|infrastructure)/i;
const MANAGER = /\b(?:manager|director|head of|vp|vice president|chief|president)\b/i;

/** Level words that are part of the searched role are neutral. */
function neutralised(title: string, role: string): string {
  let t = ` ${title.toLowerCase()} `;
  const roleWords = role.toLowerCase().split(/[^\p{L}\p{N}.]+/u).filter(Boolean);
  for (const w of roleWords) {
    if (/^(?:lead|senior|sr\.?|manager|director|supervisor|principal|staff|head|associate|junior|jr\.?)$/.test(w)) {
      t = t.replace(new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g"), " ");
    }
  }
  return t.replace(/\s+/g, " ").trim();
}

/** The level a title states, or null when it states none. Manager beats senior beats mid beats entry. */
export function titleLevel(title: string | null | undefined, role = ""): TitleLevel | null {
  const t = neutralised(String(title ?? ""), role);
  if (!t) return null;
  if (MANAGER.test(t)) return "manager";
  if (SENIOR.test(t)) return "senior";
  if (MID.test(t)) return "mid";
  if (ENTRY.test(t)) return "entry";
  return null;
}

/** A résumé's level from the years its employment dates evidence; null when unknown. */
export function resumeLevel(years: number | null | undefined): TitleLevel | null {
  if (typeof years !== "number" || !Number.isFinite(years)) return null;
  if (years < 2) return "entry";
  if (years < 6) return "mid";
  return "senior";
}

/**
 * Is a posting at this level comparable with the target? An unstated title
 * always is; a target of null filters nothing.
 */
export function sameLevel(row: TitleLevel | null, target: TitleLevel | null): boolean {
  if (row === null || target === null) return true;
  return row === target;
}

/**
 * The rows at the target's level, and how many stated another level, by
 * level. `titleOf` reads each row's title.
 */
export function atLevel<R>(rows: ReadonlyArray<R>, titleOf: (r: R) => string, target: TitleLevel | null, role = ""): {
  kept: R[];
  leftOut: number;
  byLevel: Partial<Record<TitleLevel, number>>;
} {
  const kept: R[] = [];
  const byLevel: Partial<Record<TitleLevel, number>> = {};
  for (const r of rows) {
    const l = titleLevel(titleOf(r), role);
    if (sameLevel(l, target)) kept.push(r);
    else if (l) byLevel[l] = (byLevel[l] ?? 0) + 1;
  }
  return { kept, leftOut: rows.length - kept.length, byLevel };
}
