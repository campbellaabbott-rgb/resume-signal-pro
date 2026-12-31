import { type LocalePhrases, ps } from "./types.ts";
import { APPS as A, CRYPTO as C } from "./en.ts";

/** Hindi: Devanagari and Hinglish (romanised). `\b` does not see Devanagari letters, so Devanagari patterns use no word boundary. */
export const HI: LocalePhrases = {
  locale: "hi",
  rules: {
    M1: ps("M1.hi", [
      ["fee-deva", /(?:पंजीकरण|रजिस्ट्रेशन|प्रोसेसिंग|ट्रेनिंग|प्रशिक्षण|आवेदन|सिक्योरिटी|मेडिकल|वीज़ा|वीजा)\s*(?:शुल्क|फीस|चार्ज)|(?:शुल्क|फीस|सिक्योरिटी राशि|जमा राशि)[^।.]{0,30}(?:जमा|भुगतान|देना|देनी|दें)/],
      ["fee-latin", /\b(?:registration|processing|training|security|joining|medical|visa|file|form) (?:fees?|charges?|amount)\b[^.]{0,40}\b(?:jama|dena|deni|dene|bharna|bharni|pay karna|pay karein|pehle)\b|\b(?:fees?|charges?) (?:jama|pehle|dena hoga|deni hogi|bharni hogi)\b|\bpehle\b[^.]{0,30}\b(?:fees?|charges?|jama)\b/],
      ["refundable", /\brefundable\b|(?:वापस|रिफंड) (?:कर दी जाएगी|मिलेगी|होगी)/],
    ]),
    M2: ps("M2.hi", [
      ["account", /\b(?:apne|aapke|aapka) (?:bank )?account (?:mein|me|par) (?:payment|paise|paisa|amount|transfer)\b|\bpayment\b[^.]{0,40}\b(?:apne|aapke|apna) (?:bank )?(?:account|upi)\b|(?:आपके|अपने) (?:बैंक )?खाते में (?:पैसे|भुगतान|रकम)/],
      ["forward", /\b(?:aage|wapas) (?:transfer|bhej|bhejna|bhejni)\b|(?:आगे|वापस) (?:ट्रांसफर|भेजना|भेज)/],
      ["parcels", /\b(?:parcel|packet|package)s? (?:ghar par|receive karke|forward)\b|पार्सल[^।]{0,20}(?:घर|आगे)/],
    ]),
    M3: ps("M3.hi", [
      ["verb-crypto", new RegExp(String.raw`\b${C}\b[^.।]{0,40}(?:\b(?:kharid|kharidna|kharidein|invest|deposit|jama|bhej|recharge)\w*\b|खरीद|निवेश|जमा|भेज)|(?:\b(?:invest|deposit|recharge)\w*\b|निवेश|जमा)[^.।]{0,30}\b${C}\b`)],
    ]),
    M4: ps("M4.hi", [
      ["ids", /\b(?:aadhaa?r|pan card|pan number|passport|voter id)\b|आधार|पैन कार्ड|पासपोर्ट|जन्म तिथि/],
      ["bank", /\b(?:bank details|bank account|account number|ifsc|atm card|debit card|credit card|upi pin|otp)\b|बैंक (?:विवरण|खाता|डिटेल)|एटीएम|ओटीपी|यूपीआई पिन/],
    ]),
    M5: ps("M5.hi", [
      ["contact-app", new RegExp(String.raw`\b${A}\b[^.।\n]{0,30}(?:\b(?:karein|karen|karo|kare|bhejein|bhejo|par|pe|message|msg|sampark|contact)\b|करें|भेजें|संपर्क|पर)|(?:संपर्क|मैसेज|बात)[^।]{0,20}\b${A}\b`)],
      ["app-number", new RegExp(String.raw`\b${A}\b[^.\n]{0,25}(?:@[a-z0-9_]{3,}|\+?\d[\d\s().-]{6,}\d)`)],
    ]),
    M6: ps("M6.hi", [["mlm", /\b(?:network marketing|downline|team banao|joining karwao|passive income)\b|नेटवर्क मार्केटिंग|टीम बनाएं|अपना बॉस/]]),
    P5: ps("P5.hi", [["commission", /\b(?:sirf commission|only commission|no fixed salary)\b|केवल कमीशन|सिर्फ कमीशन/]]),
    "M7x": ps("M7x.hi", [["adult", /\b(?:escort (?:service|girls?)|call girl|webcam model|sugar daddy)\b|एस्कॉर्ट सर्विस|कॉल गर्ल/]]),
    M8wfh: ps("M8.hi", [["wfh", /\b(?:ghar (?:se|baithe)|work from home|mobile se|online)\b|घर (?:से|बैठे)|ऑनलाइन/]]),
    M8easy: ps("M8.hi", [["easy", /\b(?:koi experience nahi|experience ki zarurat nahi|aasan kaam|rozana kamayein|daily kamai)\b|अनुभव की (?:जरूरत|आवश्यकता) नहीं|आसान काम|रोज़ाना|रोजाना कमाई/]]),
    E1: ps("E1.hi", [
      ["sex", /\b(?:sirf|only|keval) (?:ladkiyan|ladkiyon|ladke|mahila|purush|female|male|girls|boys)\b|केवल (?:पुरुष|महिला|लड़कियां|लड़के)|सिर्फ (?:पुरुष|महिला|लड़कियां|लड़के)/],
      ["age", /(?:आयु|उम्र)\s*(?:सीमा)?[^।]{0,10}\d\d\s*(?:से|-)\s*\d\d\s*(?:वर्ष|साल)|\b(?:umar|umra|age) \d\d\s?(?:se|-|to)\s?\d\d (?:saal|years)\b/],
      ["looks", /\b(?:smart aur sundar|gori|fair complexion)\b|सुंदर|गोरी/],
    ]),
    PJ1: ps("PJ1.hi", [["test", /\b(?:test task|trial task|sample kaam)\b|टेस्ट टास्क/]]),
    PJ1x: ps("PJ1x.hi", [["unpaid", /\b(?:free (?:test|trial) (?:task|kaam|project|assignment)|unpaid (?:test|trial)|test ka paisa nahi)\b/]]),
    PJ3: ps("PJ3.hi", [["access", /\b(?:membership (?:fees?|lena hoga)|joining fees?|id activation)\b/]]),
    PJ7: ps("PJ7.hi", [["rent", /\b(?:apna account (?:kiraye|rent) par|account rent par do)\b|खाता किराए पर/]]),
    PJ8: ps("PJ8.hi", [["recharge", /\b(?:recharge|top up) (?:karein|karo|karna hoga)\b[^.]{0,40}\b(?:task|unlock|agla)\b|\b(?:task|unlock|agla)\b[^.]{0,40}\b(?:recharge|top up)\b/]]),
    PJ9: ps("PJ9.hi", [["academic", /\b(?:mera|meri) (?:assignment|thesis|exam|project report) (?:likh|kar|de)\w*\b/]]),
  },
  negation: [/\b(?:kabhi nahi|koi (?:fees?|charge|shulk) nahi|free hai|muft|nahi maangte|fraud se savdhan|savdhan)\b|कभी नहीं|कोई (?:शुल्क|फीस) नहीं|निःशुल्क|मुफ्त|सावधान|धोखाधड़ी/],
  afterHire: [/\b(?:joining ke baad|selection ke baad|offer ke baad)\b|चयन के बाद|ज्वाइनिंग के बाद|ग्राहकों|कर्मचारियों/],
  duty: [/[\u0900-\u097F]+ना(?=[\s,।]|$)|मरम्मत|परीक्षण|वायरिंग/, /\b(?:responsibilities|duties|kaam|kaarya|role|experience|skills|requirements|deliverables|banana|lena|milna|karna|check|verify)\b|जिम्मेदारियां|कार्य|ज़िम्मेदारी|अनुभव|योग्यता|आवश्यकताएं|काम|कौशल/],
  paidTest: [/\b(?:paid|bhugtan|bhugtaan)\b|भुगतान किया जाएगा/],
  eeo: [/\b(?:equal opportunity|regardless of)\b|समान अवसर/],
  permitted: [/\b(?:consent|permission|public data)\b|सहमति|अनुमति/],
  onTop: [/\b(?:fixed salary|base salary|plus)\b|फिक्स्ड सैलरी|मूल वेतन/],
};
