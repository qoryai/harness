// The checks of the types spec and acceptance-criteria, as writing-specs lists their rules. The
// criteria are acceptance-criteria.json, in the acceptance criteria format of qory's contract.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { CRITERION_ID } = require('../lib/criterion.cjs');
const { readInputs } = require('../lib/repository-settings.cjs');

// The role of the reviewer of both types, and the agent of software-factory that fills it.
const REVIEW_ROLE = 'spec-review';
const REVIEWER = 'spec-reviewer';

module.exports = (lib) => {
  const {
    INLINE, Missing, bareId, blank, characters, firstFilled, headings, idHistory, isObject,
    isPoint, lineList, lines, markdownText, paths, pictures, plain, plural, points, quote,
    readFile, same, sections, sentenceParts, sentences, short: brief, summary, table,
    topSections, wordLimit, withoutCode, words,
  } = lib;
  const { agentOf } = require('../lib/roles.cjs')(lib);

  const SPEC_SECTIONS = ['Summary', 'Background', 'Changes', 'Sources'];

  const RULE_COLUMNS = ['Rule', 'Today', 'After'];

  // TICKET is the first sentence of the background of a spec that follows no proposal.
  const TICKET = 'This spec follows the ticket.';
  // A range in place of a version: ^4.2, ~4.2, >=4.2, <5, 4.*, 4.x, 4.2 \|\| 5.0 (a table cell
  // escapes each |), 4.2 - 4.4, 4.2+ (not the build mark of 1.0.0+build.5), or words such as
  // "the newest release", "4.2 or later", "at least 4.2" or "the next major". Any other text
  // passes, also an empty cell, "none" or "-" of a package that the move adds or removes:
  // whether it is a number is the reviewer's.
  const RANGE = new RegExp('(^|\\s)[\\^~]|[<>*]|\\\\?\\|\\\\?\\||(^|\\.)[xX](\\.|$)|' +
    '\\d\\s+-\\s+\\d|\\d\\+(?![\\w.-])|\\b(newest|latest|at (least|most)|' +
    '(or|and) (later|newer|higher|above|up)|next (major|minor|patch|release|version))\\b', 'i');
  const WAITS = 'Waits for the answer';
  // An address in Markdown text: of a link, an autolink or a bare address, as links() of
  // lib/markdown.cjs reads them, without a full stop or comma that ends a sentence after it.
  const ADDRESS = /\bhttps?:\/\/[^\s<>()\]]*[^\s<>()\].,;:!?]/gi;
  // A fence line that opens a Mermaid block, also after quote and list marks.
  const MERMAID = /^[ \t]*(?:(?:>|[-*+]|\d{1,9}[.)])[ \t]+)*(?:`{3,}|~{3,})[ \t]*mermaid(?=\s|$)/i;
  // alike reports whether two addresses are the same, also when one ends with a slash.
  const alike = (a, b) => a.replace(/\/+$/, '') === b.replace(/\/+$/, '');
  // The definition of a reference link, [label]: address, as links() of lib/markdown.cjs reads
  // it, and a label as Markdown compares it: without case and with each run of spaces as one.
  const DEFINITION = /^\s{0,3}\[([^\]]+)\]:\s*<?(\S+?)>?(?:\s|$)/;
  const labelOf = (text) => text.trim().replace(/\s+/g, ' ').toLowerCase();
  // A use of a reference link: [text][label], [text][] or [label] alone.
  const REFERENCE = /\[([^[\]]+)\]\[([^[\]]*)\]|\[([^[\]]+)\](?![[(:])/g;

  // definitions returns the address of each reference link that list, the lines of spec.md,
  // defines outside code, by its label as labelOf writes it. The first definition counts.
  function definitions(list) {
    const out = new Map();
    for (const line of list) {
      const found = line.fenced ? null : DEFINITION.exec(line.text);
      if (found && !out.has(labelOf(found[1]))) out.set(labelOf(found[1]), found[2]);
    }
    return out;
  }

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
  // background is TICKET or links to the work item: by an inline link, an autolink, a bare
  // address, or a reference link whose label defined has, the map that definitions returns.
  // With no work_item.url in the inputs it checks nothing: whether the sentence names the right
  // version is the reviewer's.
  function background(run, list, url, defined) {
    if (!url) return;
    run.did('background');
    const start = firstFilled(list);
    let end = start;
    while (end < list.length && !blank(list[end]) && !list[end].fenced) end += 1;
    const text = list.slice(start, end).map((line) => line.text).join('\n');
    if (text === TICKET || text.startsWith(`${TICKET} `) || text.startsWith(`${TICKET}\n`)) return;
    // Each link outside code becomes a mark of its place, without its text, so that the first
    // sentence shows which links it has, and a full stop in the text of a link, as in "v. 2",
    // ends no sentence.
    const found = [];
    const mark = (addr) => {
      found.push(addr);
      return `\u0000${found.length - 1}\u0000`;
    };
    const marked = withoutCode(text)
      .replace(INLINE, (all, bang, label, space, addr) => (bang ? all : mark(addr)))
      .replace(REFERENCE, (all, label, ref, alone) => {
        const key = labelOf(alone || ref || label);
        return defined.has(key) ? mark(defined.get(key)) : all;
      })
      .replace(ADDRESS, (addr) => mark(addr));
    const first = sentenceParts(marked)[0] || '';
    const linked = [...first.matchAll(/\u0000(\d+)\u0000/g)]
      .map((place) => found[Number(place[1])]);
    if (!linked.some((addr) => alike(addr, url))) {
      run.find('Add the link to the work item to the first sentence of ## Background of spec.md.' +
        `\nThe work item is ${quote(url)}, and the sentence ` +
        `${linked.length ? `links to ${quote(linked[0])}` : 'has no link'}. With no proposal, ` +
        `the sentence is ${quote(TICKET)}`);
    }
  }

  // A point "Mockup screen: <screen id>", as pack-mockups.cjs of designing-mockups reads it
  // (SPEC_SCREEN and SCREEN_ID): one screen id, which may have backticks and a full stop after
  // it, and no other word.
  const SCREEN_POINT = /^Mockup screen:[ \t]*(`?)[a-z0-9][a-z0-9-]{0,31}\1\.?$/;

  // screenPoints finds each point "Mockup screen:" of list, the lines of spec.md, that is not
  // SCREEN_POINT, as checking-specs (SKILL.md:73-76: "with exactly one screen id") lists. It
  // reads each point outside a code block, in any section, as the pack reads them, and names
  // the ### part of ## Changes that has the point, or spec.md for a point in no part.
  function screenPoints(run, list) {
    for (const section of sections(list, 2)) {
      const units = section.title === 'Changes' ? sections(section.lines, 3)
        : [{ title: null, lines: section.lines }];
      for (const unit of units) {
        const shown = unit.title === null ? null : brief(unit.title, 32);
        for (const line of unit.lines.filter(isPoint)) {
          const point = line.text.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '');
          if (!point.startsWith('Mockup screen:') || SCREEN_POINT.test(point.trim())) continue;
          run.find('Write one screen id after "Mockup screen:" in ' +
            `${shown === null ? 'spec.md' : `the part ${quote(shown)}`}.\n` +
            `The point of spec.md is ${quote(brief(point, 60))}.\nWrite it as "Mockup ` +
            'screen: `<screen id>`.", with an id of at most 32 lower-case letters, digits ' +
            'and hyphens, and no other word.' + (shown === null || shown === unit.title ? ''
            : `\nThe whole title is ${quote(unit.title)}.`));
        }
      }
    }
  }

  // checking-specs (SKILL.md:73-76: "has it as its first point"): no Mermaid block in a part,
  // a point "Mockup screen:" first when the part has one, and in a
  // part ### Versions no range as a version today or after. Whether a part changes a screen,
  // and which packages move, are the reviewer's.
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

  // checking-specs (SKILL.md:79: "Waits for the answer on <the point>."): an After that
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

  // checking-specs (SKILL.md:71: "has an id of an item, such as `ac-3` or `q4`"): no id, such as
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

  // filePath returns the first word of text that is the path of a file, or null: a word with a
  // / whose last part is a name with a letter, then an extension, a . and a run of letters and
  // digits with a letter, as src/cart.ts or example-org/web: src/cart.ts has. A word runs up
  // to a space, a quote or a bracket, without a backtick around it, a mark that ends a
  // sentence after it, or a line or a range of lines at its end, as src/cart.ts:12 or
  // src/cart.ts:12-14 has.
  // These are no such path: a route, which starts with /; an address, also one with no scheme
  // whose first part is a host such as docs.example.com; a version such as 4.x, as RANGE reads
  // it, or 2.0x; and short forms of single letters, such as a.m./p.m. or U.S./U.K. A file name
  // with no / passes: it cannot be told from a name such as Node.js without a list of
  // extensions, so it stays with the reviewer. So do a path with no extension, such as
  // src/Makefile, and a folder, such as src/replies/.
  function filePath(text) {
    const shown = plain(text).replace(/\b(?:https?|ftp|file):\/\/\S*/gi, ' ');
    for (const match of shown.matchAll(/[^\s"'\u201c\u201d()[\]<>]+/g)) {
      const word = match[0].replace(/^`+/, '').replace(/[`.,;:!?]+$/, '')
        .replace(/:\d+(?:-\d+)?$/, '');
      if (!word.includes('/') || word.startsWith('/')) continue;
      if (/^[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+\//u.test(word)) continue;
      const name = word.slice(word.lastIndexOf('/') + 1);
      if (/^(?:\p{L}\.)+\p{L}$/u.test(name) || /\.[xX]$/.test(name)) continue;
      const dot = name.lastIndexOf('.');
      const stem = name.slice(0, Math.max(dot, 0));
      if ((dot === 0 || /\p{L}/u.test(stem)) &&
        /^\.[\p{L}\p{N}]*\p{L}[\p{L}\p{N}]*$/u.test(name.slice(dot))) return word;
    }
    return null;
  }

  // checking-specs (SKILL.md:95-97: "a file name"): no path of a file, as filePath reads it,
  // in a cell of a rule. The rules of ### Versions are packages, whose names may have a /.
  // A file name with no folder stays with the reviewer.
  function ruleFiles(run, unit, found) {
    if (!found || unit.title === 'Versions') return;
    run.did('files in rules');
    for (const row of found.rows) {
      const named = row.map(filePath).find(Boolean);
      if (!named) continue;
      const rule = row[0] || '';
      const shown = brief(rule, 20);
      run.find(`Remove the path ${quote(brief(named, 32))} from the rule ${quote(shown)} of ` +
        'spec.md.\nA member reads the rule: write in words what the file holds or does.' +
        (shown === rule ? '' : `\nThe whole rule is ${quote(rule)}.`));
    }
  }

  // checking-specs (SKILL.md:79-80: "no link to `work_item.url` or `ticket.url`"): ## Sources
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
    if (told) background(run, told.lines, urls.workItem, definitions(list));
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
        ruleFiles(run, unit, ruled);
      }
    }
    const listed = parts.find((one) => one.title === 'Sources');
    if (listed) sources(run, listed.lines, urls);
    summary(run, 'spec.md', md);
    wordLimit(run, 'spec.md', md, true);
    points(run, 'spec.md', list, 'Changes');
    screenPoints(run, list);
    // writing-specs (SKILL.md:29-31: "opens each part, as its picture"): one table with the
    // columns Today and After per part. The table that opens the part, and no Mermaid block or
    // image, have their own findings.
    pictures(run, 'spec.md', list, 'Changes', { diagrams: false, place: false });
    // checking-specs (SKILL.md:83-85: "no `![`, `<img` or `<svg`"): no image, as the decision
    // record refuses it, also in code, and no inline SVG, also in an SVG code block. A
    // wireframe drawn in text stays with the reviewer.
    markdownText(run, 'spec.md', md, { everyImage: true });
    lineList(md).forEach((line, index) => {
      if (!/<svg/i.test(line)) return;
      const shown = [...line.slice(0, 160)].slice(0, 40).join('');
      run.find(`Remove \`<svg\` from spec.md, also inside code.\nLine ${index + 1} is ` +
        `${quote(shown)}.\nThe table is the picture of a part in a spec.`);
    });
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
    // writing-specs (SKILL.md:42-44: "`acceptance-criteria.json` is JSON with two members").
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
      // writing-specs (SKILL.md:54-66: "It is one sentence of at most 25 words"): one sentence of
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
    // writing-specs (SKILL.md:67-70: "kept in every later version"): each id
    // once, kept in every later version, and a removed criterion stays removed. Only a
    // member's undo of the record of its removal brings it back (undoneBack of
    // lib/criteria-limit.cjs).
    const previous = run.context.history('acceptance-criteria', FILE);
    const before = previous ? criteria(previous.text) : [];
    idHistory(run, FILE, 'criterion', all, previous && { number: previous.number,
      items: before, back: lib.undoneBack(run.context, files.get(FILE), previous.text) });
    // writing-specs (SKILL.md:67-70: "kept in every later version"): a criterion that the newest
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
    // writing-specs (SKILL.md:71-74: "**At most 7 criteria** that are not removed"): more than 7
    // criteria needs the split item of the writer's report, which splitItems checks, so the
    // count goes on the last line and is no finding.
    const kept = all.filter((criterion) => !criterion.removed).length;
    run.note = `${plural(kept, 'criterion', 'criteria')} that ${kept === 1 ? 'is' : 'are'} ` +
      'not removed';
  }

  // The start of the split item of the spec writer's list "What only a person can settle", and
  // the title of the option that keeps the work item whole, with the number of criteria in
  // place of <n>. A test checks that writing-specs has both. A title with no full stop at its
  // end counts too, and so does an item that has the option in quotes or backticks.
  const SPLIT = 'Add: Split the work item:';
  const SETTLE = '"What only a person can settle:"';
  const KEEP_ALL = 'Keep all <n> criteria in this work item.';
  const keepAll = (count) => KEEP_ALL.replace('<n>', count);
  const KEPT_ALL = new RegExp(`^${KEEP_ALL.replace('.', '\\.?').replace('<n>', '([1-9][0-9]*)')}$`);
  const unquoted = (item) => item.replace(/["\u201c\u201d`]/g, '');

  // allowed returns the most criteria that a person allowed for the work item in root, the
  // artifact folder: the highest <n> of an answered question of the newest questions version
  // whose answer is the option KEEP_ALL, or 0 with no such answer or no questions that can be
  // read.
  function allowed(root) {
    let newest;
    try {
      newest = new lib.Context(root, 'check', null).newest('questions', 'questions.json');
    } catch (error) {
      if (error instanceof Missing || error.code) return 0;
      throw error;
    }
    let data;
    try {
      data = newest ? JSON.parse(newest.text) : null;
    } catch {
      return 0;
    }
    const all = isObject(data) && Array.isArray(data.questions) ? data.questions : [];
    return Math.max(0, ...all.map((question) => {
      const kept = isObject(question) && question.state === 'answered' &&
        isObject(question.answer) && typeof question.answer.option === 'string' &&
        KEPT_ALL.exec(question.answer.option);
      return kept ? Number(kept[1]) : 0;
    }));
  }

  // splitItems checks items, the lines of the spec writer's list "What only a person can
  // settle", or null for no such list, against the draft acceptance-criteria.json in root, the
  // artifact folder, as
  // writing-specs (SKILL.md:71-77: "Add: Split the work item:") lists: with more than 7
  // criteria that are not removed, one item starts with SPLIT, has text after it and ends with
  // the option KEEP_ALL for that number of criteria. A person who answered that option for at
  // least that number settled the split, as allowed reads it, and no item is asked. A change
  // from a person's feedback, whose report has the list "Already so:", as listOf reads it, asks
  // no split. It checks nothing when root has no draft or the draft cannot be read: the check
  // of the draft reports that. Whether the sub-items fit stays with the reviewer.
  function splitItems(items, root, listOf = () => null) {
    if (!root || items === null || listOf('Already so:') !== null) return [];
    let text;
    try {
      text = fs.readFileSync(path.join(root, FILE), 'utf8');
    } catch (error) {
      if (error.code) return [];
      throw error;
    }
    const kept = criteria(text).filter((criterion) => !criterion.removed).length;
    const option = `Option: ${keepAll(kept)}`;
    if (kept <= 7 || items.map(unquoted).some((item) => item.startsWith(SPLIT) &&
      item.endsWith(option) && item.slice(SPLIT.length, -option.length).trim()) ||
      allowed(root) >= kept) return [];
    return [`List "${SPLIT} <the sub-items>" under ${SETTLE}.\n` +
      `${FILE} has ${kept} criteria that are not removed, and a work item has at most 7.\n` +
      `End the item with "${option}", the answer that keeps one work item.\n` +
      'A change from a person\'s feedback has the list "Already so:" and no split item.'];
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
  return {
    criteria,
    criterionMap,
    items,
    types,
    // The rule of the split item of the spec writer's list "What only a person can settle".
    splitRule: { agent: 'spec-writer', heading: 'What only a person can settle:',
      check: splitItems },
    // The title of the option that keeps more than 7 criteria in one work item.
    KEEP_ALL,
  };
};

// The role, for the test that lib/roles.cjs checks the name of its agent.
module.exports.REVIEW_ROLE = REVIEW_ROLE;
