import { type LocalePhrases, ps } from "./types.ts";
import { APPS as A, CRYPTO as C } from "./en.ts";

/** Dutch. */
export const NL: LocalePhrases = {
  locale: "nl",
  rules: {
    M1: ps("M1.nl", [
      ["named-fee", /\b(?:inschrijf|registratie|administratie|bemiddelings|activatie|opleidings|aanmeld|dossier|start|borg|visum|training|cursus|verwerkings)(?:kosten|geld|bijdrage|fee)\b/],
      ["borg", /\b(?:borg|waarborgsom|vooruitbetaling|aanbetaling)\b[^.\n]{0,25}(?:€\s?\d|\d+ ?(?:euro|eur))|\b(?:terugbetaalbare|restitueerbare) (?:borg|kosten|bijdrage)\b/],
      ["starter", /\b(?:startpakket|starterspakket|starterkit)\b/],
      ["pay-first", /\b(?:je moet|u moet|moet je|moet u|dien je|dient u)\b[^.]{0,30}\b(?:betalen|overmaken|storten|voldoen)\b/],
      ["buy-reimburse", /\b(?:koop|kopen|aanschaffen)\b[^.]{0,60}\b(?:terugbetaald|vergoed|verrekend)\b/],
    ]),
    M2: ps("M2.nl", [
      ["account", /\b(?:betalingen|geld|overboekingen|bedragen)\b[^.]{0,40}\b(?:via|op) (?:je|jouw|uw) (?:eigen |prive-?)?(?:rekening|bankrekening)\b/],
      ["forward", /\b(?:doorstorten|doorsturen|overmaken|doorboeken)\b[^.]{0,30}\b(?:bedrag|geld|rest|saldo)\b|\b(?:bedrag|geld|rest|saldo)\b[^.]{0,30}\b(?:doorstorten|doorsturen|doorboeken)\b/],
      ["parcels", /\bpakketten\b[^.]{0,40}\b(?:ontvangen|aannemen|doorsturen|herverpakken|thuis|huisadres|opnieuw)\b|\b(?:ontvang\w*|neem\w*) (?:\S+ ){0,2}pakketten\b/],
      ["giftcards", /\b(?:cadeaukaarten|giftcards|tegoedbonnen)\b/],
    ]),
    M3: ps("M3.nl", [
      ["verb-crypto", new RegExp(String.raw`\b(?:kopen|koop|storten|stort|investeren|investeer|sturen|stuur|opwaarderen|waardeer)\b(?:\s+\S+){0,4}\s+(?:in )?${C}\b|\b${C}\b(?:\s+\S+){0,4}\s+(?:kopen|storten|investeren|opwaarderen)\b`)],
      ["trading", /\b(?:handelsaccount|beleggingsplatform|tradingaccount)\b[^.]{0,30}\b(?:openen|storten|aanmaken)\b/],
    ]),
    M4: ps("M4.nl", [
      ["ids", /\b(?:bsn|burgerservicenummer|paspoort|identiteitskaart|id-?kaart|kopie id|geboortedatum)\b/],
      ["bank", /\b(?:bankgegevens|rekeningnummer|iban|pincode|creditcard|bankpas|inloggegevens)\b/],
    ]),
    M5: ps("M5.nl", [
      ["contact-app", new RegExp(String.raw`\b(?:neem contact op|stuur|app|schrijf|bericht|gesprek|gesprekken|sollicitatiegesprek|chat|solliciteer|reageer)\b(?:\s+\S+){0,6}\s+(?:via|op|met|per)\s+(?:onze |de )?${A}\b`)],
      ["app-number", new RegExp(String.raw`\b${A}\b[^.\n]{0,25}(?:@[a-z0-9_]{3,}|\+?\d[\d\s().-]{6,}\d)`)],
    ]),
    M6: ps("M6.nl", [["mlm", /\b(?:netwerkmarketing|multi-?level|passief inkomen|financiele vrijheid|wees je eigen baas|eigen team opbouwen|onafhankelijke distributeur)\b/]]),
    P5: ps("P5.nl", [["commission", /\b(?:alleen provisie|puur op provisiebasis|provisiebasis|geen vast (?:loon|salaris|basisloon)|onbeperkt verdienen)\b/]]),
    "M7x": ps("M7x.nl", [["adult", /\b(?:escort(?:service|bureau)|webcammodel|camgirl|sugar daddy|erotisch(?:e)? (?:chat|model)|geen vragen gesteld)\b/]]),
    M8wfh: ps("M8.nl", [["wfh", /\b(?:vanuit huis|thuiswerk|thuis werken|online|vanaf je telefoon)\b/]]),
    M8easy: ps("M8.nl", [["easy", /\b(?:geen ervaring|zonder ervaring|makkelijk werk|eenvoudig werk|gegarandeerd inkomen|verdien tot)\b/]]),
    E1: ps("E1.nl", [
      ["age", /\b(?:tussen de \d\d en \d\d jaar|maximaal \d\d jaar|niet ouder dan \d\d|jonger dan \d\d|tot \d\d jaar)\b|\bjong(?:e|) (?:collega|team|mensen|kandidaten|en dynamisch)\b/],
      ["sex", /\balleen (?:vrouwen|mannen|dames|heren)\b/],
      ["native", /\b(?:moedertaal|native speaker)\b/],
      ["photo", /\b(?:met|inclusief) (?:een )?(?:recente )?(?:foto|pasfoto)\b/],
      ["nationality", /\balleen (?:nederlanders|autochtonen)\b|\bgeen buitenlanders\b/],
    ]),
    PJ1: ps("PJ1.nl", [["test", /\b(?:proefopdracht|testopdracht|proefproject|proefdag)\b/]]),
    PJ1x: ps("PJ1x.nl", [["unpaid", /\b(?:onbetaalde|gratis) (?:proefopdracht|testopdracht|proefdag)\b|\b(?:proefopdracht|testopdracht) (?:is |wordt )?(?:onbetaald|niet betaald)\b/]]),
    PJ2: ps("PJ2.nl", [["contest", /\balleen (?:het|de) (?:beste|gekozen) (?:ontwerp|inzending|voorstel)\b[^.]{0,20}\bbetaald\b|\bontwerpwedstrijd\b/]]),
    PJ3: ps("PJ3.nl", [["access", /\b(?:lidmaatschap kopen|credits kopen|toegangskosten|platformkosten)\b/]]),
    PJ4: ps("PJ4.nl", [["crypto-pay", new RegExp(String.raw`\b(?:betaling|betaald|vergoeding)\b[^.]{0,15}\bin (?:${C}|tokens)\b|\bairdrop\b`)]]),
    PJ7: ps("PJ7.nl", [["rent", /\b(?:verhuur|verhuren|uitlenen|verkoop) (?:je|jouw|uw) (?:account|profiel|rekening)\b|\b(?:externe|remote) toegang tot (?:je|uw) (?:computer|pc)\b/]]),
    PJ8: ps("PJ8.nl", [["recharge", /\b(?:account|saldo)\b[^.]{0,20}\b(?:opwaarderen|aanvullen)\b|\bvolgende (?:set|reeks|niveau) (?:ontgrendelen|vrijspelen)\b|\bnegatief saldo\b/]]),
    PJ9: ps("PJ9.nl", [["academic", /\b(?:schrijf|maak|schrijven|maken) (?:mijn|onze) (?:scriptie|thesis|tentamen|examen|opdracht)\b/]]),
    "PJ10x": ps("PJ10x.nl", [["unlawful", /\b(?:malware|keylogger|ransomware) (?:bouwen|schrijven|ontwikkelen)\b|\bcaptcha (?:omzeilen|kraken)\b|\bnep(?:-)?(?:reviews|accounts|recensies)\b/]]),
    "PJ10a": ps("PJ10a.nl", [["ambig", /\b(?:scraping|stem klonen|stemkloon\w*|deepfake)\b/]]),
    PB3: ps("PB3.nl", [["equity", /\balleen (?:aandelen|equity|winstdeling)\b|\bbetaling (?:na|zodra) (?:de )?(?:financiering|lancering)\b|\bvoor je portfolio\b|\bgeen budget\b/]]),
  },
  negation: [/\b(?:nooit|geen (?:kosten|bijdrage|betaling)|gratis|kosteloos|vergoeden wij|wij (?:betalen|vergoeden|verstrekken|regelen)|van de zaak|oplichting|fraude|let op)\b/],
  afterHire: [/\b(?:na (?:indiensttreding|aanname|het aanbod)|bij indiensttreding)\b|\bvan (?:klanten|medewerkers|patienten)\b/],
  duty: [/\bje (?:\w+ ){0,1}\w+t\b|\b(?:taken|werkzaamheden|verantwoordelijkheden|wat ga je doen|wie zoeken wij|wij zoeken|wij bieden|functie-?eisen|ervaring (?:met|in)|vaardigheden|opleveringen|scope|ondersteunen|beheren|ontwikkelen|ontwerpen|voorbereiden|verkopen|rijden|schoonmaken|lesgeven|verzorgen)\b/],
  paidTest: [/\b(?:betaald(?:e)?|vergoed(?:e)?|tegen (?:ons|je) uurtarief)\b/],
  eeo: [/\b(?:ongeacht|gelijke kansen|wij discrimineren niet|m\/v\/x|m\/v)\b/],
  permitted: [/\b(?:met (?:toestemming|instemming)|openbare data|eigen data|detecteren|detectie)\b/],
  onTop: [/\b(?:naast een|bovenop|plus (?:een )?vast|vast salaris|basissalaris)\b/],
};
