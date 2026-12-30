/**
 * THE DIRECTORY'S CONTROLS: the company search (CompanySearch, at the top of
 * the page), field (asks the server for the
 * boards hiring most in it), location, work mode, "states pay", "early-career
 * roles" (only once the reader answered that count), "growing",
 * and the sort, as one compact toolbar. Every control is a native, labelled element, so keyboard and
 * screen readers get what browsers give them; the fact-based ones are shown
 * only while the reader that answers them is reachable.
 */
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Search } from "lucide-react";
import { DIRECTORY_FIELDS, type DirectoryField, type DirectoryFilters, type DirectorySort, type WorkModeFilter } from "./directory-model";
import { countryName } from "./CompanyCard";

const selectCls = "h-9 max-w-full coarse:min-h-11 rounded-md border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const toggleCls = "inline-flex h-8 coarse:min-h-11 cursor-pointer select-none items-center gap-1.5 rounded-md border border-border-strong bg-card px-2.5 text-sm text-foreground has-[:checked]:border-primary has-[:checked]:bg-primary-tint has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring";

export interface DirectoryControlsProps {
  filters: DirectoryFilters;
  onFilters: (f: DirectoryFilters) => void;
  field: DirectoryField | "";
  onField: (f: DirectoryField | "") => void;
  sort: DirectorySort;
  onSort: (s: DirectorySort) => void;
  countries: string[];
  /** The facts reader answered: field, location, work mode, pay and their sorts work. */
  factsReady: boolean;
  /** The growth reader answered. */
  growthReady: boolean;
  /** The facts reader answered an early-career count: its filter and sort work. */
  entryReady?: boolean;
  /** Placed at the toolbar's end: the cards/table switch. */
  trailing?: ReactNode;
}

