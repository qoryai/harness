// The limit on a change of the acceptance criteria in a stage where they are locked (decision
// 1141): the push check of acceptance-criteria lets a version change only the criteria that a
// member ticked under a note, or answered a question about. lib/criteria-locked.cjs decides
// whether the stage is locked, from stage.json, which qory writes beside notes.json in the
// working folder of the push check. With no stage.json, the check works as before.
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

  // stageText returns { text } of stage.json in the working folder of a push check, with text
  // undefined when there is no such file, or { why }. Only a push check reads it: qory writes
  // the file there, and a run cannot write into that folder.
  function stageText(context) {
    if (context.mode !== 'push' || !context.workingFolder) return { text: undefined };
    const file = path.join(context.workingFolder, 'stage.json');
    try {
      if (fs.statSync(file).size > STAGE_BYTES) return { why: 'stage.json is over 64 KiB' };
      return { text: fs.readFileSync(file, 'utf8') };
    } catch (error) {
      if (error.code === 'ENOENT') return { text: undefined };
      return { why: `stage.json cannot be read: ${error.code || error.message}` };
    }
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
  // later round, while a tick belongs to one round; replace it when an answer has a round.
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

  // criteriaLimit finds each problem of the limit for text, the pushed acceptance-criteria.json.
  // With no stage.json, or a stage whose criteria are not locked, it does nothing.
  function criteriaLimit(run, text) {
    const { context } = run;
    const read = stageText(context);
    const gate = read.why === undefined ? criteriaLocked(read.text) : { problem: read.why };
    if (gate.problem !== undefined) {
      run.find('Push again; if it fails again, tell the person who runs Qory.\nThe check could ' +
        `not read the work item's stage (${gate.problem}), so it cannot tell whether the ` +
        'criteria may change.');
      return;
    }
    if (!gate.locked) return;
    run.did('ticked criteria');
    const newest = context.history('acceptance-criteria', 'acceptance-criteria.json');
    if (!newest) return;
    const before = lib.criterionHashes(newest.text.replace(/\r\n?/g, '\n'));
    const changed = lib.changedIds(before, lib.criterionHashes(text.replace(/\r\n?/g, '\n')));
    if (!changed.length) return;
    const notes = lib.workItemNotes(context);
    if (notes.why !== undefined) {
      run.find(`Push again.\nThe check could not read the work item's notes ` +
        `(${lib.plainLine(notes.why).replace(/\.+$/, '')}), so it cannot tell which criteria a ` +
        'member ticked.');
      return;
    }
    const ticked = ticksOf(notes.notes);
    let open = changed.filter((id) => !ticked.has(id));
    if (!open.length) return;
    if (lib.countedOf(context, 'questions').length &&
      context.newest('questions', 'questions.json') === null) {
      run.find('Push again.\nThe check could not read the questions, so it cannot tell which ' +
        'criteria a member answered.');
      return;
    }
    const answers = lib.criteriaAnswered(context, approvedSince(context));
    open = open.filter((id) => !answers.has(id));
    if (!open.length) return;
    run.find(`Ask a member to tick ${listed(open)} under a request for changes for the next ` +
      `run.\nThis version changes ${listed(open, true)}. In this stage a run changes only the ` +
      'acceptance criteria that a member ticked under a note or answered a question about, so ' +
      'leave the others as they are.');
  }

  return { criteriaLimit };
};
