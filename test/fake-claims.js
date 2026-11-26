// An in-memory stand-in for the signing service's confirmation claims, with the
// same semantics as upd-signing-service (fc481d0): claim -> 201 new / 200
// {state, result?}; finalize only from pending; release only from pending;
// countSend only from done, three in total. JS is single-threaded, so each call
// is atomic just as the service's lock makes it. Not a test file (no .test.js).

export function fakeClaims({ unavailable = false, failFinalize = false } = {}) {
  const claims = new Map();
  const calls = [];
  const down = () => ({ ok: false, reason: "network" });
  return {
    calls,
    claims,
    void(claimId) { claims.set(claimId, { state: "void" }); },
    async claim(claimId, exp) {
      calls.push("claim");
      if (unavailable) return down();
      const c = claims.get(claimId);
      if (!c) { claims.set(claimId, { state: "pending", sends: 0, exp }); return { ok: true, status: 201, json: { state: "pending" } }; }
      return { ok: true, status: 200, json: { state: c.state, ...(c.result ? { result: c.result } : {}) } };
    },
    async finalize(claimId, result) {
      calls.push("finalize");
      if (unavailable || failFinalize) return down();
      const c = claims.get(claimId);
      if (!c) return { ok: true, status: 404, json: {} };
      if (c.state !== "pending") return { ok: true, status: 409, json: {} };
      claims.set(claimId, { ...c, state: "done", sends: 0, result });
      return { ok: true, status: 200, json: { state: "done" } };
    },
    async release(claimId) {
      calls.push("release");
      if (unavailable) return down();
      const c = claims.get(claimId);
      if (!c) return { ok: true, status: 404, json: {} };
      if (c.state !== "pending") return { ok: true, status: 409, json: {} };
      claims.delete(claimId);
      return { ok: true, status: 204, json: null };
    },
    async countSend(claimId) {
      calls.push("countSend");
      if (unavailable) return down();
      const c = claims.get(claimId);
      if (!c) return { ok: true, status: 404, json: {} };
      if (c.state !== "done") return { ok: true, status: 409, json: {} };
      if (c.sends >= 3) return { ok: true, status: 429, json: { sends: c.sends, max: 3 } };
      c.sends += 1;
      return { ok: true, status: 200, json: { sends: c.sends, max: 3 } };
    },
  };
}

// For tests that exercise the welcome email itself, not the cap.
export const allowAllSends = {
  claim: async () => ({ ok: true, status: 201, json: { state: "pending" } }),
  finalize: async () => ({ ok: true, status: 200, json: { state: "done" } }),
  release: async () => ({ ok: true, status: 204, json: null }),
  countSend: async () => ({ ok: true, status: 200, json: { sends: 1, max: 3 } }),
};
