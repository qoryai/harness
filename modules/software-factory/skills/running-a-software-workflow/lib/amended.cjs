// What the verbs feedback points and feedback amended share: the groups of criterion changes
// that no version has, and the check of a draft that makes the changes of one group.
//
// A group is { decision, at, output, points[], wording?, adds?, waiting?, record? }: the points
// of one source for one output, with the id and the time of the source. record lists each
// criterion whose change needs a record first, so that the member sees what the run read out of
// their words: an existing one, no option that they picked, and with no such record yet.
// A point is { id, quote, item, change } of the feedback, or, in a group of demo-scenarios, a
// ripple point { id, quote: { before, after }, item }: a Demo criterion that a criteria version
// linked to the source added,
// changed or removed, with its id, its row before and after ({ text, check }, or null), and the
// scenario that shows it, or no item when a new scenario must show it. waiting lists the questions
// with no answer of the source about the output, the open questions about a point of the group,
// and the open questions about the output with no item that were asked at or after the time of the
// source: the run changes nothing of such a group. wording is only in a group of the acceptance
// criteria whose source is an answer in which the member picked the option to change the criterion
// of the question, or to add a criterion: the wording of that criterion that the member approved
// (wordingOf), or, for an answer that undoes a run's change of the words of a criterion, the
// words that a member approved (restoreOf). adds is only in such a group whose question has no
// item, and whose picked option has the title "Add AC-5: ...": the id of the new criterion,
// ac-5, which feedback amended gives it (addsOf).
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');

// The kinds of a record of a change of this module, for a check with no registry.
const OWN_KINDS = require('../change-kinds.json');

