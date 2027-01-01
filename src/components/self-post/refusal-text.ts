/**
 * One sentence for every way a self-post call can fail, in the reader's
 * language (selfPost.refusals.*). A code the page does not know reads as the
 * plain failure sentence, never as a raw code.
 */
import { useTranslation } from "react-i18next";
import { failureOf, type SelfPostErrorCode, type SelfPostResult } from "@/lib/self-post/api";


export const REFUSAL_DEFAULTS: Readonly<Record<SelfPostErrorCode, string>> = {
  self_post_closed: "Posting isn't open yet.",
  projects_closed: "Project posts aren't open yet. You can post a role now.",
  terms_required: "Accept the poster terms first.",
  free_mail: "Use the address you have at the employer's own domain. Free webmail can't confirm an employer.",
  disposable_mail: "That address is a disposable mailbox. Use a permanent address.",
  vendor_domain: "That address belongs to a hiring-software or hosting company, not the employer. Use the employer's own domain.",
  own_domain: "Resume Booster addresses can't post. Use the employer's own domain.",
  no_mx: "That domain doesn't receive email, so we can't send it a code.",
  psl_private: "Addresses on shared hosting domains can't confirm an employer. Use the employer's own domain.",
  mail_host_not_registrable: "Use an address directly at the employer's domain, like name@company.com rather than name@mail.company.com.",
  bad_email: "Enter a valid email address.",
  code_wrong: "That code doesn't match. Check the latest email and try again.",
  code_expired: "That code has expired. Send a new one.",
  code_tries: "Too many wrong tries for this code. Send a new one.",
  proof_lapsed: "Your work email was confirmed more than 180 days ago. Confirm it again to post or renew.",
  domain_banned: "Posts from this domain are not accepted.",
  poster_suspended: "Posting is paused on this account. Reply to the email we sent you if you think this is a mistake.",
  rate_limited: "Too many tries in a short time. Wait a few minutes and try again.",
  resend_too_soon: "A code was sent a moment ago. Wait a minute before asking for another.",
  individual_role: "Individuals can post projects only. To post a role, confirm a work email at the employer's domain.",
  individual_limit: "Individuals can have 2 live projects and post 4 a month. Close one or wait until next month.",
  live_cap: "This domain has as many live posts as it can have. Close some first.",
  not_in_window: "A post can be renewed from 3 days before it ends until 7 days after.",
  max_renewals: "This post has been renewed twice, the most it can be. Post it again as a new post.",
  not_found: "We couldn't find that post. It may have been removed.",
  bad_request: "Something in the form couldn't be read. Check the fields and try again.",
  eu_not_yet: "Posts for work in the EU or EEA can't be made yet. We are opening there later.",
};

export function useRefusalText(): (r: SelfPostResult<unknown>) => string {
  const { t } = useTranslation();
  return (r) => {
    const f = failureOf(r);
    if (f.kind === "refused") return t(`selfPost.refusals.${f.code}`, REFUSAL_DEFAULTS[f.code]);
    if (f.kind === "closed" || f.kind === "unavailable") return t("selfPost.refusals.self_post_closed", REFUSAL_DEFAULTS.self_post_closed);
    if (f.kind === "signedOut") return t("selfPost.errors.signedOut", "You were signed out. Sign in again to continue.");
    return f.retryable
      ? t("selfPost.errors.retry", "That didn't go through. Try again in a minute.")
      : t("selfPost.errors.generic", "That didn't work. Try again in a minute.");
  };
}
