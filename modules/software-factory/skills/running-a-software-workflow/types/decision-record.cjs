// The check of the type decision-record, as writing-decisions lists its rules.
'use strict';

module.exports = (lib) => {
  const {
    blank, brief, criterionMap, headings, idHistory, isObject, lines, markdownText, parseJson,
    quote, REMOVED, runNumber, same, sections, topSections, valueText, wordLimit,
  } = lib;
  const mermaid = require('../lib/mermaid.cjs');

  const DECISION_ITEMS = ['Decision', 'Rests on', 'Today', 'Why', 'Question', 'Cost'];

  const OPEN_DECISION = 'open until the questions are answered.';

  const NO_CHOICE = 'The spec leaves no technical choice open.';

  // writing-decisions (SKILL.md:110: "the record at most 2"): at most 2
  // Mermaid diagrams in decisions that are not removed.
  const MAX_DIAGRAMS = 2;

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

  // decisions reads decision-record.md: one entry per ### heading, with its items and its
  // Mermaid blocks, which end the item before them. diagrams counts the blocks, drawn the
  // MERMAID_LINE lines, off those that no block starts at, unclosed is the block with no closing
  // fence, placed and last say where the blocks stand in the decision.
  function decisions(text) {
    return sections(lines(text), 3)
      .slice(1)
      .map((part) => {
        const heading = /^`(decision-\d+)`: .+$/.exec(part.title);
        const items = [];
        const blocks = [];
        let block = null;
        // A line right after an item continues it, indented or not, as in Markdown.
        let continues = false;
        part.lines.forEach((line, index) => {
          if (line.fenced && (line.info === 'mermaid' || line.amp)) {
            const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line.text);
            // The opening line may start with a list mark, as in "- ```mermaid".
            const run = /(`{3,}|~{3,})/.exec(line.text);
            if (!block && run) {
              block = {
                char: run[1][0], size: run[1].length, start: index, end: null,
                items: items.length, open: line.text,
              };
              blocks.push(block);
            } else if (block && mark && mark[1][0] === block.char && mark[1].length >= block.size &&
              /^ {0,3}(`{3,}|~{3,})\s*$/.test(line.text)) {
              block.end = index;
              block.text = part.lines.slice(block.start + 1, index).map((one) => one.text)
                .join('\n');
              block = null;
            }
            continues = false;
            return;
          }
          if (blank(line)) {
            continues = false;
            return;
          }
          if (/^- /.test(line.text)) items.push(line.text.slice(2).trim());
          else if (items.length && items[items.length - 1] !== null &&
            (continues || /^\s+\S/.test(line.text))) {
            items[items.length - 1] += ` ${line.text.trim()}`;
          } else items.push(null);
          continues = items[items.length - 1] !== null;
        });
        const drawn = part.lines.flatMap((line, index) => (
          MERMAID_LINE.test(line.text) ? [index] : []));
        const placed = blocks.every((one) => one.end !== null && one.items > 0 &&
          one.start > 0 && blank(part.lines[one.start - 1]));
        const last = blocks.every((one) => one.end === null || part.lines.slice(one.end + 1)
          .every(blank));
        const fields = items.map((item) => {
          const match = item === null ? null : /^([^:]+): (.*)$/.exec(item);
          return match ? { name: match[1], value: match[2] } : { name: null, value: item };
        });
        const decision = fields.find((field) => field.name === 'Decision');
        return {
          heading: part.title,
          id: heading ? heading[1] : null,
          fields,
          diagrams: blocks.length,
          drawn: Math.max(blocks.length, drawn.length),
          off: drawn.filter((index) => !blocks.some((one) => one.start === index)).length,
          blocks,
          open: Boolean(decision && decision.value === OPEN_DECISION),
          unclosed: blocks.find((one) => one.end === null) || null,
          placed,
          last,
          removed: items.length === 1 && items[0] !== null && REMOVED.test(items[0]),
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
    if (!refused) {
      if (!mermaid.directive(block.text)) return null;
      return `Remove the %%{ line from the Mermaid block of ${id}.\nQory Apiary strips it ` +
        'before it draws, and a record needs none.';
    }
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
  // writing-decisions (SKILL.md:123: "Write the diagram in a") lists them, or null.
  function blocksFinding(id, decision) {
    if (!decision.diagrams) return null;
    if (decision.unclosed) {
      const { char, size } = decision.unclosed;
      return `Close the Mermaid block of ${id} with a line of ${size} ` +
        `${char === '~' ? 'tildes' : 'backticks'}.`;
    }
    if (decision.removed) return `Remove the Mermaid diagram of ${id}: the decision is removed.`;
    if (decision.diagrams > 1) {
      return `Cut ${id} to one Mermaid diagram: it has ${decision.diagrams}.`;
    }
    if (!decision.placed) {
      return `Put the Mermaid diagram of ${id} after its last item, with a blank line before it.`;
    }
    if (!decision.last) {
      return `Put the text after the Mermaid diagram of ${id} above it, or delete it.`;
    }
    return blockFinding(id, decision.blocks[0]);
  }

  // diagramFinding reports the rule that the Mermaid blocks of a decision break, and the fix for
  // a block that Qory Apiary draws and that does not start at the line start.
  function diagramFinding(run, decision) {
    const id = idOf(decision.id);
    const fix = blocksFinding(id, decision);
    if (fix) run.find(fix + whole(decision.id));
    if (decision.off && fix !== fenceFix(id)) run.find(fenceFix(id) + whole(decision.id));
  }

  // A sentence of a criterion that "Rests on:" may not contain: one of at least this many words.
  // A shorter one may stand in a line by chance; a paraphrase stays with the reviewer.
  const COPY_WORDS = 4;

  // flat returns text in lower case, with each run of white space as one space.
  const flat = (text) => text.toLowerCase().replace(/\s+/g, ' ').trim();

  // copied returns the first sentence of text, the text of a criterion, that line contains, as
  // flat compares them, or null. A sentence ends at ".", "!" or "?" before white space, and
  // the mark is left out.
  function copied(line, text) {
    const sentences = flat(text).split(/(?<=[.!?]) /).map((one) => one.replace(/[.!?]+$/, ''));
    return sentences.find((one) => one.split(' ').length >= COPY_WORDS &&
      flat(line).includes(one)) || null;
  }

  // recommends reports whether an option of question has recommended: true.
  const recommends = (question) => Array.isArray(question.options) &&
    question.options.some((option) => isObject(option) && option.recommended === true);

  // askedIn reports whether the run whose number is number asked question, by asked.run, or
  // reopened it, by reopened.run of the last entry of its history.
  function askedIn(question, number) {
    const history = Array.isArray(question.history) ? question.history : [];
    const last = history[history.length - 1];
    return (isObject(question.asked) && question.asked.run === number) ||
      (isObject(last) && isObject(last.reopened) && last.reopened.run === number);
  }

  // waitingIds returns the ids of the questions that are open in the newest questions version
  // of context: each still waits for a person's answer, whichever run asked it.
  function waitingIds(context) {
    const newest = context.newest('questions', 'questions.json');
    if (!newest) return new Set();
    return new Set(parseJson(newest.text, 'questions.json', 'questions').questions
      .filter((question) => isObject(question) && question.state === 'open')
      .map((question) => question.id));
  }

  function decisionRecord(run, files) {
    const md = files.get('decision-record.md');
    const list = lines(md);
    // writing-decisions (SKILL.md:32-48, 80-81: "Use this form, in this order"): ## Decisions only,
    // each decision with its items in order, or only its reason when removed. The no-choice line
    // alone only
    // checking-decisions (SKILL.md:76-77, 101: "The spec leaves no technical choice open.") has.
    run.did('sections');
    const parts = topSections(run, 'decision-record.md', list);
    const titles = parts.map((part) => part.title);
    const all = decisions(md);
    if (!same(titles, ['Decisions'])) {
      run.find('Give decision-record.md only the section ## Decisions.\nIt has ' +
        `${headings(titles)}.`);
    } else {
      const units = sections(parts[0].lines, 3);
      const before = units[0].lines.filter((line) => !blank(line)).map((line) => line.text.trim());
      if (units.length === 1 && !same(before, [NO_CHOICE])) {
        run.find('Add a decision to decision-record.md, or write only one line under ## ' +
          `Decisions.\nThat line is "${NO_CHOICE}"`);
      }
      if (units.length > 1 && before.length) {
        run.find(
          'Start ## Decisions in decision-record.md with a ### decision: ' +
            'it has text before the first.',
        );
      }
    }
    // A fence outside the decisions or under a heading that is no decision heading is no block of
    // a decision, and Qory Apiary draws it too: the record gets the fix.
    const outside = sections(list, 3)[0].lines.filter((line) => MERMAID_LINE.test(line.text))
      .length + all.reduce((sum, decision) => sum + (decision.id ? 0 : decision.drawn), 0);
    if (outside) run.find(fenceFix('decision-record.md'));
    for (const decision of all) {
      if (!decision.id) {
        const shown = brief(decision.heading, 32);
        const more = shown === decision.heading ? ''
          : `\nThe whole heading is ${quote(decision.heading)}.`;
        run.find(
          `Write the heading ${quote(shown)} of decision-record.md as a decision heading.\nA ` +
            `decision heading is ### and decision-<N> in backticks, a colon and the choice.${more}`,
        );
        continue;
      }
      diagramFinding(run, decision);
      if (decision.removed) continue;
      const expected = decision.open ? DECISION_ITEMS.slice(0, -1) : DECISION_ITEMS;
      const names = decision.fields.map((field) => field.name);
      if (!same(names, expected)) {
        run.find(`Give ${idOf(decision.id)} its ${expected.length} items in their order, or only ` +
          `"- Removed, because <the reason>."\nThe items are ` +
          `${expected.map((name) => `"${name}:"`).join(', ')}.${whole(decision.id)}`);
      }
    }
    wordLimit(run, 'decision-record.md', md, false, { tables: true });
    // writing-decisions (SKILL.md:152: "a third diagram in the record fail"): the Mermaid
    // blocks of decisions that are not removed, wherever they stand.
    const diagrams = all.reduce((sum, decision) => sum + (decision.removed ? 0 : decision.drawn),
      0);
    if (diagrams > MAX_DIAGRAMS) {
      run.find(`Cut decision-record.md to ${MAX_DIAGRAMS} Mermaid diagrams: it has ${diagrams}.\n` +
        'Keep the diagrams of the decisions that change how two parts call each other or a ' +
        'state flow.');
    }
    // writing-decisions (SKILL.md:89-90: "an open decision with `- Rests on: no criterion yet.`"):
    // "Rests on:" lists ac-N of the newest criteria that are not removed; an open decision may have
    // "no criterion yet.", and after a person's no, a decision has "no criterion, by the answer."
    let byId = null;
    for (const decision of all) {
      const field = decision.fields.find((candidate) => candidate.name === 'Rests on');
      if (!field || decision.removed) continue;
      run.did('rests on');
      if (field.value === 'no criterion, by the answer.') continue;
      if (field.value === 'no criterion yet.') {
        if (!decision.open) {
          run.find(`List the ac-N that ${idOf(decision.id)} rests on, or write "Rests on: no ` +
            `criterion, by the answer."\n${decision.id} is decided. Only an open decision has ` +
            '"Rests on: no criterion yet."');
        }
        continue;
      }
      const cited = field.value.match(/ac-\d+/g) || [];
      if (cited.length === 0) {
        run.find(`List the ac-N that ${idOf(decision.id)} rests on, on its "Rests on:" line.` +
          whole(decision.id));
      }
      if (cited.length && !byId) {
        byId = criterionMap(run);
      }
      const copies = [];
      for (const id of cited) {
        const criterion = byId.get(id);
        if (!criterion || criterion.removed) {
          run.find(`Cite on "Rests on:" of ${idOf(decision.id)} only criteria that exist and are ` +
            `not removed.\n${id} is ${criterion ? 'removed' : 'not in the newest criteria'}.` +
            whole(decision.id));
        } else if (!copies.includes(id) && copied(field.value, criterion.text)) copies.push(id);
      }
      // checking-decisions (SKILL.md:90: "copies no sentence of a criterion it cites"): "Rests
      // on:" copies no sentence of a criterion that it cites.
      if (copies.length) {
        run.find(`Cut the criterion text from "Rests on:" of ${idOf(decision.id)}: list only ` +
          `the ac-N.\nThe line copies the text of ${copies.join(', ')}.${whole(decision.id)}`);
      }
    }
    // writing-decisions (SKILL.md:43: "- Question: `q6`."): "Question:" cites a question
    // of this run. That it is decided or answered, and open for an open decision, only
    // checking-decisions (SKILL.md:91: "in the state that the decision needs") states.
    let questions = null;
    // The run's number and the open questions of the newest version, each read once, and only
    // for an open decision that cites an open question.
    let number;
    let waiting;
    for (const decision of all) {
      const field = decision.fields.find((candidate) => candidate.name === 'Question');
      if (!field || decision.removed) continue;
      run.did('questions cited');
      const cited = field.value.match(/q\d+/g) || [];
      if (cited.length === 0) {
        run.find(`Cite the question of ${idOf(decision.id)} on its "Question:" line.` +
          whole(decision.id));
      }
      if (cited.length && !questions) {
        questions = new Map(run.context.questions().map((question) => [question.id, question]));
      }
      const states = decision.open ? ['open'] : ['decided', 'answered'];
      // found has the question of each cited id, undefined when it is not there.
      const found = [];
      for (const id of cited) {
        const question = questions.get(id);
        // A push reads only the newest questions, which do not have this run's new questions
        // yet, so only the check form finds an id that is not there.
        if (!question) {
          if (run.context.mode === 'check') {
            run.find(`Cite on "Question:" of ${idOf(decision.id)} a question of this run's ` +
              `questions.\n${id} is not there.${whole(decision.id)}`);
          }
        } else if (!states.includes(question.state)) {
          run.find(`Cite on "Question:" of ${idOf(decision.id)} a question that is ` +
            `${states.join(' or ')}.\n${id} is ${question.state}.${whole(decision.id)}`);
        }
        found.push(question);
      }
      // checking-decisions (SKILL.md:92-94: "this run asked or reopened"): in a run, each open
      // question that an open decision cites is open in the newest questions, or is one that
      // the run asked or reopened.
      for (const [place, question] of found.entries()) {
        if (!decision.open || !question || question.state !== 'open' ||
          cited.indexOf(cited[place]) !== place) continue;
        if (number === undefined) number = runNumber(run.context);
        if (number === null) break;
        run.did('questions of the run');
        if (askedIn(question, number)) continue;
        if (!waiting) waiting = waitingIds(run.context);
        if (waiting.has(cited[place])) continue;
        const asked = isObject(question.asked) ? question.asked.run : undefined;
        run.find(`Cite on "Question:" of ${idOf(decision.id)} a question this run asked or ` +
          `reopened, or one open before it.\n${cited[place]} has asked.run ` +
          `${valueText(asked)}, and the run's number is ${number}. The newest questions ` +
          `version does not have ${cited[place]} open.${whole(decision.id)}`);
      }
      // checking-decisions (SKILL.md:90-91: "for an open decision, one"): an open decision
      // cites a question that recommends no option. Only when each cited question is there and
      // open: one that is not there may be a new question of this run.
      if (decision.open && found.length &&
        found.every((question) => question && question.state === 'open') &&
        found.every(recommends)) {
        run.find(`Write ${idOf(decision.id)} as its question recommends, or cite a question ` +
          `with no recommended option.\n${decision.id} is open, and ` +
          `${[...new Set(cited)].join(', ')} ${new Set(cited).size === 1 ? 'recommends'
            : 'recommend'} an option.`);
      }
    }
    const previous = run.context.history('decision-record', 'decision-record.md');
    idHistory(
      run,
      'decision-record.md',
      'decision',
      all,
      previous && { number: previous.number, items: decisions(previous.text) },
    );
    // artifact-text (SKILL.md:14-15: "Use no image in Markdown"): no image, and writing-decisions
    // allows none.
    markdownText(run, 'decision-record.md', md, { everyImage: true });
  }

  return {
    type: 'decision-record',
    main: 'decision-record.md',
    words: 'technical decision record',
    reviewer: 'decision-reviewer',
    // Its check reads the version that Context.history reads, which end --offline needs.
    history: true,
    check: decisionRecord,
  };
};
