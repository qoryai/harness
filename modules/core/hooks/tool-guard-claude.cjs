// The guard of a run's tool calls for Claude Code, run by the PreToolUse hook of
// settings/claude/settings.json, and by its PostToolBatch hook, which ends a step; see
// tool-guard.cjs. runtime-claude.cjs has the facts of Claude Code that it reads.
'use strict';

// Claude Code gives the project folder as the hook's argument.
const failed = require('./hook-env.cjs').load({ CLAUDE_PROJECT_DIR: process.argv[2] });
require('./tool-guard.cjs').run(require('./runtime-claude.cjs'), { failed });
