// The guard of a run's tool calls for Codex, run by the PreToolUse hook of
// settings/codex/config.toml, and by its PreModelRequest hook, which starts a step of the
// step limit; see tool-guard.cjs and step-limit.cjs. runtime-codex.cjs has the facts of Codex
// that they read. The hook runs before every tool, for the step limit.
'use strict';

require('./tool-guard.cjs').run(require('./runtime-codex.cjs'));
