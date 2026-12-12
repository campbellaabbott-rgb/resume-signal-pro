import { useCallback, useEffect, useRef } from 'react';
import { postTrackEvent } from '@/lib/track-transport';
import { analyticsSessionGet, analyticsSessionSet } from '@/lib/analytics-session-store';
import { browserOf, classifySource, osOf, type SourceClass } from '@/lib/visit';

// Cohort dimensions for segmentation
export const TRAFFIC_SOURCES = ['organic','paid','social','referral','direct','email'] as const;

export interface CohortData {
  // Traffic source cohorts
  trafficSource: (typeof TRAFFIC_SOURCES)[number];
  /** The finer class, `ai` included, which the writer does not admit as a variant yet (src/lib/visit.ts). */
  sourceClass: SourceClass;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  referrerDomain: string | null;
  
  // Device cohorts
  deviceType: 'mobile' | 'tablet' | 'desktop';
  browser: string;
  os: string;
  
  // Time cohorts
  dayOfWeek: string;
  hourOfDay: number;
  weekNumber: number;
  
  // User cohorts
  isReturningUser: boolean;
  previousScans: number;
  hasEmail: boolean;
  
  // Geographic cohorts (if available)
  country: string | null;
  timezone: string;
  
  // Entry point
  landingPage: string;
}

