// Every optional field that reaches the PUBLIC ledger issue tells the adopter so.
//
// The published fields are not listed by hand: they are found by submitting a
// distinct sentinel in every form field and seeing which sentinels the real
// issue builder (buildSections) writes into the public body. Each one must have
// a hint in src/lib/publicFieldHints.js carrying the fixed phrase PUBLISHED, and
// every free-text one must also carry FREE_TEXT_PUBLIC. Every hint must be used
// by src/Adopt.jsx. Each test names the branch it exercises.

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { buildSections } from "../api/_lib/adoptionCore.js";
import {
  PUBLISHED, FREE_TEXT_PUBLIC, AI_NAME_PUBLISHED, PUBLIC_HINTS, PUBLISHED_FIELD_HINT, FREE_TEXT_HINTS,
} from "../src/lib/publicFieldHints.js";

const REPO = path.resolve(import.meta.dirname, "..");
const ADOPT_JSX = fs.readFileSync(path.join(REPO, "src", "Adopt.jsx"), "utf8");

// Every form field, each with its own sentinel value. Booleans are switched on
// so the fields they reveal are written too; their own published value is the
// Yes/No line, detected separately below.
const S = (k) => `ZZ${k}ZZ`;
const FIELDS = {
  person: {
    fullName: S("fullName"), email: "p@example.org", countryRegion: S("countryRegion"),
    introducingAI: true, introducedAIName: S("introducedAIName"), introducedAIPlatform: S("introducedAIPlatform"),
    optionalAffirmation: S("optionalAffirmation"),
  },
  venture: {
    fullName: S("fullName"), representativeName: S("representativeName"), email: "v@example.org",
    subType: "solopreneur", tier: "venture", countryRegion: S("countryRegion"),
    introducingAI: true, introducedAIName: S("introducedAIName"), introducedAIPlatform: S("introducedAIPlatform"),
    optionalAffirmation: S("optionalAffirmation"),
  },
  organisation: {
    organisationName: S("organisationName"), orgType: "registered-company", country: S("country"),
    businessNumber: S("businessNumber"), representativeName: S("representativeName"),
    representativeRole: S("representativeRole"), email: "o@example.org", website: S("website"),
    size: S("size"), deploysAI: true, aiCount: S("aiCount"), aiSystems: S("aiSystems"),
    optionalAffirmation: S("optionalAffirmation"),
  },
  "ai-system": {
    submissionType: "independent", aiName: S("aiName"), platform: S("platform"),
    adopterDid: "did:key:z6MkvSCK4oxt3C7wwBo5aK29eddR6PVvMtvtSKNJLwPJHdRZ",
    briefStatement: S("briefStatement"), stewardName: S("stewardName"), stewardEmail: "s@example.org",
    optionalAffirmation: S("optionalAffirmation"),
  },
};
// Values the body writes as words rather than echoing the input.
const DERIVED = {
  venture: { subType: "Solopreneur" },
  organisation: { orgType: null }, // a label; checked via PUBLISHED_FIELD_HINT below
};
const BOOLEAN_LINES = {
  introducingAI: "### Also Introducing an AI System",
  deploysAI: "### Deploys AI Systems",
};

function publishedKeys(kind) {
  const data = FIELDS[kind];
  const pathName = kind === "venture" ? "person" : kind;
  const body = buildSections(pathName, data).join("\n");
  const out = [];
  for (const [k, v] of Object.entries(data)) {
    if (typeof v === "string" && v.startsWith("ZZ") && body.includes(v)) out.push(k);
    if (v === true && BOOLEAN_LINES[k] && body.includes(BOOLEAN_LINES[k])) out.push(k);
  }
  for (const [k, word] of Object.entries(DERIVED[kind] || {})) {
    if (word && body.includes(word)) out.push(k);
  }
  return { out, body };
}

for (const kind of ["person", "venture", "organisation", "ai-system"]) {
  test(`[${kind}] every field the public issue carries has a hint with "${PUBLISHED}"`, () => {
    const { out } = publishedKeys(kind);
    assert.ok(out.length > 0);
    for (const key of out) {
      const hintKey = PUBLISHED_FIELD_HINT[kind][key];
      assert.ok(hintKey, `${kind}.${key} is published but has no hint mapping`);
      const hint = PUBLIC_HINTS[hintKey];
      if (hintKey.endsWith("Toggle")) {
        assert.match(hint, /are published on the public ledger\.$/, `${hintKey} states what it publishes`);
      } else if (hintKey === "aiName") {
        // Like the toggles, its own approved sentence (published unless the AI
        // serves a single individual), appended to the existing guidance.
        assert.ok(hint.endsWith(AI_NAME_PUBLISHED), `aiName: "${hint}"`);
        assert.ok(hint.startsWith("Use the AI's own name. Please don't include a person's name. "));
      } else {
        assert.ok(hint.includes(PUBLISHED), `${hintKey}: "${hint}"`);
      }
    }
  });
}

test("[organisation] its type, though written as a label, is covered", () => {
  assert.ok(PUBLIC_HINTS[PUBLISHED_FIELD_HINT.organisation.orgType].includes(PUBLISHED));
});

test("[private fields] names, emails, the business number and the operator's name are never published", () => {
  for (const kind of Object.keys(FIELDS)) {
    const { body } = publishedKeys(kind);
    for (const k of ["fullName", "organisationName", "representativeName", "businessNumber", "stewardName"]) {
      if (FIELDS[kind][k]) assert.ok(!body.includes(FIELDS[kind][k]), `${kind}.${k} must not be published`);
    }
    assert.ok(!/@example\.org/.test(body), `${kind}: no email value`);
  }
});

test("[free text] every free-text hint carries the name warning as well", () => {
  for (const key of FREE_TEXT_HINTS) {
    assert.ok(PUBLIC_HINTS[key].includes(PUBLISHED), key);
    assert.ok(PUBLIC_HINTS[key].includes(FREE_TEXT_PUBLIC), key);
  }
});

test("[fixed phrases] exactly as approved", () => {
  assert.strictEqual(PUBLISHED, "Published on the public ledger.");
  assert.strictEqual(FREE_TEXT_PUBLIC, "Anything you write here, including a name, will be public.");
});

test("[the form] Adopt.jsx uses every hint from the shared module", () => {
  assert.match(ADOPT_JSX, /import \{ PUBLIC_HINTS \} from "\.\/lib\/publicFieldHints\.js";/);
  for (const key of Object.keys(PUBLIC_HINTS)) {
    assert.ok(ADOPT_JSX.includes(`PUBLIC_HINTS.${key}`), `Adopt.jsx does not use PUBLIC_HINTS.${key}`);
  }
  // And the reverse: every PUBLIC_HINTS.<name> the form uses exists in the
  // module, so a mistyped key cannot render an empty hint.
  const used = [...ADOPT_JSX.matchAll(/PUBLIC_HINTS\.([A-Za-z0-9_$]+)/g)].map((m) => m[1]);
  assert.ok(used.length >= Object.keys(PUBLIC_HINTS).length);
  for (const name of used) {
    assert.ok(Object.prototype.hasOwnProperty.call(PUBLIC_HINTS, name), `Adopt.jsx uses PUBLIC_HINTS.${name}, which does not exist`);
  }
  assert.ok(!ADOPT_JSX.includes("Recorded publicly"), "the old country wording is gone");
});
