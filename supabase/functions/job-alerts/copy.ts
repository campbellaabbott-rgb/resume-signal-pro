/**
 * THE CONFIRMATION MAIL OF AN EMAIL-ONLY JOB ALERT, in the language the page
 * was read in (the site's nine). The weekly alert itself is the saved-search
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
  body: (l) => `Confirm, and once a week we'll email you the new openings for <b>${l}</b>, straight from companies' own job boards. No account needed.`,
  button: "Confirm my alert",
  ignore: "Didn't ask for this? Ignore this email and nothing will be sent.",
};

export const CONFIRM_COPY: Record<AlertLanguage, ConfirmCopy> = {
  en: EN,
  "en-GB": EN,
  de: {
    subject: (l) => `Bestätigen Sie Ihren Job-Alarm: ${l}`,
    heading: "Ein Klick, und Ihr Alarm ist aktiv",
    body: (l) => `Bestätigen Sie, und wir senden Ihnen einmal pro Woche die neuen Stellen für <b>${l}</b>, direkt von den Karriereseiten der Unternehmen. Kein Konto nötig.`,
    button: "Alarm bestätigen",
    ignore: "Nicht angefordert? Ignorieren Sie diese E-Mail, dann senden wir nichts.",
  },
  es: {
    subject: (l) => `Confirma tu alerta de empleo: ${l}`,
    heading: "Un clic y tu alerta queda activa",
    body: (l) => `Confirma y cada semana te enviaremos las nuevas ofertas de <b>${l}</b>, directamente de las páginas de empleo de las empresas. Sin necesidad de cuenta.`,
    button: "Confirmar mi alerta",
    ignore: "¿No lo pediste? Ignora este correo y no te enviaremos nada.",
  },
  fr: {
    subject: (l) => `Confirmez votre alerte emploi : ${l}`,
    heading: "Un clic et votre alerte est active",
    body: (l) => `Confirmez, et chaque semaine nous vous enverrons les nouvelles offres pour <b>${l}</b>, directement depuis les sites carrières des entreprises. Aucun compte nécessaire.`,
    button: "Confirmer mon alerte",
    ignore: "Vous n'avez rien demandé ? Ignorez cet e-mail et rien ne sera envoyé.",
  },
  hi: {
    subject: (l) => `अपना जॉब अलर्ट कन्फ़र्म करें: ${l}`,
    heading: "एक क्लिक और आपका अलर्ट चालू",
    body: (l) => `कन्फ़र्म करें, और हम हर हफ़्ते <b>${l}</b> की नई नौकरियाँ आपको ईमेल करेंगे, सीधे कंपनियों के अपने जॉब बोर्ड से। कोई अकाउंट ज़रूरी नहीं।`,
    button: "मेरा अलर्ट कन्फ़र्म करें",
    ignore: "आपने यह नहीं माँगा? इस ईमेल को अनदेखा करें, कुछ नहीं भेजा जाएगा।",
  },
  nl: {
    subject: (l) => `Bevestig je vacature-alert: ${l}`,
    heading: "Eén klik en je alert staat aan",
    body: (l) => `Bevestig, en we mailen je elke week de nieuwe vacatures voor <b>${l}</b>, rechtstreeks van de vacaturesites van bedrijven. Geen account nodig.`,
    button: "Mijn alert bevestigen",
    ignore: "Niet aangevraagd? Negeer deze e-mail, dan sturen we niets.",
  },
  pt: {
    subject: (l) => `Confirme seu alerta de vagas: ${l}`,
    heading: "Um clique e seu alerta está ativo",
    body: (l) => `Confirme e, uma vez por semana, enviaremos as novas vagas de <b>${l}</b>, direto das páginas de carreira das empresas. Sem precisar de conta.`,
    button: "Confirmar meu alerta",
    ignore: "Não pediu isto? Ignore este e-mail e nada será enviado.",
  },
  tl: {
    subject: (l) => `Kumpirmahin ang iyong job alert: ${l}`,
    heading: "Isang click at bukas na ang alert mo",
    body: (l) => `Kumpirmahin, at bawat linggo ay ie-email namin sa iyo ang mga bagong trabaho para sa <b>${l}</b>, mula mismo sa job board ng mga kumpanya. Walang account na kailangan.`,
    button: "Kumpirmahin ang alert ko",
    ignore: "Hindi mo ito hiniling? Huwag pansinin ang email na ito at walang ipapadala.",
  },
};

/**
 * THE WEEKLY ALERT'S WAY INTO AN ACCOUNT (owner, 2026-12-08: "continue with our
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
}

const ACCOUNT_EN: AccountCopy = {
  save: "Save",
  tracker: (a) => `Applying to some of these? ${a("A free account")} keeps what you applied to, where and when.`,
};

export const ACCOUNT_COPY: Record<AlertLanguage, AccountCopy> = {
  en: ACCOUNT_EN,
  "en-GB": ACCOUNT_EN,
  de: { save: "Merken", tracker: (a) => `Bewerben Sie sich auf einige davon? ${a("Ein kostenloses Konto")} hält fest, worauf Sie sich beworben haben, wo und wann.` },
  es: { save: "Guardar", tracker: (a) => `¿Vas a postularte a alguna? ${a("Una cuenta gratuita")} guarda a qué te postulaste, dónde y cuándo.` },
  fr: { save: "Enregistrer", tracker: (a) => `Vous postulez à certaines de ces offres ? ${a("Un compte gratuit")} garde la trace de vos candidatures : où et quand.` },
  hi: { save: "सेव करें", tracker: (a) => `इनमें से किसी पर आवेदन कर रहे हैं? ${a("एक मुफ़्त खाता")} याद रखता है कि आपने कहाँ और कब आवेदन किया।` },
  nl: { save: "Bewaren", tracker: (a) => `Solliciteer je op een paar hiervan? ${a("Een gratis account")} houdt bij waarop je solliciteerde, waar en wanneer.` },
  pt: { save: "Salvar", tracker: (a) => `Vai se candidatar a alguma dessas? ${a("Uma conta gratuita")} guarda onde e quando você se candidatou.` },
  tl: { save: "I-save", tracker: (a) => `Mag-a-apply ka ba sa ilan dito? ${a("Ang libreng account")} ay nagtatala kung saan at kailan ka nag-apply.` },
};
