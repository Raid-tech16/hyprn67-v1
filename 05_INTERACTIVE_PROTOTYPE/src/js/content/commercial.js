// Commercial Portal content (M6 CP2). Text only: no figures (every number on the page comes from the shared financial
// projection) and no prices. Each item names its source:
//   SRC-04  TK-HEH BMC Workshop 1, revised working draft (the governing BMC source; five blocks plus the Gentari note)
//   SRC-02  group report, section 5 guidance (used for the four blocks SRC-04 does not develop: marked "Proposed addition")
//   D#      Director decisions for M6 (D7 revenue, D9 warranty, D10 estimate, D12 no component prices, D13 complementary)
// Everything here describes a PROPOSED business arrangement. No partnership, distribution agreement, customer
// commitment, price, fee, warranty term or approval exists.

export const SRC = Object.freeze({
  "SRC-04": "BMC Workshop 1, revised working draft",
  "SRC-02": "Group report, section 5",
  "Director": "Director decision, M6",
  "Proposed": "Proposed addition (not in SRC-04)"
});

export const VIEWS = Object.freeze([["ecosystem", "Ecosystem"], ["deploy", "Deployment"], ["model", "Business model"], ["pathway", "Pilot & support"]]);

// Named narrative states for M7 orchestration: view + focus block. Values are read from the live projection.
export const COM_STATES = Object.freeze([
  { id: "need", view: "ecosystem", focus: "need", title: "Customer and infrastructure need" },
  { id: "ecosystem", view: "ecosystem", focus: "flow", title: "Proposed commercial ecosystem" },
  { id: "value", view: "ecosystem", focus: "value", title: "Value delivery" },
  { id: "configure", view: "deploy", focus: "configure", title: "Deployment configuration" },
  { id: "model", view: "model", focus: "revenue", title: "Commercial model" },
  { id: "feasibility", view: "model", focus: "feasibility", title: "Current estimate and conditional target" },
  { id: "pathway", view: "pathway", focus: "journey", title: "Pilot-to-adoption pathway" },
  { id: "relationship", view: "pathway", focus: "relationship", title: "Long-term customer relationship" }
]);

export const PROPOSED_NOTE = "No partnership, distribution agreement or customer commitment exists. Gentari's role and all commercial terms are subject to agreement.";

export const NEED = Object.freeze({
  lead: "Highway concessionaires operate and maintain long guardrail corridors, but integrated, site-specific information at the roadside is limited.",
  points: [
    { k: "One customer", v: "Highway concessionaires", src: "SRC-04", ref: "p.1" },
    { k: "One decision", v: "Roadside deployment and management", src: "SRC-04", ref: "p.1" },
    { k: "One data gap", v: "Integrated site-specific information", src: "SRC-04", ref: "p.1" }
  ],
  context: { text: "PLUS reports about 3,600 km of guardrail barriers in its asset inventory: a possible base for investigation, contingent on site conditions and technical suitability.", src: "SRC-02", ref: "§5.1, citing PLUS Malaysia Berhad (2024)" },
  position: { text: "HYPRN-67 is proposed as a complementary roadside system for selected locations. It does not replace CCTV, highway lighting, existing traffic monitoring or established road-safety infrastructure.", src: "SRC-02", ref: "§5.1; Director D13" }
});

// Ecosystem: actors in order, and what passes between neighbours.
export const ACTORS = Object.freeze([
  { id: "tkheh", name: "TK-HEH", role: "Technology and solution provider", does: "Designs and supplies HYPRN-67 and provides technical support, subject to agreement.", status: "Project team", src: "SRC-04", ref: "p.1, p.5" },
  { id: "gentari", name: "Gentari", role: "Proposed sole distributor", does: "Distribution and B2B sales; handles commercial enquiries. Scope, territory and responsibilities must be agreed.", status: "Proposed, not agreed", src: "SRC-04", ref: "p.4, p.7" },
  { id: "concessionaire", name: "Highway concessionaires", role: "Target paying customers", does: "Management and procurement approve expenditure; operations and engineering teams assess suitability. PLUS, PROLINTAS and ANIH are potential customers, not confirmed buyers.", status: "Target segment", src: "SRC-04", ref: "p.2" },
  { id: "tmc", name: "TMC operators", role: "Operational users", does: "Receive alerts and system status and coordinate maintenance. Physical servicing is by authorised personnel.", status: "Operational user", src: "SRC-04", ref: "p.2" },
  { id: "roadusers", name: "Road users", role: "Beneficiaries", does: "Receive relevant safety and roadwork information. Not the paying customer.", status: "Beneficiary", src: "SRC-04", ref: "p.2" }
]);
export const FLOWS = Object.freeze([
  { from: "tkheh", to: "gentari", text: "Distribution rights (proposed) and product supply" },
  { from: "gentari", to: "concessionaire", text: "Quotation, sales and commercial support" },
  { from: "concessionaire", to: "tmc", text: "Deployed system and authorised access" },
  { from: "tmc", to: "roadusers", text: "Relevant warnings through approved channels" }
]);
export const MONEY_NOTE = "Per unit, from the shared cost model. The distributor's margin is retained by the distributor and is not TK-HEH revenue (SRC-04 p.6).";
export const EQUITY_NOTE = "Performance-based equity (the distributor earning shares on agreed sales milestones) is a proposed interpretation and unconfirmed. Equity is not revenue (SRC-04 p.7; Director D7).";

