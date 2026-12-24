// The stored verdicts of the work item: the newest one whose points a round fixes, and the
// file of a version.
'use strict';

const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const { QORY_READ_MS, isObject } = require('./base.cjs');

// readVerdict returns { file, body } of version number of the verdict name: its verdict.json
// in folder, the artifact folder, or in the directory that a pull of that version prints, as a
// pull with no --version fetches one version of each artifact, which can be another one.
// io.spawn replaces spawnSync. A version that cannot be read throws stop(reason).
function readVerdict(io, qory, folder, { name, number }, stop) {
  const inStore = (store) => path.join(store, 'verdict', name, `v${number}`, 'verdict.json');
  let file = inStore(folder);
  if (!fs.existsSync(file)) {
    const pull = (io.spawn || childProcess.spawnSync)(qory,
      ['artifact', 'pull', 'verdict', '--version', String(number)],
      { env: io.env, encoding: 'utf8', timeout: QORY_READ_MS });
    const store = pull && !pull.error && pull.status === 0
      ? (pull.stdout || '').trim().split('\n').at(-1).trim() : '';
    if (!path.isAbsolute(store)) {
      throw stop(`cannot be read: the pull of version ${number} of verdict failed`);
    }
    file = inStore(store);
  }
  let body;
  try {
    body = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    throw stop(`cannot be read: version ${number} of verdict has no verdict.json that is JSON`);
  }
  if (!isObject(body) || typeof body.verdict !== 'string' ||
      !(body.points === undefined || Array.isArray(body.points))) {
    throw stop('is no object with a verdict and a list of points');
  }
  return { file, body };
}

// newestVerdict returns the newest verdict whose points a round fixes, as { verdict, points,
// version } like `verdict` of the work item item, or null for none. It is that `verdict`,
// unless a workflow of keeps_points of the registry wrote it, as index.json of folderOf(), the
// artifact folder, tells: then it is the newest version before it that no such workflow and no
// cancelled run wrote, which readVerdict reads. A `verdict` that index.json does not list, or
// an index.json that cannot be read, gives `verdict` as it is.
// shortcut: index.json marks only the versions of cancelled runs, so the verdict of a run that
// was lost or failed can be the one before; replace it when index.json tells which verdicts
// count.
function newestVerdict(io, qory, folderOf, item, stop) {
  const newest = isObject(item) && Object.hasOwn(item, 'verdict') ? item.verdict : null;
  if (!isObject(newest) || !isObject(newest.version)) return newest;
  let folder;
  let versions;
  try {
    folder = folderOf();
    versions = JSON.parse(fs.readFileSync(path.join(folder, 'index.json'), 'utf8')).artifacts
      .filter((one) => isObject(one) && one.type === 'verdict' &&
        (one.name || 'main') === 'main' && Array.isArray(one.versions))
      .flatMap((one) => one.versions).filter(isObject);
  } catch {
    return newest;
  }
  const listed = versions.find((one) => one.id === newest.version.id);
  if (!listed) return newest;
  const names = io.registry().keeps_points;
  const keeps = (one) => isObject(one.writer) && names.includes(one.writer.workflow);
  if (!keeps(listed)) return newest;
  const [before] = versions.filter((one) => one.number < listed.number && !keeps(one) &&
    one.cancelled !== true).sort((a, b) => b.number - a.number);
  if (!before) return null;
  const { id, number } = before;
  const { body } = readVerdict(io, qory, folder, { name: 'main', number }, stop);
  return { verdict: body.verdict, points: body.points, version: { id, number } };
}

module.exports = { newestVerdict, readVerdict };