export function DirectoryControls({ filters, onFilters, field, onField, sort, onSort, countries, factsReady, growthReady, entryReady = false, trailing }: DirectoryControlsProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "en";
  const set = (patch: Partial<DirectoryFilters>) => onFilters({ ...filters, ...patch });
  const toggleMode = (m: WorkModeFilter) => set({ modes: filters.modes.includes(m) ? filters.modes.filter((x) => x !== m) : [...filters.modes, m] });

  // ONE COMPACT TOOLBAR: the selects at their natural width (their labels for
  // screen readers; each select's first option says what it holds), the
  // "show only" toggles, and the caller's view switch at the end. It wraps
  // onto a second line on a phone rather than scrolling.
  return (
    <section aria-labelledby="directory-find" className="mb-4" data-directory-controls="">
      <h3 id="directory-find" className="sr-only">{t("companyProfile.directory.findTitle", "Find a company")}</h3>
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-2" data-directory-toolbar="">
        {factsReady ? (
          <label className="min-w-0">
            <span className="sr-only">{t("companyProfile.directory.fieldLabel", "Field")}</span>
            <select name="field" value={field} onChange={(e) => onField(e.target.value as DirectoryField | "")} className={selectCls}>
              <option value="">{t("companyProfile.directory.fieldAll", "All fields")}</option>
              {DIRECTORY_FIELDS.map((f) => <option key={f} value={f}>{t(`jobsPage.categories.${f}`, f)}</option>)}
            </select>
          </label>
        ) : null}
        {factsReady && countries.length > 0 ? (
          <label className="min-w-0">
            <span className="sr-only">{t("companyProfile.directory.locationLabel", "Location")}</span>
            <select name="country" value={filters.country} onChange={(e) => set({ country: e.target.value })} className={selectCls}>
              <option value="">{t("companyProfile.directory.locationAll", "Anywhere")}</option>
              {countries.map((c) => <option key={c} value={c}>{countryName(c, lang)}</option>)}
            </select>
          </label>
        ) : null}
        <label className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
          <span>{t("companyProfile.directory.sortLabel", "Sort by")}</span>
          <select name="sort" value={sort} onChange={(e) => onSort(e.target.value as DirectorySort)} className={selectCls}>
            <option value="open">{t("companyProfile.directory.sortOpen", "Most open roles")}</option>
            {factsReady ? <option value="remote">{t("companyProfile.directory.sortRemote", "Largest remote share")}</option> : null}
            {factsReady ? <option value="pay">{t("companyProfile.directory.sortPay", "Largest share stating pay")}</option> : null}
            {factsReady && entryReady ? <option value="entry">{t("companyProfile.directory.sortEntry", "Largest early-career share")}</option> : null}
            {growthReady ? <option value="growth">{t("companyProfile.directory.sortGrowth", "Fastest growing")}</option> : null}
            <option value="name">{t("companyProfile.directory.sortName", "Name, A to Z")}</option>
          </select>
        </label>
        {factsReady || growthReady ? <span className="mx-1 hidden h-6 w-px bg-border sm:block" aria-hidden="true" /> : null}
        <fieldset className="flex flex-wrap items-center gap-1.5">
          <legend className="sr-only">{t("companyProfile.directory.showOnly", "Show only companies that")}</legend>
          {factsReady ? (
            <>
              <label className={toggleCls}>
                <input type="checkbox" className="h-3.5 w-3.5 accent-primary" checked={filters.modes.includes("remote")} onChange={() => toggleMode("remote")} />
                {t("companyProfile.directory.filterRemote", "Have remote roles")}
              </label>
              <label className={toggleCls}>
                <input type="checkbox" className="h-3.5 w-3.5 accent-primary" checked={filters.modes.includes("hybrid")} onChange={() => toggleMode("hybrid")} />
                {t("companyProfile.directory.filterHybrid", "Have hybrid roles")}
              </label>
              <label className={toggleCls}>
                <input type="checkbox" className="h-3.5 w-3.5 accent-primary" checked={filters.pay} onChange={() => set({ pay: !filters.pay })} />
                {t("companyProfile.directory.filterPay", "State pay on most roles")}
              </label>
              {entryReady ? (
                <label className={toggleCls}>
                  <input type="checkbox" className="h-3.5 w-3.5 accent-primary" checked={filters.entry} onChange={() => set({ entry: !filters.entry })} />
                  {t("companyProfile.directory.filterEntry", "Have early-career roles")}
                </label>
              ) : null}
            </>
          ) : null}
          {growthReady ? (
            <label className={toggleCls}>
              <input type="checkbox" className="h-3.5 w-3.5 accent-primary" checked={filters.growing} onChange={() => set({ growing: !filters.growing })} />
              {t("companyProfile.directory.filterGrowing", "Are growing")}
            </label>
          ) : null}
        </fieldset>
        {trailing ? <div className="ml-auto">{trailing}</div> : null}
      </div>
    </section>
  );
}

/** How long the search waits after the last keystroke, and the fewest letters it searches by. */
export const SEARCH_DEBOUNCE_MS = 250;
export const SEARCH_MIN_CHARS = 2;

/**
 * The company search, the first control on the page: a name search over
 * every company the page holds. DEBOUNCED: the page hears a query only
 * SEARCH_DEBOUNCE_MS after the last keystroke, and only from
 * SEARCH_MIN_CHARS letters (fewer reads as no search), so typing one or two
 * letters never fans out a read per keystroke.
 */
export function CompanySearch({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const { t } = useTranslation();
  const [value, setValue] = useState(query);
  // The page cleared the search (Clear filters): the box follows.
  useEffect(() => { if (query === "") setValue((v) => (v.trim().length >= SEARCH_MIN_CHARS ? "" : v)); }, [query]);
  useEffect(() => {
    const q = value.trim().length >= SEARCH_MIN_CHARS ? value : "";
    if (q === query) return;
    const id = setTimeout(() => onQuery(q), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
    // onQuery is a fresh closure each render; the value is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, query]);
  return (
    <div className="max-w-2xl" role="search" data-directory-search="">
      <label className="block text-sm font-medium text-foreground">
        <span className="sr-only">{t("companyProfile.directory.searchTitle", "Search a company")}</span>
        <span className="relative mt-1.5 block">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            name="company-name"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={t("companyProfile.directory.searchPlaceholder", "Search these companies")}
            className="h-12 w-full rounded-lg border border-input bg-background pl-11 pr-3 text-base text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            autoComplete="off"
          />
        </span>
      </label>
    </div>
  );
}