export const VALUES = Object.freeze([
  { id: "risk", title: "Risk reduction", what: "Impact sensors and supplementary LED warnings support awareness of detected guardrail impacts and selected low-visibility locations.", who: "TMC can prioritise response; road users receive relevant warnings.", caveat: "Safety improvement requires validation.", link: ["tmc", "See it in the TMC Command Centre"], src: "SRC-04", ref: "p.3" },
  { id: "decision", title: "Integrated decision support", what: "Central monitoring combines site-specific energy and operational information. Alert communication with MySiRENS is proposed, subject to integration approval.", who: "Concessionaire operations and the TMC.", caveat: "Integration is proposed only.", link: ["tmc", "See it in the TMC Command Centre"], src: "SRC-04", ref: "p.3" },
  { id: "om", title: "Highway operation and maintenance", what: "System status and replaceable components support inspection and servicing decisions. Planned roadwork information comes from authorised concessionaire sources.", who: "Asset management and maintenance teams.", caveat: "Maintenance benefit is to be demonstrated through life-cycle assessment.", link: ["costing", "See life-cycle cost in Costing"], src: "SRC-04", ref: "p.3" },
  { id: "tech", title: "Enabling technology", what: "Thermoelectric and piezoelectric harvesting aim to supply selected low-power functions.", who: "Supports the three customer values; not a value on its own.", caveat: "Actual energy yield requires validation; the Lab shows modelled values.", link: ["lab", "See the modelled energy balance in the Engineering Lab"], src: "SRC-04", ref: "p.3" }
]);

// How the blocks connect (SRC-04 p.8): one row per customer value.
export const BMC_ROWS = Object.freeze([
  { value: "Risk reduction", channel: "Installation and handover", relationship: "Automated alerts", revenue: "Asset sale" },
  { value: "Integrated decision support", channel: "Digital platform", relationship: "Self-service and automated services", revenue: "Subscription" },
  { value: "Highway operation and maintenance", channel: "After-sales support", relationship: "Dedicated assistance", revenue: "Usage fee and spare parts" },
  { value: "Suitable deployment", channel: "Pilot evaluation", relationship: "Co-creation", revenue: "Assessment fee, if charged" },
  { value: "Wider market access", channel: "Distribution through the proposed distributor", relationship: "Long-term support", revenue: "Product sales; conditional licence fee" }
]);
export const BMC_ROWS_SRC = { src: "SRC-04", ref: "p.8" };

