import { type LocalePhrases, ps } from "./types.ts";
import { APPS as A, CRYPTO as C } from "./en.ts";

/** German (folded: ü→u, ß→ss). */
export const DE: LocalePhrases = {
  locale: "de",
  rules: {
    M1: ps("M1.de", [
      ["named-fee", /\b(?:anmelde|bearbeitungs|registrierungs|schulungs|vermittlungs|aktivierungs|einschreibe|aufnahme|verwaltungs|service|start|bewerbungs|kautions|ausrustungs|visa|material|zertifizierungs)(?:gebuhr|gebuhren|kosten|pauschale)\b/],
      ["kaution", /\b(?:kaution|vorauszahlung|vorkasse|anzahlung|ruckerstattbare (?:gebuhr|zahlung))\b/],
      ["gebuhr-von", /\b(?:\w*gebuhr|\w*gebuhren|einmalzahlung|einmalige zahlung)\b[^.\n]{0,25}(?:€\s?\d|\d+ ?(?:eur|euro))/],
      ["starter", /\b(?:starterpaket|starter-?kit|startpaket)\b/],
      ["pay-first", /\b(?:mussen sie|musst du|ist (?:eine|ein) (?:zahlung|betrag))\b[^.]{0,30}\b(?:zahlen|bezahlen|uberweisen|entrichten|einzahlen)\b/],
      ["buy-reimburse", /\b(?:kaufen|kaufst|erwerben)\b[^.]{0,60}\b(?:erstattet|zuruckerstattet|ruckerstattung|verrechnet)\b/],
    ]),
    M2: ps("M2.de", [
      ["receive-payments", /\b(?:zahlungen|uberweisungen|gelder|geld)\b[^.]{0,40}\b(?:uber|auf) (?:ihr|dein|ihrem|deinem) (?:eigenes |privates |eigenen |privaten )?(?:konto|bankkonto|privatkonto|girokonto)\b/],
      ["forward", /\b(?:weiterleiten|weiter(?:zu)?leiten|uberweisen sie|weiterüberweisen|weiteruberweisen)\b[^.]{0,30}\b(?:betrag|geld|gelder|rest|summe)\b|\b(?:betrag|geld|gelder|rest|summe)\b[^.]{0,30}\b(?:weiterleiten|weiteruberweisen|weiterzuleiten)\b/],
      ["parcels", /\bpakete\b[^.]{0,40}\b(?:annehmen|entgegennehmen|weiterleiten|umpacken|neu etikettieren|weiterversenden|zu hause|an (?:ihrer|deiner) (?:adresse|wohnung)|weiter)\b|\b(?:versenden|senden|schicken) (?:die ware|sie|diese) (?:\S+ ){0,4}weiter\b|\b(?:paketagent|warenagent|paketannahme von zu hause)\b/],
      ["check", /\bscheck\b[^.]{0,80}\b(?:einlosen|einreichen)\b/],
      ["gift-cards", /\b(?:gutscheinkarten|geschenkkarten|guthabenkarten)\b/],
    ]),
    M3: ps("M3.de", [
      ["verb-crypto", new RegExp(String.raw`\b(?:kaufen|kaufe|einzahlen|zahle|investieren|investiere|senden|sende|uberweisen|aufladen|lade)\b(?:\s+\S+){0,4}\s+${C}\b|\b${C}\b(?:\s+\S+){0,4}\s+(?:kaufen|einzahlen|investieren|uberweisen|aufladen)\b`)],
      ["trading", /\b(?:trading-?konto|handelskonto|investitionsplattform|anlageplattform)\b[^.]{0,40}\b(?:eroffnen|einzahlen|aufladen|registrieren)\b/],
    ]),
    M4: ps("M4.de", [
      ["ids", /\b(?:personalausweis|reisepass|ausweiskopie|ausweis|steuer-?id|steueridentifikationsnummer|sozialversicherungsnummer|geburtsdatum)\b/],
      ["bank", /\b(?:bankverbindung|bankdaten|kontodaten|kontonummer|iban|kreditkarte|kartennummer|online-?banking|pin|tan)\b/],
      ["selfie", /\bselfie\b[^.]{0,30}\b(?:ausweis|pass)\b|\bvideo-?ident\b/],
    ]),
    M5: ps("M5.de", [
      ["contact-app", new RegExp(String.raw`\b(?:kontaktieren|schreiben|melden|senden|schicken|kontakt|bewerben|bewerbung|vorstellungsgesprach|gesprach|gesprache|interview|chat)\b(?:\s+\S+){0,6}\s+(?:per|uber|via|auf|bei|im)\s+(?:unserem |unseren |den )?${A}(?:-chat)?\b`)],
      ["app-number", new RegExp(String.raw`\b${A}\b[^.\n]{0,25}(?:@[a-z0-9_]{3,}|\+?\d[\d\s().-]{6,}\d)`)],
      ["ausschliesslich", new RegExp(String.raw`\b(?:ausschliesslich|nur) (?:per|uber|via) ${A}\b`)],
    ]),
    M6: ps("M6.de", [["mlm", /\b(?:network-?marketing|empfehlungsmarketing|strukturvertrieb|multi-?level|downline|passives einkommen|finanzielle freiheit|sei dein eigener chef|eigenes team aufbauen|unabhangige(?:r)? (?:vertriebspartner|berater))\b/]]),
    P5: ps("P5.de", [["commission", /\b(?:nur auf provisionsbasis|reine provision|ausschliesslich provision|provisionsbasis|ohne fixum|ohne grundgehalt|unbegrenzte verdienstmoglichkeiten)\b/]]),
    "M7x": ps("M7x.de", [["adult", /\b(?:escort(?:service|agentur|damen)|webcam-?modell?|camgirl|sugar daddy|erotik(?:modell|chat|darstellerin)|keine fragen)\b/]]),
    M8wfh: ps("M8.de", [["wfh", /\b(?:von zu hause|home-?office|heimarbeit|von daheim|online|vom handy)\b/]]),
    M8easy: ps("M8.de", [["easy", /\b(?:keine (?:erfahrung|vorkenntnisse)|ohne (?:erfahrung|vorkenntnisse)|einfache (?:tatigkeit|arbeit|aufgaben)|garantiert(?:es)? einkommen|verdienen sie bis zu)\b/]]),
    E1: ps("E1.de", [
      ["age", /\b(?:zwischen \d\d und \d\d jahren|bis \d\d jahre|nicht alter als \d\d|hochstens \d\d jahre|unter \d\d jahren|max(?:imal)?\.? \d\d jahre)\b|\bjung(?:es|en|er|e)? (?:team|dynamisch\w*|kolleg\w*|bewerber\w*|leute|menschen)\b|\bjung(?:es|en)? und dynamisch\w*\b/],
      ["sex", /\b(?:nur|ausschliesslich) (?:frauen|manner|damen|herren|weiblich|mannlich)\b|\bbewerberinnen bevorzugt\b/],
      ["native", /\b(?:muttersprachler(?:in)?|muttersprache)\b/],
      ["photo", /\b(?:mit|inkl\.?|inklusive) (?:aktuellem )?(?:lichtbild|foto|bewerbungsfoto)\b/],
      ["looks", /\b(?:gepflegtes (?:ausseres|erscheinungsbild)|attraktiv\w*|gutes aussehen)\b/],
      ["nationality", /\bnur (?:deutsche|einheimische|eu-burger)\b|\bkeine auslander\b/],
    ]),
    PJ1: ps("PJ1.de", [["test", /\b(?:probeaufgabe|testaufgabe|probearbeit|probeprojekt|testprojekt)\b/]]),
    PJ1x: ps("PJ1x.de", [["unpaid", /\b(?:unbezahlte|kostenlose) (?:probeaufgabe|testaufgabe|probearbeit|probe)\b|\b(?:probeaufgabe|testaufgabe|probearbeit) (?:ist |wird )?(?:unbezahlt|nicht vergutet)\b/]]),
    PJ2: ps("PJ2.de", [["contest", /\bnur (?:der|die|das) (?:beste|gewahlte|ausgewahlte) (?:entwurf|einreichung|vorschlag)\b[^.]{0,20}\b(?:bezahlt|vergutet)\b|\bdesign-?wettbewerb\b|\bbezahlung nur,? wenn (?:es )?(?:uns|mir) gefallt\b/]]),
    PJ3: ps("PJ3.de", [["access", /\b(?:mitgliedsbeitrag|zugangsgebuhr|plattformgebuhr|credits kaufen|mitgliedschaft kaufen)\b/]]),
    PJ4: ps("PJ4.de", [["crypto-pay", new RegExp(String.raw`\b(?:bezahlung|vergutung|bezahlt)\b[^.]{0,15}\bin (?:${C}|tokens)\b|\bairdrop\b`)]]),
    PJ7: ps("PJ7.de", [["rent", /\b(?:vermiete|vermieten|verleihen|verkaufe) (?:dein|ihr) (?:konto|account|profil)\b|\bfernzugriff auf (?:ihren|deinen) (?:computer|rechner|pc)\b|\b(?:ihre|deine) identitat (?:fur uns|nutzen)\b/]]),
    PJ8: ps("PJ8.de", [["recharge", /\b(?:konto|guthaben)\b[^.]{0,20}\b(?:aufladen|auffullen)\b|\bnachste (?:aufgabenreihe|stufe) (?:freischalten|entsperren)\b|\bnegativer saldo\b/]]),
    PJ9: ps("PJ9.de", [["academic", /\b(?:schreib(?:e|en)?|mach(?:e|en)?) (?:meine|unsere) (?:bachelorarbeit|masterarbeit|hausarbeit|abschlussarbeit|prufung|klausur|dissertation)\b/]]),
    "PJ10x": ps("PJ10x.de", [["unlawful", /\b(?:schadsoftware|keylogger|trojaner|ransomware) (?:entwickeln|programmieren|schreiben)\b|\bcaptcha (?:umgehen|losen)\b|\bgefalschte (?:bewertungen|konten|accounts)\b|\bdeepfake (?:von|einer realen person)\b/]]),
    "PJ10a": ps("PJ10a.de", [["ambig", /\b(?:scraping|stimme klonen|stimmklon\w*|deepfake)\b/]]),
    PB3: ps("PB3.de", [["equity", /\bbezahlung (?:\S+ )?(?:nur )?in (?:firmen)?anteilen\b|\bnur (?:anteile|equity|umsatzbeteiligung)\b|\bbezahlung (?:nach|sobald wir) (?:der )?(?:finanzierung|launch)\b|\bfur (?:dein|ihr) portfolio\b|\bkein budget\b/]]),
  },
  negation: [/\b(?:niemals|nie|keine (?:gebuhr|gebuhren|kosten|zahlung)|kostenlos|kostenfrei|gratis|ubernehmen wir|wir (?:zahlen|bezahlen|ubernehmen|stellen)|wird gestellt|werden gestellt|vom arbeitgeber|betrug|vorsicht)\b/],
  afterHire: [/\b(?:nach (?:der )?(?:einstellung|zusage|vertragsunterzeichnung)|bei (?:arbeitsbeginn|einstellung)|im onboarding)\b|\b(?:kunden|mitarbeiter|patienten)(?:daten|konten)?\b/],
  duty: [/\bsie (?:\w+ ){0,2}\w+(?:en|ern|eln)\b|\b(?:unterricht|mitarbeit|ausbildung|betreuen|erstellen|zubereitung|installation|wartung|prufung|mithilfe|kommissionierung|aufgaben|ihre aufgaben|deine aufgaben|anforderungen|ihr profil|dein profil|wir bieten|wir suchen|verantwortlich|unterstutzung|betreuung|erfahrung (?:in|mit)|kenntnisse|entwicklung|planung|beratung|pflege|lieferumfang|umfang|projektziel|zu deinen|zu ihren|fahren|reinigen|verkaufen|kochen|unterrichten)\b/],
  paidTest: [/\b(?:bezahlt(?:e)?|vergutet(?:e)?|wird bezahlt|wird vergutet)\b/],
  eeo: [/\b(?:unabhangig von|ungeachtet|chancengleichheit|wir freuen uns uber bewerbungen (?:aller|von allen)|m\/w\/d|w\/m\/d)\b/],
  permitted: [/\b(?:mit (?:ihrer |seiner |schriftlicher )?(?:zustimmung|einwilligung|erlaubnis)|offentliche daten|eigene daten|erkennen|erkennung)\b/],
  onTop: [/\b(?:zusatzlich zu|zuzuglich|plus fixum|fixum|grundgehalt)\b/],
};
