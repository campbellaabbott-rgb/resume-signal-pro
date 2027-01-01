import { Component, ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";
import { AUTH_SUPPORT_EMAIL } from "@/config/auth-providers";
import { isReloadingForNewVersion } from "@/lib/new-version-reload";
import { reportClientCrash } from "@/lib/client-crash-report";

/**
 * THE APP'S CRASH SCREEN, IN THE VISITOR'S LANGUAGE (S12-138). It was English
 * for all nine locales, printed the raw JavaScript error as its second line,
 * and offered nothing but Refresh: a crash right after a payment was a dead
 * end. It now speaks through t() (English defaults until the locales carry
 * the keys), keeps the error behind a closed "Technical details" toggle, and
 * names where to write. It renders outside the router too (the root
 * boundary), so its links are plain anchors: a mailto, and the homepage
 * (NB-40), which loads the site afresh.
 */
export function CrashScreen({ error }: { error: Error | null }) {
  const { t } = useTranslation();
  const detail = error?.message ? String(error.message).slice(0, 300) : "";
  // In a job board widget's frame (/embed/) the homepage opens in a new tab: in the frame it would load
  // the whole site inside the partner's page.
  const inFrame = typeof window !== "undefined" && /^\/embed\//i.test(window.location.pathname);
  return (
    // Theme tokens, not gray-900 on the near-black body (~1.1:1): the
    // headline was invisible in the dark theme (sweep S8-117).
    <div className="flex min-h-screen items-center justify-center bg-background p-8 text-center text-foreground">
      <div className="max-w-md space-y-4">
        <h1 className="text-2xl font-semibold text-foreground">{t("crashScreen.title", "Something went wrong")}</h1>
        <p className="text-muted-foreground">
          {t("crashScreen.body", "An unexpected error stopped this page. Refreshing usually fixes it.")}
        </p>
        <button
          onClick={() => window.location.reload()}
          className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground hover:bg-primary/90"
        >
          {t("crashScreen.refresh", "Refresh page")}
        </button>
        <p>
          <a className="text-sm text-primary underline" href="/" {...(inFrame ? { target: "_blank", rel: "noopener" } : {})}>{t("siteShell.crashHome", "Go to the homepage")}</a>
        </p>
        <p className="text-sm text-muted-foreground">
          {t("crashScreen.supportLead", "Still stuck, or did this happen right after a payment? Write to us:")}{" "}
          <a className="text-primary underline" href={`mailto:${AUTH_SUPPORT_EMAIL}`}>{AUTH_SUPPORT_EMAIL}</a>
        </p>
        {detail && (
          <details className="text-left">
            <summary className="cursor-pointer text-xs text-muted-foreground">{t("crashScreen.details", "Technical details")}</summary>
            <p className="mt-2 rounded-lg bg-muted px-3 py-2 font-mono text-xs text-muted-foreground break-words">{detail}</p>
          </details>
        )}
      </div>
    </div>
  );
}

/**
 * WHAT A TAB ON ITS WAY TO THE NEW BUILD SHOWS (NB-41): not the crash screen.
 * The reload is already under way; the button is for a reload that is slow
 * to start.
 */
export function NewVersionScreen() {
  const { t } = useTranslation();
  return (
    <div role="status" className="flex min-h-screen items-center justify-center bg-background p-8 text-center text-foreground">
      <div className="max-w-md space-y-4">
        <p className="text-lg">{t("siteShell.newVersion.loading", "Loading the new version…")}</p>
        <button
          onClick={() => window.location.reload()}
          className="rounded-md border border-border px-4 py-2 text-sm text-foreground hover:bg-muted"
        >
          {t("siteShell.newVersion.reload", "Reload now")}
        </button>
      </div>
    </div>
  );
}

/**
 * A deploy, not a crash: ONLY while the page is actually reloading for the
 * new build (REG-02). Every lazy import goes through Vite's preload helper,
 * so a chunk a deploy removed raises vite:preloadError first, and that
 * handler marks the page and reloads. A chunk error that reaches a boundary
 * with no reload under way is one the handler declined to reload for: it is
 * still missing a moment after the last reload. That is a broken page, so it
 * is the crash screen and it is filed, never "Loading the new version", which
 * promised a reload nobody had started.
 */
const isNewVersion = (): boolean => isReloadingForNewVersion();

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  /**
   * A new value clears a caught error and renders the children again. The
   * route boundary passes the address and a count of history moves, so Back,
   * a link or the address bar leaves a crashed page (NB-40).
   */
  resetKey?: unknown;
  /** Where this boundary sits, for the error log: the app's (the default) or a page's. */
  source?: "app" | "page";
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidUpdate(prev: Props, prevState: State) {
    // Only an error already on screen before this key arrived is cleared: a
    // page that crashes on the very move that changed the key keeps its crash
    // screen, instead of rendering (and crashing) twice.
    if (this.state.hasError && prevState.hasError && prev.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null });
    }
  }

  componentDidCatch(error: Error, info: { componentStack: string }) {
    // A deploy is not a crash: nothing is filed while the page reloads for
    // it (NB-41). A chunk still missing after that reload is filed (REG-02).
    if (isNewVersion()) {
      console.warn("[ErrorBoundary] a chunk of the previous build is gone; loading the new version:", error?.message);
      return;
    }
    console.error("[ErrorBoundary] Uncaught error:", error, info.componentStack);
    // To the error log /errors reads, whatever the analytics choice and with
    // no visitor id; never to the A/B list (NB-42, src/lib/client-crash-report.ts).
    reportClientCrash({ source: this.props.source ?? "app", error, componentStack: info?.componentStack });
  }

  render() {
    if (this.state.hasError) {
      if (isNewVersion()) return <NewVersionScreen />;
      if (this.props.fallback) return this.props.fallback;

      return <CrashScreen error={this.state.error} />;
    }

    return this.props.children;
  }
}

/**
 * THE PAGES' OWN BOUNDARY, INSIDE THE ROUTER (NB-40). The only boundary was
 * the root one, outside the router: one render error on any page replaced the
 * whole site with the crash screen, and since its state was never cleared,
 * Back changed the address and left the crash screen where it was. This one
 * wraps the routes, so the rest of the shell stays mounted, and it clears
 * itself when the address changes. The root boundary stays as the last resort.
 *
 * THE PATH ALONE WAS NOT THE ADDRESS. The board opens a posting with a raw
 * history.pushState to /jobs?job=<id>, outside the router, so a posting pane
 * that crashed and was left with Back landed on /jobs: the same path, the
 * same key, and the crash screen stayed until Refresh. The key is now the
 * path, the query and a count of the browser's history moves (popstate),
 * which fire for every Back and Forward whether or not the router wrote the
 * entry.
 */
export function RouteErrorBoundary({ children }: { children: ReactNode }) {
  const { pathname, search } = useLocation();
  const [historyMoves, setHistoryMoves] = useState(0);
  useEffect(() => {
    const onHistoryMove = () => setHistoryMoves((n) => n + 1);
    window.addEventListener("popstate", onHistoryMove);
    return () => window.removeEventListener("popstate", onHistoryMove);
  }, []);
  return <ErrorBoundary resetKey={`${pathname}${search}#${historyMoves}`} source="page">{children}</ErrorBoundary>;
}
