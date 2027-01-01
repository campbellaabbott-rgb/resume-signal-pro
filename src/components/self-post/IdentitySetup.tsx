/**
 * THE POSTER TERMS BOX AND THE INDIVIDUAL IDENTITY (design §7.1, review L8;
 * §12.1, owner answer Q6).
 *
 * Terms: a separate tick box, stored with the version the server names; the
 * poster row is created only when it is ticked.
 *
 * Individuals post PROJECTS ONLY, never roles: a public name of first name +
 * last initial, an optional profile link (shown, not verified), and the
 * account's own email proven by a code. Every card says "Individual".
 */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Loader2, ShieldCheck, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/self-post/ui";
import { useRefusalText } from "@/components/self-post/refusal-text";
import { selfPost, type IndividualIdentity, type PosterProfile } from "@/lib/self-post/api";
import { SELF_POST_TERMS_PATH } from "@/config/self-post";

export function TermsGate({ termsVersion, onAccepted }: { termsVersion: string; onAccepted: (p: PosterProfile) => void }) {
  const { t } = useTranslation();
  const refusalText = useRefusalText();
  const [ticked, setTicked] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const boxRef = useRef<HTMLInputElement>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!ticked) { boxRef.current?.focus(); return; }
    setBusy(true);
    setProblem(null);
    const r = await selfPost("accept-terms", { termsVersion });
    setBusy(false);
    if (r.ok) onAccepted(r.data.poster);
    else setProblem(refusalText(r));
  };
  const error = tried && !ticked ? t("selfPost.terms.required", "Tick the box to continue.") : null;

  return (
    <form onSubmit={submit} noValidate className="rounded-2xl border border-border bg-card p-6 shadow-surface md:p-8" aria-labelledby="sp-terms-title" data-self-post-terms="">
      <div aria-hidden="true" className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl border border-primary/25 bg-primary-tint text-primary"><ShieldCheck className="h-5 w-5" /></div>
      <h2 id="sp-terms-title" className="text-xl font-semibold tracking-tight text-foreground">{t("selfPost.terms.title", "Before your first post")}</h2>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
        <li>{t("selfPost.terms.real", "The job or project is real, open, and yours (or your client's) to fill, and the text is true.")}</li>
        <li>{t("selfPost.terms.pay", "The pay range or budget is the one you expect to pay.")}</li>
        <li>{t("selfPost.terms.noFees", "Applicants are never asked for a fee, a purchase, a deposit or an investment.")}</li>
        <li>{t("selfPost.terms.lawful", "The work and the post are lawful where the work is done, with no discrimination.")}</li>
        <li>{t("selfPost.terms.display", "We may show, index and share your post, and refuse or remove posts that break these rules, with the reason.")}</li>
      </ul>
      <div className="mt-5 space-y-1.5">
        <label className="flex items-start gap-3 text-sm text-foreground">
          <input ref={boxRef} id="sp-terms-box" type="checkbox" checked={ticked} onChange={(e) => setTicked(e.target.checked)}
            aria-invalid={error ? true : undefined} aria-describedby={error ? "sp-terms-error" : undefined} className="mt-0.5 h-4 w-4 accent-primary" />
          <span>
            {t("selfPost.terms.agree", "I agree to the poster terms.")}{" "}
            <Link to={SELF_POST_TERMS_PATH} className="text-primary underline underline-offset-2">{t("selfPost.terms.read", "Read the terms")}</Link>
          </span>
        </label>
        {error ? <p id="sp-terms-error" className="text-sm text-destructive">{error}</p> : null}
      </div>
      {problem ? <p role="alert" className="mt-3 text-sm text-destructive">{problem}</p> : null}
      <Button type="submit" className="mt-5" disabled={busy}>
        {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
        {t("selfPost.terms.continue", "Continue")}
      </Button>
    </form>
  );
}

/** "Jane D." from what was typed: first word, then the last word's initial. */
export function publicName(raw: string): string {
  const words = raw.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  if (words.length === 1) return words[0];
  return `${words[0]} ${words[words.length - 1][0].toUpperCase()}.`;
}

const CODE = /^\d{6}$/;

