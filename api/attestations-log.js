// api/attestations-log.js — GET /attestations.log (vercel.json rewrite): the
// signing service's hash-chained transparency log, byte for byte. Named as
// transparency_log_url in every attestation. See api/_lib/servicePublic.js.

import { makeServicePublicHandler, isLogText } from "./_lib/servicePublic.js";

export const ATTESTATIONS_LOG = {
  servicePath: "/attestations.log",
  contentType: "application/x-ndjson; charset=utf-8",
  check: isLogText,
  label: "Transparency log",
};

export default makeServicePublicHandler(ATTESTATIONS_LOG);
