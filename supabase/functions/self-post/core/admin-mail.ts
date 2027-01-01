/**
 * THE OWNER'S DECISIONS, MAILED TO THE POSTER IN THE NINE SITE LOCALES
 * (self-post R7; design §2.4, §5, §7.3: a statement of reasons).
 *
 * Every decision mail says what happened, the reason (the same reason codes
 * and words the poster's dashboard shows: src/i18n/shards/self-post,
 * selfPost.reasons, held equal by a test), that a person decided, whether the
 * automatic checks had sent it for review, and how to contest it (reply).
 * The owner's optional note is quoted as written. Every value is escaped or
 * clipped by mail-copy.ts's frame; nothing here reads the caller.
 */
import { escapeHtml, type MailLocale, MAIL_LOCALES, type RenderedMail, subjectSafe } from "./mail-copy.ts";

export const DECISION_REASONS = ["misleading_pay", "apply_link", "fees", "personal_data", "discriminatory", "duplicate", "not_real", "prohibited", "not_authorised", "other"] as const;
export type DecisionReason = (typeof DECISION_REASONS)[number];
export const isDecisionReason = (v: unknown): v is DecisionReason => typeof v === "string" && (DECISION_REASONS as readonly string[]).includes(v);

interface DecisionCopy {
  rejectSubject: string;
  rejectBody: string;
  editRejectSubject: string;
  editRejectBody: string;
  renewRejectSubject: string;
  renewRejectBody: string;
  removedSubject: string;
  removedBody: string;
  suspendedSubject: string;
  suspendedBody: string;
  bannedSubject: string;
  bannedBody: string;
  reasonLine: string;
  noteLine: string;
  checksLine: string;
  personLine: string;
  contestLine: string;
  reasons: Record<DecisionReason, string>;
}

const EN: DecisionCopy = {
  rejectSubject: "Not published: {title}",
  rejectBody: "We reviewed \"{title}\" and did not publish it.",
  editRejectSubject: "Your change was not published: {title}",
  editRejectBody: "We reviewed your change to \"{title}\" and did not publish it. The version already on the board stays as it was.",
  renewRejectSubject: "Not renewed: {title}",
  renewRejectBody: "We reviewed the renewal of \"{title}\" and did not renew it.",
  removedSubject: "Removed: {title}",
  removedBody: "We removed \"{title}\" from Resume Booster.",
  suspendedSubject: "Your Resume Booster posting account is on hold",
  suspendedBody: "We have put your posting account on hold. Your live posts are off the board while it is on hold.",
  bannedSubject: "Posting for {domain} has stopped",
  bannedBody: "We stopped posts for {domain} on Resume Booster and took its posts off the board.",
  reasonLine: "Reason: {reason}",
  noteLine: "Note from the reviewer: {note}",
  checksLine: "Our automatic checks sent it to a person for review.",
  personLine: "A person at Resume Booster made this decision.",
  contestLine: "If you think we got it wrong, reply to this email.",
  reasons: {
    misleading_pay: "The pay shown was misleading.",
    apply_link: "The apply link didn't go to the employer or a hiring system.",
    fees: "Applicants were asked to pay something.",
    personal_data: "Applicants were asked for personal data too early.",
    discriminatory: "The post excluded people on protected grounds.",
    duplicate: "The same job is already on the board.",
    not_real: "We couldn't confirm the job is real.",
    prohibited: "This kind of work can't be posted.",
    not_authorised: "The employer told us the post wasn't authorised.",
    other: "Another reason, set out below.",
  },
};

