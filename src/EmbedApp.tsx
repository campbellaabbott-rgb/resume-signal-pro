/**
 * THE SHELL OF A JOB BOARD WIDGET'S FRAME (/embed/jobs, src/pages/EmbedJobs.tsx).
 *
 * The board is a frame on someone else's page, so it carries only what the
 * board needs: the router, the root error boundary, the skip link and the
 * owner's analytics (AnalyticsRoot's page views and the board's own search
 * events, owner policy). None of the site's shell rides in it: no sign-in
 * (AuthProvider, so no auth-signed-in call), no visit-source and A/B tracker
 * (VisitSource's track-ab-event rows), no roles dialog, no route default head
 * (the board writes its own), no toaster, no help button. src/main.tsx picks
 * this shell for the board's address only; every other address, /embed/
 * included, gets the whole App. Not a second entry: the same bundle.
 */
import { Suspense, lazy } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { ErrorBoundary, RouteErrorBoundary } from "./components/ErrorBoundary";
import { SkipLinkFallback } from "./components/SkipLinkFallback";

const AnalyticsRoot = lazy(() => import("./lib/analytics/AnalyticsRoot").then((m) => ({ default: m.AnalyticsRoot })));
const EmbedJobs = lazy(() => import("./pages/EmbedJobs"));

/** The board's own address, with or without a trailing slash, in any case (the router matches /Embed/jobs too): the one address this shell serves. */
export function isEmbedBoardPath(pathname: string): boolean {
  const p = pathname.toLowerCase();
  return p === "/embed/jobs" || p === "/embed/jobs/";
}

const EmbedApp = () => (
  <ErrorBoundary>
    <BrowserRouter future={{ v7_startTransition: true }}>
      <Suspense fallback={null}><AnalyticsRoot /></Suspense>
      <SkipLinkFallback />
      <RouteErrorBoundary>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/embed/jobs" element={<EmbedJobs />} />
          </Routes>
        </Suspense>
      </RouteErrorBoundary>
    </BrowserRouter>
  </ErrorBoundary>
);

export default EmbedApp;
