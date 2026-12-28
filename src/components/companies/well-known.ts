/**
 * WELL-KNOWN EMPLOYERS: EDITORIAL. This list is chosen by hand, not computed.
 *
 * /companies opens with the employers a seeker is most likely to recognise,
 * because a name they know is the likeliest reason to search our board. The
 * list says nothing about any employer beyond "we carry its own job board";
 * no employer chose, endorsed or paid for a place on it, and the page labels
 * it plainly ("Well-known employers hiring now"), never as featured or partner.
 *
 * ORDER: tier 1 (household names: big tech and AI labs, the largest consumer,
 * retail, travel, health, telecoms and logistics brands, the major banks and
 * consultancies), then tier 2 (widely known in tech, AI and finance). Within
 * a tier the order here is the order on the page. Everyone else follows in
 * the full directory, by open roles.
 *
 * HOW TO EDIT:
 *   - `name` is the board's display name EXACTLY as the board carries it (the
 *     facet's name for those tokens), so the tile reads as the board does.
 *   - `tokens` are the employer's boards with that exact name, largest first,
 *     at most COMPANY_SCOPE_MAX (the /jobs lander keeps no more).
 *   - Check a new entry against the live facet (get_job_board_facets, anon)
 *     and add its boards to src/test/companies-insights-1227/
 *     well-known-boards-<date>.json; the test fails for any entry whose board
 *     is missing there, named differently, or had no open role.
 *   - Leave out an employer's referral, private, sourced or targeted
 *     sub-sites: they re-post the main site's requisitions, so they would
 *     count one role twice (left out 2026-12-27: Snapchat sourced and
 *     referral19, Morgan Stanley private, Boeing TAP2, J&J
 *     NonCompetetiveHiring, Wells Fargo targeted).
 *   - Only an employer whose board is its own hiring: left out 2026-12-27
 *     was Domino's (store roles numbered by location; most Domino's stores
 *     are franchise-run and the sampled postings never say which, so the
 *     employer of a role cannot be named honestly). LinkedIn, Disney and
 *     Duolingo are in by owner decision 2026-12-27, each with its basis on
 *     its entry.
 *   - At run time an entry with no open role, or that no reader can count,
 *     is skipped, never shown with a 0.
 * Checked against the live facet of 2026-12-27 (as_of 19:22 UTC); the
 * round-2 additions against get_company_suggest on 2026-12-28.
 * Left out on 2026-12-28 though famous: an employer whose only carried board
 * is a private or contractor sub-site (Chevron), whose board name is a
 * system code rather than the employer's name (Gap "Gapinc", Sony
 * "Sonyglobal", Moderna "Modernatx"), that we do not carry (Apple, Google,
 * Amazon, Microsoft, Meta, Netflix, Tesla, IBM, Cisco and others), or whose
 * carried boards are country fragments (Deloitte, KPMG, IKEA).
 */
export interface WellKnownEntry {
  name: string;
  tier: 1 | 2;
  tokens: string[];
}

