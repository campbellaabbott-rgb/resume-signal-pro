/**
 * MY ACTIVITY (accounts-tools round 2, F23): what we have recorded about how
 * the member uses the site, read from their own rows only (lib/my-activity,
 * account_my_activity). Privacy says searches and clicks are recorded and
 * joined to the account; this card shows them.
 *
 * LOAD. Nothing is read until the member presses Show: the account page makes
 * no extra call on load (the owner asked us to be conscious of load).
 *
 * STATES, each its own sentence: not opened, loading, failed (with Try
 * again), not available yet (the reader is not deployed), nothing recorded,
 * and the record. A huge record shows its totals and the newest rows only,
 * and says the full record is in "Download all my data".
 */
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Activity, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { CardBoundary } from "@/components/account-settings/CardBoundary";
import { CALL_TIMEOUT_MS, failureOf, failureText, withTimeout } from "@/lib/settings-call";
import { KNOWN_KINDS, loadMyActivity, type ActivityAnswer, type MyActivity } from "@/lib/my-activity";

type Loader = () => Promise<ActivityAnswer>;

const defaultLoader: Loader = () =>
  loadMyActivity((fn, args) => supabase.rpc(fn as never, args as never) as unknown as PromiseLike<{ data: unknown; error: unknown }>);

/** The card in its own error boundary: a throw shows this card's Try again, never a blank page. */
export function MyActivityCard({ load = defaultLoader }: { load?: Loader }) {
  return <CardBoundary name="activity"><MyActivityBody load={load} /></CardBoundary>;
}

type View = { state: "closed" } | { state: "loading" } | ActivityAnswer;

function MyActivityBody({ load }: { load: Loader }) {
  const { t, i18n } = useTranslation();
  const lang = i18n?.language;
  const [view, setView] = useState<View>({ state: "closed" });
  const inFlight = useRef(false);

  const open = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setView({ state: "loading" });
    try {
      setView(await withTimeout(load(), CALL_TIMEOUT_MS));
    } catch (error) {
      setView({ state: "failed", error });
    } finally {
      inFlight.current = false;
    }
  };

  const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(lang, { year: "numeric", month: "short", day: "numeric" }) : "—");
  const moment = (iso: string) => new Date(iso).toLocaleString(lang, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  const num = (n: number) => n.toLocaleString(lang);
  const kind = (name: string) => ((KNOWN_KINDS as readonly string[]).includes(name) ? t(`accountActivity.kind.${name}`, name) : name);

  return (
    <div className="rounded-2xl border border-border bg-card p-5 mb-4 scroll-mt-28" id="activity" data-activity-card={view.state}>
      <div className="flex items-center gap-2 mb-1">
        <Activity className="w-4 h-4 text-primary" aria-hidden="true" />
        <h2 className="font-semibold text-foreground text-sm">{t("accountActivity.title", "My activity")}</h2>
      </div>
      <p className="text-xs text-muted-foreground mb-3">
        {t("accountActivity.intro", "What we have recorded about how you use the site, joined to this account: the pages you open, what you click and the searches you run. Only you and the site's owner can see it.")}
      </p>

      {view.state === "closed" && (
        <button type="button" onClick={() => void open()}
          className="inline-flex items-center gap-1.5 min-h-[36px] text-xs text-primary hover:underline" data-activity-open>
          {t("accountActivity.show", "Show my activity")}
        </button>
      )}

      {view.state === "loading" && (
        <p className="text-xs text-muted-foreground inline-flex items-center gap-1.5" role="status" aria-live="polite">
          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> {t("accountActivity.loading", "Reading your activity…")}
        </p>
      )}

      {view.state === "failed" && (
        <div role="alert" className="text-xs text-destructive" data-activity-failed>
          <p className="mb-1">{failureText(t, failureOf(view.error), t("accountActivity.failed", "We couldn't read your activity just now. Nothing was changed."))}</p>
          <button type="button" onClick={() => void open()} className="text-primary hover:underline min-h-[36px]">
            {t("accountActivity.retry", "Try again")}
          </button>
        </div>
      )}

      {view.state === "unavailable" && (
        <p className="text-xs text-muted-foreground" role="status" data-activity-unavailable>
          {t("accountActivity.unavailable", "Your activity record can't be shown here yet. It is in \"Download all my data\" below.")}
        </p>
      )}

      {view.state === "ready" && <Record activity={view.activity} day={day} moment={moment} num={num} kind={kind} />}

      <p className="text-xs text-muted-foreground mt-3">
        {t("accountActivity.eraseHow", "Deleting your account deletes this record too.")}
      </p>
    </div>
  );
}

