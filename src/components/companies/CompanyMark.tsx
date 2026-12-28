/**
 * AN EMPLOYER'S MARK ON THE DIRECTORY: its initials in a neutral tile.
 *
 * The stand-in for a logo. CompanyLogo shows the self-hosted logo of a
 * well-known employer that has one (public/logos/) and falls back to this
 * for every other board, and for any logo file that fails to load. Never a
 * hot-linked favicon: that would hand every visitor's address to every
 * employer on the page. Neutral, never hued (a colour per employer would
 * read as a category), and decorative, since the name is printed beside it.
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
  // One word: a run of capitals is its own initialism (NVIDIA, HPE, UPS) up to two letters.
  if (words.length === 1) {
    const w = words[0];
    const caps = w.match(/\p{Lu}/gu) ?? [];
    return caps.length >= 2 && caps.length === w.replace(/[^\p{L}]/gu, "").length ? caps.slice(0, 2).join("") : first(w) || "·";
  }
  return (first(words[0]) + first(words[1])) || "·";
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
        "inline-flex shrink-0 select-none items-center justify-center rounded-lg border border-border bg-muted font-semibold tracking-tight text-foreground shadow-xs",
        SIZES[size],
        className,
      )}
      data-company-mark=""
    >
      {companyInitials(name)}
    </span>
  );
}
