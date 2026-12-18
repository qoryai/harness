// The guard of a run's tool calls for Codex, run by the PreToolUse hook of
// settings/codex/config.toml, and by its PreModelRequest hook, which starts a step; see
// tool-guard.cjs. runtime-codex.cjs has the facts of Codex that it reads.
'use strict';

const failed = require('./hook-env.cjs').load();
require('./tool-guard.cjs').run(require('./runtime-codex.cjs'), { failed });
