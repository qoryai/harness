// The runtime adapter of Gemini CLI. The tool guard and the step limit do not run on Gemini
// CLI, whose hooks run reports-guard-gemini.cjs and end-gate-gemini.cjs, so this adapter has
// only hookShell. Gemini CLI starts a hook through `bash -c`, so the checks of the hook
// commands of the harness source also read its commands as bash.
'use strict';

module.exports = { hookShell: 'bash' };
