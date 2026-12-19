// The state of the result of the full suite, in the form that qory writes it:
// {exit, output_tail}, with the exit code of the suite's command as an integer. The verb
// findings round of core reads the file and calls this rule through the registry.
'use strict';

// suiteState returns 'passed' for exit 0, 'failed' for any other exit, and null for data in
// no such form.
function suiteState(data) {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) return null;
  if (!Number.isSafeInteger(data.exit)) return null;
  return data.exit === 0 ? 'passed' : 'failed';
}

module.exports = suiteState;
