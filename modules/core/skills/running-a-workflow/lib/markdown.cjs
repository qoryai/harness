// The reading of Markdown and of plain text: lines, code blocks, sections, tables, words and
// sentences; the checks of every text: characters, links and paths of the machine; and the
// check of the text before the first ## heading of a Markdown document.
'use strict';

const path = require('node:path');

const { CONTROL, REFUSED, hex, quote, short } = require('./base.cjs');

const lineList = (text) => text.replace(/\r\n?/g, '\n').split('\n');

const headingLevel = (line) => (/^ {0,3}(#{1,6})(\s|$)/.exec(line) || ['', ''])[1].length;

// fence returns the character, length and first word of a line that opens a code block, and
// whether its info string has an "&": a parser reads an entity in an info string.
function fence(line) {
  const match = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)/.exec(line);
  if (!match || (match[1][0] === '`' && line.slice(match[0].length).includes('`'))) return null;
  return {
    mark: match[1][0], size: match[1].length, info: match[2].toLowerCase(), amp: line.includes('&'),
  };
}

// The start of a block of HTML kinds 1 to 5 of CommonMark, which ends at a line with an end mark.
const HTML_ENDS = [
  [/^<(script|pre|style|textarea)(?=[ \t>]|$)/i, /<\/(script|pre|style|textarea)>/i],
  [/^<!--/, /-->/],
  [/^<\?/, /\?>/],
  [/^<!\[CDATA\[/i, /\]\]>/],
  [/^<![A-Za-z]/, />/],
];
// The start of a block of kind 6, a block-level tag, which ends at a blank line.
const HTML_BLOCK_TAG = new RegExp('^</?(address|article|aside|base|basefont|blockquote|body|' +
  'caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|' +
  'footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|' +
  'menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|' +
  'tfoot|th|thead|title|tr|track|ul)(?=[ \\t]|$|/?>)', 'i');
// Kind 7: a line with only a tag, a superset of the tags of CommonMark, so no HTML block is missed.
// An attribute value may hold `<` and `>`, so the text between the name and the last `>` is free.
const HTML_TAG_LINE = /^<\/?[A-Za-z][A-Za-z0-9-]*(?:[ \t\v\f].*)?\/?>[ \t\v\f]*$/;
// The marks of a quote or a list item before the tag that starts a block in it.
const CONTAINER = /^ {0,3}(?:(?:>|(?:[-*+]|\d{1,9}[.)])(?=[ \t]|$))[ \t]*)*/;

// widthOf returns the width in columns of text, with tab stops at 4.
function widthOf(text) {
  let column = 0;
  for (const char of text) column += char === '\t' ? 4 - (column % 4) : 1;
  return column;
}

// prefixColumn returns the column where the text of a list item starts, for the marks and
// spaces before a tag: the width of the prefix, or 1 column after the last mark when 5 or more
// columns of space follow it. It is 2 at least, as an item that is wider keeps its block.
function prefixColumn(prefix) {
  const bare = widthOf(prefix.replace(/[ \t]+$/, ''));
  const full = widthOf(prefix);
  return Math.max(2, full - bare > 4 ? bare + 1 : full);
}

// htmlBlocks returns a reader of the lines outside code blocks, in order. step(text) returns
// whether the line is in a block of HTML, which Qory Apiary shows as HTML: a fence line there
// opens no code block. A block starts at a tag as CommonMark lists, in a quote or a list item
// too, and the lines of kinds 6 and 7 go on up to a blank line, those of kinds 1 to 5 up to their
// end mark. A block in a quote ends at a line with no `>`, and one in a list item at a line
// that is not blank and not indented 2 columns (the item may be wider, so such a line may still
// be in the block). Kind 7 starts a block after a line of text too, where CommonMark continues
// the paragraph: the parsers differ there, so doubtful() then returns true. After a code block,
// call reset().
function htmlBlocks() {
  let end = null;
  let stays = null;
  let text = false;
  let doubt = false;
  let bare = false;
  return {
    reset() {
      text = false;
    },
    doubtful: () => doubt,
    // begins returns whether the last step started a block of HTML on a line with no quote or
    // list mark before the tag, so that the check cannot tell where the item that holds it ends.
    begins: () => bare,
    step(line) {
      bare = false;
      const empty = /^[ \t]*$/.test(line);
      const before = text;
      text = !empty;
      if (end && stays && !stays(line)) end = null;
      if (end === 'blank') {
        if (!empty) return true;
        end = null;
      } else if (end) {
        if (end.test(line)) end = null;
        return true;
      }
      if (empty) return false;
      const prefix = CONTAINER.exec(line)[0];
      const rest = line.slice(prefix.length);
      const found = HTML_ENDS.find(([start]) => start.test(rest));
      const seven = !found && !HTML_BLOCK_TAG.test(rest) && HTML_TAG_LINE.test(rest);
      if (!found && !seven && !HTML_BLOCK_TAG.test(rest)) return false;
      if (seven && before) doubt = true;
      bare = !/\S/.test(prefix);
      end = 'blank';
      // The end mark may overlap the start, as in "<!-->", where the block ends on its line.
      if (found) end = found[1].test(rest) ? null : found[1];
      stays = null;
      if (prefix.includes('>')) stays = (one) => /^\s*>/.test(one);
      else if (/\S/.test(prefix)) {
        const column = prefixColumn(prefix);
        stays = (one) => /^[ \t]*$/.test(one) || indentOf(one) >= column;
      }
      return true;
    },
  };
}

