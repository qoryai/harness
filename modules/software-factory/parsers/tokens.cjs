// The parser plugin of design tokens: the dump of a JSON file of design tokens in look mode. A
// file is one when its path matches a pattern of token_files of the kind "a look-only change" in
// kind_data of short-path.json, so the plugin has no extension (lib/parse-dump.cjs of
// running-a-software-workflow runs it).
'use strict';

const { lookOf } = require('./lib/look.cjs');

// The deepest nesting of a design-token file that the proof reads.
const MOST_DEPTH = 64;

// tokens dumps a JSON file of design tokens: an object with a $value or value member is a token
// of its $type or type, which a group may give to its tokens, and a token of a look type masks
// its value.
function dump({ text, data, fail, helpers }) {
  const out = [];
  const { valueOk } = lookOf(data);
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    fail(error instanceof RangeError ? `it nests deeper than ${MOST_DEPTH} levels` : error.message);
  }
  const types = new Set(data.token_types || []);
  const walk = (node, depth, inherited, key) => {
    if (depth > MOST_DEPTH) fail(`it nests deeper than ${MOST_DEPTH} levels`);
    const ind = ' '.repeat(depth);
    if (node === null || typeof node !== 'object') {
      out.push(`${ind}${JSON.stringify(key)}: ${JSON.stringify(node)}`);
      return;
    }
    const declared = node.$type !== undefined ? node.$type : node.type;
    const kind = typeof declared === 'string' ? declared : inherited;
    const member = Object.hasOwn(node, '$value') ? '$value' : Object.hasOwn(node, 'value') ? 'value'
      : null;
    out.push(`${ind}${JSON.stringify(key)}: ${Array.isArray(node) ? 'LIST' : 'OBJECT'}`);
    for (const [name, child] of Object.entries(node)) {
      if (name === member && types.has(kind) && valueOk(JSON.stringify(child))) {
        out.push(`${ind} ${JSON.stringify(name)}: <${kind}>`);
      } else {
        walk(child, depth + 1, kind, name);
      }
    }
  };
  walk(value, 0, null, '');
  out.push(`LAYOUT ${JSON.stringify(helpers.jsonLayout(text))}`);
  return out;
}

module.exports = {
  id: 'tokens',
  extensions: {},
  modes: ['look'],
  needs: { packages: { tokens: [] } },
  kindData: {},
  validate: () => null,
  dump,
};
