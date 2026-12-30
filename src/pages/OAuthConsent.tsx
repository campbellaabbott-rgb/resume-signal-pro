// THE CONSENT ROUTE — /oauth/consent?authorization_id=…
//
// Supabase's OAuth 2.1 server (once the owner enables it, Authorization Path
// set to this route) sends a person here when an agent host — claude.ai,
// ChatGPT, Claude Code's /mcp — asks to act as them on the MCP server. The
// page does exactly three things: signs the person in if they are not (and
// comes back here with the request intact, via /auth?next=), shows what is
// being asked (the client's name, what the connection is for, the scopes the
// request asks for with a warning on any beyond the connector's own, and
// where Allow sends access when the request says so: see pendingRedirectHost), and
// hands the decision to the Supabase client's own consent API —
// getAuthorizationDetails / approveAuthorization / denyAuthorization on
// supabase.auth.oauth (supabase-js 2.87.1). The redirect back to the host is
// the SDK's own redirect_url; nothing here builds one.
//
// CONSENT IS NEVER GATED ON PURCHASE. The pass strip below the request reads
// agent-pass-status and says "buy" or "not started · N applications", but
// Allow works either way: reading the board is free from any host, and the
// apply tools refuse in band with the buy link when nothing funds them.
//
// Private: noindex, no prerender entry, named in PRIVATE_ROUTES of the
// sitemap-prerender parity guard — a page that exists only for a host's
// authorization request has nothing to say to a crawler.

import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Bot, Check, X, Loader2, Ticket } from "lucide-react";
import { SEO } from "@/components/seo/SEO";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { usePassStatus } from "./AgentConnect";
import { PurchaseTerms } from "@/components/PurchaseTerms";
import { AGENT_PRODUCTS_ON_SALE } from "../../supabase/functions/_shared/apply-agent-switch";

interface Details {
  client: { name?: string; uri?: string };
  scope: string;
  redirect_url?: string;
  /** Host of the PENDING redirect (where the code goes on Allow), when the
   *  auth server's details carry it. Never the client's own homepage. */
  sendsToHost: string;
}

const hostOf = (uri: string | undefined): string => {
  try { return uri ? new URL(uri).hostname : ""; } catch { return ""; }
};

/**
 * Where Allow actually sends the authorization code (sweep S8-081).
 *
 * The page used to name the host of client.uri as "where you return to", but
 * client_uri is the client's self-declared homepage: a registered client called
 * "Claude" with client_uri claude.ai and redirect_uri evil.example read "you
 * return to claude.ai" while Allow sent the code to evil.example. Only the
 * pending redirect_uri says where the code goes; auth-js 2.87.1 does not type
 * it, so it is read from the raw details when the server sends it, and when it
 * does not, no return host is named at all.
 */
export function pendingRedirectHost(raw: unknown): string {
  if (!raw || typeof raw !== "object") return "";
  const r = raw as { redirect_uri?: unknown };
  return typeof r.redirect_uri === "string" ? hostOf(r.redirect_uri) : "";
}

/**
 * The scopes the MCP server asks a host for (agent-mcp/oauth.ts OAUTH_SCOPE,
 * held equal by src/test/the-consent-page-shows-what-is-asked-and-promises-only-what-holds.test.tsx).
 */
export const CONNECTOR_SCOPES: readonly string[] = ["email"];

/** The scopes a request asks for, as the consent page lists them. */
export const scopesOf = (scope: string): string[] => [...new Set(scope.split(/\s+/).filter(Boolean))];

/**
 * Any scope the request asks for beyond the connector's own (the fixer's
 * review of S9-001): the page listed a fixed sentence instead of the request,
 * so a host asking for more was approved without the person seeing it.
 */
export const unexpectedScopes = (scope: string): string[] => scopesOf(scope).filter((s) => !CONNECTOR_SCOPES.includes(s));