// A thematic break, such as `***` or `- - -`.
const BREAK = /^ {0,3}([-*_])( *\1){2,} *$/;
// A line that starts a quote, a heading, a break or a list item, which no paragraph continues.
const BLOCK_START =
  /^ {0,3}(?:>|#{1,6}(?:\s|$)|(?:[-*+]|\d{1,9}[.)])(?:\s|$))|^ {0,3}([-*_])( *\1){2,} *$/;
// A list mark with nothing after it.
const MARK_ONLY = /^[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]*$/;
// startsHtml returns whether text, a line with no marks before it, starts a block of HTML of the
// kinds 1 to 6, which end a paragraph. A tag alone on a line (kind 7) ends none, so a line that
// starts with "<" and is no such start is text that goes on with the paragraph.
function startsHtml(text) {
  const rest = text.replace(/^[ \t]+/, '');
  return HTML_ENDS.some(([start]) => start.test(rest)) || HTML_BLOCK_TAG.test(rest);
}

// itemColumn returns the column where the text of a list item starts, for a line that starts
// with its list mark, or 0 for any other line. A mark with no text after it, or with 5 or more
// spaces after it, has its text 1 column after the mark.
function itemColumn(text) {
  const found = /^([ \t]*)([-*+]|\d{1,9}[.)])(?=[ \t]|$)([ \t]*)/.exec(text);
  if (!found || BREAK.test(text)) return 0;
  const start = indentOf(found[1]) + found[2].length;
  const gap = indentOf(found[3]);
  return found[0].length === text.length || gap >= 5 ? start + 1 : start + gap;
}

// markerFence returns the fence that a list item opens on the line of its list mark, such as
// "- ```js", or null. It has doubt: true when the mark is a number other than 1 after a line of
// a paragraph, which no paragraph lets a list start with, so the line may be text, not an item.
function markerFence(text, paragraph) {
  const found = /^[ \t]*([-*+]|\d{1,9}[.)])([ \t]+)/.exec(text);
  if (!found || indentOf(found[2]) > 4 || BREAK.test(text)) return null;
  const opens = fence(text.slice(found[0].length));
  if (!opens) return null;
  return paragraph && /^\d/.test(found[1]) && parseInt(found[1], 10) !== 1
    ? { ...opens, doubt: true } : opens;
}

// nesting returns the levels that the quote marks of line and its list items by indentation
// make, and keeps in state the number of quote marks and the columns of the items inside them,
// which a change in the number of quote marks empties. A blank line has none.
function nesting(line, state) {
  const mark = /[ \t]*>[ \t]?/y;
  let count = 0;
  let end = 0;
  for (let found = mark.exec(line); found; found = mark.exec(line)) {
    count += 1;
    end = mark.lastIndex;
  }
  const rest = line.slice(end);
  if (/^[ \t]*$/.test(rest)) return count ? count + state.inside.length : 0;
  if (count !== state.quotes) {
    state.inside.length = 0;
    state.quotes = count;
  }
  while (state.inside.length && indentOf(rest) < state.inside[state.inside.length - 1]) {
    state.inside.pop();
  }
  const column = itemColumn(rest);
  if (column) state.inside.push(column);
  return count + state.inside.length;
}

