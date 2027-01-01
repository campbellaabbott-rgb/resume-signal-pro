/**
 * ONE ROW PER ORDER, SAYING WHAT BECAME OF IT (S12-002; plan CP-022, CP-050).
 *
 * Account purchase rows had no link, amount, status or receipt (S11-096). Each
 * row now shows the product, the date, the amount when we hold it, and its
 * status as get-account-data derived it from the delivery record: preparing,
 * ready, needs your résumé, couldn't be made, refunded, or included with Pro.
 * A one-off opens with the same link its purchase mail carries
 * (_shared/purchase-links.ts, one definition for both). Receipt asks
 * account-order for the Stripe receipt of an order this account owns; Email
 * it again sends a saved copy to the order's own address, three a day. Report
 * a problem opens a mail to support naming the product, the date and the
 * order's last eight characters: never the whole session id, which opens the
 * purchase for whoever holds it.
 *
 * Open to run (S14X-221): a Full Analysis, Freelance Boost or transition
 * plan runs when its buyer opens it, so a paid one nobody opened yet says
 * that, not "preparing". An Agent Pass is held on no page (S14X-223): its row
 * has no Open link, and the passes section shows what became of it. Dates and
 * prices print in the reader's language (S14X-255).
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { purchaseLinkFor } from "../../../supabase/functions/_shared/purchase-links";
import { AUTH_SUPPORT_EMAIL } from "@/config/auth-providers";
import { date as fmtDate } from "@/lib/format";

export type AccountOrder = {
  id: string;
  sessionId: string | null;
  product: string;
  productType: string | null;
  date: string;
  status: "preparing" | "open_to_run" | "ready" | "needs_resume" | "failed" | "refunded" | "included";
  amountCents: number | null;
  currency: string | null;
};

const STATUS_STYLE: Record<AccountOrder["status"], string> = {
  preparing: "bg-warning/10 text-warning",
  open_to_run: "bg-primary/10 text-primary",
  ready: "bg-success/10 text-success",
  needs_resume: "bg-warning/10 text-warning",
  failed: "bg-destructive/10 text-destructive",
  refunded: "bg-muted text-muted-foreground",
  included: "bg-primary/10 text-primary",
};

/** Products no page holds: the order row links nowhere. */
const HELD_ON_NO_PAGE = new Set(["agent_pass"]);

/** The site path a purchase mail's link opens, for a router link. */
export function orderPath(o: Pick<AccountOrder, "productType" | "sessionId">): string | null {
  if (!o.sessionId || HELD_ON_NO_PAGE.has(o.productType ?? "")) return null;
  const href = purchaseLinkFor(o.productType, o.sessionId);
  try {
    const u = new URL(href);
    return `${u.pathname}${u.search}`;
  } catch {
    return null;
  }
}

/**
 * A mail to support about one order. It names the product, the date and a
 * reference of the order's last eight characters, enough for support to find
 * it, and never the whole session id.
 */
export function reportProblemHref(o: Pick<AccountOrder, "id" | "sessionId" | "product" | "date">, subject: string): string {
  const ref = String(o.sessionId ?? o.id).slice(-8);
  const day = Number.isFinite(Date.parse(o.date)) ? new Date(o.date).toISOString().slice(0, 10) : "";
  const line = [subject, o.product, day, ref].filter(Boolean).join(" · ");
  return `mailto:${AUTH_SUPPORT_EMAIL}?subject=${encodeURIComponent(line)}`;
}

/**
 * Stripe's amounts are in the currency's smallest unit, and Stripe's own list
 * says which currencies have none (yen, won) or three decimals. Intl's digits
 * differ from Stripe's for a few (HUF, ISK), so Stripe's list decides.
 */
const ZERO_DECIMAL = new Set(["bif", "clp", "djf", "gnf", "jpy", "kmf", "krw", "mga", "pyg", "rwf", "ugx", "vnd", "vuv", "xaf", "xof", "xpf"]);
const THREE_DECIMAL = new Set(["bhd", "jod", "kwd", "omr", "tnd"]);

/** An order's price in the currency it was paid in, or nothing when either is unknown. */
export function money(cents: number | null, currency: string | null, locale?: string): string | null {
  if (typeof cents !== "number" || cents <= 0 || !currency || !/^[a-z]{3}$/i.test(currency)) return null;
  const code = currency.toLowerCase();
  const digits = ZERO_DECIMAL.has(code) ? 0 : THREE_DECIMAL.has(code) ? 3 : 2;
  const amount = cents / 10 ** digits;
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency: code.toUpperCase(), minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount);
  } catch {
    return `${amount.toFixed(digits)} ${code.toUpperCase()}`;
  }
}

