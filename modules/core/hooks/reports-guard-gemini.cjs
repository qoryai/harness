// The guard of .reports/*.json for Gemini CLI, run by the BeforeTool hook of
// settings/gemini/settings.json; see reports-guard.cjs. Gemini CLI reads JSON on stdout:
// decision "deny" stops the tool call and sends reason to the model as the tool's error.
// With no decision, the call runs.
'use strict';

const failed = require('./hook-env.cjs').load();
// The hook runs as outside a run; stderr shows why.
if (failed) process.stderr.write(`${failed.stack || failed}\n`);
const { readGuardInput, safeDecide } = require('./reports-guard.cjs');

const KINDS = { write_file: 'write', replace: 'write', run_shell_command: 'shell' };

const { input, reason: unreadable } = readGuardInput();
const reason = unreadable || safeDecide({ kind: KINDS[input.tool_name], args: input.tool_input });
process.stdout.write(`${JSON.stringify(reason ? { decision: 'deny', reason } : {})}\n`);
