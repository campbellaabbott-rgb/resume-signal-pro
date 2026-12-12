/**
 * THE CONFIRMATION MAIL OF AN EMAIL-ONLY JOB ALERT, in the language the page
 * was read in (the site's nine). The alert itself, on any day new openings match, is the saved-search
 * digest's mail, in its words (../send-search-digest/copy.ts). Every line here
 * is HTML-safe text; a value put into one arrives already escaped. Subjects
 * are plain text. Import-free apart from the shared language rule.
 */
import { checkoutLanguageOf, type CheckoutLanguage } from "../_shared/checkout-policy.ts";

export type AlertLanguage = CheckoutLanguage;

export function alertLanguage(v: unknown): AlertLanguage {
  return checkoutLanguageOf({ language: typeof v === "string" ? v : "" }) ?? "en";
}

export interface ConfirmCopy {
  subject: (label: string) => string;
  heading: string;
  body: (labelHtml: string) => string;
  button: string;
  ignore: string;
}

const EN: ConfirmCopy = {
  subject: (l) => `Confirm your job alert: ${l}`,
  heading: "One click and your alert is on",
  body: (l) => `Confirm, and on any day new openings for <b>${l}</b> appear on companies' own job boards, we'll email them to you. Nothing on days with none. No account needed.`,
  button: "Confirm my alert",
  ignore: "Didn't ask for this? Ignore this email and nothing will be sent.",
};

export const CONFIRM_COPY: Record<AlertLanguage, ConfirmCopy> = {
  en: EN,
  "en-GB": EN,
  de: {
    subject: (l) => `Bestätigen Sie Ihren Job-Alarm: ${l}`,
    heading: "Ein Klick, und Ihr Alarm ist aktiv",
    body: (l) => `Bestätigen Sie, und an jedem Tag, an dem neue Stellen für <b>${l}</b> auf den Karriereseiten der Unternehmen erscheinen, senden wir sie Ihnen. An Tagen ohne neue Stellen nichts. Kein Konto nötig.`,
    button: "Alarm bestätigen",
    ignore: "Nicht angefordert? Ignorieren Sie diese E-Mail, dann senden wir nichts.",
  },
  es: {
    subject: (l) => `Confirma tu alerta de empleo: ${l}`,
    heading: "Un clic y tu alerta queda activa",
    body: (l) => `Confirma y cualquier día en que aparezcan nuevas ofertas de <b>${l}</b> en las páginas de empleo de las empresas, te las enviaremos. Nada los días sin novedades. Sin necesidad de cuenta.`,
    button: "Confirmar mi alerta",
    ignore: "¿No lo pediste? Ignora este correo y no te enviaremos nada.",
  },
  fr: {
    subject: (l) => `Confirmez votre alerte emploi : ${l}`,
    heading: "Un clic et votre alerte est active",
    body: (l) => `Confirmez, et chaque jour où de nouvelles offres pour <b>${l}</b> paraissent sur les sites carrières des entreprises, nous vous les enverrons. Rien les jours sans nouveauté. Aucun compte nécessaire.`,
    button: "Confirmer mon alerte",
    ignore: "Vous n'avez rien demandé ? Ignorez cet e-mail et rien ne sera envoyé.",
  },
  hi: {
    subject: (l) => `अपना जॉब अलर्ट कन्फ़र्म करें: ${l}`,
    heading: "एक क्लिक और आपका अलर्ट चालू",
    body: (l) => `कन्फ़र्म करें, और जिस दिन भी कंपनियों के अपने जॉब बोर्ड पर <b>${l}</b> की नई नौकरियाँ आएँगी, हम उन्हें आपको ईमेल करेंगे। जिस दिन कुछ नया नहीं, उस दिन कुछ नहीं। कोई अकाउंट ज़रूरी नहीं।`,
    button: "मेरा अलर्ट कन्फ़र्म करें",
    ignore: "आपने यह नहीं माँगा? इस ईमेल को अनदेखा करें, कुछ नहीं भेजा जाएगा।",
  },
  nl: {
    subject: (l) => `Bevestig je vacature-alert: ${l}`,
    heading: "Eén klik en je alert staat aan",
    body: (l) => `Bevestig, en op elke dag dat er nieuwe vacatures voor <b>${l}</b> op de vacaturesites van bedrijven verschijnen, mailen we ze je. Niets op dagen zonder nieuwe. Geen account nodig.`,
    button: "Mijn alert bevestigen",
    ignore: "Niet aangevraagd? Negeer deze e-mail, dan sturen we niets.",
  },
  pt: {
    subject: (l) => `Confirme seu alerta de vagas: ${l}`,
    heading: "Um clique e seu alerta está ativo",
    body: (l) => `Confirme e, em qualquer dia em que surgirem novas vagas de <b>${l}</b> nas páginas de carreira das empresas, enviaremos para você. Nada nos dias sem novidades. Sem precisar de conta.`,
    button: "Confirmar meu alerta",
    ignore: "Não pediu isto? Ignore este e-mail e nada será enviado.",
  },
  tl: {
    subject: (l) => `Kumpirmahin ang iyong job alert: ${l}`,
    heading: "Isang click at bukas na ang alert mo",
    body: (l) => `Kumpirmahin, at sa anumang araw na may bagong trabaho para sa <b>${l}</b> sa mismong job board ng mga kumpanya, ie-email namin ito sa iyo. Wala sa mga araw na walang bago. Walang account na kailangan.`,
    button: "Kumpirmahin ang alert ko",
    ignore: "Hindi mo ito hiniling? Huwag pansinin ang email na ito at walang ipapadala.",
  },
};