export const WELL_KNOWN: readonly WellKnownEntry[] = [
  // Tier 1
  { name: "NVIDIA", tier: 1, tokens: ["nvidia~wd5~NVIDIAExternalCareerSite"] },
  { name: "OpenAI", tier: 1, tokens: ["openai"] },
  { name: "Anthropic", tier: 1, tokens: ["anthropic"] },
  { name: "SpaceX", tier: 1, tokens: ["spacex"] },
  { name: "Salesforce", tier: 1, tokens: ["salesforce~wd12~External_Career_Site", "salesforce~wd12~Slack", "salesforce~wd12~Mulesoft_Careersite"] },
  { name: "Oracle", tier: 1, tokens: ["eeho~us2~CX_1"] },
  { name: "Intel", tier: 1, tokens: ["intel~wd1~External"] },
  { name: "Adobe", tier: 1, tokens: ["adobe~wd5~external_experienced"] },
  { name: "Uber", tier: 1, tokens: ["iaziqy~ocs~CX_1"] },
  { name: "Stripe", tier: 1, tokens: ["stripe"] },
  { name: "Airbnb", tier: 1, tokens: ["airbnb"] },
  { name: "Nike", tier: 1, tokens: ["nike~wd1~nke"] },
  // Disney: both carried boards; the tile prints the real count, small as it is (owner 2026-12-27).
  { name: "Disney", tier: 1, tokens: ["disney~wd5~disneycareerdc", "disney~wd5~disneycareer"] },
  { name: "Target", tier: 1, tokens: ["target~wd5~targetcareers"] },
  { name: "The Home Depot", tier: 1, tokens: ["homedepot~wd5~careerdepot"] },
  { name: "CVS Health", tier: 1, tokens: ["cvshealth~wd1~CVS_Health_Careers"] },
  { name: "The Kroger Co.", tier: 1, tokens: ["eluq~us2~CX_1"] },
  { name: "Marriott", tier: 1, tokens: ["ejwl~us2~CX"] },
  { name: "Hilton", tier: 1, tokens: ["efet~us2~CX_1"] },
  { name: "Boeing", tier: 1, tokens: ["boeing~wd1~EXTERNAL_CAREERS", "boeing~wd1~external_subsidiary", "boeing~wd1~INTERN"] },
  { name: "Johnson & Johnson", tier: 1, tokens: ["jj~wd5~JJ"] },
  { name: "Pfizer", tier: 1, tokens: ["pfizer~wd1~PfizerCareers"] },
  { name: "JPMorgan Chase", tier: 1, tokens: ["jpmc~~CX_1001"] },
  { name: "Bank of America", tier: 1, tokens: ["ghr~wd1~Lateral-US", "ghr~wd1~lateral-apac", "ghr~wd1~lateral-emea", "ghr~wd1~lateral-ba_continuum", "ghr~wd1~lateral-latam", "ghr~wd1~lateral-canada"] },
  { name: "Wells Fargo", tier: 1, tokens: ["wf~wd1~wellsfargojobs"] },
  { name: "Morgan Stanley", tier: 1, tokens: ["ms~wd5~external"] },
  { name: "Capital One", tier: 1, tokens: ["capitalone~wd12~Capital_One"] },
  { name: "American Express", tier: 1, tokens: ["egug~us2~CX_1"] },
  { name: "Mastercard", tier: 1, tokens: ["mastercard~wd1~CorporateCareers", "mastercard~wd1~Campus"] },
  { name: "Accenture", tier: 1, tokens: ["accenture~wd103~AccentureCareers", "accenture~wd103~AvanadeCareers"] },
  { name: "PwC", tier: 1, tokens: ["pwc~wd3~crm_experienced_careers_site", "pwc~wd3~Global_Experienced_Careers", "pwc~wd3~global_campus_careers", "pwc~wd3~US_Experienced_Careers"] },
  { name: "Cleveland Clinic", tier: 1, tokens: ["ccf~wd1~ClevelandClinicCareers", "ccf~wd1~ClevelandClinicCareersUK"] },
  { name: "T-Mobile", tier: 1, tokens: ["tmobile~wd1~External"] },
  { name: "AT&T", tier: 1, tokens: ["att~wd1~ATTGeneral"] },
  { name: "Dell Technologies", tier: 1, tokens: ["iawmqy~ocs~CX_1"] },
  { name: "HP", tier: 1, tokens: ["hp~wd5~EXTEU-AC-CareerSite", "hp~wd5~ExternalCareerSite"] },
  { name: "FedEx", tier: 1, tokens: ["fedex~wd1~fxe-eu_external", "fedex~wd1~FXE-LAC_External_Career_Site", "fedex~wd1~FXE_APAC_External", "fedex~wd1~FXE-MEISA-External", "fedex~wd1~FTN_EMEIA_External", "fedex~wd1~FTN_APAC_External"] },
  { name: "UPS", tier: 1, tokens: ["hcmportal~wd5~Search"] },
  { name: "Samsung Electronics", tier: 1, tokens: ["sec~wd3~Samsung_Careers"] },
  { name: "Unilever", tier: 1, tokens: ["unilever~wd3~Unilever_Experienced_Professionals", "unilever~wd3~Unilever_Early_Careers", "unilever~wd3~UK_TemporaryWorkersite"] },
  // LinkedIn: SmartRecruiters "LinkedIn3" is LinkedIn's own hiring. Checked live 2026-12-27:
  // 96 open roles, every one with company "LinkedIn" (LinkedIn Marketing Solutions sales,
  // support and analytics roles in SF, NY, Chicago, Bengaluru, Shanghai).
  { name: "LinkedIn", tier: 1, tokens: ["LinkedIn3"] },
  { name: "eBay", tier: 1, tokens: ["ebay~wd5~apply"] },
  // Added 2026-12-28 (round 2), each checked by an anonymous get_company_suggest read: the name is the
  // board's own, the board is the employer's main careers site (no referral, private, agent or
  // subsidiary sub-site), and it had open roles. Ambiguous names were checked by a list read of
  // their roles' company and apply host.
  { name: "Ford Global", tier: 1, tokens: ["efds~em5~CX_1"] },
  { name: "General Motors", tier: 1, tokens: ["generalmotors~wd5~Careers_GM"] },
  { name: "Honeywell", tier: 1, tokens: ["ibqbjb~ocs~CX_1"] },
  { name: "Caterpillar", tier: 1, tokens: ["cat~wd5~caterpillarcareers"] },
  { name: "Northrop Grumman", tier: 1, tokens: ["ngc~wd1~Northrop_Grumman_External_Site"] },
  { name: "RTX", tier: 1, tokens: ["globalhr~wd5~REC_RTX_Ext_Gateway"] },
  { name: "GE Aerospace", tier: 1, tokens: ["geaerospace~wd5~GE_ExternalSite"] },
  { name: "GE HealthCare", tier: 1, tokens: ["gehc~wd5~GEHC_ExternalSite"] },
  { name: "Airbus", tier: 1, tokens: ["ag~wd3~Airbus"] },
  { name: "Bosch Group", tier: 1, tokens: ["BoschGroup"] },
  { name: "Shell", tier: 1, tokens: ["shell~wd3~shellcareers"] },
  { name: "Philips", tier: 1, tokens: ["philips~wd3~jobs-and-careers"] },
  { name: "Nokia Corporation", tier: 1, tokens: ["fa-evmr-saasfaprod1~ocs~CX_1"] },
  { name: "NBCUniversal", tier: 1, tokens: ["NBCUniversal3"] },
  { name: "Micron", tier: 1, tokens: ["micron~wd1~external"] },
  { name: "Broadcom", tier: 1, tokens: ["broadcom~wd1~External_Career"] },
  { name: "Texas Instruments", tier: 1, tokens: ["edbz~us2~CX_1"] },
  { name: "Workday", tier: 1, tokens: ["workday~wd5~Workday"] },
  { name: "Palo Alto Networks", tier: 1, tokens: ["paloaltonetworks~wd5~panwexternalcareers"] },
  { name: "Crowdstrike", tier: 1, tokens: ["crowdstrike~wd5~crowdstrikecareers"] },
  { name: "Expedia", tier: 1, tokens: ["expedia~wd108~search"] },
  { name: "DoorDash USA", tier: 1, tokens: ["doordashusa"] },
  { name: "Zillow", tier: 1, tokens: ["zillow~wd5~Zillow_Group_External"] },
  { name: "Etsy", tier: 1, tokens: ["etsy~wd5~Etsy_Careers"] },
  { name: "Macy's", tier: 1, tokens: ["ebwh~us2~CX_1001"] },
  { name: "Kohl's", tier: 1, tokens: ["kohls~wd504~kohlscareers"] },
  { name: "Nordstrom", tier: 1, tokens: ["nordstrom~wd501~nordstrom_careers"] },
  { name: "Dick's Sporting Goods", tier: 1, tokens: ["dickssportinggoods~wd1~DSG"] },
  { name: "H&M Group", tier: 1, tokens: ["HMGroup"] },
  { name: "AutoZone", tier: 1, tokens: ["egud~us2~CX_1"] },
  { name: "Dollar Tree", tier: 1, tokens: ["dollartree~wd5~dollartreeus"] },
  { name: "Albertsons Companies", tier: 1, tokens: ["eofd~us6~CX_1"] },
  { name: "O'Reilly Auto Parts", tier: 1, tokens: ["oreillyauto~wd1~oreilly"] },
  { name: "Sysco", tier: 1, tokens: ["sysco~wd5~syscocareers"] },
  { name: "U-Haul", tier: 1, tokens: ["uhaul~wd1~UhaulJobs"] },
  { name: "Hertz", tier: 1, tokens: ["fa-evlf-saasfaprod1~ocs~CX_1"] },
  { name: "IHG", tier: 1, tokens: ["fa-evax-saasfaprod1~ocs~CX_1"] },
  { name: "Four Seasons", tier: 1, tokens: ["fourseasons~wd3~search"] },
  { name: "Tyson Foods", tier: 1, tokens: ["tysonfoods~wd5~TSN"] },
  { name: "Mondelēz International", tier: 1, tokens: ["mdlz~wd3~External"] },
  { name: "Medtronic", tier: 1, tokens: ["medtronic~wd1~MedtronicCareers"] },
  { name: "Stryker", tier: 1, tokens: ["stryker~wd1~StrykerCareers"] },
  { name: "Thermo Fisher Scientific", tier: 1, tokens: ["thermofisher~wd5~ThermoFisherCareers"] },
  { name: "Labcorp", tier: 1, tokens: ["labcorp~wd1~External"] },
  { name: "Quest Diagnostics", tier: 1, tokens: ["hdox~us6~CX_1"] },
  { name: "Novartis", tier: 1, tokens: ["novartis~wd3~Novartis_Careers"] },
  { name: "Sanofi", tier: 1, tokens: ["sanofi~wd3~SanofiCareers"] },
  { name: "GSK", tier: 1, tokens: ["gsk~wd5~GSKCareers"] },
  { name: "MSD", tier: 1, tokens: ["msd~wd5~SearchJobs"] },
  { name: "AbbVie", tier: 1, tokens: ["AbbVie"] },
  { name: "Abbott", tier: 1, tokens: ["abbott~wd5~abbottcareers"] },
  { name: "Bristol Myers Squibb", tier: 1, tokens: ["bristolmyerssquibb~wd5~BMS"] },
  { name: "AstraZeneca", tier: 1, tokens: ["astrazeneca~wd3~Careers"] },
  { name: "Gilead", tier: 1, tokens: ["gilead~wd1~gileadcareers"] },
  { name: "Roche", tier: 1, tokens: ["roche~wd3~roche-ext"] },
  { name: "Regeneron", tier: 1, tokens: ["regeneron~wd1~Careers"] },
  { name: "TD Bank", tier: 1, tokens: ["td~wd3~TD_Bank_Careers"] },
  { name: "PNC", tier: 1, tokens: ["pnc~wd5~External"] },
  { name: "Truist", tier: 1, tokens: ["truist~wd1~careers"] },
  { name: "U.S. Bank", tier: 1, tokens: ["usbank~wd1~US_Bank_Careers"] },
  { name: "Santander", tier: 1, tokens: ["santander~wd3~SantanderCareers"] },
  { name: "Barclays", tier: 1, tokens: ["barclays~wd3~External_Career_Site_Barclays"] },
  { name: "Deutsche Bank", tier: 1, tokens: ["db~wd3~DBWebsite"] },
  { name: "BNY", tier: 1, tokens: ["eofe~us2~CX_1"] },
  { name: "Fidelity", tier: 1, tokens: ["fmr~wd1~fidelitycareers"] },
  { name: "Vanguard", tier: 1, tokens: ["vanguard~wd5~vanguard_external"] },
  { name: "Allstate", tier: 1, tokens: ["allstate~wd5~allstate_careers"] },
  { name: "Prudential", tier: 1, tokens: ["prudential~wd3~prudential"] },
  { name: "AIG", tier: 1, tokens: ["aig~wd1~aig"] },
  { name: "Cigna", tier: 1, tokens: ["cigna~wd5~cignacareers"] },
  { name: "Elevance Health", tier: 1, tokens: ["elevancehealth~wd1~ANT"] },
  { name: "Humana", tier: 1, tokens: ["humana~wd5~Humana_External_Career_Site"] },
  { name: "Centene", tier: 1, tokens: ["centene~wd5~Centene_External"] },
  { name: "Mass General Brigham", tier: 1, tokens: ["massgeneralbrigham~wd1~MGBExternal"] },
  // Tier 2
  { name: "Databricks", tier: 2, tokens: ["databricks"] },
  { name: "Snowflake", tier: 2, tokens: ["snowflake"] },
  { name: "Cloudflare", tier: 2, tokens: ["cloudflare"] },
  { name: "Datadog", tier: 2, tokens: ["datadog"] },
  { name: "MongoDB", tier: 2, tokens: ["mongodb"] },
  { name: "Mistral AI", tier: 2, tokens: ["mistral.ai"] },
  { name: "Cohere", tier: 2, tokens: ["cohere"] },
  { name: "Perplexity", tier: 2, tokens: ["perplexity"] },
  { name: "Scale AI", tier: 2, tokens: ["scaleai"] },
  { name: "Anduril Industries", tier: 2, tokens: ["andurilindustries"] },
  { name: "Waymo", tier: 2, tokens: ["waymo"] },
  { name: "Palantir", tier: 2, tokens: ["palantir"] },
  { name: "Coinbase", tier: 2, tokens: ["coinbase"] },
  { name: "Robinhood", tier: 2, tokens: ["robinhood"] },
  { name: "Reddit", tier: 2, tokens: ["reddit"] },
  { name: "Pinterest", tier: 2, tokens: ["pinterest"] },
  { name: "Lyft", tier: 2, tokens: ["lyft"] },
  { name: "Figma", tier: 2, tokens: ["figma"] },
  { name: "Notion", tier: 2, tokens: ["notion"] },
  { name: "Dropbox", tier: 2, tokens: ["dropbox"] },
  { name: "GitLab", tier: 2, tokens: ["gitlab"] },
  { name: "Snapchat", tier: 2, tokens: ["snapchat~wd1~snap"] },
  { name: "Zoom", tier: 2, tokens: ["zoom~wd5~Zoom"] },
  { name: "Twilio", tier: 2, tokens: ["twilio"] },
  { name: "Brex", tier: 2, tokens: ["brex"] },
  { name: "Plaid", tier: 2, tokens: ["plaid"] },
  // Duolingo: the token is in board-collisions (Greenhouse + Breezy). Both are Duolingo's own,
  // checked 2026-12-27: Greenhouse roles say "Duolingo" and apply on careers.duolingo.com;
  // Breezy roles (contractor, localization) say "Duolingo" on duolingo.breezy.hr. The tile
  // scopes the token, the same scope /jobs shows (both sources); as a collided token it
  // prints no employer-level facts.
  { name: "Duolingo", tier: 2, tokens: ["duolingo"] },
  { name: "ElevenLabs", tier: 2, tokens: ["elevenlabs"] },
  { name: "Zoox", tier: 2, tokens: ["zoox"] },
  { name: "Lucid Motors", tier: 2, tokens: ["lucidmotors"] },
  { name: "HPE", tier: 2, tokens: ["hpe~wd5~acjobsite", "hpe~wd5~Jobsathpe"] },
  { name: "Blackrock", tier: 2, tokens: ["blackrock~wd1~BlackRock_Professional"] },
  { name: "Instacart", tier: 2, tokens: ["instacart"] },
  { name: "Twitch", tier: 2, tokens: ["twitch"] },
  // Added 2026-12-28 (round 2), on the same checks as the tier-1 additions.
  { name: "Leidos", tier: 2, tokens: ["leidos~wd5~External"] },
  { name: "CACI", tier: 2, tokens: ["caci~wd1~External"] },
  { name: "SAIC", tier: 2, tokens: ["eihu~us8~CX_1"] },
  { name: "Amentum", tier: 2, tokens: ["pae~wd1~Amentum_Careers"] },
  { name: "Applied Materials", tier: 2, tokens: ["amat~wd1~External"] },
  { name: "GE Vernova", tier: 2, tokens: ["gevernova~wd5~Vernova_ExternalSite"] },
  { name: "ABB", tier: 2, tokens: ["abb~wd3~external_career_page"] },
  { name: "Danaher", tier: 2, tokens: ["danaher~wd1~DanaherJobs"] },
  { name: "Maersk", tier: 2, tokens: ["maersk~wd3~Maersk_Careers"] },
  { name: "Okta", tier: 2, tokens: ["okta"] },
  { name: "Zscaler", tier: 2, tokens: ["zscaler"] },
  { name: "Carvana", tier: 2, tokens: ["carvana"] },
  { name: "Ryder", tier: 2, tokens: ["ryder~wd5~RyderCareers"] },
  { name: "Marsh", tier: 2, tokens: ["mmc~wd1~MMC"] },
  { name: "Providence", tier: 2, tokens: ["evac~us2~CX_1"] },
  { name: "BMO", tier: 2, tokens: ["bmo~wd3~External"] },
  { name: "Harvey", tier: 2, tokens: ["harvey"] },
  { name: "Glean", tier: 2, tokens: ["gleanwork"] },
  { name: "Ramp", tier: 2, tokens: ["ramp"] },
  { name: "Gusto", tier: 2, tokens: ["gusto"] },
  { name: "Chime", tier: 2, tokens: ["chime"] },
  { name: "SoFi", tier: 2, tokens: ["sofi"] },
  { name: "Affirm", tier: 2, tokens: ["affirm"] },
  { name: "Wise", tier: 2, tokens: ["Wise"] },
  { name: "Monzo", tier: 2, tokens: ["monzo"] },
  { name: "Canva", tier: 2, tokens: ["Canva"] },
  { name: "Peloton", tier: 2, tokens: ["peloton"] },
  { name: "Roblox", tier: 2, tokens: ["roblox"] },
  { name: "Riot Games", tier: 2, tokens: ["riotgames"] },
  { name: "Epic Games", tier: 2, tokens: ["epicgames"] },
  { name: "HubSpot", tier: 2, tokens: ["hubspotjobs"] },
  { name: "Discord", tier: 2, tokens: ["discord"] },
  { name: "Vercel", tier: 2, tokens: ["vercel"] },
  { name: "Replit", tier: 2, tokens: ["replit"] },
  { name: "Walmart", tier: 2, tokens: ["Walmart30"] },
];
