// Today's reason to come back (2026-12-21): how many new jobs match the saved
// searches since each was last opened, and a line for each of the top three
// that opens it. Changing or deleting a search stays in Settings
// (SavedSearchesCard), where a failed read is said.
//
// ALWAYS THERE (X18, acct round 8): with nothing new the searches still show,
// as one quiet line of names that open them and a Manage link, from the same
// two reads. It names no count: a count the board did not answer is not zero.

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { BellRing } from "lucide-react";
import { count as fmtCount } from "@/lib/format";
import { SEARCHES_CHANGED_EVENT } from "@/lib/account-job-actions";
import { readSavedSearches } from "@/lib/saved-searches-read";
import { holdNewCounts, newSinceCounts, openSavedSearch, type NewCount, type SearchToCount } from "@/lib/saved-search-news";
import { withTimeout } from "@/lib/settings-call";
import { useHiddenSavedSearches } from "@/lib/saved-search-hidden";

const LINES = 3;
type Row = SearchToCount & { name: string };

export function SavedSearchNews() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [rows, setRows] = useState<Row[]>([]);
  const [counts, setCounts] = useState<Record<string, NewCount>>({});
  // The counts were asked: until then the quiet line would only flash before the news.
  const [counted, setCounted] = useState(false);
  const seq = useRef(0);
  // A search deleted in Settings leaves at once, not when its Undo runs out (acct round 3).
  const hidden = useHiddenSavedSearches();

  useEffect(() => {
    const letGo = holdNewCounts();
    const load = async (withCounts: boolean) => {
      const mine = ++seq.current;
      const { data, error } = await withTimeout(readSavedSearches()).catch((e: unknown) => ({ data: undefined, error: e }));
      if (mine !== seq.current || error || !Array.isArray(data)) return;
      setRows(data as Row[]);
      // A search saved during the visit starts at "now": it has nothing new to count.
      if (!withCounts) return;
      const c = await newSinceCounts(data as Row[]);
      if (alive) { setCounts(c); setCounted(true); }
    };
    let alive = true;
    void load(true);
    // A search deleted in Settings leaves Today too.
    const reload = () => void load(false);
    window.addEventListener(SEARCHES_CHANGED_EVENT, reload);
    return () => { alive = false; seq.current++; window.removeEventListener(SEARCHES_CHANGED_EVENT, reload); letGo(); };
  }, []);

  const visible = rows.filter((r) => !hidden.has(r.id));
  const fresh = visible.filter((r) => (counts[r.id]?.n ?? 0) > 0).sort((a, b) => counts[b.id].n - counts[a.id].n);
  const lngQuiet = i18n.language;
  const manage = (
    <a href="#searches" className="inline-flex min-h-11 items-center text-xs font-medium text-primary hover:underline" data-search-manage>
      {t("accountView.ssManage", "Manage searches")}
    </a>
  );
  if (fresh.length === 0) {
    if (!counted || visible.length === 0) return null;
    return (
      <section className="rounded-2xl border border-border bg-card px-4 py-1 mb-6" aria-labelledby="search-quiet-title" data-search-quiet>
        <div className="flex flex-wrap items-center gap-x-3">
          <h2 id="search-quiet-title" className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <BellRing className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden="true" />
            {t("accountView.ssYourSearches", "Your saved searches:")}
          </h2>
          <ul className="contents">
            {visible.slice(0, LINES).map((r) => (
              <li key={r.id} className="min-w-0">
                <button
                  type="button"
                  onClick={() => openSavedSearch(r, lngQuiet, navigate)}
                  aria-label={t("accountView.ssOpenSearch", "Open the search {{name}}", { name: r.name })}
                  className="inline-flex min-h-11 max-w-[14rem] items-center text-sm text-foreground hover:text-primary hover:underline"
                  data-search-quiet-row={r.id}
                >
                  <span className="truncate">{r.name}</span>
                </button>
              </li>
            ))}
          </ul>
          {visible.length > LINES && (
            <a href="#searches" className="inline-flex min-h-11 items-center text-xs text-muted-foreground hover:underline">{t("accountView.followMore", "{{n}} more under Saved searches.", { n: fmtCount(visible.length - LINES, { lng: lngQuiet }) })}</a>
          )}
          <span className="ml-auto">{manage}</span>
        </div>
        {/* A count the board did not answer is not "nothing new" (round 12, r8 #13). */}
        {visible.some((r) => counts[r.id]?.unchecked) && (
          <p className="pb-2 text-xs text-muted-foreground" data-search-unchecked>
            {t("accountView.ssQuietUnchecked", "We couldn't check for new jobs just now. We'll check again on your next visit.")}
          </p>
        )}
      </section>
    );
  }
  // One job can match two searches (acct 12-22): a sum of the searches' counts
  // counted it twice. With news on more than one search the headline gives no
  // total and each line's badge carries its own; one search's count is exact.
  const several = fresh.length > 1;
  const total = several ? 0 : counts[fresh[0].id].n;
  // A capped count is "at least" (NB-21): the headline says so, as the lines do.
  const capped = !several && counts[fresh[0].id].capped;
  const lng = i18n.language;
  return (
    <section className="rounded-2xl border border-primary/25 bg-primary/5 p-4 mb-6" aria-labelledby="search-news-title" data-search-news>
      <h2 id="search-news-title" className="flex items-start gap-2 text-sm font-semibold text-foreground" data-new-headline={several ? "several" : capped ? "capped" : "exact"}>
        <BellRing className="mt-0.5 w-4 h-4 text-primary shrink-0" aria-hidden="true" />
        {several
          ? t("accountPage.ssNewHeadlineMany", "New jobs for your saved searches since your last visit")
          : capped
          ? t("mailPrefs.newHeadlineCapped", "{{n}} new jobs match your saved searches since your last visit", { n: `${fmtCount(total, { lng })}+` })
          : t("accountPage.ssNewHeadline", "{{count}} new jobs match your saved searches since your last visit", { count: total })}
      </h2>
      <ul className="mt-1">
        {fresh.slice(0, LINES).map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => openSavedSearch(r, lng, navigate)} className="flex min-h-11 w-full items-center gap-2 text-left text-sm text-foreground hover:text-primary" data-search-news-row={r.id}>
              <span className="min-w-0 truncate">{r.name}</span>{" "}
              <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                {t("accountPage.ssNewBadge", "{{n}} new", { n: `${fmtCount(counts[r.id].n, { lng })}${counts[r.id].capped ? "+" : ""}` })}
              </span>{" "}
              <span className="ml-auto shrink-0 text-xs font-semibold text-primary">{t("accountPage.ssView", "View →")}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-x-3">
        {fresh.length > LINES && (
          <a href="#searches" className="inline-block text-xs text-primary hover:underline">
            {t("accountView.followMore", "{{n}} more under Saved searches.", { n: fmtCount(fresh.length - LINES, { lng }) })}
          </a>
        )}
        <span className="ml-auto">{manage}</span>
      </div>
    </section>
  );
}
