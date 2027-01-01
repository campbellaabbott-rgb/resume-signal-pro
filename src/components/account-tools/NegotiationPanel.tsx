/**
 * KNOW YOUR NUMBER: A SALARY NEGOTIATION HELPER FOR A TRACKER ROW (account, 2026-12-19).
 *
 * Owner, 2026-12-19: "Please continue upgrading our accounts and account
 * tools"; north star, "a platform that helps people get jobs". Under a row at
 * Offer (and, as a preview, Interviewing), one button opens:
 *
 *  - what public postings for the same role in the same place STATE as pay
 *    (lib/negotiation over lib/market-sample's one list call): the middle
 *    half, lowest to highest, the median, "N of M state pay" and when it was
 *    read; nothing under five stating rows but that count;
 *  - the posting's own stated pay, placed against that range;
 *  - at Offer, a box for the offer (base, currency, period), kept only in
 *    this browser under the signed-in user and the row, and where it sits;
 *  - a counter-offer note built by fixed rules from the range and the
 *    person's figure, editable, ready to copy. Never sent anywhere.
 *
 * Stated pay in public postings, not what people were paid: the panel says
 * so. The sample is kept for this tab for 30 minutes per role and place.
 * No AI call; nothing is written to the server.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ClipboardCopy, Loader2, Scale } from "lucide-react";
import { toast } from "sonner";
import { ToolBoundary } from "@/components/account-tools/ToolBoundary";
import { PastePostingBox } from "@/components/account-tools/PastePostingBox";
import { useRerenderAt } from "@/components/account-tools/useRerenderAt";
import { MarketError } from "@/lib/market-sample";
import {
  annualOf, counterAsk, fetchRolePay, OFFER_CURRENCIES, OFFER_PERIODS, parseAmount, placeIn, positionIn, postingPay,
  readSavedOffer, writeSavedOffer, type OfferPeriod, type Placement, type RolePay, type SavedOffer,
} from "@/lib/negotiation";
import { resumeFingerprint } from "@/lib/gap-report";
import { count as fmtCount, dateTime as fmtDateTime, money as fmtMoney } from "@/lib/format";

export interface NegotiationRow {
  id: string;
  company: string;
  role?: string | null;
  status: string;
  job_posting?: string | null;
  location?: string | null;
}

export interface NegotiationPanelProps {
  app: NegotiationRow;
  /** The signed-in user: the offer is kept in this browser under their id and the row's. */
  userId: string;
  /** The résumé matching uses: its place is searched when the row has none. */
  resumeText: string | null;
  /** Open on mount. */
  defaultOpen?: boolean;
  /** Saves a pasted posting on the row (T3): offered where the panel has none. */
  onPosting?: (text: string) => Promise<boolean>;
}

export const ROLE_PAY_CACHE_MS = 30 * 60 * 1000;
const cacheKeyOf = (role: string, location: string, resume: string) =>
  `rb:role-pay:${resumeFingerprint(JSON.stringify([role.toLowerCase(), location.toLowerCase(), location ? "" : resumeFingerprint(resume)]))}`;

function readCache(key: string, now = Date.now()): RolePay | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const v = JSON.parse(raw) as { at: number; pay: RolePay };
    if (!v || typeof v.at !== "number" || now - v.at > ROLE_PAY_CACHE_MS || !v.pay || typeof v.pay.sampled !== "number") return null;
    return v.pay;
  } catch { return null; }
}
function writeCache(key: string, pay: RolePay) {
  try { sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), pay })); } catch { /* full or private: shown, not kept */ }
}

/** The panel inside its own error boundary: a throw shows "couldn't load — Try again", never a blank page. */
export function NegotiationPanel(props: NegotiationPanelProps) {
  return <ToolBoundary tool="negotiation"><NegotiationBody {...props} /></ToolBoundary>;
}

type Failure = { kind: "budget" | "timeout" | "failed"; resetAt: string | null };
const EMPTY_OFFER = (currency: string): SavedOffer => ({ amount: "", currency, period: "year" });

