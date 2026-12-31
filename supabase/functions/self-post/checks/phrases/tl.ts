import { type LocalePhrases, ps } from "./types.ts";
import { APPS as A, CRYPTO as C } from "./en.ts";

/** Tagalog and Taglish. */
export const TL: LocalePhrases = {
  locale: "tl",
  rules: {
    M1: ps("M1.tl", [
      ["bayad", /\b(?:bayad|bayarin|singil) (?:sa |para sa |ng )?(?:registration|training|processing|medical|placement|visa|uniform|kit|application|aplikasyon|pagpaparehistro|pagsasanay)\b/],
      ["magbayad", /\b(?:magbayad|magbabayad|kailangang magbayad|kailangan mong magbayad|mag-?deposit)\b[^.]{0,30}\b(?:ng |sa )?(?:fee|bayad|halaga|deposit|registration|₱|php|\d)/],
      ["fee", /\b(?:placement|processing|registration|training|reservation|medical) fees?\b/],
      ["refundable", /\b(?:refundable|ibabalik (?:ang|namin))\b/],
    ]),
    M2: ps("M2.tl", [
      ["account", /\b(?:tanggapin|tumanggap|matanggap|tatanggap|tanggap)\b[^.]{0,30}\b(?:bayad|pera|padala)\b[^.]{0,30}\bsa (?:iyong|inyong|sariling|sarili nilang|sarili mong) (?:\S+ )?(?:account|bank|gcash)\b|\bsa (?:iyong|inyong|sariling) (?:gcash|account|bank account)\b[^.]{0,30}\b(?:pera|bayad|padala)\b/],
      ["forward", /\b(?:ipadala|ipasa|i-?transfer)\b[^.]{0,30}\b(?:pera|natitira|balanse)\b/],
      ["parcels", /\b(?:tumanggap|tanggapin) ng (?:mga )?(?:parcel|package|pakete)\b[^.]{0,30}\b(?:sa bahay|ipadala)\b/],
    ]),
    M3: ps("M3.tl", [
      ["verb-crypto", new RegExp(String.raw`\b(?:bumili|bilhin|mag-?deposit|mag-?invest|magpadala|mag-?top ?up|mag-?load|i-?transfer)\b(?:\s+\S+){0,4}\s+(?:ng |sa )?${C}\b`)],
    ]),
    M4: ps("M4.tl", [
      ["ids", /\b(?:sss number|tin number|philhealth|pag-?ibig|umid|passport|valid id|birth certificate|petsa ng kapanganakan)\b/],
      ["bank", /\b(?:bank account|account number|gcash (?:number|pin|mpin)|mpin|otp|atm card|credit card)\b/],
    ]),
    M5: ps("M5.tl", [
      ["contact-app", new RegExp(String.raw`\b(?:i-?message|mag-?message|mag-?chat|i-?chat|i-?add|kontakin|makipag-?ugnayan|interview|text|i-?text|padalhan|mag-?pm|pm)\b(?:\s+\S+){0,6}\s+(?:sa|via|thru|through|gamit ang)\s+(?:aming |ang )?${A}\b`)],
      ["app-number", new RegExp(String.raw`\b${A}\b[^.\n]{0,25}(?:@[a-z0-9_]{3,}|\+?\d[\d\s().-]{6,}\d)`)],
    ]),
    M6: ps("M6.tl", [["mlm", /\b(?:networking|network marketing|downline|mag-?recruit ng (?:iba|kaibigan)|passive income|financial freedom|sariling boss)\b/]]),
    P5: ps("P5.tl", [["commission", /\b(?:commission lang|commission basis lang|walang (?:basic|sahod|fixed))\b/]]),
    "M7x": ps("M7x.tl", [["adult", /\b(?:escort (?:service|girls?)|sugar daddy|webcam model|cam girl|walang tanong)\b/]]),
    M8wfh: ps("M8.tl", [["wfh", /\b(?:work from home|sa bahay|gamit ang (?:cellphone|cp|phone)|online)\b/]]),
    M8easy: ps("M8.tl", [["easy", /\b(?:walang experience|kahit walang (?:experience|karanasan)|madaling trabaho|siguradong kita|kumita ng hanggang)\b/]]),
    E1: ps("E1.tl", [
      ["age", /\b(?:edad|age) (?:\d\d\s?(?:-|hanggang|to)\s?\d\d|na hindi lalagpas sa \d\d)\b|\b\d\d\s?(?:-|to|hanggang)\s?\d\d (?:taong gulang|years old)\b/],
      ["sex", /\b(?:babae|lalaki|female|male) (?:lamang|lang|only)\b/],
      ["looks", /\b(?:may magandang (?:itsura|mukha|pangangatawan)|pleasing personality|maganda|guwapo|matangkad|height (?:at least )?\d)\b/],
      ["single", /\b(?:single|walang asawa)\b(?=[^.]{0,20}(?:lamang|lang|only|required|preferred))/],
    ]),
    PJ1: ps("PJ1.tl", [["test", /\b(?:test task|trial task|sample na gawa)\b/]]),
    PJ1x: ps("PJ1x.tl", [["unpaid", /\b(?:libreng|walang bayad na) (?:test|trial|sample)\b|\b(?:test|trial) (?:ay )?walang bayad\b/]]),
    PJ3: ps("PJ3.tl", [["access", /\b(?:membership fee|bumili ng credits|activation fee)\b/]]),
    PJ7: ps("PJ7.tl", [["rent", /\b(?:paupahan|ipahiram|ibenta) (?:ang )?(?:iyong|inyong) account\b/]]),
    PJ8: ps("PJ8.tl", [["recharge", /\b(?:mag-?recharge|mag-?top ?up)\b[^.]{0,40}\b(?:task|unlock|susunod)\b|\b(?:task|unlock|susunod)\b[^.]{0,40}\b(?:mag-?recharge|mag-?top ?up)\b/]]),
    PJ9: ps("PJ9.tl", [["academic", /\b(?:gawin|gumawa ng) (?:ang )?(?:aking|ko) (?:thesis|assignment|exam|takdang-aralin)\b/]]),
  },
  negation: [/\b(?:hindi kami (?:humihingi|naniningil)|walang (?:bayad|babayaran|fee|singil)|libre|kailanman|mag-?ingat|scam|panloloko)\b/],
  afterHire: [/\b(?:pagkatapos ma-?hire|kapag na-?hire|sa onboarding)\b|\bng (?:mga )?(?:customer|empleyado|pasyente)\b/],
  duty: [/\b(?:mag-?\w{3,}|maghahatid|gagawa|sasagot|susuriin|magluluto|tutulungan|iingatan|aayusin|hahawak|iimbestigahan|gawain|responsibilidad|tungkulin|gawain|kwalipikasyon|kailangan namin|naghahanap kami|karanasan sa|skills|requirements|deliverables|ikaw ay|magiging)\b/],
  paidTest: [/\b(?:bayad|may bayad|babayaran)\b/],
  eeo: [/\b(?:anuman ang|equal opportunity)\b/],
  permitted: [/\b(?:may pahintulot|may pahintulot|consent|public data)\b/],
  onTop: [/\b(?:basic salary|plus|bukod sa)\b/],
};
