/**
 * THE SELLER'S NAME AND POSTAL ADDRESS (commercial-readiness plan item 10).
 * Renders nothing until the name is set in src/config/seller.ts; never an
 * invented identity. With no postal address (owner 2026-12-27: there is none
 * to publish) the buy and footer line names the seller alone, and the Terms
 * party and Privacy controller lines give the contact address instead: an
 * address that does not exist prints nothing, never a placeholder.
 *
 * Variants (wave 3: payments-account named them soldBy/terms/controller,
 * seo-content footer/terms/privacy; both spellings render the same line):
 *   soldBy | footer   beside a buy button and in the footer
 *   terms             the party on /terms
 *   controller | privacy   the controller on /privacy
 */
import { useTranslation } from "react-i18next";
import { SELLER, SELLER_CONTACT_EMAIL, sellerParty, type SellerIdentity as Identity } from "@/config/seller";
import { cn } from "@/lib/utils";

type Props = {
  variant: "soldBy" | "footer" | "terms" | "controller" | "privacy";
  /** A stand-in identity (tests); the shipped constant otherwise. */
  seller?: Identity;
  className?: string;
};

export function SellerIdentity({ variant, seller = SELLER, className }: Props) {
  const { t } = useTranslation();
  const id = sellerParty(seller);
  if (!id) return null;
  const vars = { name: id.legalName, address: id.postalAddress, email: SELLER_CONTACT_EMAIL };
  const buyLine = variant === "soldBy" || variant === "footer";
  const text = id.postalAddress
    ? buyLine
      ? t("seller.soldBy", { defaultValue: "Sold by {{name}}, {{address}}.", ...vars })
      : variant === "terms"
        ? t("seller.terms", { defaultValue: "These Terms are an agreement between you and {{name}}, {{address}}.", ...vars })
        : t("seller.controller", { defaultValue: "The controller of your personal data is {{name}}, {{address}}.", ...vars })
    : buyLine
      ? t("seller.soldByName", { defaultValue: "Sold by {{name}}.", ...vars })
      : variant === "terms"
        ? t("seller.termsContact", { defaultValue: "These Terms are an agreement between you and {{name}}, whom you can reach at {{email}}.", ...vars })
        : t("seller.controllerContact", { defaultValue: "The controller of your personal data is {{name}}, whom you can reach at {{email}}.", ...vars });
  return (
    <p className={cn(className)} data-testid="seller-identity" data-variant={variant}>
      {text}
    </p>
  );
}