export function OrdersList({ orders }: { orders: AccountOrder[] }) {
  const { t, i18n } = useTranslation();
  const lng = i18n.language;
  const [busy, setBusy] = useState<string | null>(null);
  const statusLabel: Record<AccountOrder["status"], string> = {
    preparing: t("orders.statusPreparing", "Preparing"),
    open_to_run: t("accountView.statusOpenToRun", "Paid: open it to run"),
    ready: t("orders.statusReady", "Ready"),
    needs_resume: t("orders.statusNeedsResume", "Needs your résumé"),
    failed: t("orders.statusFailed", "Couldn't be made"),
    refunded: t("orders.statusRefunded", "Refunded"),
    included: t("orders.statusIncluded", "Included with Pro"),
  };

  /**
   * WHAT account-order REFUSED, IN THE READER'S LANGUAGE (acct round 2, T8).
   * The server's error text is English; its status and code pick the line.
   */
  const refusalText = async (error: unknown, action: "receipt" | "mail_again"): Promise<string> => {
    const ctx = (error as { context?: Response } | null)?.context;
    let code: string | undefined;
    try { code = ((await ctx?.clone().json()) as { code?: string } | undefined)?.code; } catch { /* no body */ }
    const status = typeof ctx?.status === "number" ? ctx.status : 0;
    if (code === "rate_limited") return t("accountView.orderReceiptLimit", "Too many receipt requests this hour. Try again later.");
    if (code === "daily_limit") return t("accountView.orderMailLimit", "This order was emailed three times today already. Try again tomorrow.");
    if (code === "no_saved_copy" || status === 409) return t("accountView.orderNoSavedCopy", "This order has no saved copy to email. Open it from its link instead.");
    if (status === 404) return action === "receipt"
      ? t("accountView.orderNoReceipt", "There is no receipt for this order yet. Try again later.")
      : t("accountView.orderNotFound", "We couldn't find that order on this account.");
    return t("orders.actionFailed", "That didn't work. Try again in a minute.");
  };

  const act = async (o: AccountOrder, action: "receipt" | "mail_again") => {
    if (!o.sessionId) return;
    // THE RECEIPT TAB OPENS IN THE CLICK ITSELF (T8): Safari and iOS block a
    // window opened after an await, and said nothing. A blank tab opens now
    // and is sent to the receipt when it comes back, or closed if it doesn't.
    let tab: Window | null = null;
    if (action === "receipt") {
      try { tab = window.open("about:blank", "_blank"); } catch { tab = null; }
      try { if (tab) tab.opener = null; } catch { /* cross-origin */ }
    }
    const closeTab = () => { try { tab?.close(); } catch { /* gone */ } };
    setBusy(`${o.id}:${action}`);
    try {
      const { data, error } = await supabase.functions.invoke("account-order", { body: { action, sessionId: o.sessionId } });
      const body = data as { url?: string; sent?: boolean; error?: string } | null;
      if (error || !body) {
        closeTab();
        toast.error(await refusalText(error, action));
        return;
      }
      if (action === "receipt") {
        if (!body.url) { closeTab(); toast.error(t("orders.actionFailed", "That didn't work. Try again in a minute.")); return; }
        if (tab) tab.location.href = body.url;
        else if (!window.open(body.url, "_blank", "noopener")) {
          // No tab could be opened at all: the link is in the toast instead.
          const url = body.url;
          toast(t("accountView.orderReceiptReady", "Your receipt is ready."), {
            action: { label: t("orders.open", "Open"), onClick: () => { window.location.href = url; } },
          });
        }
      }
      if (action === "mail_again" && body.sent) toast.success(t("orders.mailedAgain", "On its way to the address you bought it with."));
    } catch {
      closeTab();
      toast.error(t("orders.actionFailed", "That didn't work. Try again in a minute."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <ul className="space-y-1.5" data-orders>
      {orders.map((o) => {
        const path = orderPath(o);
        const price = money(o.amountCents, o.currency, lng);
        return (
          <li key={o.id} className="text-xs border border-border/50 rounded-lg px-2.5 py-1.5" data-order={o.id}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-foreground truncate">{o.product}</span>
              <span className="text-muted-foreground shrink-0">{fmtDate(o.date, { lng })}</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold ${STATUS_STYLE[o.status]}`} data-status={o.status}>{statusLabel[o.status]}</span>
              {price && <span className="text-muted-foreground">{price}</span>}
              {path && o.status !== "refunded" && (
                <a href={path} className="text-primary hover:underline">{t("orders.open", "Open")}</a>
              )}
              {o.sessionId && o.status === "ready" && (
                <button type="button" disabled={busy !== null} onClick={() => void act(o, "mail_again")} className="text-primary hover:underline disabled:opacity-50">
                  {t("orders.mailAgain", "Email it again")}
                </button>
              )}
              {o.sessionId && (o.amountCents ?? 0) > 0 && (
                <button type="button" disabled={busy !== null} onClick={() => void act(o, "receipt")} className="text-primary hover:underline disabled:opacity-50">
                  {t("orders.receipt", "Receipt")}
                </button>
              )}
              {o.status !== "included" && (
                <a href={reportProblemHref(o, t("orders.reportSubject", "A problem with my order"))} className="text-muted-foreground hover:text-foreground hover:underline" data-report-problem>
                  {t("orders.reportProblem", "Report a problem")}
                </a>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
