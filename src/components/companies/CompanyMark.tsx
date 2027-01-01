/**
 * AN EMPLOYER'S MARK ON THE DIRECTORY: its initials in a softly tinted tile.
 *
 * The stand-in for a logo. CompanyLogo shows the self-hosted logo of a
 * well-known employer that has one (public/logos/) and falls back to this
 * for every other board, and for any logo file that fails to load. Never a
 * hot-linked favicon: that would hand every visitor's address to every
 * employer on the page.
 *
 * One letter for a one-word name ("Stripe" S, "NVIDIA" N), two for a longer
 * one ("The Home Depot" HD). The tint is one of four theme tints, chosen by a
 * hash of the name, so the same employer always gets the same tile and a row
 * of marks reads as designed rather than blank. The tint says nothing about
 * the employer (2026-12-28, coordinator: it reads as identity, not category,
 * because it follows the name, not any field). Decorative: the name is
 * printed beside it.
 */
import { cn } from "@/lib/utils";

/** Words that never start an initial: "The Home Depot" is HD. */
const SKIP = new Set(["the", "and", "of", "&", "co", "co.", "inc", "inc.", "group", "company", "companies"]);

export function companyInitials(name: string): string {
  const words = String(name ?? "")
    .split(/[\s\-–/]+/u)
    .map((w) => w.replace(/[^\p{L}\p{N}&.]/gu, ""))
    .filter((w) => w && !SKIP.has(w.toLowerCase()));
  const first = (w: string) => (w.match(/[\p{L}\p{N}]/u)?.[0] ?? "").toLocaleUpperCase();
  if (words.length === 0) return "·";
  if (words.length === 1) return first(words[0]) || "·";
  return (first(words[0]) + first(words[1])) || "·";
}

/** Theme tints only; the text on each is the foreground, measured AA by the theme. */
const TINTS = ["bg-primary-tint", "bg-signal-tint", "bg-success-tint", "bg-warning-tint"] as const;

/** The same name always gets the same tint (FNV-1a over its code points). */
export function markTint(name: string): (typeof TINTS)[number] {
  let h = 0x811c9dc5;
  for (const ch of String(name ?? "").toLowerCase()) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return TINTS[h % TINTS.length];
}

const SIZES = {
  sm: "h-9 w-9 text-xs",
  md: "h-11 w-11 text-sm",
  lg: "h-14 w-14 text-base",
} as const;

export function CompanyMark({ name, size = "md", className }: { name: string; size?: keyof typeof SIZES; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center rounded-lg border border-border font-semibold tracking-tight text-foreground",
        markTint(name),
        SIZES[size],
        className,
      )}
      data-company-mark=""
    >
      {companyInitials(name)}
    </span>
  );
}
