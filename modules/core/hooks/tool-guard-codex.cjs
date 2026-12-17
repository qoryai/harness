// The guard of a run's tool calls for Codex, run by the PreToolUse hook of
// settings/codex/config.toml, and by its PreModelRequest hook, which starts a step; see
// tool-guard.cjs. Codex reads the same deny as Claude Code on stdout and sends the reason to
// the model as the tool's output. Codex names its tools apply_patch and Bash in the input.
// Codex has no rule that denies a write; decide of tool-guard.cjs runs reports-guard.cjs, as on
// Claude Code, so a write of .reports/*.json and a shell command that reaches .reports/ are
// denied.
'use strict';

const failed = require('./hook-env.cjs').load();
require('./tool-guard.cjs').run({ runtime: 'codex', failed });
