// fixes: the points of the newest verdict that a round fixes first, and, after a return of the
// work item to the start of its stage, the points of the verdict that returned it.
'use strict';

const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const {
  CONTROL_ALL, Missing, NAME, REFUSED_ALL, artifactFolder, cut, isObject, plainLine, plural,
  qoryPath, workItemShow,
} = require('../lib/base.cjs');
const lockCache = require('../lib/lock-cache.cjs');
const { POINT_TEXT } = require('../types/points.cjs');

// Each point that fixes prints starts with this.
const FIX_FIRST = 'Fix first: ';
// The line of a return to the start of the stage, with the path of the file of its verdict.
const WENT_BACK = 'Went back: ';
// The actions of the points that a round fixes first, in the order of their lines.
const RETURN_ACTIONS = ['go_back', 'run_again'];
// The most milliseconds of the pull of the verdict of a return.
const PULL_MS = 20000;

// linesOf returns the line of each point of points with the action action.
const linesOf = (points, action) => (Array.isArray(points) ? points : [])
  .filter((point) => isObject(point) && point.action === action && typeof point.text === 'string')
  .map((point) => point.text.replace(CONTROL_ALL, ' ').replace(REFUSED_ALL, '').trim())
  .filter(Boolean)
  .map((text) => FIX_FIRST + cut(text, POINT_TEXT));

// stopOf returns the Missing of a verdict that returned the work item and that verb cannot
// look up, for reason.
const stopOf = (verb) => (reason) => new Missing(`Run ${verb} again after a pull, and end as ` +
  `a failure when it prints this again.\nThe verdict that returned the work item ${reason}.`);

// returnsOf returns each verdict entry of the inputs of the work item item with from: return,
// as { version, listed }: listed.found is its version in index.json, with its stage_id, and
// listed.name the name of its artifact. Qory Apiary lists such an entry until the gate of its
// stage passes. With no entry, it reads no index.json. An entry that cannot be looked up
// throws stop.
function returnsOf(io, item, stop) {
  const entries = (Array.isArray(item.inputs) ? item.inputs : [])
    .filter((one) => isObject(one) && one.type === 'verdict' && one.from === 'return');
  if (!entries.length) return [];
  if (entries.some(({ version }) => !isObject(version) || typeof version.id !== 'string' ||
      !Number.isInteger(version.number) || version.number < 1)) {
    throw stop('has no version with an id and a number in inputs');
  }
  let artifacts;
  try {
    artifacts = JSON.parse(fs.readFileSync(path.join(artifactFolder(io), 'index.json'), 'utf8'))
      .artifacts
      .filter((one) => isObject(one) && one.type === 'verdict' && Array.isArray(one.versions));
  } catch (error) {
    if (error instanceof Missing) throw error;
    throw stop('cannot be looked up: index.json cannot be read');
  }
  // inputs lists the newest return of each stage that the work item came back from, the
  // newest first: at most one of this stage, the entry whose version has the stage of the
  // work item, and one of each later stage. Two entries of one stage are a fault.
  const all = entries.map(({ version }) => {
    const listed = artifacts
      .map((one) => ({ name: one.name === undefined ? 'main' : one.name,
        found: one.versions.find((row) => isObject(row) && row.id === version.id) }))
      .find((one) => one.found);
    if (!listed || typeof listed.name !== 'string' || !NAME.test(listed.name)) {
      throw stop('is no version of verdict in index.json');
    }
    return { version, listed };
  });
  const stages = all.map(({ listed }) => listed.found.stage_id);
  if (new Set(stages).size !== stages.length) {
    throw stop('is not the only one of its stage in inputs');
  }
  return all;
}

// lookup returns { qory, item, stage, returns } for verb: the work item that `work-item show`
// prints, through the cache of lib/lock-cache.cjs, the id of its stage or null, and its
// returns as returnsOf lists them. A run of work-item show that fails throws Missing with the
// fix skip; a return that cannot be looked up throws as returnsOf does.
function lookup(io, verb, skip) {
  const qory = qoryPath();
  const { ran: show, item } = lockCache.workItem(io, verb,
    () => workItemShow(qory, io.env, io.spawn));
  if (show.error) {
    throw new Missing(`${skip}\n${qory} work-item show could not run: ${show.error.message}.`);
  }
  if (show.status !== 0) {
    throw new Missing(`${skip}\n${qory} work-item show exited with ${show.status}.`);
  }
  if (!isObject(item)) {
    throw new Missing(`${skip}\n${qory} work-item show printed no JSON object.`);
  }
  const stage = isObject(item.stage) ? item.stage.id : null;
  return { qory, item, stage, returns: returnsOf(io, item, stopOf(verb)) };
}

