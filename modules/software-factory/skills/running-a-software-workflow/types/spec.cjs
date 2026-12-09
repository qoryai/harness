// The checks of the types spec and acceptance-criteria, as writing-specs lists their rules. The
// criteria are acceptance-criteria.json, in the acceptance criteria format of qory's contract.
'use strict';

const path = require('node:path');
const { CRITERION_ID } = require('../lib/criterion.cjs');
const { readInputs } = require('../lib/repository-settings.cjs');

// The role of the reviewer of both types, and the agent of software-factory that fills it.
const REVIEW_ROLE = 'spec-review';
const REVIEWER = 'spec-reviewer';

module.exports = (lib) => {
  const {
    INLINE, Missing, bareId, blank, characters, firstFilled, headings, idHistory, isObject,
    isPoint, lines, markdownText, paths, pictures, plural, points, quote, readFile, same, sections,
    sentenceParts, sentences, short: brief, summary, table, topSections, wordLimit, words,
  } = lib;
  const { agentOf } = require('../lib/roles.cjs')(lib);

  const SPEC_SECTIONS = ['Summary', 'Background', 'Changes', 'Sources'];

  const RULE_COLUMNS = ['Rule', 'Today', 'After'];

  // TICKET is the first sentence of the background of a spec that follows no proposal.
  const TICKET = 'This spec follows the ticket.';
  // A range in place of a version: ^4.2, ~4.2, >=4.2, <5, 4.*, 4.x, 4.2 \|\| 5.0 (a table cell
  // escapes each |), 4.2 - 4.4, or words such as "the newest release". Any other text passes,
  // also an empty cell, "none" or "-" of a package that the move adds or removes: whether it is
  // a number is the reviewer's.
  const RANGE = new RegExp('(^|\\s)[\\^~]|[<>*]|\\\\?\\|\\\\?\\||(^|\\.)[xX](\\.|$)|' +
    '\\d\\s+-\\s+\\d|\\b(newest|latest)\\b', 'i');
  const WAITS = 'Waits for the answer';
  // An address in Markdown text: of a link, an autolink or a bare address, as links() of
  // lib/markdown.cjs reads them, without a full stop or comma that ends a sentence after it.
  const ADDRESS = /\bhttps?:\/\/[^\s<>()\]]*[^\s<>()\].,;:!?]/gi;
  // A fence line that opens a Mermaid block, also after quote and list marks.
  const MERMAID = /^[ \t]*(?:(?:>|[-*+]|\d{1,9}[.)])[ \t]+)*(?:`{3,}|~{3,})[ \t]*mermaid(?=\s|$)/i;
  // alike reports whether two addresses are the same, also when one ends with a slash.
  const alike = (a, b) => a.replace(/\/+$/, '') === b.replace(/\/+$/, '');

  // inputUrls returns the addresses of the work item and of the ticket in the inputs of the
  // run, work_item.url and ticket.url, each a text or undefined. With no inputs, or inputs that
  // cannot be read, it returns none: the checks that read them skip.
  function inputUrls(context) {
    if (!context.inputs) return {};
    const got = readInputs(context.workingFolder || process.cwd(), context.inputs, context.env);
    const url = (member) => {
      const value = isObject(got.data) && isObject(got.data[member]) && got.data[member].url;
      return typeof value === 'string' && value ? value : undefined;
    };
    return { workItem: url('work_item'), ticket: url('ticket') };
  }

  // checking-specs (SKILL.md:72-73: "This spec follows the ticket."): the first sentence of the
  // background is TICKET or links to the work item. With no work_item.url in the inputs it
  // checks nothing: whether the sentence names the right version is the reviewer's.
  function background(run, list, url) {
    if (!url) return;
    run.did('background');
    const start = firstFilled(list);
    let end = start;
    while (end < list.length && !blank(list[end]) && !list[end].fenced) end += 1;
    const text = list.slice(start, end).map((line) => line.text).join('\n');
    if (text === TICKET || text.startsWith(`${TICKET} `) || text.startsWith(`${TICKET}\n`)) return;
    // Each link becomes its text and a mark of its place, so that the first sentence, which
    // sentenceParts reads without the addresses, shows which links it has.
    const found = [];
    const marked = text.replace(INLINE, (all, bang, label, space, addr) => {
      if (bang) return all;
      found.push(addr);
      return `${label}\u0000${found.length - 1}\u0000`;
    });
    const first = sentenceParts(marked)[0] || '';
    const linked = [...first.matchAll(/\u0000(\d+)\u0000/g)].map((mark) => found[Number(mark[1])]);
    if (!linked.some((addr) => alike(addr, url))) {
      run.find('Add the link to the work item to the first sentence of ## Background of spec.md.' +
        `\nThe work item is ${quote(url)}, and the sentence ` +
        `${linked.length ? `links to ${quote(linked[0])}` : 'has no link'}. With no proposal, ` +
        `the sentence is ${quote(TICKET)}`);
    }
  }

  // checking-specs (SKILL.md:72-75: "has it as its first point"): no Mermaid block in a part,
  // a point "Mockup screen:" first when the part has one, and in a part ### Versions no range
  // as a version today or after. Whether a part changes a screen, and which packages
  // move, are the reviewer's.
  function changePart(run, unit, found) {
    const shown = brief(unit.title, 32);
    const whole = shown === unit.title ? '' : `\nThe whole title is ${quote(unit.title)}.`;
    if (unit.lines.some((line) => (!line.fenced || line.edge === 'open') &&
      MERMAID.test(line.text))) {
      run.find(`Remove the Mermaid block from the part ${quote(shown)} of spec.md.\nThe ` +
        `table is the picture of a part in a spec.${whole}`);
    }
    const said = unit.lines.filter(isPoint)
      .map((line) => line.text.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, ''));
    if (said.some((point) => point.startsWith('Mockup screen:')) &&
      !said[0].startsWith('Mockup screen:')) {
      run.find(`Put the point "Mockup screen:" first in the part ${quote(shown)} of spec.md.` +
        `\nIts first point is ${quote(brief(said[0], 40))}.${whole}`);
    }
    if (unit.title !== 'Versions' || !found) return;
    for (const row of found.rows) {
      const [name = '', today = '', after = ''] = row;
      for (const [when, value] of [['today', today], ['after', after]]) {
        if (when === 'after' && value.startsWith(WAITS)) continue;
        if (RANGE.test(value.replace(/^`([^`]*)`$/, '$1'))) {
          run.find(`Write the version ${when} of ${quote(brief(name, 28))} in spec.md as one ` +
            `number, such as 4.2.0.\nIn ### Versions, it is ${quote(brief(value, 40))}, a range.`);
        }
      }
    }
  }

  // checking-specs (SKILL.md:77-78: "Waits for the answer on <the point>."): an After that
  // starts with WAITS, in any part. Whether a rule waits is the reviewer's.
  function waits(run, unit, found) {
    if (!found) return;
    for (const row of found.rows) {
      const after = row[2] || '';
      if (after.startsWith(WAITS) && !/^Waits for the answer on \S.*\.$/.test(after)) {
        const rule = row[0] || '';
        run.find(`Write the After of ${quote(brief(rule, 20))} in spec.md as "Waits ` +
          `for the answer on <the point>."\nIt is ${quote(brief(after, 60))}.` +
          (brief(rule, 20) === rule ? '' : `\nThe whole rule is ${quote(rule)}.`));
      }
    }
  }

  // checking-specs (SKILL.md:72: "has an id of an item, such as `ac-3` or `q4`"): no id, such as
  // ac-3 or q4, with no words in quotes beside it, in a cell of a rule. The rules of ### Versions
  // are packages, which may look like an id. Other ids, file names and field names are the
  // reviewer's.
  function ruleIds(run, unit, found) {
    if (!found || unit.title === 'Versions') return;
    run.did('ids in rules');
    for (const row of found.rows) {
      const id = row.map((cell) => bareId(cell, { prefixes: lib.itemIds })).find(Boolean);
      if (!id) continue;
      const rule = row[0] || '';
      run.find(`Remove the id ${brief(id, 24)} from the rule ${quote(brief(rule, 24))} of ` +
        'spec.md.\nA member reads the rule: write in words what the id stands for.' +
        (brief(rule, 24) === rule ? '' : `\nThe whole rule is ${quote(rule)}.`));
    }
  }

  // checking-specs (SKILL.md:78-79: "no link to `work_item.url` or `ticket.url`"): ## Sources
  // links neither the work item nor the ticket. Whether a source fits is the reviewer's.
  function sources(run, list, urls) {
    const given = [['the work item', urls.workItem], ['the ticket', urls.ticket]]
      .filter(([, url]) => url);
    if (!given.length) return;
    run.did('sources');
    const listed = list.map((line) => line.text).join('\n').match(ADDRESS) || [];
    for (const [what, url] of given) {
      if (listed.some((addr) => alike(addr, url))) {
        run.find(`Remove the link to ${what} from ## Sources of spec.md: Sources lists no ticket.` +
          `\n${quote(url)} is the address of ${what} in the inputs.`);
      }
    }
  }

  function spec(run, files) {
    const md = files.get('spec.md');
    const list = lines(md);
    // writing-specs (SKILL.md:24-31: "`## Changes` and `## Sources`, in this order"): the four
    // sections, and a Rule, Today, After table that opens each part under ## Changes.
    run.did('sections');
    const parts = topSections(run, 'spec.md', list);
    const titles = parts.map((part) => part.title);
    if (!same(titles, SPEC_SECTIONS)) {
      run.find(`Give spec.md the sections ${headings(SPEC_SECTIONS)}, in this order.\nIt has ` +
        `${headings(titles)}.`);
    }
    const urls = inputUrls(run.context);
    const told = parts.find((one) => one.title === 'Background');
    if (told) background(run, told.lines, urls.workItem);
    const changes = parts.find((one) => one.title === 'Changes');
    if (changes) {
      const units = sections(changes.lines, 3);
      if (units[0].lines.some((line) => !blank(line))) {
        run.find('Start ## Changes in spec.md with a ### part: it has text before the first part.');
      }
      if (units.length < 2) run.find('Add at least one ### part under ## Changes in spec.md.');
      run.did('parts');
      for (const unit of units.slice(1)) {
        const found = table(unit.lines, firstFilled(unit.lines));
        if (!found || !same(found.header, RULE_COLUMNS)) {
          const shown = brief(unit.title, 32);
          run.find(`Open the part ${quote(shown)} of spec.md with a Rule, Today, After table.` +
            (shown === unit.title ? '' : `\nThe whole title is ${quote(unit.title)}.`));
        }
        const ruled = found && same(found.header, RULE_COLUMNS) ? found : null;
        changePart(run, unit, ruled);
        waits(run, unit, ruled);
        ruleIds(run, unit, ruled);
      }
    }
    const listed = parts.find((one) => one.title === 'Sources');
    if (listed) sources(run, listed.lines, urls);
    summary(run, 'spec.md', md);
    wordLimit(run, 'spec.md', md, true);
    points(run, 'spec.md', list, 'Changes');
    // writing-specs (SKILL.md:29-31: "opens each part, as its picture"): one table with the
    // columns Today and After per part. The table that opens the part, and no Mermaid block or
    // image, have their own findings.
    pictures(run, 'spec.md', list, 'Changes', { diagrams: false, place: false });
    markdownText(run, 'spec.md', md);
  }

  const FILE = 'acceptance-criteria.json';

  // criteria reads the criteria of text, an acceptance-criteria.json, in their order: each with
  // its place, its id, its text, its check, and whether it is removed, with the reason. A text
  // that is no JSON object with a list criteria has none, and an entry that is no object is
  // skipped: the check of the file reports both.
  function criteria(text) {
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return [];
    }
    const list = isObject(data) && Array.isArray(data.criteria) ? data.criteria : [];
    return list.map((entry, index) => ({ entry, index })).filter(({ entry }) => isObject(entry))
      .map(({ entry, index }) => ({
        row: index + 1,
        id: typeof entry.id === 'string' ? entry.id : '',
        text: typeof entry.text === 'string' ? entry.text : '',
        check: typeof entry.check === 'string' ? entry.check : '',
        removed: isObject(entry.removed),
        reason: isObject(entry.removed) && typeof entry.removed.reason === 'string'
          ? entry.removed.reason : '',
      }));
  }

  // plainTexts checks each text of the criteria that members read, as plain text: its
  // characters and its paths.
  function plainTexts(run, data, all) {
    const texts = [['the summary', data.summary]];
    for (const criterion of all) {
      texts.push([`the text of ${criterion.id}`, criterion.text],
        [`the check of ${criterion.id}`, criterion.check]);
      if (criterion.removed) texts.push([`the reason of ${criterion.id}`, criterion.reason]);
    }
    for (const [where, text] of texts) {
      characters(run, FILE, where, text);
      paths(run, FILE, where, text);
    }
  }

  function acceptanceCriteria(run, files) {
    // The schema, the contract's acceptance criteria format, states the members and the ids:
    // writing-specs (SKILL.md:41-43: "`acceptance-criteria.json` is JSON with two members").
    const data = lib.jsonFile(run, 'acceptance-criteria', FILE, files.get(FILE));
    if (!data) return;
    run.did('summary');
    const said = sentences(data.summary);
    if (said < 1 || said > 3) {
      run.find(`Write the summary of ${FILE} in 1 to 3 sentences: it has ${said}.`);
    }
    const all = criteria(files.get(FILE));
    run.did('criteria');
    for (const criterion of all) {
      // writing-specs (SKILL.md:53-61: "It is one sentence of at most 25 words"): one sentence of
      // at most 25 words, checked by Demo: <title> or Tests. A removed criterion keeps its text
      // and its check as they were.
      if (criterion.removed) continue;
      const { id } = criterion;
      if (criterion.check !== 'Tests' && !/^Demo: \S/.test(criterion.check)) {
        run.find(`Set the check of ${id} in ${FILE} to "Demo: <title>" or "Tests".\nThe ` +
          `check is ${quote(brief(criterion.check, 80))}.`);
      }
      const count = sentences(criterion.text);
      if (count !== 1) {
        run.find(`Write the text of ${id} in ${FILE} as one sentence.\nIt has ` +
          `${plural(count, 'sentence')}.`);
      }
      const size = words(criterion.text);
      if (size > 25) {
        run.find(`Cut the text of ${id} in ${FILE} to 25 words.\nIt has ${size} words.`);
      }
    }
    // writing-specs (SKILL.md:62-65: "kept in every later version"): each id
    // once, kept in every later version, and a removed criterion stays removed.
    const previous = run.context.history('acceptance-criteria', FILE);
    const before = previous ? criteria(previous.text) : [];
    idHistory(run, FILE, 'criterion', all,
      previous && { number: previous.number, items: before });
    // writing-specs (SKILL.md:62-65: "kept in every later version"): a criterion that the newest
    // version has as removed keeps its text and its check.
    for (const old of before.filter((criterion) => criterion.removed && criterion.id)) {
      const kept = all.find((criterion) => criterion.id === old.id && criterion.removed);
      if (!kept) continue;
      for (const member of ['text', 'check']) {
        if (kept[member] !== old[member]) {
          run.find(`Set the ${member} of the removed ${old.id} in ${FILE} back to version ` +
            `${previous.number}.\nA removed criterion stays as it was, and version ` +
            `${previous.number} has ${quote(old[member])}.`);
        }
      }
    }
    plainTexts(run, data, all);
    // In a stage whose criteria are locked, a push changes only the criteria that a member
    // ticked or answered (lib/criteria-limit.cjs, loaded after this file).
    lib.criteriaLimit(run, files.get(FILE));
    // writing-specs (SKILL.md:66-69: "**At most 7 criteria** that are not removed"): more than 7
    // criteria needs a question that the reviewer judges, so the count goes on the last line and is
    // no finding.
    const kept = all.filter((criterion) => !criterion.removed).length;
    run.note = `${plural(kept, 'criterion', 'criteria')} that ${kept === 1 ? 'is' : 'are'} ` +
      'not removed';
  }

  // criterionMap returns the newest acceptance criteria by id, and none when the criteria have
  // no version yet.
  function criterionMap(run) {
    // While the criteria are withdrawn, the version before the withdrawal, as Context.history
    // reads it: a withdrawal takes no planned demo away from the checks that read the map.
    const newest = run.context.history('acceptance-criteria', FILE);
    const list = criteria(newest ? newest.text : '');
    return new Map(list.map((criterion) => [criterion.id, criterion]));
  }

  // items is the reader of the ids of the criteria, which the questions check of core reads
  // for an about of the type acceptance-criteria: an item is a criterion id, and one of the
  // criteria of the name that about is set to. For main, a check reads the draft at the top of
  // the artifact folder when lib.draftFile, the rule of a file given to check, takes it, as
  // the questions check counts that draft as main; else the newest version of the name, as
  // lib.newestNamed reads it. read returns null when the run can read no criteria of name.
  const items = {
    type: 'acceptance-criteria',
    form: CRITERION_ID,
    example: 'ac-3',
    read(context, name) {
      const top = path.join(context.root, FILE);
      let text = null;
      if (context.mode === 'check' && name === 'main' && lib.lexists(top)) {
        try {
          text = readFile(lib.draftFile('check', context.root, top), FILE);
        } catch (error) {
          // A link or another file that the check does not take is no draft.
          if (!(error instanceof Missing)) throw error;
        }
      }
      if (text === null) {
        try {
          const stored = lib.newestNamed(context, 'acceptance-criteria', name, FILE);
          text = stored && stored.text;
        } catch (error) {
          // The check of the criteria reports a store that lacks a version.
          if (!(error instanceof Missing)) throw error;
        }
      }
      if (typeof text !== 'string') return null;
      const all = criteria(text);
      return all.length ? new Set(all.map((criterion) => criterion.id)) : null;
    },
  };

  // The reviewer of both types is the agent of the role spec-review, as roles.json of the
  // harness home that end --offline passes binds it, and spec-reviewer of software-factory
  // without one.
  const reviewer = (home) => agentOf(home, REVIEW_ROLE, REVIEWER);

  const types = [
    {
      type: 'spec',
      main: 'spec.md',
      words: 'spec',
      reviewer,
      check: spec,
    },
    {
      type: 'acceptance-criteria',
      main: FILE,
      words: 'acceptance criteria',
      reviewer,
      // Its check reads the version that Context.history reads, which end --offline needs.
      history: true,
      check: acceptanceCriteria,
    },
  ];
  return { criteria, criterionMap, items, types };
};

// The role, for the test that lib/roles.cjs checks the name of its agent.
module.exports.REVIEW_ROLE = REVIEW_ROLE;
