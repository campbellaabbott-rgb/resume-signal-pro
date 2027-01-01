/**
 * ADDRESSES THAT PROVE NO EMPLOYER (self-post R2; design §2.2, review H5, L4).
 *
 *   FREE_MAIL     webmail anyone can open: refused for a work address
 *                 ("Use the address you have at the employer's own domain"),
 *                 allowed for an individual's own account (projects only).
 *   DISPOSABLE    throwaway inboxes: refused everywhere. This is a bundled
 *                 starter list of the common services; the public CC0
 *                 disposable-email-domains list (~4k entries) is the planned
 *                 widening (r2.md, owner step), and the owner's
 *                 self_post_rules email/domain rows add to it live.
 *   SHARED_MAIL   domains whose mailboxes are handed to students, alumni or an
 *                 ISP's customers: not refused, but every post is reviewed (T6).
 *
 * Matching is by registrable domain, plus country variants of the big
 * families (yahoo.*, outlook.*, hotmail.*, gmx.*, yandex.*, …) by label.
 */

const FREE_EXACT = [
  // company-claim's 15
  "gmail.com", "googlemail.com", "yahoo.com", "outlook.com", "hotmail.com", "live.com", "aol.com", "icloud.com",
  "me.com", "proton.me", "protonmail.com", "gmx.com", "mail.com", "yandex.com", "zoho.com",
  // the wider webmail world
  "mac.com", "msn.com", "passport.com", "windowslive.com", "ymail.com", "rocketmail.com", "aim.com", "pm.me",
  "protonmail.ch", "tutanota.com", "tutanota.de", "tutamail.com", "tuta.io", "tuta.com", "keemail.me", "fastmail.com",
  "fastmail.fm", "fastmail.net", "hey.com", "zohomail.com", "zohomail.in", "zoho.in", "web.de", "t-online.de",
  "freenet.de", "mail.ru", "inbox.ru", "list.ru", "bk.ru", "rambler.ru", "ya.ru", "qq.com", "foxmail.com", "163.com",
  "126.com", "yeah.net", "sina.com", "sina.cn", "sohu.com", "aliyun.com", "139.com", "naver.com", "daum.net",
  "hanmail.net", "kakao.com", "nate.com", "rediffmail.com", "indiatimes.com", "laposte.net", "free.fr", "sfr.fr",
  "wanadoo.fr", "libero.it", "virgilio.it", "tiscali.it", "alice.it", "wp.pl", "o2.pl", "interia.pl", "onet.pl",
  "seznam.cz", "email.cz", "centrum.cz", "abv.bg", "mail.bg", "ukr.net", "i.ua", "bigpond.com", "optusnet.com.au",
  "xtra.co.nz", "shaw.ca", "rogers.com", "sympatico.ca", "comcast.net", "verizon.net", "att.net", "sbcglobal.net",
  "bellsouth.net", "cox.net", "charter.net", "earthlink.net", "juno.com", "netzero.net", "btinternet.com",
  "sky.com", "talktalk.net", "virginmedia.com", "blueyonder.co.uk", "ntlworld.com", "orange.fr", "orange.net",
  "terra.com.br", "uol.com.br", "bol.com.br", "ig.com.br", "yandex.ru", "yandex.ua", "yandex.kz", "yandex.by",
  "mail.ee", "inbox.lv", "posteo.de", "posteo.net", "mailbox.org", "runbox.com", "disroot.org", "riseup.net",
  "cock.li", "gmx.de", "gmx.net", "gmx.at", "gmx.ch", "gmx.us", "email.com", "usa.com", "post.com", "consultant.com",
  "engineer.com", "myself.com", "europe.com", "asia.com", "inbox.com", "lycos.com", "excite.com", "hushmail.com",
  "hush.com", "lavabit.com", "startmail.com", "skiff.com", "duck.com", "mailfence.com", "ctemplar.com",
  "outlook.in", "hotmail.in", "yahoo.in", "yahoo.co.in", "yahoo.co.uk", "yahoo.co.jp", "yahoo.com.au", "yahoo.ca",
  "yahoo.com.br", "yahoo.com.ph", "yahoo.com.sg", "yahoo.fr", "yahoo.de", "yahoo.es", "yahoo.it",
];

/** Families whose country variants are all free mail (outlook.co.uk, hotmail.fr, yahoo.com.mx, gmx.es …). */
const FREE_FAMILIES = new Set(["gmail", "googlemail", "yahoo", "ymail", "outlook", "hotmail", "live", "msn", "aol", "gmx", "yandex", "icloud", "protonmail", "proton", "zoho", "rediffmail", "libero", "naver", "mail"]);

export const FREE_MAIL: ReadonlySet<string> = new Set(FREE_EXACT);

