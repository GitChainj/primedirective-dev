// api/send-welcome.js (D5).
//
// Emails the welcome pack with the Conscience Mark PNG the browser generated. The
// recipient is taken from the verified token — never from the request body — so
// this cannot be used to email arbitrary addresses. The reference / issue URL /
// attachments are display-only and supplied by the confirmation page.
//
// CAPPED. Each send is counted against the token's confirmation claim at the
// signing service: at most three in total (the automatic send plus two resends),
// counted atomically. A send before the adoption is confirmed is refused; a
// fourth is refused with a plain message; if the count cannot be checked,
// nothing is sent (fail closed).

import { verifyToken } from "./_lib/adoptToken.js";
import { sendWelcomeEmail } from "./_lib/email.js";
import { nameIsDisplayed, displayName } from "./_lib/adoptionCore.js";
import { claimIdFor, serviceClaims } from "./_lib/confirmClaim.js";

const MAX_ATTACHMENTS = 6;
const MAX_TOTAL_BYTES = 8 * 1024 * 1024; // ~8MB guard

export const SEND_LIMIT_MESSAGE =
  "This welcome email has already been sent three times, which is the limit. Your Conscience Mark can still be downloaded on this page.";

// deps (tests only): claims. Production uses the signing service.
export function makeSendWelcomeHandler(deps = {}) {
  return async function handler(req, res) {
  const claims = deps.claims || serviceClaims();
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  // The salt, commitment and recipe are deliberately NOT read: the welcome email
  // never carries them, so accepting them would only widen exposure.
  const { token, reference, issueUrl, attachments, prefsKey } = req.body || {};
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

  // Count this send against the claim before sending. Fail closed.
  let counted;
  try { counted = await claims.countSend(claimIdFor(token)); } catch { counted = { ok: false, reason: "error" }; }
  if (!counted.ok) {
    console.error("Welcome send limit could not be checked — nothing sent:", counted.reason);
    return res.status(503).json({ error: "Email is temporarily unavailable." });
  }
  if (counted.status === 429) {
    return res.status(429).json({ error: "send_limit", message: SEND_LIMIT_MESSAGE });
  }
  if (counted.status === 404 || counted.status === 409) {
    return res.status(409).json({ error: "not_confirmed" });
  }
  if (counted.status !== 200) {
    console.error("Welcome send limit gave an unexpected answer — nothing sent:", counted.status);
    return res.status(503).json({ error: "Email is temporarily unavailable." });
  }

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
      prefsKey: safePrefsKey,
    });
    return res.status(200).json({ success: true });
  } catch (err) {
    // The error detail stays in the server log only, never in the response.
    console.error("Welcome email error:", err);
    return res.status(500).json({ error: "Could not send the welcome email." });
  }
  };
}

export default makeSendWelcomeHandler();
