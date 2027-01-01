/**
 * THE EMPLOYER'S OWN LOGO ON ITS COMPANY PAGE (companies round 16).
 *
 * The directory showed the employer's logo (served from our own host,
 * public/logos/) and the company page the same employer's first letter in a
 * grey box, on desktop only. The header now shows what the directory shows:
 * the logo for a board the directory carries one for, else the tinted
 * initials (CompanyMark), at every width.
 *
 * The logo map is the directory's (WELL_KNOWN, ~22 KB), so it is read in its
 * own chunk: the company page's bundle does not carry the list, and until it
 * arrives the initials stand in at the same size (no shift). Decorative
 * (alt=""): the name is the heading beside it.
 */
import { lazy, Suspense } from "react";
import { CompanyMark } from "@/components/companies/CompanyMark";

const CompanyLogo = lazy(() => import("@/components/companies/CompanyLogo").then((m) => ({ default: m.CompanyLogo })));

/** One box at every width: 40 px on a phone beside the heading, 48 px from sm up. */
export const HEADER_LOGO_BOX = "h-10 w-10 sm:h-12 sm:w-12";

export function HeaderLogo({ name, tokens }: { name: string; tokens: readonly string[] }) {
  const mark = <CompanyMark name={name} size="md" className={HEADER_LOGO_BOX} />;
  return (
    <span className="mt-0.5 inline-flex shrink-0" data-company-header-logo="">
      <Suspense fallback={mark}>
        <CompanyLogo name={name} tokens={tokens} size="md" eager className={HEADER_LOGO_BOX} />
      </Suspense>
    </span>
  );
}
