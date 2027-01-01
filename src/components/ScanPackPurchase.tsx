import { useState } from "react";
import { Coins, CheckCircle2, Mail, Plus, Minus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useScanCredits } from "@/hooks/use-scan-credits";
import { clampScanCredits, MAX_SCAN_CREDITS, MIN_SCAN_CREDITS } from "@/config/scan-credits";
import { useConversionTracking } from "@/hooks/use-conversion-tracking";
import { useCurrency } from "@/hooks/use-currency";
import { PurchaseTerms } from "@/components/PurchaseTerms";
import { isProductHidden } from "@/config/products";

export interface ScanPackPurchaseProps {
  onClose?: () => void;
  className?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The receipt address to start from, e.g. the signed-in account's. */
  defaultEmail?: string;
}

const PRESET_AMOUNTS = [5, 10, 20, 50];

export function ScanPackPurchase({ onClose, className, open, onOpenChange, defaultEmail }: ScanPackPurchaseProps) {
  const { t } = useTranslation();
  const [email, setEmail] = useState(defaultEmail ?? "");
  const [creditAmount, setCreditAmount] = useState(10);
  const { purchaseCredits, isLoading, pricePerCredit } = useScanCredits();
  const { trackButtonClick } = useConversionTracking();
  const { formatPrice, isLocalCurrency } = useCurrency();
  
  const formatLocalPrice = (usd: number) => {
    if (isLocalCurrency) {
      return `$${usd.toFixed(2)} (${formatPrice(usd)})`;
    }
    return `$${usd.toFixed(2)}`;
  };

  const handlePurchase = async () => {
    if (!email || !email.includes('@')) return;
    
    // Track conversion events
    trackButtonClick('scan_credits_variable', 'scan_pack_dialog');
    
    await purchaseCredits(email, clampScanCredits(creditAmount));
  };

  const adjustAmount = (delta: number) => {
    setCreditAmount(prev => clampScanCredits(prev + delta));
  };

  const isValidEmail = email.includes('@') && email.includes('.');
  const totalPrice = creditAmount * pricePerCredit;

  // SCAN PACKS ARE NO LONGER SOLD (the product line, 2026-10-12): their
  // checkout answers 410, so wherever this dialog is still mounted it says so
  // instead of showing a form that cannot sell. Credits already bought stay
  // spendable.
  const content = isProductHidden("scanPack") ? (
    <div className={`bg-card border border-border rounded-2xl p-6 ${className || ''}`} data-scan-packs-retired>
      <div className="flex items-center gap-3 mb-3">
        <div className="p-2 rounded-full bg-primary/10">
          <Coins className="w-5 h-5 text-primary" />
        </div>
        <h3 className="font-semibold text-lg">{t('scanPackPurchase.retiredTitle', 'Scan packs are no longer sold')}</h3>
      </div>
      <p className="text-sm text-muted-foreground">
        {t('scanPackPurchase.retiredBody', 'Credits you already bought still work. A free account scans more each day, and Pro scans without a daily limit.')}
      </p>
      {onClose && !onOpenChange && (
        <Button variant="ghost" onClick={onClose} className="w-full mt-4">
          {t('scanPackPurchase.maybeLater')}
        </Button>
      )}
    </div>
  ) : (
    <div className={`bg-card border border-border rounded-2xl p-6 ${className || ''}`}>
      <div className="flex items-center gap-3 mb-4">
        <div className="p-2 rounded-full bg-primary/10">
          <Coins className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h3 className="font-semibold text-lg">{t('scanPackPurchase.topUpCredits')}</h3>
          <p className="text-sm text-muted-foreground">{t('scanPackPurchase.perCreditUseAnytime', { price: formatLocalPrice(pricePerCredit) })}</p>
        </div>
      </div>

      <div className="space-y-4">
        {/* Credit amount selector */}
        <div className="bg-secondary/30 rounded-xl p-4">
          <div className="flex items-center justify-between mb-4">
            <span className="text-sm font-medium">{t('scanPackPurchase.creditsToBuy')}</span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8"
                onClick={() => adjustAmount(-1)}
                data-track="scan-pack-fewer"
                disabled={creditAmount <= MIN_SCAN_CREDITS}
              >
                <Minus className="h-4 w-4" />
              </Button>
              <Input
                type="number"
                min={MIN_SCAN_CREDITS}
                max={MAX_SCAN_CREDITS}
                value={creditAmount}
                onChange={(e) => setCreditAmount(Math.min(MAX_SCAN_CREDITS, Math.max(0, parseInt(e.target.value) || 0)))}
                onBlur={() => setCreditAmount((c) => clampScanCredits(c))}
                className="w-16 h-8 text-center"
              />
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8"
                onClick={() => adjustAmount(1)}
                data-track="scan-pack-more"
                disabled={creditAmount >= MAX_SCAN_CREDITS}
              >
                <Plus className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Preset amounts */}
          <div className="flex gap-2 mb-4">
            {PRESET_AMOUNTS.map((amount) => (
              <Button
                key={amount}
                variant={creditAmount === amount ? "default" : "outline"}
                size="sm"
                className="flex-1"
                onClick={() => setCreditAmount(amount)}
              >
                {amount}
              </Button>
            ))}
          </div>
          
          <div className="flex items-center justify-between pt-3 border-t border-border/50">
            <span className="text-sm text-muted-foreground">{t('scanPackPurchase.total')}</span>
            <div className="text-right">
              <span className="text-2xl font-bold">${totalPrice.toFixed(2)}</span>
              {isLocalCurrency && (
                <p className="text-xs text-muted-foreground">{formatPrice(totalPrice)}</p>
              )}
            </div>
          </div>
        </div>

        {/* What you get */}
        <ul className="space-y-2">
          <li className="flex items-center gap-2 text-sm">
            <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
            <span><strong>{t('scanPackPurchase.resumeScans', { count: creditAmount })}</strong></span>
          </li>
          <li className="flex items-center gap-2 text-sm">
            <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
            <span>{t('scanPackPurchase.unlimitedComparisons')}</span>
          </li>
          <li className="flex items-center gap-2 text-sm">
            <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
            <span>{t('scanPackPurchase.creditsNeverExpire')}</span>
          </li>
        </ul>

        {/* Email input */}
        <div className="space-y-2">
          <label className="text-sm font-medium flex items-center gap-2">
            <Mail className="w-4 h-4" />
            {t('scanPackPurchase.emailToReceive')}
          </label>
          <Input
            type="email"
            placeholder={t('scanPackPurchase.emailPlaceholder')}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-11"
          />
          <p className="text-xs text-muted-foreground">
            {t('scanPackPurchase.creditsTiedToEmail')}
          </p>
        </div>

        <PurchaseTerms kind="payment" className="text-center" />
        {/* Purchase button */}
        <Button
          onClick={handlePurchase}
          disabled={!isValidEmail || isLoading || creditAmount < MIN_SCAN_CREDITS}
          className="w-full h-12 text-base"
          size="lg"
        >
          {isLoading ? (
            t('scanPackPurchase.processing')
          ) : (
            <>
              <Coins className="w-4 h-4 mr-2" />
              {t('scanPackPurchase.buyCreditsFor', { count: creditAmount, price: formatLocalPrice(totalPrice) })}
            </>
          )}
        </Button>

        {onClose && !onOpenChange && (
          <Button
            variant="ghost"
            onClick={onClose}
            className="w-full"
          >
            {t('scanPackPurchase.maybeLater')}
          </Button>
        )}
      </div>
    </div>
  );

  // If open/onOpenChange are provided, render as a dialog
  if (open !== undefined && onOpenChange) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md p-0 border-0 bg-transparent">
          <DialogHeader className="sr-only">
            <DialogTitle>{t('scanPackPurchase.dialogTitle')}</DialogTitle>
          </DialogHeader>
          {content}
        </DialogContent>
      </Dialog>
    );
  }

  // Otherwise render inline
  return content;
}
