import { useEffect, useCallback, useMemo, useRef } from 'react';
import { analyticsAllowed } from "@/lib/consent";
import { queueABEvent } from '@/hooks/use-shared-data';

// =============================================================================
// A/B TESTING CONFIGURATION
// =============================================================================
// 
// HOW TO USE:
// 1. Add new tests to ACTIVE_AB_TESTS below
// 2. Use useABTest('test_name') hook in components
// 3. Check results at /analytics
// 4. When a winner is found, move the test to CONCLUDED_TESTS and update components
//
// =============================================================================

// CONCLUDED TESTS - Winners declared, kept for reference
// These are no longer active but documented for historical tracking
export const CONCLUDED_TESTS = {
  // Concluded by owner decision after testing the interleaved layout live:
  // findings run uninterrupted, offers consolidated at the end, no emoji
  // headers. See FreeKeywordResults `diagnosticLayout`.
  report_layout: { winner: 'diagnostic', concludedAt: '2026-07-05' },
  hero_cta: { winner: 'control', concludedAt: '2025-12-22' },
  pricing_display: { winner: 'control', concludedAt: '2025-12-22' },
  free_scan_cta: { winner: 'control', concludedAt: '2025-12-22' },
  free_scan_upgrade: { winner: 'control', concludedAt: '2025-12-22' },
  product_ctas: { winner: 'control', concludedAt: '2025-12-22' },
} as const;

// ACTIVE A/B TESTS - Add new tests here
// When you want to run a new test, add it here with variants
export const AB_TESTS = {
  // Test social proof placement: above fold vs below fold
  social_proof_placement: {
    name: 'social_proof_placement',
    variants: ['control', 'above_fold', 'inline_hero'] as const,
  },
  // Test hero layout variants:
  // - compact: CTA visible immediately with reduced content on mobile
  // - original: Full layout with all benefits and content
  // - ultra_compact: Just headline + CTA above fold, minimal content
  // - social_first: Lead with prominent social proof stats, then headline + CTA
  // (benefit_led was retired 2026-12-22: its claims had nothing behind them.
  //  A stored assignment to it is no longer in the list, so getVariant reassigns.)
  hero_layout: {
    name: 'hero_layout',
    variants: ['compact', 'original', 'ultra_compact', 'social_first'] as const,
  },
  // Test how much free content drives conversion:
  // - control: show everything (current behaviour — salary, personal brand, career moves, interview stories all free)
  // - gated: lock salary insight, personal brand, next career moves, and interview stories
  //   behind a premium prompt so the "aha" value becomes the upgrade trigger
  free_content_depth: {
    name: 'free_content_depth',
    variants: ['control', 'gated'] as const,
  },
} as const;

type TestName = keyof typeof AB_TESTS;
type VariantOf<T extends TestName> = typeof AB_TESTS[T]['variants'][number];

// The visitor id is not this hook's to decide: the transport stamps every
// event with the browser's one id (src/lib/track-transport.ts). This file
// used to keep a private copy under a private storage key, which made the A/B
// views a different visitor from the funnel, the scroll milestones and the
// product clicks of the same browser.

/** Assignments made before consent: this page's memory only (S12-011). */
const pageVariants: Record<string, string> = {};

// Get stored variant or assign new one. Stored only once the visitor allowed
// analytics (src/lib/consent.ts); before that, held for the page.
const getVariant = <T extends TestName>(testName: T): VariantOf<T> => {
  const key = `ab_${testName}`;
  const variants = AB_TESTS[testName].variants as readonly string[];
  if (!analyticsAllowed()) {
    if (!pageVariants[key] || !variants.includes(pageVariants[key])) {
      pageVariants[key] = variants[Math.floor(Math.random() * variants.length)];
    }
    return pageVariants[key] as VariantOf<T>;
  }
  let stored: string | null = null;
  try { stored = localStorage.getItem(key); } catch { /* blocked */ }

  if (stored && variants.includes(stored)) {
    return stored as VariantOf<T>;
  }

  // Randomly assign variant
  const variant = pageVariants[key] && variants.includes(pageVariants[key])
    ? pageVariants[key]
    : variants[Math.floor(Math.random() * variants.length)];
  try { localStorage.setItem(key, variant); } catch { /* blocked */ }

  return variant as VariantOf<T>;
};

/** The test name a CTA click is recorded under: never the test's own, whose 'conversion' is the purchase. */
export const clickTestName = (testName: string): string => `${testName}__click`;

// Track event via batched queue (reduces network calls)
const trackEvent = (
  testName: string,
  variant: string,
  eventType: 'view' | 'conversion',
  metadata?: Record<string, unknown>
) => {
  // Queue the event for batched sending
  queueABEvent({
    testName,
    variant,
    eventType,
    metadata
  });
};

export function useABTest<T extends TestName>(testName: T) {
  const variant = useMemo(() => getVariant(testName), [testName]);
  const hasTrackedView = useRef(false);

  // Track view on mount (only once)
  useEffect(() => {
    if (!hasTrackedView.current) {
      hasTrackedView.current = true;
      trackEvent(testName, variant, 'view');
    }
  }, [testName, variant]);

  // A CTA CLICK IS NOT A CONVERSION (S8-122). Clicks went out as
  // [test, variant, 'conversion'], the same key a purchase sends, so the
  // purchase that followed was dropped as a duplicate (12 hours in the
  // browser, 90 days on the server) and every readout measured click-through.
  // A click is a view under its own test name; 'conversion' is left to the
  // purchase (useABConversion).
  const trackClick = useCallback((metadata?: Record<string, unknown>) => {
    trackEvent(clickTestName(testName), variant, 'view', metadata);
  }, [testName, variant]);

  return {
    variant,
    trackClick,
    isVariant: (v: VariantOf<T>) => variant === v,
  };
}

// Hook to track conversion from anywhere (e.g., success page)
export function useABConversion() {
  const trackAllConversions = useCallback((metadata?: Record<string, unknown>) => {
    // Track conversion for all active tests
    Object.keys(AB_TESTS).forEach((testName) => {
      const variant = localStorage.getItem(`ab_${testName}`);
      if (variant) {
        trackEvent(testName, variant, 'conversion', metadata);
      }
    });
  }, []);

  return { trackAllConversions };
}
