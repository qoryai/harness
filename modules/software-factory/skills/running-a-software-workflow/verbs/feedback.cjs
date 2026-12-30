// feedback open: prints each note of the work item that no version of feedback lists, as its
// source in JSON, with the words of it that a text of the run may quote and, for an answer, the
// question in the newest questions that has the whole answer and any note beside its option,
// and, for an answer that undoes a run's change of the words of a criterion, that criterion
// on a line "Restore of <id>: <criterion>" (restoreOf of lib/amended.cjs),
// and, for a review comment, its id in the artifact review-comments and its spot, on the lines
// "Comment of <id>: <comment>" and "Spot of <id>: <spot>" (commentsOf of lib/feedback.cjs),
// then each point whose question is not in the newest questions and each whose question waits
// for an answer, and each open question that a group of criterion changes waits for, with the
// point it is about and the words of that point. It exits 0 also when it prints a line. It
// pairs equal answers with their questions as the check of feedback does
// (pairingOrder of lib/feedback.cjs).
//
// feedback points: prints each point that has not ended, for the steps that build it:
// "Fix first: <id>: <change>" for a fix with no done row fix:<id> in the newest build ledger
// after the newest row revert of its folder that counts, with its commit on the branch, as
// openFixes of lib/feedback.cjs reads it with the head of each folder of the run,
// then "Words of <id>: <words>" with the words of its quote that a text of the run quotes,
// and one JSON group per source and output for the criterion changes, as criterionGroups of
// lib/amended.cjs returns them: the groups of acceptance-criteria first, then those of
// demo-scenarios, each oldest source first. It exits 0 also when it prints one. In a run on the
// fast track, a change of a criterion whose version is stored is a "Fix first:" too, until its
// step is done (openFixes).
//
// feedback build: prints "Build: needed" when Build has work to do, else "Build: not needed",
// for the verdict of analyze-feedback, which sends the work item back to Build with
// changes-requested. A point whose step cannot be built is no work, and feedback points prints
// none that waits for no other round (lib/cannot-build.cjs). Build has work when feedback points
// would print a fix or a group, or when
// a version that a criterion change made has no passed verdict of review-implementation after
// it (unbuilt). It may pull versions of verdict. In a session of Build, it prints "Build: not
// needed": the workflows after it build that work, and `checks.cjs fixes` of
// plan-implementation reads a changes-requested of Build as a return.
//
// feedback replies: prints "Reply to <comment>: <outcome>; <points>" for each open review comment
// of the notes that a reply of this session closes. Both Analyze feedback and Build run it, so
// one reply closes each comment, whichever session writes it. The first line that fits counts:
// - asked <question>: a question about it is in the newest questions;
// - none, and the comment stays open: a point of it is not built, or no run sorted it. A
//   criterion change is built when Build planned after its version and built each deliverable
//   of the newest build plan; a changed demo scenario, when a step script of it is done after
//   its version, or in a session of implement-plan its script shows the new words already;
// - changed: each fix and each criterion change is built;
// - declined: each point is outside the fast track;
// - answered: the criteria had each change already;
// - answered or declined: it has no point.
// The implement-plan session that builds the last deliverable and the last demo script finds a
// criterion change built.
// Only the notes after the last reply of a run count, so a member's reply that opens a comment
// again gets one reply too.
//
// feedback amended <output> --decision <id> [--same <point>]...: checks the draft of output at
// the top of the artifact folder, acceptance-criteria.json or demo-scenarios.md, against the
// newest version that counts, for the group of the source id, as amended of lib/amended.cjs
// lists. It exits 0 also with findings: each is a line before the last line.
//
// In a run on the fast track, as runTrack of lib/start.cjs reads the track, the groups are
// those of criterionGroups there: a change of a criterion that exists, also of a sent comment.
// The build report lists a change that adds a criterion or changes a demo scenario as not built.
//
// Each reads `work-item show` or the artifact folder that the pull wrote, and changes nothing,
// but that it pulls an older version that the folder lacks. A line of a source, a point or a
// group is not cut: a source has up to 20,000 characters.
'use strict';


