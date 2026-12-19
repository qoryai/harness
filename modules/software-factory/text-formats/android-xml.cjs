// The text format android-xml: an Android string resource file, such as
// res/values-de/strings.xml. Its entries are the text of each <string> by its name, the text of
// each <item> of a <plurals> by its quantity, and the text of each <item> of a <string-array>
// by its place. A text keeps its inner markup, such as <b> or <xliff:g>, and its escapes, as
// the file has them. The file has an XML declaration, comments and white space around the
// elements of <resources>, and no other element (lib/proof-text.cjs of
// running-a-software-workflow reads it).
'use strict';

const NAME = /[A-Za-z_][\w:.-]*/y;
const ATTRIBUTE = /\s+([A-Za-z_][\w:.-]*)\s*=\s*("[^"<]*"|'[^'<]*')/y;
const SKIP = /(?:\s+|<!--[\s\S]*?-->|<\?xml[\s\S]*?\?>)*/y;

// scan returns { value, ranges } of text, with ranges the [start, end) range of each text with
// the > before it, or { problem }.
function scan(text) {
  let at = 0;
  const ranges = [];
  const fail = (why) => ({ problem: `it is no Android string resource file: ${why}` });
  const skip = () => {
    SKIP.lastIndex = at;
    SKIP.exec(text);
    at = SKIP.lastIndex;
  };
  // open reads a start tag at at and returns { name, attributes, empty }, or null.
  const open = () => {
    if (text[at] !== '<') return null;
    NAME.lastIndex = at + 1;
    const name = NAME.exec(text);
    if (!name) return null;
    at = NAME.lastIndex;
    const attributes = Object.create(null);
    for (;;) {
      ATTRIBUTE.lastIndex = at;
      const found = ATTRIBUTE.exec(text);
      if (!found) break;
      attributes[found[1]] = found[2].slice(1, -1);
      at = ATTRIBUTE.lastIndex;
    }
    const end = /\s*(\/?)>/y;
    end.lastIndex = at;
    const closed = end.exec(text);
    if (!closed) return null;
    at = end.lastIndex;
    return { name: name[0], attributes, empty: closed[1] === '/' };
  };
  // inner returns the text of the element name that starts at at, up to its end tag.
  const inner = (name, empty) => {
    if (empty) {
      ranges.push([at - 2, at]);
      return '';
    }
    const close = text.indexOf(`</${name}>`, at);
    if (close < 0) return null;
    ranges.push([at - 1, close]);
    const got = text.slice(at, close);
    at = close + name.length + 3;
    return got;
  };
  // items returns the <item> elements of the element name, each { attributes, text }.
  const items = (name) => {
    const list = [];
    for (;;) {
      skip();
      if (text.startsWith(`</${name}>`, at)) {
        at += name.length + 3;
        return list;
      }
      const item = open();
      if (!item || item.name !== 'item') return null;
      const got = inner('item', item.empty);
      if (got === null) return null;
      list.push({ attributes: item.attributes, text: got });
    }
  };
  skip();
  const root = open();
  if (!root || root.name !== 'resources' || root.empty) return fail('it has no <resources>');
  const value = Object.create(null);
  for (;;) {
    skip();
    if (text.startsWith('</resources>', at)) break;
    const element = open();
    if (!element) return fail(`it has text that is no element at character ${at + 1}`);
    const { name } = element.attributes;
    if (name === undefined) return fail(`it has a <${element.name}> with no name`);
    if (Object.hasOwn(value, name)) return fail(`it has the name ${JSON.stringify(name)} twice`);
    if (element.name === 'string') {
      const got = inner('string', element.empty);
      if (got === null) return fail(`the <string> ${JSON.stringify(name)} has no end tag`);
      value[name] = got;
    } else if (element.name === 'plurals' || element.name === 'string-array') {
      const list = element.empty ? [] : items(element.name);
      if (!list) return fail(`the <${element.name}> ${JSON.stringify(name)} has another element`);
      if (element.name === 'string-array') {
        value[name] = list.map((one) => one.text);
      } else {
        value[name] = Object.create(null);
        for (const one of list) value[name][one.attributes.quantity] = one.text;
      }
    } else {
      return fail(`it has the element <${element.name}>, which the proof does not read`);
    }
  }
  at += '</resources>'.length;
  skip();
  if (at < text.length) return fail('it has text after </resources>');
  return { value, ranges };
}

// parse returns { value } for text, or { problem }.
function parse(text) {
  const got = scan(text);
  return got.problem ? got : { value: got.value };
}

// layout returns text with each text replaced by one mark, with helpers.layout.
const layout = (text, helpers) => helpers.layout(text, [], scan(text).ranges);

module.exports = { id: 'android-xml', form: 'an Android string resource file', parse, layout };
