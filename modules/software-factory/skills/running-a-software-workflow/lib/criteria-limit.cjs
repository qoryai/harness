// The limit on a change of the acceptance criteria in a stage where they are locked (decision
// 1141): the check of acceptance-criteria lets a version change only the criteria that a
// member ticked under a note, or answered a question about. lib/criteria-locked.cjs decides
// whether the stage is locked, from the work item's stage: in a push check, stage.json, which
// qory writes beside notes.json in its working folder; in a check inside the wall of a run,
// `stage` of `qory work-item show`, which the check reads with the notes. With no stage, the
// check works as before. A check outside a run, and end --offline, read no stage.
//
// The rule, for the pushed version against N, the newest stored version, which the push store
// has: each live criterion of N whose text or check the version changes, or that the version
// removes, needs a tick or an answer. A criterion that the version adds is no change. Ticks
// are the union of `criteria` of every note of notes.json that has the member: Qory Apiary
// sends it on a request for changes, a move and an escalation, and `[]` once a run of the
// stage ended with a result (docs/contract/run-api.md of Qory Apiary, "GET work-item"). So the
// ticks belong to the round, and each push is checked against the version before it: N is
// the approved version, a version that a person stored, or one that passed this check at its
// push. Any other note, an answer or a Run another round comment (`rc_`), opens nothing: a
// review comment names no criterion. An answered question opens the criterion of its about,
// when the answer is later than the newest approval of the approved criteria.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { CRITERION_ID } = require('./criterion.cjs');
const { criteriaLocked } = require('./criteria-locked.cjs');

module.exports = (lib) => {
  // The most bytes of stage.json that the check reads.
  const STAGE_BYTES = 64 * 1024;

  // workItem returns what the check reads of the work item: { text, notes }, with text the
  // stage as JSON, undefined for none, and notes the list of notes, or undefined when the check
  // reads them later from notes.json; or { why }, a clause in a member's words. A push check
  // reads stage.json in its working folder: qory writes the file there, and a run cannot write
  // into that folder. A check inside the wall of a run reads `qory work-item show`, which has
  // both. No other check reads a stage.
  function workItem(context) {
    if (context.mode === 'push') {
      if (!context.workingFolder) return { text: undefined };
      const file = path.join(context.workingFolder, 'stage.json');
      try {
        if (fs.statSync(file).size > STAGE_BYTES) {
          return { why: 'the stage that Qory Apiary sent is too large to read' };
        }
        return { text: fs.readFileSync(file, 'utf8') };
      } catch (error) {
        if (error.code === 'ENOENT') return { text: undefined };
        return { why: 'the stage that Qory Apiary sent cannot be read' };
      }
    }
    if (context.mode !== 'check' || context.offline || !(context.walled || lib.walled)()) {
      return { text: undefined };
    }
    const { item } = lib.workItemShow(lib.qoryPath(), process.env, context.spawn);
    if (!lib.isObject(item)) return { why: 'Qory could not fetch the work item from Qory Apiary' };
    const stage = item.stage === undefined || item.stage === null ? undefined
      : JSON.stringify(item.stage);
    return { text: stage, notes: Array.isArray(item.notes) ? item.notes : null };
  }

  // ticksOf returns the ids in `criteria` of the notes: a value that is no list, and an entry
  // that is no criterion id, opens nothing.
  function ticksOf(notes) {
    const ids = new Set();
    for (const note of notes) {
      if (!lib.isObject(note) || !Array.isArray(note.criteria)) continue;
      for (const id of note.criteria) {
        if (typeof id === 'string' && CRITERION_ID.test(id)) ids.add(id);
      }
    }
    return ids;
  }

  // approvedSince returns the time in milliseconds of the newest approval of the approved
  // criteria version: -Infinity with no approved version, and Infinity for an approval with
  // no time that parses, so that then no answer opens a criterion.
  // shortcut: an answer opens its criterion for every push until the next approval, also in a
  // later round, because a question records when it was answered but not in which round, while
  // a tick belongs to one round; replace it when an answer has a round.
  function approvedSince(context) {
    const number = lib.approvedNumber(context, 'acceptance-criteria');
    if (number === null) return -Infinity;
    const entry = lib.versionsOf(context.index, 'acceptance-criteria')
      .find((one) => one.number === number);
    const times = (Array.isArray(entry.approvals) ? entry.approvals : [])
      .filter(lib.isObject).map((one) => lib.timeOf(one.at)).filter((time) => !Number.isNaN(time));
    return times.length ? Math.max(...times) : Infinity;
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
  // Each finding starts with the step for the mode: push again, or check again.
  function criteriaLimit(run, text) {
    const { context } = run;
    const again = context.mode === 'push' ? 'Push again' : 'Check again';
    const read = workItem(context);
    const gate = read.why === undefined ? criteriaLocked(read.text) : { problem: read.why };
    if (gate.problem !== undefined) {
      run.find(`${again}; if it fails again, tell the person who runs Qory.
` +
        `${gate.problem[0].toUpperCase()}${gate.problem.slice(1)}, so the check cannot tell ` +
        'whether a run may change the acceptance criteria.');
      return;
    }
    if (!gate.locked) return;
    run.did('ticked criteria');
    const newest = context.history('acceptance-criteria', 'acceptance-criteria.json');
    if (!newest) return;
    const before = lib.criterionHashes(newest.text.replace(/\r\n?/g, '\n'));
    const changed = lib.changedIds(before, lib.criterionHashes(text.replace(/\r\n?/g, '\n')));
    if (!changed.length) return;
    const notes = read.notes !== undefined ? { notes: read.notes } : lib.workItemNotes(context);
    if (notes.why !== undefined || !Array.isArray(notes.notes)) {
      run.find(`${again}.\nThe check could not read the notes on the work item, so it cannot ` +
        'tell which criteria a member ticked.');
      return;
    }
    const ticked = ticksOf(notes.notes);
    let open = changed.filter((id) => !ticked.has(id));
    if (!open.length) return;
    if (lib.countedOf(context, 'questions').length &&
      context.newest('questions', 'questions.json') === null) {
      run.find(`${again}.\nThe check could not read the questions, so it cannot tell which ` +
        'criteria a member answered.');
      return;
    }
    const answers = lib.criteriaAnswered(context, approvedSince(context));
    open = open.filter((id) => !answers.has(id));
    if (!open.length) return;
    const them = open.length === 1 ? 'it' : 'them';
    run.find(`Leave ${listed(open)} as version ${newest.number} has ${them}, or ask a member to ` +
      `tick ${them}.\nIn this stage a run changes only the acceptance criteria that a member ` +
      'ticked under a request for changes, or answered a question about. A criterion that a ' +
      `member ticks now opens in the next run.${open.length > 3
        ? ` This version changes ${listed(open, true)}.` : ''}`);
  }

  return { criteriaLimit };
};