module.exports = (lib) => {
  const { Missing, criteria, criteriaDiff, isObject, liveIn, mostBytes, parseJson, plural,
    questionsOf, readFile, storedFeedback } = lib;

  const FILES = { 'acceptance-criteria': 'acceptance-criteria.json',
    'demo-scenarios': 'demo-scenarios.md' };
  const WORDS = { 'acceptance-criteria': ['criterion', 'criteria'],
    'demo-scenarios': ['scenario', 'scenarios'] };
  // The output whose groups come first: a scenario follows the criteria.
  const ORDER = ['acceptance-criteria', 'demo-scenarios'];
  const DEMO = /^Demo: \S/;
  // The title of the option that adds a criterion, as lib/screen-question.cjs checks it, and
  // the blank line that ends the wording of a new criterion in its proposal.
  const ADD = /^Add (AC-[1-9][0-9]*): /;
  const PARTS = /\n[ \t]*\n/;
  // The reason of `removed` of a criterion that a run added and a member undid, as
  // workflow-analyze-feedback gives it to the writer. A member reads it in the criteria.
  const UNDONE_ADDITION = 'A member undid the change that added it.';
  // A table row, as its text up to the last cell and the last cell.
  const LAST_CELL = /^([ \t]*\|.*\|)([^|]*)\|[ \t]*$/;

  // byRun reports whether version, an entry of index.json, is a version that a run wrote.
  const byRun = (version) => !(isObject(version.writer) && version.writer.kind === 'person');

  // changeEnded reports whether point, a criterion change, ended: a version of its output that
  // counts, which a run wrote, has the id of its source as decision.
  const changeEnded = (context, point) => context.counts(point.output).some((version) =>
    version.decision === point.source && byRun(version));

  // recordsOf returns the records of questions of a change that opens the criterion item, later
  // than the source of data with the id source.
  function recordsOf(context, item, source, data, questions) {
    const opening = lib.changeKindsOf(context.plugin, OWN_KINDS)
      .filter((kind) => kind.opens === true).map((kind) => kind.kind);
    const { at } = data.sources.find((one) => one.id === source) || {};
    return questions.filter((one) => one.state !== 'withdrawn' && isObject(one.decision) &&
      opening.includes(one.decision.changed) && isObject(one.about) &&
      one.about.type === 'acceptance-criteria' && one.about.item === item &&
      Date.parse(one.decision.at) > Date.parse(at));
  }

  // sentEnded reports whether point, a fix point of a person's comment that changes or removes a
  // criterion, ended: Build built it, or a run stored a criteria version with no link after one
  // of its records. A record has the time of the version before it, so that one is not later.
  const sentEnded = (context, point, data, questions) => lib.ledgerSteps(context).some((step) =>
    step.id === `fix:${point.id}` && step.state === 'done') ||
    recordsOf(context, point.item, point.source, data, questions).some((record) =>
      context.counts('acceptance-criteria').some((version) => byRun(version) &&
        typeof version.decision !== 'string' &&
        Date.parse(version.at) > Date.parse(record.decision.at)));

  // unrecorded returns the member record of group: each item of its points that needs a record.
  // The quote of a point of a picked option is words of its title.
  function unrecorded(context, { decision, output, points }, data, questions) {
    if (output !== 'acceptance-criteria') return [];
    const answer = questionsOf(data.sources, questions).get(decision);
    const picked = (quote) => Boolean(answer) && typeof answer.option === 'string' &&
      typeof quote === 'string' && answer.option.includes(quote);
    return [...new Set(points.filter((one) => typeof one.item === 'string' && !picked(one.quote))
      .map((one) => one.item))].filter((item) =>
      !recordsOf(context, item, decision, data, questions).length);
  }

  // madeVersions returns the versions that the criterion changes of data, a feedback, made, as
  // index.json lists them: each version of an output that counts, which a run wrote, with the
  // id of the source of one as decision. In place of a version with the bytes of the version
  // before it, as a push that only links the source stores, it has the first version of that
  // row with those bytes, such as one that a person wrote: Build may not have built it.
  function madeVersions(context, data) {
    const sources = new Set(data.points.filter((point) => point.sort === 'criterion-change')
      .map((point) => point.source));
    return ORDER.flatMap((type) => {
      const hash = (version) => ((version && version.files) || []).filter((file) =>
        file.filename === FILES[type]).map((file) => file.sha256)[0];
      const versions = context.counts(type).sort((a, b) => a.number - b.number);
      const first = (place) => (hash(versions[place]) &&
        hash(versions[place]) === hash(versions[place - 1]) ? first(place - 1) : versions[place]);
      return versions.flatMap((version, place) => (byRun(version) &&
        sources.has(version.decision) ? [first(place)] : []));
    });
  }

  // rawVersion returns the text of the file of type in version number as stored, with its
  // line endings. storedFile of lib/build.cjs pulls a version that the store lacks.
  function rawVersion(context, type, number) {
    const file = lib.storedFile(context, type, number, FILES[type]);
    if (file === null) {
      throw new Missing(`Run \`qory artifact pull ${type} --version ${number}\`, then run ` +
        `the command again.\nThe store lacks ${FILES[type]} of ${type} version ${number}.`);
    }
    return readFile(file, `${type} version ${number}`);
  }

  // newestQuestions returns the questions of the newest version of questions, or none.
  function newestQuestions(context) {
    const newest = context.newest('questions', 'questions.json');
    if (!newest) return [];
    return parseJson(newest.text, `questions version ${newest.number}`, 'questions')
      .questions.filter(isObject);
  }

  // aboutPoint returns the first point of group that question is about, or undefined: with no
  // item in the about, the first point of a group of that output when asked.at is at or after
  // the time of the source, so that a question of another stage before the note does not
  // count; else a point whose item, a ripple point's included, is the about's item in the
  // output of the group, a point of the feedback whose id is the about's item in the
  // feedback, or a ripple point whose criterion is the about's item in the acceptance
  // criteria. A question has no member for the agent or the step that asked it.
  function aboutPoint(group, question) {
    if (!isObject(question.about)) return undefined;
    const { type, item } = question.about;
    if (item === undefined) {
      const at = isObject(question.asked) ? Date.parse(question.asked.at) : NaN;
      return type === group.output && at >= Date.parse(group.at) ? group.points[0] : undefined;
    }
    if (typeof item !== 'string') return undefined;
    const ripple = (point) => typeof point.quote !== 'string';
    return group.points.find((point) => (type === group.output && point.item === item) ||
      (type === 'feedback' && !ripple(point) && point.id === item) ||
      (type === 'acceptance-criteria' && group.output === 'demo-scenarios' && ripple(point) &&
        point.id === item));
  }

  // waitingOn returns the ids of the questions with no answer that group waits for: the
  // question of each `question` point of its source on its output, and each open question
  // about a point of the group, such as one that a writer of the group raised.
  function waitingOn(group, data, questions) {
    const answered = new Set(questions.filter((one) => one.state !== 'open')
      .map((one) => one.id));
    return [...new Set([
      ...data.points.filter((point) => point.sort === 'question' &&
        point.source === group.decision && point.output === group.output &&
        !answered.has(point.question)).map((point) => point.question),
      ...questions.filter((one) => one.state === 'open' && aboutPoint(group, one))
        .map((one) => one.id),
    ])];
  }

  // proposed returns the option with the proposal of question when the answer paired, as
  // questionsOf returns it, picks it, or undefined: the first option with a proposal, as
  // ApiaryWeb.WorkItemComponents.change_option/1 of Qory Apiary reads it.
  function proposed(question, paired) {
    const options = Array.isArray(question.options) ? question.options.filter(isObject) : [];
    const change = options.find((option) => typeof option.proposal === 'string');
    return change && paired.option === change.title ? change : undefined;
  }

  // wordingOf returns the wording of the criterion of question that the member approved with
  // the answer paired, or undefined. With an item in the about, the proposal is the new wording
  // of that criterion, and the label is "Change AC-4:", with the item in upper case, as
  // change_option/1 makes it. When a member edits the wording, with_wording/3 of the work item
  // page writes the note: the label, a space, the wording, then a blank line before any note
  // of the member. With no edit, the wording is the proposal. With no item, the proposal is the
  // wording of a new criterion: the part before the first blank line, and the label of an
  // edit is "Add:", as with_wording/3 writes it, or "Add AC-5:" of an option titled so. A pick
  // of another option has none.
  function wordingOf(question, paired) {
    const item = isObject(question.about) ? question.about.item : undefined;
    const change = proposed(question, paired);
    if (!change || (item !== undefined && typeof item !== 'string')) return undefined;
    const added = item === undefined ? ADD.exec(change.title) : null;
    // shortcut: the label is matched in English, as Qory Apiary writes it today; a translated
    // label makes the proposal apply. Replace when the answer stores the wording in a separate
    // member.
    let labels = [];
    if (item !== undefined) labels = [`Change ${item.toUpperCase()}: `];
    else if (added) labels = ['Add: ', `Add ${added[1]}: `];
    const label = paired.note === undefined ? undefined
      : labels.find((one) => paired.note.startsWith(one));
    const edited = label ? paired.note.slice(label.length).split(PARTS)[0].trim() : '';
    const proposal = change.proposal.replace(/\r\n?/g, '\n').trim();
    const wording = edited || (item === undefined ? proposal.split(PARTS)[0].trim() : proposal);
    return wording || undefined;
  }

  // addsOf returns the id of the criterion that the answer paired to question adds, or
  // undefined: with no item in the about, the id that the title of the picked option names,
  // "Add AC-5: ..." for ac-5.
  function addsOf(question, paired) {
    const change = proposed(question, paired);
    const added = change && !(isObject(question.about) && 'item' in question.about)
      ? ADD.exec(change.title) : null;
    return added ? added[1].toLowerCase() : undefined;
  }

  // restoreOf returns what the answer to question restores, when question is a record of a
  // change of a criterion that a member answered with its second option, the undo (undoes
  // of lib/build.cjs): { item, number, value }, with item the criterion, number the
  // criteria version of undoBase, which has the criteria that a member approved, and value
  // the criterion as that version has it, or null when that version does not have it live:
  // the run of the record added the criterion, and the undo removes it. A criterion that
  // the run removed comes back with the value of that version. It returns null when the
  // answer restores nothing, and the pick is then a fix, as before: the run of the record
  // wrote no criteria version; the newest criteria that count have the criterion as the
  // version of undoBase has it, or not as a version of that run has it, so a later change
  // stays; or an approval of a version of that run, or of a later one, is not older than
  // the answer. It returns { unknown: true } when the store lacks a version that it
  // compares, as a push store does.
  function restoreOf(context, question) {
    if (!lib.undoes(context, question)) return null;
    const base = lib.undoBase(context, question);
    if (!base) return base === null ? null : { unknown: true };
    const id = question.about.item;
    const versions = context.counts('acceptance-criteria');
    const newest = Math.max(...versions.map((one) => one.number));
    const rows = new Map();
    for (const number of new Set([base.number, newest, ...base.own])) {
      const file = lib.criteriaFile(context, number);
      if (file === null) return { unknown: true };
      rows.set(number, jsonParts(readFile(file, `acceptance-criteria version ${number}`),
        `acceptance-criteria version ${number}`).items
        .find((item) => item.id === id && !item.removed));
    }
    const was = rows.get(base.number);
    const now = rows.get(newest);
    // alike reports whether two rows have a criterion in the same state: live with the
    // same members, or not live.
    const alike = (a, b) => (a && b ? isDeepStrictEqual(a.value, b.value) : !a && !b);
    if (alike(now, was) || !base.own.some((number) => alike(rows.get(number), now))) {
      return null;
    }
    const approvals = versions.filter((one) => one.number >= Math.min(...base.own))
      .flatMap((one) => (Array.isArray(one.approvals) ? one.approvals : []))
      .map((one) => (isObject(one) ? lib.timeOf(one.at) : NaN));
    if (approvals.some((time) => !(lib.timeOf(question.answer.at) > time))) return null;
    return { item: id, number: base.number, value: was ? was.value : null };
  }

  // answerOf returns { about, wording, adds, restore } for group when it is a group of the
  // acceptance criteria whose source is an answer (an_) that questionsOf pairs with a question
  // of questions, as the check of feedback pairs it, else null: about is the item of the
  // question's about, or null for an about with no item, as the check of feedback compares
  // it, wording that of wordingOf, and adds that of addsOf. restore is what restoreOf returns
  // with a value, else null, and wording is then the text of that value. questionsOf pairs
  // only a source of the kind answer.
  function answerOf(context, group, data, questions) {
    if (group.output !== 'acceptance-criteria') return null;
    const paired = questionsOf(data.sources, questions).get(group.decision);
    if (!paired) return null;
    const question = questions.find((one) => one.id === paired.question);
    const item = isObject(question.about) ? question.about.item : undefined;
    const found = paired.option === undefined ? null : restoreOf(context, question);
    const restore = found && !found.unknown ? found : null;
    return { about: typeof item === 'string' ? item : null, restore,
      wording: restore ? (restore.value || {}).text : wordingOf(question, paired),
      adds: addsOf(question, paired) };
  }

  // rowOf returns the text and the check of a live criterion, or null.
  const rowOf = (row) => (row ? { text: row.text, check: row.check } : null);

  // ripples returns, for source id, the ripple points of the criteria versions that a run
  // linked to it, or none when no such version changed a Demo or Person criterion, or when a
  // version of demo-scenarios linked to it is later than the newest of them. The rows before
  // are those of the version before the first linked version, and the rows after those of the
  // newest.
  function ripples(context, id) {
    const versions = context.counts('acceptance-criteria').slice()
      .sort((a, b) => a.number - b.number);
    const linked = versions.filter((version) => version.decision === id && byRun(version));
    if (!linked.length) return [];
    const last = linked[linked.length - 1];
    if (context.counts('demo-scenarios').some((version) => version.decision === id &&
      byRun(version) && Date.parse(version.at) > Date.parse(last.at))) return [];
    const earlier = versions.filter((version) => version.number < linked[0].number);
    const was = earlier.length ? rawVersion(context, 'acceptance-criteria',
      earlier[earlier.length - 1].number) : '';
    return demoPoints(context, was, rawVersion(context, 'acceptance-criteria', last.number));
  }

  // demoPoints returns the ripple points of the criteria text now against was: one for each
  // Demo or Person criterion that differs and each scenario of the newest demo scenarios that
  // shows it.
  function demoPoints(context, was, now) {
    const diff = criteriaDiff(was, now);
    const before = new Map(liveIn(was).map((row) => [row.id, row]));
    const after = new Map(liveIn(now).map((row) => [row.id, row]));
    // A criterion with the check Person ripples only to a scenario whose Shows: line lists it.
    const ids = [...diff.changed, ...diff.added, ...diff.removed].filter((id) =>
      [before.get(id), after.get(id)].some((one) => one && (DEMO.test(one.check) ||
        one.check === 'Person')));
    if (!ids.length) return [];
    const newest = context.counted('demo-scenarios');
    const shown = newest === null ? [] : lib.scenarios(rawVersion(context, 'demo-scenarios',
      newest)).filter((scenario) => scenario.id && !scenario.removed);
    const out = [];
    for (const criterion of ids) {
      const old = before.get(criterion);
      const row = after.get(criterion);
      const title = row && DEMO.test(row.check) ? row.check.slice('Demo: '.length).trim() : null;
      const quote = { before: rowOf(old), after: rowOf(row) };
      const items = shown.filter((scenario) => scenario.shows.includes(criterion) ||
        scenario.title === title).map((scenario) => scenario.id);
      if (items.length) {
        for (const item of items) out.push({ id: criterion, quote, item });
      } else if (title) {
        out.push({ id: criterion, quote });
      }
    }
    return out;
  }

  // criterionGroups returns the groups of criterion changes that have not ended, the groups of
  // acceptance-criteria first, each output's groups oldest source first. A criterion change
  // ends when a version of its output that counts, which a run wrote, has the id of its source
  // as `decision`. A ripple point joins the group of demo-scenarios of its source. The group of
  // demo-scenarios of a source is left out while the source has a group of
  // acceptance-criteria with no waiting: after that group's version, one group of
  // demo-scenarios has both the points of the source and the ripple points. With fast, in a
  // run on the fast track, as runTrack of lib/start.cjs reads the track, it returns only the
  // groups of the points of changesCriterion of lib/feedback.cjs, and no ripple point: the fast
  // track adds no criterion and changes no demo scenario, and its build report lists such a
  // change as not built (outsidePoints of lib/report-build.cjs). There it also returns a group
  // for each comment with fix points that change or remove a criterion (wordsFix of
  // types/feedback.cjs): with no planner on that track, analyze-feedback writes the change, and
  // its record takes the place of the link.
  function criterionGroups(context, data = storedFeedback(context), fast = false) {
    const groups = new Map();
    const group = (source, output) => {
      const key = `${source} ${output}`;
      if (!groups.has(key)) {
        const { at } = data.sources.find((one) => one.id === source) || {};
        groups.set(key, { decision: source, at, output, points: [] });
      }
      return groups.get(key);
    };
    const questions = newestQuestions(context);
    const changes = data.points.filter((one) => (fast ? lib.changesCriterion(one)
      : one.sort === 'criterion-change'));
    for (const point of changes) {
      if (changeEnded(context, point)) continue;
      const { id, quote, item, change } = point;
      group(point.source, point.output).points.push({ id, quote, item, change });
    }
    for (const point of fast ? data.points : []) {
      if (point.sort !== 'fix' || point.output !== 'acceptance-criteria' ||
        point.criterion === 'add' || sentEnded(context, point, data, questions)) continue;
      const { id, quote, item, change } = point;
      group(point.source, point.output).points.push({ id, quote, item, change });
    }
    const linked = fast ? []
      : [...new Set(changes.filter((one) => one.output === 'acceptance-criteria')
        .map((one) => one.source))];
    for (const source of linked) {
      const found = ripples(context, source);
      if (found.length) group(source, 'demo-scenarios').points.push(...found);
    }
    for (const one of groups.values()) {
      const answer = answerOf(context, one, data, questions);
      if (answer && answer.wording !== undefined) one.wording = answer.wording;
      if (answer && answer.adds !== undefined) one.adds = answer.adds;
      const waiting = waitingOn(one, data, questions);
      if (waiting.length) one.waiting = waiting;
      const record = unrecorded(context, one, data, questions);
      if (record.length) one.record = record;
    }
    const held = new Set([...groups.values()].filter((one) =>
      one.output === 'acceptance-criteria' && !one.waiting).map((one) => one.decision));
    return [...groups.values()].filter((one) => !(one.output === 'demo-scenarios' &&
      held.has(one.decision))).sort((a, b) => ORDER.indexOf(a.output) -
      ORDER.indexOf(b.output) || Date.parse(a.at) - Date.parse(b.at));
  }

  // ---- The parts of a file: its items, the text between them, and the rest --------------

  // A reader of the places of a JSON text that JSON.parse takes: skip returns the place after
  // the white space at at, and end the place after the value that starts at at. end counts
  // the depth of the brackets in one loop, with no call for a nested value, so that a deep
  // nesting cannot exceed the call stack.
  const LITERAL = /-?[0-9]+(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?|true|false|null/y;
  function skip(text, at) {
    let place = at;
    while (place < text.length && ' \t\n\r'.includes(text[place])) place += 1;
    return place;
  }
  function end(text, at) {
    let place = at;
    let depth = 0;
    do {
      const first = text[place];
      if (first === '"') {
        place += 1;
        while (text[place] !== '"') place += text[place] === '\\' ? 2 : 1;
        place += 1;
      } else if (first === '{' || first === '[') {
        depth += 1;
        place += 1;
      } else if (first === '}' || first === ']') {
        depth -= 1;
        place += 1;
      } else if (' \t\n\r,:'.includes(first)) {
        place += 1;
      } else {
        LITERAL.lastIndex = place;
        place += LITERAL.exec(text)[0].length;
      }
    } while (depth > 0);
    return place;
  }

  // jsonParts returns the parts of an acceptance-criteria.json text: the entries of its last
  // member criteria, each { id, raw, value }, and the text before, between and after them.
  function jsonParts(text, name) {
    parseJson(text, name);
    const spans = [];
    let place = skip(text, 0);
    if (text[place] === '{') {
      place = skip(text, place + 1);
      while (text[place] === '"') {
        const keyEnd = end(text, place);
        const key = JSON.parse(text.slice(place, keyEnd));
        const start = skip(text, skip(text, keyEnd) + 1);
        const stop = end(text, start);
        if (key === 'criteria' && text[start] === '[') {
          spans.length = 0;
          let at = skip(text, start + 1);
          while (text[at] !== ']') {
            const next = end(text, at);
            spans.push([at, next]);
            at = skip(text, next);
            if (text[at] === ',') at = skip(text, at + 1);
          }
        }
        place = skip(text, stop);
        if (text[place] === ',') place = skip(text, place + 1);
      }
    }
    return partsOf(text, spans, (raw) => {
      const value = JSON.parse(raw);
      return { id: isObject(value) && typeof value.id === 'string' ? value.id : '', value,
        removed: isObject(value) && isObject(value.removed) };
    });
  }

  // markdownParts returns the parts of a demo-scenarios.md text: each ### section without the
  // white space at its end, and the text before, between and after them.
  function markdownParts(text) {
    const spans = [];
    let at = 0;
    for (const line of text.split(/(?<=\n)/)) {
      if (line.startsWith('### ')) spans.push([at, null]);
      at += line.length;
      if (spans.length) spans[spans.length - 1][1] = at;
    }
    for (const span of spans) span[1] = span[0] + text.slice(...span).trimEnd().length;
    return partsOf(text, spans, (raw) => {
      const [scenario = {}] = lib.scenarios(raw.startsWith('### ') ? `\n${raw}` : raw);
      return { id: scenario.id || '', value: raw, removed: Boolean(scenario.removed),
        heading: raw.split('\n')[0] };
    });
  }

  // partsOf returns { head, items, gaps, tail } of text for spans, the places of its items.
  function partsOf(text, spans, read) {
    if (!spans.length) return { head: text, items: [], gaps: [], tail: '' };
    return {
      head: text.slice(0, spans[0][0]),
      items: spans.map(([start, stop]) => ({ raw: text.slice(start, stop),
        ...read(text.slice(start, stop)) })),
      gaps: spans.slice(1).map(([start], place) => text.slice(spans[place][1], start)),
      tail: text.slice(spans[spans.length - 1][1]),
    };
  }

  // ---- feedback amended ----------------------------------------------------------------

  // amended returns the findings of the draft of output at the top of the artifact folder for
  // the group of source decision, against the newest version that counts, and the last line.
  // same lists the points that the newest version already meets. The draft changes only the
  // item of each point that same lacks, adds one item at the end for each such point with no
  // item, and keeps every other byte: the text outside the items, each other item, and the
  // order, but a stale Screen that it fixes, as kept lists. With a ripple point in the group,
  // each other scenario can change in the parts that followed leaves out, because the row after
  // can make them wrong, and scenario-reviewer judges the change. A removed criterion keeps its
  // row and adds only `removed`; a removed scenario keeps its heading. The group of an answer
  // changes only the criterion that its question is about, and none for an about with no
  // item: a point on another criterion keeps it as it is. The group of an answer that undoes
  // a run's change of a criterion has that criterion as the version of restoreOf has it,
  // every member: the words that a member approved, and no other change.
  // shortcut: such a point ends with the push of its group, and nothing changes its criterion;
  // the check of feedback sorts a new one as a question, so replace when a run shows one.
  // With fast, in a run on the fast track, the open groups are those of criterionGroups there.
  function amended(context, output, decision, same, fast = false) {
    const file = FILES[output];
    const [noun, nouns] = WORDS[output];
    const data = storedFeedback(context);
    const group = criterionGroups(context, data, fast).find((one) => one.decision === decision &&
      one.output === output);
    if (!group) {
      return { findings: [`Give --decision a source that feedback points prints for ${output}.` +
        `\n${decision} has no open point for it.`], last: `Checked nothing of ${file}.` };
    }
    const ids = new Set(group.points.map((point) => point.id));
    const wrong = same.filter((id) => !ids.has(id));
    if (wrong.length) {
      return { findings: wrong.map((id) => `Give --same only the id of a point of ${decision}.` +
        `\n${id} is none.`), last: `Checked nothing of ${file}.` };
    }
    const number = context.counted(output);
    if (number === null) {
      return { findings: [], last: `Checked nothing of ${file}: ${output} has no version to ` +
        'compare the draft with.' };
    }
    const read = output === 'acceptance-criteria' ? jsonParts : markdownParts;
    const before = read(rawVersion(context, output, number), `${output} version ${number}`);
    const answer = answerOf(context, group, data, newestQuestions(context));
    const known = new Set(before.items.map((item) => item.id));
    // The id that the answer adds is free in the newest version, or no draft can give it: the
    // session ends with a run_again point whose text is the line after the first. The check
    // reads no draft, so the session runs it before it starts the writer. A newer answer of
    // the member to the same question is another source, with another group, so the session
    // pushes version number again, linked to decision: that ends this group, and the next
    // round reads only the newer answer.
    if (answer && answer.adds !== undefined && known.has(answer.adds)) {
      return { findings: [`Push version ${number} again with --decision ${decision}: it has ` +
        `${answer.adds}.\nThe new ${noun} that the answer adds has an id that the acceptance ` +
        'criteria already use, so the run added no criterion.'],
      last: `Checked nothing of ${file}.` };
    }
    const real = lib.draftFile('check', context.root, path.join(context.root, file));
    const size = fs.statSync(real).size;
    const most = mostBytes(file);
    if (size > most) {
      return { findings: [`Cut ${file} to at most ${most / 1024} KB.\n${file} has ` +
        `${size} bytes.`], last: `No part of ${file} was checked.` };
    }
    const draft = read(readFile(real, file), file);
    const marked = new Set(same);
    const byItem = new Map();
    const fresh = [];
    for (const point of group.points) {
      if (point.item === undefined || !known.has(point.item)) {
        if (!marked.has(point.id)) fresh.push(point);
      } else {
        if (!byItem.has(point.item)) byItem.set(point.item, []);
        byItem.get(point.item).push(point);
      }
    }
    const findings = [];
    const rippled = group.points.some((point) => typeof point.quote !== 'string');
    // The newest mockup, read only for an item that differs, as kept needs it.
    let screens;
    const mockup = () => {
      if (screens === undefined) {
        screens = output === 'demo-scenarios' ? lib.mockupScreens(context) : null;
      }
      return screens;
    };
    before.items.forEach((old, place) => {
      const now = draft.items[place];
      const points = byItem.get(old.id);
      if (!points) {
        const follows = rippled && now && !old.removed && !now.removed;
        if (follows && followed(old) !== followed(now)) {
          findings.push(`Restore ${old.id} in ${file}, but for its Intro, Starting state and ` +
            `steps.\nNo point of ${decision} is about it, so only these can follow a changed ` +
            'criterion.');
        } else if (!follows && (!now || !kept(old, now, mockup))) {
          findings.push(`Restore ${old.id} in ${file}.\nNo point of ${decision} is about it.`);
        }
        return;
      }
      if (!now || now.id !== old.id) {
        findings.push(`Keep ${old.id} as ${noun} ${place + 1} of ${file}.\n` +
          (now ? `The draft has ${now.id || 'an entry with no id'} there.`
            : `The draft has no ${noun} ${place + 1}.`));
        return;
      }
      if (answer && old.id !== answer.about) {
        if (!kept(old, now, mockup)) {
          findings.push(`Remove the change of ${old.id}.\nThe question of ${decision} is about ` +
            `${answer.about === null ? 'no criterion' : answer.about}.`);
        }
        return;
      }
      const open = points.filter((point) => !marked.has(point.id));
      if (!open.length) {
        if (!kept(old, now, mockup)) {
          findings.push(`Restore ${old.id} in ${file}, or remove --same ${points[0].id}.\n` +
            `${points[0].id} is marked already so, and the draft changes ${old.id}.`);
        }
        return;
      }
      if (isDeepStrictEqual(now.value, old.value)) {
        findings.push(`Change ${old.id} in ${file}, or add --same ${open[0].id}.\n` +
          `The draft has ${old.id} as version ${number} has it, and ${open[0].id} changes ` +
          `${old.id}.`);
        return;
      }
      if (answer && answer.restore && answer.restore.value === null) {
        if (!now.removed) {
          findings.push(`Give ${old.id} the member removed in ${file}.\nThe answer of ` +
            `${decision} undoes the change that added ${old.id}, and version ` +
            `${answer.restore.number} does not have it.`);
          return;
        }
        if (now.value.removed.reason !== UNDONE_ADDITION) {
          findings.push(`Set the reason of removed of ${old.id} in ${file} to the next ` +
            `line.\n${UNDONE_ADDITION}`);
          return;
        }
      } else if (answer && answer.restore &&
        !isDeepStrictEqual(now.value, answer.restore.value)) {
        findings.push(`Write ${old.id} in ${file} as version ${answer.restore.number} has ` +
          `it.\nThe answer of ${decision} undoes the change of ${old.id}, and version ` +
          `${answer.restore.number} has the words that a member approved.`);
        return;
      }
      if (now.removed && !old.removed) removedKept(findings, old, now, number);
    });
    const added = draft.items.slice(before.items.length);
    if (answer && answer.adds !== undefined && added.length && added[0].id !== answer.adds) {
      findings.push(`Give the new ${noun} the id ${answer.adds} in ${file}.\nThe answer of ` +
        `${decision} adds ${answer.adds}, and the draft adds ${added[0].id || 'no id'}.`);
    }
    fresh.slice(added.length).forEach((point) => findings.push(`Add one ${noun} at the end ` +
      `for ${point.id}.\n${point.id} adds a ${noun}, and the draft adds none for it.`));
    added.slice(fresh.length).forEach((item) => findings.push(`Remove the new ${noun} ` +
      `${item.id || 'with no id'} from ${file}.\nNo point of ${decision} adds a ${noun}.`));
    if (!restOf(before, draft, output)) {
      findings.push(`Restore the text outside the ${nouns} in ${file}.\nIt differs from ` +
        `version ${number}.`);
    }
    return { findings, last: `Checked ${file} against version ${number} for ${decision}: ` +
      `${plural(findings.length, 'finding')}.` };
  }

  // followed returns the text of item, a scenario, without the parts that can follow a changed
  // criterion that another scenario shows: the Intro, the Starting state, the table and the
  // blank lines around them.
  const followed = (item) => item.raw.split('\n').filter((line) =>
    line.trim() && !/^(?:Intro:|Starting state:|\|)/.test(line)).join('\n');

  // kept reports whether now keeps the item old: the same bytes, or, when mockup returns what
  // mockupScreens returns, the same but a stale Screen that it fixes, as
  // writing-demo-scenarios (SKILL.md:110-111: "set that Screen to a screen id of the mockup")
  // lists. Each line that differs is a table row that differs only in its last cell, the
  // Screen, which is no screen id of the mockup in old and one in now.
  function kept(old, now, mockupOf) {
    if (now.raw === old.raw) return true;
    const was = old.raw.split('\n');
    const is = now.raw.split('\n');
    const mockup = was.length === is.length ? mockupOf() : null;
    if (!mockup) return false;
    const screen = (cell) => cell.replace(/`/g, '').trim();
    return was.every((line, at) => {
      if (line === is[at]) return true;
      const before = LAST_CELL.exec(line);
      const after = LAST_CELL.exec(is[at]);
      return Boolean(before && after) && before[1] === after[1] &&
        !mockup.ids.includes(screen(before[2])) && mockup.ids.includes(screen(after[2]));
    });
  }

  // removedKept adds the finding of a criterion or a scenario that the draft removes and
  // changes: a criterion keeps every member and adds only removed, and a scenario keeps its
  // heading.
  function removedKept(findings, old, now, number) {
    if (typeof old.value === 'string') {
      if (now.heading !== old.heading) {
        findings.push(`Keep the heading of ${old.id}, and write only the line "Removed, ` +
          `because <the reason>."\nVersion ${number} has the heading ${old.heading.slice(4)}.`);
      }
      return;
    }
    const { removed, ...rest } = now.value;
    if (!isDeepStrictEqual(rest, old.value)) {
      findings.push(`Keep the id, text and check of ${old.id}, and add only removed.\n` +
        `Version ${number} has another text or check in that row.`);
    }
  }

  // restOf reports whether draft keeps the text of before outside its items: the text before
  // the first item, between two items of before, and after the last. The text before an added
  // item is the text between the last two items of before, or, with one item, a comma or a
  // blank line. In a Markdown file, after added scenarios, the end is white space alone.
  function restOf(before, draft, output) {
    const count = before.items.length;
    const json = output === 'acceptance-criteria';
    const between = count > 1 ? before.gaps[count - 2] : null;
    const gapOk = (gap, place) => (place < count - 1 ? gap === before.gaps[place]
      : between === null ? (json ? /^\s*,\s*$/ : /^\s*$/).test(gap) : gap === between);
    const tailOk = draft.items.length > count && !json ? /^\s*$/.test(draft.tail)
      : draft.tail === before.tail;
    return draft.head === before.head && tailOk &&
      draft.gaps.every((gap, place) => gapOk(gap, place));
  }

  return { aboutPoint, changeEnded, demoPoints, madeVersions, waitingOn, criterionGroups, amended,
    rawVersion, restoreOf, FEEDBACK_OUTPUTS: ORDER };
};
