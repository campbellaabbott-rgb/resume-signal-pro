import { type LocalePhrases, ps } from "./types.ts";
import { APPS as A, CRYPTO as C } from "./en.ts";

/** French (folded: no accents). */
export const FR: LocalePhrases = {
  locale: "fr",
  rules: {
    M1: ps("M1.fr", [
      ["named-fee", /\bfrais (?:d'inscription|de dossier|de formation|d'activation|de traitement|de visa|d'adhesion|de gestion|de reservation|de materiel|d'ouverture|de candidature|de certification|medicaux|administratifs)\b/],
      ["caution", /\b(?:caution|depot de garantie|acompte|avance) (?:remboursable|de \d+|obligatoire)\b|\b(?:caution|acompte)\b[^.\n]{0,20}(?:€\s?\d|\d+ ?(?:euros?|eur))/],
      ["kit", /\bkit (?:de demarrage|de depart|de bienvenue)\b/],
      ["pay-first", /\b(?:vous devez|tu dois|il faut|il est necessaire de)\b[^.]{0,20}\b(?:payer|regler|verser|virer|deposer)\b/],
      ["buy-reimburse", /\b(?:achetez|acheter|achat)\b[^.]{0,60}\brembours\w+\b/],
    ]),
    M2: ps("M2.fr", [
      ["receive-payments", /\b(?:paiements|virements|fonds|argent)\b[^.]{0,40}\b(?:sur|via|par) (?:votre|ton|leur|son) (?:propre )?compte\b/],
      ["forward", /\b(?:transferer|reverser|renvoyer|virer)\b[^.]{0,20}\b(?:le reste|les fonds|l'argent|la difference|le solde|le montant)\b/],
      ["parcels", /\b(?:recevoir|receptionner|reexpedier|reconditionner|reetiqueter)\b[^.]{0,30}\bcolis\b|\bcolis\b[^.]{0,30}\b(?:a domicile|chez vous|reexpedi\w+)\b/],
      ["check", /\bcheque\b[^.]{0,80}\b(?:encaiss|depos)\w+\b/],
      ["gift-cards", /\bcartes? cadeaux?\b|\bcoupons? (?:pcs|transcash|neosurf)\b/],
    ]),
    M3: ps("M3.fr", [
      ["verb-crypto", new RegExp(String.raw`\b(?:acheter|achetez|deposer|deposez|investir|investissez|envoyer|envoyez|recharger|rechargez|verser|alimenter)\b(?:\s+\S+){0,4}\s+(?:en |des )?${C}\b`)],
      ["trading", /\b(?:ouvrir|ouvrez|creer) (?:un )?compte (?:de trading|d'investissement)\b|\bplateforme d'investissement\b/],
    ]),
    M4: ps("M4.fr", [
      ["ids", /\b(?:numero de securite sociale|carte vitale|piece d'identite|carte d'identite|passeport|date de naissance|numero fiscal)\b/],
      ["bank", /\b(?:rib|iban|coordonnees bancaires|numero de carte|carte bancaire|carte de credit|code secret|identifiants bancaires)\b/],
      ["selfie", /\bselfie\b[^.]{0,30}\b(?:piece|carte|passeport)\b/],
    ]),
    M5: ps("M5.fr", [
      ["contact-app", new RegExp(String.raw`\b(?:contactez|contacter|ecrivez|ecrire|envoyez|envoyer|joignez|entretien|entretiens|discutez|postulez|candidatez|message)\b(?:\s+\S+){0,6}\s+(?:sur|via|par|au)\s+(?:notre |le )?${A}\b`)],
      ["app-number", new RegExp(String.raw`\b${A}\b[^.\n]{0,25}(?:@[a-z0-9_]{3,}|\+?\d[\d\s().-]{6,}\d)`)],
    ]),
    M6: ps("M6.fr", [["mlm", /\b(?:marketing de reseau|marketing relationnel|vente multiniveau|multi-?niveau|revenus? passifs?|revenus? residuels?|liberte financiere|soyez votre propre patron|distributeur independant|recrutez (?:vos amis|d'autres))\b/]]),
    P5: ps("P5.fr", [["commission", /\b(?:uniquement a la commission|100 ?% commission|sans (?:salaire )?fixe|remuneration a la commission uniquement|gains illimites)\b/]]),
    "M7x": ps("M7x.fr", [["adult", /\b(?:escortes? (?:de luxe|vip|girls?|independantes?)|modele webcam|camgirl|sugar daddy|contenu (?:pour )?adultes?|sans poser de questions)\b/]]),
    M8wfh: ps("M8.fr", [["wfh", /\b(?:depuis (?:chez vous|la maison|votre telephone)|a domicile|teletravail|en ligne)\b/]]),
    M8easy: ps("M8.fr", [["easy", /\b(?:sans experience|aucune experience|travail (?:facile|simple)|revenus? garantis?|gagnez jusqu'a)\b/]]),
    E1: ps("E1.fr", [
      ["age", /\b(?:moins de|maximum|pas plus de) \d\d ans\b|\bage (?:maximum|entre|limite)\b|\bentre \d\d et \d\d ans\b|\bjeunes? (?:et dynamiques?|diplome\w* (?:uniquement|seulement)|equipe|talents?|femmes?|hommes?)\b/],
      ["sex", /\b(?:uniquement|seulement) (?:des )?(?:femmes|hommes|filles)\b|\b(?:femmes|hommes|filles) (?:uniquement|seulement)\b|\bsexe:? (?:masculin|feminin)\b/],
      ["age2", /\bagee?s? de \d\d a \d\d ans\b|\btaille minimum\b|\bcelibataires?\b(?=[^.]{0,20}(?:de preference|uniquement|exige))/],
      ["native", /\b(?:langue maternelle|locuteur natif|de langue maternelle)\b/],
      ["photo", /\b(?:cv|candidature)\b[^.]{0,20}\bavec photo\b|\bphoto (?:obligatoire|exigee)\b|\b(?:envoyez|joindre|joignez) une photo\b/],
      ["looks", /\b(?:belle presentation|bonne presentation|physique agreable|jolie)\b/],
      ["nationality", /\b(?:pas d'etrang\w+|nationalite francaise (?:exigee|obligatoire))\b/],
    ]),
    PJ1: ps("PJ1.fr", [["test", /\b(?:test technique|exercice test|projet test|tache test|travail d'essai|mission test)\b/]]),
    PJ1x: ps("PJ1x.fr", [["unpaid", /\b(?:test|essai|exercice|mission) (?:non remunere|non paye|gratuit)\b/]]),
    PJ2: ps("PJ2.fr", [["contest", /\bseule (?:la|l') (?:meilleure|proposition retenue)\b[^.]{0,20}\bpayee\b|\bconcours de (?:design|logo)\b|\bpaye(?:e)? si (?:ca|cela) nous plait\b/]]),
    PJ3: ps("PJ3.fr", [["access", /\b(?:acheter des credits|frais d'acces|abonnement (?:obligatoire|payant) pour postuler|frais de plateforme)\b/]]),
    PJ4: ps("PJ4.fr", [["crypto-pay", new RegExp(String.raw`\b(?:paiement|paye|remuneration)\b[^.]{0,15}\ben (?:${C}|tokens|jetons)\b|\bairdrop\b`)]]),
    PJ7: ps("PJ7.fr", [["rent", /\b(?:louez|louer|pretez|preter|vendez) (?:votre|ton) compte\b|\bacces a distance a (?:votre|ton) (?:ordinateur|pc)\b|\b(?:votre|ton) identite pour (?:nous|ouvrir)\b/]]),
    PJ8: ps("PJ8.fr", [["recharge", /\b(?:recharger|rechargez|alimenter) (?:votre|ton) (?:compte|solde)\b|\bdebloquer (?:la serie|le niveau|les taches) suivant\w*\b|\bsolde negatif\b/]]),
    PJ9: ps("PJ9.fr", [["academic", /\b(?:rediger|faire|passer) (?:mon|ma|mes) (?:memoire|these|examen|devoirs?|partiel)\b/]]),
    "PJ10x": ps("PJ10x.fr", [["unlawful", /\b(?:creer|developper) (?:un )?(?:malware|keylogger|cheval de troie|rancongiciel)\b|\bcontourner (?:le )?captcha\b|\bfaux avis\b|\bfaux comptes\b/]]),
    "PJ10a": ps("PJ10a.fr", [["ambig", /\b(?:scraping|cloner (?:la |une )?voix|clonage de voix|deepfake)\b/]]),
    PB3: ps("PB3.fr", [["equity", /\b(?:uniquement|seulement) (?:en )?(?:parts|equity|actions)\b|\bpaye(?:e)? (?:apres|quand nous) (?:la levee|lancerons|leverons)\b|\bpour (?:votre|ton) portfolio\b|\bpas de budget\b/]]),
  },
  negation: [/\b(?:jamais|aucun(?:e)? (?:frais|paiement)|gratuit(?:e|ement)?|pris en charge|nous (?:payons|fournissons|remboursons|prenons en charge)|fourni(?:e|s)? par|arnaque|fraude|mefiez-vous)\b/],
  afterHire: [/\b(?:apres (?:l'embauche|la signature|l'offre)|lors de (?:l'embauche|l'integration))\b|\bdes (?:clients|salaries|patients)\b/],
  duty: [/\bvous \w+ez\b|\b(?:preparation|installation|livraison|depannage|saisie|gestion|accueil|missions|vos missions|responsabilites|profil recherche|nous recherchons|vous serez|vous aurez|taches|experience (?:en|dans)|competences|livrables|perimetre|accompagner|gerer|developper|concevoir|preparer|assurer|vendre|conduire|nettoyer|enseigner|soigner)\b/],
  paidTest: [/\b(?:remunere(?:e)?|paye(?:e)?|facture(?:e)?)\b/],
  eeo: [/\b(?:sans distinction|quel(?:le)?s? que soi(?:en)?t|egalite des chances|nous ne discriminons pas|h\/f|f\/h)\b/],
  permitted: [/\b(?:avec (?:son |leur )?(?:consentement|accord|autorisation)|donnees publiques|nos propres|detecter|detection)\b/],
  onTop: [/\b(?:en plus (?:du|d'un)|en complement|salaire fixe|fixe \+|plus (?:un )?fixe)\b/],
};
