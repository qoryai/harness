// The text format properties: a Java properties file, whose entries are the texts by their key.
// A line that ends with an odd number of backslashes goes on in the next line, without its
// leading white space; a line whose first character that is no white space is # or ! is a
// comment. The key ends at the first =, : or white space with no backslash before it, and
// \uXXXX, \t, \n, \r, \f and a backslash before any other character are escapes. A key that
// comes twice keeps its last value, as Java reads it (lib/proof-text.cjs of
// running-a-software-workflow reads it).
'use strict';

const ESCAPES = { t: '\t', n: '\n', r: '\r', f: '\f' };

// unescape returns text with its escapes read, or null for a \u with no four hex digits.
function unescape(text) {
  let bad = false;
  const out = text.replace(/\\(u(.{0,4})|.)/gs, (all, char, hex) => {
    if (char[0] === 'u' && char.length === 5 && /^[0-9a-fA-F]{4}$/.test(hex)) {
      return String.fromCharCode(parseInt(hex, 16));
    }
    if (char[0] === 'u') {
      bad = true;
      return '';
    }
    return Object.hasOwn(ESCAPES, char) ? ESCAPES[char] : char;
  });
  return bad ? null : out;
}

// scan returns the { key, value, range } of each entry of text, where range is the [start,
// end) range of its value with the separator, or { problem }.
function scan(text) {
  const entries = [];
  const lines = text.split('\n');
  let at = 0;
  for (let number = 0; number < lines.length; number += 1) {
    const start = at;
    let logical = lines[number].replace(/\r$/, '');
    at += lines[number].length + 1;
    if (/^[ \t\f]*([#!].*)?$/.test(logical)) continue;
    const first = number + 1;
    // A line with an odd number of backslashes at its end goes on in the next line.
    while (/(^|[^\\])(\\\\)*\\$/.test(logical) && number + 1 < lines.length) {
      number += 1;
      const next = lines[number].replace(/\r$/, '').replace(/^[ \t\f]+/, '');
      logical = `${logical.slice(0, -1)}${next}`;
      at += lines[number].length + 1;
    }
    const found = /^[ \t\f]*((?:[^\\=: \t\f]|\\.)*)/s.exec(logical);
    const key = unescape(found[1]);
    const rest = logical.slice(found[0].length).replace(/^[ \t\f]*[=:]?[ \t\f]*/, '');
    const value = unescape(rest);
    if (key === null || value === null) {
      return { problem: `line ${first} has a \\u with no four hex digits` };
    }
    const keyEnd = start + lines[first - 1].indexOf(found[1]) + found[1].length;
    entries.push({ key, value, range: [keyEnd, at - 1] });
  }
  return { entries };
}

// parse returns { value } for text, an object of the texts by their key, or { problem }.
function parse(text) {
  const got = scan(text);
  if (got.problem) return got;
  const value = Object.create(null);
  for (const { key, value: one } of got.entries) value[key] = one;
  return { value };
}

// layout returns text with the separator and the value of each entry replaced by one mark,
// with helpers.layout.
const layout = (text, helpers) => helpers.layout(text, [],
  scan(text).entries.map(({ range }) => range));

module.exports = { id: 'properties', form: 'a properties file', parse, layout };
