/**
 * THE POSTER'S MAIL, IN THE NINE SITE LOCALES (self-post R2; design §2.2.4,
 * §2.4, review H1).
 *
 * The code mail names the account that asked ("Someone signed in as
 * j***@gmail.com asked to post for acme.com") and carries a 6-digit code ONLY:
 * no link, so a person or a scanner clicking cannot hand a domain to whoever
 * asked. The code is typed into the requester's own signed-in session.
 *
 * Nothing here is written by the caller except the values passed in, and every
 * value is escaped (HTML) or clipped to one line (subject). The post title in a
 * status mail is the poster's own text, mailed to the poster's own proven
 * address only.
 */

export const MAIL_LOCALES = ["en", "en-GB", "es", "hi", "tl", "de", "fr", "nl", "pt"] as const;
export type MailLocale = (typeof MAIL_LOCALES)[number];

export function mailLocale(raw: unknown): MailLocale {
  const s = typeof raw === "string" ? raw.trim() : "";
  if ((MAIL_LOCALES as readonly string[]).includes(s)) return s as MailLocale;
  const base = s.slice(0, 2).toLowerCase();
  if (s.toLowerCase() === "en-gb") return "en-GB";
  return ((MAIL_LOCALES as readonly string[]).includes(base) ? base : "en") as MailLocale;
}

interface Copy {
  codeSubject: string;
  codeIntro: string; // {who} {target}
  codeLine: string; // {minutes}
  codeIgnore: string;
  indSubject: string;
  indIntro: string; // {who}
  liveSubject: string; // {title}
  liveBody: string; // {title} {date}
  waitSubject: string; // {title}
  waitBody: string; // {title}
}

const EN: Copy = {
  codeSubject: "Your Resume Booster posting code",
  codeIntro: "Someone signed in to Resume Booster as {who} asked to post jobs and projects for {target}.",
  codeLine: "Your code is below. It works for {minutes} minutes, once.",
  codeIgnore: "If that was not you, ignore this mail: nothing happens without the code.",
  indSubject: "Your Resume Booster code",
  indIntro: "Someone signed in to Resume Booster as {who} asked to post projects as an individual.",
  liveSubject: "Your post is live: {title}",
  liveBody: "\"{title}\" is live on Resume Booster until {date}. You can edit, renew or close it from your dashboard.",
  waitSubject: "Waiting for a quick review: {title}",
  waitBody: "\"{title}\" is waiting for a quick review by a person, usually within a day. We will mail you when it is decided.",
};

