// api/adopt-challenge.js — pre-adoption proof-of-possession (R5 step 1).
//
// Before an AI adoption is accepted, the adopter should prove it controls the
// private key behind the did:key it is about to register — a keyless or
// borrowed-key record cannot answer a verification challenge later. This
// endpoint hands out a stateless, HMAC-bound challenge; the adopter signs the
// nonce with that key; verifyAdoptionPossession() (below) checks the signature
// against the did:key.
//
//   GET /api/adopt-challenge?did=did:key:z...
//     → { actp:"1.0", type:"adopt-pop-challenge", nonce, issued_at, did, mac, sign }
//
// Stateless like api/verify-challenge.js: the mac binds the challenge to THIS
// did and THIS issue time under the same secret, so the server recognises its
// own challenge on return without storing anything. The mac input is
// domain-separated by the literal type "adopt-pop-challenge" — it is part of the
// signed material — so an adopt-PoP challenge can never be replayed against
// /api/verify-challenge (whose token is a different structure over
// {reference,did,nonce,exp}), and vice versa.
//
// NO enforcement is wired here: POST /api/adopt does not yet require a proof.
// This is the capability; the gate is R5 step 3.

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { isDidKey, verifyWithDidKey } from "../src/lib/didKey.js";
import { clientIp } from "./_lib/rateLimit.js";
import { createDurableRateLimiter } from "./_lib/rateLimitDurable.js";

export const CHALLENGE_TTL_MS = 5 * 60 * 1000; // five minutes — the same window as verify-challenge
const POP_TYPE = "adopt-pop-challenge";

// Mirrors verify-challenge.js: honest verification/minting needs a handful of
// calls; the cap is invisible to it while blunting brute-force probing.
const limiter = createDurableRateLimiter({ max: 20, windowMs: 60 * 1000, prefix: "adopt-challenge" });

// The same secret precedence as api/verify-challenge.js: a dedicated
// VERIFY_CHALLENGE_SECRET if set, otherwise the existing ADOPT_TOKEN_SECRET.
// Throws when neither is set so the caller can fail closed (503).
function secret() {
  const s = process.env.VERIFY_CHALLENGE_SECRET || process.env.ADOPT_TOKEN_SECRET;
  if (!s) throw new Error("no challenge secret configured");
  return s;
}

const b64url = (buf) =>
  Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s) =>
  Buffer.from(String(s || "").replace(/-/g, "+").replace(/_/g, "/"), "base64");

// The MAC covers type|did|nonce|issued_at. The type literal is the domain
// separator: because it is part of the signed input, a MAC minted here is only
// ever valid for an adopt-PoP challenge.
function macInput({ type, did, nonce, issued_at }) {
  return [type, did, nonce, issued_at].join("|");
}

export function mintAdoptChallenge(did, now = Date.now()) {
  const base = {
    actp: "1.0",
    type: POP_TYPE,
    nonce: randomBytes(32).toString("base64"),
    issued_at: new Date(now).toISOString(),
    did,
  };
  const mac = b64url(createHmac("sha256", secret()).update(macInput(base)).digest());
  return { ...base, mac };
}

// Verify a signed adopt-PoP challenge. Fail-closed: returns { ok:false, reason }
// for every rejection and never throws. ok:true only when the MAC is ours, the
// challenge is unexpired, the did matches the one the MAC commits to, and the
// Ed25519 signature over the nonce verifies against that did:key. The did is the
// one the MAC binds — a caller cannot verify a response against a key the
// challenge was not issued for.
export async function verifyAdoptionPossession({ challenge, signature, did }, now = Date.now()) {
  let expectedMac;
  try {
    if (!challenge || typeof challenge !== "object") return { ok: false, reason: "malformed_challenge" };
    if (challenge.type !== POP_TYPE) return { ok: false, reason: "wrong_type" };
    if (!isDidKey(did)) return { ok: false, reason: "invalid_did" };
    if (challenge.did !== did) return { ok: false, reason: "did_mismatch" };
    expectedMac = createHmac("sha256", secret()).update(macInput(challenge)).digest();
  } catch {
    return { ok: false, reason: "not_configured" };
  }
  let got;
  try { got = fromB64url(challenge.mac); } catch { return { ok: false, reason: "mac_mismatch" }; }
  if (got.length !== expectedMac.length || !timingSafeEqual(got, expectedMac)) {
    return { ok: false, reason: "mac_mismatch" };
  }
  const age = now - Date.parse(challenge.issued_at);
  if (!Number.isFinite(age) || age < 0 || age > CHALLENGE_TTL_MS) {
    return { ok: false, reason: "expired" };
  }
  if (typeof signature !== "string" || !signature) return { ok: false, reason: "missing_signature" };
  let sigBytes;
  try { sigBytes = new Uint8Array(Buffer.from(signature, "base64")); }
  catch { return { ok: false, reason: "malformed_signature" }; }
  const sigOk = await verifyWithDidKey(did, challenge.nonce, sigBytes);
  if (!sigOk) return { ok: false, reason: "bad_signature" };
  // mac: the MAC the SERVER recomputed, as lowercase hex — canonical. The
  // client's challenge.mac string is decoded leniently (base64 or base64url,
  // padded or not), so several spellings verify; anything keyed on this
  // challenge (the single-use claim) must use this value, never the client's.
  return { ok: true, did, mac: expectedMac.toString("hex") };
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  const limit = await limiter.check(clientIp(req));
  if (limit.limited) {
    res.setHeader("Retry-After", String(limit.retryAfterSeconds));
    return res.status(429).json({
      error: "Too many requests. A single adoption needs one challenge; contact human@primedirective.dev for a raised limit.",
    });
  }

  try {
    secret();
  } catch {
    return res.status(503).json({ error: "Adoption proof-of-possession is not configured." });
  }

  const did = String((req.query && req.query.did) || "").trim();
  if (!isDidKey(did)) {
    return res.status(400).json({ error: "A valid did:key is required, e.g. did:key:z6Mk…" });
  }

  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({
    ...mintAdoptChallenge(did),
    sign: "Sign the exact `nonce` string above with the private key for this did:key, then present { challenge, signature } with the signature base64-encoded.",
  });
}
