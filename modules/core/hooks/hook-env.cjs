// The environment of a runtime hook. Each entry file, such as tool-guard-claude.cjs, calls load
// first, so that the hook and every program that it starts read the session's environment as
// Forager wrote it when the session started, never a variable that the agent set later.
//
// The hook lies at <home>/hooks/, where <home> is the composed harness. A hook runs in a run
// when <home>/inputs.json and the file that its qory.session_env names both load: Forager's
// file of the session's environment, one JSON object of names and values. Else the hook runs
// as outside a run, with an empty environment. An inputs.json or a file of the session's
// environment that is no JSON is an error, which load returns for the entry file to report.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

// read returns the text of file, or null when it cannot be read.
function read(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

// load sets process.env to the values of the session's environment file, then the values of
// extra, then QORY_HARNESS_HOME to <home>, which it takes from script, the hook's path. It
// returns null, or the error of a file that is no JSON, with an empty environment and extra.
function load(extra = {}, script = process.argv[1]) {
  const home = path.resolve(path.dirname(script), '..');
  let values = {};
  let failed = null;
  try {
    const inputs = read(path.join(home, 'inputs.json'));
    const qory = inputs === null ? null : JSON.parse(inputs).qory;
    const file = qory && typeof qory.session_env === 'string' && qory.session_env;
    const text = file ? read(file) : null;
    if (text !== null) values = JSON.parse(text);
  } catch (error) {
    failed = error;
  }
  for (const name of Object.keys(process.env)) delete process.env[name];
  Object.assign(process.env, failed ? {} : values, extra, { QORY_HARNESS_HOME: home });
  return failed;
}

module.exports = { load };
