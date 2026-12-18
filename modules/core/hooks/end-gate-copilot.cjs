// The end check for Copilot CLI, run by the agentStop hook of
// settings/copilot/hooks.json. Copilot CLI reads JSON on stdout: decision "block" starts
// another turn with reason as the prompt. With no decision, the turn ends. Exit status 2 is
// only a warning in Copilot CLI, so the entry file always exits 0. When the check itself fails,
// the entry file prints the text on stderr and lets the turn end.
'use strict';

const failed = require('./hook-env.cjs').load();
// The hook runs as outside a run; stderr shows why.
if (failed) process.stderr.write(`${failed.stack || failed}\n`);
const { readInput, check } = require('./end-gate.cjs');

const input = readInput();
const result = check({ cwd: typeof input.cwd === 'string' ? input.cwd : undefined });
if (result.status === 1) {
  process.stdout.write(`${JSON.stringify({ decision: 'block', reason: result.text })}\n`);
} else {
  if (result.status !== 0) process.stderr.write(`${result.text}\n`);
  process.stdout.write('{}\n');
}
