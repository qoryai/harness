// What started a session, as qory writes it to the members process, trigger and started_by
// of qory in inputs.json: those of the run documents, or of the next-session answer that
// starts the session (qory docs/run.md, the member qory of inputs.json). Their shapes are
// those of process, trigger and started_by in the run documents of the integrations contract
// (contracts/run/v1/documents.schema.json):
// - process, {"id": "pr_…", "stage": "st_…"}: the process and the stage that the run is for.
// - trigger, a word in snake_case of at most 64 characters, such as take_in, event, feedback,
//   process or member. The set is open: a value that the contract does not list counts.
// - started_by, {"event": "<event kind>", "run": "<UUID>", "process": "pr_…"}, each member
//   optional, and present only with trigger. With trigger event it has event; with trigger
//   process it has run and process. run and process come together.
// Each member is absent when the run documents have none, as with an older qory or a run that
// a person starts: an absent member is no fault. No workflow acts on the three yet.
'use strict';

// A process id and a stage id: pr_ or st_ and 10 characters of 0-9 and a-z but i, l, o and u.
const PROCESS_ID = /^pr_[0-9a-hjkmnp-tv-z]{10}$/;
const STAGE_ID = /^st_[0-9a-hjkmnp-tv-z]{10}$/;
// A trigger: lower-case words of letters and digits that single underscores join, the first
// starting with a letter.
const TRIGGER = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;
const MAX_TRIGGER = 64;
// An event kind, such as change.checks_failed: groups that single dots join, each starting
// with a lower-case letter, at most 64 characters in all.
const EVENT_KIND = /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)*$/;
const MAX_EVENT_KIND = 64;
// A run id: a UUID in the canonical lower-case form.
const RUN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const isMap = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value, shape, max = Infinity) => typeof value === 'string' &&
  value.length <= max && shape.test(value);

// startProblem returns the cause of a member process, trigger or started_by of qory, the
// member qory of inputs.json, whose shape is not the contract's, or null when each is absent
// or has that shape.
function startProblem(qory) {
  const { process, trigger, started_by: by } = qory;
  if (process !== undefined && !(isMap(process) && isText(process.id, PROCESS_ID) &&
    isText(process.stage, STAGE_ID))) {
    return 'qory.process in inputs.json has no id of pr_ and 10 characters and no stage of ' +
      'st_ and 10 characters';
  }
  if (trigger !== undefined && !isText(trigger, TRIGGER, MAX_TRIGGER)) {
    return 'qory.trigger in inputs.json is no word in snake_case of at most 64 characters';
  }
  if (by === undefined) {
    if (trigger === 'event' || trigger === 'process') {
      return `qory.trigger in inputs.json is ${trigger}, and qory has no started_by`;
    }
    return null;
  }
  if (!isMap(by)) return 'qory.started_by in inputs.json is no map';
  if (trigger === undefined) return 'qory.started_by in inputs.json has no qory.trigger';
  if (by.event !== undefined && !isText(by.event, EVENT_KIND, MAX_EVENT_KIND)) {
    return 'qory.started_by.event in inputs.json is no event kind, such as change.conflicted';
  }
  if (by.run !== undefined && !isText(by.run, RUN_ID)) {
    return 'qory.started_by.run in inputs.json is no UUID in lower case';
  }
  if (by.process !== undefined && !isText(by.process, PROCESS_ID)) {
    return 'qory.started_by.process in inputs.json is no process id of pr_ and 10 characters';
  }
  if ((by.run === undefined) !== (by.process === undefined)) {
    return 'qory.started_by in inputs.json has one of run and process without the other';
  }
  if (trigger === 'event' && by.event === undefined) {
    return 'qory.trigger in inputs.json is event, and qory.started_by has no event';
  }
  if (trigger === 'process' && by.run === undefined) {
    return 'qory.trigger in inputs.json is process, and qory.started_by has no run and process';
  }
  return null;
}

module.exports = { startProblem };
