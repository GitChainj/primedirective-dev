// v2.2 (additive): the optional governing_regulations_url (Regulations §4.7(b)).
// An attestation validates with it and without it, and a value that is not an
// absolute URI is refused. Required and $id are unchanged. The attestation
// builder sets it (launch-build step 15).
//
// A small, dependency-free validator for the subset of draft-2020-12 that v2.json
// uses, driven from the published file (as in actp-verification-result.test.js).

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

import { buildUnsignedAttestation } from "../api/_lib/attestation.js";

const REPO = path.resolve(import.meta.dirname, "..");
const SCHEMA = JSON.parse(fs.readFileSync(path.join(REPO, "public/schemas/ai-conscience/v2.json"), "utf8"));
const REGS = "https://www.primedirective.dev/governing-regulations";

const URI = /^[A-Za-z][A-Za-z0-9+.-]*:[^\s]*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const typeOf = (v) => (Array.isArray(v) ? "array" : v === null ? "null" : typeof v);

function validate(obj, schema, where = "$") {
  const errs = [];
  if (schema.$ref) return validate(obj, SCHEMA.$defs[schema.$ref.replace("#/$defs/", "")], where);
  if (schema.const !== undefined && obj !== schema.const) errs.push(`${where}: expected const`);
  if (schema.enum && !schema.enum.includes(obj)) errs.push(`${where}: not in enum`);
  if (schema.type) {
    const t = typeOf(obj);
    const ok = schema.type === "integer" ? t === "number" && Number.isInteger(obj) : t === schema.type;
    if (!ok) errs.push(`${where}: expected ${schema.type}, got ${t}`);
  }
  if (typeof obj === "string") {
    if (schema.minLength !== undefined && obj.length < schema.minLength) errs.push(`${where}: too short`);
    if (schema.pattern && !new RegExp(schema.pattern).test(obj)) errs.push(`${where}: pattern`);
    if (schema.format === "uri" && !URI.test(obj)) errs.push(`${where}: not a uri`);
    if (schema.format === "date" && !DATE.test(obj)) errs.push(`${where}: not a date`);
    if (schema.format === "date-time" && !DATE_TIME.test(obj)) errs.push(`${where}: not a date-time`);
  }
  if (typeOf(obj) === "object") {
    for (const r of schema.required || []) if (!(r in obj)) errs.push(`${where}: missing "${r}"`);
    if (schema.additionalProperties === false) {
      for (const k of Object.keys(obj)) if (!(k in (schema.properties || {}))) errs.push(`${where}: unexpected "${k}"`);
    }
    for (const [k, sub] of Object.entries(schema.properties || {})) {
      if (k in obj) errs.push(...validate(obj[k], sub, `${where}.${k}`));
    }
    if (schema.anyOf && !schema.anyOf.some((s) => validate(obj, s, where).length === 0)) errs.push(`${where}: anyOf`);
    if (schema.if && validate(obj, schema.if, where).length === 0 && schema.then) errs.push(...validate(obj, schema.then, where));
  }
  if (typeOf(obj) === "array" && schema.items) obj.forEach((it, i) => errs.push(...validate(it, schema.items, `${where}[${i}]`)));
  return errs;
}

const DOC = {
  schema: "https://primedirective.dev/schemas/ai-conscience/v2",
  status: "adopted",
  mark: "certified-ai-conscience",
  reference: "UPD-2026-T8201",
  adopter: "Test Adopter",
  adopted_date: "2026-12-01",
  truths_version: "1.0",
  articles_version: "1.0",
  adoption_path: "person",
  adopter_identity_class: "public_name",
  adopter_identity_verification: "self_declared",
  public_key_fingerprint: "0123456789abcdef",
  intermediate_cert_url: "https://conscience.wiki/.well-known/ai-conscience-intermediate.cert.json",
  signature: "c2lnbmF0dXJl",
  signature_algorithm: "Ed25519",
  signed_at: "2026-12-01T00:00:00Z",
  verification_url: "https://conscience.wiki/verify/UPD-2026-T8201",
  revocation_check_url: "https://conscience.wiki/revocations.json",
  transparency_log_url: "https://conscience.wiki/attestations.log",
};

test("the validator is sound: the fixture is valid, and a broken one is refused", () => {
  assert.deepStrictEqual(validate(DOC, SCHEMA), []);
  const { signature, ...unsigned } = DOC;
  assert.ok(validate(unsigned, SCHEMA).length > 0, "missing a required field");
  assert.ok(validate({ ...DOC, extra: 1 }, SCHEMA).length > 0, "additionalProperties:false");
});

test("an attestation validates with governing_regulations_url", () => {
  assert.deepStrictEqual(validate({ ...DOC, governing_regulations_url: REGS }, SCHEMA), []);
});

test("an attestation validates without governing_regulations_url (it is optional)", () => {
  assert.ok(!("governing_regulations_url" in DOC));
  assert.deepStrictEqual(validate(DOC, SCHEMA), []);
  assert.ok(!SCHEMA.required.includes("governing_regulations_url"));
});

test("a governing_regulations_url that is not a URI is refused", () => {
  for (const bad of ["governing-regulations", "/governing-regulations", "not a url", "", 42]) {
    assert.ok(validate({ ...DOC, governing_regulations_url: bad }, SCHEMA).length > 0, JSON.stringify(bad));
  }
});

test("the field is declared as documented; $id and required are unchanged; the builder's document validates with it", () => {
  const prop = SCHEMA.properties.governing_regulations_url;
  assert.strictEqual(prop.type, "string");
  assert.strictEqual(prop.format, "uri");
  assert.match(prop.description, /^Optional\. The Governing Regulations .*\(Regulations §4\.7\(b\)\)\.$/);
  assert.match(SCHEMA.description, /optional `governing_regulations_url`/);
  assert.strictEqual(SCHEMA.$id, "https://primedirective.dev/schemas/ai-conscience/v2.json");
  assert.strictEqual(SCHEMA.required.length, 17);
  const doc = buildUnsignedAttestation({
    reference: "UPD-2026-T8201",
    adopterName: "Test Adopter",
    adopterCommitment: `sha256-salted:${"0".repeat(64)}`,
    adoptionDate: "2026-12-01",
    adoptionPath: "person",
    identityClass: "public_name",
  });
  // Launch-build step 15: the builder sets the field to the permanent www URL.
  assert.strictEqual(doc.governing_regulations_url, REGS);
  const signed = { ...doc, public_key_fingerprint: "0123456789abcdef", signature: "c2ln", signature_algorithm: "Ed25519", signed_at: "2026-12-01T00:00:00Z" };
  assert.deepStrictEqual(validate(signed, SCHEMA), [], "the built document, once signed, validates against v2.2");
});
