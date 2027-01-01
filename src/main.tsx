// FIRST: blocked site storage must not stop the app mounting (S8-104).
import "./lib/storage-guard";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { HelmetProvider } from "react-helmet-async";
import App from "./App.tsx";
import EmbedApp, { isEmbedBoardPath } from "./EmbedApp";
import "./index.css";
import "./i18n";
import { applyTheme, embedTheme, resolveTheme } from "./lib/theme";
import { captureBakedLanderName } from "./lib/baked-lander-name";
import { mountBesidePrerendered } from "./lib/keep-prerendered-page";
import { reloadForNewVersion } from "./lib/new-version-reload";
import { installWindowCrashReporting } from "./lib/client-crash-report";

// The theme attribute goes on <html> before anything paints from React, so
// no component renders once in the wrong palette. Dark for everyone unless
// ?theme=light (QA) asked otherwise; see src/lib/theme.ts. A job board
// widget's frame (/embed/) takes the theme its address names, light unless
// dark, and remembers nothing: a partner's light board must not turn this
// site light, or show the QA switch, on the visitor's next visit.
// Case-insensitive, like the router (/Embed/jobs is the same board).
const embedded = /^\/embed\//i.test(window.location.pathname);
applyTheme(embedded ? embedTheme(window.location.search) : resolveTheme(window.location.search));

// The prerendered company lander carries the employer's name in its <h1>.
// The baked markup leaves when the route renders, so the name is read here,
// before it is gone; the lander shows it while its own data loads instead of
// a name guessed from the board token.
captureBakedLanderName(document, window.location.pathname);

// We deploy many times a day; a tab opened before a deploy can request a
// lazy chunk whose hashed filename no longer exists. Vite emits
// vite:preloadError for exactly this: reload once to pick up the new build
// (guarded against loops). The page is marked as reloading first, so the
// error boundaries say "Loading the new version" and file no crash
// (NB-41, src/lib/new-version-reload.ts).
window.addEventListener("vite:preloadError", (event) => {
  reloadForNewVersion(event);
});

// What no error boundary catches (an error in an event handler, a promise
// nobody awaited) is written to the error log too, from before the app
// mounts (NB-42, src/lib/client-crash-report.ts).
installWindowCrashReporting(window);

// The prerendered page stays on screen until React has the page: React mounts
// beside the baked markup, which leaves in the same task as the route's first
// commit (SEO-021, src/lib/keep-prerendered-page.ts). An unbaked page mounts
// into #root as before.
createRoot(mountBesidePrerendered(document, document.getElementById("root")!)).render(
  <StrictMode>
    <HelmetProvider>
      {/* The widget's frame carries only what the board needs (src/EmbedApp.tsx). */}
      {isEmbedBoardPath(window.location.pathname) ? <EmbedApp /> : <App />}
    </HelmetProvider>
  </StrictMode>
);

// The analytics choice (S12-011): the banner asks in its own root after the
// app, loaded on its own. Never inside a job board widget (/embed/), which is
// a frame on someone else's page, so no choice is ever made there: its events
// ARE still recorded, on the law's rule for no choice (src/lib/analytics/core.ts):
// where a yes is required, cookieless (an id in the tab's memory, nothing
// stored); where none is, as on any page.
if (!embedded) {
  void import("./components/ConsentBanner").then((m) => m.mountConsentBanner()).catch(() => undefined);
}

// Real-user Core Web Vitals (SEO audit 2026-11-28, upgrade 16): measured from
// the first paint, sent only once the visitor has allowed analytics.
void import("./lib/web-vitals").then((m) => m.startWebVitals()).catch(() => undefined);
