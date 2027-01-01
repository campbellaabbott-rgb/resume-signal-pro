/**
 * BACK FROM A PRO CHECKOUT THAT WAS CLOSED (full debug D4, the UI pass).
 *
 * create-subscription-checkout sends a buyer who backs out of Stripe to
 * /pricing?pro=cancelled. The page used to ignore the flag, so the buyer
 * landed on the top of the pricing page with no word on whether they had
 * been charged or had started a plan. The one-off checkout's cancel page
 * (PaymentFailed) has said so since L3-15; this is the same sentence for Pro:
 * nothing was charged, no plan was started, and Go Pro is one link away.
 *
 * A polite status (read once, never stealing focus). Dismissing it takes the
 * flag out of the address, so a reload or a shared link does not show it
 * again.
 */
import { useTranslation } from "react-i18next";
import "@/i18n/pricing-strings";
import { X } from "lucide-react";

/** The value create-subscription-checkout puts in cancel_url. */
export const PRO_CHECKOUT_CLOSED = "cancelled";

export function checkoutWasClosed(search: string): boolean {
  return new URLSearchParams(search).get("pro") === PRO_CHECKOUT_CLOSED;
}

export function CheckoutClosedNote({ onDismiss }: { onDismiss: () => void }) {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      data-testid="pro-checkout-closed"
      className="mt-5 flex items-start gap-3 rounded-lg border border-border-strong bg-card px-4 py-3 text-sm"
    >
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-foreground">{t("pricingPlans.checkoutClosed.title")}</p>
        <p className="mt-0.5 text-muted-foreground">
          {t("pricingPlans.checkoutClosed.body")}{" "}
          <a href="#pro" className="font-medium text-primary underline underline-offset-2">
            {t("pricingPlans.checkoutClosed.toPro")}
          </a>
        </p>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={t("pricingPlans.checkoutClosed.dismiss")}
        className="-m-1.5 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X aria-hidden="true" className="h-4 w-4" />
      </button>
    </div>
  );
}