function Record({ activity: a, day, moment, num, kind }: {
  activity: MyActivity;
  day: (iso: string | null) => string;
  moment: (iso: string) => string;
  num: (n: number) => string;
  kind: (name: string) => string;
}) {
  const { t } = useTranslation();
  if (a.total === 0) {
    return <p className="text-xs text-muted-foreground" role="status" data-activity-empty>{t("accountActivity.empty", "Nothing is recorded for this account yet.")}</p>;
  }
  return (
    <div className="space-y-3 text-xs" role="status" data-activity-ready>
      <p className="text-foreground" data-activity-total>
        {t("accountActivity.total", "Events recorded: {{events}}, from {{first}} to {{last}}.", { events: num(a.total), first: day(a.firstAt), last: day(a.lastAt) })}
      </p>

      {a.byName.length > 0 && (
        <section>
          <h3 className="font-medium text-foreground mb-1">{t("accountActivity.byKind", "What was recorded")}</h3>
          <ul className="flex flex-wrap gap-1.5" data-activity-kinds>
            {a.byName.map((k) => (
              <li key={k.name} className="rounded-full border border-border px-2 py-0.5 text-muted-foreground">
                {kind(k.name)} · {num(k.n)}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h3 className="font-medium text-foreground mb-1">{t("accountActivity.searches", "Your latest searches")}</h3>
        {a.searches.length === 0 ? (
          <p className="text-muted-foreground">{t("accountActivity.noSearches", "No job searches recorded.")}</p>
        ) : (
          <ul className="space-y-0.5" data-activity-searches>
            {a.searches.map((s, i) => (
              <li key={`${s.at}-${i}`} className="text-muted-foreground break-words">
                <span className="text-foreground">{s.q.trim() || t("accountActivity.searchNoWords", "(no words: a place or filters only)")}</span>
                {s.location.trim() ? ` · ${s.location}` : ""}
                {s.results !== null ? ` · ${t("accountActivity.results", "results: {{n}}", { n: num(s.results) })}` : ""}
                {` · ${moment(s.at)}`}
              </li>
            ))}
          </ul>
        )}
      </section>

      {a.recent.length > 0 && (
        <section>
          <h3 className="font-medium text-foreground mb-1">{t("accountActivity.recent", "Latest events")}</h3>
          <ol className="space-y-0.5 max-h-64 overflow-y-auto pr-1" data-activity-recent>
            {a.recent.map((e, i) => (
              <li key={`${e.at}-${i}`} className="text-muted-foreground break-words">
                <span className="text-foreground">{kind(e.name)}</span>
                {e.route ? ` · ${e.route}` : ""}
                {e.element ? ` · ${e.element}` : ""}
                {` · ${moment(e.at)}`}
              </li>
            ))}
          </ol>
          {a.total > a.recent.length && (
            <p className="text-muted-foreground mt-1" data-activity-shown>
              {t("accountActivity.shownOf", "Showing the latest {{shown}} of {{total}}. The full record is in \"Download all my data\" below.", { shown: num(a.recent.length), total: num(a.total) })}
            </p>
          )}
        </section>
      )}

      {a.browsers.length > 0 && (
        <section>
          <h3 className="font-medium text-foreground mb-1">{t("accountActivity.browsers", "Browsers joined to this account")}</h3>
          <ul className="space-y-0.5" data-activity-browsers>
            {a.browsers.map((b, i) => (
              <li key={i} className="text-muted-foreground">
                {[b.device, b.browser, b.os, b.country].filter(Boolean).join(" · ") || t("accountActivity.browserUnknown", "A browser")}
                {` · ${t("accountActivity.seen", "first seen {{first}}, last seen {{last}}", { first: day(b.firstSeen), last: day(b.lastSeen) })}`}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
