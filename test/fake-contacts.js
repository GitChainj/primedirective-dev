// An in-memory stand-in for the signing service's adoption-contact store
// (upd-signing-service PUT /adoption-contact and POST /adoption-contact/<ref>/undo):
// one contact per reference, never overwritten (a second PUT is a 409, as at the
// service). `fail` makes every PUT refuse with that result; `undoFail` makes every
// undo refuse. Every PUT is recorded exactly as sent, every undo by reference, and
// `events`, if given, receives "contact" / "contact-undo" for ordering checks.
// Not a test file (no .test.js).

export function fakeContacts({ fail = null, undoFail = null, events = null } = {}) {
  const stored = new Map();
  const puts = [];
  const undos = [];
  return {
    stored,
    puts,
    undos,
    async put(request) {
      puts.push(request);
      if (events) events.push("contact");
      if (fail) return fail;
      if (stored.has(request.reference)) return { ok: false, status: 409, reason: "http_409" };
      stored.set(request.reference, request);
      return { ok: true, status: 201 };
    },
    async undo(reference) {
      undos.push(reference);
      if (events) events.push("contact-undo");
      if (undoFail) return undoFail;
      if (!stored.delete(reference)) return { ok: false, status: 404, reason: "http_404" };
      return { ok: true, status: 204 };
    },
  };
}
