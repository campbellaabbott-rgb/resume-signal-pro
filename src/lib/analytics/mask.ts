/** Emails and runs of six or more digits (phone, account numbers) never leave the page. */
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/gi;
const LONG_NUMBER = /\d[\d\s().-]{4,}\d/g;

export function mask(s: string): string {
  return s.replace(EMAIL, "[email]").replace(LONG_NUMBER, (m) => (m.replace(/\D/g, "").length >= 6 ? "[number]" : m));
}