// lines returns each line with whether it opens, closes or sits inside a code block, the first
// word of that block, whether its info string has an "&", and edge, "open" or "close", for the
// line that opens or closes the block. A line in a block of HTML opens no code block. A code
// block in a list item ends at the first line that is not blank and starts left of the text of
// the item, as the item ends there. A closing line has at least as many marks as the opening
// line and nothing after them but spaces and tabs.
// Where the parsers may differ, from the line that shows it, no code block opens and each line
// has uncertain: true, so that the words count. The parsers may differ where a code block in a
// list item ends with the item (the list marks that a paragraph lets by are not all known) and
// where a tag alone on a line follows a line of text.
function lines(text) {
  const out = [];
  const html = htmlBlocks();
  const items = [];
  // The mark of each item in items, "." or ")" for a number, else "".
  const delims = [];
  // The nesting that quote marks and indentation make, to count its levels.
  const nest = { quotes: 0, inside: [] };
  let open = null;
  let uncertain = false;
  let paragraph = false;
  let bare = false;
  for (const line of lineList(text)) {
    const empty = /^[ \t]*$/.test(line);
    // A list item that starts with a blank line ends at a second one, so the lines after it are
    // outside the item, which the stack of items does not know: the check counts every line.
    if (!open) {
      if (empty && bare) uncertain = true;
      bare = !empty && MARK_ONLY.test(line);
    }
    if (open) {
      if (empty || indentOf(line) >= open.column) {
        const close = /^([ \t]*)(`{3,}|~{3,})\s*$/.exec(line);
        const ends = close && indentOf(close[1]) <= open.column + 3 &&
          close[2][0] === open.mark && close[2].length >= open.size;
        // A tab in the indent of a line of a code block in a list item may count as a different
        // number of columns than the check reads, so it may or may not end the block: count on.
        if (open.column && /^ *\t/.test(line)) uncertain = true;
        out.push({
          text: line,
          fenced: true,
          info: open.info,
          amp: open.amp,
          ...(ends ? { edge: 'close' } : {}),
        });
        if (ends) open = null;
        paragraph = false;
        html.reset();
        continue;
      }
      open = null;
      uncertain = true;
    }
    // A list mark with no text cannot interrupt a paragraph, so after a line of text it is text
    // and the line after it goes on with the paragraph: the check counts every line from there.
    if (paragraph && MARK_ONLY.test(line)) uncertain = true;
    // A number other than 1 after a line of text starts no list, unless it goes on the list of
    // the item that its line leaves with the same mark. The check cannot tell the other cases
    // from a list, so it counts every line from there.
    const numbered = /^([ \t]*)(\d{1,9})([.)])(?=[ \t]|$)/.exec(line);
    if (numbered && paragraph && Number(numbered[2]) !== 1) {
      let at = items.length;
      while (at > 0 && indentOf(line) < items[at - 1]) at -= 1;
      if (at === items.length || delims[at] !== numbered[3]) uncertain = true;
    }
    const inHtml = html.step(line);
    if (html.doubtful()) uncertain = true;
    // A block of HTML in a list item that starts on a line with no mark has the end of the item
    // as its end, which the check reads only for a line with a mark: it counts the lines.
    const top = items.length ? items[items.length - 1] : Infinity;
    const bareInItem = html.begins() && indentOf(line) >= top;
    if (bareInItem) uncertain = true;
    open = !uncertain && !inHtml && !empty ? fence(line) || markerFence(line, paragraph) : null;
    if (open && open.doubt) {
      open = null;
      uncertain = true;
    }
    if (empty) {
      paragraph = false;
    } else {
      // A line that follows a paragraph line and starts no block may continue the paragraph
      // of a list item, where it starts left of the item and leaves it.
      const lazy = paragraph && !open && !BLOCK_START.test(line) && !startsHtml(line);
      while (!lazy && items.length && indentOf(line) < items[items.length - 1]) {
        items.pop();
        delims.pop();
      }
      const column = itemColumn(line);
      if (column) {
        items.push(column);
        delims.push((/^[ \t]*\d{1,9}([.)])/.exec(line) || ['', ''])[1]);
      }
      // In a list item, a fence or a tag is indented from the text of the item, not from the
      // line start, so a line that starts 4 or more columns in may open a block that fence()
      // and the reading of HTML miss. So may a tag after a list mark and 5 or more columns of
      // space, where the text of the item starts right after the mark.
      const deep = items.length && !open && !inHtml && indentOf(line) >= 4;
      if (deep && /^[ \t]*(`{3,}|~{3,}|<)/.test(line)) uncertain = true;
      const far = /^[ \t]*(?:[-*+]|\d{1,9}[.)])([ \t]+)</.exec(line);
      if (far && indentOf(far[1]) >= 5) uncertain = true;
      paragraph = !open && !inHtml && headingLevel(line) === 0 && !BREAK.test(line) &&
        !MARK_ONLY.test(line);
    }
    if (open) {
      html.reset();
      open.column = items.length ? items[items.length - 1] : 0;
    }
    const levels = nesting(line, nest);
    out.push({
      text: line,
      fenced: Boolean(open),
      info: open ? open.info : '',
      amp: Boolean(open && open.amp),
      ...(open ? { edge: 'open' } : {}),
      ...(uncertain ? { uncertain: true } : {}),
      ...(Math.max(items.length, levels) >= MAX_MARKS
        ? { levels: Math.max(items.length, levels) } : {}),
    });
  }
  return out;
}

