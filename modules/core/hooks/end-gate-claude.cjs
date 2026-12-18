// The end check for Claude Code, run by the Stop hook of settings/claude/settings.json.
// Exit status 2 with text on stderr keeps the session going, and Claude Code passes that
// text to the model. Exit status 0 lets the session end. When the run ends with findings,
// at the third failed check, the entry file prints them as systemMessage, which Claude Code
// shows to the user. When the check itself fails, crashes included, the entry file exits 1:
// Claude Code shows stderr, and the session ends. Each time the session ends, the entry file
// removes the cache of the lock.
'use strict';

// Claude Code gives the project folder as the hook's argument.
const failed = require('./hook-env.cjs').load({ CLAUDE_PROJECT_DIR: process.argv[2] });
// The hook runs as outside a run; stderr shows why.
if (failed) process.stderr.write(`${failed.stack || failed}\n`);
const { readInput, check, rootOf, clearCache } = require('./end-gate.cjs');

const input = readInput();
const result = check({ cwd: typeof input.cwd === 'string' ? input.cwd : undefined });
const root = rootOf(require('./runtime-claude.cjs'), process.env);
if (result.status !== 1 && root) clearCache(root);
if (result.status === 0) {
  // Only an end with findings prints more than its last line.
  if (result.text.includes('\n')) {
    process.stdout.write(`${JSON.stringify({ systemMessage: result.text })}\n`);
  }
  process.exitCode = 0;
} else {
  process.stderr.write(`${result.text}\n`);
  process.exitCode = result.status === 1 ? 2 : 1;
}
