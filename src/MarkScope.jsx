// src/MarkScope.jsx
//
// The Mark's scope statement, from Governing Regulations §4.6 and §4.7. All
// wording comes from src/lib/markScope.js.
//
//   <MarkScope variant="full" />   the §4.6 disclaimer, as a paragraph
//   <MarkScope variant="short" />  the §4.7 short form, then a plain, visible
//                                  "Full scope and limits →" link (§4.7(a):
//                                  never a tooltip, hover state or collapsed panel)
//
// The surface places it, once per page, not ConscienceMark: a page with two
// Marks still shows it once. The full variant takes the surrounding body text
// style (it is the substance of a scope statement); the short variant, beside a
// Mark, has a quiet style of its own. No new tokens.

import { DISCLAIMER_FULL, SHORT_FORM, SCOPE_URL, SCOPE_LINK_TEXT } from "./lib/markScope.js";

const css = `
.mark-scope.full { margin: 0 0 1.1rem; }
.mark-scope.short {
  font-family: var(--sans, 'DM Sans', system-ui, sans-serif);
  font-size: 0.85rem;
  line-height: 1.6;
  color: var(--text-light, #6b7280);
  max-width: 60ch;
  margin: 1rem auto;
  text-align: center;
}
.mark-scope a {
  color: var(--sky, #2e6b9e);
  text-decoration: underline;
  text-underline-offset: 2px;
  white-space: nowrap;
}
.mark-scope a:hover { color: var(--gold, #d4a853); }
`;

export default function MarkScope({ variant }) {
  if (variant === "full") {
    return (
      <>
        <style>{css}</style>
        <p className="mark-scope full">{DISCLAIMER_FULL}</p>
      </>
    );
  }
  if (variant === "short") {
    return (
      <>
        <style>{css}</style>
        <p className="mark-scope short">
          {SHORT_FORM} <a href={SCOPE_URL}>{SCOPE_LINK_TEXT}</a>
        </p>
      </>
    );
  }
  throw new Error(`MarkScope: variant must be "full" or "short", not ${JSON.stringify(variant)}`);
}
