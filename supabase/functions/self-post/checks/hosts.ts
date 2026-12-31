/**
 * Host lists for the apply-link rules (design §4 A2-A6). Pure data plus suffix matching.
 * Matching is by whole label: `wa.me` matches `wa.me` and `x.wa.me`, never `notwa.me`.
 * A trailing dot (`wa.me.`) and letter case never change the answer.
 */

/** A2: link shorteners and redirect hiders. */
export const SHORTENER_HOSTS: readonly string[] = [
  "bit.ly", "bitly.com", "tinyurl.com", "t.co", "goo.gl", "rebrand.ly", "cutt.ly", "is.gd", "ow.ly", "buff.ly",
  "shorturl.at", "rb.gy", "tiny.cc", "t.ly", "s.id", "v.gd", "lnkd.in", "bl.ink", "short.io", "shorte.st",
  "adf.ly", "linktr.ee", "lnk.to", "tr.im", "qrco.de", "urlz.fr", "shorturl.asia", "y2u.be", "soo.gd", "clck.ru",
  "u.to", "x.gd", "1url.com", "2u.pw", "chilp.it", "zpr.io", "l.ead.me", "linkin.bio", "beacons.ai", "tap.bio",
  "msha.ke", "taplink.cc", "dub.sh", "kutt.it", "surl.li", "han.gl", "me2.do", "url.kr", "aka.ms", "amzn.to",
  "forms.gle", // a short link too; also a form host (A6)
];

/** A3: chat and messaging apps: an "interview on Telegram" is the textbook job scam. */
export const CHAT_HOSTS: readonly string[] = [
  "wa.me", "whatsapp.com", "whatsapp.net", "chat.whatsapp.com", "api.whatsapp.com", "t.me", "telegram.me", "telegram.org",
  "telegram.dog", "telesco.pe", "signal.me", "signal.group", "signal.org", "discord.gg", "discord.com", "discordapp.com",
  "wechat.com", "weixin.qq.com", "u.wechat.com", "line.me", "lin.ee", "kakao.com", "open.kakao.com", "pf.kakao.com",
  "viber.com", "invite.viber.com", "messenger.com", "m.me", "ig.me", "skype.com", "join.skype.com", "imo.im", "wire.com",
  "threema.id", "kik.me", "snapchat.com", "zalo.me", "botim.me", "session.org",
];

/**
 * A4: applicant-tracking systems an employer's apply link may end on. ATS-ONLY
 * (review H2): no user-content hosts. The tenant (A5) is read by `atsTenant`.
 */
export const ATS_HOSTS: readonly string[] = [
  "greenhouse.io", "lever.co", "ashbyhq.com", "myworkdayjobs.com", "myworkdaysite.com", "workday.com", "smartrecruiters.com",
  "icims.com", "workable.com", "bamboohr.com", "recruitee.com", "teamtailor.com", "personio.de", "personio.com", "breezy.hr",
  "jazzhr.com", "applytojob.com", "jobvite.com", "successfactors.com", "successfactors.eu", "sapsf.com", "sapsf.eu",
  "taleo.net", "oraclecloud.com", "ultipro.com", "ukg.com", "paylocity.com", "paycomonline.net", "adp.com",
  "workforcenow.adp.com", "dayforcehcm.com", "pinpointhq.com", "rippling-ats.com", "ats.rippling.com", "jobs.gem.com",
  "comeet.com", "comeet.co", "homerun.co", "join.com", "dover.com", "wellfound.com", "freshteam.com", "zohorecruit.com",
  "zohorecruit.eu", "zohorecruit.in", "jobdiva.com", "avature.net", "phenompeople.com", "eightfold.ai", "hirebridge.com",
  "trakstar.com", "recruitcrm.io", "manatal.com", "hrmdirect.com", "applicantpro.com", "isolvedhire.com", "clearcompany.com",
  "careers-page.com", "jobscore.com", "hirehive.com", "softgarden.io", "rexx-systems.com", "d.vinci.de", "dvinci-hr.com",
  "onlyfy.jobs", "jobylon.com", "talentlyft.com", "kenjo.io", "factorialhr.com", "occupop.com", "jobadder.com", "livehire.com",
  "pageuppeople.com", "bullhornstaffing.com", "darwinbox.in", "keka.com", "freshworks.com", "teamtailor-cdn.com",
];

/** Hosts where anyone can publish a page: an apply link ending there proves nothing (review H2) → F. */
export const USER_CONTENT_HOSTS: readonly string[] = [
  "notion.site", "notion.so", "github.io", "gitlab.io", "pages.dev", "netlify.app", "vercel.app", "herokuapp.com",
  "web.app", "firebaseapp.com", "wixsite.com", "weebly.com", "squarespace.com", "carrd.co", "webflow.io", "framer.website",
  "blogspot.com", "wordpress.com", "medium.com", "substack.com", "tumblr.com", "sites.google.com", "google.com",
  "docs.google.com", "drive.google.com", "dropbox.com", "onedrive.live.com", "sharepoint.com", "box.com", "linkedin.com",
  "indeed.com", "facebook.com", "fb.com", "instagram.com", "x.com", "twitter.com", "tiktok.com", "youtube.com",
  "force.com", "site.com", "my.site.com", "glitch.me", "replit.app", "repl.co", "canva.site", "my.canva.site", "craft.me",
  "mystrikingly.com", "jimdosite.com", "tilda.ws", "godaddysites.com", "ueniweb.com", "about.me", "linktr.ee",
];