module.exports = (lib) => {
  const starts = require('../lib/start.cjs')(lib);
  const { docOf, fetcher } = require('../lib/stored-locks.cjs')(lib);
  const cannotBuild = require('../lib/cannot-build.cjs')(lib);
  const { Context, FEEDBACK_OUTPUTS, OUTSIDE_SORT, aboutPoint, amended, builtRows, changeEnded,
    changesCriterion, commentsOf, artifactFolder, criterionGroups, deliverablesOf, isObject,
    ledgerSteps, Missing, lists, madeVersions, newestNamed, rawVersion, scriptFindings,
    openFixes, pairingOrder, parseJson, plainLine, plural, questionsOf, readOutputs, restoreOf,
    sourcesOf, storedFeedback, wordsOf, workItemNotes } = lib;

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

  // commentLines returns the lines of the source id of a review comment, with sent, what
  // commentsOf returns.
  const commentLines = (id, sent) => (sent ? [`Comment of ${id}: ${sent.comment}`,
    ...(sent.spot ? [`Spot of ${id}: ${sent.spot}`] : [])] : []);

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
  // of quoteOf. fast is set in a run on the fast track, as criterionGroups takes it.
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
    const sent = commentsOf(read.notes);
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
        ...answerLines(context, source.id, answers.get(source.id), questions),
        ...commentLines(source.id, sent.get(source.id))]),
      ...missing.map(({ point }) => `Not asked: ${point.id}, ${point.question}`),
      ...waiting.flatMap(({ point, question, words }) => (question === undefined
        ? [`Waiting for an answer: ${point.id}, ${point.question}`]
        : [`Waiting for an answer: ${point.id}, ${question}`, `Words of ${point.id}: ${words}`])),
    ], `Open feedback: ${plural(sources.length, 'source')}; ` +
      `${plural(missing.length, 'question')} not asked; ${plural(waiting.length, 'question')} ` +
      `with no answer. The next ids are p${data.points.length + 1} and q${highest + 1}.`);
  }

  // without returns the points of fixes with no part of parts, as lib/cannot-build.cjs returns
  // them: a point whose step stopped for a person is no work of Build.
  const without = (fixes, parts) => fixes.filter((point) =>
    !parts.some(({ row }) => row.id === `fix:${point.id}`));

  function points(io, context, rest, fast) {
    const data = storedFeedback(context);
    const heads = starts.headsOf(io, 'feedback points');
    const fixes = without(openFixes(context, data, heads, fast),
      cannotBuild.left(io, ledgerSteps(context)));
    const groups = criterionGroups(context, data, fast);
    return print(io, [
      ...fixes.flatMap((point) => [`Fix first: ${point.id}: ${point.change}`,
        `Words of ${point.id}: ${wordsOf(point.quote)}`]),
      ...groups.map((group) => JSON.stringify(group)),
    ], `Open points: ${fixes.length} to fix; ${plural(groups.length, 'group')} of criterion ` +
      'changes.');
  }

  // REVIEW is the workflow whose verdict passed ends Build on the standard track, after the
  // change is built (process.yaml, Build). On the fast track, the step of each point ends its
  // change (openFixes of lib/feedback.cjs).
  const REVIEW = 'review-implementation';

  // unbuilt returns the versions that a criterion change of data made, or none when Build has
  // built them: a verdict passed of REVIEW is newer than each of them.
  function unbuilt(io, context, data) {
    const made = madeVersions(context, data);
    if (!made.length) return [];
    const built = context.counts('verdict').filter((version) =>
      isObject(version.writer) && version.writer.workflow === REVIEW &&
      made.every(({ at }) => Date.parse(version.at) > Date.parse(at)))
      .sort((a, b) => b.number - a.number).some(({ number }) =>
        docOf(io, 'verdict', 'verdict.json', number, 'feedback build').data.verdict === 'passed');
    return built ? [] : made;
  }

  // inBuild reports whether the stage of the run is one that builds: outputs.json, which qory
  // writes beside inputs.json of the harness home, lists its output build-report.
  function inBuild(io) {
    if (starts.homeQory(io, 'feedback build') === null) return false;
    const { file } = starts.homeInputs(io, 'feedback build');
    return readOutputs(file).outputs.some((one) => one.type === 'build-report');
  }

  function build(io, context, rest, fast) {
    const data = storedFeedback(context);
    // After Build, a person accepted each part that cannot be built.
    const needed = !inBuild(io) &&
      (without(openFixes(context, data, starts.headsOf(io, 'feedback build'), fast),
        cannotBuild.stopped(ledgerSteps(context))).length > 0 ||
      criterionGroups(context, data, fast).length > 0 ||
      (!fast && unbuilt(io, context, data).length > 0));
    return print(io, [], `Build: ${needed ? 'needed' : 'not needed'}`);
  }

  // unmade returns the versions of made, those of the criteria, that Build has not built: the
  // ones that the last done step plan does not follow, or all while a deliverable of the newest
  // build plan has no row in builtRows. A new version makes a new pass of plan, since the
  // criteria are its input, also when the plan stays as it is.
  // shortcut: when a second comment takes a change back before Build planned it, no criterion
  // differs from the lock, so no pass of plan runs, and both comments stay open until a later
  // pass; replace it when a run shows this.
  function unmade(context, made, heads) {
    const steps = ledgerSteps(context);
    const planned = Math.max(...steps.filter((row) => row.id === 'plan' && row.state === 'done')
      .map((row) => Date.parse(row.ended_at)));
    const plan = context.newest('build-plan', 'build-plan.md');
    const done = new Set(builtRows(steps, heads).map((row) => row.id));
    const whole = plan && deliverablesOf(plan.text).every(({ id }) =>
      done.has(`deliverable:${id}`));
    return made.filter(({ at }) => !whole || !(planned > Date.parse(at)));
  }

  // unscripted returns the ids of the scenarios that a version of made, those of the demo
  // scenarios, changed and that have no demo script of the new words yet. A scenario that the
  // newest version removed needs none. A script has the new words when a done step script of
  // the scenario ended after the version. A change of words that no script has, such as those
  // of the line Shows:, starts no such step, so with inPlan, in a session of implement-plan,
  // which wrote each script that demo check asked for, a stored script with no finding against
  // the scenario counts too.
  function unscripted(context, made, inPlan) {
    if (!made.length) return [];
    const type = 'demo-scenarios';
    const versions = context.counts(type).sort((a, b) => a.number - b.number);
    const read = (version) => (version ? lib.scenarios(rawVersion(context, type, version.number))
      : []).filter((one) => one.id && !one.removed);
    const words = (one) => JSON.stringify([one.title, one.intro, ...one.lines.map((line) =>
      line.text.trim()).filter(Boolean)]);
    const live = read(versions.at(-1));
    const rows = ledgerSteps(context).filter((row) => row.state === 'done');
    const shown = (scenario) => {
      const file = `${scenario.id}.json`;
      const script = newestNamed(context, 'demo-script', scenario.id, file);
      return script !== null &&
        !scriptFindings(scenario, parseJson(script.text, file, 'steps'), file).length;
    };
    return made.flatMap((version) => {
      const before = new Set(read(versions[versions.findIndex((one) => one.id === version.id) - 1])
        .map((one) => `${one.id} ${words(one)}`));
      const changed = new Set(read(version).filter((one) => !before.has(`${one.id} ${words(one)}`))
        .map((one) => one.id));
      return live.filter((one) => changed.has(one.id) && !rows.some((row) =>
        String(row.id).split('#')[0] === `script:${one.id}` &&
        Date.parse(row.ended_at) > Date.parse(version.at)) && !(inPlan && shown(one)))
        .map((one) => one.id);
    });
  }

  // changesOf returns the state of changes, the criterion changes of one comment: open while
  // Build has work of them, also of a version that another comment made and this one only
  // links, made when it built one of this comment, else same, when the outputs had each
  // already, or outside on the fast track for a change that it does not make. There a version
  // has its step, which outcomeOf reads first (openFixes).
  function changesOf(context, changes, { heads, fast, inPlan }) {
    if (!changes.length) return null;
    if (fast && !changes.every(changesCriterion)) return 'outside';
    if (!changes.every((point) => changeEnded(context, point))) return 'open';
    const sources = new Set(changes.map((point) => point.source));
    // A version that only links the source stands for the earlier one with its bytes.
    const made = madeVersions(context, { points: changes });
    const own = made.some((version) => sources.has(version.decision));
    if (fast) return own ? 'made' : 'same';
    const of = (type) => made.filter((version) => context.counts(type).some((one) =>
      one.id === version.id));
    if (unmade(context, of('acceptance-criteria'), heads).length ||
      unscripted(context, of('demo-scenarios'), inPlan).length) return 'open';
    return own ? 'made' : 'same';
  }

  // outcomeOf returns the outcome of the reply that comment, an entry of review-comments, gets
  // now, and its points, or null for none. sources are those of its notes, and unbuilt has the
  // ids of the points that openFixes returns.
  function outcomeOf(context, comment, sources, state) {
    const { data, questions, groups, unbuilt } = state;
    const second = (one) => Math.floor(Date.parse(one.at) / 1000);
    const last = Math.max(...(Array.isArray(comment.replies) ? comment.replies : [])
      .filter((reply) => isObject(reply) && isObject(reply.by) && reply.by.run !== undefined)
      .map(second));
    const fresh = sources.filter((source) => second(source) > last);
    if (!fresh.length || !fresh.every((source) => lists(data, source))) return null;
    const ids = new Set(fresh.map((source) => source.id));
    const its = data.points.filter((point) => ids.has(point.source));
    const open = groups.filter((group) => ids.has(group.decision));
    const asked = [...its.filter((point) => point.sort === 'question')
      .map((point) => point.question), ...open.flatMap((group) => group.waiting || [])]
      .map((id) => questions.find((one) => one.id === id));
    if (asked.includes(undefined)) return null;
    const question = asked.find((one) => one.state === 'open') ||
      asked.find((one) => one.state !== 'withdrawn');
    if (question) return { its, outcome: `asked ${question.id}` };
    if (open.length || its.some((point) => unbuilt.has(point.id))) return null;
    const changes = changesOf(context, its.filter((point) => point.sort === 'criterion-change'),
      state);
    if (changes === 'open') return null;
    if (changes === 'made' || its.some((point) => point.sort === 'fix')) {
      return { its, outcome: 'changed' };
    }
    if (changes === 'outside' || its.some((point) => point.sort === OUTSIDE_SORT)) {
      return { its, outcome: 'declined' };
    }
    return { its, outcome: changes === 'same' ? 'answered' : 'answered or declined' };
  }

  function replies(io, context, rest, fast) {
    const read = workItemNotes(context);
    if (read.why !== undefined) throw new Missing(`Run feedback replies again.\n${read.why}.`);
    const sent = commentsOf(read.notes);
    const all = sourcesOf(read.notes);
    const open = sent.size ? stored(context, 'review-comments', 'review_comments')
      .filter((comment) => comment.state === 'open') : [];
    const lines = [];
    if (open.length) {
      const data = storedFeedback(context);
      const heads = starts.headsOf(io, 'feedback replies');
      const { workflow } = starts.homeQory(io, 'feedback replies') || {};
      const inPlan = isObject(workflow) && workflow.name === 'implement-plan';
      const state = { data, heads, fast, inPlan,
        questions: stored(context, 'questions', 'questions'),
        groups: criterionGroups(context, data, fast),
        unbuilt: new Set(openFixes(context, data, heads, fast).map((point) => point.id)) };
      for (const comment of open) {
        const found = outcomeOf(context, comment, all.filter((source) => sent.has(source.id) &&
          sent.get(source.id).comment === comment.id), state);
        if (found) {
          lines.push(`Reply to ${comment.id}: ${found.outcome}; ` +
            (found.its.map((point) => point.id).join(', ') || 'no point'));
        }
      }
    }
    return print(io, lines, `Replies due: ${lines.length}.`);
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
    return 0;
  }

  const USAGE = 'Give feedback open, points, build, replies, or amended <output> --decision ' +
    '<id> [--same <point>]...\n<output> is acceptance-criteria or demo-scenarios.';
  const VERBS = { open, points, build, replies, amended: check };
  return {
    feedback: {
      usage: ['feedback open', 'feedback points', 'feedback build',
        'feedback replies', 'feedback amended <output> --decision <id> [--same <point>]...'],
      args: (io, what, rest) => {
        if (what === 'amended') return options(rest).why || null;
        return Object.hasOwn(VERBS, what || '') && rest.length === 0 ? null : USAGE;
      },
      run: (io, what, rest) => {
        const context = new Context(artifactFolder(io), 'check', io.home);
        context.spawn = io.spawn || null;
        context.fetch = fetcher(io, `feedback ${what}`);
        const fast = starts.runTrack(io, `feedback ${what}`) === lib.TRACK_LISTS.track;
        return VERBS[what](io, context, rest, fast);
      },
    },
  };
};
