import { Suspense, lazy, type ReactNode } from "react";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { OwnerOnly } from "./pages/admin/OwnerOnly";
import { AuthProvider } from "@/contexts/AuthContext";
import { FloatingHelpButton } from "./components/FloatingHelpButton";
import { ScrollToTop } from "./components/ScrollToTop";
import { ErrorBoundary, RouteErrorBoundary } from "./components/ErrorBoundary";
import { VisitSource } from "./components/VisitSource";
import { SkipLinkFallback } from "./components/SkipLinkFallback";

const TargetRolesDialog = lazy(() => import("./components/TargetRolesDialog").then((m) => ({ default: m.TargetRolesDialog })));
// Lazy, so the entry every page loads does not carry the baked-head reader,
// the prerendered-head helpers and the bake's employer-statements module it
// imports (SEO-040's budget, the bug round's review). The baked head is still
// read before any route renders: this renders only once its chunk, and the
// reader, have run, and every page that reads the baked head imports it too.
// The recorder is its own chunk, loaded right after the entry: it records the page it starts on, so the landing view is kept.
const AnalyticsRoot = lazy(() => import("./lib/analytics/AnalyticsRoot").then((m) => ({ default: m.AnalyticsRoot })));
const RouteDefaultHead = lazy(() => import("./components/RouteDefaultHead").then((m) => ({ default: m.RouteDefaultHead })));

// Every route is lazy-loaded, so a visitor to one page does not download the
// code for /pricing, /terms, internal dashboards and the rest (they were all
// once one ~3.3MB chunk). The scanner page (Index: Hero, ResumeUploader,
// AnalysisPreview, CheckoutOverlay, ~60-70KB gz) serves /resume-checker and
// the other tool landings; first paint on every baked address is the
// prerendered HTML. On a client-side click to a page whose chunk has not
// arrived yet, the router below keeps the current page (header included) on
// screen until it has (SH-01): before, the route Suspense's empty fallback
// replaced the whole screen for the length of the download.
const Index = lazy(() => import("./pages/Index"));
// "/" is the job search with live postings (the board-first homepage); the
// free scanner lives at /resume-checker (docs/homepage-pricing/README.md).
const HomePage = lazy(() => import("./pages/home/HomePage"));
import { TOOL_LANDINGS } from "@/data/tool-landings";
import { ScannerAddressRedirect } from "@/components/ScannerAddressRedirect";
// The language banner is a development aid: it renders nothing in a build, yet
// its static import made the entry hold its icons (load-time round,
// 2026-12-24). Development loads it on demand; a build never names it.
const LanguageDebugBanner = import.meta.env.DEV
  ? lazy(() => import("./components/LanguageDebugBanner").then((m) => ({ default: m.LanguageDebugBanner })))
  : null;
