// The text format json: a translation file that is a JSON object, whose entries are the texts
// and the other values at each path of keys (lib/proof-text.cjs of
// running-a-software-workflow reads it).
'use strict';

// parse returns { value } for text, or { problem }.
function parse(text, helpers) {
  try {
    return { value: JSON.parse(text) };
  } catch (error) {
    return { problem: `it is no valid JSON: ${helpers.cut(String(error.message), 60)}` };
  }
}

// layout returns text with each string and each number replaced by one mark.
const layout = (text, helpers) => helpers.jsonLayout(text);

module.exports = { id: 'json', form: 'a JSON object', parse, layout };
