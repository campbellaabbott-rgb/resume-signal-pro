/**
 * ONE CARD THROWING NEVER BLANKS THE ACCOUNT (owner 2026-12-19: "make sure
 * all of these tools for the accounts work anytime someone uses them").
 *
 * Every card on /account sits inside one of these. A card that throws while
 * rendering shows its own "couldn't load" line with Try again, which mounts
 * the card afresh; every other card stays as it was. The crash goes to the
 * error log with the card's name, as the scan report's CardErrorBoundary does.
 * `quiet` renders nothing in place of a small inline piece (a row's line).
 */
import { Component, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { reportClientCrash } from "@/lib/client-crash-report";

function CardFailed({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="rounded-2xl border border-border bg-card p-4 mb-6" role="alert" data-card-failed>
      <p className="text-sm text-muted-foreground mb-2">{t("accountView.cardFailed", "This part of your account couldn't load. Nothing is lost.")}</p>
      <button type="button" onClick={onRetry} className="text-xs font-semibold text-primary hover:underline">
        {t("accountView.jfyRetry", "Try again")}
      </button>
    </div>
  );
}

interface Props { name: string; children: ReactNode; quiet?: boolean }
interface State { failed: boolean; attempt: number }

export class AccountCardBoundary extends Component<Props, State> {
  state: State = { failed: false, attempt: 0 };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    try {
      reportClientCrash({ source: "card", place: `account:${this.props.name}`, error, componentStack: info?.componentStack ?? undefined });
    } catch { /* the log is best effort */ }
  }

  private retry = () => this.setState((s) => ({ failed: false, attempt: s.attempt + 1 }));

  render() {
    if (this.state.failed) return this.props.quiet ? null : <CardFailed onRetry={this.retry} />;
    // A new key on Try again mounts the card afresh, so its reads run again.
    return <div key={this.state.attempt} className="contents" data-card={this.props.name}>{this.props.children}</div>;
  }
}
