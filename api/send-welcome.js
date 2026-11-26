// api/send-welcome.js (D5).
//
// Emails the welcome pack with the Seal/Mark PNGs the browser generated. The
// recipient is taken from the verified token — never from the request body — so
// this cannot be used to email arbitrary addresses. The reference / issue URL /
// attachments are display-only and supplied by the confirmation page.

import { verifyToken } from "./_lib/adoptToken.js";
import { sendWelcomeEmail } from "./_lib/email.js";
import { nameIsDisplayed, displayName } from "./_lib/adoptionCore.js";

const MAX_ATTACHMENTS = 6;
const MAX_TOTAL_BYTES = 8 * 1024 * 1024; // ~8MB guard

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { token, reference, issueUrl, attachments, adopterCommitment, saltHex, commitmentRecipe, prefsKey } = req.body || {};
  let verified;
  try {
    verified = verifyToken(token);
  } catch (err) {
    console.error("Token verify error:", err);
    return res.status(500).json({ error: "Email is temporarily unavailable." });
  }
  if (!verified.ok) {
    return res.status(400).json({ error: "This link is no longer valid.", reason: verified.reason });
  }

  // INVARIANT (condition 2): the welcome email is sent ONLY to the address on the
  // VERIFIED token for this adoption — never to any destination supplied in the
  // request body. The request cannot redirect the mail to an attacker's inbox.
  const { path, data } = verified.payload;
  const to = data && data.email;
  if (!to) return res.status(400).json({ error: "No email on file for this adoption." });

  // Sanitise attachments: keep only { filename, content(base64) }, within limits.
  let clean = [];
  if (Array.isArray(attachments)) {
    let total = 0;
    for (const a of attachments.slice(0, MAX_ATTACHMENTS)) {
      if (!a || typeof a.filename !== "string" || typeof a.content !== "string") continue;
      total += Math.ceil((a.content.length * 3) / 4);
      if (total > MAX_TOTAL_BYTES) break;
      clean.push({ filename: a.filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80), content: a.content });
    }
  }

  // Salted-commitment facts come from the confirmation page (the token predates
  // the salt). Validate and DROP anything malformed rather than erroring; never
  // log them.
  const safeSaltHex = typeof saltHex === "string" && /^[0-9a-f]{32}$/i.test(saltHex) ? saltHex : undefined;
  const safeCommitment = typeof adopterCommitment === "string" && /^sha256-salted:[0-9a-f]{64}$/.test(adopterCommitment) ? adopterCommitment : undefined;
  const safeRecipe = typeof commitmentRecipe === "string" ? commitmentRecipe : undefined;
  // INVARIANT (condition 1): the prefs_key is taken ONLY from the client (it was
  // minted once by the signing service and returned through the confirmation
  // page). This endpoint NEVER derives it from the reference — it holds no prefs
  // secret and must not, or anyone could POST someone else's reference and have a
  // working key mailed to an address they control. No key here -> no preferences
  // link in the email.
  //
  // FORMAT CONTRACT: prefs_key is HMAC-SHA256(server secret, reference), hex-encoded
  // = 64 lowercase hex chars, minted by upd-signing-service src/server.js
  // derivePrefsKey(). That function is NOT importable here (separate repo, CommonJS,
  // module-private), so this regex is the only local guard on the contract. If the
  // service ever changes the encoding, this would silently reject every valid key
  // and no adopter would get a link — the warn below is the sole signal of such a
  // drift. The service side pins this shape too: upd-signing-service
  // test/adopter-prefs.test.js, in its "PUT returns prefs_key" test, asserts the
  // real PUT prefs_key matches /^[0-9a-f]{64}$/, so a service-side encoding change
  // fails there rather than silently here.
  const safePrefsKey = typeof prefsKey === "string" && /^[0-9a-f]{64}$/i.test(prefsKey) ? prefsKey : undefined;
  if (prefsKey && !safePrefsKey) {
    // Reference only, never the key.
    console.warn(`send-welcome: prefs_key for ${reference} failed the shape check — the welcome email will carry no preferences link. If the signing service changed the prefs_key encoding, update this validator.`);
  }

  try {
    await sendWelcomeEmail({
      to,
      // The greeting names the adopter ONLY when their name is displayed (the
      // same condition as the ledger and the Mark); otherwise nothing is passed
      // and the email reads "Dear Adopter,".
      ...(nameIsDisplayed(path, data) ? { greetingName: displayName(path, data) } : {}),
      reference: reference || null,
      issueUrl: issueUrl || null,
      attachments: clean,
      adopterCommitment: safeCommitment,
      saltHex: safeSaltHex,
      commitmentRecipe: safeRecipe,
      prefsKey: safePrefsKey,
    });
    return res.status(200).json({ success: true });
  } catch (err) {
    console.error("Welcome email error:", err);
    return res.status(500).json({ error: "Could not send the welcome email.", details: err.message });
  }
}
