// The guard of a run's tool calls for Claude Code, run by the PreToolUse hook of
// settings/claude/settings.json, and by its PostToolBatch hook, which ends a step of the step
// limit; see tool-guard.cjs and step-limit.cjs. runtime-claude.cjs has the facts of Claude
// Code that they read.
'use strict';

require('./tool-guard.cjs').run(require('./runtime-claude.cjs'));
