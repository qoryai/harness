// The check of the type feedback: feedback.json against schemas/feedback.schema.json, with the
// links between its sources and its points, which the schema cannot state, the sources that
// `work-item show` has, each source and point of the newest version kept, and in a push, a
// reply for each new point.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');

const { sizeLimit } = require('../lib/template.cjs');

module.exports = (lib) => {
  const { commentKey, criterionItems, jsonFile, kindOf, lists, pairingOrder, pointQuestion,
    questionsOf, readableFeedback, sentences, short, sourcesOf, storedFeedback,
    workItemNotes } = lib;

  const starts = require('../lib/start.cjs')(lib);

  const FILE = 'feedback.json';
  const POINT_ID = /^p[1-9][0-9]{0,2}$/;
  const PREFIX = { 'acceptance-criteria': 'ac-', 'demo-scenarios': 'scenario-' };
  // The members that only some sorts have. A fix has an output and an item only when it
  // changes the words of one criterion, as wordsFix checks.
  const MEMBERS = { fix: ['output', 'item', 'criterion'], [lib.OUTSIDE_SORT]: [],
    'criterion-change': ['output', 'item'], question: ['output', 'item', 'question'] };
  const MAX_SENTENCES = 3;
  // The options of the questions of Build, by their titles, and the sort of the point that a
  // pick of each needs. The question about a criterion that Build cannot meet as approved,
  // which lib/ac-question.cjs checks, has an item: a change or a withdrawal of that criterion,
  // or a fix. The question about a screen change that no criterion plans a demo for, which
  // lib/screen-question.cjs checks, has none (add): a change that adds a criterion, with no
  // item, or a fix. The second option of a record of a change (lib/change-records.cjs of
  // core), with or without an item, is a fix: "Undo this change" undoes the change, and "It
  // isn't met yet" of a criterion already met builds what the note says is missing. picksOf
  // adds them from the kinds of the registry, so the second option of a kind that another
  // module adds is a fix too. One such pick is a change of a criterion instead: the undo of a
  // run's change of the words of a criterion, which puts the approved words back (restoreOf
  // of lib/amended.cjs), as picks reads it.
  const PICKS = [
    { title: /^Change AC-[1-9][0-9]*(?![0-9])/, sort: 'criterion-change' },
    { title: /^Make it met another way$/, sort: 'fix' },
    { title: /^Withdraw AC-[1-9][0-9]*(?![0-9])/, sort: 'criterion-change' },
    { title: /^Add AC-[1-9][0-9]*(?=:)/, sort: 'criterion-change', add: true },
    { title: /^Undo the screen change$/, sort: 'fix', add: true },
  ];
  // The kinds of a record of a change of this module, for a check with no registry.
  const OWN_KINDS = require('../change-kinds.json');
  // The output of a demo scenario.
  const SCENES = 'demo-scenarios';

  // picksOf returns PICKS and the second option of each kind of a record of a change that the
  // registry of context has.
  function picksOf(context) {
    const titles = [undefined, ...lib.changeKindsOf(context.plugin, OWN_KINDS)]
      .map((kind) => lib.changeSecond(kind).title)
      .filter((title, at, all) => all.indexOf(title) === at);
    return [...PICKS, ...titles.map((title) => ({
      title: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`), sort: 'fix',
      any: true }))];
  }

  // kept finds each entry of the list key of before, the newest version, that data changes or
  // lacks.
  function kept(run, data, before) {
    run.did('entries of the newest version');
    for (const key of ['sources', 'points']) {
      before[key].forEach((old, place) => {
        if (!isDeepStrictEqual(old, data[key][place])) {
          run.find(`Keep entry ${place + 1} of ${key} of ${FILE} as the newest version has it.\n` +
            `It is ${short(String(old.id), 40)}.`);
        }
      });
    }
  }

  // sources checks the ids and the kinds, and the new sources against the notes, in the order
  // of `feedback open`, because a later check pairs equal answers in the stored order. In a
  // check, each open note has a source. It returns the sources of the notes, or null when the notes
  // cannot be read.
  function sources(run, data, before) {
    run.did('sources');
    const seen = new Set();
    for (const source of data.sources) {
      if (seen.has(source.id)) run.find(`Remove the second source ${source.id} of ${FILE}.`);
      seen.add(source.id);
      if (source.kind !== kindOf(source.id)) {
        run.find(`Set the kind of source ${source.id} to ${kindOf(source.id)}.`);
      }
      if (source.id.startsWith('cm_') && source.id !== commentKey(source.at, source.text)) {
        run.find(`Write source ${source.id} as \`feedback open\` prints it.\nIts id is ` +
          'not the one of its time and text.');
      }
    }
    const read = workItemNotes(run.context);
    if (read.why !== undefined) {
      run.note = 'the notes of the work item could not be read';
      return null;
    }
    run.did('notes of the work item');
    const open = sourcesOf(read.notes);
    const all = new Map(open.map((source) => [source.id, source]));
    for (const source of data.sources.slice(before.sources.length)) {
      const note = all.get(source.id);
      if (!note) {
        run.find(`Remove source ${source.id} from ${FILE}.\nNo open note has that id.`);
      } else if (!isDeepStrictEqual(note, source)) {
        run.find(`Write source ${source.id} as \`feedback open\` prints it.\nIt differs ` +
          'from the note.');
      }
    }
    const added = new Set(data.sources.slice(before.sources.length).map((source) => source.id));
    const order = open.filter((source) => added.has(source.id)).map((source) => source.id);
    const written = [...added].filter((id) => all.has(id));
    if (written.some((id, place) => id !== order[place])) {
      run.find('Write the new sources in the order that `feedback open` prints them.\nThe ' +
        `order is ${order.join(', ')}.`);
    }
    if (run.context.mode !== 'check') return open;
    for (const note of open) {
      if (!lists(data, note)) {
        run.find(`Add the source ${note.id} to ${FILE}.\nThe work item has that note, ` +
          'and no source has its id.');
      }
    }
    return open;
  }

  // stored returns the questions of the newest version.
  function stored(context) {
    const newest = context.newest('questions', 'questions.json');
    return newest ? lib.parseJson(newest.text, `questions version ${newest.number}`, 'questions')
      .questions.filter(lib.isObject) : [];
  }

  // The same reader, for a function with a value of its own named stored.
  const newestQuestions = stored;

  // runTrack returns the track of the run of the check of context, as runTrack of
  // lib/start.cjs reads it: undefined when it is unknown.
  const runTrack = (context) =>
    starts.runTrack({ plugin: context.plugin, env: context.env }, 'check feedback');

  // wordsFix checks a new fix point, named which, that has an output or an item: a fix that
  // changes the words of one criterion, which the build planner of plan-implementation changes with
  // a record of the change (`changes` of verbs/changes.cjs lists the criterion). It is the
  // route of a comment or a reply, whose id no version can link to: any other source has an
  // id, and its change of a criterion is a criterion-change, which this run writes. The
  // criterion is live and planned as Tests: for a criterion that a demo checks, a record
  // opens it only with the record of its demo scenario (lib/criteria-limit.cjs), which this
  // route does not write, so a member decides that change in a question. On the Fast
  // track, a change of a criterion is outside. With no criteria to read, the check of the
  // item in points finds a wrong id.
  function wordsFix(run, point, which, source, fast, others) {
    if (point.output !== 'acceptance-criteria' || point.item === undefined) {
      run.find(`Give ${which} the output acceptance-criteria and its item, or neither.\nA ` +
        'fix has both only when it changes, adds or removes one criterion: the item is ' +
        'that criterion.');
      return;
    }
    if (fast) {
      run.find(`Set the sort of ${which} to outside.\nThe run is on the Fast track, which ` +
        'changes no criteria: such a change is outside.');
      return;
    }
    if (source && !source.id.startsWith('cm_')) {
      run.find(`Set the sort of ${which} to criterion-change.\nIts source has an id that a ` +
        'version of the criteria can link to, so this run writes the change.');
      return;
    }
    let stored = null;
    try {
      stored = lib.newestNamed(run.context, 'acceptance-criteria', 'main',
        'acceptance-criteria.json');
    } catch (error) {
      // The check of the criteria reports a store that lacks a version.
      if (!(error instanceof lib.Missing)) throw error;
    }
    // A point with `criterion: add` adds the criterion of its item, which no version has
    // yet: its number is above each number of the newest criteria, as the check of the ids
    // needs it (idHistory of lib/documents.cjs), and no other point adds the same one.
    if (point.criterion === 'add') {
      const top = Math.max(0, ...(stored ? lib.criteria(stored.text) : [])
        .map((one) => Number(one.id.slice(3))));
      if (stored && !(Number(point.item.slice(3)) > top)) {
        run.find(`Set the item of ${which} to an id above ac-${top}.\nThe point adds a ` +
          'criterion, and the newest criteria have that number or a higher one.');
      }
      if (others.some((one) => one !== point && one.criterion === 'add' &&
        one.item === point.item)) {
        run.find(`Give ${which} an item of no other point that adds a criterion.\nA point ` +
          'adds one criterion.');
      }
      return;
    }
    // After a member undid a run's change of the words of the criterion, no record opens it
    // again (recordedSince of lib/criteria-limit.cjs), so a member decides the next change.
    if (newestQuestions(run.context).some((one) => lib.undoes(run.context, one) &&
      one.about.item === point.item)) {
      run.find(`Set the sort of ${which} to question.\nA member undid a change of the words ` +
        `of ${point.item}, so a member decides the next one.`);
      return;
    }
    if (!stored) return;
    const criterion = lib.liveIn(stored.text).find((one) => one.id === point.item);
    if (criterion && criterion.check !== 'Tests') {
      run.find(`Set the sort of ${which} to question.\nA demo checks ${point.item}, so a ` +
        'member decides the change of its words.');
    } else if (!criterion && lib.criteria(stored.text).some((one) => one.id === point.item)) {
      run.find(`Set the sort of ${which} to question.\n${point.item} is removed, so a member ` +
        'decides whether it comes back.');
    }
  }

  // members checks the members of point, named which, by its sort. A point of the sort
  // OUTSIDE_SORT is new, as added is true, only in a run on the fast track, and a new point of
  // the sort criterion-change only in a run on another track or with no track: on the fast
  // track, a change of a criterion is Shape's work on Standard, also when the work item has
  // criteria from an earlier switch to Standard. A point of an earlier version stays as it is.
  // Outside a run the track is unknown, and the check takes either sort.
  function members(run, point, which, source, added, others = []) {
    for (const key of ['output', 'item', 'question', 'criterion']) {
      if (point[key] !== undefined && !MEMBERS[point.sort].includes(key)) {
        run.find(`Remove ${key} from ${which}.\nA point of the sort ${point.sort} has none.`);
      }
    }
    if (point.item !== undefined && point.output !== undefined &&
      !point.item.startsWith(PREFIX[point.output])) {
      run.find(`Set the item of ${which} to an id of ${point.output}, such as ` +
        `${PREFIX[point.output]}2.\nIt is ${point.item}.`);
    }
    const { context } = run;
    const track = added ? runTrack(context) : undefined;
    const fast = track === lib.TRACK_LISTS.track;
    if (added && point.sort === 'fix' &&
      (point.output !== undefined || point.item !== undefined ||
        point.criterion !== undefined)) {
      wordsFix(run, point, which, source, fast, others);
    }
    if (added && point.sort === lib.OUTSIDE_SORT && track !== undefined && !fast) {
      run.find(`Set the sort of ${which} to fix, criterion-change or question.\nThe run is on ` +
        'the Standard track, which builds every change.');
    }
    if (point.sort === 'criterion-change') {
      if (point.output === undefined) run.find(`Add the output of ${which}: what it changes.`);
      if (fast) {
        run.find(`Set the sort of ${which} to fix, question or outside.\nThe run is on the ` +
          'Fast track, which changes no criteria and no demo scenarios: such a change is outside.');
      } else if (context.index && !context.counts('acceptance-criteria').length) {
        run.find(`Set the sort of ${which} to fix, question or outside.\nThe work item has no ` +
          'acceptance criteria to change.');
      }
      // Only a note with an id of Qory Apiary can be the decision of a version.
      if (source && source.id.startsWith('cm_')) {
        run.find(`Set the sort of ${which} to question, or to fix when it only changes the ` +
          'criteria.\nIts source is a comment with no id, so no version can link ' +
          'to it: the answer to the question is the link, and a fix needs none.');
      }
    }
    if (point.sort !== 'question') return;
    if (point.question === undefined) {
      run.find(`Add the question of ${which}: the id of its question.`);
    }
    if ((point.output === undefined) !== (point.item === undefined) ||
      point.output === 'demo-scenarios') {
      run.find(`Give ${which} the output acceptance-criteria and its item, or neither.\nA ` +
        'question is about one criterion, or about the point.');
    }
  }

  // answered returns, for each source of an answer, its question: { id, item, option, note },
  // with item the item of its about, and option and note the title of the option and the note
  // beside it, as questionsOf returns them. It
  // pairs the sources in the order of `feedback open`: those of before, then those of open,
  // the sources of the notes; with no notes to read, those of data. Only an about of the
  // criteria has an item of the form ac-N. A source whose question is not found has none.
  // asked is the question itself.
  function answered(run, data, before, open) {
    const questions = stored(run.context);
    const out = new Map();
    const order = open ? pairingOrder(before, open) : data.sources;
    for (const [source, { question, option, note }] of questionsOf(order, questions)) {
      const asked = questions.find((one) => one.id === question);
      out.set(source, { id: question, item: asked.about?.item, option, note, asked });
    }
    return out;
  }

  function points(run, data, before, open) {
    run.did('points');
    const asks = answered(run, data, before, open);
    // beside returns the note that the person wrote beside the option of an answer source.
    const beside = (source) => (asks.get(source.id) || {}).note;
    const byId = new Map(data.sources.map((source) => [source.id, source]));
    const fresh = data.points.slice(before.points.length);
    const items = fresh.some((point) => point.output === 'acceptance-criteria' && point.item)
      ? criterionItems.read(run.context, 'main') : null;
    const asked = new Set();
    const old = new Set(stored(run.context).map((question) => question.id));
    data.points.forEach((point, place) => {
      const which = `point ${point.id}`;
      if (point.id !== `p${place + 1}`) {
        run.find(`Set the id of point ${place + 1} of ${FILE} to p${place + 1}.\nIt is ` +
          `${point.id}.`);
      }
      const source = byId.get(point.source);
      if (!source) {
        run.find(`Set the source of ${which} to the id of a source of ${FILE}.\nNone has the id ` +
          `${point.source}.`);
      } else if (!point.quote.trim() || ![source.text, beside(source)].some((text) =>
        text !== undefined && text.includes(point.quote))) {
        const note = beside(source) !== undefined;
        run.find(`Quote ${which} word for word from the text of its source` +
          `${note ? ' or the note of its answer' : ''}.\nThe text of ${source.id}` +
          `${note ? ' and the note beside its option do' : ' does'} not contain the quote.`);
      }
      members(run, point, which, source, place >= before.points.length, data.points);
      if (point.question !== undefined) {
        if (asked.has(point.question)) run.find(`Give ${which} a question of no other point.`);
        asked.add(point.question);
      }
      if (point.reply !== undefined && sentences(point.reply) > MAX_SENTENCES) {
        run.find(`Cut the reply of ${which} to ${MAX_SENTENCES} sentences.\nIt has ` +
          `${sentences(point.reply)}.`);
      }
      if (place < before.points.length) return;
      if (point.question !== undefined && old.has(point.question)) {
        run.find(`Set the question of ${which} to an id that no question has.\n` +
          `The newest questions have ${point.question}.`);
      }
      // An answer approves a change of the criterion that its question is about, and of no
      // other: a member decides a change of another criterion in a question about it.
      const ask = asks.get(point.source);
      if (point.sort === 'criterion-change' && point.output === 'acceptance-criteria' &&
        point.item && ask && ask.item !== point.item) {
        run.find(`Set the sort of ${which} to question, about ${point.item}.\nIts source is ` +
          `the answer to ${ask.id}, which is not about ${point.item}, so a member decides ` +
          `that change in a question about ${point.item}.`);
      }
      if (items && point.output === 'acceptance-criteria' && point.item &&
        !items.has(point.item) && !(point.sort === 'fix' && point.criterion === 'add')) {
        run.find(`Set the item of ${which} to a criterion that the criteria have.\nThey have ` +
          `no ${point.item}.`);
      }
      if (run.context.mode === 'push' && point.reply === undefined) {
        run.find(`Add the reply of ${which}: what the run does with it, in 1 to 3 sentences.`);
      }
    });
    picks(run, data, before, asks);
    questions(run, data, old);
  }

  // picks finds each new source of an answer in which the member picked an option of picksOf
  // with no point of the sort that the pick needs: for a criterion-change, on the criterion of
  // the question, or, for a pick of add, one of the acceptance criteria with no item, which
  // adds the criterion. A pick of add counts only on a question with no item, and any other
  // pick only on one with an item. A pick of "Make it met another way" keeps that criterion as
  // approved, so a criterion-change of the source on it needs a quote from the note beside
  // the option, in which the member asks for the change. So does a criterion-change with no
  // item after a pick of "Undo the screen change", which adds no criterion. On the fast track,
  // a criterion-change pick, in an answer to a question that Standard asked before a switch
  // back, needs an OUTSIDE_SORT point of the source in its place: the fast track changes no
  // criteria, as members finds. The second option of a record of a change whose answer
  // restores the approved words of a criterion, as restoreOf of lib/amended.cjs reads it,
  // needs a criterion-change on that criterion in place of the fix; when the store cannot
  // tell, as in a push, either of the two points passes. On the Fast track that pick needs
  // the fix, as the second option of any record does. The second option of a record of a
  // change of a demo scenario, whose about is that scenario, needs a criterion-change of
  // demo-scenarios on that scenario in place of the fix: no developer writes a scenario, so
  // this run writes it again from its criteria, in the group of the answer.
  function picks(run, data, before, asks) {
    let fast;
    let all = null;
    for (const source of data.sources.slice(before.sources.length)) {
      const ask = asks.get(source.id);
      if (ask && !all) all = picksOf(run.context);
      let pick = ask && all.find((one) => one.title.test(ask.option));
      // On the Fast track, which changes no criteria, the undo stays a fix: a person's
      // decision is never outside, and implement-fast-track builds it.
      const found = pick && pick.any ? lib.restoreOf(run.context, ask.asked) : null;
      if (found && fast === undefined) fast = runTrack(run.context) === lib.TRACK_LISTS.track;
      const restore = found && !fast ? found : null;
      if (restore && !restore.unknown) pick = { title: pick.title, sort: 'criterion-change' };
      const about = pick && pick.any && !found && lib.isObject(ask.asked.about)
        ? ask.asked.about : {};
      const scene = about.type === SCENES && typeof about.item === 'string';
      if (scene && fast === undefined) fast = runTrack(run.context) === lib.TRACK_LISTS.track;
      if (scene && !fast) pick = { title: pick.title, sort: 'criterion-change', output: SCENES };
      if (!pick || (!pick.any &&
        (pick.add ? ask.item !== undefined : typeof ask.item !== 'string'))) continue;
      const fresh = data.points.slice(before.points.length)
        .filter((point) => point.source === source.id);
      if (pick.sort === 'criterion-change') {
        if (fast === undefined) fast = runTrack(run.context) === lib.TRACK_LISTS.track;
        if (fast) {
          if (!fresh.some((point) => point.sort === lib.OUTSIDE_SORT)) {
            run.find(`Add an outside point for ${source.id}.\nThe member picked ` +
              `${pick.title.exec(ask.option)[0]} in ${ask.id}. The run is on the Fast track, ` +
              'which changes no criteria: such a change is outside.');
          }
          continue;
        }
      }
      // needs returns whether point is the point of the pick: a fix, a change that adds a
      // criterion, or a change on the criterion of the question.
      const needs = (point) => {
        if (restore && point.sort === 'criterion-change') return point.item === ask.item;
        if (point.sort !== pick.sort) return false;
        if (pick.sort === 'fix') return true;
        if (pick.add) return point.output === 'acceptance-criteria' && point.item === undefined;
        return point.item === ask.item && (!pick.output || point.output === pick.output);
      };
      const picked = `The member picked ${pick.title.exec(ask.option)[0]} in ${ask.id}.`;
      if (!fresh.some(needs)) {
        let what = '';
        if (pick.sort !== 'fix') {
          what = pick.add ? ' of acceptance-criteria with no item' : ` on ${ask.item}`;
        }
        run.find(`Add a ${pick.sort} point${what} for ${source.id}.\n${picked}`);
      }
      if (pick.add && pick.sort !== 'fix') beyond(run, fresh, needs, picked);
      if (pick.sort !== 'fix' || pick.any) continue;
      // A fix keeps the criteria: the criterion of the question as approved, or, for a pick of
      // add, the criteria with no new one.
      const keeps = pick.add ? 'adds no criterion' : `keeps ${ask.item} as approved`;
      for (const point of fresh) {
        if (point.sort === 'criterion-change' && point.output === 'acceptance-criteria' &&
          point.item === ask.item && !(ask.note !== undefined && ask.note.includes(point.quote))) {
          run.find(`Remove point ${point.id}, or quote the change from the note beside the ` +
            `option.\nThe member picked ${pick.title.exec(ask.option)[0]} in ${ask.id}, which ` +
            `${keeps}.`);
        }
      }
    }
  }

  // beyond finds each criterion-change of fresh, the new points of the source of a pick that
  // adds a criterion, beyond the first that needs returns: a second one that adds a criterion,
  // and one that adds a demo scenario, with no item, since the run adds the scenario of the
  // new criterion after the version of the criteria. A change on a criterion that exists is a
  // question, as points finds, and a change on a scenario that exists, which the member asks
  // for in the note, is sorted as any other point.
  function beyond(run, fresh, needs, picked) {
    const changes = fresh.filter((point) => point.sort === 'criterion-change');
    const first = changes.find(needs);
    for (const point of changes) {
      if (point === first) continue;
      if (point.output === 'demo-scenarios' && point.item === undefined) {
        run.find(`Remove point ${point.id}: the run adds the scenario of the new criterion after ` +
          `its version.\n${picked}`);
      } else if (needs(point)) {
        run.find(`Remove point ${point.id}: the pick adds one criterion, which point ${first.id} ` +
          `adds.\n${picked}`);
      }
    }
  }

  // questions finds, in a check, each point whose question the draft questions.json lacks, and
  // runs the rule of the question of a point on each draft question of a point that old, the
  // ids of the newest questions, lacks, whatever its about. The questions check runs that rule
  // only for an about of the type feedback or acceptance-criteria.
  function questions(run, data, old) {
    const { context } = run;
    if (context.mode !== 'check' ||
      !fs.existsSync(path.join(context.root, 'questions.json'))) return;
    run.did('questions of points');
    const drafts = new Map(context.questions().map((question) => [question.id, question]));
    for (const point of data.points) {
      if (point.question === undefined) continue;
      const question = drafts.get(point.question);
      if (!question) {
        run.find(`Add the question ${point.question} of point ${point.id} to questions.json.`);
      } else if (point.sort === 'question' && typeof point.quote === 'string' &&
        !old.has(point.question)) {
        // The schema allows only an id of the form q<N>.
        for (const text of pointQuestion(question, point.question, point)) run.find(text);
      }
    }
  }

  function feedback(run, files) {
    const data = jsonFile(run, 'feedback', FILE, files.get(FILE));
    if (!data) return;
    const before = storedFeedback(run.context);
    kept(run, data, before);
    const open = sources(run, data, before);
    points(run, data, before, open);
  }

  // items is the reader of the ids of the points, which the questions check of core reads for
  // an about of the type feedback.
  const items = {
    type: 'feedback',
    form: POINT_ID,
    example: 'p3',
    read(context, name) {
      const data = name === 'main' ? readableFeedback(context) : null;
      return data ? new Set(data.points.map((point) => point.id)) : null;
    },
  };

  // leftOutRule is the rule of the list "Left out:" of the triager's report, which the report
  // check runs with root, the artifact folder. A new source is a source of the draft
  // feedback.json that the newest version lacks. Each new source that no point cites is an
  // item, and each item is such a source:
  // sorting-feedback (SKILL.md:51-53: "gets no point: list it under"). The id of an item is
  // the source id at its start, as SOURCE_ID reads it, with no backtick and no asterisk, so
  // that "gd_2 (a thank-you): ..." and "**gd_2**: ..." are gd_2. An item with no source id at
  // its start has its text before the first colon, cut to 32 characters, as its id. Whether
  // a source asks for nothing stays with the triager. The rule checks nothing without root,
  // the list or the draft, or when it cannot read the draft or the newest version.
  // SOURCE_ID is the pattern of source_id of feedback.schema.json, at the start of a text.
  const SOURCE_ID = /^(?:(?:gd|es|an|rc)_[0-9a-z]{1,32}|cm_[0-9a-f]{16})/;
  const itemId = (item) => {
    const text = item.replace(/[`*]/g, '').trim();
    const found = SOURCE_ID.exec(text);
    return found ? found[0] : lib.brief(text.split(':')[0].trim(), 32);
  };
  const leftOutRule = {
    agent: 'feedback-triager',
    heading: 'Left out:',
    check(items, root) {
      if (!root || items === null || !lib.lexists(path.join(root, FILE))) return [];
      let data;
      let before;
      try {
        const context = new lib.Context(root, 'check', null);
        data = readableFeedback(context);
        before = storedFeedback(context);
      } catch (error) {
        if (error instanceof lib.Missing || error.code) return [];
        throw error;
      }
      if (!data) return [];
      const stored = new Set(before.sources.map((source) => source.id));
      const fresh = new Set(data.sources.map((source) => source.id)
        .filter((id) => !stored.has(id)));
      const cites = new Map();
      for (const point of data.points) {
        if (!cites.has(point.source)) cites.set(point.source, point.id);
      }
      const named = items.filter((item) => !/^none\b/.test(item)).map(itemId);
      const findings = [];
      for (const id of fresh) {
        if (!cites.has(id) && !named.includes(id)) {
          findings.push(`Add source ${id} to "Left out:", with why it has no point.\n${FILE} ` +
            `has the new source ${id}, and no point cites it.`);
        }
      }
      for (const id of new Set(named)) {
        if (!fresh.has(id)) {
          findings.push(`Remove ${id} from "Left out:": it is no new source of ${FILE}.\n` +
            '"Left out:" lists only the new sources that no point cites.');
        } else if (cites.has(id)) {
          findings.push(`Remove ${id} from "Left out:": point ${cites.get(id)} cites it.\n` +
            '"Left out:" lists only the new sources that no point cites.');
        }
      }
      return findings;
    },
  };

  return {
    items,
    leftOutRule,
    type: {
      type: 'feedback',
      main: FILE,
      words: 'feedback',
      reviewer: null,
      // The type's size_limit in process.yaml, so that a draft and a push agree.
      get maxBytes() { return sizeLimit('feedback', lib); },
      // Its check reads the version that Context.history reads, which end --offline needs.
      history: true,
      check: feedback,
      // Its sources and quotes are a person's words, and each reply is written to that person
      // by design, so replyCheck of core skips the type.
      replies: true,
    },
  };
};