// The nine blocks. "sourced": developed in SRC-04. "proposed": categories from SRC-02 §5.2 guidance, not yet developed or
// validated by the group's BMC. "link": where the website already shows the detail.
export const BMC_BLOCKS = Object.freeze([
  { id: "segments", title: "Customer segments", basis: "sourced", src: "SRC-04", ref: "p.2", text: "Niche B2B market: highway concessionaires as buyers; operations and asset management as decision-makers; the TMC as operational user; road users as beneficiaries." },
  { id: "value", title: "Value propositions", basis: "sourced", src: "SRC-04", ref: "p.3", text: "Risk reduction, integrated decision support, and highway operation and maintenance, enabled by hybrid energy harvesting." },
  { id: "channels", title: "Channels", basis: "sourced", src: "SRC-04", ref: "p.4", text: "Awareness (own and partner), evaluation through digital demonstrations and controlled pilots, purchase through the proposed distributor, delivery by partner and technical team, after-sales support." },
  { id: "relationships", title: "Customer relationships", basis: "sourced", src: "SRC-04", ref: "p.5", text: "Win through demonstrations and pilots, keep through support and monitoring, grow through additional suitable deployments." },
  { id: "revenue", title: "Revenue streams", basis: "sourced", src: "SRC-04", ref: "p.6", text: "Asset sale (modelled here), subscription and usage fees (qualitative), licensing (conditional). Equity is not revenue." },
  { id: "partnerships", title: "Key partnerships", basis: "mixed", src: "SRC-04", ref: "p.7; SRC-02 §5.2.8", text: "The proposed sole distribution arrangement (SRC-04). Categories still to evaluate (SRC-02): concessionaires as pilot-site providers; highway authorities for approvals; technology suppliers; installation contractors; research institutions; telecommunications and software providers. No partner has been engaged." },
  { id: "activities", title: "Key activities", basis: "proposed", src: "Proposed", ref: "SRC-02 §5.2.7", text: "Research and development; testing and validation; manufacturing and assembly; site assessment and installation; system integration; operation and monitoring; maintenance and improvement; commercial and project management, including quantity-surveying cost planning." },
  { id: "resources", title: "Key resources", basis: "proposed", src: "Proposed", ref: "SRC-02 §5.2.6", text: "Physical (harvesting, sensing, storage and communication hardware; installation tools); technical (design, firmware, monitoring software, documented engineering and cost models); people; funding for testing and pilots; site data, subject to access permissions." },
  { id: "costs", title: "Cost structure", basis: "proposed", src: "Proposed", ref: "SRC-02 §5.2.9", text: "Modelled on this website, in aggregate: manufacturing, deployment CAPEX, operating, replacement and end-of-life costs. Not yet modelled: research and development, certification and approvals, and business development.", link: ["costing", "Costing & Decision Simulator"] }
]);
export const BASIS_LABEL = Object.freeze({ sourced: "Sourced (SRC-04)", mixed: "Sourced, with proposed additions", proposed: "Proposed addition" });

// Revenue model (Director D7; SRC-04 p.6). Only the asset sale is modelled; no other stream has an approved rate.
export const REVENUE = Object.freeze([
  { id: "asset", title: "Asset sale", status: "modelled", payer: "Concessionaires, through the proposed distributor", offer: "Hardware and spare parts, per order", pricing: "Fixed list or volume-dependent; final price not established" },
  { id: "subscription", title: "Subscription", status: "qualitative", payer: "Concessionaires", offer: "Continuous monitoring access and platform support, monthly or annually", pricing: "No rate established" },
  { id: "usage", title: "Usage fee", status: "qualitative", payer: "Concessionaires or the distributor", offer: "Separately contracted site assessment, installation or servicing, per site or visit", pricing: "No rate established" },
  { id: "licensing", title: "Licensing", status: "conditional", payer: "The distributor", offer: "Agreed IP or commercialisation rights", pricing: "Only if a separate monetary fee or royalty is agreed" },
  { id: "equity", title: "Performance-based equity", status: "not-revenue", payer: "—", offer: "Shares earned on agreed sales milestones (proposed interpretation)", pricing: "Not revenue" }
]);
export const REVENUE_STATUS = Object.freeze({ modelled: "Modelled", qualitative: "Qualitative", conditional: "Conditional", "not-revenue": "Not revenue" });
export const REVENUE_RULES = Object.freeze([
  "The distributor's margin is retained by the distributor and is not counted as TK-HEH revenue.",
  "Bundled services are not counted twice.",
  "No selling prices, fees or willingness-to-pay evidence have been established (SRC-04 p.6)."
]);

