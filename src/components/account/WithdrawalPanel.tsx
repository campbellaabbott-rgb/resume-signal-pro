/**
 * THE 14-DAY WITHDRAWAL, ON THE ACCOUNT PAGE (owner decision 3, 2026-10-08).
 *
 * Renders nothing while the EU/UK switch is off (VITE_EU_UK_SALES, off until
 * the owner registers for VAT). With it on, the page first asks the function
 * for a preview, and the panel shows only when a plan qualifies (bought in the
 * last 14 days by a buyer billed in the EU, the EEA or the UK) or one on the
 * address is not linked: a buyer elsewhere has no such right and is offered
 * none. Then one button that asks withdraw-subscription to cancel every plan
 * that qualifies and refund what was paid less the days provided, and says
 * what happened from the server's answer, never from a guess.
 */
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Undo2, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { WITHDRAWAL_DAYS } from "@/config/eu-consumer";
import { askServerForEuUkSwitch, useEuUkBoxShown } from "@/lib/purchase-terms";
import { money as formatMoney } from "@/lib/format";
import { CardBoundary } from "@/components/account-settings/CardBoundary";
import { failureOf, failureText, withTimeout, type CallFailure } from "@/lib/settings-call";

type Withdrawn = { subscription: string; refunded: number; currency: string };
type Outcome =
  | { kind: "done"; withdrawn: Withdrawn[] }
  | { kind: "none" | "notLinked" | "outsideTerritory" }
  | { kind: "failed"; why: CallFailure };

const outcomeOf = (reason: unknown): Outcome =>
  ({ kind: reason === "plan_not_linked" ? "notLinked" : reason === "outside_territory" ? "outsideTerritory" : "none" });

// The refund in the page's language (S14X-255), not the browser's: the one
// formatter every price on the site goes through.
const money = (cents: number, currency: string) => formatMoney(cents / 100, currency);

/** The panel in its own error boundary: a throw shows this card's Try again, never a blank page. */
export function WithdrawalPanel() {
  return <CardBoundary name="withdrawal"><WithdrawalPanelBody /></CardBoundary>;
}

function WithdrawalPanelBody() {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  // What the preview found: offer the button, say a plan is not linked, or show nothing.
  const [offer, setOffer] = useState<"withdraw" | "notLinked" | null>(null);
  // The server's switch counts, not only the build's (S11-142): the owner
  // turns EU_UK_SALES on after this page is published, without a rebuild.
  const switchOn = useEuUkBoxShown();
  useEffect(() => { askServerForEuUkSwitch(); }, []);
  useEffect(() => {
    if (!switchOn) return;
    let live = true;
    withTimeout(supabase.functions.invoke("withdraw-subscription", { body: { preview: true } }))
      .then(({ data, error }) => {
        const d = data as { eligible?: number; reason?: string } | null;
        if (!live || error || !d) return;
        setOffer((d.eligible ?? 0) > 0 ? "withdraw" : d.reason === "plan_not_linked" ? "notLinked" : null);
      })
      .catch(() => { /* no preview: no panel */ });
    return () => { live = false; };
  }, [switchOn]);
  if (!switchOn || !offer) return null;

  const withdraw = async () => {
    if (inFlight.current) return;
    if (!window.confirm(t("accountPage.withdraw.confirm"))) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const { data, error } = await withTimeout(supabase.functions.invoke("withdraw-subscription", { body: {} }));
      if (!mounted.current) return;
      const d = data as { withdrawn?: Withdrawn[]; reason?: string } | null;
      if (error || !d || !Array.isArray(d.withdrawn)) setOutcome({ kind: "failed", why: error ? failureOf(error) : "refused" });
      else if (d.withdrawn.length) setOutcome({ kind: "done", withdrawn: d.withdrawn });
      else setOutcome(outcomeOf(d.reason));
    } catch (e) {
      if (mounted.current) setOutcome({ kind: "failed", why: failureOf(e) });
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const refunded = outcome?.kind === "done" ? outcome.withdrawn.filter((w) => w.refunded > 0) : [];

  return (
    <div className="rounded-2xl border border-border bg-card p-5 mb-6" data-testid="withdrawal-panel">
      <div className="flex items-center gap-2 mb-2">
        <Undo2 className="w-4 h-4 text-primary" />
        <h2 className="font-semibold text-foreground text-sm">{t("accountPage.withdraw.title", { days: WITHDRAWAL_DAYS })}</h2>
      </div>
      <p className="text-xs text-muted-foreground mb-3">{t("accountPage.withdraw.body", { days: WITHDRAWAL_DAYS })}</p>
      {outcome?.kind === "failed" && (
        <p className="text-xs text-destructive mb-2" role="alert" data-withdraw-failed={outcome.why}>
          {/* A TIMEOUT IS NOT A REFUSAL (debug2). The withdrawal may have run
              on the server after the clock gave up, so it is said as unknown
              and not offered again here: a reload asks the server afresh,
              and a withdrawal that went through is not offered at all. */}
          {outcome.why === "timeout"
            ? t("settingsCards.withdraw.timeout", "The withdrawal didn't answer in time, so we can't tell whether it went through. Reload this page before trying again: if it went through, it is no longer offered.")
            : failureText(t, outcome.why, t("accountPage.withdraw.failed", { days: WITHDRAWAL_DAYS }))}
        </p>
      )}
      {outcome?.kind === "failed" && outcome.why === "timeout" ? null : (outcome && outcome.kind !== "failed") || offer === "notLinked" ? (
        <p className="text-xs text-foreground" role="status">
          {!outcome
            ? t("accountPage.withdraw.notLinked")
            : outcome.kind === "done"
            ? refunded.length
              ? t("accountPage.withdraw.done", { amount: refunded.map((w) => money(w.refunded, w.currency)).join(", ") })
              : t("accountPage.withdraw.doneNoRefund")
            : t(`accountPage.withdraw.${outcome.kind}`, { days: WITHDRAWAL_DAYS })}
        </p>
      ) : (
        <button
          type="button"
          onClick={withdraw}
          disabled={busy}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-border text-xs font-semibold hover:bg-secondary/40 disabled:opacity-60"
        >
          {busy && <Loader2 className="w-3 h-3 animate-spin" />}
          {outcome?.kind === "failed" ? t("settingsCards.withdraw.retry", "Try the withdrawal again") : t("accountPage.withdraw.button")}
        </button>
      )}
    </div>
  );
}