// returned returns { id, lines, file } of the verdict that returned the work item to the
// start of its stage, or null when no such verdict counts. all is the returns of the work item,
// as returnsOf lists them, so that a verdict passed of a later session, such as one that sorts
// feedback first, does not hide the points of a return. It counts when its version has the
// stage of the work item and it is changes-requested: a verdict of another stage has findings
// in place of points, and an escalate verdict that a member moved back has points for that
// member. lines are its points go_back, then its points run_again, and file the path of its
// verdict.json, which fixes pulls. An entry that fixes cannot read throws, so that no round
// goes on without the points of the return.
function returned(io, qory, all, stage) {
  const own = all.find(({ listed }) => typeof stage === 'string' && stage &&
    listed.found.stage_id === stage);
  if (!own) return null;
  const stop = stopOf('fixes');
  const folder = artifactFolder(io);
  // read returns { file, body } of the verdict of one entry.
  const read = ({ version, listed }) => {
    const inStore = (store) => path.join(store, 'verdict', listed.name, `v${version.number}`,
      'verdict.json');
    let file = inStore(folder);
    if (!fs.existsSync(file)) {
      // A pull with no --version fetches one version of each artifact, which can be another one,
      // so fixes pulls this version, and reads it in the directory that the pull prints.
      const pull = (io.spawn || childProcess.spawnSync)(qory,
        ['artifact', 'pull', 'verdict', '--version', String(version.number)],
        { env: io.env, encoding: 'utf8', timeout: PULL_MS });
      const store = pull && !pull.error && pull.status === 0
        ? (pull.stdout || '').trim().split('\n').at(-1).trim() : '';
      if (!path.isAbsolute(store)) {
        throw stop(`cannot be read: the pull of version ${version.number} of verdict failed`);
      }
      file = inStore(store);
    }
    let body;
    try {
      body = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      throw stop(`cannot be read: version ${version.number} of verdict has no verdict.json ` +
        'that is JSON');
    }
    if (!isObject(body) || typeof body.verdict !== 'string' ||
        !(body.points === undefined || Array.isArray(body.points))) {
      throw stop('is no object with a verdict and a list of points');
    }
    return { id: version.id, file, body };
  };
  const { id, file, body } = read(own);
  if (body.verdict !== 'changes-requested') return null;
  return { id, file, lines: RETURN_ACTIONS.flatMap((action) => linesOf(body.points, action)) };
}

// fixes returns each point run_again of the work item's newest verdict when that verdict is
// changes-requested and its version has the stage id of the work item, as a line, and the
// last line; see the top of the script. After a return, the lines of the verdict that returned
// the work item come first, as returned lists them, then the line WENT_BACK with the path of
// its file, and after it the lines of the newest verdict: only the planning workflow of the
// stage takes the lines above WENT_BACK.
// io.spawn, when a caller sets it, replaces spawnSync. In a run, it reads the work item through
// the cache of lib/lock-cache.cjs.
function fixes(io) {
  const skip = 'Go on with no point to fix first.\n';
  const { qory, item, stage, returns } = lookup(io, 'fixes', skip.trim());
  const back = returned(io, qory, returns, stage);
  const sum = (lines, last) => {
    return { lines: back ? [...back.lines, WENT_BACK + plainLine(back.file), ...lines] : lines,
      last: back
      ? 'Checked the verdict that returned the work item to the start of its stage, and its ' +
        `newest verdict: ${plural(back.lines.length, 'point')} of the return above "Went ` +
        `back:", and ${plural(lines.length, 'point')} below it.` : last };
  };
  // A work item of .qory/work-item.json outside a run may have no verdict.
  const newest = Object.hasOwn(item, 'verdict') ? item.verdict : null;
  const what = 'Checked the newest verdict of the work item:';
  if (newest === null) return sum([], `${what} it has none, so no point comes first.`);
  if (!isObject(newest) || typeof newest.verdict !== 'string' ||
      !(newest.points === undefined || newest.points === null || Array.isArray(newest.points))) {
    throw new Missing(`${skip}The verdict that ${qory} work-item show printed is no object ` +
      'with a verdict and a list of points.');
  }
  const name = plainLine(newest.verdict);
  if (newest.verdict !== 'changes-requested') {
    return sum([], `${what} ${name}, so no point comes first.`);
  }
  const version = isObject(newest.version) ? newest.version.id : null;
  if (!verdictOfStage(io, version, stage)) {
    return sum([], `${what} ${name}, from no version of verdict in index.json ` +
      'with the stage of the work item, so no point comes first.');
  }
  // The newest verdict is the one of the return when no later session recorded one.
  const lines = back && back.id === version ? [] : linesOf(newest.points, 'run_again');
  if (!lines.length) {
    return sum(lines, `${what} ${name} with no point run_again, so no point comes first.`);
  }
  return sum(lines, `${what} ${name}, so the round fixes ` +
    `${plural(lines.length, 'point')} first.`);
}

// verdictOfStage reports whether index.json of the artifact folder lists the version id of
// verdict with the stage id stage. A missing folder or index.json, or one that cannot be
// read, lists no such version.
function verdictOfStage(io, id, stage) {
  if (typeof id !== 'string' || !id || typeof stage !== 'string' || !stage) return false;
  try {
    const index = JSON.parse(fs.readFileSync(path.join(artifactFolder(io), 'index.json'),
      'utf8'));
    return index.artifacts
      .filter((one) => isObject(one) && one.type === 'verdict' && Array.isArray(one.versions))
      .flatMap((one) => one.versions)
      .some((one) => isObject(one) && one.id === id && one.stage_id === stage);
  } catch {
    return false;
  }
}

module.exports = {
  lookup,
  verbs: {
    fixes: {
      usage: ['fixes'],
      args: (io, what) => (what === undefined ? null : 'Give fixes no argument.'),
      run(io) {
        // A point's text may have 500 characters, so these lines are not cut to LINE.
        const { lines, last } = fixes(io);
        io.out.write([...lines, plainLine(last)].join('\n') + '\n');
        return 0;
      },
    },
  },
};
