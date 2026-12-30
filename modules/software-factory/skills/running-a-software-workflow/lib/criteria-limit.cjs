// The limit on a change of the acceptance criteria in a stage where they are locked: the check
// of acceptance-criteria lets a version change only the criteria that a member ticked under a
// note, asked to change in a note, or answered a question about, and for one workflow those of
// a record of a change.
//
// When it applies. lib/criteria-locked.cjs decides whether the stage is locked, from the work
// item's stage: in a push check, stage.json, which qory writes beside notes.json in its
// working folder; in a check in a run, `stage` of `qory work-item show`, which
// the check reads with the notes only when the criteria changed. With no stage, the check
// works as before. A check outside a run, and end --offline, read no stage.
//
// The base. The version is compared with N, the newest stored version, which the push store
// has: the approved version, a version that a person stored, or one that passed this check
// at its push. Each live criterion of N whose text or check the version changes, or that the
// version removes, needs a tick, a note, an answer or a record. Each criterion that the version
// adds needs an opening too.
//
// A tick. Ticks are the union of `criteria` of each request for changes, move and escalation
// among the notes: Qory Apiary sends the member on those kinds only, and `[]` once a run of
// the stage ended with a result (docs/contract/run-api.md of Qory Apiary, "GET work-item").
// So the ticks belong to the round. A note of another kind has no ticks.
//
// A note and an answer. Each opens a criterion by a point of the newest feedback with that
// criterion as its `item`, which the run sorted from it (`criterion-change`), until a version is
// linked to it or a person approves the criteria (openChanges), whatever other version is
// stored after it. While a question on that change waits for an answer, the point opens nothing.
//
// A note. A member's note that asks to change a criterion is the consent to that change. A run
// writes the feedback, so its source alone opens nothing: a note of the work item, as qory
// gives the notes, must have the id, the time and the text of the source, and be a request for
// changes, a move, an escalation or a comment with a run (gd_, es_, rc_). A comment on the
// change request has no such id. The check does not judge whether the words are about that
// criterion: the triager picks it, and spec-reviewer compares the change with the words.
//
// An answer. An answered question opens the criterion of its about, when its pick changes,
// withdraws or keeps the criterion, as criteriaAnswered of lib/build.cjs reads it: "Make it met
// another way" opens nothing, nor "Keep AC-N and change <base> back" with no note. With no
// such point, the answer must be later than the newest approval of the criteria.
//
// An added criterion. It opens by a point of the newest feedback that adds a criterion,
// which the run sorted from a member's note or answer, as addedBy counts them, one criterion
// for each. No tick, no answer about another criterion and no record opens it: Qory Apiary
// takes a record only about a criterion that a stored version has. In a push of RECORDED_BY,
// a fix point that adds a criterion (`criterion: add`, which the run sorted from a person's
// comment) opens the one of its item, with Tests as its check. The record of that criterion
// follows its version, and the end check finds a session that leaves it out
// (lib/added-due.cjs).
//
// A removed criterion that comes back. It counts as added, and the check of the ids refuses
// it (idHistory of lib/documents.cjs), but for a member's undo of the record of its removal:
// that answer opens its return with the words that it had, as undoneBack reads it.
//
// The check Person. No version changes a check to or from Person, not even with a tick, a
// note, an answer or a record: the lock, the build plan and Build leave out a criterion with
// the check Person. A fix point of a person's comment adds no criterion with that check.
//
// A record of a change. A record of a kind with opens in the data of the registry, such as
// the criterion of change-kinds.json (lib/change-records.cjs of core), opens a change of the
// words of the criterion of its about, when the run decided it after the newest approval, no
// later than the largest `at` of index.json, and it is not withdrawn nor answered with its
// second option: the version that the record links counts as ticked (1220, the criteria
// half). It opens only in a push or a check of RECORDED_BY, the one workflow whose run
// changes a criterion that blocks the work, as qory.workflow.name of the inputs has it (the
// writer of types/build-plan.cjs reads the same name), and on the fast track, which has no
// such run, in one of SORTED_BY: with no inputs, or inputs with another
// name or none, a record opens nothing.
//
// A record on the fast track. In SORTED_BY it opens only a criterion that a member asked to
// change in a comment that they sent: the newest feedback has a fix point with that criterion
// as its item, whose source some member clicked (acted_by) and is later than the newest
// approval. It opens no new criterion.
// shortcut: a record opens its criterion for every push until the next approval or linked
// version, as an answer does, also a push of a later run, whose version the record does not
// link; replace it when a push check has the number of its run.
//
// The time of a record. Qory Apiary serves the version that a record links as the approved
// version, with no approval of its own (docs/contract/run-api.md of Qory Apiary, "GET
// artifacts"): for such a version, the records, and the answers but those that no version links
// yet, count from the time that it was stored. A run takes the time of a record with no push of
// its own as the largest `at` of index.json (running-a-workflow, "The versions script"), so the
// record that the version links is earlier than it and opens no second change, and a later
// record of the session can have its time, to the second: that one counts. The run writes that
// time, so check questions of core refuses a new decision that is later than the largest `at`,
// and a record that is later opens nothing here.
//
// A record and a removal. A record opens the removal of its criterion only with a fix point
// of the newest feedback that removes that criterion (`criterion: remove`), when the record
// is later than that comment and no demo checks the criterion: an agent that finds no way to
// meet a criterion asks "Withdraw AC-N?" (lib/ac-question.cjs). Such a record opens the
// removal alone, and no change of the words of that criterion.
//
// A point that has ended. A fix point with `criterion` counts only while its source is later
// than the newest approval of the criteria by a person: the points stay in the feedback from
// version to version. The record of an added criterion, and each record after a comment that
// removes one, opens no change of the words while the earliest of them is recent. Once it is
// older than the approved version, one later record opens the words.
//
// A criterion that a demo checks. A criterion whose check, before or after the change, is a
// demo opens only with the same check on both sides, and only when the questions also have a
// record, as recent and not undone, of a kind whose type is SHOWN_BY, which the same run
// decided about the scenario of that check: the one whose title in the newest demo scenarios
// is the text of the check after "Demo: ". The run then changes the demo scenario with the
// criterion, and Qory Apiary links the new scenarios to that record, as it links the
// criteria to the first (workflow-plan-implementation, "A criterion that a demo checks"). With no
// such record, a run would leave a scenario that shows the earlier words: the demo scenarios
// follow a criterion by themselves only through a member's feedback (ripples of
// lib/amended.cjs).
//
// An undone record. A record that a member answered with its second option, the undo, opens
// its criterion as an answer does, for any workflow, when the answer is later than the newest
// approval, and only to the words of the version before the versions of the record's run:
// the approved words come back, and a removal or other words stay closed (undoCovers of
// lib/build.cjs, with what a push store cannot compare). The undo of the record of a
// criterion that the run of the record added opens its removal, and the undo of the record
// of a removal opens the return of that criterion, in the same way. Once Qory Apiary serves
// the restoring version as approved, the answer is older than it and opens nothing more. A
// criterion that a member got back by the undo of a record stays closed to every later
// record, whatever its time: a person undid the change, so the run asks about that criterion
// and rewords it no more.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { CRITERION_ID } = require('./criterion.cjs');
const { criteriaLocked } = require('./criteria-locked.cjs');
const { isMap, readQory } = require('./repository-settings.cjs');
// The kinds of a record of a change of this module, for a check with no registry.
const OWN_KINDS = require('../change-kinds.json');

