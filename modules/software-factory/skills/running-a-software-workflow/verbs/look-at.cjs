// look-at: puts look-at.json, the sentences that the writer of the walkthrough wrote on what a
// person looks at before they accept the work, into the draft verification.json as look_at. It
// changes no other member. The first sentence of the writer comes first, then the lines on
// stand-ins that matrix wrote, then the other sentences. All together are at most the sentences
// of the schema: one sentence of the writer always fits, and the last line of matrix gives way
// to it. It checks the list by the schema of a verification and each sentence for the form of a
// secret, as the text of a pull request (lib/submission-text.cjs). With a finding or an empty
// list, the draft has only the lines of matrix, so no push sends the sentences of an earlier
// call. Like check, it exits 0 also with findings, and its last line counts them.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const SCHEMAS = path.join(__dirname, '..', 'schemas');
const LIST = 'look-at.json';
const FILE = 'verification.json';

module.exports = (lib) => {
  const { MATRIX_RECORD, artifactFolder, parseJson, plural, readFile, schema, secretFindings,
    writeJson } = lib;

  // fromMatrix returns look_at of the record of matrix in root, or none.
  function fromMatrix(root) {
    const file = path.join(root, MATRIX_RECORD);
    return (fs.existsSync(file) && parseJson(readFile(file, MATRIX_RECORD), MATRIX_RECORD)
      .look_at) || [];
  }

  // findingsOf returns the findings of list against look_at of the schema in loaded, with at
  // most maxItems sentences, else those of a secret.
  function findingsOf(list, loaded, maxItems, env) {
    const { properties, $defs } = loaded.schema;
    const found = schema.errors({ ...loaded, schema: { ...properties.look_at, $defs, maxItems } },
      list, LIST);
    return found.length ? found : list.flatMap((text, at) =>
      secretFindings({ text }, () => `/${at} of ${LIST}`, env));
  }

  function run(io) {
    const root = artifactFolder(io);
    const file = path.join(root, FILE);
    const { look_at: before, ...draft } = parseJson(readFile(file, FILE), FILE);
    const lines = fromMatrix(root);
    const loaded = schema.load(SCHEMAS, 'verification');
    const most = loaded.schema.properties.look_at.maxItems;
    let list;
    try {
      list = JSON.parse(fs.readFileSync(path.join(root, LIST), 'utf8'));
    } catch {
      // The finding below: the writer writes the file again.
    }
    const findings = list === undefined
      ? [`Write ${LIST} as a JSON list of sentences.\nThe file is missing or is no JSON.`]
      : findingsOf(list, loaded, Math.max(1, most - lines.length), io.env);
    const all = findings.length ? lines
      : [...list.slice(0, 1), ...lines.slice(0, most - list.length), ...list.slice(1)];
    writeJson(file, all.length ? { ...draft, look_at: all } : draft);
    io.print(findings, `Checked ${LIST}: ${plural(Array.isArray(list) ? list.length : 0,
      'sentence')}, ${plural(findings.length, 'finding')}.`);
    return 0;
  }

  return {
    'look-at': {
      usage: ['look-at'],
      args: (io, flag) => (flag === undefined ? null : 'Give look-at no argument.'),
      run,
    },
  };
};
