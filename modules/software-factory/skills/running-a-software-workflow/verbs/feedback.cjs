// feedback open: prints each note of the work item that no version of feedback lists, as its
// source in JSON, with the words of it that a text of the run may quote and, for an answer, the
// question in the newest questions that has the whole answer and any note beside its option,
// and, for an answer that undoes a run's change of the words of a criterion, that criterion
// on a line "Restore of <id>: <criterion>" (restoreOf of lib/amended.cjs),
// then each point whose question is not in the newest questions and each whose question waits
// for an answer, and each open question that a group of criterion changes waits for, with the
// point it is about and the words of that point. It exits 0 also when it prints a line. It
// pairs equal answers with their questions as the check of feedback does
// (pairingOrder of lib/feedback.cjs).
//
// feedback points: prints each point that has not ended, for the steps that build it:
// "Fix first: <id>: <change>" for a fix with no done row fix:<id> in the newest build ledger
// after its newest row revert that counts, as standing of lib/feedback.cjs reads it with the
// head of the working folder,
// then "Words of <id>: <words>" with the words of its quote that a text of the run quotes,
// and one JSON group per source and output for the criterion changes, as criterionGroups of
// lib/amended.cjs returns them: the groups of acceptance-criteria first, then those of
// demo-scenarios, each oldest source first. Then "Push version <N> again with --decision
// <id>." for each answer to the question about newer criteria that no criteria version links
// (newerPushes). It exits 0 also when it prints one.
//
// feedback amended <output> --decision <id> [--same <point>]...: checks the draft of output at
// the top of the artifact folder, acceptance-criteria.json or demo-scenarios.md, against the
// newest version that counts, for the group of the source id, as amended of lib/amended.cjs
// lists. Exit 1 with a finding.
//
// In a run on the fast track, as runTrack of lib/start.cjs reads the track, no group of
// criterion changes is open: feedback points prints none, feedback open prints no question
// that one waits for, and feedback amended takes none. The fast track changes no criteria, and
// its build report lists each criterion change that has not ended as not built.
//
// Each reads `work-item show` or the artifact folder that the pull wrote, and changes nothing. A
// line of a source, a point or a group is not cut: a source has up to 20,000 characters.
'use strict';

const git = require('../lib/git.cjs');

