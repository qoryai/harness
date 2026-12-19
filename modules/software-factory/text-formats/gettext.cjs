// The text format gettext: a PO file, whose entries are the msgstr texts by their msgid, with
// msgctxt and the character U+0004 before it when the entry has one. A plural entry is an
// object of its msgstr[n] texts by n. The header, the entry with an empty msgid, is no entry,
// and the layout keeps its text, so that a change to it fails (lib/proof-text.cjs of
// running-a-software-workflow reads it).
'use strict';

const FIELD = /^(msgctxt|msgid|msgid_plural|msgstr(?:\[(\d+)\])?)[ \t]+("(?:[^"\\]|\\.)*")[ \t]*$/;
const MORE = /^[ \t]*("(?:[^"\\]|\\.)*")[ \t]*$/;
const ESCAPES = { n: '\n', t: '\t', r: '\r', a: '\x07', b: '\b', f: '\f', v: '\v', '\\': '\\',
  '"': '"', '?': '?', "'": "'" };

// unquote returns the text of a quoted string of a PO file, or null for an escape that the
// format lacks.
function unquote(quoted) {
  let bad = false;
  const text = quoted.slice(1, -1).replace(/\\(.)/g, (all, char) => {
    if (!Object.hasOwn(ESCAPES, char)) bad = true;
    return ESCAPES[char];
  });
  return bad ? null : text;
}

// scan returns { entries, quotes } of text, or { problem }: entries has { ctxt, id, plural,
// strs } of each entry, and quotes the [start, end) range of each msgstr field, from its first
// quote to its last, with the entry that it is of: a reword may wrap the text into more lines.
function scan(text) {
  const entries = [];
  const quotes = [];
  let entry = null;
  let field = null;
  let at = 0;
  const lines = text.split('\n');
  for (let number = 0; number < lines.length; number += 1) {
    const line = lines[number].replace(/\r$/, '');
    const start = at;
    at += lines[number].length + 1;
    if (/^[ \t]*(#.*)?$/.test(line)) continue;
    const head = FIELD.exec(line);
    const more = head ? null : MORE.exec(line);
    if (!head && !(more && field)) {
      return { problem: `line ${number + 1} is no line of a PO file` };
    }
    const quoted = head ? head[3] : more[1];
    const value = unquote(quoted);
    if (value === null) return { problem: `line ${number + 1} has an escape that PO lacks` };
    if (head) {
      const name = head[1];
      if ((name === 'msgctxt' || name === 'msgid') && (!entry || entry.done)) {
        entry = { ctxt: undefined, id: undefined, plural: undefined, strs: {}, done: false };
        entries.push(entry);
      }
      if (!entry) return { problem: `line ${number + 1} is no line of a PO file` };
      if (name.startsWith('msgstr')) entry.done = true;
      field = { name, index: head[2] };
      if (name === 'msgctxt') entry.ctxt = value;
      else if (name === 'msgid') entry.id = value;
      else if (name === 'msgid_plural') entry.plural = value;
      else entry.strs[head[2] === undefined ? '' : head[2]] = value;
    } else if (field.name === 'msgctxt') entry.ctxt += value;
    else if (field.name === 'msgid') entry.id += value;
    else if (field.name === 'msgid_plural') entry.plural += value;
    else entry.strs[field.index === undefined ? '' : field.index] += value;
    if (field.name.startsWith('msgstr')) {
      const from = start + line.indexOf(quoted);
      if (head) quotes.push({ range: [from, from + quoted.length], entry });
      else quotes[quotes.length - 1].range[1] = from + quoted.length;
    }
  }
  return { entries, quotes };
}

// keyOf returns the key of an entry: its msgid, after its msgctxt and U+0004 when it has one.
const keyOf = (entry) => (entry.ctxt === undefined ? entry.id : `${entry.ctxt}\u0004${entry.id}`);
const isHeader = (entry) => entry.ctxt === undefined && entry.id === '';

// parse returns { value } for text, an object of the texts by their key, or { problem }.
function parse(text) {
  const got = scan(text);
  if (got.problem) return got;
  const value = Object.create(null);
  for (const entry of got.entries) {
    if (entry.id === undefined || !entry.done) {
      return { problem: 'it has an entry with no msgid or msgstr' };
    }
    if (isHeader(entry)) continue;
    const key = keyOf(entry);
    if (Object.hasOwn(value, key)) {
      return { problem: `it has the msgid ${JSON.stringify(entry.id)} twice` };
    }
    const indexes = Object.keys(entry.strs);
    if ((entry.plural === undefined) !== (indexes.length === 1 && indexes[0] === '')) {
      return { problem: `the entry ${JSON.stringify(entry.id)} mixes msgstr and msgstr[n]` };
    }
    value[key] = entry.plural === undefined ? entry.strs['']
      : Object.assign(Object.create(null), entry.strs);
  }
  return { value };
}

// layout returns text with each msgstr field replaced by one mark, but those of the header,
// with helpers.layout. A byte order mark at the start stays in the layout, and scan reads the
// text after it.
function layout(text, helpers) {
  const bom = text.startsWith('\uFEFF') ? 1 : 0;
  const { quotes } = scan(text.slice(bom));
  return helpers.layout(text, [], quotes.filter(({ entry }) => !isHeader(entry))
    .map(({ range }) => [range[0] + bom, range[1] + bom]));
}

module.exports = { id: 'gettext', form: 'a PO file', parse, layout };
