/**
 * The statutory EU/UK withdrawal period, in days (Directive 2011/83/EU art.
 * 9), as the checkout box and the Terms state it. Its own module, free of
 * import.meta.env, so the Terms' facts (src/lib/terms-facts.ts) can read it in
 * the bake as well as the browser. src/config/eu-consumer.ts re-exports it;
 * supabase/functions/_shared/checkout-policy.ts EU_WITHDRAWAL_DAYS holds the
 * same number.
 */
export const WITHDRAWAL_DAYS = 14;
