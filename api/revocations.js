// api/revocations.js — GET /revocations.json (vercel.json rewrite): the
// signing service's attestation revocation list, byte for byte. Named as
// revocation_check_url in every attestation. See api/_lib/servicePublic.js.

import { makeServicePublicHandler, isRevocationList } from "./_lib/servicePublic.js";

export const REVOCATIONS = {
  servicePath: "/revocations.json",
  contentType: "application/json; charset=utf-8",
  check: isRevocationList,
  label: "Revocation list",
};

export default makeServicePublicHandler(REVOCATIONS);