// sections splits lines at each heading of a level outside a code block. The part before the
// first heading has the title null.
function sections(list, level) {
  const out = [{ title: null, lines: [] }];
  for (const line of list) {
    if (!line.fenced && headingLevel(line.text) === level) {
      out.push({ title: line.text.replace(/^ {0,3}#+\s*/, '').trim(), lines: [] });
    } else {
      out[out.length - 1].lines.push(line);
    }
  }
  return out;
}

const blank = (line) => line.text.trim() === '';

const isRow = (line) => !line.fenced && /^\s*\|/.test(line.text);

const isPoint = (line) => !line.fenced && /^\s*([-*+]|\d+[.)])\s/.test(line.text);

// cells returns the cells of a table line, split at each `|` with no backslash before it.
function cells(text) {
  return text
    .trim()
    .replace(/^\|/, '')
    .replace(/(^|[^\\])\|$/, '$1')
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim());
}

// table reads the table that starts at index start of list: its header, its rows and the
// index after it, or null. Its rows start at its third line. With delimited, as a proposal
// reads a table, they start at its second line when that line is no delimiter row.
function table(list, start, delimited = false) {
  if (start < 0 || start >= list.length || !isRow(list[start])) return null;
  let end = start;
  while (end < list.length && isRow(list[end])) end += 1;
  const rows = list.slice(start, end).map((line) => cells(line.text));
  return { header: rows[0], rows: rows.slice(!delimited || delimiter(rows[1]) ? 2 : 1), end };
}

// delimiter reports whether the cells of a table line form a delimiter row, such as |---|:-:|.
const delimiter = (row) => Boolean(row) && row.every((cell) => /^:?-+:?$/.test(cell));

function firstFilled(list, from = 0) {
  let index = from;
  while (index < list.length && blank(list[index])) index += 1;
  return index;
}

const same = (a, b) => a.length === b.length && a.every((value, index) => value === b[index]);

const headings = (titles) => titles.map((title) => `## ${title}`).join(', ') || 'none';

// An inline link or image: its mark, its text, its address and a title in double quotes,
// single quotes or parentheses. No part can contain the bracket or parenthesis that ends it,
// and the white space runs are atomic, by a lookahead and a back reference, so the time
// grows with the length of the text, also on a line of 200 KB of brackets.
const INLINE = new RegExp(
  '(!?)\\[([^\\[\\]]*)\\]\\((?=(\\s*))\\3<?([^()\\s<>]*)>?(?=(\\s*))\\5' +
    '(?:("[^"]*"|\'[^\']*\'|\\([^()]*\\))(?=(\\s*))\\7)?\\)',
  'g',
);

// plain removes each link address and image, and keeps the text of a link.
function plain(text) {
  return text.replace(INLINE, (all, bang, label) => (bang ? ' ' : label));
}

// codeSpans returns the start and end of each code span of text: a run of backticks, up to
// the next run of the same length. It reads each run once.
function codeSpans(text) {
  const runs = [];
  const tick = /`+/g;
  for (let match = tick.exec(text); match; match = tick.exec(text)) {
    runs.push({ at: match.index, size: match[0].length });
  }
  // bySize lists the indexes of the runs of each size in order, and passed has, per size,
  // the place in that list of the first run after the current one.
  const bySize = new Map();
  runs.forEach((run, index) => {
    if (!bySize.has(run.size)) bySize.set(run.size, []);
    bySize.get(run.size).push(index);
  });
  const passed = new Map();
  const spans = [];
  let index = 0;
  while (index < runs.length) {
    const run = runs[index];
    const same = bySize.get(run.size);
    let place = passed.get(run.size) || 0;
    while (place < same.length && same[place] <= index) place += 1;
    passed.set(run.size, place);
    if (place < same.length) {
      const close = runs[same[place]];
      spans.push({ start: run.at, end: close.at + close.size });
      index = same[place] + 1;
    } else {
      index += 1;
    }
  }
  return spans;
}

// withoutCode replaces each code span of text with a space.
function withoutCode(text) {
  let out = '';
  let from = 0;
  for (const span of codeSpans(text)) {
    out += `${text.slice(from, span.start)} `;
    from = span.end;
  }
  return out + text.slice(from);
}

// A word is a run of characters with no white space that contains a letter or a digit.
function words(text) {
  return (plain(text).match(/\S+/g) || []).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

// The words whose last full stop ends no sentence.
const ABBREVIATIONS = new Set(['e.g', 'i.e']);
// The capitalized words that go on a sentence after a word of unlessCapital of sentences, as
// in "6 p.m. Monday" or "approx. EUR 5": a weekday, a month, or a word of capital letters only.
const NAMED = new Set([
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'january',
  'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october',
  'november', 'december',
]);
const goesOn = (word) => NAMED.has(word.toLowerCase()) || /^\p{Lu}{2,}$/u.test(word);

const ENDS = '.!?';
const CLOSERS = '"\'’\u201d)]*_`';
const OPENERS = '"\'‘\u201c([*_`';

// A sentence ends at `.`, `!` or `?` with white space or the end after it, also when a
// quote, a bracket or a Markdown mark comes between, but not after a word of abbreviations,
// by default e.g. and i.e. It ends after a word of unlessCapital only when the next word
// starts with a capital letter and goesOn returns false for it. Text after the last end is
// one more. A scan, so the time grows with the length of the text. sentenceParts returns the
// text of each sentence, without the mark that ends it, and sentences their count.
function sentenceParts(text, { abbreviations = ABBREVIATIONS, unlessCapital = new Set() } = {}) {
  const source = plain(text);
  const parts = [];
  let start = 0;
  let index = 0;
  while (index < source.length) {
    if (!ENDS.includes(source[index])) {
      index += 1;
      continue;
    }
    const mark = index;
    while (index < source.length && ENDS.includes(source[index])) index += 1;
    while (index < source.length && CLOSERS.includes(source[index])) index += 1;
    if (index < source.length && !/\s/.test(source[index])) continue;
    // The word before the full stop: at most 8 letters and full stops, after no digit.
    let from = mark;
    while (from > Math.max(start, mark - 8) && /[\p{L}.]/u.test(source[from - 1])) from -= 1;
    const word = source.slice(from, mark).toLowerCase();
    const before = from > start ? source[from - 1] : ' ';
    if (source[mark] === '.' && !/[\p{L}\p{N}.]/u.test(before)) {
      if (abbreviations.has(word)) continue;
      if (unlessCapital.has(word)) {
        let next = index;
        while (next < source.length && /\s/.test(source[next])) next += 1;
        while (next < source.length && OPENERS.includes(source[next])) next += 1;
        if (!/\p{Lu}/u.test(source[next] || '')) continue;
        if (goesOn((/^[\p{L}]+/u.exec(source.slice(next)) || [''])[0])) continue;
      }
    }
    // The sentence keeps its closers, such as the quote in "Closed.", and loses its end marks.
    parts.push(`${source.slice(start, mark)}${source.slice(mark, index).replace(/[.!?]/g, '')}`);
    start = index;
  }
  parts.push(source.slice(start));
  return parts.filter((part) => /[\p{L}\p{N}]/u.test(part));
}

const sentences = (text, options) => sentenceParts(text, options).length;

// The columns that the white space at the start of a line takes, with a tab as far as the next
// multiple of 4.
function indentOf(text) {
  let column = 0;
  for (const char of text) {
    if (char === ' ') column += 1;
    else if (char === '\t') column += 4 - (column % 4);
    else break;
  }
  return column;
}

// counted returns the text whose words count, as
// artifact-text (SKILL.md:72-73: "diagrams, the wireframes, the tables") counts a text: no
// Mermaid block, image or line that starts with `|`. Other code blocks count.
function counted(text) {
  const kept = [];
  for (const line of lines(text)) {
    if (line.fenced) {
      if (line.info !== 'mermaid' && !line.edge) kept.push(line.text);
    } else if (!/^\s*\|/.test(line.text)) {
      kept.push(line.text);
    }
  }
  return kept.join('\n');
}

// MARKDOWN finds a Markdown mark in plain text: a code span, strong or emphasis marks, a link
// or image, or a heading, quote or list mark at the start.
const MARKDOWN = new RegExp(
  '`|\\*\\*|__|!?\\[[^\\[\\]]*\\]\\(|^\\s{0,3}(?:#{1,6}\\s|>|[-*+]\\s|\\d+[.)]\\s)' +
    '|(?:^|\\s)[*_][^\\s*_]',
);

// characters checks control and refused characters in text, the member where of file.
function characters(run, file, where, text, { oneLine = false } = {}) {
  run.did('characters');
  const at = where ? `${where} of ${file}` : file;
  // The place on the first line, and the whole place on the next when short() cuts it.
  const brief = short(at, 56);
  const whole = brief === at ? '' : `\nThe character is in ${at}.`;
  // artifact-text (SKILL.md:15-17: "Tab and line feed are the only control characters"): tab and
  // line feed are the only control characters, and a member that its skill lists as having no tab
  // or line feed contains neither.
  const control = CONTROL.exec(text) || (oneLine && /[\t\n]/.exec(text));
  if (control) {
    run.find(`Remove the control character ${hex(control[0])} from ${brief}.${whole}`);
  }
  // artifact-text (SKILL.md:18-24: "No text contains one of these characters"): the refused
  // characters.
  const refused = REFUSED.exec(text);
  if (refused) run.find(`Remove the refused character ${hex(refused[0])} from ${brief}.${whole}`);
}

// The ids of items: the id of a question, such as q4, which core writes, in lower case, since
// Q1 is also a quarter of a year; and each prefix that a module gives, then a hyphen and a
// number, in either case, such as step-2 for the prefix step. A prefix of one letter counts in
// lower case only, as q does: D-1 is also the day before a date, and D-4821 a number of an
// order. A name such as UTF-8, GPT-4 or top-10 is no id unless a module gives its prefix, and
// neither is a match with a file extension after it, such as step-1.md. idPatterns returns
// the pattern of a match in text and of a whole id, for the prefixes, each of letters.
const PATTERNS = new Map();
function idPatterns(prefixes) {
  const key = [...prefixes].sort().join('|');
  if (!PATTERNS.has(key)) {
    const named = prefixes.filter((prefix) => /^\p{L}+$/u.test(prefix));
    const id = `${named.length ? `(?:${named.join('|')})-[0-9]{1,6}|` : ''}q[0-9]{1,6}`;
    PATTERNS.set(key, {
      item: new RegExp(`(?:^|[^\\p{L}\\p{N}_-])(${id})(?![\\p{L}\\p{N}_-]|\\.[\\p{L}\\p{N}])`,
        'giu'),
      whole: new RegExp(`^(?:${id})$`, 'iu'),
    });
  }
  return PATTERNS.get(key);
}

// paths returns the start and end of each word of text that is a path, where a word runs up
// to a space, a quote or a bracket: a word with a slash that ends in a file extension or has
// a part between slashes with a letter that is no id, by whole, as docs/step-1 has. An empty
// part and a part of digits count as no such part, so ac-3/ac-4, AC-3/4 and ac-3/ are no path
// when ac is a prefix. One pass over the text.
function paths(text, whole) {
  const found = [];
  for (const match of text.matchAll(/[^\s"'\u201c\u201d()]+/g)) {
    const word = match[0].replace(/[.,;:!?]+$/, '');
    if (word.includes('/') && (/\.[\p{L}\p{N}]+$/u.test(word) ||
      word.split('/').some((part) => /\p{L}/u.test(part) && !whole.test(part)))) {
      found.push({ from: match.index, to: match.index + match[0].length });
    }
  }
  return found;
}

// QUOTED_AFTER and QUOTED_BEFORE match words in quotes right after an id, such as
// AC-3, "A member exports a list" or step-2 ("Send the refund"), and right before it.
const QUOTED_AFTER = /^`?[,:]?\s*\(?\s*["\u201c]([^"\u201c\u201d]*)["\u201d]/;
const QUOTED_BEFORE = /["\u201c]([^"\u201c\u201d]*)["\u201d]\s*[,:(]?\s*`?$/;

// bareId returns the first id of an item in text that has no words in quotes beside it, or
// null. The words in quotes come right after the id or right before it, and contain a
// letter. Quotes around the id alone, as in "AC-3", are no words. A link address and a web
// address count as no text. prefixes are the prefixes of ids that the modules give, as
// idPatterns reads them. With questions false, the id of a question counts as no id, and
// except, an id, counts as no id in any case.
function bareId(text, { prefixes = [], questions = true, except } = {}) {
  const { item, whole } = idPatterns(prefixes);
  const shown = plain(text).replace(/\b(?:https?|ftp|file):\/\/\S*/gi, ' ');
  const inPaths = paths(shown, whole);
  let next = 0;
  for (const match of shown.matchAll(item)) {
    const id = match[1];
    const question = /^q[0-9]+$/i.test(id);
    if (/^\p{Lu}(?:-|[0-9])/u.test(id) || (question && !questions)) continue;
    if (typeof except === 'string' && id.toLowerCase() === except.toLowerCase()) continue;
    let start = match.index + match[0].length - id.length;
    let end = match.index + match[0].length;
    // The matches come in order, so the paths before this id stay behind.
    while (next < inPaths.length && inPaths[next].to <= start) next += 1;
    if (next < inPaths.length && inPaths[next].from <= start) continue;
    // Quotes around the id alone belong to the id.
    if (/["\u201c]$/.test(shown.slice(0, start)) && /^["\u201d]/.test(shown.slice(end))) {
      start -= 1;
      end += 1;
    }
    const words = (found) => Boolean(found) && /\p{L}/u.test(found[1]);
    if (!words(QUOTED_AFTER.exec(shown.slice(end))) &&
      !words(QUOTED_BEFORE.exec(shown.slice(0, start)))) {
      return id;
    }
  }
  return null;
}

// address returns what breaks the link rule of
// artifact-text (SKILL.md:25-29: "The address of each link in a text"), or null.
function address(addr) {
  if (/^http:\/\//i.test(addr)) return 'write it as https://, never http://';
  if (!/^https:\/\//.test(addr)) return 'write an absolute https:// address';
  if (addr.length > 2048) return 'keep it to 2048 characters';
  const host = addr.slice('https://'.length).split(/[/?#]/)[0];
  if (!host) return 'give it a host';
  if (host.includes('@')) return 'remove the user name before @ from its host';
  if (host.includes('\\')) return 'remove the backslash from its host';
  if (/\s/u.test(addr) || CONTROL.test(addr) || REFUSED.test(addr)) {
    return 'remove the space, control or refused character';
  }
  return null;
}

// imageStarts returns the first image start of each kind on each line of text, as
// { line, text, mark }: a "![" with an even number of backslashes right before it (an odd number
// makes it a literal "![", and "\\![" has an even number), and a "<img" in any case, whatever
// comes before it. It reads no Markdown, so that no form of an image is missed: it also finds a
// start in a code block, in inline code, in a quote and in a list item.
function imageStarts(text) {
  const found = [];
  lineList(text).forEach((line, index) => {
    let bang = line.indexOf('![');
    while (bang !== -1) {
      let slashes = 0;
      while (bang - slashes > 0 && line[bang - slashes - 1] === '\\') slashes += 1;
      if (slashes % 2 === 0) break;
      bang = line.indexOf('![', bang + 1);
    }
    if (bang !== -1) found.push({ line: index + 1, text: line, mark: '![' });
    if (/<img/i.test(line)) found.push({ line: index + 1, text: line, mark: '<img' });
  });
  return found;
}

// The most quote marks and list marks that a line may start with, and the most levels of
// nesting by indentation. From 128 levels of nesting, Qory Apiary shows the whole text as plain
// text. The check refuses 60, to stay far from it.
const MAX_MARKS = 60;
const MARK = /[ \t]*(?:>|(?:[-*+]|\d{1,9}[.)])(?=[ \t]|$))/y;

// marks returns how many quote marks and list marks, each with the spaces before it, a line
// starts with.
function marks(line) {
  MARK.lastIndex = 0;
  let count = 0;
  while (MARK.test(line)) count += 1;
  return count;
}

// shownAsText checks the text that is the member where of file, as every Markdown text needs
// it: Qory Apiary shows a text as plain text when a line starts with 60 or more quote and list
// marks, or sits 60 or more list items deep by its indentation, and when the text has U+FFFD,
// the character that stands for a byte that is no UTF-8.
// shortcut: the nesting of inline marks, such as emphasis in emphasis or a link in a link, also
// reaches the limit of 128 levels and is not counted. Count it when such a text is shown as
// plain text.
function shownAsText(run, file, where, text) {
  const at = where ? `${where} of ${file}` : file;
  const rows = lineList(text);
  const refuse = (fix, index) => {
    const spaced = rows[index].replace(/[ \t]+/g, ' ').trimStart();
    const shown = [...spaced.slice(0, 160)].slice(0, 40).join('');
    const whole = fix.brief === at ? '' : `\nThe text is in ${at}.`;
    run.find(`${fix.line}\nLine ${index + 1} is ${quote(shown)}.${whole}`);
  };
  // The first line of a finding stays within 100 characters, so a long place goes to a line
  // after it.
  const brief = (room) => short(at, Math.max(12, 100 - room));
  const nested = lines(text).map((line) => line.levels || 0);
  const levels = rows.map((line, index) =>
    Math.max(BREAK.test(line) ? 0 : marks(line), nested[index]));
  const deep = levels.findIndex((count) => count >= MAX_MARKS);
  if (deep !== -1) {
    const tail = `: line ${deep + 1} has ${levels[deep]} levels, and the check allows 59.`;
    const place = brief(29 + tail.length);
    refuse({ brief: place, line: `Remove the deep nesting from ${place}${tail}` }, deep);
  }
  const broken = rows.findIndex((line) => line.includes('\uFFFD'));
  if (broken !== -1) {
    const place = brief(30 + 42);
    const fix = `Save ${place} as UTF-8: Qory Apiary shows it as plain text.`;
    refuse({ brief: place, line: fix }, broken);
  }
}

// links checks each link and image of Markdown text outside code. images(addr) returns
// whether the skill for the artifact allows that image, and links whether it allows a link.
// With everyImage, the check refuses each "![" and "<img", as imageStarts() finds them, and
// images(addr) decides on none of them.
function links(
  run,
  file,
  where,
  text,
  { images = () => false, allowLinks = true, everyImage = false } = {},
) {
  run.did('links');
  shownAsText(run, file, where, text);
  const at = where ? `${where} of ${file}` : file;
  if (everyImage) {
    for (const start of imageStarts(text)) {
      const shown = [...start.text.slice(0, 160)].slice(0, 40).join('');
      run.find(`Remove \`![\` and \`<img\` from ${short(at)}, also inside code.\n` +
        `Line ${start.line} is ${quote(shown)}.\n` +
        'Outside code, write `\\![` for a literal `![`.');
    }
  }
  for (const line of lines(text)) {
    if (line.fenced) continue;
    let rest = withoutCode(line.text);
    const found = [];
    rest = rest.replace(INLINE, (all, bang, _text, _space, addr, ...tail) => {
      // With everyImage, imageStarts() refuses each "![" that an odd number of backslashes does
      // not escape. A match whose "!" is escaped is a link and gets the checks of a link.
      let slashes = 0;
      const offset = tail[tail.length - 2];
      while (bang && everyImage && offset - slashes > 0 && rest[offset - slashes - 1] === '\\') {
        slashes += 1;
      }
      const image = bang === '!' && !(everyImage && slashes % 2 === 1);
      if (!everyImage || !image) found.push({ image, addr });
      return ' ';
    });
    rest = rest.replace(/<([a-z][a-z0-9+.-]*:[^<>\s]*)>/gi, (all, addr) => {
      found.push({ image: false, addr });
      return ' ';
    });
    const definition = /^\s{0,3}\[[^\]]+\]:\s*<?(\S+?)>?(\s|$)/.exec(rest);
    if (definition) {
      found.push({ image: false, addr: definition[1] });
      rest = '';
    }
    for (const bare of rest.match(/\b(?:https?|ftp|file):\/\/[^\s<>()\]]*/gi) || []) {
      found.push({ image: false, addr: bare });
    }
    for (const link of found) {
      if (link.image) {
        // artifact-text (SKILL.md:13-14: "Use no image in Markdown"): no image, unless the skill of
        // the artifact allows it.
        if (!images(link.addr)) {
          run.find(`Remove the image ${quote(short(link.addr, 32))} from ${short(at)}.\nThe ` +
            `image is ${quote(link.addr)} in ${at}.`);
        }
        continue;
      }
      if (!allowLinks) {
        run.find(`Remove the link ${quote(short(link.addr, 32))} from ${short(at)}.\nThe link ` +
          `is ${quote(link.addr)}, and ${at} may have no link.`);
        continue;
      }
      const why = address(link.addr);
      if (why) {
        run.find(`Fix the link ${quote(short(link.addr, 32))}: ${why}.\nThe link is ` +
          `${quote(link.addr)} in ${at}.`);
      }
    }
  }
}

// machinePattern returns the pattern of the folders of the machine a run is on: the artifact
// folder, the folder of the copied destinations, qory's folder, the working folder /workspace/ of
// a run, a folder of .qory, a home folder by ~/, /Users/<name>/, the home folder /home/agent/ of
// qory's agent image, home (the home folder of the user that runs the script, from HOME) when it
// has two or more parts or is /root, and the temporary folders of macOS, also by their real path
// under /private. A general name such as /run/, /lib/ or /tmp/ is no such folder, and neither is
// any other /home/<name>/, because an app's route can start with it.
function machinePattern(home) {
  const folder = typeof home === 'string' && path.isAbsolute(home)
    ? path.posix.normalize(home).replace(/\/+$/, '') : '';
  const parts = folder.split('/').filter(Boolean).length;
  const own = parts >= 2 || folder === '/root'
    ? `|${folder.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/` : '';
  return new RegExp(
    `(^|[\\s\`'"(<[=:])((?:/private)?/tmp/qory-(?:artifacts|destinations)(?![\\w.-])|/qory/` +
      '|/workspace/|~/' +
      `|/Users/|/home/agent/${own}|(?:/private)?/var/folders/)` +
      `|(^|[\\s\`'"(<[=:/])\\.qory/`,
    'g',
  );
}

const ROUTE = /^(?:GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS) \/\S*$/;

const PATH_END = /[^\s`'")>\]]*/y;

// routes returns the path of each link address of text, and each of its leading parts that
// ends before a /: for https://shop.example.com/home/orders, /home/orders and /home.
function routes(text) {
  const out = new Set();
  for (const addr of text.match(/\bhttps?:\/\/[^\s<>()`'"\]]*/gi) || []) {
    // A longer address breaks the link rule anyway, and its parts would take long to list.
    if (addr.length > 2048) continue;
    const after = addr.replace(/^https?:\/\/[^/?#]*/i, '').split(/[?#]/)[0].replace(/\/+$/, '');
    for (let end = after.indexOf('/', 1); end > 0; end = after.indexOf('/', end + 1)) {
      out.add(after.slice(0, end));
    }
    out.add(after);
  }
  return out;
}

// routeShown reports whether the path found in span, a code span of text, is a URL route
// that the text shows: the span is a method and the path, such as `GET /home/orders`, or a
// link of the text has the path, such as https://shop.example.com/home/orders. shown has the
// paths of routes(text).
function routeShown(text, span, found, shown) {
  const inner = text.slice(span.start, span.end).replace(/^`+|`+$/g, '').trim();
  return ROUTE.test(inner) || shown.has(found.replace(/[.,;:]+$/, '').replace(/\/+$/, ''));
}

// machinePath returns { start, end, found } of the first path in text of the machine the run is
// on, as machines, the pattern of machinePattern, lists them, or null: found is the path, and
// start to end its part of the machine, such as /workspace/. A path in a code span that is also a
// URL route of the text is no such path, and neither is a path for which skip returns true.
function machinePath(machines, text, skip = () => false) {
  let spans = null;
  let shown = null;
  let place = 0;
  machines.lastIndex = 0;
  for (let machine = machines.exec(text); machine; machine = machines.exec(text)) {
    const start = machine.index + (machine[1] === undefined ? machine[3] : machine[1]).length;
    PATH_END.lastIndex = start;
    const found = PATH_END.exec(text)[0];
    if (skip(found)) continue;
    if (!spans) {
      spans = codeSpans(text);
      shown = routes(text);
    }
    // The matches come in order, so place only moves forward through the spans.
    while (place < spans.length && spans[place].end <= start) place += 1;
    const span = spans[place];
    if (span && span.start < start && routeShown(text, span, found, shown)) continue;
    return { start, end: machine.index + machine[0].length, found };
  }
  return null;
}

// machinePaths checks text, at the member at of a file, for a path of the machine the run is
// on, as machinePath reads it with skip, and finds the first.
function machinePaths(run, at, text, skip) {
  const first = machinePath(run.context.machine, text, skip);
  if (first) {
    run.find(`Remove the path of the machine the run is on from ${short(at)}.\nThe path is ` +
      `${quote(first.found)} in ${at}.`);
  }
}

// withoutMachine returns text with each path that machinePath finds without its part of the
// machine, such as src/a.ts for /workspace/src/a.ts.
function withoutMachine(machines, text) {
  let out = text;
  for (let one = machinePath(machines, out); one; one = machinePath(machines, out)) {
    out = out.slice(0, one.start) + out.slice(one.end).replace(/^\/+/, '');
  }
  return out;
}

// topSections returns the ## sections, and finds text before the first one.
function topSections(run, file, list) {
  const parts = sections(list, 2);
  if (parts[0].lines.some((line) => !blank(line))) {
    run.find(`Start ${file} with its first ## heading: it has text before that heading.`);
  }
  return parts.slice(1);
}

module.exports = {
  lineList, headingLevel, fence, lines, sections, blank, isRow, isPoint, cells, table, delimiter,
  firstFilled, same, headings, INLINE, plain, codeSpans, withoutCode, words, ABBREVIATIONS,
  sentences, sentenceParts, counted, MARKDOWN, characters, address, links,
  machinePattern, machinePaths, withoutMachine, topSections, bareId, shownAsText,
};