function NegotiationBody({ app, userId, resumeText, defaultOpen = false, onPosting }: NegotiationPanelProps) {
  const { t, i18n } = useTranslation();
  const lng = i18n.language;
  const shown = app.status === "offer" || app.status === "interviewing";
  const atOffer = app.status === "offer";
  const [open, setOpen] = useState(defaultOpen);
  const role = (app.role ?? "").replace(/\s+/g, " ").trim();
  const location = (app.location ?? "").trim();
  const resume = (resumeText ?? "").trim();
  const key = role ? cacheKeyOf(role, location, resume) : "";

  const [pay, setPay] = useState<RolePay | null>(null);
  const [failed, setFailed] = useState<Failure | null>(null);
  // Try again comes back by itself when the reading allowance resets (T11).
  useRerenderAt(failed?.kind === "budget" ? failed.resetAt : null);
  const [attempt, setAttempt] = useState(0);
  const loading = useRef(false);

  useEffect(() => {
    if (!open || !shown || !role) { setPay(null); setFailed(null); return; }
    const cached = attempt === 0 ? readCache(key) : null;
    if (cached) { setPay(cached); setFailed(null); return; }
    // An answer for another row, role, place or résumé, an earlier attempt, or an unmounted panel is dropped.
    let cancelled = false;
    loading.current = true;
    setPay(null);
    setFailed(null);
    fetchRolePay(role, location, resume).then(
      (p) => {
        if (cancelled) return;
        loading.current = false;
        if (p) { setPay(p); writeCache(key, p); }
      },
      (e) => {
        if (cancelled) return;
        loading.current = false;
        setFailed(e instanceof MarketError ? { kind: e.kind, resetAt: e.resetAt } : { kind: "failed", resetAt: null });
      },
    );
    return () => { cancelled = true; loading.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, shown, key, attempt]);

  const retry = () => {
    if (loading.current) return;
    loading.current = true;
    setAttempt((a) => a + 1);
  };

  const own = useMemo(() => postingPay(app.job_posting), [app.job_posting]);

  // ── The offer, kept in this browser only ──
  const defaultCurrency = pay?.pay?.currency ?? own?.currency ?? "USD";
  const [saved, setSaved] = useState<SavedOffer | null>(() => readSavedOffer(userId, app.id));
  const [form, setForm] = useState<SavedOffer>(() => saved ?? EMPTY_OFFER(defaultCurrency));
  const [saveMsg, setSaveMsg] = useState<"saved" | "refused" | "forgotten" | null>(null);
  const [saving, setSaving] = useState(false);
  const [copying, setCopying] = useState(false);
  const touched = useRef(false);

  useEffect(() => {
    // Another row or another person: their own kept offer, never the last one's.
    const s = readSavedOffer(userId, app.id);
    setSaved(s);
    setForm(s ?? EMPTY_OFFER(defaultCurrency));
    setSaveMsg(null);
    touched.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, app.id]);

  useEffect(() => {
    // Until the person picks one, the currency follows what the postings state.
    if (!saved && !touched.current && form.amount === "") setForm((f) => ({ ...f, currency: defaultCurrency }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultCurrency]);

  const edit = (patch: Partial<SavedOffer>) => {
    touched.current = true;
    setSaveMsg(null);
    setForm((f) => ({ ...f, ...patch }));
  };

  const save = () => {
    if (saving) return;
    setSaving(true);
    const next: SavedOffer = { ...form, amount: form.amount.trim() };
    if (writeSavedOffer(userId, app.id, next)) {
      setSaved(next);
      setSaveMsg("saved");
    } else {
      // A refused write keeps nothing: the box goes back to what was kept, and says so.
      setForm(saved ?? EMPTY_OFFER(defaultCurrency));
      setSaveMsg("refused");
    }
    setSaving(false);
  };
  const forget = () => {
    if (saving) return;
    setSaving(true);
    if (writeSavedOffer(userId, app.id, null)) {
      setSaved(null);
      setForm(EMPTY_OFFER(defaultCurrency));
      setSaveMsg("forgotten");
    } else {
      setSaveMsg("refused");
    }
    setSaving(false);
  };

  if (!shown) return null;

  const m = (v: number, cur: string, compact = false) => fmtMoney(v, cur, { compact, lng });
  const per = (p: OfferPeriod) => p === "hour" ? t("accountTools.negPerHour", "an hour") : p === "month" ? t("accountTools.negPerMonth", "a month") : t("accountTools.negPerYear", "a year");
  const placeWords = (p: Placement) => ({
    below: t("accountTools.negPlaceBelow", "below the lowest figure these postings state"),
    lower: t("accountTools.negPlaceLower", "in the lowest quarter of what these postings state"),
    middle: t("accountTools.negPlaceMiddle", "in the middle half of what these postings state"),
    upper: t("accountTools.negPlaceUpper", "in the top quarter of what these postings state"),
    above: t("accountTools.negPlaceAbove", "above the highest figure these postings state"),
  })[p];

  const title = role
    ? t("accountTools.negTitle", "Know your number: {{role}} at {{company}}", { role, company: app.company })
    : t("accountTools.negTitleCompany", "Know your number: {{company}}", { company: app.company });
  const range = pay?.pay ?? null;

  // ── The offer as a number ──
  const amount = parseAmount(form.amount);
  const offerAnnual = amount !== null ? annualOf(amount, form.period) : null;
  const ask = amount !== null ? counterAsk({ amount, currency: form.currency, period: form.period }, range, own) : null;

  const placeLabel = (p: RolePay) => !p.place
    ? t("accountTools.negSubAnywhere", "{{role}} postings anywhere: this application names no place and none was read from your résumé.", { role: p.role })
    : p.place.from === "row"
      ? t("accountTools.negSubPlace", "{{role}} postings in {{place}}", { role: p.role, place: p.place.label })
      : t("accountTools.negSubResumePlace", "{{role}} postings near {{place}}, the place on your résumé", { role: p.role, place: p.place.label });

  const draft = (): string => {
    const lines: string[] = [t("accountTools.negNoteHello", "Hello,"), ""];
    lines.push(role
      ? t("accountTools.negNoteThanks", "Thank you for the offer for the {{role}} role at {{company}}. I'm glad to have got this far, and I'd like to join.", { role, company: app.company })
      : t("accountTools.negNoteThanksCompany", "Thank you for the offer to join {{company}}. I'm glad to have got this far, and I'd like to join.", { company: app.company }));
    lines.push("");
    const facts: string[] = [t("accountTools.negNoteAskOpen", "Before I accept, I'd like to talk about the base pay.")];
    if (range && pay && range.currency === form.currency) {
      facts.push(pay.place
        ? t("accountTools.negNoteMarketPlace", "Of {{n}} public postings for {{role}} roles in {{place}} that state pay, the middle half state between {{low}} and {{high}} a year.", { n: fmtCount(range.stated, { lng }), role: pay.role, place: pay.place.label, low: m(range.midLow, range.currency), high: m(range.midHigh, range.currency) })
        : t("accountTools.negNoteMarket", "Of {{n}} public postings for {{role}} roles that state pay, the middle half state between {{low}} and {{high}} a year.", { n: fmtCount(range.stated, { lng }), role: pay.role, low: m(range.midLow, range.currency), high: m(range.midHigh, range.currency) }));
    }
    if (own) facts.push(t("accountTools.negNotePosting", "The posting for this role stated {{pay}}.", { pay: own.text }));
    if (ask) {
      // No same-level figure to point to: the note asks for room and names no number.
      facts.push(ask.ask === null
        ? t("accountTools.negNoteAskNeutral", "Based on what I'd bring to the role, is there room to improve the base pay?")
        : t("accountTools.negNoteAskData", "Given that, and what I'd bring to the role, I'd like to ask for a base of {{ask}} {{per}}. Is there room to get there?", { ask: m(ask.ask, form.currency), per: per(form.period) }));
    }
    lines.push(facts.join(" "), "", t("accountTools.negNoteClose", "Thank you again. I look forward to hearing from you."));
    return lines.join("\n");
  };
  const generated = ask ? draft() : "";
  const note = form.note ?? generated;

  const copy = async () => {
    if (copying || !note) return;
    setCopying(true);
    try {
      if (!navigator.clipboard?.writeText) throw new Error("no clipboard");
      await navigator.clipboard.writeText(note);
      toast.success(t("accountTools.negCopied", "Counter-offer note copied."));
    } catch {
      toast.error(t("accountTools.negCopyFailed", "Couldn't copy. Select the text and copy it."));
    } finally {
      setCopying(false);
    }
  };

  const heading = "text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5";
  const noteCls = "text-xs text-muted-foreground";

  const rangeBlock = (): ReactNode => {
    if (!role) return <p className="text-sm text-muted-foreground" data-neg="no-title">{t("accountTools.negNoTitle", "Add the job title to this application to compare its pay with other postings.")}</p>;
    if (failed) {
      const budget = failed.kind === "budget";
      const resetFuture = failed.resetAt && Date.parse(failed.resetAt) > Date.now() ? failed.resetAt : null;
      return (
        <div role="status" data-neg-failure={failed.kind}>
          <p className="text-sm text-muted-foreground mb-1">
            {budget
              ? (resetFuture
                ? t("accountTools.negBudget", "You've used the job board's reading allowance for now. It resets {{when}}.", { when: fmtDateTime(resetFuture, { lng }) })
                : t("accountTools.negBudgetSoon", "You've used the job board's reading allowance for now. It resets shortly."))
              : failed.kind === "timeout"
                ? t("accountTools.negTimeout", "The job board is slow to answer right now.")
                : t("accountTools.negError", "The job board didn't answer just now.")}
          </p>
          {(!budget || !resetFuture) && (
            <button type="button" onClick={retry} className="min-h-9 coarse:min-h-11 text-xs font-semibold text-primary hover:underline">{t("accountTools.negRetry", "Try again")}</button>
          )}
        </div>
      );
    }
    if (!pay) {
      return (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />{t("accountTools.negLoading", "Reading what postings for this role state…")}
        </p>
      );
    }
    if (pay.sampled === 0) {
      return (
        <>
          <p className={noteCls}>{placeLabel(pay)}</p>
          <p className="text-sm text-muted-foreground" data-neg="empty">{t("accountTools.negEmpty", "No live postings for this role and place right now, so there's no range to compare with.")}</p>
        </>
      );
    }
    const left = (v: number) => `${Math.round(positionIn(v, range!) * 100)}%`;
    return (
      <>
        <p className={`${noteCls} mb-2`}>{placeLabel(pay)}</p>
        {range ? (
          <div data-neg="range">
            <p className="text-sm font-medium text-foreground">{t("accountTools.negMiddle", "The middle half state {{low}} to {{high}} a year.", { low: m(range.midLow, range.currency), high: m(range.midHigh, range.currency) })}</p>
            <p className={noteCls}>{t("accountTools.negMedian", "Median: {{median}} a year. Lowest to highest: {{low}} to {{high}}.", { median: m(range.median, range.currency), low: m(range.low, range.currency), high: m(range.high, range.currency) })}</p>
            <div className="relative mt-2 mb-1 h-2.5 rounded-full bg-muted" aria-hidden="true">
              <div className="absolute inset-y-0 rounded-full bg-primary/30" style={{ left: left(range.midLow), right: `${100 - Math.round(positionIn(range.midHigh, range) * 100)}%` }} />
              <div className="absolute inset-y-0 w-0.5 bg-primary" style={{ left: left(range.median) }} />
              {own && own.low !== null && own.currency === range.currency && (
                <div data-neg-mark="posting" className="absolute -top-0.5 h-3.5 rounded-sm border-2 border-success" style={{ left: left(own.low), width: `max(4px, ${Math.round((positionIn(own.high ?? own.low, range) - positionIn(own.low, range)) * 100)}%)` }} />
              )}
              {offerAnnual !== null && form.currency === range.currency && (
                <div data-neg-mark="offer" className="absolute -top-1 h-4 w-1 rounded-sm bg-foreground" style={{ left: left(offerAnnual) }} />
              )}
            </div>
            <p className={noteCls} data-neg="basis">{t("accountTools.negBasis", "From the {{n}} of {{total}} postings that state pay in {{currency}}, read {{when}}.", { n: fmtCount(range.stated, { lng }), total: fmtCount(pay.sampled, { lng }), currency: range.currency, when: fmtDateTime(pay.at, { lng }) })}</p>
          </div>
        ) : pay.stated > 0 ? (
          <p className={noteCls} data-neg="too-few">{t("accountTools.negTooFew", "Only {{n}} of {{total}} postings state pay in one currency: too few to give a range.", { n: fmtCount(pay.stated - pay.otherCurrency, { lng }), total: fmtCount(pay.sampled, { lng }) })}</p>
        ) : (
          <p className={noteCls} data-neg="none">{t("accountTools.negNone", "None of the {{total}} postings for this role and place states a yearly figure.", { total: fmtCount(pay.sampled, { lng }) })}</p>
        )}
        {(pay.levelLeftOut ?? 0) > 0 && <p className={noteCls} data-neg="level-left-out">{t("accountTools.negLevelLeftOut", "{{n}} more postings name a different level in their title, such as senior or intern, and are left out.", { n: fmtCount(pay.levelLeftOut ?? 0, { lng }) })}</p>}
        {pay.otherCurrency > 0 && <p className={noteCls} data-neg="other-currency">{t("accountTools.negOtherCurrency", "{{n}} more state pay in another currency and are left out.", { n: fmtCount(pay.otherCurrency, { lng }) })}</p>}
        {pay.unannualised > 0 && <p className={noteCls} data-neg="unannualised">{t("accountTools.negUnannualised", "{{n}} state pay we can't put on a yearly scale, such as an hourly rate with no hours, and are left out.", { n: fmtCount(pay.unannualised, { lng }) })}</p>}
      </>
    );
  };

  const postingBlock = (): ReactNode => {
    if (!own) {
      return (app.job_posting ?? "").trim()
        ? <p className={noteCls} data-neg-posting="none">{t("accountTools.negPostingNone", "The posting saved on this application doesn't state pay.")}</p>
        : (
          <div data-neg-posting="missing">
            <p className={noteCls}>{t("accountTools.negPostingMissing", "Save the job posting on this application to see the pay it states.")}</p>
            {onPosting && <PastePostingBox onSave={onPosting} />}
          </div>
        );
    }
    const placed = own.low !== null && range && own.currency === range.currency;
    return (
      <div data-neg-posting="stated">
        <p className="text-sm text-foreground">{t("accountTools.negPostingStates", "This posting states {{pay}}.", { pay: own.text })}</p>
        {/* No period written (account round 3): the yearly figures are the hourly rate counted at 40 hours, and the panel says so. */}
        {own.hourlyBySize && own.low !== null && (
          <p className={noteCls} data-neg-posting="hourly-by-size">
            {t("accountTools.negPostingHourlyBySize", "It names no period. Figures this size are an hourly rate, so that is {{low}} to {{high}} a year at 40 hours a week.", { low: m(own.low, own.currency ?? form.currency), high: m(own.high ?? own.low, own.currency ?? form.currency) })}
          </p>
        )}
        {own.perUnit ? (
          <p className={noteCls} data-neg-posting="per-unit">{t("accountTools.negPostingPerUnit", "It pays per visit or per unit of work, not per hour, so it isn't put on a yearly scale or placed against the range.")}</p>
        ) : own.low === null ? (
          <p className={noteCls}>{t("accountTools.negPostingNoYear", "We can't put that on a yearly scale, so it isn't placed against the range.")}</p>
        ) : placed ? (
          <p className={noteCls} data-neg-posting-place={placeIn(own.low, range!)}>
            {t("accountTools.negPostingPlaced", "Its lowest figure sits {{where}}.", { where: placeWords(placeIn(own.low, range!)) })}
          </p>
        ) : range && own.currency !== range.currency ? (
          <p className={noteCls}>{t("accountTools.negPostingOtherCurrency", "It isn't in {{currency}}, so it isn't placed against these postings.", { currency: range.currency })}</p>
        ) : null}
        {offerAnnual !== null && own.low !== null && own.currency === form.currency && offerAnnual < own.low && (
          <p className="text-sm font-medium text-foreground" data-neg-posting="offer-under">{own.hourlyBySize
            ? t("accountTools.negOfferUnderPostingHourly", "Your offer is below the posting's lowest hourly rate counted at 40 hours a week. If the role is full time, that is the strongest fact to raise.")
            : t("accountTools.negOfferUnderPosting", "Your offer is below the lowest pay this posting itself states. That is the strongest fact to raise.")}</p>
        )}
      </div>
    );
  };

  const currencies = [...new Set([form.currency, defaultCurrency, ...OFFER_CURRENCIES])];
  const input = "rounded-lg border border-border bg-background px-2.5 py-2 text-sm text-foreground coarse:text-base";

  const offerBlock = (): ReactNode => (
    <div data-neg="offer">
      <h4 className={heading}>{t("accountTools.negOfferTitle", "Your offer")}</h4>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("accountTools.negOfferAmount", "Base pay")}
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={form.amount}
            onChange={(e) => edit({ amount: e.target.value.slice(0, 40) })}
            placeholder={t("accountTools.negOfferPlaceholder", "e.g. 85,000")}
            className={`${input} w-36`}
            data-neg-input="amount"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("accountTools.negOfferCurrency", "Currency")}
          <select value={form.currency} onChange={(e) => edit({ currency: e.target.value })} className={input} data-neg-input="currency">
            {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("accountTools.negOfferPeriod", "Per")}
          <select value={form.period} onChange={(e) => edit({ period: e.target.value as OfferPeriod })} className={input} data-neg-input="period">
            {OFFER_PERIODS.map((p) => (
              <option key={p} value={p}>{p === "hour" ? t("accountTools.negPeriodHour", "Hour") : p === "month" ? t("accountTools.negPeriodMonth", "Month") : t("accountTools.negPeriodYear", "Year")}</option>
            ))}
          </select>
        </label>
        <button type="button" onClick={save} disabled={saving || form.amount.trim() === "" || amount === null} className="min-h-10 rounded-lg border border-border px-3 py-2 text-sm font-semibold text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:text-muted-foreground" data-neg-action="save">
          {t("accountTools.negOfferSave", "Keep in this browser")}
        </button>
        {saved && (
          <button type="button" onClick={forget} disabled={saving} className="min-h-10 px-2 text-xs font-semibold text-muted-foreground hover:underline" data-neg-action="forget">
            {t("accountTools.negOfferForget", "Forget it")}
          </button>
        )}
      </div>
      {saveMsg === "saved" && <p role="status" className="mt-1 text-xs text-success">{t("accountTools.negOfferSaved", "Kept in this browser only. It isn't sent anywhere.")}</p>}
      {saveMsg === "forgotten" && <p role="status" className="mt-1 text-xs text-muted-foreground">{t("accountTools.negOfferForgotten", "Forgotten in this browser.")}</p>}
      {saveMsg === "refused" && <p role="alert" className="mt-1 text-xs text-destructive" data-neg="refused">{t("accountTools.negOfferRefused", "This browser wouldn't keep it, so the box is back to what was kept before.")}</p>}
      {form.amount.trim() !== "" && amount === null && (
        <p className="mt-1 text-xs text-warning" data-neg="bad-amount">{t("accountTools.negOfferBad", "Type the base pay as a number, like 85000 or 85k.")}</p>
      )}
      {offerAnnual !== null && (
        <div className="mt-2 space-y-0.5" data-neg="offer-place">
          {form.period !== "year" && (
            <p className={noteCls}>
              {form.period === "hour"
                ? t("accountTools.negOfferHourly", "{{annual}} a year, counted at 40 hours a week for 52 weeks.", { annual: m(offerAnnual, form.currency) })
                : t("accountTools.negOfferMonthly", "{{annual}} a year, counted as 12 monthly payments. If yours pays 13 or 14, type the yearly figure.", { annual: m(offerAnnual, form.currency) })}
            </p>
          )}
          {range && form.currency === range.currency ? (
            <p className="text-sm text-foreground" data-neg-offer-place={placeIn(offerAnnual, range)}>
              {t("accountTools.negOfferPlaced", "Your offer sits {{where}}.", { where: placeWords(placeIn(offerAnnual, range)) })}
            </p>
          ) : range ? (
            <p className={noteCls} data-neg-offer-place="other-currency">{t("accountTools.negOfferOtherCurrency", "Your offer is in {{offer}} and these postings state {{currency}}, so it isn't placed against them.", { offer: form.currency, currency: range.currency })}</p>
          ) : null}
        </div>
      )}
    </div>
  );

  const noteBlock = (): ReactNode => !ask ? null : (
    <div data-neg="note">
      <h4 className={heading}>{t("accountTools.negNoteTitle", "A counter-offer note")}</h4>
      {ask.ask === null ? (
        <p className={`${noteCls} mb-2`} data-neg-ask="none">
          {t("accountTools.negAskNone", "There are too few postings at this level stating pay to point to, so no figure is suggested. The note asks for room without naming a number.")}
        </p>
      ) : (
        <>
          <p className="text-sm text-foreground" data-neg-ask={ask.basis}>
            {t("accountTools.negAsk", "A figure to ask for: {{ask}} {{per}}.", { ask: m(ask.ask, form.currency), per: per(form.period) })}
          </p>
          <p className={`${noteCls} mb-2`}>
            {ask.basis === "market"
              ? t("accountTools.negAskMarket", "Set from the range these postings state, and never more than a fifth over your offer.")
              : t("accountTools.negAskPosting", "Set from the top of the pay this posting states, and never more than a fifth over your offer.")}
          </p>
        </>
      )}
      <textarea
        value={note}
        onChange={(e) => { touched.current = true; setForm((f) => ({ ...f, note: e.target.value.slice(0, 4000) })); setSaveMsg(null); }}
        rows={9}
        aria-label={t("accountTools.negNoteTitle", "A counter-offer note")}
        className={`${input} w-full font-sans leading-relaxed`}
        data-neg-input="note"
      />
      <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
        <button type="button" onClick={() => void copy()} disabled={copying} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90" data-neg-action="copy">
          <ClipboardCopy className="w-4 h-4" />{t("accountTools.negCopy", "Copy note")}
        </button>
        {form.note !== undefined && (
          <button type="button" onClick={() => setForm((f) => { const { note: _drop, ...rest } = f; return rest; })} className="min-h-10 px-2 text-xs font-semibold text-muted-foreground hover:underline" data-neg-action="reset-note">
            {t("accountTools.negNoteReset", "Start the note again")}
          </button>
        )}
      </div>
      <p className={`${noteCls} mt-1`}>{t("accountTools.negNotePrivate", "Nothing is sent from here. Copy it into your own email or message, and change anything that isn't right.")}</p>
    </div>
  );

  return (
    <div className="mt-2" data-testid="negotiation">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex min-h-9 coarse:min-h-11 items-center gap-1.5 rounded-lg border border-primary/40 bg-card px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10"
      >
        <Scale className="w-3.5 h-3.5" />
        {open ? t("accountTools.negClose", "Hide pay facts") : atOffer ? t("accountTools.negOpen", "Know your number") : t("accountTools.negOpenPreview", "Know your number before an offer")}
      </button>

      {open && (
        <section className="mt-2 rounded-xl border border-border bg-card p-3 sm:p-4" aria-label={title}>
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          <p className={`${noteCls} mb-3`} data-neg="limits">{t("accountTools.negLimits", "Stated pay in public postings, not what people were paid.")}</p>
          <div className="space-y-4">
            <div>
              <h4 className={heading}>{t("accountTools.negRangeTitle", "What postings for this role state")}</h4>
              {rangeBlock()}
            </div>
            <div>
              <h4 className={heading}>{t("accountTools.negPostingTitle", "This posting's own pay")}</h4>
              {postingBlock()}
            </div>
            {atOffer ? (
              <>
                {offerBlock()}
                {noteBlock()}
              </>
            ) : (
              <p className={noteCls} data-neg="preview">{t("accountTools.negPreview", "When an offer comes, set this application to Offer to type it in and draft a counter-offer note.")}</p>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