export default function OAuthConsent() {
  const { t } = useTranslation();
  const { session, loading, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const authorizationId = params.get("authorization_id") ?? "";

  // Sign in first, and come back with the request intact.
  useEffect(() => {
    if (!loading && !session) {
      navigate(`/auth?next=${encodeURIComponent(location.pathname + location.search)}`, { replace: true });
    }
  }, [loading, session, navigate, location.pathname, location.search]);

  const [details, setDetails] = useState<Details | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null);

  useEffect(() => {
    if (!session || !authorizationId) return;
    let live = true;
    (async () => {
      const { data, error: err } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
      if (!live) return;
      // No reason from the server is said in words, never as a raw "unknown" (accounts-tools round 2, M24).
      if (err || !data) { setError(err?.message || t("oauthConsentPage.readNoReason", "the request may have expired. Start again from the Connect button in the chat.")); return; }
      // A redirect_url on the details means consent was already given for
      // this client — send the person straight back rather than asking twice.
      if (data.redirect_url) { window.location.assign(data.redirect_url); return; }
      setDetails({ client: data.client ?? {}, scope: data.scope ?? "", redirect_url: data.redirect_url, sendsToHost: pendingRedirectHost(data) });
    })();
    return () => { live = false; };
  }, [session, authorizationId]);

  /**
   * A DECISION THAT FAILS SAYS SO (accounts-tools round 2, M24). decide() had
   * no catch: a network drop threw past it, the buttons came back and nothing
   * was said, so the person was stuck mid-connect; a refusal printed the
   * server's English, and an answer with no way back printed "no redirect".
   * Each case now has its own sentence in the person's language, said in an
   * alert, and the buttons stay to try again.
   */
  const decide = async (action: "approve" | "deny") => {
    setBusy(action); setError(null);
    try {
      const call = action === "approve"
        ? supabase.auth.oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true })
        : supabase.auth.oauth.denyAuthorization(authorizationId, { skipBrowserRedirect: true });
      const { data, error: err } = await call;
      if (err) {
        console.warn("[oauth-consent] decision refused:", err.message);
        setError(t("oauthConsentPage.decideRefused", "The sign-in server didn't accept your answer, so nothing was connected. The request may have expired: start again from the Connect button in the chat."));
        return;
      }
      if (!data?.redirect_url) {
        setError(t("oauthConsentPage.decideNoWayBack", "Your answer was sent, but the sign-in server gave no way back to your chat. Go back to the chat and start the connection again."));
        return;
      }
      window.location.assign(data.redirect_url);
    } catch (e) {
      console.warn("[oauth-consent] decision did not reach the server:", e instanceof Error ? e.message : String(e));
      setError(t("oauthConsentPage.decideUnreached", "Your answer didn't reach the sign-in server, so nothing was connected. Check your connection and press Allow or Deny again."));
    } finally { setBusy(null); }
  };

  const { status } = usePassStatus();
  const pass = status?.pass;

  return (
    <>
      <SEO
        title={t("oauthConsent.title", "Connect your agent")}
        description={t("oauthConsent.metaDescription", "Allow an agent host to act as you on the Resume Booster MCP server.")}
        path="/oauth/consent"
        noIndex
      />
      <Header />
      <main className="min-h-screen flex items-start justify-center px-4 pt-24 pb-16">
        <div className="w-full max-w-md">
          <div className="rounded-2xl border border-border bg-card p-6">
            <div className="flex items-center gap-2 mb-4">
              <Bot className="w-5 h-5 text-primary" />
              <h1 className="text-xl font-bold">{t("oauthConsent.title", "Connect your agent")}</h1>
            </div>

            {loading || !session ? (
              <p className="text-sm text-muted-foreground">{t("agentPass.checkingSignIn", "Checking sign-in…")}</p>
            ) : !authorizationId ? (
              <p className="text-sm text-muted-foreground">
                {t("oauthConsent.missingId", "This page needs an authorization request from your agent's host — start from the Connect button in the chat.")}
              </p>
            ) : error && !details ? (
              <p className="text-sm text-destructive">{t("oauthConsent.failed", "Could not read this authorization request: {{reason}}", { reason: error })}</p>
            ) : !details ? (
              <p className="text-sm text-muted-foreground inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> {t("oauthConsent.working", "Working…")}</p>
            ) : (
              <>
                <p className="text-sm text-foreground mb-2">
                  {t("oauthConsent.asks", "{{client}} is asking to act as you on the Resume Booster MCP server.", { client: details.client.name || hostOf(details.client.uri) || "An agent host" })}
                </p>
                {/* What the grant is for (S9-001), and what the request asks for,
                    as it asks (the fixer's review). No "cannot" is promised:
                    Supabase Auth's own account endpoint accepts the token it
                    mints, so the person is told to allow only an app they
                    trust. */}
                <p className="text-sm text-muted-foreground mb-1">
                  {t("oauthConsent.grant", "It can search jobs on the board, score a resume you paste against them, prepare applications for you to send yourself, and see your email address and how much of your daily allowance is used. The access it receives belongs to your account, so allow only an app you trust.")}
                </p>
                <p className="text-sm text-muted-foreground mb-1" data-testid="consent-scopes">
                  {t("oauthConsent.scopesAsked", "It asks for: {{scopes}}.", { scopes: scopesOf(details.scope).join(", ") || "—" })}
                </p>
                {unexpectedScopes(details.scope).length > 0 && (
                  <p className="text-sm text-destructive mb-1" role="alert" data-testid="consent-scope-warning">
                    {t("oauthConsent.scopeUnexpected", "It also asks for {{scopes}}, which this connection does not use. Deny unless you know why it needs more.", { scopes: unexpectedScopes(details.scope).join(", ") })}
                  </p>
                )}
                {details.sendsToHost ? (
                  <p className="text-sm text-foreground mb-1">
                    {t("oauthConsent.sendsTo", "If you allow, access to your account goes to {{host}}. Allow only if that is the host you are connecting.", { host: details.sendsToHost })}
                  </p>
                ) : (
                  <p className="text-sm text-muted-foreground mb-1">
                    {t("oauthConsent.noHost", "This request does not say where access will go. Allow only if you started it just now from Claude, ChatGPT or Claude Code.")}
                  </p>
                )}
                {user?.email && (
                  <p className="text-xs text-muted-foreground mb-4">{t("oauthConsent.signedInAs", "Signed in as {{email}}.", { email: user.email })}</p>
                )}
                {error && <p className="text-sm text-destructive mb-3" role="alert" data-testid="consent-decide-error">{error}</p>}
                {/* Connecting a host is agreeing to act under the Terms (item 12). */}
                <PurchaseTerms kind="signup" className="mb-3" />
                <div className="flex gap-2">
                  <button
                    type="button" onClick={() => decide("approve")} disabled={busy !== null}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 disabled:opacity-60"
                  >
                    {busy === "approve" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} {t("oauthConsent.allow", "Allow")}
                  </button>
                  <button
                    type="button" onClick={() => decide("deny")} disabled={busy !== null}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-border text-sm font-medium hover:border-destructive/40 disabled:opacity-60"
                  >
                    {busy === "deny" ? <Loader2 className="w-4 h-4 animate-spin" /> : <X className="w-4 h-4" />} {t("oauthConsent.deny", "Deny")}
                  </button>
                </div>
              </>
            )}
          </div>

          {/* The pass strip: informative, never a gate on Allow. Rendered only
              off an answer from agent-pass-status, and only while the agent's
              products are on sale: since the apply pivot (owner decision
              2026-10-11) a pass funds nothing and none is sold, so the strip
              and its buy link stay dormant behind the switch. */}
          {AGENT_PRODUCTS_ON_SALE && session && pass && (
            <div className="mt-4 rounded-xl border border-border bg-muted/30 p-4 text-sm flex items-start gap-2">
              <Ticket className="w-4 h-4 text-primary mt-0.5 shrink-0" />
              <div>
                {pass.state === "unactivated" ? (
                  <span>{t("oauthConsent.passUnstarted", "Pass not started · {{left}} applications waiting", { left: pass.applicationsLeft })}</span>
                ) : pass.state === "live" ? (
                  <span>{t("oauthConsent.passLive", "Pass running · {{left}} applications left", { left: pass.applicationsLeft })}</span>
                ) : (
                  <span className="text-muted-foreground">{t("oauthConsent.passNone", "No pass on this account. Reading the board is free; applications need a pass or the Agent plan.")}</span>
                )}{" "}
                <Link to={pass.state === "unactivated" || pass.state === "live" ? "/agents/pass" : "/agents"} className="text-primary hover:underline">
                  {pass.state === "unactivated" || pass.state === "live" ? t("oauthConsent.passOpen", "Your pass") : t("oauthConsent.passBuy", "Buy a pass")}
                </Link>
              </div>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
