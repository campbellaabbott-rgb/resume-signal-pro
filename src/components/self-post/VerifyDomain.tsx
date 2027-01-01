/**
 * CONFIRM A WORK EMAIL (design 2026-12-31 §2.2, review H1): the address at the
 * employer's own domain, the organization's name and the required "direct
 * employer or agency" answer, then a 6-digit code typed here, in the
 * requester's own signed-in session. There is no link to click in the mail:
 * a code typed by the person who asked is the only proof (a link clicked by
 * someone else would hand the domain to whoever asked).
 *
 * The answer to a request never says whether an address exists ("If that
 * address can receive mail, a code is on its way"), except the refusals the
 * poster can fix (free mail, a vendor's mailbox).
 */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Loader2, MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldGroup } from "@/components/self-post/ui";
import { selfPost, type DomainClaim, type SelfPostErrorCode } from "@/lib/self-post/api";
import { useRefusalText } from "@/components/self-post/refusal-text";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CODE = /^\d{6}$/;

export function VerifyDomain({ onVerified, onCancel }: { onVerified: (d: DomainClaim) => void; onCancel?: () => void }) {
  const { t, i18n } = useTranslation();
  const refusalText = useRefusalText();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [agency, setAgency] = useState<"" | "direct" | "agency">("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [sent, setSent] = useState<{ domain: string; resendAt: number; expiresInMin: number } | null>(null);
  const [code, setCode] = useState("");
  const [codeTried, setCodeTried] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const codeRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!sent) return;
    codeRef.current?.focus();
    const iv = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(iv);
  }, [sent]);

  const emailError = tried && !EMAIL.test(email.trim()) ? t("selfPost.verify.emailInvalid", "Enter the email address you use at work, like name@company.com.") : null;
  const nameError = tried && name.trim().length < 2 ? t("selfPost.verify.nameRequired", "Enter the organization's name as applicants know it.") : null;
  const agencyError = tried && !agency ? t("selfPost.verify.agencyRequired", "Choose whether you hire for your own organization or for clients.") : null;

  const request = async (e?: FormEvent) => {
    e?.preventDefault();
    setTried(true);
    setProblem(null);
    if (!EMAIL.test(email.trim()) || name.trim().length < 2 || !agency) {
      // The first field with a problem takes the focus.
      const first = !EMAIL.test(email.trim()) ? "sp-verify-email" : name.trim().length < 2 ? "sp-verify-name" : "sp-verify-agency";
      document.getElementById(first)?.focus();
      return;
    }
    setBusy(true);
    const r = await selfPost("verify-request", { purpose: "domain", email: email.trim().toLowerCase(), displayName: name.trim(), isAgency: agency === "agency", locale: i18n.language || "en" });
    setBusy(false);
    if (r.ok && "domain" in r.data) {
      setSent({ domain: r.data.domain, resendAt: Date.now() + r.data.resendAfterSec * 1000, expiresInMin: r.data.codeExpiresInMin });
      setCode("");
      setCodeTried(false);
      return;
    }
    setProblem(r.ok ? t("selfPost.errors.generic", "That didn't work. Try again in a minute.") : refusalText(r));
  };

  const confirm = async (e: FormEvent) => {
    e.preventDefault();
    setCodeTried(true);
    setProblem(null);
    if (!sent || !CODE.test(code.trim())) { codeRef.current?.focus(); return; }
    setBusy(true);
    const r = await selfPost("verify-confirm", { purpose: "domain", domain: sent.domain, code: code.trim() });
    setBusy(false);
    if (r.ok && "domain" in r.data) { onVerified(r.data.domain); return; }
    setProblem(r.ok ? t("selfPost.errors.generic", "That didn't work. Try again in a minute.") : refusalText(r));
    codeRef.current?.focus();
  };

  const wait = sent ? Math.max(0, Math.ceil((sent.resendAt - now) / 1000)) : 0;

  if (sent) {
    const codeError = codeTried && !CODE.test(code.trim()) ? t("selfPost.verify.codeInvalid", "Enter the 6 digits from the email.") : null;
    return (
      <form onSubmit={confirm} noValidate className="space-y-4" data-verify-step="code" aria-labelledby="sp-verify-code-title">
        <div className="flex items-start gap-3">
          <div aria-hidden="true" className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary/25 bg-primary-tint text-primary"><MailCheck className="h-4 w-4" /></div>
          <div>
            <h3 id="sp-verify-code-title" ref={headingRef} className="text-base font-semibold text-foreground">{t("selfPost.verify.codeTitle", "Check your work inbox")}</h3>
            <p className="mt-1 text-sm text-muted-foreground" role="status">
              {t("selfPost.verify.codeSent", "If {{email}} can receive mail, a 6-digit code is on its way. It works for {{min}} minutes.", { email: email.trim(), min: sent.expiresInMin })}
            </p>
          </div>
        </div>
        <Field id="sp-verify-code" label={t("selfPost.verify.codeLabel", "6-digit code")} error={codeError} required>
          {(a) => (
            <Input ref={codeRef} {...a} inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="\d{6}" value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} className="max-w-[12rem] font-mono tracking-[0.3em]" />
          )}
        </Field>
        {problem ? <p role="alert" className="text-sm text-destructive" data-verify-problem="">{problem}</p> : null}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            {t("selfPost.verify.confirm", "Confirm")}
          </Button>
          <Button type="button" variant="ghost" disabled={busy || wait > 0} onClick={() => void request()}>
            {wait > 0 ? t("selfPost.verify.resendIn", "Send a new code in {{s}} s", { s: wait }) : t("selfPost.verify.resend", "Send a new code")}
          </Button>
          <Button type="button" variant="ghost" onClick={() => { setSent(null); setProblem(null); }}>
            {t("selfPost.verify.changeEmail", "Use a different address")}
          </Button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={request} noValidate className="space-y-5" data-verify-step="email" aria-label={t("selfPost.verify.formLabel", "Confirm a work email")}>
      <div className="grid gap-5 md:grid-cols-2">
        <Field id="sp-verify-email" label={t("selfPost.verify.emailLabel", "Work email")} hint={t("selfPost.verify.emailHint", "An address at the employer's own domain. Free webmail like Gmail can't confirm an employer.")} error={emailError} required>
          {(a) => <Input {...a} type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("selfPost.verify.emailPlaceholder", "name@company.com")} />}
        </Field>
        <Field id="sp-verify-name" label={t("selfPost.verify.nameLabel", "Organization name")} hint={t("selfPost.verify.nameHint", "Shown on your posts. It should match the domain, like Acme Robotics for acmerobotics.com.")} error={nameError} required>
          {(a) => <Input {...a} autoComplete="organization" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
      </div>
      <FieldGroup id="sp-verify-agency" legend={t("selfPost.verify.agencyLegend", "Who do you hire for?")} error={agencyError} required
        hint={t("selfPost.verify.agencyHint", "Recruiting and staffing agencies can post. Their posts are labeled as an agency's, and the agency is named as the poster, never the client.")}>
        <div className="grid gap-2 sm:grid-cols-2">
          {(["direct", "agency"] as const).map((v) => (
            <label key={v} className="flex cursor-pointer items-start gap-3 rounded-xl border border-border-strong bg-background p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary-tint has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
              <input type="radio" name="sp-verify-agency" value={v} checked={agency === v} onChange={() => setAgency(v)} className="mt-0.5 h-4 w-4 accent-primary" />
              <span>
                <span className="block font-medium text-foreground">{v === "direct" ? t("selfPost.verify.direct", "My own organization") : t("selfPost.verify.agency", "Clients, as a recruiting agency")}</span>
                <span className="block text-muted-foreground">{v === "direct" ? t("selfPost.verify.directHint", "You hire for the employer at this domain.") : t("selfPost.verify.agencyHint2", "You fill roles for other companies.")}</span>
              </span>
            </label>
          ))}
        </div>
      </FieldGroup>
      {problem ? <p role="alert" className="text-sm text-destructive" data-verify-problem="">{problem}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          {t("selfPost.verify.send", "Email me a code")}
        </Button>
        {onCancel ? <Button type="button" variant="ghost" onClick={onCancel}>{t("selfPost.cancel", "Cancel")}</Button> : null}
      </div>
    </form>
  );
}

export type { SelfPostErrorCode };