/** A6: form and document hosts used to harvest applicants' data → F. */
export const FORM_HOSTS: readonly string[] = [
  "docs.google.com", "forms.gle", "forms.google.com", "typeform.com", "jotform.com", "jotform.me", "forms.office.com",
  "forms.microsoft.com", "airtable.com", "tally.so", "formstack.com", "wufoo.com", "cognitoforms.com", "surveymonkey.com",
  "zohopublic.com", "123formbuilder.com", "paperform.co", "fillout.com", "formsite.com", "sites.google.com", "wixsite.com",
  "weebly.com", "form.jotform.com", "hsforms.com", "share.hsforms.com", "formspree.io", "getform.io", "kwiksurveys.com",
];

/** Our own host: never the final apply host (R). */
export const OWN_HOSTS: readonly string[] = ["resumebooster.work"];

/** Lower case, no trailing dot(s). */
export function normHost(host: string): string {
  return String(host ?? "").trim().toLowerCase().replace(/\.+$/, "");
}

/** True when `host` is `entry` or a sub-domain of it. */
export function hostIs(host: string, entry: string): boolean {
  const h = normHost(host);
  const e = normHost(entry);
  return h === e || h.endsWith(`.${e}`);
}

export function hostIn(host: string, list: readonly string[]): string | null {
  for (const e of list) if (hostIs(host, e)) return e;
  return null;
}

/** Does `url` (host + path) point at a form host? docs.google.com counts only for /forms. */
export function formHost(host: string, path: string): string | null {
  const h = normHost(host);
  if (hostIs(h, "docs.google.com")) return /^\/forms\b/i.test(path) ? "docs.google.com/forms" : null;
  for (const e of FORM_HOSTS) if (e !== "docs.google.com" && hostIs(h, e)) return e;
  return null;
}

/**
 * A5: the employer slug an ATS URL names (`boards.greenhouse.io/<t>`, `<t>.wd5.myworkdayjobs.com`, `jobs.lever.co/<t>`).
 * null when the URL names none we can read (the rule then does not judge).
 */
export function atsTenant(host: string, path: string): string | null {
  const h = normHost(host);
  const seg = (i: number) => decodeURIComponent(path.split("/").filter(Boolean)[i] ?? "").toLowerCase() || null;
  const sub = (base: string) => {
    const head = h.slice(0, -(base.length + 1));
    const first = head.split(".")[0];
    return first && !["www", "jobs", "careers", "apply", "boards", "job-boards", "app", "api"].includes(first) ? first : null;
  };
  if (hostIs(h, "greenhouse.io")) return /^(boards|job-boards|api)\./.test(h) || h === "greenhouse.io" ? seg(0) === "embed" ? null : seg(0) : sub("greenhouse.io");
  if (hostIs(h, "lever.co")) return h === "jobs.lever.co" || h === "jobs.eu.lever.co" ? seg(0) : sub("lever.co");
  if (hostIs(h, "ashbyhq.com")) return h === "jobs.ashbyhq.com" ? seg(0) : sub("ashbyhq.com");
  if (hostIs(h, "myworkdayjobs.com") || hostIs(h, "myworkdaysite.com")) {
    const t = h.split(".")[0];
    return t && !/^wd\d+$/.test(t) ? t : seg(1);
  }
  if (hostIs(h, "smartrecruiters.com")) return h === "jobs.smartrecruiters.com" || h === "careers.smartrecruiters.com" ? seg(0) : sub("smartrecruiters.com");
  if (hostIs(h, "workable.com")) return h === "apply.workable.com" ? seg(0) : sub("workable.com");
  if (hostIs(h, "icims.com")) { const t = h.split(".")[0]; return t.replace(/^(careers|jobs|uscareers|external|global)-/, "") || null; }
  for (const base of ["bamboohr.com", "recruitee.com", "teamtailor.com", "breezy.hr", "applytojob.com", "jobvite.com", "pinpointhq.com", "homerun.co", "freshteam.com", "zohorecruit.com", "jobscore.com", "hirehive.com", "softgarden.io", "jobylon.com", "talentlyft.com", "occupop.com", "manatal.com", "careers-page.com"]) {
    if (hostIs(h, base)) return h === base || h === `jobs.${base}` || h === `www.${base}` ? (base === "jobvite.com" ? seg(0) : seg(0)) : sub(base);
  }
  if (hostIs(h, "personio.de") || hostIs(h, "personio.com")) return h.split(".")[0] || null;
  if (hostIs(h, "join.com")) return seg(1) ?? seg(0);
  return null;
}
