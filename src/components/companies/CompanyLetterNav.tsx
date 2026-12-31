/**
 * "Companies A–Z": the letter pages the bake wrote (get-found round 14,
 * /companies/<letter>), on the React /companies page too, so a person sees the
 * same way in a crawler is given. Read from /companies-letters-index.json (the
 * letters alone, not every row: round 15); only a
 * letter with a page of its own is linked, and nothing shows until the file
 * answers (a missing file prints nothing).
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { HeadT } from "@/lib/seo/board-heads";
import { companyLetterLabel, companyLetterPath, loadCompanyLettersIndex, type CompanyLetterEntry } from "@/lib/company/letters";

export function CompanyLetterNav() {
  const { t } = useTranslation();
  const [letters, setLetters] = useState<CompanyLetterEntry[]>([]);
  useEffect(() => {
    let live = true;
    loadCompanyLettersIndex().then((f) => { if (live && f) setLetters(f.letters.filter((l) => l.page)); }).catch(() => {});
    return () => { live = false; };
  }, []);
  if (!letters.length) return null;
  const tx: HeadT = (key, defaultValue, vars) => String(t(key, { defaultValue, ...(vars ?? {}) }));
  const label = t("companyProfile.letterPage.navLabel", "Companies A–Z");
  return (
    <nav className="mt-6 max-w-3xl text-sm" aria-label={label} data-directory-letters="">
      <span className="text-muted-foreground">{label}: </span>
      {letters.flatMap((l, i) => {
        const link = <Link key={l.slug} to={companyLetterPath(l.slug)} className="text-primary hover:underline">{companyLetterLabel(l.slug, tx)}</Link>;
        return i ? [<span key={`s${l.slug}`} className="text-muted-foreground"> · </span>, link] : [link];
      })}
    </nav>
  );
}
