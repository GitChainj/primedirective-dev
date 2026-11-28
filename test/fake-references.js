// An in-memory stand-in for the signing service's reference allocator
// (upd-signing-service POST /reference): one counter per year, next =
// max(counter, floor ?? 0) + 1. A fresh instance therefore reproduces the old
// "count + 1" for a single adoption, so existing expectations hold; a shared one
// never gives the same number twice. `fail` makes every call refuse with that
// result. Every call is recorded (with the request exactly as sent), and
// `events`, if given, receives "allocate" for ordering checks. Not a test file
// (no .test.js).

export function fakeReferences({ fail = null, events = null } = {}) {
  const counters = new Map();
  const calls = [];
  return {
    calls,
    counters,
    async allocate(request) {
      calls.push(request);
      if (events) events.push("allocate");
      if (fail) return fail;
      const { year, floor } = request;
      const next = Math.max(counters.get(year) ?? 0, floor ?? 0) + 1;
      counters.set(year, next);
      return { ok: true, status: 201, reference: `UPD-${year}-${String(next).padStart(4, "0")}` };
    },
  };
}