export function IndividualSetup({ onDone, onCancel }: { onDone: (i: IndividualIdentity) => void; onCancel?: () => void }) {
  const { t, i18n } = useTranslation();
  const refusalText = useRefusalText();
  const [name, setName] = useState("");
  const [profile, setProfile] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const codeRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (sentTo) codeRef.current?.focus(); }, [sentTo]);

  const shown = publicName(name);
  const nameError = tried && shown.length < 2 ? t("selfPost.individual.nameRequired", "Enter your first and last name.") : null;
  const profileError = tried && profile.trim() && !/^https:\/\/[^\s/]+\.[^\s]+$/i.test(profile.trim()) ? t("selfPost.individual.profileInvalid", "Use a full https:// link, or leave it empty.") : null;

  const request = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    setProblem(null);
    if (shown.length < 2 || profileError) { document.getElementById(shown.length < 2 ? "sp-ind-name" : "sp-ind-profile")?.focus(); return; }
    setBusy(true);
    const r = await selfPost("verify-request", { purpose: "individual", displayName: shown, ...(profile.trim() ? { profileUrl: profile.trim() } : {}), locale: i18n.language || "en" });
    setBusy(false);
    if (r.ok && "emailMasked" in r.data) setSentTo(r.data.emailMasked);
    else setProblem(r.ok ? t("selfPost.errors.generic", "That didn't work. Try again in a minute.") : refusalText(r));
  };
  const confirm = async (e: FormEvent) => {
    e.preventDefault();
    setProblem(null);
    if (!CODE.test(code)) { setProblem(t("selfPost.verify.codeInvalid", "Enter the 6 digits from the email.")); codeRef.current?.focus(); return; }
    setBusy(true);
    const r = await selfPost("verify-confirm", { purpose: "individual", code });
    setBusy(false);
    if (r.ok && "individual" in r.data) onDone(r.data.individual);
    else { setProblem(r.ok ? t("selfPost.errors.generic", "That didn't work. Try again in a minute.") : refusalText(r)); codeRef.current?.focus(); }
  };

  if (sentTo) {
    return (
      <form onSubmit={confirm} noValidate className="space-y-4" data-individual-step="code">
        <p role="status" className="text-sm text-muted-foreground">{t("selfPost.individual.codeSent", "We sent a 6-digit code to {{email}}, the address on your account.", { email: sentTo })}</p>
        <Field id="sp-ind-code" label={t("selfPost.verify.codeLabel", "6-digit code")} required>
          {(a) => <Input ref={codeRef} {...a} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} className="max-w-[12rem] font-mono tracking-[0.3em]" />}
        </Field>
        {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
        <Button type="submit" disabled={busy}>{busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}{t("selfPost.verify.confirm", "Confirm")}</Button>
      </form>
    );
  }

  return (
    <form onSubmit={request} noValidate className="space-y-5" data-individual-step="name" aria-label={t("selfPost.individual.formLabel", "Post as an individual")}>
      <div className="flex items-start gap-3 rounded-xl border border-border bg-muted p-3 text-sm text-muted-foreground">
        <UserRound aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-foreground" />
        <p>{t("selfPost.individual.rules", "Individuals can post projects, not roles. Your projects are labeled Individual, you can have 2 live at a time and post 4 a month, and your first 2 are checked by a person before they go live.")}</p>
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        <Field id="sp-ind-name" label={t("selfPost.individual.nameLabel", "Your name")} error={nameError} required
          hint={shown ? t("selfPost.individual.nameShown", "Shown on your projects as {{name}}", { name: shown }) : t("selfPost.individual.nameHint", "Only your first name and last initial are shown.")}>
          {(a) => <Input {...a} autoComplete="name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field id="sp-ind-profile" label={t("selfPost.individual.profileLabel", "Profile link")} optionalLabel error={profileError}
          hint={t("selfPost.individual.profileHint", "Your LinkedIn, GitHub or own site. Shown on your projects, not verified.")}>
          {(a) => <Input {...a} type="url" inputMode="url" value={profile} onChange={(e) => setProfile(e.target.value)} placeholder="https://" />}
        </Field>
      </div>
      {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>{busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}{t("selfPost.individual.send", "Email me a code")}</Button>
        {onCancel ? <Button type="button" variant="ghost" onClick={onCancel}>{t("selfPost.cancel", "Cancel")}</Button> : null}
      </div>
    </form>
  );
}
