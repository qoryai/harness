// The environment of a runtime hook. Each adapter, such as tool-guard-claude.cjs, calls load
// first, so that the hook and every program that it starts read the session's environment as
// Forager wrote it when the session started, never a variable that the agent set later.
//
// The hook lies at <home>/hooks/, where <home> is the composed harness. In a run,
// <home>/inputs.json has qory.session_env, the path of Forager's file of the session's
// environment: one JSON object of names and values. With no inputs.json, or no
// qory.session_env in it, the hook runs as outside a run, with an empty environment. An
// inputs.json or a file of the session's environment that cannot be read stops the hook.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

// load sets process.env to the values of the session's environment file, then the values of
// extra, then QORY_HARNESS_HOME to <home>, which it takes from script, the hook's path.
function load(extra = {}, script = process.argv[1]) {
  const home = path.resolve(path.dirname(script), '..');
  let file = '';
  try {
    const qory = JSON.parse(fs.readFileSync(path.join(home, 'inputs.json'), 'utf8')).qory;
    if (qory && typeof qory.session_env === 'string') file = qory.session_env;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const values = file ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  for (const name of Object.keys(process.env)) delete process.env[name];
  Object.assign(process.env, values, extra, { QORY_HARNESS_HOME: home });
}

module.exports = { load };
