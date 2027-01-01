/**
 * The English of every label the poster pages pick by a value (employment
 * types, durations, work kinds, skills, field errors). The keys live under
 * selfPost.* in the self-post shard; these are their defaults, and a test
 * holds each equal to the shard's English.
 */
export const EMPLOYMENT_LABELS: Readonly<Record<string, string>> = {
  full_time: "Full-time", part_time: "Part-time", contract: "Contract", temporary: "Temporary", internship: "Internship",
};
export const WORK_MODE_LABELS: Readonly<Record<string, string>> = { onsite: "On-site", hybrid: "Hybrid", remote: "Remote" };
export const PERIOD_LABELS: Readonly<Record<string, string>> = { hour: "per hour", day: "per day", week: "per week", month: "per month", year: "per year" };
export const DURATION_LABELS: Readonly<Record<string, string>> = { lt_1w: "Up to a week", "1_4w": "1 to 4 weeks", "1_3m": "1 to 3 months", gt_3m: "More than 3 months" };
export const WORK_TYPE_LABELS: Readonly<Record<string, string>> = {
  agent_llm_app: "An agent or LLM app", rag_search: "RAG or AI search", fine_tune_eval: "Fine-tuning or evaluation",
  ml_model: "A machine-learning model", data_pipeline_labelling: "A data pipeline or labeling", automation_workflow: "An automation or workflow",
  prototype_mvp: "A prototype or MVP", web: "Website or web app", mobile: "Mobile app", design: "Design", writing: "Writing",
  data_analysis: "Data analysis", other: "Something else",
};
export const SKILL_LABELS: Readonly<Record<string, string>> = {
  python: "Python", typescript: "TypeScript", javascript: "JavaScript", react: "React", node: "Node.js", sql: "SQL",
  llm_apps: "LLM apps", prompt_engineering: "Prompt engineering", rag: "RAG", vector_search: "Vector search",
  fine_tuning: "Fine-tuning", evaluation: "Model evaluation", agents: "AI agents", mlops: "MLOps", computer_vision: "Computer vision",
  nlp: "Natural language processing", data_engineering: "Data engineering", data_labelling: "Data labeling", analytics: "Analytics",
  automation: "Automation", api_integration: "API integration", mobile_dev: "Mobile development", ui_design: "UI design",
  technical_writing: "Technical writing",
};
export const CLOSE_LABELS: Readonly<Record<string, string>> = { filled: "Filled", no_longer: "No longer hiring", mistake: "Posted by mistake" };

