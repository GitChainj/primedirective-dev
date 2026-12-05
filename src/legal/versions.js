// src/legal/versions.js — the dated versions of the legal documents, for /legal.
// Plan: ~/Stewards-Desk/plans/legal-index-plan.md.
//
// One list, read by the /legal page and by test/legal-index.test.js.
//
// - Only PUBLISHED versions are listed: a version is published if it reached
//   origin/main. Unpublished local revisions are folded into the launch-date
//   version and never listed on their own.
// - Each superseded entry links its frozen snapshot in public/legal/, which
//   preserves the version as it stood when it was replaced: its LAST published
//   state on origin/main. `commit` names that state.
// - `date` is the version's own date; `until` is the date of the version that
//   replaced it. Newest first.

// Launch day, set in the launch-date commit together with the Terms, Privacy
// and Licence LAST_UPDATED and the Governing Regulations REVISION_DATE (one
// date for all). No placeholder ships: a test in that commit checks it.
export const LAUNCH_DATE = "{LAUNCH_DATE}";

export const LEGAL_DOCUMENTS = [
  {
    id: "terms",
    title: "Terms of Use",
    current: { href: "/terms" },
    superseded: [
      { date: "2026-10-13", until: LAUNCH_DATE, href: "/legal/terms-2026-10-13.html", commit: "ed5f5de" },
      { date: "2026-10-06", until: "2026-10-13", href: "/legal/terms-2026-10-06.html", commit: "10fd6e5" },
      { date: "2026-06-27", until: "2026-10-06", href: "/legal/terms-2026-06-27.html", commit: "ad44c57" },
    ],
  },
  {
    id: "privacy",
    title: "Privacy Policy",
    current: { href: "/privacy" },
    superseded: [
      { date: "2026-10-13", until: LAUNCH_DATE, href: "/legal/privacy-2026-10-13.html", commit: "ed5f5de" },
      { date: "2026-09-27", until: "2026-10-13", href: "/legal/privacy-2026-09-27.html", commit: "10fd6e5" },
      { date: "2026-06-27", until: "2026-09-27", href: "/legal/privacy-2026-06-27.html", commit: "ad44c57" },
    ],
  },
  {
    id: "certification-licence",
    title: "Certification Licence",
    current: { href: "/certification-licence" },
    superseded: [
      { date: "2026-06-27", until: LAUNCH_DATE, href: "/legal/certification-licence-2026-06-27.html", commit: "ed5f5de" },
    ],
  },
  {
    // Revision 1 was never published, so nothing is superseded.
    id: "governing-regulations",
    title: "Governing Regulations",
    current: { href: "/governing-regulations", revision: 2 },
    superseded: [],
  },
];

// "2026-06-27" → "27 June 2026" (en-GB long form, UTC). Anything else, such
// as the launch-date placeholder, is returned unchanged.
export function longDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    .format(Date.parse(`${iso}T00:00:00Z`));
}
