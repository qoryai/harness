// The check of the standard type walkthrough: walkthrough.md, with its sections found by
// their titles. It checks only the diagrams, which Qory Apiary draws: each code block is a
// Mermaid diagram that Qory Apiary draws, in a numbered group of ## Changes.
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
  const OTHER = 'Other changes';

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

  // diagram finds a block that is no Mermaid diagram, or one that Qory Apiary shows as text.
  function diagram(run, where, block) {
    const refused = block.info === 'mermaid' ? mermaid.refusal(block.text) : { reason: 'fence' };
    if (refused && refused.reason === 'fence') {
      run.find(`Remove the code block from ${where} of ${FILE}.\nThe only block that a ` +
        'walkthrough has is a Mermaid diagram.');
    } else if (!block.closed) {
      run.find(`Close the Mermaid diagram of ${where} of ${FILE} with a line of three backticks.`);
    } else if (refused) {
      run.find(`Make the Mermaid diagram of ${where} one that Qory Apiary draws.\n` +
        `Qory Apiary shows it as text, because of its ${refused.reason}.`);
    }
  }

  // changes finds a diagram under ### Other changes, and checks each block of ## Changes.
  function changes(run, part) {
    run.did('groups');
    for (const one of sections(part.lines, 3).slice(1)) {
      const name = `### ${brief(one.title, 30)}`;
      for (const block of blocks(one.lines)) {
        if (one.title === OTHER) {
          run.find(`Put the Mermaid diagram in a numbered group of ${FILE}.\nA diagram shows ` +
            'the call flow or state that a group changes, and ### Other changes has no group.');
        }
        diagram(run, name, block);
      }
    }
  }

  // strays finds a block outside ## Changes.
  function strays(run, top) {
    run.did('diagrams');
    for (const one of top.filter((part) => !/^Changes\b/.test(part.title))) {
      for (const block of blocks(one.lines)) {
        const where = `## ${brief(one.title, 40)} of ${FILE}`;
        if (block.info === 'mermaid') {
          run.find(`Put the Mermaid diagram in a group of ## Changes.\nIt is in ${where}.`);
        } else {
          run.find(`Remove the code block from ${where}.\nThe only block that a walkthrough ` +
            'has is a Mermaid diagram.');
        }
      }
    }
  }

  // walkthrough checks the blocks of each ## section; ## Changes may have its order rule.
  function walkthrough(run, files) {
    const top = sections(lines(files.get(FILE)), 2).slice(1);
    const changed = top.find((one) => /^Changes(?:, in .*)?$/.test(one.title));
    if (changed) changes(run, changed);
    strays(run, top);
  }

  return {
    type: 'walkthrough',
    main: FILE,
    words: 'walkthrough',
    reviewer: null,
    check: walkthrough,
  };
};

module.exports.CHANGED = CHANGED;
