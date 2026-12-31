/**
 * A TILE'S TWO QUIET ACTIONS (round 11), at its foot beside the roles link:
 * Compare (an icon toggle, aria-pressed, named "Compare <company>") and
 * Follow (FollowCompany). They sit above the tile's
 * stretched company link (z-10), so each is its own target, and they render
 * only inside the page's CompareProvider: a tile drawn alone has none.
 *
 * A full comparison refuses a fourth company rather than drop one the reader
 * chose; the toggle then says why in its own description, and the page's
 * status region (Companies.tsx) says each add, removal and refusal once.
 */
import { createContext, useContext, useId } from "react";
import { useTranslation } from "react-i18next";
import { Check, GitCompareArrows } from "lucide-react";
import { count as fmtCount } from "@/lib/format";
import { COMPARE_MAX, compareKey } from "./compare-model";
import type { DirectoryRow } from "./directory-model";
import { FollowCompany } from "./FollowCompany";

export interface CompareApi {
  has: (token: string) => boolean;
  toggle: (row: DirectoryRow) => void;
  full: boolean;
}
export const CompareContext = createContext<CompareApi | null>(null);

export function TileActions({ row }: { row: DirectoryRow }) {
  const api = useContext(CompareContext);
  const { t, i18n } = useTranslation();
  const id = useId();
  if (!api) return null;
  const on = api.has(compareKey(row));
  const blocked = !on && api.full;
  return (
    <div className="relative z-10 flex shrink-0 items-center gap-1" data-tile-actions="">
      <button
        type="button"
        aria-pressed={on}
        aria-disabled={blocked || undefined}
        aria-describedby={blocked ? `${id}-full` : undefined}
        onClick={() => api.toggle(row)}
        aria-label={t("companyProfile.directory.compareToggle", "Compare {{company}}", { company: row.name })}
        title={t("companyProfile.directory.compareOpen", "Compare")}
        className={`inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring coarse:h-11 coarse:w-11 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 ${
          on ? "border-primary bg-primary-tint text-primary" : "border-transparent text-muted-foreground hover:border-border hover:bg-muted hover:text-foreground"
        }`}
        data-compare-toggle={row.token}
      >
        {on ? <Check className="h-4 w-4" aria-hidden="true" /> : <GitCompareArrows className="h-4 w-4" aria-hidden="true" />}
      </button>
      {blocked ? (
        <span id={`${id}-full`} hidden>
          {t("companyProfile.directory.compareFull", "You can compare up to {{max}} companies. Remove one first.", { max: fmtCount(COMPARE_MAX, { lng: i18n.language || "en" }) })}
        </span>
      ) : null}
      <FollowCompany row={row} />
    </div>
  );
}
