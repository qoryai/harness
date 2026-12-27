// look-at: puts look-at.json, the sentences that the writer of the walkthrough wrote on what a
// person looks at before they accept the work, into the draft verification.json as look_at. It
// changes no other member. It checks the list by the schema of a verification and each sentence
// for the form of a secret, as the text of a pull request (lib/submission-text.cjs). With a
// finding or an empty list, the draft has no look_at, so no push sends the sentences of an
// earlier call. Like check, it exits 0 also with findings, and its last line counts them. With
// the report of the reviewer, after the removal, a sentence that only findings marked `sentence`
// quote must have become the Fix of one of them, else it is a finding.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const SCHEMAS = path.join(__dirname, '..', 'schemas');
const LIST = 'look-at.json';
const FILE = 'verification.json';

module.exports = (lib) => {
  const { artifactFolder, parseJson, plural, readFile, schema, secretFindings, writeJson } = lib;

  // findingsOf returns the findings of list against look_at of the schema, else those of a secret.
  function findingsOf(list, env) {
    const loaded = schema.load(SCHEMAS, 'verification');
    const { properties, $defs } = loaded.schema;
    loaded.schema = { ...properties.look_at, $defs };
    const found = schema.errors(loaded, list, LIST);
    return found.length ? found : list.flatMap((text, at) =>
      secretFindings({ text }, () => `/${at} of ${LIST}`, env));
  }

  // unfixed returns a finding for each sentence of before, the list that the reviewer read, on
  // which report, the text of its report, has only findings marked `sentence`, and list has the
  // Fix of none of them. A report quotes with " or \".
  // shortcut: a finding of the earlier call leaves no before. Then list stands in for it, which
  // finds a sentence left as it was, not one with other new words. Keep the list that the
  // reviewer read when a run has that.
  function unfixed(report, before, list) {
    const findings = report.split(/^(?= *\d+\. Quote: )/m).slice(1).map((text) => {
      const [quote, fix] = [/Quote: "?([^]*?)"?\n *Problem: /,
        /^ *Fix: ([^]*?)\n *(?:Point|Marks): /m].map((field) =>
        ((field.exec(text) || [])[1] || '').replace(/\s+/g, ' ').replaceAll('\\"', '"'));
      return { number: parseInt(text, 10), quote, fix,
        marked: /^ *Marks: .*, sentence *$/m.test(text) };
    });
    return before.map((sentence) => findings
      .filter(({ quote }) => quote && (sentence.includes(quote) || quote.includes(sentence))))
      .filter((on) => on.length && on.every(({ marked }) => marked) &&
        !on.some(({ fix }) => list.some((text) => [text, `"${text}"`].includes(fix))))
      .map(([{ number }]) => `Replace the sentence of finding ${number} in ${LIST} with its ` +
        'Fix, word for word.\nNo sentence of the list is that Fix.');
  }

  function run(io, report) {
    const root = artifactFolder(io);
    const file = path.join(root, FILE);
    const { look_at: before, ...draft } = parseJson(readFile(file, FILE), FILE);
    let list;
    try {
      list = JSON.parse(fs.readFileSync(path.join(root, LIST), 'utf8'));
    } catch {
      // The finding below: the writer writes the file again.
    }
    const findings = list === undefined
      ? [`Write ${LIST} as a JSON list of sentences.\nThe file is missing or is no JSON.`]
      : findingsOf(list, io.env);
    if (report && !findings.length) {
      const text = readFile(path.resolve(io.cwd, report), report);
      findings.push(...unfixed(text, before || list, list));
    }
    writeJson(file, findings.length || !list.length ? draft : { ...draft, look_at: list });
    io.print(findings, `Checked ${LIST}: ${plural(Array.isArray(list) ? list.length : 0,
      'sentence')}, ${plural(findings.length, 'finding')}.`);
    return 0;
  }

  return {
    'look-at': {
      usage: ['look-at [<report>]'],
      args: (io, report, rest) => (rest.length ? 'Give look-at at most one report.' : null),
      run,
    },
  };
};
