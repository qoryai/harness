// The checks that a lock keeps from another lock, for lock, which holds a kept check to its
// bytes (types/acceptance-lock.cjs), and for the end check, which finds the checks that a run
// changed (lib/blocked-criterion.cjs).
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// spelled returns the identity of a listed file: its path with `//` and `.` parts collapsed,
// and its repository in lower case, as lockedFiles reads them, so that a respelling of a
// path or of a repository is the same file.
const spelled = (file) => ({ ...file, path: path.posix.normalize(String(file.path)),
  repository: typeof file.repository === 'string' ? file.repository.toLowerCase() : undefined });

// The members of a check that a lock keeps for a criterion that did not change. The command
// is left out: lock writes the one that the build plan gives, so a kept check takes the
// targeted command of a newer build plan, and the push check holds it to that plan. With a
// new command, it takes failed_with, not_run or already_met from its run with that command
// (keeps).
const KEPT = ['sha256', 'path', 'repository', 'failed_with', 'not_run', 'already_met',
  'criterion_sha256'];
// The members of KEPT that come from the run of a check.
const RESULT = ['failed_with', 'not_run', 'already_met'];

// keeps reports whether check, of a new lock, keeps old, a check of the same criterion in
// the newest lock: every member of KEPT the same, but the members of RESULT when the
// command of check, which lock fills from its row, differs from that of old. Such a check
// runs again with the new command and takes the result of that run (proved).
function keeps(old, check) {
  const [was, is] = [spelled(old), spelled(check)];
  const keys = old.command === check.command ? KEPT
    : KEPT.filter((key) => !RESULT.includes(key));
  return keys.every((key) => isDeepStrictEqual(was[key], is[key]));
}

// rewritten returns the criteria of checks, the checks of a lock, that did not change since
// old, the checks of an earlier lock, by their hash, and whose check checks does not keep
// (keeps): the checks that the later lock writes again. A criterion that changed, or that old
// has no check of, is none of them.
function rewritten(old, checks) {
  const before = (Array.isArray(old) ? old : []).filter(isObject);
  return [...new Set((Array.isArray(checks) ? checks : []).filter((check) => isObject(check) &&
    before.some((one) => one.criterion === check.criterion &&
      one.criterion_sha256 === check.criterion_sha256) &&
    !before.some((one) => one.criterion === check.criterion && keeps(one, check)))
    .map((check) => check.criterion))];
}

// lockNumbers returns the numbers of the lock versions in root, the artifact folder, lowest
// first: the folders acceptance-lock/main/v<N>, which a pull writes and where qory keeps each
// version that a push of the session stored. index.json lists only the pulled ones.
function lockNumbers(root) {
  try {
    return fs.readdirSync(path.join(root, 'acceptance-lock', 'main'))
      .map((name) => /^v([1-9][0-9]{0,8})$/.exec(name)).filter(Boolean)
      .map((found) => Number(found[1])).sort((a, b) => a - b);
  } catch {
    return [];
  }
}

// readLock returns lock version number of root, or null when it cannot be read.
function readLock(root, number) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(root, 'acceptance-lock', 'main',
      `v${number}`, 'acceptance-lock.json'), 'utf8'));
    return isObject(data) ? data : null;
  } catch {
    return null;
  }
}

// lockVersions returns the lock versions that index.json of root lists, which a pull writes:
// each with its number, its writer, its time and its approvals. With no index, or none
// that lists a lock, it returns none.
function lockVersions(root) {
  try {
    const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
    return index.artifacts.find((one) => isObject(one) &&
      one.type === 'acceptance-lock' && one.name === 'main').versions.filter(isObject);
  } catch {
    return [];
  }
}

// approvedLock returns the number of the newest lock of versions, of lockVersions, that has
// an approval and is not cancelled or withdrawn, or undefined. A lock gets an approval when
// its stage passed its gate, or when a member accepted the escalation that ended it.
const approvedLock = (versions) => versions.filter((one) => one.cancelled !== true &&
  one.withdrawn !== true && Array.isArray(one.approvals) && one.approvals.length > 0 &&
  Number.isInteger(one.number)).map((one) => one.number).sort((a, b) => a - b).at(-1);

module.exports = { spelled, KEPT, RESULT, keeps, rewritten, lockNumbers, readLock,
  lockVersions, approvedLock };