/**
 * THE ALERT'S WAY INTO AN ACCOUNT (owner, 2026-12-08: "continue with our
 * plg motion"). Each emailed opening gets a Save link beside View: it opens the
 * posting with the board's own save prompt (/jobs?job=…&save=1,
 * SaveFromLinkPrompt), which asks a signed-out reader to sign in first and
 * saves nothing until they choose. One closing line says what the free
 * tracker does, in the words the save prompt already uses, and links to
 * sign-in with the alert's board as the page to come back to. No price, no
 * plan name: the tracker is free.
 */
export interface AccountCopy {
  save: string;
  tracker: (link: (text: string) => string) => string;
  /** One line: another role of their own, or the page for a friend who is looking (2026-12-12). */
  another: (mine: (text: string) => string, friend: (text: string) => string) => string;
  /** The digest's last line, beside its stop link: an alert, not a saved search (no account). */
  stop: (link: (text: string) => string) => string;
}

const ACCOUNT_EN: AccountCopy = {
  save: "Save",
  tracker: (a) => `Applying to some of these? ${a("A free account")} keeps what you applied to, where and when.`,
  another: (m, f) => `${m("Add an alert for another role")}, or ${f("send the free alerts to a friend")} who is looking.`,
  stop: (a) => `You asked for this job alert. ${a("Stop it")}.`,
};

export const ACCOUNT_COPY: Record<AlertLanguage, AccountCopy> = {
  en: ACCOUNT_EN,
  "en-GB": ACCOUNT_EN,
  de: { save: "Merken", tracker: (a) => `Bewerben Sie sich auf einige davon? ${a("Ein kostenloses Konto")} hält fest, worauf Sie sich beworben haben, wo und wann.`, another: (m, f) => `${m("Alarm für eine weitere Stelle hinzufügen")} oder ${f("die kostenlosen Alarme an jemanden weitergeben")}, der sucht.`, stop: (a) => `Sie haben diesen Job-Alarm angefordert. ${a("Beenden")}.` },
  es: { save: "Guardar", tracker: (a) => `¿Vas a postularte a alguna? ${a("Una cuenta gratuita")} guarda a qué te postulaste, dónde y cuándo.`, another: (m, f) => `${m("Añade una alerta para otro puesto")} o ${f("envía las alertas gratis a alguien")} que esté buscando.`, stop: (a) => `Pediste esta alerta de empleo. ${a("Cancelarla")}.` },
  fr: { save: "Enregistrer", tracker: (a) => `Vous postulez à certaines de ces offres ? ${a("Un compte gratuit")} garde la trace de vos candidatures : où et quand.`, another: (m, f) => `${m("Ajoutez une alerte pour un autre poste")}, ou ${f("envoyez les alertes gratuites à un proche")} qui cherche.`, stop: (a) => `Vous avez demandé cette alerte emploi. ${a("L’arrêter")}.` },
  hi: { save: "सेव करें", tracker: (a) => `इनमें से किसी पर आवेदन कर रहे हैं? ${a("एक मुफ़्त खाता")} याद रखता है कि आपने कहाँ और कब आवेदन किया।`, another: (m, f) => `${m("किसी और भूमिका के लिए अलर्ट जोड़ें")}, या ${f("मुफ़्त अलर्ट किसी दोस्त को भेजें")} जो नौकरी ढूँढ रहा है।`, stop: (a) => `आपने यह जॉब अलर्ट मांगा था। ${a("इसे बंद करें")}।` },
  nl: { save: "Bewaren", tracker: (a) => `Solliciteer je op een paar hiervan? ${a("Een gratis account")} houdt bij waarop je solliciteerde, waar en wanneer.`, another: (m, f) => `${m("Voeg een alert toe voor een andere functie")}, of ${f("stuur de gratis alerts naar iemand")} die zoekt.`, stop: (a) => `Je hebt deze vacature-alert aangevraagd. ${a("Stoppen")}.` },
  pt: { save: "Salvar", tracker: (a) => `Vai se candidatar a alguma dessas? ${a("Uma conta gratuita")} guarda onde e quando você se candidatou.`, another: (m, f) => `${m("Adicione um alerta para outra vaga")} ou ${f("envie os alertas grátis para alguém")} que esteja procurando.`, stop: (a) => `Você pediu este alerta de vagas. ${a("Parar")}.` },
  tl: { save: "I-save", tracker: (a) => `Mag-a-apply ka ba sa ilan dito? ${a("Ang libreng account")} ay nagtatala kung saan at kailan ka nag-apply.`, another: (m, f) => `${m("Magdagdag ng alert para sa ibang trabaho")}, o ${f("ipadala ang libreng alert sa kaibigan")} na naghahanap.`, stop: (a) => `Hiniling mo ang job alert na ito. ${a("Ihinto ito")}.` },
};