// Get or create cohort ID for this session
const getCohortSessionId = (): string => {
  let sessionId = analyticsSessionGet('cohort_session_id');
  if (!sessionId) {
    sessionId = `cohort_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    analyticsSessionSet('cohort_session_id', sessionId);
  }
  return sessionId;
};

// The visitor id is not this hook's to decide: the transport stamps every
// event with the browser's one id (src/lib/track-transport.ts). This file
// used to keep a private copy under a private storage key.

/* Declared ABOVE its callers, not below them. detectTrafficSource reads this,
 * and a const arrow function referenced before its initialiser runs is a
 * temporal-dead-zone throw — the shape that took ranked search down silently
 * for days. It happens to be safe here because nothing calls the detector
 * during module evaluation; "happens to be" is not the standard this repo
 * holds after that incident. */
const getReferrerDomain = (): string | null => {
  if (!document.referrer) return null;
  try {
    return new URL(document.referrer).hostname;
  } catch {
    return null;
  }
};

/**
 * THE SEARCH BRANCH WAS UNREACHABLE, WHICH IS WHY THIS FUNNEL HAS NEVER SHOWN
 * A SEARCH VISIT.
 *
 * The referral test ran first and returned for ANY external referrer, so the
 * search test below it could never be reached: a visitor arriving from
 * google.com has a referrer that is not our hostname, and left as 'referral'.
 * Checked by running the old order over every engine in its own list — all of
 * them answered 'referral', and no input at all could produce 'organic'. The
 * value existed in the type, in the dashboard and in the cohort reader, and
 * nothing could ever emit it.
 *
 * What that cost: 30 days to 2026-10-01 read 131,336 direct / 22 referral /
 * 15 social and NO organic row, and the 22 is every external referrer there
 * is — search, blogs and all. The one channel that could grow this was not
 * merely small on the dashboard, it was unrepresentable.
 *
 * MATCHED ON THE HOSTNAME, NOT ON A SUBSTRING OF THE URL. The old tests were
 * `referrer.includes('google')` against the whole referrer string, so
 * https://example.com/?q=google read as a Google visit, and
 * `referrer.includes(window.location.hostname)` made
 * https://notresumebooster.work.example.com one of ours. getReferrerDomain()
 * already parses the host properly for referrerDomain; this now uses it.
 */

/*
 * THE CLASSIFIER LIVES IN src/lib/visit.ts (classifySource), with its host
 * and campaign lists, so the visit's entry and this cohort read one answer.
 * Two of its fixes (2026-12-08): a campaign word is matched WHOLE, where this
 * file used to ask whether utm_source contained the first label of any social
 * host -- and "t.co" made that "t", so chatgpt.com, newsletter and
 * freelance_boost all read social; and the AI assistants are a class of their
 * own, `ai`.
 *
 * `ai` IS NOT A VARIANT THE WRITER ADMITS YET: the cohort's variant must be
 * one of TRAFFIC_SOURCES, which the writer's allowlist holds to this file
 * (track-ab-event/allowlist.ts). Until the allowlist names it (behaviour plan
 * step 2), an `ai` visit is sent under `referral`, what an assistant's link
 * is, and its own class rides in metadata as `sourceClass`.
 */

/** The class of this visit as the writer admits it: `ai` is sent as `referral`. */
export const admittedSource = (c: SourceClass): CohortData['trafficSource'] => (c === 'ai' ? 'referral' : c);

/** The finer class of this visit, `ai` included. */
export const detectSourceClass = (): SourceClass => {
  const params = new URLSearchParams(window.location.search);
  return classifySource({
    utmSource: params.get('utm_source'),
    utmMedium: params.get('utm_medium'),
    referrerHost: getReferrerDomain(),
    ownHost: window.location.hostname,
  });
};

// Detect traffic source from URL and referrer, as a variant the writer admits.
export const detectTrafficSource = (): CohortData['trafficSource'] => admittedSource(detectSourceClass());

// Get device type
const getDeviceType = (): CohortData['deviceType'] => {
  const width = window.innerWidth;
  if (width < 768) return 'mobile';
  if (width < 1024) return 'tablet';
  return 'desktop';
};

// Browser and system: Edge and Opera before Chrome, Android before Linux,
// iOS before macOS (src/lib/visit.ts).
const getBrowser = (): string => browserOf(navigator.userAgent);
const getOS = (): string => osOf(navigator.userAgent);

// Get referrer domain
// Get week number
const getWeekNumber = (): number => {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 1);
  const diff = now.getTime() - start.getTime();
  const oneWeek = 604800000;
  return Math.ceil(diff / oneWeek);
};

// Check if returning user
const isReturningUser = (): boolean => {
  const scanHistory = localStorage.getItem('rb_scan_history');
  if (!scanHistory) return false;
  try {
    const history = JSON.parse(scanHistory);
    return history.totalScans > 0;
  } catch {
    return false;
  }
};

// Get previous scan count
const getPreviousScanCount = (): number => {
  const scanHistory = localStorage.getItem('rb_scan_history');
  if (!scanHistory) return 0;
  try {
    const history = JSON.parse(scanHistory);
    return history.totalScans || 0;
  } catch {
    return 0;
  }
};

// Check if user has email
const hasStoredEmail = (): boolean => {
  const scanHistory = localStorage.getItem('rb_scan_history');
  if (!scanHistory) return false;
  try {
    const history = JSON.parse(scanHistory);
    return !!history.email;
  } catch {
    return false;
  }
};

// Build complete cohort data
const buildCohortData = (): CohortData => {
  const params = new URLSearchParams(window.location.search);
  const now = new Date();
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  
  const sourceClass = detectSourceClass();
  return {
    trafficSource: admittedSource(sourceClass),
    sourceClass,
    utmSource: params.get('utm_source'),
    utmMedium: params.get('utm_medium'),
    utmCampaign: params.get('utm_campaign'),
    referrerDomain: getReferrerDomain(),
    deviceType: getDeviceType(),
    browser: getBrowser(),
    os: getOS(),
    dayOfWeek: days[now.getDay()],
    hourOfDay: now.getHours(),
    weekNumber: getWeekNumber(),
    isReturningUser: isReturningUser(),
    previousScans: getPreviousScanCount(),
    hasEmail: hasStoredEmail(),
    country: null, // Would need IP geolocation
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    landingPage: window.location.pathname,
  };
};

// Store cohort data in session
const storeCohortData = (cohortData: CohortData) => {
  analyticsSessionSet('cohort_data', JSON.stringify(cohortData));
};

// Get stored cohort data
const getStoredCohortData = (): CohortData | null => {
  const stored = analyticsSessionGet('cohort_data');
  if (!stored) return null;
  try {
    return JSON.parse(stored);
  } catch {
    return null;
  }
};

// Track cohort event
const trackCohortEvent = async (
  eventType: string,
  metadata?: Record<string, unknown>
) => {
  try {
    const cohortData = getStoredCohortData() || buildCohortData();
    const sessionId = getCohortSessionId();

    // Through the one transport (keepalive, dev-silenced, one visitor id,
    // pathname-only page fields) — not a bare client invoke around it.
    postTrackEvent({
      testName: 'cohort_analysis',
      variant: cohortData.trafficSource,
      eventType: eventType === 'conversion' ? 'conversion' : 'view',
      metadata: {
        ...metadata,
        sessionId,
        eventType,
        // Flatten cohort data for easier querying
        trafficSource: cohortData.trafficSource,
        sourceClass: cohortData.sourceClass ?? cohortData.trafficSource,
        utmSource: cohortData.utmSource,
        utmMedium: cohortData.utmMedium,
        utmCampaign: cohortData.utmCampaign,
        referrerDomain: cohortData.referrerDomain,
        deviceType: cohortData.deviceType,
        browser: cohortData.browser,
        os: cohortData.os,
        dayOfWeek: cohortData.dayOfWeek,
        hourOfDay: cohortData.hourOfDay,
        weekNumber: cohortData.weekNumber,
        isReturningUser: cohortData.isReturningUser,
        previousScans: cohortData.previousScans,
        hasEmail: cohortData.hasEmail,
        timezone: cohortData.timezone,
        landingPage: cohortData.landingPage,
      }
    });
  } catch (error) {
    console.debug('Cohort tracking failed:', error);
  }
};

// Initialize cohort tracking
export const initCohortTracking = () => {
  if (typeof window === 'undefined') return;
  
  // Only initialize once per session
  if (analyticsSessionGet('cohort_initialized')) return;

  const cohortData = buildCohortData();
  storeCohortData(cohortData);
  analyticsSessionSet('cohort_initialized', 'true');
  
  // Track session start with cohort data
  trackCohortEvent('session_start', {
    timestamp: new Date().toISOString(),
  });
};

// React hook for cohort tracking
export function useCohortTracking() {
  const hasInitialized = useRef(false);
  
  useEffect(() => {
    if (!hasInitialized.current) {
      initCohortTracking();
      hasInitialized.current = true;
    }
  }, []);

  // Get current cohort data
  const getCohortData = useCallback((): CohortData => {
    return getStoredCohortData() || buildCohortData();
  }, []);

  // Track funnel stage with cohort context
  const trackCohortStage = useCallback((
    stage: string,
    metadata?: Record<string, unknown>
  ) => {
    trackCohortEvent(stage, metadata);
  }, []);

  // Get cohort segment string for analytics
  const getCohortSegment = useCallback((): string => {
    const cohort = getCohortData();
    return `${cohort.trafficSource}_${cohort.deviceType}_${cohort.isReturningUser ? 'returning' : 'new'}`;
  }, [getCohortData]);

  // Track conversion with cohort context
  const trackCohortConversion = useCallback((
    productId: string,
    value: number
  ) => {
    trackCohortEvent('conversion', { productId, value });
  }, []);

  return {
    getCohortData,
    trackCohortStage,
    getCohortSegment,
    trackCohortConversion,
  };
}

// Standalone functions for use outside React
export const getCohortData = () => getStoredCohortData() || buildCohortData();
export const trackCohort = trackCohortEvent;
