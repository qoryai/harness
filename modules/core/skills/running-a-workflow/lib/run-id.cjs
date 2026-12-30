// The run that a session is in, and its session: qory.run_id and qory.session of inputs.json in
// the harness home.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { Missing, isObject, jsonKind, walled } = require('./base.cjs');
const { pluginHome } = require('./plugin.cjs');

// The file that qory writes in the harness home of a run.
const INPUTS = 'inputs.json';
// The most bytes of INPUTS that runId reads: the limit of readQory in another module, which
// reads the same file.
const MAX_INPUTS = 16 * 1024 * 1024;

// runId returns qory.run_id of inputs.json in the harness home of io.plugin, as pluginHome
// finds it, or null when the home has no inputs.json: only then does the session run outside
// a run. With no home it throws Missing: a checks.cjs in no home is no proof of a session
// outside a run. The tool guard sets io.homeless to 'outside': a hook in no home binds
// nothing, so it reads the lock as outside a run. An inputs.json that is a link, no regular
// file, larger than MAX_INPUTS, no JSON object, or has no qory.run_id of at least one
// character throws Missing too, because qory writes run_id whenever it writes the file. verb
// is the command that the lines name. QORY_RUN_ID counts for nothing: an agent can set it on
// its command. Each Missing has fault, home or inputs, so that a caller with lines of another
// form, such as the tool guard, can write the fix in that form; more of an inputs fault is
// its cause. When the home has the file and a skill adds a reader of inputs.json to the
// registry of io (inputs), its fix and cause for a file that it cannot read come first, so
// that every verb has one line for that file; the reasons below are for a file that it reads.
function runId(io, verb) {
  const qory = runQory(io, verb);
  return qory === null ? null : qory.run_id;
}

// runQory returns the member qory of inputs.json in the harness home of io.plugin, or null,
// as runInputs reads the file.
function runQory(io, verb) {
  const inputs = runInputs(io, verb);
  return inputs === null ? null : inputs.qory;
}

// runInputs returns the object in inputs.json in the harness home of io.plugin, or null, as
// runId reads the file and with the same Missing.
function runInputs(io, verb) {
  const home = io && io.plugin ? pluginHome(io.plugin) : null;
  if (home === null) {
    if (io && io.homeless === 'outside') return null;
    throw Object.assign(new Missing(`Run ${verb} in a session that qory launched: this ` +
      'checks.cjs is in no harness home.'), { fault: 'home' });
  }
  const fault = (why) => Object.assign(new Missing('Restore $QORY_HARNESS_HOME/inputs.json as ' +
    `qory wrote it, then ${verb} again.`, [`${why}, so the start of the run is unknown.`]),
  { fault: 'inputs' });
  const file = path.join(home, INPUTS);
  let stat;
  try {
    stat = fs.lstatSync(file);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    stat = null;
  }
  // Only a home with the file loads the registry: a verb outside a run reads none.
  const reader = typeof io.registry === 'function' ? io.registry().inputs : null;
  const lines = typeof reader === 'function' ? reader(io) : null;
  if (lines) throw Object.assign(new Missing(lines[0], lines.slice(1)), { fault: 'inputs' });
  if (stat === null) throw fault(`${INPUTS} cannot be read`);
  if (stat.isSymbolicLink()) throw fault(`${INPUTS} is a link`);
  if (!stat.isFile()) throw fault(`${INPUTS} is no regular file`);
  if (stat.size > MAX_INPUTS) throw fault(`${INPUTS} has more than ${MAX_INPUTS} bytes`);
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw fault(`${INPUTS} ${error instanceof SyntaxError ? 'is no valid JSON'
      : 'cannot be read'}`);
  }
  if (jsonKind(data) !== 'an object') throw fault(`${INPUTS} is no JSON object`);
  const { qory } = data;
  if (qory === undefined) throw fault(`${INPUTS} has no member qory, which qory writes`);
  if (jsonKind(qory) !== 'an object') {
    throw fault(`qory in ${INPUTS} is ${jsonKind(qory)}, not a map`);
  }
  if (typeof qory.run_id !== 'string' || qory.run_id === '') {
    throw fault(`${INPUTS} has no member qory.run_id, which qory writes`);
  }
  return data;
}

// memberRun returns the member qory of inputs.json in the harness home of one.plugin when it has
// qory.session, which qory writes only for a session on the computer of a member, whose shell has
// no variable of the run, else null. Inside the wall it is always null: an agent of a machine can
// run a copy of the harness whose inputs.json it wrote. A file that cannot be read gives null too:
// each verb that needs the file has its own line for it. one is as for inRun.
function memberRun(one) {
  if ((one.walled || walled)()) return null;
  let qory;
  try {
    qory = runQory({ plugin: one.plugin, homeless: 'outside' }, 'the call');
  } catch (error) {
    if (!(error instanceof Missing)) throw error;
    return null;
  }
  return qory !== null && qory.session !== undefined ? qory : null;
}

// inRun reports whether a call is in a run whose work item the checks read: inside the wall of a
// run, as one.walled or walled of lib/base.cjs reports it, or in a session on the computer of a
// member, which has no wall (memberRun). Any other run with no wall may have no work item, so it
// counts as none. one is the io of a verb or the Context of a check.
function inRun(one) {
  return (one.walled || walled)() || memberRun(one) !== null;
}

// sessionEnv returns the env of io with QORY_RUN_ID and QORY_SESSION set to qory.run_id and
// qory.session of memberRun, or env as it is without it.
function sessionEnv(io) {
  const qory = memberRun(io);
  return qory === null ? io.env
    : { ...io.env, QORY_RUN_ID: qory.run_id, QORY_SESSION: String(qory.session) };
}

// reviewReports returns the folder of the reports of a review session,
// qory.review_session.reports of qory, the member qory of an inputs.json, or null in any other
// session, and when that is no absolute path.
function reviewReports(qory) {
  const reports = isObject(qory) && isObject(qory.review_session)
    ? qory.review_session.reports : null;
  return typeof reports === 'string' && path.isAbsolute(reports) ? reports : null;
}

// reviewPoints returns the folder of points.json of a review session, or null in any other
// session: session/ in reviewReports of qory. The main agent writes only the reports folder,
// and qory reads each .json file at its top as the report of a reviewer.
function reviewPoints(qory) {
  const reports = reviewReports(qory);
  return reports === null ? null : path.join(reports, 'session');
}

module.exports = {
  inRun, memberRun, reviewPoints, reviewReports, runId, runInputs, runQory, sessionEnv,
};
