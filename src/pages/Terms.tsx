import { Header } from "@/components/Header";
import { SEO } from "@/components/seo/SEO";
import { Footer } from "@/components/Footer";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useTranslation } from "react-i18next";
import { TERMS_UPDATED } from "@/config/terms";
import { termsFacts } from "@/lib/terms-facts";
import { SellerIdentity } from "@/components/SellerIdentity";

export default function Terms() {
  const { t, i18n } = useTranslation();
  // Every figure the Terms state, from the config that decides it (copy audit
  // 2026-12-27): rendered as bare identifiers, so the bake fills the same ones.
  const {
    fullAnalysisPrice, proPrice, freeScansPerDay, signedInScansPerDay, writingPerDay,
    proPackagesPerDay, proPackagesPerMonth, proAnalysesPerDay, proAnalysesPerMonth,
    freeReportDays, paidReportDays, withdrawalDays, supportEmail,
  } = termsFacts();
  const dateLocale = i18n.language === 'es' ? 'es-ES' : i18n.language === 'hi' ? 'hi-IN' : i18n.language === 'tl' ? 'fil-PH' : 'en-US';
  
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <SEO title="Terms of Service — Resume Booster" description="The Resume Booster terms for the job board, the résumé scanner and writing tools, Pro, and the AI connector and API." path="/terms" />
      <Header />
      <main className="flex-1 py-16">
        <div className="container max-w-4xl">
          <Link 
            to="/" 
            className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors mb-8"
          >
            <ArrowLeft className="w-4 h-4" />
            {t('common.backToHome')}
          </Link>
          
          <h1 className="text-4xl font-bold mb-8">{t('terms.title')}</h1>
          {/* The date the text last changed, which is the version every "By
              continuing you agree" line records (src/config/terms.ts). It
              printed today's date on every visit. */}
          <p className="text-muted-foreground mb-4">{t('common.lastUpdated')}: {TERMS_UPDATED.toLocaleDateString(dateLocale, { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}</p>
          <SellerIdentity variant="terms" className="text-muted-foreground mb-4" />
          <p className="text-sm text-muted-foreground/80 mb-8 italic">{t('terms.legalNotice')}</p>

          <div className="prose prose-invert max-w-none space-y-8">
            <section>
              <h2 className="text-2xl font-semibold mb-4 text-foreground">{t('terms.sections.acceptance')}</h2>
              <p className="text-muted-foreground leading-relaxed">
                By accessing, browsing, or using Resume Booster ("Service," "we," "us," or "our"), you ("User," "you," or "your") acknowledge that you have read, understood, and agree to be bound by these Terms of Service ("Terms") and our Privacy Policy. If you do not agree to these Terms, you must immediately cease using the Service. Your continued use of the Service constitutes your acceptance of these Terms and any modifications thereto.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-semibold mb-4 text-foreground">{t('terms.sections.eligibility')}</h2>
              <p className="text-muted-foreground leading-relaxed">
                You must be at least 18 years of age or the age of legal majority in your jurisdiction to use this Service. By using the Service, you represent and warrant that you meet this eligibility requirement and have the legal capacity to enter into these Terms. If you are using the Service on behalf of an organization, you represent and warrant that you have authority to bind that organization to these Terms.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-semibold mb-4 text-foreground">{t('terms.sections.description')}</h2>
              <p className="text-muted-foreground leading-relaxed">
                Resume Booster provides a job board of openings read from employers' own hiring systems and USAJOBS, with saved searches and job alerts; a resume scanner and AI writing tools (tailored resumes, cover letters and interview preparation); accounts; and a connector and API that let your own AI tools search the board. You apply for any job yourself, on the employer's own site: Resume Booster never submits a job application for you. The Service is provided for informational and educational purposes only. We do not guarantee employment outcomes, interview invitations, or any specific results from using the Service.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-semibold mb-4 text-foreground">{t('terms.sections.payment')}</h2>
              <p className="text-muted-foreground leading-relaxed mb-4">
                <strong className="text-foreground">Free:</strong> Searching the job board and signing up for job alerts are free and need no account. A free resume scan needs no account either, up to {freeScansPerDay} reports a day, or {signedInScansPerDay} a day with a free account; a free report is kept for {freeReportDays} days. A free account also includes up to {writingPerDay} of each writing tool a day (a tailored resume, a cover letter and an interview-prep set). The connector and the API have their own daily limits, listed on the pricing page.
              </p>
              <p className="text-muted-foreground leading-relaxed mb-4">
                <strong className="text-foreground">Full Analysis:</strong> A one-time payment of {fullAnalysisPrice} for one deeper report on your resume. It opens on the page you return to after payment, and the private link we email you keeps it for {paidReportDays} days. It never renews.
              </p>
              <p className="text-muted-foreground leading-relaxed mb-4">
                <strong className="text-foreground">Pro:</strong> A subscription at {proPrice} a month. Pro includes up to {proPackagesPerDay} writing packages a day and {proPackagesPerMonth} a month, the Full Analysis (up to {proAnalysesPerDay} a day and {proAnalysesPerMonth} a month), and no daily cap on scans. Pro renews automatically every month at that price until you cancel, and you agree to the renewal with a separate box before checkout. You can cancel at any time from your account: cancelling stops the next renewal, and Pro stays on until the end of the month you have paid for.
              </p>
              <p className="text-muted-foreground leading-relaxed mb-4">
                Prices are in US dollars; the Full Analysis may be charged at about the same value in the currency of your device's time zone. Payment is processed securely through Stripe, a third-party payment processor. By making a purchase, you authorize us to charge your payment method for the total amount, and for Pro, for each renewal until you cancel.
              </p>
              <p className="text-muted-foreground leading-relaxed mb-4">
                <strong className="text-foreground">No Refunds:</strong> All sales are final. Refunds are not available except where the law requires one, including the withdrawal right below. Cancelling Pro stops future renewals and does not refund the current month. If you are not satisfied with a paid result, write to us at {supportEmail} and we will look into it.
              </p>
              <p className="text-muted-foreground leading-relaxed mb-4">
                <strong className="text-foreground">Right of Withdrawal (consumers in the EU, the EEA and the UK):</strong> The law gives you {withdrawalDays} days to withdraw from a purchase. A one-time purchase such as the Full Analysis is digital content delivered at once: when checkout shows the box for it, you ask for delivery now and acknowledge that your right to withdraw ends once the purchase has been delivered. For Pro, when checkout shows the box for it, you ask for the service to start at once; if you withdraw within {withdrawalDays} days of buying Pro, the plan is cancelled at once and what you paid is refunded: in full, or, if you asked for Pro to start at once, less the days already provided. To withdraw, use the withdrawal button on your account page where it is shown, or write to us at {supportEmail}.
              </p>
              <p className="text-muted-foreground leading-relaxed">
                <strong className="text-foreground">Chargebacks:</strong> Initiating a chargeback or payment dispute without first contacting us may result in permanent suspension of your access to the Service. We reserve the right to dispute any chargeback and provide evidence of service delivery.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-semibold mb-4 text-foreground">{t('terms.sections.conduct')}</h2>
              <p className="text-muted-foreground leading-relaxed mb-4">You agree to:</p>
              <ul className="list-disc pl-6 text-muted-foreground space-y-2">
                <li>Provide accurate and truthful information in your resume</li>
                <li>Use the Service for lawful purposes only</li>
                <li>Not upload content that is illegal, defamatory, obscene, or infringes on third-party rights</li>
                <li>Not attempt to reverse engineer, decompile, or disassemble any part of the Service</li>
                <li>Not use automated scripts, bots, or other automated means to access the Service, other than our published API and AI connector, used within their documented limits</li>
                <li>Not attempt to circumvent any security measures or access restrictions</li>
                <li>Not resell, redistribute, or commercially exploit our analysis services without written consent</li>
                <li>Not upload malicious code, viruses, or any harmful content</li>
              </ul>
            </section>

            <section>
              <h2 className="text-2xl font-semibold mb-4 text-foreground">{t('terms.sections.ip')}</h2>
              <p className="text-muted-foreground leading-relaxed mb-4">
                <strong className="text-foreground">Your Content:</strong> You retain all ownership rights to your resume content. By uploading your resume, you grant us a limited, non-exclusive license to process and analyze your content solely for the purpose of providing the Service.
              </p>
              <p className="text-muted-foreground leading-relaxed">
                <strong className="text-foreground">Our Content:</strong> The Service, including its algorithms, software, design, text, graphics, logos, and all other content, is owned by Resume Booster and protected by intellectual property laws. You may not copy, modify, distribute, sell, or lease any part of the Service without our express written permission.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-semibold mb-4 text-foreground">{t('terms.sections.warranties')}</h2>
              <p className="text-muted-foreground leading-relaxed">
                THE SERVICE IS PROVIDED "AS IS" AND "AS AVAILABLE" WITHOUT WARRANTIES OF ANY KIND, EITHER EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO IMPLIED WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, NON-INFRINGEMENT, AND ACCURACY. WE DO NOT WARRANT THAT THE SERVICE WILL BE UNINTERRUPTED, ERROR-FREE, SECURE, OR FREE OF VIRUSES OR OTHER HARMFUL COMPONENTS. WE MAKE NO GUARANTEES REGARDING EMPLOYMENT OUTCOMES, JOB INTERVIEWS, OR ANY SPECIFIC RESULTS FROM USING OUR ANALYSIS. THE SUGGESTIONS PROVIDED ARE AI-GENERATED RECOMMENDATIONS AND SHOULD BE REVIEWED AND ADAPTED ACCORDING TO YOUR SPECIFIC SITUATION AND PROFESSIONAL JUDGMENT.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-semibold mb-4 text-foreground">{t('terms.sections.liability')}</h2>
              <p className="text-muted-foreground leading-relaxed">
                TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW, IN NO EVENT SHALL RESUME BOOSTER, ITS OFFICERS, DIRECTORS, EMPLOYEES, AGENTS, AFFILIATES, OR LICENSORS BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, PUNITIVE, OR EXEMPLARY DAMAGES, INCLUDING BUT NOT LIMITED TO DAMAGES FOR LOSS OF PROFITS, GOODWILL, USE, DATA, OR OTHER INTANGIBLE LOSSES, ARISING OUT OF OR IN CONNECTION WITH YOUR USE OR INABILITY TO USE THE SERVICE, EVEN IF WE HAVE BEEN ADVISED OF THE POSSIBILITY OF SUCH DAMAGES. OUR TOTAL LIABILITY FOR ALL CLAIMS ARISING FROM OR RELATED TO THE SERVICE SHALL NOT EXCEED THE AMOUNT YOU PAID FOR THE SERVICE IN THE TWELVE (12) MONTHS PRECEDING THE CLAIM, OR {fullAnalysisPrice}, WHICHEVER IS GREATER.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-semibold mb-4 text-foreground">{t('terms.sections.indemnification')}</h2>
              <p className="text-muted-foreground leading-relaxed">
                You agree to indemnify, defend, and hold harmless Resume Booster, its officers, directors, employees, agents, affiliates, and licensors from and against any and all claims, damages, losses, liabilities, costs, and expenses (including reasonable attorneys' fees) arising out of or related to: (a) your use of the Service; (b) your violation of these Terms; (c) your violation of any rights of any third party; (d) any content you upload or submit through the Service; or (e) your negligent or wrongful conduct.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-semibold mb-4 text-foreground">{t('terms.sections.disputes')}</h2>
              <p className="text-muted-foreground leading-relaxed mb-4">
                <strong className="text-foreground">Informal Resolution:</strong> Before initiating any formal dispute proceeding, you agree to first contact us and attempt to resolve the dispute informally for at least thirty (30) days.
              </p>
              <p className="text-muted-foreground leading-relaxed mb-4">
                <strong className="text-foreground">Binding Arbitration:</strong> If informal resolution fails, any dispute, controversy, or claim arising out of or relating to these Terms or the Service shall be resolved by binding arbitration administered by a mutually agreed-upon arbitration service. The arbitration shall be conducted in English, and the arbitrator's decision shall be final and binding.
              </p>
              <p className="text-muted-foreground leading-relaxed">
                <strong className="text-foreground">Class Action Waiver:</strong> YOU AND RESUME BOOSTER AGREE THAT EACH MAY BRING CLAIMS AGAINST THE OTHER ONLY IN YOUR OR ITS INDIVIDUAL CAPACITY AND NOT AS A PLAINTIFF OR CLASS MEMBER IN ANY PURPORTED CLASS OR REPRESENTATIVE PROCEEDING.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-semibold mb-4 text-foreground">{t('terms.sections.governingLaw')}</h2>
              <p className="text-muted-foreground leading-relaxed">
                These Terms shall be governed by and construed in accordance with the laws of the State of Delaware, United States, without regard to its conflict of law provisions. For any matters not subject to arbitration, you agree to submit to the exclusive jurisdiction of the state and federal courts located in Delaware.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-semibold mb-4 text-foreground">{t('terms.sections.termination')}</h2>
              <p className="text-muted-foreground leading-relaxed">
                We reserve the right to terminate or suspend your access to the Service immediately, without prior notice or liability, for any reason, including but not limited to a breach of these Terms. Upon termination, your right to use the Service will immediately cease. All provisions of these Terms which by their nature should survive termination shall survive, including ownership provisions, warranty disclaimers, indemnity, and limitations of liability.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-semibold mb-4 text-foreground">{t('terms.sections.forceMajeure')}</h2>
              <p className="text-muted-foreground leading-relaxed">
                We shall not be liable for any failure or delay in performing our obligations under these Terms due to circumstances beyond our reasonable control, including but not limited to acts of God, natural disasters, war, terrorism, riots, embargoes, acts of civil or military authorities, fire, floods, accidents, strikes, shortages of transportation, facilities, fuel, energy, labor, or materials, or failures of third-party services or infrastructure.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-semibold mb-4 text-foreground">{t('terms.sections.severability')}</h2>
              <p className="text-muted-foreground leading-relaxed">
                If any provision of these Terms is held to be invalid, illegal, or unenforceable by a court of competent jurisdiction, such invalidity shall not affect the validity of the remaining provisions, which shall remain in full force and effect. The invalid provision shall be modified to the minimum extent necessary to make it valid and enforceable while preserving the parties' original intent.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-semibold mb-4 text-foreground">{t('terms.sections.entireAgreement')}</h2>
              <p className="text-muted-foreground leading-relaxed">
                These Terms, together with our Privacy Policy and any other legal notices published by us on the Service, constitute the entire agreement between you and Resume Booster concerning the Service and supersede all prior or contemporaneous agreements, representations, warranties, and understandings, whether written or oral.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-semibold mb-4 text-foreground">{t('terms.sections.waiver')}</h2>
              <p className="text-muted-foreground leading-relaxed">
                No waiver of any term or condition of these Terms shall be deemed a further or continuing waiver of such term or any other term. Our failure to assert any right or provision under these Terms shall not constitute a waiver of such right or provision.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-semibold mb-4 text-foreground">{t('terms.sections.assignment')}</h2>
              <p className="text-muted-foreground leading-relaxed">
                You may not assign or transfer these Terms or any rights hereunder without our prior written consent. We may assign these Terms without restriction. These Terms shall be binding upon and inure to the benefit of the parties and their respective successors and permitted assigns.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-semibold mb-4 text-foreground">{t('terms.sections.modifications')}</h2>
              <p className="text-muted-foreground leading-relaxed">
                We reserve the right to modify these Terms at any time in our sole discretion. Changes will be effective immediately upon posting to the Service. We will update the "Last updated" date at the top of these Terms. Your continued use of the Service after any changes constitutes your acceptance of the modified Terms. It is your responsibility to review these Terms periodically.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-semibold mb-4 text-foreground">{t('terms.sections.privacy')}</h2>
              <p className="text-muted-foreground leading-relaxed">
                Your use of the Service is also governed by our <Link to="/privacy" className="text-primary hover:underline">Privacy Policy</Link>, which is incorporated into these Terms by reference. Please review it to understand how we collect, use, and protect your information.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-semibold mb-4 text-foreground">{t('terms.sections.contact')}</h2>
              <p className="text-muted-foreground leading-relaxed">
                For questions, concerns, or disputes regarding these Terms of Service, please contact us at: <a href="mailto:resumeboostersupp@gmail.com" className="text-primary hover:underline">resumeboostersupp@gmail.com</a>
              </p>
            </section>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