/** Field errors (selfPost.errors.<code>). */
export const ERROR_LABELS: Readonly<Record<string, string>> = {
  individualRole: "Individuals can post projects only. Choose a project, or post as an employer.",
  titleLength: "Use {{min}} to {{max}} characters for the title.",
  titleLink: "Take the link out of the title.",
  titleEmail: "Take the email address out of the title.",
  titlePhone: "Take the phone number out of the title.",
  titleEmoji: "Take the emoji out of the title.",
  titleMoney: "Put pay in the pay fields, not the title.",
  titleBang: "Take the \"!!\" out of the title.",
  descriptionLength: "Write {{min}} to {{max}} characters. You have {{now}}.",
  tooManyLinks: "Use at most {{max}} links in the description.",
  expiry: "Choose 7, 14 or 30 days.",
  hoursRange: "Enter {{min}} to {{max}} hours a week.",
  hoursNeeded: "A rate budget needs the hours a week.",
  employmentType: "Choose the employment type.",
  applyOne: "Give one way to apply: a link or an email address.",
  shouting: "Too much of the description is in capitals. Write it in normal case.",
  symbols: "The description has too many symbols. Use plain sentences and \"- \" bullets.",
  workMode: "Choose on-site, hybrid or remote.",
  countryRequired: "Choose the country.",
  cityRequired: "Enter the city or region.",
  applicantsRequired: "Choose at least one country you hire in.",
  countryUnknown: "Choose a country from the list.",
  cityJunk: "Use the place name only, with no link, email or phone number.",
  euNotYet: "Work in the EU or EEA can't be posted yet. We are opening there later.",
  payRequired: "Add a pay range. Every post states its pay.",
  payNumbers: "Enter amounts as numbers, like 80000.",
  payPositive: "The amount must be more than 0. Unpaid work can't be posted.",
  payOrder: "The top of the range can't be below the bottom.",
  currency: "Choose the currency.",
  period: "Choose how often this is paid.",
  benefitsRequired: "Work in this state needs a line about benefits and other pay.",
  ontarioSpread: "In Ontario the range can span at most CAD 50,000 when the top is CAD 200,000 or less.",
  answerRequired: "Answer this question. Ontario requires it.",
  budgetRequired: "Add a budget. Every project states what it pays.",
  budgetType: "Choose a fixed budget or a rate.",
  ratePer: "Choose per hour or per day.",
  individualCap: "Individuals can post budgets up to USD 25,000. Lower the budget, or post from a company email.",
  applyUrlShape: "Use a full https:// link to the application page.",
  descriptionLinkShape: "A link in the description can't be used. Use plain https:// links.",
  shortener: "Use the full link, not a link shortener, so applicants can see where it goes.",
  shortenerText: "Take the shortened link out of the description. Use the full link.",
  chatApp: "Applications can't go through a chat app. Use your careers page or an email address.",
  chatAppText: "Take the chat-app link out of the description. Applicants are never sent to a chat app.",
  ownHost: "The apply link must go to your own site or your hiring system, not to Resume Booster.",
  applyEmailShape: "Enter one plain email address.",
  workTypeRequired: "Choose the kind of work.",
  skillsRequired: "Pick at least one skill.",
  durationRequired: "Choose how long the project runs.",
  regionRequired: "Choose the state or province.",
  rule: "This doesn't meet the posting rules (rule {{rule}}).",
};

/** The owner's decision reasons (design §5), shown on a rejected or removed post (selfPost.reasons.<code>). */
export const REASON_LABELS: Readonly<Record<string, string>> = {
  misleading_pay: "The pay shown was misleading.",
  apply_link: "The apply link didn't go to the employer or a hiring system.",
  fees: "Applicants were asked to pay something.",
  personal_data: "Applicants were asked for personal data too early.",
  discriminatory: "The post excluded people on protected grounds.",
  duplicate: "The same job is already on the board.",
  not_real: "We couldn't confirm the job is real.",
  prohibited: "This kind of work can't be posted.",
  not_authorised: "The employer told us the post wasn't authorised.",
  other: "Other (see the email we sent)",
};

/** What each automatic check looks for, named to the poster on a refusal (selfPost.rules.<rule>; DSA Art. 17: the rule, and that it was automated). */
export const RULE_LABELS: Readonly<Record<string, string>> = {
  I1: "individuals can post projects only",
  Q1: "title, description or form details",
  Q2: "capitals or symbols in the description",
  L1: "where the work is",
  L2: "a place we don't recognise",
  G1: "work in the EU or EEA, which can't be posted yet",
  P1: "a missing or unreadable pay range",
  M10: "pay-transparency rules where the work is",
  PB1: "a missing or unreadable budget",
  PB3: "a budget with no money in it",
  PJ11: "the budget limit for individuals",
  A1: "the shape of a link",
  A2: "a link shortener",
  A3: "a chat-app link",
  A4: "where the apply link goes",
  A8: "the apply email address",
  M1: "fees asked of applicants",
  M2: "receiving or forwarding money or parcels",
  M3: "crypto asked of applicants",
  M7: "adult or illegal work",
  PJ1: "unpaid test work",
  PJ3: "paying to apply",
  PJ4: "pay in crypto with a deposit",
  PJ7: "renting accounts or using someone's identity",
  PJ8: "task-and-top-up schemes",
  PJ9: "doing someone's academic work",
  PJ10: "unlawful AI work",
  D1: "a job already on the board from your careers site",
  D2: "the same job already posted",
  T4: "a paused account or a blocked domain",
  OWNER: "a phrase our reviewers have blocked",
};