const COPY: Record<MailLocale, Copy> = {
  en: EN,
  "en-GB": EN,
  es: {
    codeSubject: "Tu código de publicación de Resume Booster",
    codeIntro: "Alguien que inició sesión en Resume Booster como {who} pidió publicar empleos y proyectos para {target}.",
    codeLine: "Tu código está abajo. Funciona durante {minutes} minutos, una sola vez.",
    codeIgnore: "Si no fuiste tú, ignora este correo: sin el código no pasa nada.",
    indSubject: "Tu código de Resume Booster",
    indIntro: "Alguien que inició sesión en Resume Booster como {who} pidió publicar proyectos como particular.",
    liveSubject: "Tu publicación está activa: {title}",
    liveBody: "\"{title}\" está activa en Resume Booster hasta el {date}. Puedes editarla, renovarla o cerrarla desde tu panel.",
    waitSubject: "Pendiente de una revisión rápida: {title}",
    waitBody: "\"{title}\" espera una revisión rápida de una persona, normalmente en menos de un día. Te escribiremos cuando se decida.",
  },
  hi: {
    codeSubject: "आपका Resume Booster पोस्टिंग कोड",
    codeIntro: "किसी ने Resume Booster में {who} के रूप में साइन इन करके {target} के लिए नौकरियाँ और प्रोजेक्ट पोस्ट करने को कहा।",
    codeLine: "आपका कोड नीचे है। यह {minutes} मिनट तक, एक बार काम करता है।",
    codeIgnore: "अगर यह आप नहीं थे, तो इस मेल को अनदेखा करें: कोड के बिना कुछ नहीं होता।",
    indSubject: "आपका Resume Booster कोड",
    indIntro: "किसी ने Resume Booster में {who} के रूप में साइन इन करके व्यक्तिगत रूप से प्रोजेक्ट पोस्ट करने को कहा।",
    liveSubject: "आपकी पोस्ट लाइव है: {title}",
    liveBody: "\"{title}\" Resume Booster पर {date} तक लाइव है। आप इसे अपने डैशबोर्ड से बदल, नवीनीकृत या बंद कर सकते हैं।",
    waitSubject: "एक छोटी समीक्षा की प्रतीक्षा: {title}",
    waitBody: "\"{title}\" एक व्यक्ति की छोटी समीक्षा की प्रतीक्षा में है, आम तौर पर एक दिन के भीतर। फ़ैसला होने पर हम आपको मेल करेंगे।",
  },
  tl: {
    codeSubject: "Ang iyong Resume Booster posting code",
    codeIntro: "May naka-sign in sa Resume Booster bilang {who} na humiling na mag-post ng mga trabaho at proyekto para sa {target}.",
    codeLine: "Nasa ibaba ang iyong code. Gumagana ito nang {minutes} minuto, isang beses lang.",
    codeIgnore: "Kung hindi ikaw iyon, huwag pansinin ang mail na ito: walang mangyayari kung wala ang code.",
    indSubject: "Ang iyong Resume Booster code",
    indIntro: "May naka-sign in sa Resume Booster bilang {who} na humiling na mag-post ng mga proyekto bilang indibidwal.",
    liveSubject: "Live na ang iyong post: {title}",
    liveBody: "Live ang \"{title}\" sa Resume Booster hanggang {date}. Maaari mo itong i-edit, i-renew o isara mula sa iyong dashboard.",
    waitSubject: "Naghihintay ng mabilis na review: {title}",
    waitBody: "Naghihintay ang \"{title}\" ng mabilis na review ng isang tao, kadalasan sa loob ng isang araw. Magme-mail kami kapag napagpasyahan na.",
  },
  de: {
    codeSubject: "Ihr Resume-Booster-Code zum Veröffentlichen",
    codeIntro: "Jemand, der bei Resume Booster als {who} angemeldet ist, möchte Stellen und Projekte für {target} veröffentlichen.",
    codeLine: "Ihr Code steht unten. Er gilt {minutes} Minuten lang und nur einmal.",
    codeIgnore: "Wenn Sie das nicht waren, ignorieren Sie diese Mail: Ohne den Code passiert nichts.",
    indSubject: "Ihr Resume-Booster-Code",
    indIntro: "Jemand, der bei Resume Booster als {who} angemeldet ist, möchte als Privatperson Projekte veröffentlichen.",
    liveSubject: "Ihr Beitrag ist online: {title}",
    liveBody: "„{title}“ ist auf Resume Booster bis zum {date} online. Sie können ihn in Ihrem Dashboard bearbeiten, verlängern oder schließen.",
    waitSubject: "Wartet auf eine kurze Prüfung: {title}",
    waitBody: "„{title}“ wartet auf eine kurze Prüfung durch einen Menschen, meist innerhalb eines Tages. Wir schreiben Ihnen, sobald entschieden ist.",
  },
  fr: {
    codeSubject: "Votre code de publication Resume Booster",
    codeIntro: "Une personne connectée à Resume Booster en tant que {who} a demandé à publier des offres et des projets pour {target}.",
    codeLine: "Votre code figure ci-dessous. Il est valable {minutes} minutes, une seule fois.",
    codeIgnore: "Si ce n'était pas vous, ignorez ce message : rien ne se passe sans le code.",
    indSubject: "Votre code Resume Booster",
    indIntro: "Une personne connectée à Resume Booster en tant que {who} a demandé à publier des projets à titre individuel.",
    liveSubject: "Votre annonce est en ligne : {title}",
    liveBody: "« {title} » est en ligne sur Resume Booster jusqu'au {date}. Vous pouvez la modifier, la renouveler ou la fermer depuis votre tableau de bord.",
    waitSubject: "En attente d'une vérification rapide : {title}",
    waitBody: "« {title} » attend une vérification rapide par une personne, en général sous un jour. Nous vous écrirons dès qu'une décision sera prise.",
  },
  nl: {
    codeSubject: "Je Resume Booster-code om te plaatsen",
    codeIntro: "Iemand die bij Resume Booster is ingelogd als {who} vroeg om vacatures en projecten te plaatsen voor {target}.",
    codeLine: "Je code staat hieronder. Hij werkt {minutes} minuten, één keer.",
    codeIgnore: "Was jij dit niet? Negeer deze mail: zonder de code gebeurt er niets.",
    indSubject: "Je Resume Booster-code",
    indIntro: "Iemand die bij Resume Booster is ingelogd als {who} vroeg om als particulier projecten te plaatsen.",
    liveSubject: "Je bericht staat online: {title}",
    liveBody: "\"{title}\" staat op Resume Booster tot {date}. Je kunt het bewerken, verlengen of sluiten vanuit je dashboard.",
    waitSubject: "Wacht op een korte controle: {title}",
    waitBody: "\"{title}\" wacht op een korte controle door een mens, meestal binnen een dag. We mailen je zodra er een besluit is.",
  },
  pt: {
    codeSubject: "Seu código de publicação do Resume Booster",
    codeIntro: "Alguém conectado ao Resume Booster como {who} pediu para publicar vagas e projetos para {target}.",
    codeLine: "Seu código está abaixo. Ele vale por {minutes} minutos, uma única vez.",
    codeIgnore: "Se não foi você, ignore este e-mail: nada acontece sem o código.",
    indSubject: "Seu código do Resume Booster",
    indIntro: "Alguém conectado ao Resume Booster como {who} pediu para publicar projetos como pessoa física.",
    liveSubject: "Sua publicação está no ar: {title}",
    liveBody: "\"{title}\" está no ar no Resume Booster até {date}. Você pode editar, renovar ou encerrar pelo seu painel.",
    waitSubject: "Aguardando uma revisão rápida: {title}",
    waitBody: "\"{title}\" aguarda uma revisão rápida por uma pessoa, geralmente em até um dia. Avisaremos por e-mail quando houver uma decisão.",
  },
};

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

