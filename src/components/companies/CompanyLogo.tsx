/**
 * AN EMPLOYER'S LOGO ON THE DIRECTORY, SERVED FROM OUR OWN HOST.
 *
 * Each well-known employer's logo was fetched once from that employer's own
 * domain or its own CDN (its apple-touch-icon, the icon its homepage names,
 * or its favicon.ico), scaled to 64 px (an icon under 64 px is centred on a
 * white square, never upscaled) and committed under public/logos/;
 * public/logos/manifest.json records, per file, the address it came from,
 * how it was found and the date. The visitor's browser asks only our host, so no
 * employer learns who looked at the page. The logo identifies the employer
 * beside its name (nominative use); it is decorative (alt=""), because the
 * name is printed next to it.
 *
 * Anything without a logo, or whose file fails to load, shows CompanyMark
 * (the initials tile). Width and height are always set, so a logo arriving
 * late never moves the tile; below the fold it loads lazily.
 */
import { useState } from "react";
import { cn } from "@/lib/utils";
import { CompanyMark } from "./CompanyMark";
import { LOGO_SLUGS } from "./logo-slugs";
import { WELL_KNOWN } from "./well-known";

/** The file name a well-known employer's logo is saved under: "The Home Depot" → "the-home-depot". */
export function logoSlug(name: string): string {
  return String(name ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’.]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Board token → logo slug, for the well-known employers that have a logo. */
const BY_TOKEN: ReadonlyMap<string, string> = (() => {
  const m = new Map<string, string>();
  for (const e of WELL_KNOWN) {
    const slug = logoSlug(e.name);
    if (!LOGO_SLUGS.has(slug)) continue;
    for (const tok of e.tokens) m.set(tok, slug);
  }
  return m;
})();

/** The logo's address for a row's boards, or null when none of them has one. */
export function logoFor(tokens: readonly string[]): string | null {
  for (const tok of tokens) {
    const slug = BY_TOKEN.get(tok);
    if (slug) return `/logos/${slug}.png`;
  }
  return null;
}

const PX = { sm: 36, md: 44, lg: 56 } as const;
const BOX = { sm: "h-9 w-9", md: "h-11 w-11", lg: "h-14 w-14" } as const;

export function CompanyLogo({
  name, tokens, size = "md", eager = false, className,
}: {
  name: string;
  tokens: readonly string[];
  size?: keyof typeof PX;
  /** Above the fold: load at once rather than lazily. */
  eager?: boolean;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const src = logoFor(tokens);
  if (!src || failed) return <CompanyMark name={name} size={size} className={className} />;
  return (
    <img
      src={src}
      alt=""
      width={PX[size]}
      height={PX[size]}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      onError={() => setFailed(true)}
      className={cn("shrink-0 select-none rounded-lg border border-border bg-muted object-contain", BOX[size], className)}
      data-company-logo=""
    />
  );
}
