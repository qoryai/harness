// The text format yaml: a file with one YAML 1.2 document whose top is a mapping. Its entries
// are the values at each path of keys, nested as in the file, with the types of the core schema,
// the types that JSON has: null, true and false, numbers, and any other scalar as a text, such
// as no, on or 2026-01-01. A key is a text, as in JSON, and an alias has the value of its anchor.
// The package yaml of qory.parsers_path parses the file; it is loaded when a file of the format
// is read (lib/proof-text.cjs of running-a-software-workflow reads it).
'use strict';

// uniqueKeys is off because the package compares each key with every key before it; read finds
// a repeated key.
const OPTIONS = { schema: 'core', resolveKnownTags: false, merge: false, uniqueKeys: false,
  prettyErrors: false };
const MARK = '\u0001';
// The most values that the aliases of a file may repeat: aliases of aliases grow without end.
const MOST_REPEATED = 10000;

class Problem extends Error {}

// valueRanges returns the [start, end) ranges of the scalar node of text that a reword may
// change: its quotes and its lines with their indentation, but not the comment after the | or >
// of a block text, nor the line breaks after the text.
function valueRanges(text, node) {
  const [from, to] = node.range;
  if (!node.type.startsWith('BLOCK')) return [[from, to]];
  const source = text.slice(from, to).trimEnd();
  const end = from + source.length;
  const header = /^([|>][-+\d]*)[ \t]+#[^\r\n]*/.exec(source);
  return header ? [[from, from + header[1].length], [from + header[0].length, end]]
    : [[from, end]];
}

// read returns { value, ranges } of text, with ranges the valueRanges of each text and each
// number that is a value, in the order of the file, or throws a Problem.
function read(text, { cut, load }) {
  const yaml = load('yaml');
  const doc = yaml.parseDocument(text, OPTIONS);
  const lineAt = (at) => `line ${text.slice(0, at).split('\n').length}`;
  const bad = doc.errors[0] || doc.warnings.find((one) => one.code === 'TAG_RESOLVE_FAILED');
  if (bad) {
    const tag = cut(text.slice(...bad.pos), 40);
    const why = {
      MULTIPLE_DOCS: 'starts a second document',
      TAG_RESOLVE_FAILED: `has the tag ${tag}, which the proof does not read`,
      RESOURCE_EXHAUSTION: 'nests too deeply',
    }[bad.code] || `is no valid YAML: ${cut(bad.message, 60)}`;
    throw new Problem(`${lineAt(bad.pos[0])} ${why}`);
  }
  const top = doc.contents;
  if (!yaml.isMap(top)) {
    throw new Problem(`its top value, on ${lineAt(top ? top.range[0] : 0)}, is no mapping`);
  }
  const ranges = [];
  const stop = (node, why) => {
    throw new Problem(`${lineAt(node.range[0])} ${why}`);
  };
  // The { value, size } of each anchor so far, with size the count of its values, or null inside
  // the value of the anchor.
  const anchors = new Map();
  let repeated = 0;
  const walk = (node, isKey) => {
    if (yaml.isAlias(node)) {
      const got = anchors.get(node.source);
      if (!got) stop(node, `has the alias ${cut(`*${node.source}`, 40)} with no anchor before it`);
      repeated += got.size;
      if (repeated > MOST_REPEATED) {
        stop(node, `has an alias, and the aliases repeat more than ${MOST_REPEATED} values`);
      }
      return got;
    }
    const got = { value: null, size: 1 };
    // A key of a flow mapping can have no value: { save }.
    if (!node) return got;
    if (node.anchor) anchors.set(node.anchor, null);
    const child = (one) => {
      const { value, size } = walk(one, false);
      got.size += size;
      return value;
    };
    if (yaml.isMap(node)) {
      got.value = Object.create(null);
      for (const { key, value } of node.items) {
        const name = walk(key, true).value;
        if (name !== null && typeof name === 'object') {
          stop(key, 'has a key that is a list or a mapping');
        }
        if (Object.hasOwn(got.value, String(name))) {
          stop(key, `repeats the key ${cut(JSON.stringify(String(name)), 40)}`);
        }
        got.value[String(name)] = child(value);
      }
    } else if (yaml.isSeq(node)) {
      got.value = node.items.map(child);
    } else {
      // .nan is null, as in JSON.stringify: NaN would differ from itself at the two commits.
      got.value = Number.isNaN(node.value) ? null : node.value;
      if (!isKey && ['string', 'number'].includes(typeof got.value)) {
        ranges.push(...valueRanges(text, node));
      }
    }
    if (node.anchor) anchors.set(node.anchor, got);
    return got;
  };
  return { value: walk(top, false).value, ranges };
}

// parse returns { value } for text, or { problem }.
function parse(text, helpers) {
  try {
    return { value: read(text, helpers).value };
  } catch (error) {
    if (!(error instanceof Problem)) throw error;
    return { problem: error.message };
  }
}

// layout returns text with each text and each number that is a value replaced by one mark.
// helpers.layout leaves out the white space at the end of a line, and this keeps every character.
function layout(text, helpers) {
  const parts = [];
  let at = 0;
  for (const [from, to] of read(text, helpers).ranges) {
    parts.push(text.slice(at, from));
    at = to;
  }
  return [...parts, text.slice(at)].join(MARK);
}

module.exports = { id: 'yaml', form: 'a YAML mapping', parse, layout };