// Customer journey (SRC-04 channels and relationships; SRC-02 §5.2.4 and §5.7). Lead parties are as proposed.
export const JOURNEY = Object.freeze([
  { id: "feasibility", title: "Feasibility assessment", lead: "TK-HEH technical team with the concessionaire's operations and engineering teams", what: "Review requirements, identify suitable guardrail sections, check compatibility and site conditions, identify regulatory considerations and prepare an initial cost plan.", output: "Feasibility findings and initial cost plan", link: ["costing", "Costing"], src: "SRC-02", ref: "§5.2.4(1), §5.7 Stage 1" },
  { id: "configure", title: "Deployment configuration", lead: "The concessionaire, with the proposed distributor", what: "Set deployment scale, nodes and gateways, and review indicative CAPEX and life-cycle cost.", output: "Indicative Deployment Estimate (non-binding)", link: ["deploy", "Deployment configurator"], src: "SRC-04", ref: "p.4 Evaluation; Director D10" },
  { id: "pilot", title: "Pilot proposal", lead: "Concessionaire and TK-HEH jointly", what: "Plan a controlled pilot at an authorised location; agree performance indicators and access to operational information; obtain approvals.", output: "Pilot plan, agreed indicators and approvals", src: "SRC-02", ref: "§5.2.4(2), §5.7 Stage 3" },
  { id: "install", title: "Installation and commissioning", lead: "Distribution partner and TK-HEH technical team, with the concessionaire and its maintenance contractor", what: "Safe installation, system configuration, acceptance testing and authorised TMC access.", output: "Commissioned system and handover", src: "SRC-04", ref: "p.4 Delivery; SRC-02 §5.2.4(3)" },
  { id: "monitor", title: "Operational monitoring", lead: "TMC operators", what: "Site-specific alerts and system status; periodic reporting of energy, availability, sensor events and maintenance needs.", output: "Operational information for decisions", link: ["tmc", "TMC Command Centre"], src: "SRC-04", ref: "p.5; SRC-02 §5.2.4(5)" },
  { id: "support", title: "Long-term maintenance and support", lead: "Named contact: the distributor for commercial enquiries, TK-HEH for technical issues (subject to agreement)", what: "Servicing, troubleshooting, software updates and replacement component requests; pilot and site feedback refine the existing solution.", output: "Continued operation; further suitable deployments", link: ["lifecycle", "Lifecycle & Customer Support"], src: "SRC-04", ref: "p.4 After sales, p.5" }
]);
// The proposed commercial pathway as the story tells it (M7 CP4, Director 4.7): from the technology provider to the road.
// actor: an ACTORS entry (its name and role are used); a step without an actor names its own party.
export const PATHWAY = Object.freeze([
  Object.freeze({ id: "tkheh", actor: "tkheh", text: "Designs and supplies HYPRN-67" }),
  Object.freeze({ id: "gentari", actor: "gentari", text: "B2B engagement and product sales" }),
  Object.freeze({ id: "concessionaire", actor: "concessionaire", text: "A pilot, then the adoption decision and procurement" }),
  Object.freeze({ id: "tmc", actor: "tmc", text: "Operates the corridor and its alerts" }),
  Object.freeze({ id: "support", actor: null, name: "Maintenance and support", role: "Authorised personnel", text: "Scheduled servicing and technical support" }),
  Object.freeze({ id: "roadusers", actor: "roadusers", text: "Guidance and warnings on the road" })
]);
export const PATHWAY_NOTE = "Product sales through the proposed distributor; licensing only if a separate fee is agreed. Proposed only: no partnership, distribution agreement or customer commitment exists.";
export const GATE = Object.freeze({ text: "After the pilot, results are compared with the technical and commercial criteria: continue, modify the design, test further or discontinue.", src: "SRC-02", ref: "§5.7 Stage 4" });

export const PILOT = Object.freeze({
  lead: "A controlled field pilot evaluates performance under real environmental and traffic conditions, without assuming the system is ready for wider installation.",
  collect: ["Temperature differences", "Vibration characteristics", "Harvested energy", "Energy consumption", "Storage performance", "System availability", "Sensor events", "Communication performance", "Maintenance requirements", "Installation observations"],
  prerequisites: ["Relevant approvals from the responsible authorities", "Coordination with the concessionaire", "Installation that does not compromise guardrail safety or normal highway operations"],
  notSet: "Pilot duration, indicator thresholds, cost sharing and responsibilities are not set; they are to be agreed.",
  src: "SRC-02", ref: "§5.7 Stages 3–4"
});

export const SERVICES = Object.freeze([
  { id: "supply", title: "Hardware supply", what: "HYPRN-67 units, gateways and spare parts through the proposed distributor.", revenue: "Asset sale · modelled" },
  { id: "install", title: "Installation and commissioning", what: "Site assessment, installation, integration and acceptance testing, separately contracted.", revenue: "Usage fee · qualitative" },
  { id: "monitor", title: "Monitoring and platform support", what: "Continuous monitoring access, alerts and periodic performance reporting.", revenue: "Subscription · qualitative" },
  { id: "maintain", title: "Maintenance and technical support", what: "Inspection, troubleshooting, software updates and component replacement.", revenue: "Usage fee and spare parts · qualitative" }
]);
export const SERVICES_NOTE = "Proposed service packages (SRC-04 p.6; SRC-02 §5.2.4). No scope, service level, response time or price is set.";
export const WARRANTY_NOTE = "Warranty terms are proposed and subject to agreement. No warranty allowance is set in the cost model (Director D9).";

