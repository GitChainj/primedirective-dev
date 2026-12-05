// Keeps the preference and unsubscribe keys, and the adoption confirmation token,
// out of Vercel Analytics (decision 4 of the /preferences and /unsubscribe plan).
// The confirmation token carries the adopter's form data (name, email) in a
// readable payload. On /preferences, /unsubscribe and /adopt/confirm, the URL
// sent with any analytics event loses its query string and its fragment. Every
// other URL passes through unchanged.

const KEYED_PATHS = new Set(["/preferences", "/unsubscribe", "/adopt/confirm"]);

export function redactAnalyticsEvent(event) {
  if (!event || typeof event.url !== "string") return event;
  let u;
  try {
    u = new URL(event.url, "https://primedirective.dev");
  } catch {
    return null; // an unreadable URL is not sent at all
  }
  const p = u.pathname.length > 1 ? u.pathname.replace(/\/+$/, "") : u.pathname;
  if (!KEYED_PATHS.has(p)) return event;
  const absolute = /^[a-z][a-z0-9+.-]*:/i.test(event.url);
  return { ...event, url: absolute ? `${u.origin}${u.pathname}` : u.pathname };
}
