// The target of a run, as the inputs.json that qory writes for the run has it. A run of a
// work item with no target has no member target, and its session reads nothing in the
// working folder, so a verb that reads the working folder calls hasTarget first.
'use strict';

const { Missing, isObject, jsonKind, quote } = require('./base.cjs');
const { readObject } = require('./context.cjs');

// hasTarget reports whether the inputs.json at inputsPath has a member target that is an
// object. A target of null counts as none. It throws Missing with the fix for a file that
// cannot be read, that is no JSON object, or whose target is another kind of value.
function hasTarget(inputsPath) {
  const fix = 'Give --inputs the inputs.json that qory wrote for the run.';
  const name = quote(inputsPath);
  const { target } = readObject(inputsPath, fix, name, 'the file of --inputs');
  if (target === undefined || target === null) return false;
  if (!isObject(target)) {
    throw new Missing(`${fix}\n${name} has target as ${jsonKind(target)}, not an object.`);
  }
  return true;
}

module.exports = { hasTarget };
