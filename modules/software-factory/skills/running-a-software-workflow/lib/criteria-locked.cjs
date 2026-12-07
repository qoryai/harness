// Whether the acceptance criteria of the work item are locked in its stage: then a run may
// change only the criteria that a member ticked under a note or answered a question about
// (lib/criteria-limit.cjs). This file is the one place that decides it, from the work item's
// `stage` object as Qory Apiary sends it, with `criteria_locked` (decision 1192). Nothing
// derives it from the process template.
'use strict';

// criteriaLocked returns { locked } or { problem } for text, the work item's `stage` object as
// read, or undefined when none was read. Only `"criteria_locked": true` turns the limit on.
// With no text, or `false`, the limit is off and every check works as before 1192. A text
// that is no JSON object, or whose `criteria_locked` is missing or not a boolean, is a
// problem: Qory Apiary sends the member in every stage, so the check cannot tell whether the
// criteria may change.
function criteriaLocked(text) {
  if (text === undefined) return { locked: false };
  let stage;
  try {
    stage = JSON.parse(text);
  } catch {
    stage = null;
  }
  if (stage === null || typeof stage !== 'object' || Array.isArray(stage)) {
    return { problem: 'it is no JSON object' };
  }
  if (typeof stage.criteria_locked !== 'boolean') {
    return { problem: 'it has no criteria_locked of true or false' };
  }
  return { locked: stage.criteria_locked };
}

module.exports = { criteriaLocked };