const Auth = lazy(() => import("./pages/Auth"));
const Account = lazy(() => import("./pages/Account"));
const Agent = lazy(() => import("./pages/Agent"));
const Shortlist = lazy(() => import("./pages/Shortlist"));
const Success = lazy(() => import("./pages/Success"));
const ProductSuccess = lazy(() => import("./pages/ProductSuccess"));
const PaymentFailed = lazy(() => import("./pages/PaymentFailed"));
const Terms = lazy(() => import("./pages/Terms"));
const Jobs = lazy(() => import("./pages/Jobs"));
const FieldCityJobs = lazy(() => import("./pages/FieldCityJobs"));
const DemandHubJobs = lazy(() => import("./pages/DemandHubJobs"));
const CityJobs = lazy(() => import("./pages/CityJobs"));
const TownJobs = lazy(() => import("./pages/TownJobs"));
const CityHubJobs = lazy(() => import("./pages/CityHubJobs"));
const JobPosting = lazy(() => import("./pages/JobPosting"));
const GhostJobIndex = lazy(() => import("./pages/GhostJobIndex"));
const EntryLevelIndex = lazy(() => import("./pages/EntryLevelIndex"));
const Explore = lazy(() => import("./pages/Explore"));
const HiringTrends = lazy(() => import("./pages/HiringTrends"));
const DataApi = lazy(() => import("./pages/DataApi"));
const AgentConnect = lazy(() => import("./pages/AgentConnect"));
const AgentPass = lazy(() => import("./pages/AgentPass"));
const McpNotHere = lazy(() => import("./pages/McpNotHere"));
const DocsHub = lazy(() => import("./pages/docs/DocsHub"));
const McpDocs = lazy(() => import("./pages/docs/McpDocs"));
const OAuthConsent = lazy(() => import("./pages/OAuthConsent"));
const PayTransparencyIndex = lazy(() => import("./pages/PayTransparencyIndex"));
const Privacy = lazy(() => import("./pages/Privacy"));
const Pricing = lazy(() => import("./pages/pricing/PricingPage"));
const Methodology = lazy(() => import("./pages/Methodology"));
const About = lazy(() => import("./pages/About"));
const ApiAddress = lazy(() => import("./pages/ApiAddress"));
const DevCheckoutTest = lazy(() => import("./pages/DevCheckoutTest"));
const Affiliates = lazy(() => import("./pages/Affiliates"));
const AffiliateRedirect = lazy(() => import("./pages/AffiliateRedirect"));
const AnalyticsDashboard = lazy(() => import("./pages/AnalyticsDashboard"));
const UserAnalytics = lazy(() => import("./pages/admin/UserAnalytics"));
const ErrorDashboard = lazy(() => import("./pages/ErrorDashboard"));
const AdminClaims = lazy(() => import("./pages/AdminClaims"));
const AdminSelfPosts = lazy(() => import("./pages/admin/SelfPosts"));
const HealthCheck = lazy(() => import("./pages/HealthCheck"));
const ScanMetrics = lazy(() => import("./pages/ScanMetrics"));
const Trust = lazy(() => import("./pages/Trust"));
const ResumeBuilder = lazy(() => import("./pages/ResumeBuilder"));
const Changelog = lazy(() => import("./pages/Changelog"));
const FreelanceBoost = lazy(() => import("./pages/FreelanceBoost"));
const IndustriesIndex = lazy(() => import("./pages/IndustriesIndex"));
const IndustryKeywords = lazy(() => import("./pages/IndustryKeywords"));
const AtsVendorGuide = lazy(() => import("./pages/AtsVendorGuide"));
const VsCompetitor = lazy(() => import("./pages/VsCompetitor"));
const IndustryKeywordsEs = lazy(() => import("./pages/IndustryKeywordsEs"));
const RoleKeywords = lazy(() => import("./pages/RoleKeywords"));
const CvStandards = lazy(() => import("./pages/CvStandards"));
const CvStandardsIndex = lazy(() => import("./pages/CvStandards").then((m) => ({ default: m.CvStandardsIndex })));
const GuidesIndex = lazy(() => import("./pages/GuidesIndex"));
const GuideArticle = lazy(() => import("./pages/GuideArticle"));
const ScoreStudy = lazy(() => import("./pages/ScoreStudy"));
const NotFound = lazy(() => import("./pages/NotFound"));
const Companies = lazy(() => import("./pages/Companies"));
const CompaniesLetter = lazy(() => import("./pages/CompaniesLetter"));
const MarketPulseConfirm = lazy(() => import("./pages/MarketPulseConfirm"));
const FixPlanConfirm = lazy(() => import("./pages/FixPlanConfirm"));
const EmailUnsubscribe = lazy(() => import("./pages/EmailUnsubscribe"));
const JobAlertConfirm = lazy(() => import("./pages/JobAlertConfirm"));
const JobAlertsPage = lazy(() => import("./pages/JobAlertsPage"));
// The job board widget: the builder, and the board a site owner's page frames (src/lib/job-widget.ts).
const JobWidgetPage = lazy(() => import("./pages/JobWidgetPage"));
const EmbedJobs = lazy(() => import("./pages/EmbedJobs"));
// Self-posting's poster pages (design 2026-12-31, round R5): they say
// "posting opens soon" and call nothing while SELF_POST_OPEN is false.
const PostAJob = lazy(() => import("./pages/PostAJob"));
const EmployerDashboard = lazy(() => import("./pages/employer/EmployerDashboard"));
const PostEditor = lazy(() => import("./pages/employer/PostEditor"));

const queryClient = new QueryClient();

/**
 * The owner's admin pages keep the dark palette whatever the visitor's theme:
 * they were drawn for it, are read by one person, and are outside the
 * light-mode work (design spec 2.6). The attribute re-applies the dark tokens
 * to everything inside it.
 */
function ForceDark({ children }: { children: ReactNode }) {
  return (
    <div data-theme="dark" className="min-h-screen bg-background text-foreground">
      {children}
    </div>
  );
}