/** One line for a subject: no control characters, no line breaks, clipped. */
export function subjectSafe(s: string, max = 110): string {
  return s.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

const fill = (t: string, v: Record<string, string>) => t.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? "");

export interface RenderedMail { subject: string; html: string; text: string }

function frame(paragraphs: string[], code: string | null, footerHtml: string, footerText: string): { html: string; text: string } {
  const html = [
    `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;line-height:1.5;color:#111;max-width:560px">`,
    ...paragraphs.slice(0, code ? 2 : paragraphs.length).map((p) => `<p>${escapeHtml(p)}</p>`),
    code ? `<p style="font-size:28px;font-weight:700;letter-spacing:6px;font-family:ui-monospace,Menlo,monospace">${escapeHtml(code)}</p>` : "",
    ...(code ? paragraphs.slice(2) : []).map((p) => `<p>${escapeHtml(p)}</p>`),
    footerHtml ? `<hr style="border:none;border-top:1px solid #ddd"/><div style="font-size:12px;color:#555">${footerHtml}</div>` : "",
    `</div>`,
  ].join("");
  const text = [...paragraphs.slice(0, code ? 2 : paragraphs.length), ...(code ? [code] : []), ...(code ? paragraphs.slice(2) : []), footerText].filter(Boolean).join("\n\n");
  return { html, text };
}

/** The 6-digit code mail. `who` is the requesting account's address, already masked. */
export function codeMail(loc: MailLocale, v: { who: string; target: string | null; code: string; minutes: number }, footer: { html: string; text: string }): RenderedMail {
  const c = COPY[loc];
  const intro = v.target ? fill(c.codeIntro, { who: v.who, target: v.target }) : fill(c.indIntro, { who: v.who });
  const { html, text } = frame([intro, fill(c.codeLine, { minutes: String(v.minutes) }), c.codeIgnore], v.code, footer.html, footer.text);
  return { subject: subjectSafe(v.target ? c.codeSubject : c.indSubject), html, text };
}

/** "Your post is live" / "Waiting for a quick review". */
export function statusMail(loc: MailLocale, kind: "live" | "waiting", v: { title: string; date?: string }, footer: { html: string; text: string }): RenderedMail {
  const c = COPY[loc];
  const title = subjectSafe(v.title, 90);
  const subject = subjectSafe(fill(kind === "live" ? c.liveSubject : c.waitSubject, { title }));
  const { html, text } = frame([fill(kind === "live" ? c.liveBody : c.waitBody, { title, date: v.date ?? "" })], null, footer.html, footer.text);
  return { subject, html, text };
}