module.exports = (lib) => {
  const starts = require('../lib/start.cjs')(lib);
  const { Context, FEEDBACK_OUTPUTS, NEWER_OPTIONS, aboutPoint, amended,
    artifactFolder, criteriaTarget, criterionGroups, isObject, Missing, lists, newestCriteria,
    pairingOrder, parseJson, plainLine, plural, questionsOf, restoreOf, sourcesOf, standing,
    storedFeedback,
    wordsOf, workItemNotes } = lib;

  // stored returns the list key of the newest version of type, in its file, or none.
  function stored(context, type, key) {
    const newest = context.newest(type, `${type}.json`);
    if (!newest) return [];
    return parseJson(newest.text, `${type} version ${newest.number}`, key)[key].filter(isObject);
  }

  // answerLines returns the lines after the words of the source id of an answer: its question,
  // and the note beside the option as a JSON string, so that a note of many lines is one line.
  // For an answer that restores the approved words of a criterion, as restoreOf reads the
  // question of questions, the line "Restore of <id>: <criterion>" follows.
  function answerLines(context, id, answer, questions) {
    if (!answer) return [];
    const restore = answer.option === undefined ? null
      : restoreOf(context, questions.find((one) => one.id === answer.question));
    return [`Question of ${id}: ${answer.question}`,
      ...(answer.note === undefined ? [] : [`Note of ${id}: ${JSON.stringify(answer.note)}`]),
      ...(restore && !restore.unknown ? [`Restore of ${id}: ${restore.item}`] : [])];
  }

  // print writes lines uncut, then last, and returns 0: a line is an answer, not a failure.
  function print(io, lines, last) {
    io.out.write([...lines, plainLine(last)].join('\n') + '\n');
    return 0;
  }

  // quoteOf returns the words of the person for point of group: its quote, or, for a ripple
  // point, the quote of the criterion change of the source of the group on that criterion.
  // shortcut: a ripple point with no such change, such as that of an added criterion, takes
  // the quote of the first criterion change of the source with no item, and the text of the
  // source when there is none; replace when a ripple point records the point that made it.
  function quoteOf(group, point, data) {
    if (typeof point.quote === 'string') return point.quote;
    const changes = data.points.filter((one) => one.sort === 'criterion-change' &&
      one.source === group.decision && one.output === 'acceptance-criteria');
    const made = changes.find((one) => one.item === point.id) ||
      changes.find((one) => one.item === undefined);
    if (made) return made.quote;
    const source = data.sources.find((one) => one.id === group.decision);
    return source ? source.text : '';
  }

  // groupQuestions returns { point, question, words } for each open question that a group of
  // criterion changes waits for and no `question` point has, such as one that a writer of the
  // group raised: point is the point of the group that the question is about, and words those
  // of quoteOf. fast is set in a run on the fast track, where no group is open.
  // shortcut: a question has no source, so when the groups of two sources match its about, it
  // is listed once, under the first group that `feedback points` prints; record the source of
  // the question when a run shows two.
  function groupQuestions(context, data, questions, asked, fast) {
    const known = new Set(asked.map(({ point }) => point.question));
    const out = new Map();
    for (const group of criterionGroups(context, data, fast)) {
      for (const id of group.waiting || []) {
        const found = questions.find((one) => one.id === id);
        const point = found && !known.has(id) && !out.has(id) && aboutPoint(group, found);
        if (point) {
          out.set(id, { point, question: id, words: wordsOf(quoteOf(group, point, data)) });
        }
      }
    }
    return [...out.values()];
  }

  // shortcut: a question is found by its id alone, so a question that another workflow asks
  // under the id of a question that a crash left out counts as it; compare the about when a
  // run shows this.
  function open(io, context, rest, fast) {
    const read = workItemNotes(context);
    if (read.why !== undefined) throw new Missing(`Run feedback open again.\n${read.why}.`);
    const data = storedFeedback(context);
    const questions = stored(context, 'questions', 'questions');
    const all = sourcesOf(read.notes);
    const answers = questionsOf(pairingOrder(data, all), questions);
    const sources = all.filter((source) => !lists(data, source));
    const asked = data.points.filter((point) => point.sort === 'question')
      .map((point) => ({ point, found: questions.find((one) => one.id === point.question) }));
    const missing = asked.filter(({ found }) => !found);
    const waiting = [...asked.filter(({ found }) => found && found.state === 'open'),
      ...groupQuestions(context, data, questions, asked, fast)];
    const highest = [...questions.map((one) => one.id), ...asked.map(({ point }) =>
      point.question)].reduce((most, id) =>
      Math.max(most, Number((/^q([0-9]+)$/.exec(id) || [])[1]) || 0), 0);
    return print(io, [
      ...sources.flatMap((source) => [JSON.stringify(source),
        `Words of ${source.id}: ${wordsOf(source.text)}`,
        ...answerLines(context, source.id, answers.get(source.id), questions)]),
      ...missing.map(({ point }) => `Not asked: ${point.id}, ${point.question}`),
      ...waiting.flatMap(({ point, question, words }) => (question === undefined
        ? [`Waiting for an answer: ${point.id}, ${point.question}`]
        : [`Waiting for an answer: ${point.id}, ${question}`, `Words of ${point.id}: ${words}`])),
    ], `Open feedback: ${plural(sources.length, 'source')}; ` +
      `${plural(missing.length, 'question')} not asked; ${plural(waiting.length, 'question')} ` +
      `with no answer. The next ids are p${data.points.length + 1} and q${highest + 1}.`);
  }

  // newerPushes returns the line of each answer source of data when no criteria version that
  // counts links the source: "Push version <N> again with --decision <id>.". The push of
  // those bytes, linked to the answer, makes that version count. It reads the question about
  // the acceptance criteria with no item, whose pick is one of NEWER_OPTIONS, the question
  // about criteria newer than the target (askAbove of lib/build.cjs). N is the newest criteria
  // version for "Use the newer criteria", and for "Keep the approved criteria" version <M> of
  // "after the approved version <M>." in its context, or the target when the context names
  // none.
  // fast is set in a run on the fast track, which changes no criteria.
  function newerPushes(context, data, fast) {
    if (fast) return [];
    const questions = stored(context, 'questions', 'questions');
    const target = () => criteriaTarget(context, 'the acceptance criteria');
    const lines = [];
    for (const [source, { question, option }] of questionsOf(data.sources, questions)) {
      const found = questions.find((one) => one.id === question);
      const about = found && isObject(found.about) ? found.about : {};
      if (about.item !== undefined ||
        context.counts('acceptance-criteria').some((one) => one.decision === source)) continue;
      let number;
      if (about.type === 'acceptance-criteria' && option === NEWER_OPTIONS[0]) {
        number = newestCriteria(context);
      } else if (about.type === 'acceptance-criteria' && option === NEWER_OPTIONS[1]) {
        const named = /after the approved version ([1-9][0-9]*)\./.exec(
          typeof found.context === 'string' ? found.context : '');
        number = named ? Number(named[1]) : target();
      } else {
        continue;
      }
      if (number !== null) lines.push(`Push version ${number} again with --decision ${source}.`);
    }
    return lines;
  }

  function points(io, context, rest, fast) {
    const data = storedFeedback(context);
    const done = new Set(standing(stored(context, 'build-ledger', 'steps'),
      git.head(io.cwd, io.env)).filter((step) => step.state === 'done').map((step) => step.id));
    const fixes = data.points.filter((point) => point.sort === 'fix' &&
      !done.has(`fix:${point.id}`));
    const groups = criterionGroups(context, data, fast);
    const pushes = newerPushes(context, data, fast);
    return print(io, [
      ...fixes.flatMap((point) => [`Fix first: ${point.id}: ${point.change}`,
        `Words of ${point.id}: ${wordsOf(point.quote)}`]),
      ...groups.map((group) => JSON.stringify(group)),
      ...pushes,
    ], `Open points: ${fixes.length} to fix; ${plural(groups.length, 'group')} of criterion ` +
      `changes${pushes.length ? `; ${plural(pushes.length, 'criteria version')} to push ` +
        'again' : ''}.`);
  }

  // options returns the output, the source and the points of --same of the arguments of
  // feedback amended, or the fix of wrong arguments as why.
  function options(rest) {
    const [output, ...flags] = rest;
    const found = { output, decision: null, same: [] };
    for (let at = 0; at < flags.length; at += 2) {
      const [flag, value] = [flags[at], flags[at + 1]];
      if (!value || value.startsWith('--')) return { why: USAGE };
      if (flag === '--decision' && found.decision === null) found.decision = value;
      else if (flag === '--same') found.same.push(value);
      else return { why: USAGE };
    }
    return FEEDBACK_OUTPUTS.includes(output) && found.decision ? found : { why: USAGE };
  }

  function check(io, context, rest, fast) {
    const { output, decision, same } = options(rest);
    const { findings, last } = amended(context, output, decision, same, fast);
    io.print(findings, last);
    return findings.length ? 1 : 0;
  }

  const USAGE = 'Give feedback open, points, or amended <output> --decision <id> ' +
    '[--same <point>]...\n<output> is acceptance-criteria or demo-scenarios.';
  const VERBS = { open, points, amended: check };
  return {
    feedback: {
      usage: ['feedback open', 'feedback points',
        'feedback amended <output> --decision <id> [--same <point>]...'],
      args: (io, what, rest) => {
        if (what === 'amended') return options(rest).why || null;
        return Object.hasOwn(VERBS, what || '') && rest.length === 0 ? null : USAGE;
      },
      run: (io, what, rest) => {
        const context = new Context(artifactFolder(io), 'check', io.home);
        context.spawn = io.spawn || null;
        const fast = starts.runTrack(io, `feedback ${what}`) === lib.TRACK_LISTS.track;
        return VERBS[what](io, context, rest, fast);
      },
    },
  };
};