export const RELATIONSHIP = Object.freeze({
  stages: [["Win", "Demonstrations and pilots"], ["Keep", "Support and monitoring"], ["Grow", "Additional suitable deployments"]],
  types: [
    ["Dedicated personal assistance", "A named contact for each concessionaire; the distributor handles commercial enquiries and TK-HEH technical issues, subject to agreement."],
    ["Automated services", "Authorised TMC staff receive site-specific alerts and system status; road users receive relevant warnings through approved channels."],
    ["Self-service", "Authorised staff access monitoring information and technical documentation, or submit replacement requests."],
    ["Co-creation", "Concessionaires and the TMC contribute site information and pilot feedback to refine the existing solution, not to add modules."]
  ],
  src: "SRC-04", ref: "p.5"
});

export const FAQ = Object.freeze([
  ["Is Gentari a confirmed partner?", "No. Gentari is the proposed sole distributor in the group's business model. No partnership, distribution agreement or investment exists."],
  ["Are the named concessionaires committed customers?", "No. PLUS, PROLINTAS and ANIH are potential customers, not confirmed buyers."],
  ["Is the selling price final?", "No. The selling price in the cost model is the approved target selling price for the pilot (a planning target, not a market-validated price). The separate conditional commercial scenario is a discussion figure, not an approved price."],
  ["Can I order or pay here?", "No. The portal produces an Indicative Deployment Estimate only. There is no ordering, payment or customer data collection."],
  ["Does HYPRN-67 replace CCTV or highway lighting?", "No. It is proposed as a complementary roadside system for selected locations."],
  ["How much energy does it harvest?", "Energy yield is modelled, not measured. The Engineering Lab shows the modelled balance; field validation is required."],
  ["What does the estimate include?", "Equipment at the target selling price, gateways, installation, commissioning, traffic management and mobilisation, plus operating, replacement and end-of-life costs over the study period, in aggregate. Contingency is shown separately as a sensitivity."],
  ["What does it exclude?", "Warranty allowance (not set), taxes and duties (input tax treatment is mixed or unclear), site-specific civil or electrical works, approvals and certification, and financing."],
  ["Is a warranty included?", WARRANTY_NOTE],
  ["Is equity revenue?", "No. A performance-based equity incentive, if agreed, is not sales or licensing income."],
  ["Who supports the system after installation?", "As proposed: the distributor for commercial enquiries and TK-HEH for technical issues, subject to agreement. Lifecycle support is covered in the Lifecycle & Customer Support section."]
]);

// Indicative Deployment Estimate (Director D10): text blocks; every figure is inserted from the projection.
export const ESTIMATE = Object.freeze({
  title: "Indicative Deployment Estimate",
  notice: "Non-binding indicative estimate. Not a quotation, commercial offer or price commitment. Calculated from provisional model inputs; aggregate figures only.",
  capexScope: "Equipment at the provisional selling price; gateway equipment and installation; node installation and commissioning labour; traffic management; mobilisation. Contingency is excluded from the headline and shown as a sensitivity.",
  opexScope: "Inspection labour; traffic management for inspection; gateway backhaul; expected lens damage. Replacement campaigns and end-of-life are included in the life-cycle cost; no per-event replacement cost is shown.",
  assumptions: [
    "Target selling price: the approved planning target for the pilot (Assumed), not a market-validated price.",
    "Distribution through Gentari is proposed and not agreed.",
    "Replacement intervals are Assumed (no verified cycle-life or failure data).",
    "Traffic-management rate is Assumed, with no source; it is the largest life-cycle cost driver.",
    "Costs are in real terms at the stated discount rate over the stated study period."
  ],
  exclusions: [
    "Warranty allowance (not set; terms to be agreed).",
    "Taxes and duties (input tax treatment is mixed or unclear).",
    "Site-specific civil or electrical works.",
    "Approvals, certification and compliance assessment.",
    "Financing costs.",
    "Any manufacturing cost target: the conditional commercial target is a separate scenario and does not change this estimate."
  ],
  footer: "HYPRN-67 · TK-HEH group project. Computational estimate from the project's cost engine; not physically or commercially validated. No personal or customer data is recorded."
});