export const DECISION_COPY: Record<MailLocale, DecisionCopy> = {
  en: EN,
  "en-GB": EN,
  es: {
    rejectSubject: "No publicado: {title}",
    rejectBody: "Revisamos \"{title}\" y no lo publicamos.",
    editRejectSubject: "Tu cambio no se publicó: {title}",
    editRejectBody: "Revisamos tu cambio en \"{title}\" y no lo publicamos. La versión que ya está en el tablón sigue igual.",
    renewRejectSubject: "No renovado: {title}",
    renewRejectBody: "Revisamos la renovación de \"{title}\" y no la renovamos.",
    removedSubject: "Retirado: {title}",
    removedBody: "Retiramos \"{title}\" de Resume Booster.",
    suspendedSubject: "Tu cuenta de publicación de Resume Booster está en pausa",
    suspendedBody: "Pusimos en pausa tu cuenta de publicación. Tus publicaciones activas no aparecen en el tablón mientras siga en pausa.",
    bannedSubject: "Se detuvieron las publicaciones de {domain}",
    bannedBody: "Detuvimos las publicaciones de {domain} en Resume Booster y retiramos sus publicaciones del tablón.",
    reasonLine: "Motivo: {reason}",
    noteLine: "Nota de quien revisó: {note}",
    checksLine: "Nuestras comprobaciones automáticas lo enviaron a una persona para revisarlo.",
    personLine: "Una persona de Resume Booster tomó esta decisión.",
    contestLine: "Si crees que nos equivocamos, responde a este correo.",
    reasons: {
      misleading_pay: "El salario indicado era engañoso.",
      apply_link: "El enlace de solicitud no llevaba al empleador ni a un sistema de contratación.",
      fees: "Se pedía a los candidatos que pagaran algo.",
      personal_data: "Se pedían datos personales a los candidatos demasiado pronto.",
      discriminatory: "La publicación excluía a personas por motivos protegidos.",
      duplicate: "El mismo empleo ya está en el tablón.",
      not_real: "No pudimos confirmar que el empleo sea real.",
      prohibited: "Este tipo de trabajo no se puede publicar.",
      not_authorised: "El empleador nos dijo que la publicación no estaba autorizada.",
      other: "Otro motivo, explicado abajo.",
    },
  },
  hi: {
    rejectSubject: "प्रकाशित नहीं हुआ: {title}",
    rejectBody: "हमने \"{title}\" की समीक्षा की और उसे प्रकाशित नहीं किया।",
    editRejectSubject: "आपका बदलाव प्रकाशित नहीं हुआ: {title}",
    editRejectBody: "हमने \"{title}\" में आपके बदलाव की समीक्षा की और उसे प्रकाशित नहीं किया। बोर्ड पर पहले से मौजूद संस्करण वैसा ही रहेगा।",
    renewRejectSubject: "नवीनीकृत नहीं हुआ: {title}",
    renewRejectBody: "हमने \"{title}\" के नवीनीकरण की समीक्षा की और उसे नवीनीकृत नहीं किया।",
    removedSubject: "हटाया गया: {title}",
    removedBody: "हमने \"{title}\" को Resume Booster से हटा दिया है।",
    suspendedSubject: "आपका Resume Booster पोस्टिंग खाता रोका गया है",
    suspendedBody: "हमने आपका पोस्टिंग खाता रोक दिया है। जब तक यह रुका है, आपकी लाइव पोस्ट बोर्ड पर नहीं दिखेंगी।",
    bannedSubject: "{domain} के लिए पोस्टिंग बंद हो गई है",
    bannedBody: "हमने Resume Booster पर {domain} की पोस्टिंग बंद कर दी है और उसकी पोस्ट बोर्ड से हटा दी हैं।",
    reasonLine: "कारण: {reason}",
    noteLine: "समीक्षक की टिप्पणी: {note}",
    checksLine: "हमारी स्वचालित जाँचों ने इसे समीक्षा के लिए एक व्यक्ति के पास भेजा।",
    personLine: "यह फ़ैसला Resume Booster के एक व्यक्ति ने लिया।",
    contestLine: "अगर आपको लगता है कि हमसे गलती हुई है, तो इस ईमेल का जवाब दें।",
    reasons: {
      misleading_pay: "दिखाया गया वेतन भ्रामक था।",
      apply_link: "आवेदन लिंक नियोक्ता या किसी हायरिंग सिस्टम पर नहीं जाता था।",
      fees: "आवेदकों से किसी चीज़ का भुगतान माँगा गया।",
      personal_data: "आवेदकों से बहुत जल्दी व्यक्तिगत जानकारी माँगी गई।",
      discriminatory: "पोस्ट ने संरक्षित आधारों पर लोगों को बाहर रखा।",
      duplicate: "यही नौकरी पहले से बोर्ड पर है।",
      not_real: "हम पुष्टि नहीं कर सके कि नौकरी असली है।",
      prohibited: "इस तरह का काम पोस्ट नहीं किया जा सकता।",
      not_authorised: "नियोक्ता ने हमें बताया कि पोस्ट अधिकृत नहीं थी।",
      other: "कोई और कारण, नीचे बताया गया है।",
    },
  },
  tl: {
    rejectSubject: "Hindi nailathala: {title}",
    rejectBody: "Sinuri namin ang \"{title}\" at hindi namin ito inilathala.",
    editRejectSubject: "Hindi nailathala ang iyong pagbabago: {title}",
    editRejectBody: "Sinuri namin ang iyong pagbabago sa \"{title}\" at hindi namin ito inilathala. Mananatili ang bersyong nasa board na.",
    renewRejectSubject: "Hindi na-renew: {title}",
    renewRejectBody: "Sinuri namin ang pag-renew ng \"{title}\" at hindi namin ito ni-renew.",
    removedSubject: "Inalis: {title}",
    removedBody: "Inalis namin ang \"{title}\" sa Resume Booster.",
    suspendedSubject: "Naka-hold ang iyong posting account sa Resume Booster",
    suspendedBody: "Inilagay namin sa hold ang iyong posting account. Wala sa board ang iyong mga live na post habang naka-hold ito.",
    bannedSubject: "Itinigil na ang pag-post para sa {domain}",
    bannedBody: "Itinigil namin ang mga post para sa {domain} sa Resume Booster at inalis ang mga post nito sa board.",
    reasonLine: "Dahilan: {reason}",
    noteLine: "Tala mula sa nagsuri: {note}",
    checksLine: "Ipinadala ito ng aming mga awtomatikong pagsusuri sa isang tao para suriin.",
    personLine: "Isang tao sa Resume Booster ang nagpasya nito.",
    contestLine: "Kung sa tingin mo ay nagkamali kami, sumagot sa email na ito.",
    reasons: {
      misleading_pay: "Nakaliligaw ang ipinakitang bayad.",
      apply_link: "Hindi papunta sa employer o sa hiring system ang apply link.",
      fees: "Pinagbayad ang mga aplikante ng isang bagay.",
      personal_data: "Masyadong maagang hiningan ng personal na data ang mga aplikante.",
      discriminatory: "Hindi isinama ng post ang ilang tao dahil sa mga protektadong batayan.",
      duplicate: "Nasa board na ang parehong trabaho.",
      not_real: "Hindi namin makumpirma na totoo ang trabaho.",
      prohibited: "Hindi puwedeng i-post ang ganitong uri ng trabaho.",
      not_authorised: "Sinabi sa amin ng employer na hindi awtorisado ang post.",
      other: "Ibang dahilan, nakasaad sa ibaba.",
    },
  },
  de: {
    rejectSubject: "Nicht veröffentlicht: {title}",
    rejectBody: "Wir haben „{title}“ geprüft und nicht veröffentlicht.",
    editRejectSubject: "Ihre Änderung wurde nicht veröffentlicht: {title}",
    editRejectBody: "Wir haben Ihre Änderung an „{title}“ geprüft und nicht veröffentlicht. Die Fassung, die bereits online ist, bleibt unverändert.",
    renewRejectSubject: "Nicht verlängert: {title}",
    renewRejectBody: "Wir haben die Verlängerung von „{title}“ geprüft und nicht verlängert.",
    removedSubject: "Entfernt: {title}",
    removedBody: "Wir haben „{title}“ von Resume Booster entfernt.",
    suspendedSubject: "Ihr Resume-Booster-Konto zum Veröffentlichen ist gesperrt",
    suspendedBody: "Wir haben Ihr Konto zum Veröffentlichen vorläufig gesperrt. Solange es gesperrt ist, sind Ihre Beiträge nicht online.",
    bannedSubject: "Veröffentlichungen für {domain} wurden beendet",
    bannedBody: "Wir haben Veröffentlichungen für {domain} auf Resume Booster beendet und die Beiträge offline genommen.",
    reasonLine: "Grund: {reason}",
    noteLine: "Hinweis der prüfenden Person: {note}",
    checksLine: "Unsere automatischen Prüfungen haben den Beitrag einem Menschen zur Prüfung vorgelegt.",
    personLine: "Diese Entscheidung hat ein Mensch bei Resume Booster getroffen.",
    contestLine: "Wenn Sie meinen, dass wir uns geirrt haben, antworten Sie auf diese E-Mail.",
    reasons: {
      misleading_pay: "Die angegebene Vergütung war irreführend.",
      apply_link: "Der Bewerbungslink führte nicht zum Arbeitgeber oder zu einem Bewerbungssystem.",
      fees: "Von Bewerbenden wurde eine Zahlung verlangt.",
      personal_data: "Bewerbende wurden zu früh nach personenbezogenen Daten gefragt.",
      discriminatory: "Die Anzeige schloss Menschen aus geschützten Gründen aus.",
      duplicate: "Dieselbe Stelle ist bereits auf der Jobbörse.",
      not_real: "Wir konnten nicht bestätigen, dass die Stelle echt ist.",
      prohibited: "Diese Art von Arbeit kann nicht veröffentlicht werden.",
      not_authorised: "Der Arbeitgeber hat uns mitgeteilt, dass die Anzeige nicht genehmigt war.",
      other: "Ein anderer Grund, unten erläutert.",
    },
  },
  fr: {
    rejectSubject: "Non publiée : {title}",
    rejectBody: "Nous avons examiné « {title} » et ne l'avons pas publiée.",
    editRejectSubject: "Votre modification n'a pas été publiée : {title}",
    editRejectBody: "Nous avons examiné votre modification de « {title} » et ne l'avons pas publiée. La version déjà en ligne reste telle quelle.",
    renewRejectSubject: "Non renouvelée : {title}",
    renewRejectBody: "Nous avons examiné le renouvellement de « {title} » et ne l'avons pas renouvelée.",
    removedSubject: "Retirée : {title}",
    removedBody: "Nous avons retiré « {title} » de Resume Booster.",
    suspendedSubject: "Votre compte de publication Resume Booster est suspendu",
    suspendedBody: "Nous avons suspendu votre compte de publication. Vos annonces en ligne sont retirées du tableau tant qu'il est suspendu.",
    bannedSubject: "Les publications pour {domain} sont arrêtées",
    bannedBody: "Nous avons arrêté les publications pour {domain} sur Resume Booster et retiré ses annonces du tableau.",
    reasonLine: "Motif : {reason}",
    noteLine: "Note de la personne qui a examiné : {note}",
    checksLine: "Nos vérifications automatiques l'ont transmise à une personne pour examen.",
    personLine: "Une personne de Resume Booster a pris cette décision.",
    contestLine: "Si vous pensez que nous nous sommes trompés, répondez à cet e-mail.",
    reasons: {
      misleading_pay: "La rémunération affichée était trompeuse.",
      apply_link: "Le lien de candidature ne menait pas à l'employeur ni à un système de recrutement.",
      fees: "Il était demandé aux candidats de payer quelque chose.",
      personal_data: "Des données personnelles étaient demandées aux candidats trop tôt.",
      discriminatory: "L'annonce excluait des personnes pour des motifs protégés.",
      duplicate: "La même offre est déjà sur le tableau.",
      not_real: "Nous n'avons pas pu confirmer que l'offre est réelle.",
      prohibited: "Ce type de travail ne peut pas être publié.",
      not_authorised: "L'employeur nous a indiqué que l'annonce n'était pas autorisée.",
      other: "Une autre raison, précisée ci-dessous.",
    },
  },
  nl: {
    rejectSubject: "Niet geplaatst: {title}",
    rejectBody: "Wij hebben \"{title}\" bekeken en niet geplaatst.",
    editRejectSubject: "Je wijziging is niet geplaatst: {title}",
    editRejectBody: "Wij hebben je wijziging van \"{title}\" bekeken en niet geplaatst. De versie die al online staat, blijft zoals die was.",
    renewRejectSubject: "Niet verlengd: {title}",
    renewRejectBody: "Wij hebben de verlenging van \"{title}\" bekeken en niet verlengd.",
    removedSubject: "Verwijderd: {title}",
    removedBody: "Wij hebben \"{title}\" van Resume Booster verwijderd.",
    suspendedSubject: "Je Resume Booster-account voor plaatsen staat stil",
    suspendedBody: "Wij hebben je account voor plaatsen stilgezet. Zolang dat zo is, staan je berichten niet online.",
    bannedSubject: "Plaatsen voor {domain} is gestopt",
    bannedBody: "Wij hebben plaatsen voor {domain} op Resume Booster gestopt en de berichten offline gehaald.",
    reasonLine: "Reden: {reason}",
    noteLine: "Opmerking van de beoordelaar: {note}",
    checksLine: "Onze automatische controles stuurden het door naar een mens voor beoordeling.",
    personLine: "Een mens bij Resume Booster heeft dit besluit genomen.",
    contestLine: "Denk je dat wij ons vergist hebben? Beantwoord dan deze e-mail.",
    reasons: {
      misleading_pay: "De getoonde beloning was misleidend.",
      apply_link: "De sollicitatielink ging niet naar de werkgever of een wervingssysteem.",
      fees: "Sollicitanten werd gevraagd iets te betalen.",
      personal_data: "Sollicitanten werd te vroeg om persoonsgegevens gevraagd.",
      discriminatory: "De plaatsing sloot mensen uit op beschermde gronden.",
      duplicate: "Dezelfde vacature staat al op het vacaturebord.",
      not_real: "Wij konden niet bevestigen dat de vacature echt is.",
      prohibited: "Dit soort werk kan niet worden geplaatst.",
      not_authorised: "De werkgever liet ons weten dat de plaatsing niet was goedgekeurd.",
      other: "Een andere reden, hieronder toegelicht.",
    },
  },
  pt: {
    rejectSubject: "Não publicada: {title}",
    rejectBody: "Revisamos \"{title}\" e não a publicamos.",
    editRejectSubject: "Sua alteração não foi publicada: {title}",
    editRejectBody: "Revisamos sua alteração em \"{title}\" e não a publicamos. A versão que já está no quadro continua como estava.",
    renewRejectSubject: "Não renovada: {title}",
    renewRejectBody: "Revisamos a renovação de \"{title}\" e não a renovamos.",
    removedSubject: "Removida: {title}",
    removedBody: "Removemos \"{title}\" do Resume Booster.",
    suspendedSubject: "Sua conta de publicação do Resume Booster está suspensa",
    suspendedBody: "Suspendemos sua conta de publicação. Suas publicações ativas ficam fora do quadro enquanto ela estiver suspensa.",
    bannedSubject: "As publicações de {domain} foram encerradas",
    bannedBody: "Encerramos as publicações de {domain} no Resume Booster e retiramos as publicações do quadro.",
    reasonLine: "Motivo: {reason}",
    noteLine: "Observação de quem revisou: {note}",
    checksLine: "Nossas verificações automáticas a enviaram para uma pessoa revisar.",
    personLine: "Uma pessoa do Resume Booster tomou esta decisão.",
    contestLine: "Se você acha que erramos, responda a este e-mail.",
    reasons: {
      misleading_pay: "A remuneração informada era enganosa.",
      apply_link: "O link de candidatura não levava ao empregador nem a um sistema de recrutamento.",
      fees: "Os candidatos eram cobrados por algo.",
      personal_data: "Dados pessoais foram pedidos aos candidatos cedo demais.",
      discriminatory: "A publicação excluía pessoas por motivos protegidos por lei.",
      duplicate: "A mesma vaga já está no quadro.",
      not_real: "Não conseguimos confirmar que a vaga é real.",
      prohibited: "Este tipo de trabalho não pode ser publicado.",
      not_authorised: "O empregador nos disse que a publicação não foi autorizada.",
      other: "Outro motivo, explicado abaixo.",
    },
  },
};

