// The check of the standard type walkthrough: walkthrough.md. It checks only the Mermaid
// diagrams, which Qory Apiary draws: each is closed, and is one that Qory Apiary draws.
// writing-walkthroughs lists the layout, and checking-walkthroughs says what this check
// enforces.
'use strict';

const path = require('node:path');

const mermaid = require('../lib/mermaid.cjs');

// The file that the verb files writes, in the artifact folder.
const CHANGED = path.join('.reports', 'changed-files.json');

module.exports = (lib) => {
  const { brief, lines, sections } = lib;

  const FILE = 'walkthrough.md';

  // blocks returns the fenced blocks of list, each { info, text, closed }.
  function blocks(list) {
    const out = [];
    for (const line of list) {
      if (line.edge === 'open') out.push({ info: line.info, body: [], closed: false });
      else if (line.fenced && line.edge === 'close') out[out.length - 1].closed = true;
      else if (line.fenced && out.length) out[out.length - 1].body.push(line.text);
    }
    return out.map((block) => ({ ...block, text: block.body.join('\n') }));
  }

  // diagram finds a Mermaid diagram that is not closed, or one that Qory Apiary shows as text.
  function diagram(run, where, block) {
    if (block.info !== 'mermaid') return;
    const refused = mermaid.refusal(block.text);
    if (!block.closed) {
      run.find(`Close the Mermaid diagram of ${where} of ${FILE} with a line of three backticks.`);
    } else if (refused) {
      run.find(`Make the Mermaid diagram of ${where} one that Qory Apiary draws.\n` +
        `Qory Apiary shows it as text, because of its ${refused.reason}.`);
    }
  }

  // walkthrough checks the diagrams of each ## section, and of each ### group in it.
  function walkthrough(run, files) {
    run.did('diagrams');
    for (const top of sections(lines(files.get(FILE)), 2).slice(1)) {
      for (const one of [{ title: null, lines: sections(top.lines, 3)[0].lines },
        ...sections(top.lines, 3).slice(1)]) {
        const where = one.title === null ? `## ${brief(top.title, 40)}`
          : `### ${brief(one.title, 30)}`;
        for (const block of blocks(one.lines)) diagram(run, where, block);
      }
    }
  }

  return {
    type: 'walkthrough',
    main: FILE,
    words: 'walkthrough',
    reviewer: null,
    // The verification is stored before the walkthrough starts, so a walkthrough that fails
    // ends nothing.
    optional: ['walkthrough-writer', 'walkthrough-reviewer'],
    check: walkthrough,
  };
};

module.exports.CHANGED = CHANGED;
