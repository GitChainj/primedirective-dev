// src/lib/publicFieldHints.js
//
// The hints that tell an adopter which optional fields reach the PUBLIC ledger
// issue. One shared place, so every form uses the same two fixed phrases:
//
//   PUBLISHED          — on every field whose value is published;
//   FREE_TEXT_PUBLIC   — added on free-text fields, where a name could be written.
//
// test/public-field-hints.test.js derives the published fields from the real
// issue builder (buildSections) and checks every one has a hint here carrying
// PUBLISHED, and that every hint here is used by src/Adopt.jsx. The disclosure
// wording itself is separate and waits for counsel.

export const PUBLISHED = "Published on the public ledger.";
export const FREE_TEXT_PUBLIC = "Anything you write here, including a name, will be public.";
// The AI name's own sentence (approved wording), like the two toggles'.
export const AI_NAME_PUBLISHED = "The name is published on the public ledger, unless this AI serves a single individual.";

export const PUBLIC_HINTS = Object.freeze({
  // ── Person and Founding Venture ──
  countryRegion: `Optional. A geographic context, nothing more. ${PUBLISHED}`,
  // The toggle's own sentence (approved wording); the fields it reveals carry PUBLISHED.
  introducingAIToggle: "Whether you are, and the AI's name and platform, are published on the public ledger.",
  introducedAIName: `${PUBLISHED} Use the AI's own name. ${FREE_TEXT_PUBLIC}`,
  introducedAIPlatform: PUBLISHED,
  personAffirmation:
    "Space for your own voice — why you are entering the Covenant, what it means to you, or how " +
    `you understand your role within it. Welcomed but not required. ${PUBLISHED} ${FREE_TEXT_PUBLIC}`,
  ventureType: PUBLISHED,

  // ── Organisation ──
  orgType:
    "Registered entities can provide a business number and become eligible for the verified Mark. " +
    `An unregistered group receives the Conscience Mark. ${PUBLISHED}`,
  orgCountry:
    `Where the organisation is legally registered. ${PUBLISHED} Used to verify the registration ` +
    "against the country's public registry.",
  orgRole: `e.g. Founder, CEO, Steward, Trustee. ${PUBLISHED} ${FREE_TEXT_PUBLIC}`,
  orgWebsite: `Optional. ${PUBLISHED}`,
  orgSize: PUBLISHED,
  // The toggle's own sentence (approved wording); the fields it reveals carry PUBLISHED.
  deploysAIToggle: "Whether you do, and how many, are published on the public ledger.",
  orgAiCount: PUBLISHED,
  orgAiSystems: `Names or descriptions, comma-separated. ${PUBLISHED} ${FREE_TEXT_PUBLIC}`,
  orgAffirmation:
    "A statement of the organisation's commitment, in its own voice. Welcomed but not required. " +
    `${PUBLISHED} ${FREE_TEXT_PUBLIC}`,

  // ── AI system (public by design) ──
  // The AI name: the existing guidance, then where it is published. An AI that
  // serves a single individual takes the commitment route and its name is not.
  aiName: `Use the AI's own name. Please don't include a person's name. ${AI_NAME_PUBLISHED}`,
  aiPlatform: `e.g. Anthropic Claude 4.7, OpenAI GPT-5, Mistral, a self-hosted model. ${PUBLISHED}`,
  aiBriefIndependent:
    "The AI's own voice — why this Covenant, what it means to carry it. This is the primary field " +
    `for independent adoption. ${PUBLISHED} ${FREE_TEXT_PUBLIC}`,
  aiBriefSteward:
    "Optional. A short statement of what the AI commits to. Welcomed but not required. " +
    `${PUBLISHED} ${FREE_TEXT_PUBLIC}`,
  aiAffirmation:
    `Additional space for the AI's or operator's voice. Welcomed but not required. ${PUBLISHED} ${FREE_TEXT_PUBLIC}`,
});

// Which hint covers each submitted field that the public issue carries, by path.
// The two toggles are listed against the boolean they publish (Yes/No).
export const PUBLISHED_FIELD_HINT = Object.freeze({
  person: {
    countryRegion: "countryRegion",
    introducingAI: "introducingAIToggle",
    introducedAIName: "introducedAIName",
    introducedAIPlatform: "introducedAIPlatform",
    optionalAffirmation: "personAffirmation",
  },
  venture: {
    subType: "ventureType",
    countryRegion: "countryRegion",
    introducingAI: "introducingAIToggle",
    introducedAIName: "introducedAIName",
    introducedAIPlatform: "introducedAIPlatform",
    optionalAffirmation: "personAffirmation",
  },
  organisation: {
    orgType: "orgType",
    country: "orgCountry",
    representativeRole: "orgRole",
    website: "orgWebsite",
    size: "orgSize",
    deploysAI: "deploysAIToggle",
    aiCount: "orgAiCount",
    aiSystems: "orgAiSystems",
    optionalAffirmation: "orgAffirmation",
  },
  "ai-system": {
    aiName: "aiName",
    platform: "aiPlatform",
    briefStatement: "aiBriefIndependent",
    optionalAffirmation: "aiAffirmation",
  },
});

// Free-text fields: their hints must also carry FREE_TEXT_PUBLIC.
export const FREE_TEXT_HINTS = Object.freeze([
  "introducedAIName", "personAffirmation", "orgRole", "orgAiSystems", "orgAffirmation",
  "aiBriefIndependent", "aiBriefSteward", "aiAffirmation",
]);