/** A starter list of throwaway inbox services (the CC0 list is the planned widening). */
export const DISPOSABLE: ReadonlySet<string> = new Set([
  "mailinator.com", "mailinator.net", "mailinator2.com", "guerrillamail.com", "guerrillamail.net", "guerrillamail.org",
  "guerrillamail.biz", "guerrillamail.de", "guerrillamailblock.com", "sharklasers.com", "grr.la", "pokemail.net",
  "spam4.me", "10minutemail.com", "10minutemail.net", "10minutemail.co.uk", "10minmail.com", "20minutemail.com",
  "temp-mail.org", "temp-mail.io", "tempmail.com", "tempmail.net", "tempmail.dev", "tempmailo.com", "tempmail.plus",
  "tempr.email", "tempail.com", "tmpmail.org", "tmpmail.net", "tmpeml.com", "throwawaymail.com", "trashmail.com",
  "trashmail.net", "trashmail.de", "trashmail.me", "trash-mail.com", "yopmail.com", "yopmail.net", "yopmail.fr",
  "cool.fr.nf", "jetable.fr.nf", "nospam.ze.tc", "nomail.xl.cx", "mega.zik.dj", "speed.1s.fr", "courriel.fr.nf",
  "moncourrier.fr.nf", "monemail.fr.nf", "monmail.fr.nf", "maildrop.cc", "mailnesia.com", "mailcatch.com",
  "getnada.com", "nada.email", "dispostable.com", "fakeinbox.com", "fakemail.net", "emailondeck.com", "mohmal.com",
  "mintemail.com", "mytemp.email", "spambox.us", "spamgourmet.com", "spamex.com", "mailexpire.com", "incognitomail.org",
  "anonbox.net", "anonymbox.com", "burnermail.io", "33mail.com", "harakirimail.com", "mail-temp.com", "mailpoof.com",
  "moakt.com", "emailfake.com", "fake-mail.net", "1secmail.com", "1secmail.net", "1secmail.org", "esiix.com",
  "wwjmp.com", "xojxe.com", "yoggm.com", "kzccv.com", "qiott.com", "vjuum.com", "laafd.com", "txcct.com",
  "dropmail.me", "10mail.org", "emltmp.com", "spymail.one", "minuteinbox.com", "inboxkitten.com", "mailsac.com",
  "tempinbox.com", "tempinbox.co.uk", "discard.email", "discardmail.com", "discardmail.de", "spamherelots.com",
  "wegwerfmail.de", "wegwerfmail.net", "wegwerfmail.org", "einrot.com", "byom.de", "trbvm.com", "mvrht.com",
  "linshiyouxiang.net", "bccto.me", "chacuo.net", "027168.com", "nwytg.net", "ezztt.com", "mailto.plus", "fexpost.com",
  "fexbox.org", "rover.info", "inpwa.com", "mailbox.in.ua", "luxusmail.org", "tempmailaddress.com", "emailtemporanea.com",
  "correotemporal.org", "crazymailing.com", "deadaddress.com", "despam.it", "e4ward.com", "filzmail.com", "gishpuppy.com",
  "jetable.org", "kasmail.com", "mailnull.com", "meltmail.com", "mt2015.com", "nowmymail.com", "objectmail.com",
  "proxymail.eu", "rcpt.at", "safetymail.info", "sneakemail.com", "sofort-mail.de", "spambog.com", "spamfree24.org",
  "tempemail.net", "tempomail.fr", "thankyou2010.com", "trash2009.com", "trashymail.com", "twinmail.de", "veryrealemail.com",
  "wh4f.org", "zippymail.info", "mailforspam.com", "spam.la", "binkmail.com", "bobmail.info", "chammy.info",
  "devnullmail.com", "letthemeatspam.com", "mailin8r.com", "mailinater.com", "notmailinator.com", "reallymymail.com",
  "safetypost.de", "sogetthis.com", "spamhereplease.com", "streetwisemail.com", "suremail.info", "thisisnotmyrealemail.com",
  "tradermail.info", "veryrealmail.com", "zehnminutenmail.de", "owlymail.com", "maildim.com", "inboxbear.com",
]);

/** Shared mailboxes: schools, alumni, ISP customers (T6: every post reviewed). */
const SHARED_EXACT = new Set([
  "comcast.net", "btinternet.com", "orange.fr", "t-online.de", "libero.it", "wp.pl", "seznam.cz", "verizon.net",
  "att.net", "sbcglobal.net", "cox.net", "charter.net", "bigpond.com", "shaw.ca", "rogers.com", "sky.com", "virginmedia.com",
]);

/** The label just before the public suffix ("outlook" for outlook.co.uk). */
function familyLabel(registrable: string): string {
  return registrable.split(".")[0] ?? "";
}

export function isFreeMail(registrable: string): boolean {
  const d = registrable.toLowerCase();
  if (FREE_MAIL.has(d)) return true;
  const fam = familyLabel(d);
  // A family name followed by only a (country) suffix: yahoo.com.mx, outlook.de, gmx.es.
  return (FREE_FAMILIES.has(fam) && fam !== "mail") || /^mail\.(com|ru|ee|bg)$/.test(d);
}

export function isDisposable(registrable: string): boolean {
  return DISPOSABLE.has(registrable.toLowerCase());
}

/** T6: a school (.edu, .ac.*, k12), alumni/student mail, or an ISP's customer mailbox. `host` is the full mail host. */
export function isSharedMailbox(registrable: string, host: string = registrable): boolean {
  const d = registrable.toLowerCase();
  const h = host.toLowerCase();
  if (SHARED_EXACT.has(d)) return true;
  if (/^yandex\./.test(d)) return true;
  if (/(^|\.)edu(\.[a-z]{2})?$/.test(d) || /\.ac\.[a-z]{2}$/.test(d) || /(^|\.)k12\./.test(h) || /\.k12\.[a-z]{2}\.us$/.test(h)) return true;
  if (/(^|\.)(alumni|alum|student|students|stud|old)\./.test(h)) return true;
  return false;
}