const App = () => (
  <ErrorBoundary>
  <QueryClientProvider client={queryClient}>
  <AuthProvider>
    {/* One toast system: sonner. src/hooks/use-toast.ts adapts the old
        toast() calls onto it, so no caller changed. */}
    <Sonner />
    {/* The roles question every ATS Defense buy button asks (S11-074). */}
    <Suspense fallback={null}><TargetRolesDialog /></Suspense>
    {/* Every navigation is a React transition, so a page that suspends while
        its chunk loads leaves the page being left on screen instead of the
        empty fallback (SH-01). */}
    <BrowserRouter future={{ v7_startTransition: true }}>
      {/* First, so it reads the landing address before any page edits it. */}
      <VisitSource />
      {/* First-party analytics: every page, touch and search (src/lib/analytics). */}
      <Suspense fallback={null}><AnalyticsRoot /></Suspense>
      <SkipLinkFallback />
      <ScrollToTop />
      {/* A title for the routes whose pages write none (NB-43). */}
      <Suspense fallback={null}><RouteDefaultHead /></Suspense>
      {/* A crash inside a page stays inside the page and clears when the path
          changes (NB-40); the root boundary above is the last resort. */}
      <RouteErrorBoundary>
      <Suspense fallback={null}>
        <Routes>
          {/* The scanner's old addresses ("/#upload", the report emails'
              "/?outcome=", affiliate links, the mail's rescan links) go to
              /resume-checker before any page loads: the redirect is eager
              and the homepage lazy, so a redirect costs no homepage chunk.
              Every other address of "/" is the board-first homepage. */}
          <Route path="/" element={<ScannerAddressRedirect><HomePage /></ScannerAddressRedirect>} />
          <Route path="/auth" element={<Auth />} />
          <Route path="/account" element={<Account />} />
          <Route path="/agent" element={<Agent />} />
          <Route path="/shortlist" element={<Shortlist />} />
          <Route path="/success" element={<Success />} />
          <Route path="/product-success" element={<ProductSuccess />} />
          <Route path="/payment-failed" element={<PaymentFailed />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/jobs" element={<Jobs />} />
          {/* Demand hubs (get-found round 6, src/data/demand-hubs.ts): one board filter each, proven applied. */}
          <Route path="/jobs/remote" element={<DemandHubJobs slug="remote" />} />
          <Route path="/jobs/entry-level" element={<DemandHubJobs slug="entry-level" />} />
          <Route path="/jobs/part-time" element={<DemandHubJobs slug="part-time" />} />
          <Route path="/jobs/second-chance" element={<DemandHubJobs slug="second-chance" />} />
          <Route path="/jobs/no-degree" element={<DemandHubJobs slug="no-degree" />} />
          {/* A demand hub on a city page's place (get-found round 20, src/data/city-hub-pages.ts): /jobs/<hub>/<city-st>. */}
          <Route path="/jobs/remote/:city" element={<CityHubJobs hub="remote" />} />
          <Route path="/jobs/entry-level/:city" element={<CityHubJobs hub="entry-level" />} />
          <Route path="/jobs/part-time/:city" element={<CityHubJobs hub="part-time" />} />
          <Route path="/jobs/second-chance/:city" element={<CityHubJobs hub="second-chance" />} />
          <Route path="/jobs/field/:category" element={<Jobs />} />
          <Route path="/jobs/field/:category/:city" element={<FieldCityJobs />} />
          <Route path="/jobs/in/:city" element={<CityJobs />} />
          <Route path="/jobs/in/:city/:town" element={<TownJobs />} />
          <Route path="/jobs/company/:companyToken" element={<Jobs />} />
          {/* A POSTING FINALLY HAS AN ADDRESS. Until this route existed the
              board could only put a posting in a dialog over the list, so the
              only handle on one was a query parameter — and a query parameter
              is not a page: /jobs?job=<id> served the board's own bytes, byte
              for byte, canonical and all. This is the posting itself, with its
              own title, heading, description and job markup.

              THREE SEGMENTS, NOT ONE. A board id is source, board token and the
              employer's requisition key joined by colons; split across path
              segments it needs no escaping and uses only characters this host
              is already proven to serve. The one-segment form below is a
              compatibility route for an id pasted whole — it resolves and then
              redirects to the canonical three-segment URL, and is baked into
              no file and named in no sitemap. */}
          <Route path="/jobs/posting/:source/:token/:key" element={<JobPosting />} />
          <Route path="/jobs/posting/:id" element={<JobPosting />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/ghost-job-index" element={<GhostJobIndex />} />
          <Route path="/entry-level-index" element={<EntryLevelIndex />} />
          <Route path="/hiring-trends" element={<HiringTrends />} />
          <Route path="/data-api" element={<DataApi />} />
          <Route path="/agents" element={<AgentConnect />} />
          {/* Post-purchase pass page (Stripe's success_url) and the OAuth
              consent route Supabase's authorization server sends hosts to —
              both session-bound, noindex, and named in PRIVATE_ROUTES. */}
          <Route path="/agents/pass" element={<AgentPass />} />
          <Route path="/oauth/consent" element={<OAuthConsent />} />
          {/* /mcp is NOT the server: a person who types the branded address
              lands on the sentence that says so and the real address, not on
              the homepage. noindex, prerendered, in no sitemap. */}
          <Route path="/mcp" element={<McpNotHere />} />
          <Route path="/docs" element={<DocsHub />} />
          <Route path="/docs/mcp" element={<McpDocs />} />
          <Route path="/pay-transparency" element={<PayTransparencyIndex />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/pricing" element={<Pricing />} />
          <Route path="/methodology" element={<Methodology />} />
          <Route path="/about" element={<About />} />
          <Route path="/v1">
            <Route index element={<ApiAddress />} />
            <Route path="*" element={<ApiAddress />} />
          </Route>
          <Route path="/companies" element={<Companies />} />
          {/* /companies/a … /z and /0-9: every indexed company page under one letter (get-found round 14). */}
          <Route path="/companies/:letter" element={<CompaniesLetter />} />
          <Route path="/affiliates" element={<Affiliates />} />
          <Route path="/market-pulse/confirm" element={<MarketPulseConfirm />} />
          <Route path="/fix-plan/confirm" element={<FixPlanConfirm />} />
          <Route path="/email/unsubscribe" element={<EmailUnsubscribe />} />
          <Route path="/job-alerts" element={<JobAlertsPage />} />
          <Route path="/post-a-job" element={<PostAJob />} />
          <Route path="/employer" element={<EmployerDashboard />} />
          <Route path="/employer/post" element={<PostEditor />} />
          <Route path="/job-board-widget" element={<JobWidgetPage />} />
          <Route path="/embed/jobs" element={<EmbedJobs />} />
          <Route path="/alerts/confirm" element={<JobAlertConfirm />} />
          <Route path="/r/:code" element={<AffiliateRedirect />} />
          <Route path="/dev/checkout-test" element={<DevCheckoutTest />} />
          <Route path="/analytics" element={<ForceDark><OwnerOnly><AnalyticsDashboard /></OwnerOnly></ForceDark>} />
          <Route path="/errors" element={<ForceDark><OwnerOnly><ErrorDashboard /></OwnerOnly></ForceDark>} />
          <Route path="/admin/claims" element={<ForceDark><OwnerOnly><AdminClaims /></OwnerOnly></ForceDark>} />
          <Route path="/admin/self-posts" element={<ForceDark><OwnerOnly><AdminSelfPosts /></OwnerOnly></ForceDark>} />
          <Route path="/admin/analytics" element={<ForceDark><OwnerOnly><UserAnalytics /></OwnerOnly></ForceDark>} />
          <Route path="/health-check" element={<ForceDark><OwnerOnly><HealthCheck /></OwnerOnly></ForceDark>} />
          <Route path="/scan-metrics" element={<ForceDark><OwnerOnly><ScanMetrics /></OwnerOnly></ForceDark>} />
          <Route path="/trust" element={<Trust />} />
          <Route path="/builder" element={<ResumeBuilder />} />
          <Route path="/changelog" element={<Changelog />} />
          <Route path="/freelance-boost" element={<FreelanceBoost />} />
          <Route path="/industries" element={<IndustriesIndex />} />
          <Route path="/industries/:slug" element={<IndustryKeywords />} />
          <Route path="/ats/:vendor" element={<AtsVendorGuide />} />
          <Route path="/vs/:slug" element={<VsCompetitor />} />
          <Route path="/es/industrias/:slug" element={<IndustryKeywordsEs />} />
          <Route path="/roles/:slug" element={<RoleKeywords />} />
          {/* Per-country CV standards — EN for every country, localized per CV_LOCALES */}
          <Route path="/cv-standards" element={<CvStandardsIndex />} />
          <Route path="/cv-standards/:country" element={<CvStandards />} />
          <Route path="/es/normas-cv/:country" element={<CvStandards locale="es" />} />
          <Route path="/fr/normes-cv/:country" element={<CvStandards locale="fr" />} />
          <Route path="/de/lebenslauf-standards/:country" element={<CvStandards locale="de" />} />
          <Route path="/pt/padroes-cv/:country" element={<CvStandards locale="pt" />} />
          <Route path="/nl/cv-normen/:country" element={<CvStandards locale="nl" />} />
          <Route path="/guides" element={<GuidesIndex />} />
          <Route path="/guides/:slug" element={<GuideArticle />} />
          <Route path="/research/ats-score-benchmarks" element={<ScoreStudy />} />
          {/* Head-term landing pages: the real scanner under query-specific SEO
              copy (see src/data/tool-landings.ts) */}
          <Route path="/resume-checker" element={<Index landing={TOOL_LANDINGS["resume-checker"]} />} />
          <Route path="/ats-resume-test" element={<Index landing={TOOL_LANDINGS["ats-resume-test"]} />} />
          <Route path="/resume-score" element={<Index landing={TOOL_LANDINGS["resume-score"]} />} />
          <Route path="/es/revisar-curriculum" element={<Index landing={TOOL_LANDINGS["revisar-curriculum"]} />} />

          {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
      </RouteErrorBoundary>
      <FloatingHelpButton />
      {LanguageDebugBanner && <Suspense fallback={null}><LanguageDebugBanner /></Suspense>}
    </BrowserRouter>
  </AuthProvider>
  </QueryClientProvider>
  </ErrorBoundary>
);

export default App;