void MAIL_LOCALES;

const fill = (t: string, v: Record<string, string>) => t.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? "");

export type DecisionKind = "reject" | "reject_edit" | "reject_renewal" | "removed" | "suspended" | "banned";

/**
 * One decision mail. `title` is the post's own title (the poster's text, to the
 * poster's own address); `note` is the owner's, quoted; `domain` for a ban.
 */
export function decisionMail(
  loc: MailLocale,
  kind: DecisionKind,
  v: { title?: string; domain?: string; reason?: string | null; note?: string | null; flagged?: boolean },
  footer: { html: string; text: string },
): RenderedMail {
  const c = DECISION_COPY[loc] ?? EN;
  const title = subjectSafe(v.title ?? "", 90);
  const domain = subjectSafe(v.domain ?? "", 120);
  const [subjectT, bodyT] = kind === "reject" ? [c.rejectSubject, c.rejectBody]
    : kind === "reject_edit" ? [c.editRejectSubject, c.editRejectBody]
    : kind === "reject_renewal" ? [c.renewRejectSubject, c.renewRejectBody]
    : kind === "removed" ? [c.removedSubject, c.removedBody]
    : kind === "suspended" ? [c.suspendedSubject, c.suspendedBody]
    : [c.bannedSubject, c.bannedBody];
  const reason = isDecisionReason(v.reason) ? c.reasons[v.reason] : null;
  const note = typeof v.note === "string" && v.note.trim() ? v.note.trim().slice(0, 500) : null;
  const paragraphs = [
    fill(bodyT, { title, domain }),
    ...(reason ? [fill(c.reasonLine, { reason })] : []),
    ...(note ? [fill(c.noteLine, { note })] : []),
    ...(v.flagged ? [c.checksLine] : []),
    c.personLine,
    c.contestLine,
  ];
  const html = [
    `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;line-height:1.5;color:#111;max-width:560px">`,
    ...paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`),
    footer.html ? `<hr style="border:none;border-top:1px solid #ddd"/><div style="font-size:12px;color:#555">${footer.html}</div>` : "",
    `</div>`,
  ].join("");
  const text = [...paragraphs, footer.text].filter(Boolean).join("\n\n");
  return { subject: subjectSafe(fill(subjectT, { title, domain })), html, text };
}
