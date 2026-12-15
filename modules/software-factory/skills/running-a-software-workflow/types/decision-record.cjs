// The check of the type decision-record: only its Mermaid blocks, which Qory Apiary draws, and
// the text rules of every Markdown document. No program reads the rest of the record.
'use strict';

module.exports = (lib) => {
  const { brief, lines, markdownText, quote, sections } = lib;
  const mermaid = require('../lib/mermaid.cjs');

  // A fence line, after spaces, ">" marks and list marks, with mermaid as the first word of its
  // info string, in any case, or with an "&" in it: a parser decodes an entity there. The info
  // string of a backtick fence has no backtick. Each run of marks is atomic, by a lookahead and
  // a back reference, so the time is linear in the length of the line.
  // shortcut: reads quote and list marks only, replace when a test with Apiary's parser exists.
  const MERMAID_LINE = new RegExp('^[ \\t]*(?:(?:>|[-*+](?=[ \\t])|\\d{1,9}[.)](?=[ \\t]))' +
    '[ \\t]*)*(?:(?=(`{3,}))\\1(?=[^`]*$)(?:[ \\t]*mermaid(?=\\s|$)|[^`]*&)' +
    '|(?=(~{3,}))\\2(?:[ \\t]*mermaid(?=\\s|$)|.*&))', 'i');

  // idOf returns the id of a decision as the first line of a finding shows it: up to 16
  // characters, else its start and its end. An id may have any number of digits. whole returns
  // a later line with the id when idOf shortens it, else nothing.
  const idOf = (id) => brief(id, 16);
  const whole = (id) => (idOf(id) === id ? '' : `\nThe whole id is ${id}.`);

  // decisions reads decision-record.md: one entry per ### heading, with its Mermaid blocks.
  // drawn counts the blocks and the MERMAID_LINE lines, off those that no block starts at, and
  // unclosed is the block with no closing fence.
  function decisions(text) {
    return sections(lines(text), 3)
      .slice(1)
      .map((part) => {
        const heading = /^`(decision-\d+)`: .+$/.exec(part.title);
        const blocks = [];
        let block = null;
        part.lines.forEach((line, index) => {
          if (!line.fenced || !(line.info === 'mermaid' || line.amp)) return;
          const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line.text);
          // The opening line may start with a list mark, as in "- ```mermaid".
          const run = /(`{3,}|~{3,})/.exec(line.text);
          if (!block && run) {
            block = { char: run[1][0], size: run[1].length, start: index, end: null,
              open: line.text };
            blocks.push(block);
          } else if (block && mark && mark[1][0] === block.char && mark[1].length >= block.size &&
            /^ {0,3}(`{3,}|~{3,})\s*$/.test(line.text)) {
            block.end = index;
            block.text = part.lines.slice(block.start + 1, index).map((one) => one.text)
              .join('\n');
            block = null;
          }
        });
        const drawn = part.lines.flatMap((line, index) => (
          MERMAID_LINE.test(line.text) ? [index] : []));
        return {
          id: heading ? heading[1] : null,
          diagrams: blocks.length,
          drawn: Math.max(blocks.length, drawn.length),
          off: drawn.filter((index) => !blocks.some((one) => one.start === index)).length,
          blocks,
          unclosed: blocks.find((one) => one.end === null) || null,
        };
      });
  }

  // fenceFix is the fix for a Mermaid block of name (a decision id, or the file for text outside
  // the decisions) with its fence anywhere but at the start of the line. Qory Apiary draws such
  // a block too, so the checks of a block, which read only the blocks at the line start, must
  // never be skipped: the record keeps only blocks at the line start.
  const fenceFix = (name) =>
    `Write the fence of the Mermaid block of ${name} as ${'```'}mermaid at the line start.`;

  // blockFinding returns the fix for a closed Mermaid block that Qory Apiary does not draw, or
  // null. It draws a block whose info string starts with mermaid (markdown.ex:328-339); a fence
  // indented 1 to 3 spaces may belong to the item above it, so the fence starts its line.
  function blockFinding(id, block) {
    const open = /^( *)(`{3,}|~{3,})(.*)$/.exec(block.open);
    if (!open || open[1] !== '' || !/^[ \t]*mermaid[ \t]*$/.test(open[3])) return fenceFix(id);
    const refused = mermaid.refusal(block.text);
    if (!refused) return null;
    if (refused.reason === 'type') {
      return `Start the Mermaid block of ${id} with a type that Qory Apiary draws.\n` +
        `The types are ${mermaid.TYPES.join(', ')}. ` +
        `The first word is ${quote(brief(refused.found, 32))}.`;
    }
    if (refused.reason === 'loads') {
      return `Remove the syntax that loads an address from the Mermaid block of ${id}.\nQory ` +
        'Apiary shows such a block as text: url(), @import, a node with img, properties or ' +
        'details.';
    }
    if (refused.reason === 'size') {
      return `Cut the Mermaid block of ${id} to ${mermaid.MAX_CHARACTERS} characters: it has ` +
        `${refused.found}.`;
    }
    return `Cut the Mermaid block of ${id} to ${mermaid.MAX_EDGES} edges: it has ${refused.found}.`;
  }

  // blocksFinding returns the first rule that the Mermaid blocks of a decision break, as
  // writing-decisions (SKILL.md:87: "Write the diagram in a") lists them, or null.
  function blocksFinding(id, decision) {
    if (!decision.diagrams) return null;
    if (decision.unclosed) {
      const { char, size } = decision.unclosed;
      return `Close the Mermaid block of ${id} with a line of ${size} ` +
        `${char === '~' ? 'tildes' : 'backticks'}.`;
    }
    for (const block of decision.blocks) {
      const fix = blockFinding(id, block);
      if (fix) return fix;
    }
    return null;
  }

  // diagramFinding reports the rule that the Mermaid blocks of a decision break, and the fix for
  // a block that Qory Apiary draws and that does not start at the line start.
  function diagramFinding(run, decision) {
    const id = idOf(decision.id);
    const fix = blocksFinding(id, decision);
    if (fix) run.find(fix + whole(decision.id));
    if (decision.off && fix !== fenceFix(id)) run.find(fenceFix(id) + whole(decision.id));
  }

  function decisionRecord(run, files) {
    const md = files.get('decision-record.md');
    const list = lines(md);
    const all = decisions(md);
    run.did('diagrams');
    // A fence outside the decisions or under a heading that is no decision heading is no block of
    // a decision, and Qory Apiary draws it too: the record gets the fix.
    const outside = sections(list, 3)[0].lines.filter((line) => MERMAID_LINE.test(line.text))
      .length + all.reduce((sum, decision) => sum + (decision.id ? 0 : decision.drawn), 0);
    if (outside) run.find(fenceFix('decision-record.md'));
    for (const decision of all.filter((one) => one.id)) diagramFinding(run, decision);
    // artifact-text (SKILL.md:13-14: "Use no image in Markdown"): no image, and writing-decisions
    // allows none.
    markdownText(run, 'decision-record.md', md, { everyImage: true });
  }

  return {
    type: 'decision-record',
    main: 'decision-record.md',
    words: 'technical decision record',
    reviewer: 'decision-reviewer',
    check: decisionRecord,
  };
};
