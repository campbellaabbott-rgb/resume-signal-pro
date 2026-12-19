/**
 * ONE CARD THAT THROWS IS ONE CARD THAT SAYS SO (owner, 2026-12-19). A render
 * error in any settings card took the whole account page with it: React
 * unmounts the tree above the nearest boundary, and the page had none. Each
 * settings card now sits in this boundary, which shows that card's own
 * "couldn't load" line with Try again (a remount of only that card), so the
 * rest of the page keeps working.
 */
import { Component, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import i18n from "i18next";

type Props = { name: string; children: ReactNode };
type State = { failed: boolean; attempt: number };

export class CardBoundary extends Component<Props, State> {
  state: State = { failed: false, attempt: 0 };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    try { console.error(`[account card ${this.props.name}]`, error); } catch { /* console gone */ }
  }

  private retry = () => this.setState((s) => ({ failed: false, attempt: s.attempt + 1 }));

  render() {
    if (!this.state.failed) return <CardKey key={this.state.attempt}>{this.props.children}</CardKey>;
    const t = (k: string, d: string) => (i18n.isInitialized ? i18n.t(k, d) : d);
    return (
      <div className="rounded-2xl border border-border bg-card p-5 mb-6" role="alert" data-card-failed={this.props.name}>
        <p className="text-sm text-foreground mb-2">
          {t("settingsCards.boundary.failed", "This part of your account couldn't load. Nothing in it was changed.")}
        </p>
        <button type="button" onClick={this.retry} className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-border text-xs font-semibold text-foreground hover:bg-secondary/40">
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> {t("settingsCards.boundary.retry", "Try again")}
        </button>
      </div>
    );
  }
}

/** A keyed wrapper, so Try again remounts the card from scratch. */
function CardKey({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
