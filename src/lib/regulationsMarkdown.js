// src/lib/regulationsMarkdown.js
//
// A small renderer, with no dependencies, for the frozen Governing Regulations
// text (src/legal/governing-regulations-rev2.md). It handles only the
// constructs that text uses, and THROWS on anything else, so a later revision
// that adds, say, a table fails the tests and the build rather than rendering
// wrongly.
//
// It returns plain data, never HTML strings: the page renders the data with JSX,
// so every character of the text reaches the screen as text (React escapes it),
// and nothing is passed to dangerouslySetInnerHTML.
//
// The result is { title, blocks }. title is the "# " line. blocks, in order:
//   { type: "heading", number, title, id }   from "## n · Title"; id is "s<n>"
//   { type: "divider" }                       from "---"
//   { type: "paragraph", runs }               one source line
//   { type: "quote", runs }                   from "> …"
//   { type: "list", items: [runs, …] }        from "1. …", "2. …", …
// runs are [{ text, bold, italic }], from **bold** and *italic*.
//
// Lines that follow one another with no blank line between are allowed only as
// a numbered list or as "(a) …" lines; the "(a)" lines stay separate paragraphs,
// as in the source. Any other run of lines throws.

const HEADING = /^## (\d+) · (\S.*)$/;
const LIST_ITEM = /^(\d+)\. (\S.*)$/;
const LETTERED = /^\([a-z]\) \S/;

function fail(lineNo, why) {
  throw new Error(`regulationsMarkdown: line ${lineNo}: ${why}`);
}

// **bold** and *italic* into runs. Unbalanced markers, and any inline syntax the
// text does not use (code, links, HTML-looking tags are text, not syntax),
// throw.
export function parseInline(s, lineNo = 0) {
  if (/`/.test(s)) fail(lineNo, "inline code is not supported");
  if (/\]\(/.test(s)) fail(lineNo, "links are not supported");
  const runs = [];
  let bold = false;
  let italic = false;
  let buf = "";
  const flush = () => {
    if (!buf) return;
    const last = runs[runs.length - 1];
    if (last && last.bold === bold && last.italic === italic) last.text += buf;
    else runs.push({ text: buf, bold, italic });
    buf = "";
  };
  for (let i = 0; i < s.length; i++) {
    if (s.startsWith("**", i)) { flush(); bold = !bold; i++; continue; }
    if (s[i] === "*") { flush(); italic = !italic; continue; }
    buf += s[i];
  }
  flush();
  if (bold || italic) fail(lineNo, "unbalanced * or ** marker");
  return runs;
}

function classifySingle(line, lineNo) {
  if (line === "---") return { type: "divider" };
  const h = HEADING.exec(line);
  if (h) return { type: "heading", number: Number(h[1]), title: h[2], id: `s${h[1]}` };
  if (line.startsWith("#")) fail(lineNo, `unsupported heading: ${line.slice(0, 20)}`);
  if (line.startsWith("> ")) return { type: "quote", runs: parseInline(line.slice(2), lineNo) };
  if (/^(\||[-+*] |```|<|>)/.test(line)) fail(lineNo, `unsupported construct: ${line.slice(0, 20)}`);
  if (LIST_ITEM.test(line)) return null; // a list is handled as a group
  return { type: "paragraph", runs: parseInline(line, lineNo) };
}

export function renderRegulations(source) {
  if (typeof source !== "string") throw new Error("regulationsMarkdown: source must be a string");
  const lines = source.replace(/\n$/, "").split("\n");
  if (!lines[0] || !lines[0].startsWith("# ")) fail(1, 'the text must open with a "# " title');
  const title = lines[0].slice(2);
  if (lines[1] !== "") fail(2, "a blank line must follow the title");

  // Group the remaining lines into runs separated by blank lines.
  const groups = [];
  let cur = null;
  for (let i = 2; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === "") { cur = null; continue; }
    if (line !== line.trimEnd() || /^\s/.test(line)) fail(i + 1, "leading or trailing whitespace");
    if (!cur) { cur = { start: i + 1, lines: [] }; groups.push(cur); }
    cur.lines.push(line);
  }

  const blocks = [];
  let lastSection = 0;
  for (const g of groups) {
    const items = g.lines.map((l) => LIST_ITEM.exec(l));
    if (items.every(Boolean)) {
      items.forEach((m, k) => { if (Number(m[1]) !== k + 1) fail(g.start + k, "a numbered list must count 1, 2, 3 …"); });
      blocks.push({ type: "list", items: items.map((m, k) => parseInline(m[2], g.start + k)) });
      continue;
    }
    if (g.lines.length > 1 && !g.lines.every((l) => LETTERED.test(l))) {
      fail(g.start, "lines that run together must be a numbered list or (a) … lines");
    }
    g.lines.forEach((line, k) => {
      const b = classifySingle(line, g.start + k);
      if (!b) fail(g.start + k, "a numbered list item on its own line among other text");
      if (b.type === "heading") {
        if (b.number !== lastSection + 1) fail(g.start + k, `section ${b.number} follows section ${lastSection}`);
        lastSection = b.number;
      }
      blocks.push(b);
    });
  }
  return { title, blocks };
}

// The plain text of a run list, as it reaches the screen.
export function runsText(runs) {
  return runs.map((r) => r.text).join("");
}