// RECORDED_BY is the workflow of this module whose record of a change opens a criterion: every
// change of a criterion that blocks Build comes back through it.
const RECORDED_BY = 'plan-implementation';
// SORTED_BY is the one whose record opens a criterion on the fast track.
const SORTED_BY = 'analyze-feedback';

// The start of the check of a criterion that a demo checks.
const DEMO = 'Demo: ';

// The type of the output that shows a criterion with such a check: a record of a change of a
// kind of this type lets a record open that criterion.
const SHOWN_BY = 'demo-scenarios';

// The kinds of note whose `criteria` are ticks.
const TICKING = ['request_changes', 'move', 'escalation'];

module.exports = (lib) => {
  // The most bytes of stage.json that the check reads.
  const STAGE_BYTES = 64 * 1024;

  // stageFile returns { text } of stage.json in the working folder of a push check, with text
  // undefined when there is no such file, or { why }, a clause in a member's words. qory
  // writes the file there, and a run cannot write into that folder.
  function stageFile(context) {
    if (!context.workingFolder) return { text: undefined };
    const file = path.join(context.workingFolder, 'stage.json');
    try {
      if (fs.statSync(file).size > STAGE_BYTES) {
        return { why: 'Qory Apiary sent more about this stage than the check can read' };
      }
      return { text: fs.readFileSync(file, 'utf8') };
    } catch (error) {
      if (error.code === 'ENOENT') return { text: undefined };
      return { why: 'Qory Apiary sent this stage\'s details in a form the check cannot read' };
    }
  }

  // fromShow returns { text, notes } of `qory work-item show`: the stage as JSON, undefined
  // when the work item has none, and the list of notes, or null when it is no list; or { why }.
  // In a run, it reads the work item through the cache of lib/lock-cache.cjs of core.
  function fromShow(context) {
    const { item } = lib.lockCache.workItem(lib.lockCache.ioOf(context), 'check',
      () => lib.workItemShow(lib.qoryPath(), process.env, context.spawn));
    if (!lib.isObject(item)) return { why: 'the work item could not be fetched from Qory Apiary' };
    const stage = item.stage === undefined || item.stage === null ? undefined
      : JSON.stringify(item.stage);
    return { text: stage, notes: Array.isArray(item.notes) ? item.notes : null };
  }

  // inRun reports whether a check of context reads the work item: a check in a run, as inRun of
  // lib/run-id.cjs of core reports it.
  const inRun = (context) => context.mode === 'check' && !context.offline &&
    lib.inRun(context);

  // ticksOf returns the ids in `criteria` of the notes of the kinds of TICKING: a value that is
  // no list, and an entry that is no criterion id, opens nothing.
  function ticksOf(notes) {
    const ids = new Set();
    for (const note of notes) {
      if (!lib.isObject(note) || !TICKING.includes(note.kind) ||
        !Array.isArray(note.criteria)) continue;
      for (const id of note.criteria) {
        if (typeof id === 'string' && CRITERION_ID.test(id)) ids.add(id);
      }
    }
    return ids;
  }

  // approvedSince returns the time in milliseconds from which a record opens a criterion, and
  // an answer unless answerSince gives it an earlier one: the newest approval of the approved
  // criteria version, or -Infinity with no approved version. An approved version with no
  // approval is one that a note or a record links, which Qory Apiary serves as approved: its
  // time is when it was stored. Both times are less one millisecond, so that a record with
  // that time, to the second, counts: a run takes the time of a record as the largest `at` of
  // index.json, which is that time until something else is stored. An approval or a version
  // with no time that parses gives Infinity, so that then no answer opens a criterion.
  // shortcut: an answer opens its criterion for every push until the next approval, also in a
  // later round, because a question records when it was answered but not in which round, while
  // a tick belongs to one round; replace it when an answer has a round.
  function approvedSince(context) {
    const number = lib.approvedNumber(context, 'acceptance-criteria');
    if (number === null) return -Infinity;
    const entry = lib.versionsOf(context.index, 'acceptance-criteria')
      .find((one) => one.number === number);
    const approvals = (Array.isArray(entry.approvals) ? entry.approvals : [])
      .filter(lib.isObject);
    if (!approvals.length) {
      const stored = lib.timeOf(entry.at);
      return Number.isNaN(stored) ? Infinity : stored - 1;
    }
    const times = approvals.map((one) => lib.timeOf(one.at))
      .filter((time) => !Number.isNaN(time));
    return times.length ? Math.max(...times) - 1 : Infinity;
  }

  // newestAt returns the largest `at` of index.json in milliseconds, of a version or of one
  // of its approvals, or -Infinity with no index.json or no `at` that parses. A run takes the
  // time of a record from there, and check questions of core refuses a new decision that is
  // later. A record in the store that is later all the same opens nothing: its time would
  // stay later than every version to come.
  function newestAt(context) {
    const list = (value) => (Array.isArray(value) ? value.filter(lib.isObject) : []);
    const times = list(context.index && context.index.artifacts)
      .flatMap((artifact) => list(artifact.versions))
      .flatMap((version) => [version, ...list(version.approvals)])
      .map((one) => lib.timeOf(one.at)).filter((time) => !Number.isNaN(time));
    return Math.max(-Infinity, ...times);
  }

  // gateApproved returns the time in milliseconds of the newest approval of a person among
  // the criteria versions that count, -Infinity with none, or Infinity when one has no time
  // that parses. A point of the feedback counts in asked only when its source is later.
  function gateApproved(context) {
    const times = lib.countedOf(context, 'acceptance-criteria')
      .flatMap((one) => (Array.isArray(one.approvals) ? one.approvals : []))
      .filter(lib.isObject).map((one) => lib.timeOf(one.at));
    return times.some(Number.isNaN) ? Infinity : Math.max(-Infinity, ...times);
  }

  // recorder returns the name of the workflow of the inputs of context when its records open a
  // criterion: RECORDED_BY, or on the fast track SORTED_BY; else null.
  function recorder(context) {
    if (!context.inputs) return null;
    const got = readQory(context.workingFolder || process.cwd(), context.inputs, context.env);
    const name = got.qory && isMap(got.qory.workflow) ? got.qory.workflow.name : null;
    return name === RECORDED_BY || (name === SORTED_BY && got.track === lib.TRACK_LISTS.track)
      ? name : null;
  }

  // recordedSince returns { ids, shown, seen, every } of the records of a change in the
  // newest questions, decided after since, the time of the newest approval, and no later than
  // newestAt. ids has the criteria of the records
  // of a kind with opens in the data of the registry, each with the runs that decided such a
  // record, and shown the scenarios of the records of a kind whose type is SHOWN_BY, each
  // with its runs. A withdrawn record, and one that a member
  // answered with its second option, count for nothing, as in the end check of
  // lib/blocked-criterion.cjs; and a criterion of such an answered record of a kind with
  // opens, of any time, is in no ids: the member undid a change of it. With no recorder, no
  // record opens a criterion.
  function recordedSince(context, since) {
    const none = { ids: new Map(), shown: new Map(), seen: new Map(), every: new Map() };
    if (!recorder(context)) return none;
    const top = newestAt(context);
    const kinds = lib.changeKindsOf(context.plugin, OWN_KINDS);
    const kindOf = (one) => kinds.find((kind) => kind.kind === one.decision.changed);
    const found = context.newest('questions', 'questions.json');
    try {
      const data = JSON.parse(found ? found.text : '{}');
      const records = (Array.isArray(data.questions) ? data.questions : [])
        .filter((one) => lib.isObject(one) && lib.isObject(one.decision) && kindOf(one) &&
          lib.isObject(one.about) && typeof one.about.item === 'string' &&
          one.state !== 'withdrawn');
      const undone = (one) => one.state === 'answered' && lib.isObject(one.answer) &&
        one.answer.option === lib.changeSecond(kindOf(one)).title;
      const opening = records.filter((one) => kindOf(one).opens === true &&
        one.about.type === 'acceptance-criteria');
      const closed = new Set(opening.filter(undone).map((one) => one.about.item));
      const recent = (one) => lib.timeOf(one.decision.at) > since &&
        lib.timeOf(one.decision.at) <= top && !undone(one);
      // runsOf returns the runs of the records of list by the item of each.
      const runsOf = (list) => {
        const out = new Map();
        for (const one of list) {
          out.set(one.about.item, (out.get(one.about.item) || new Set()).add(one.decision.run));
        }
        return out;
      };
      const live = opening.filter((one) => recent(one) && !closed.has(one.about.item));
      // seen has, for each criterion of ids, the time of each of its records and the
      // newest of them.
      const seen = new Map();
      for (const one of live) {
        const had = seen.get(one.about.item) || { times: [], last: -Infinity };
        const time = lib.timeOf(one.decision.at);
        seen.set(one.about.item, { times: [...had.times, time],
          last: Math.max(had.last, time) });
      }
      // every has the time of each record of a criterion, recent or not, NaN for a time
      // that does not parse.
      const every = new Map();
      for (const one of opening) {
        every.set(one.about.item, [...(every.get(one.about.item) || []),
          lib.timeOf(one.decision.at)]);
      }
      return { ids: runsOf(live), seen, every,
        shown: runsOf(records.filter((one) => kindOf(one).type === SHOWN_BY &&
          one.about.type === SHOWN_BY && recent(one))) };
    } catch {
      return none;
    }
  }

  // scenarioOf returns the id of the scenario with the title of each check of a demo: the
  // scenarios of the newest demo scenarios that are not removed, by "Demo: " and their
  // title. With no demo scenarios that can be read, it has none.
  function scenarioOf(context) {
    try {
      const found = context.newest(SHOWN_BY, 'demo-scenarios.md');
      return new Map((found ? lib.scenarios(found.text) : [])
        .filter((one) => one.id && !one.removed).map((one) => [`${DEMO}${one.title}`, one.id]));
    } catch (error) {
      if (!(error instanceof lib.Missing)) throw error;
      return new Map();
    }
  }

  // demos returns the check of each criterion of text, an acceptance-criteria.json, whose
  // check is a demo, or with person the check Person, by its id, or none when text is no such
  // document.
  function demos(text, person = false) {
    try {
      const data = JSON.parse(text);
      return new Map((Array.isArray(data.criteria) ? data.criteria : [])
        .filter((one) => lib.isObject(one) && typeof one.check === 'string' &&
          (person ? one.check === 'Person' : one.check.startsWith(DEMO)))
        .map((one) => [one.id, one.check]));
    } catch {
      return new Map();
    }
  }

  // openPoints returns { point, source, question } for each point of the newest feedback that
  // changes the acceptance criteria, that wanted returns true for, whose change has not ended,
  // and whose source waits for no answer on the criteria (changeEnded and waitingOn of
  // lib/amended.cjs, as criterionGroups reads a group; this reads no earlier version, which a
  // push store lacks). question is the question whose answer the source is, or undefined: an
  // earlier answer of a question, which stays in its history, has another time than its
  // answer. With no feedback or no questions that can be read, it returns none.
  function openPoints(context, wanted) {
    try {
      const data = lib.storedFeedback(context);
      const found = context.newest('questions', 'questions.json');
      const questions = found ? lib.parseJson(found.text, `questions version ${found.number}`,
        'questions').questions.filter(lib.isObject) : [];
      const points = data.points.filter((point) => point.sort === 'criterion-change' &&
        point.output === 'acceptance-criteria' && wanted(point) &&
        !lib.changeEnded(context, point));
      const paired = lib.questionsOf(data.sources, questions);
      const second = (at) => Math.floor(lib.timeOf(at) / 1000);
      const askedOf = (source) => paired.has(source.id) ? questions.find((one) =>
        one.id === paired.get(source.id).question && lib.isObject(one.answer) &&
        second(one.answer.at) === second(source.at)) : undefined;
      return points.map((point) => ({ point,
        source: data.sources.find((one) => one.id === point.source) }))
        .filter(({ source }) => source && !lib.waitingOn({ decision: source.id, at: source.at,
          output: 'acceptance-criteria',
          points: points.filter((one) => one.source === source.id) }, data, questions).length)
        .map((one) => ({ ...one, question: askedOf(one.source) }));
    } catch (error) {
      if (!(error instanceof lib.Missing)) throw error;
      return [];
    }
  }

  // openChanges returns the entries of openPoints that change a criterion by its item and
  // still open it, for a note and for an answer: until a version is linked to the source, or a
  // person approves the criteria after it (gateApproved).
  function openChanges(context) {
    const gate = gateApproved(context);
    return openPoints(context, (point) => typeof point.item === 'string')
      .filter(({ source }) => lib.timeOf(source.at) > gate);
  }

  // addedBy returns the number of criteria that the newest feedback lets a version add to
  // text, the newest acceptance-criteria.json: the open points of a criterion change with no
  // item, or with one that text does not have. Each adds one criterion, as feedback amended
  // checks it, with the id that an answer "Add AC-5: ..." names.
  // shortcut: the limit counts the points and does not compare the id or the words of a new
  // criterion with its point, which feedback amended does in the run; replace it when a push
  // check has the link of its version.
  function addedBy(context, text) {
    const known = new Set(lib.criteria(text).map((one) => one.id));
    return openPoints(context, (point) => !known.has(point.item)).length;
  }

  // notedIn returns the ids of the criteria that a member's note among notes, the notes of
  // the work item, asks to change: the item of each of openChanges whose source is such a
  // note, with its id, its time and its text. A run writes the feedback, so the kind is that of
  // the note.
  function notedIn(context, notes) {
    const given = lib.sourcesOf(notes).filter((one) => one.kind === 'note');
    return new Set(openChanges(context).filter(({ source }) => given.some((note) =>
      ['id', 'at', 'text'].every((key) => note[key] === source[key])))
      .map(({ point }) => point.item));
  }

  // answerSince returns a function of a question: the time in milliseconds from which its
  // answer opens a criterion. An answer with one of openChanges on the criterion of its
  // question opens it whatever its time; any other counts from approvedSince.
  function answerSince(context) {
    const since = approvedSince(context);
    const open = new Set(openChanges(context).filter(({ point, question }) => question &&
      lib.isObject(question.about) && question.about.item === point.item)
      .map(({ question }) => question.id));
    return (question) => (open.has(question.id) ? -Infinity : since);
  }

  // asked returns { adds, removes, sent } of the newest feedback, in a push or a check of
  // recorder: the fix points of the acceptance criteria that a run sorted from a person's
  // note with `criterion` (types/feedback.cjs). adds has the item of each point that adds a
  // criterion, and removes the item of each point that removes one, with the time of its
  // source, the newest when several points remove it. sent is null for RECORDED_BY; for
  // SORTED_BY it has the item of each point whose source a member sent, adds has none, and
  // removes only items of sent. A point stays in the feedback from
  // version to version, so one whose source is not later than gateApproved gives none: a
  // person approved the criteria after that comment, with the criterion or without it. A
  // point whose source has no time that parses, any other workflow, and a feedback that
  // cannot be read, give none.
  function asked(context) {
    const by = recorder(context);
    const empty = () => ({ adds: new Set(), removes: new Map(),
      sent: by === SORTED_BY ? new Set() : null });
    if (!by) return empty();
    try {
      const data = lib.storedFeedback(context);
      const out = empty();
      const gate = gateApproved(context);
      for (const point of data.points) {
        const source = data.sources.find((one) => one.id === point.source);
        const time = source ? lib.timeOf(source.at) : NaN;
        if (point.sort !== 'fix' || point.output !== 'acceptance-criteria' ||
          typeof point.item !== 'string' || !(time > gate)) continue;
        if (out.sent) {
          if (point.criterion === 'add' || source.acted_by === null) continue;
          out.sent.add(point.item);
        }
        if (point.criterion === 'add') out.adds.add(point.item);
        if (point.criterion === 'remove') {
          out.removes.set(point.item, Math.max(time, out.removes.get(point.item) ?? time));
        }
      }
      return out;
    } catch (error) {
      if (!(error instanceof lib.Missing)) throw error;
      return empty();
    }
  }

  // listed returns ids in words: "ac-2", "ac-2 and ac-4", "ac-2, ac-4 and ac-6", and from 4
  // ids on the first two and "and <n> more", so that a first line stays short.
  function listed(ids, all = false) {
    const shown = all || ids.length <= 3 ? ids : [...ids.slice(0, 2), `${ids.length - 2} more`];
    return shown.length === 1 ? shown[0]
      : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
  }

  // criteriaLimit finds each problem of the limit for text, the acceptance-criteria.json of a
  // push or a check. With no stage, or a stage whose criteria are not locked, it does nothing.
  // A push reads stage.json first, so that a broken file refuses every push. A check in a run
  // reads the work item only when the criteria changed, so that a check of unchanged criteria
  // calls no qory, as before.
  function criteriaLimit(run, text) {
    const { context } = run;
    const push = context.mode === 'push';
    if (!push && !inRun(context)) return;
    const step = `${push ? 'Push' : 'Check'} again; if it fails again, tell the person who ` +
      'runs Qory.';
    let read = { text: undefined };
    // locked returns true when the stage of read locks the criteria, and false when it does not
    // or after the finding for a stage that cannot be read.
    const locked = () => {
      const gate = read.why === undefined ? criteriaLocked(read.text) : { problem: read.why };
      if (gate.problem !== undefined) {
        run.find(`${step}\n${gate.problem[0].toUpperCase()}${gate.problem.slice(1)}, so the ` +
          'check cannot tell whether a run may change the acceptance criteria.');
        return false;
      }
      if (gate.locked) run.did('ticked criteria');
      return gate.locked;
    };
    if (push) {
      read = stageFile(context);
      if (!locked()) return;
    }
    const newest = context.history('acceptance-criteria', 'acceptance-criteria.json');
    if (!newest) return;
    const before = lib.criterionHashes(newest.text.replace(/\r\n?/g, '\n'));
    const hashes = lib.criterionHashes(text.replace(/\r\n?/g, '\n'));
    const changed = lib.changedIds(before, hashes);
    // A criterion that the version adds: changedIds leaves it out, as the lock and the diff
    // of a build need it.
    const added = Object.keys(hashes).filter((id) => !Object.hasOwn(before, id));
    if (!changed.length && !added.length) return;
    if (!push) {
      read = fromShow(context);
      if (!locked()) return;
    }
    // A criterion with the check Person keeps it, and no other gets it: no run
    // moves a criterion into or out of the lock, not even one a member ticked or answered.
    const [wasPerson, nowPerson] = [demos(newest.text, true), demos(text, true)];
    const moved = changed.filter((id) => wasPerson.has(id) !== nowPerson.has(id));
    if (moved.length) {
      const one = moved.length === 1;
      run.find(`Keep the ${one ? 'check' : 'checks'} of ${listed(moved)} as version ` +
        `${newest.number} has ${one ? 'it' : 'them'}.\nIn this stage a run never changes a ` +
        'check to or from Person, not even for a criterion a member ticked or answered.\n' +
        `This version changes ${listed(moved, true)}.`);
    }
    const notes = push ? lib.workItemNotes(context) : { notes: read.notes };
    if (notes.why !== undefined || !Array.isArray(notes.notes)) {
      run.find(`${step}\nThe check could not read the notes on the work item, so it cannot ` +
        'tell which criteria a member ticked.');
      return;
    }
    const ticked = ticksOf(notes.notes);
    let open = changed.filter((id) => !ticked.has(id) && !moved.includes(id));
    if (!open.length && !added.length) return;
    if (lib.countedOf(context, 'questions').length &&
      context.newest('questions', 'questions.json') === null) {
      run.find(`${step}\nThe check could not read the questions, so it cannot tell which ` +
        'criteria a member answered.');
      return;
    }
    const answers = lib.criteriaAnswered(context, answerSince(context),
      { entry: null, hashes, before });
    const noted = notedIn(context, notes.notes);
    open = open.filter((id) => !answers.has(id) && !noted.has(id));
    // Each added criterion needs an opening of its own: one of the points that add a
    // criterion, in the order of the file.
    // A point of a person's comment that adds a criterion opens the one of its item, when
    // tests check it: no run writes a demo scenario for a new criterion, and no run puts a
    // new criterion in the hands of a member.
    const asks = asked(context);
    const was = demos(newest.text);
    const now = demos(text);
    const tests = (id) => !now.has(id) && !nowPerson.has(id);
    // A removed criterion that a member's undo of its removal brings back needs no point.
    const rest = added.filter((id) => !(asks.adds.has(id) && tests(id)) && !answers.back(id));
    const fresh = rest.slice(rest.length ? addedBy(context, newest.text) : 0);
    if (fresh.length) {
      const it = fresh.length === 1 ? 'it' : 'each';
      run.find(`Take out ${listed(fresh)}, or ask a question about ${it}: a member's answer ` +
        'adds it.\nIn this stage a run adds one criterion for each point of the feedback ' +
        'that adds one, from a member\'s note or answer. A tick or a record of a change ' +
        `adds none.\n${RECORDED_BY} also adds the criterion of the item of a fix point ` +
        'that adds one. Tests is the only check it may give that criterion.\n' +
        `This version adds ${listed(fresh, true)}.`);
    }
    if (!open.length) return;
    // A record alone opens no removal, as hashes has the live criteria of the version. It opens a
    // criterion that a demo checks only with its check as it was, and with a record of the
    // change of the scenario of that check, which a run of the record of the criterion decided.
    const since = approvedSince(context);
    const recorded = recordedSince(context, since);
    const scenes = recorded.shown.size ? scenarioOf(context) : new Map();
    const tied = (id) => [...(recorded.shown.get(scenes.get(now.get(id))) || [])]
      .some((run) => recorded.ids.get(id).has(run));
    // A criterion with the check Person kept it (moved), and its record opens a change of
    // its words.
    const follows = (id) => nowPerson.has(id) ||
      (!was.has(id) && !now.has(id)) || (was.get(id) === now.get(id) && tied(id));
    // The record of a criterion that a point added is later than the version that added
    // it, so it opens no change of its words: a second record does. A record that is later
    // than a comment that removes the criterion is the record of that removal, and opens
    // no change of its words either. Both hold only while that record is recent: once the
    // earliest record of the criterion, or the earliest after the comment, is older than
    // the approved version, each recent record is of a later change, and counts. A record
    // with no time that parses is never older.
    const recentFirst = (times) => times.length > 0 && times.every((time) => !(time <= since));
    const spare = (id) => {
      const every = recorded.every.get(id) || [];
      const removed = asks.removes.has(id) &&
        recentFirst(every.filter((time) => !(time <= asks.removes.get(id))));
      return recorded.seen.get(id).times.filter((time) =>
        !(removed && time > asks.removes.get(id))).length >
        (asks.adds.has(id) && recentFirst(every) ? 1 : 0);
    };
    // A removal opens for the record with a point of a person's comment that removes that
    // criterion, when the record is later than the comment and tests check the criterion.
    const removal = (id) => asks.removes.has(id) && !was.has(id) &&
      recorded.seen.get(id).last > asks.removes.get(id);
    open = open.filter((id) => !(recorded.ids.has(id) && (!asks.sent || asks.sent.has(id)) &&
      (Object.hasOwn(hashes, id) ? follows(id) && spare(id) : removal(id))));
    if (!open.length) return;
    const them = open.length === 1 ? 'it' : 'them';
    // The whole list has a line of its own, because a line of a finding is cut at 200
    // characters (LINE of lib/base.cjs of running-a-workflow).
    run.find(`Leave ${listed(open)} as version ${newest.number} has ${them}, or ask a question ` +
      'about each: a member\'s answer lets the run change it.\nIn this stage a run may change ' +
      'only the criteria a member ticked under a request for changes, a move or an escalation, ' +
      'asked to change in a note, or answered a question about.\nA new tick counts in the next ' +
      'run. A note counts through a criterion-change point of the feedback, with the note as ' +
      `its source and the criterion as its item.\n${RECORDED_BY} may ` +
      'also change the words of a criterion, once the questions have the record of that ' +
      'change, but never a criterion whose change a member undid.\nOn the Fast track, ' +
      `${SORTED_BY} may do so for a comment that a member sent.\nFor a criterion that a ` +
      'demo checks, the questions also need the record of the change of its demo scenario, ' +
      'and its check stays as it is.\n' +
      `${RECORDED_BY} removes a criterion only with the ` +
      'record of the removal and a fix point of a person\'s comment that removes it.\n' +
      `This version changes ${listed(open, true)}.`);
  }

  // undoneBack returns a function of an id: whether text, an acceptance-criteria.json, may
  // have that criterion live while before, the newest version, has it removed. Only a
  // member's undo of the record of that removal lets it back, with the words that it had
  // (undoCovers of lib/build.cjs), and only until Qory Apiary serves the version that brings
  // it back as approved, as for each answer (approvedSince). Questions that cannot be read
  // let none back.
  function undoneBack(context, text, before) {
    const hashes = lib.criterionHashes(text.replace(/\r\n?/g, '\n'));
    const old = lib.criterionHashes(before.replace(/\r\n?/g, '\n'));
    return (id) => {
      try {
        return lib.criteriaAnswered(context, answerSince(context),
          { entry: null, hashes, before: old }).back(id);
      } catch (error) {
        if (!(error instanceof lib.Missing)) throw error;
        return false;
      }
    };
  }

  return { criteriaLimit, undoneBack, gateApproved };
};
