// fixes: the points that a round fixes first: those of the newest verdict, as newestVerdict of
// lib/verdicts.cjs finds it, and, after a return of the work item to the start of its stage,
// those of each verdict that returned it there.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const {
  CONTROL_ALL, Missing, NAME, REFUSED_ALL, artifactFolder, cut, isObject,
  plainLine, plural, qoryPath, workItemShow,
} = require('../lib/base.cjs');
const lockCache = require('../lib/lock-cache.cjs');
const { inRun } = require('../lib/run-id.cjs');
const { newestVerdict, readVerdict } = require('../lib/verdicts.cjs');
const { POINT_TEXT } = require('../types/points.cjs');

// Each point that fixes prints starts with this.
const FIX_FIRST = 'Fix first: ';
// The line of a return to the start of the stage, with the path of the file of its verdict.
const WENT_BACK = 'Went back: ';
// The actions of the points that a round fixes first, in the order of their lines.
const RETURN_ACTIONS = ['go_back', 'run_again'];

// toStart reports whether points, those of a verdict changes-requested of another stage, send
// the work item to the start of its stage: only such a verdict has a point go_back, and a return
// of a later stage has none.
const toStart = (points) => (Array.isArray(points) ? points : [])
  .some((point) => isObject(point) && point.action === 'go_back');

// linesOf returns the line of each point of points with the action action. The line of a point
// go_back ends with its fix, such as the files that the build plan lacks.
const linesOf = (points, action) => {
  const plain = (text) => (typeof text === 'string'
    ? cut(text.replace(CONTROL_ALL, ' ').replace(REFUSED_ALL, '').trim(), POINT_TEXT) : '');
  return (Array.isArray(points) ? points : [])
    .filter((point) => isObject(point) && point.action === action && plain(point.text))
    .map((point) => FIX_FIRST + [plain(point.text), action === 'go_back' ? plain(point.fix) : '']
      .filter(Boolean).join(' '));
};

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
  // work item, and one of each later stage and of each stage of another process that sent the
  // work item here. Two entries of one stage are a fault.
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

// returned returns { id, lines, file } of each verdict that returned the work item to the start
// of its stage, in the order of all, the returns of the work item as returnsOf lists them, so
// that a verdict passed of a later session, such as one that sorts feedback first, does not
// hide the points of a return. A verdict counts when it is changes-requested, and its version
// has the stage of the work item or it has a point go_back, as one of another process has
// (toStart). Any other verdict of another stage has findings in place of points, and an escalate
// verdict that a member moved back has points for that member. lines are its points go_back,
// then, for a verdict of the stage, its points run_again, and file the path of its
// verdict.json, which fixes pulls. An entry that fixes cannot read throws, so that no round
// goes on without the points of the return.
function returned(io, qory, all, stage) {
  return all.flatMap(({ version: { id, number }, listed: { name, found } }) => {
    const { file, body } = readVerdict(io, qory, artifactFolder(io), { name, number },
      stopOf('fixes'));
    const own = typeof stage === 'string' && stage !== '' && found.stage_id === stage;
    if (body.verdict !== 'changes-requested' || !(own || toStart(body.points))) return [];
    return [{ id, file, lines: (own ? RETURN_ACTIONS : ['go_back'])
      .flatMap((action) => linesOf(body.points, action)) }];
  });
}

// laterReturns returns { run, at, points } of each verdict of a later stage that returned the
// work item, the newest first, for verb: the id of the run that wrote it, its time in
// milliseconds, and { id, text } of each point. The id is f<N>, with <N> 1000 times the number of
// the verdict plus the place of the point: each return has other ids, and each round of one
// return the same. A return whose verdict has no point left its failures as open findings. A
// verdict that sent the work item to the start of its stage (toStart) is no such return: the
// workflow that starts the work of the stage takes its points. Outside a run, as inRun of
// lib/run-id.cjs reports it, it returns [].
function laterReturns(io, verb) {
  if (!inRun(io)) return [];
  const { qory, stage, returns } = lookup(io, verb,
    `Run ${verb} again, and end as a failure when it prints this again.`);
  return returns.filter(({ listed }) => listed.found.stage_id !== stage)
    .map(({ version: { number }, listed: { name, found } }) => ({ number, found,
      points: readVerdict(io, qory, artifactFolder(io), { name, number }, stopOf(verb)).body
        .points || [] }))
    .filter(({ points }) => !toStart(points))
    .map(({ number, found, points }) => ({
      run: isObject(found.writer) ? found.writer.run_id : undefined, at: Date.parse(found.at),
      points: points.map((point, at) => ({ id: `f${number * 1000 + at + 1}`,
        text: isObject(point) && typeof point.text === 'string' ? point.text : '' })) }));
}

// fixes returns each point run_again of the work item's newest verdict, as newestVerdict finds
// it, when that verdict is changes-requested or escalate and its version has the stage id of the
// work item, as a line, and the last line; see the top of the script. Of an escalate verdict, a
// point with a fix or variables waits for a person, so it prints no line, and an escalation
// that a member accepted has no point left. After a return, the lines of each verdict that
// returned the work item come first, as returned lists them, each time with the line WENT_BACK
// with the path of its file after them, and then the lines of the newest verdict: only the
// workflow that starts the work of the stage takes the lines above WENT_BACK.
// io.spawn, when a caller sets it, replaces spawnSync. In a run, it reads the work item through
// the cache of lib/lock-cache.cjs.
function fixes(io) {
  const skip = 'Go on with no point to fix first.';
  const { qory, item, stage, returns } = lookup(io, 'fixes', skip);
  const back = returned(io, qory, returns, stage);
  const sum = (lines, last) => {
    const above = back.flatMap((one) => one.lines).length;
    const told = back.flatMap((one) => [...one.lines, WENT_BACK + plainLine(one.file)]);
    return { lines: [...told, ...lines],
      last: back.length
      ? 'Checked the verdict that returned the work item to the start of its stage, and its ' +
        `newest verdict: ${plural(above, 'point')} of the return above "Went ` +
        `back:", and ${plural(lines.length, 'point')} below it.` : last };
  };
  // A work item of .qory/work-item.json outside a run may have no verdict.
  const newest = newestVerdict(io, qory, () => artifactFolder(io), item, (reason) =>
    new Missing(`${skip}\nThe newest verdict that has points for the round ${reason}.`));
  const what = 'Checked the newest verdict of the work item:';
  if (newest === null) return sum([], `${what} it has none, so no point comes first.`);
  if (!isObject(newest) || typeof newest.verdict !== 'string' ||
      !(newest.points === undefined || newest.points === null || Array.isArray(newest.points))) {
    throw new Missing(`${skip}\nThe verdict that ${qory} work-item show printed is no object ` +
      'with a verdict and a list of points.');
  }
  const name = plainLine(newest.verdict);
  const escalated = newest.verdict === 'escalate';
  if (!escalated && newest.verdict !== 'changes-requested') {
    return sum([], `${what} ${name}, so no point comes first.`);
  }
  const version = isObject(newest.version) ? newest.version.id : null;
  const listed = versionOfStage(io, version, stage);
  if (!listed) {
    return sum([], `${what} ${name}, from no version of verdict in index.json ` +
      'with the stage of the work item, so no point comes first.');
  }
  if (escalated && accepted(item, stage, listed.at)) {
    return sum([], `${what} ${name}, which a member accepted, so no point comes first.`);
  }
  const points = escalated && newest.points
    ? newest.points.filter((one) => isObject(one) && !one.fix && !one.variables) : newest.points;
  // The newest verdict is the one of the return when no later session recorded one.
  const lines = back.some(({ id }) => id === version) ? [] : linesOf(points, 'run_again');
  if (!lines.length) {
    return sum(lines, `${what} ${name} with no point run_again${escalated ? ' for the round'
      : ''}, so no point comes first.`);
  }
  return sum(lines, `${what} ${name}, so the round fixes ` +
    `${plural(lines.length, 'point')} first.`);
}

// accepted reports whether a member accepted the escalation of the verdict of stage stored at
// at: the first note of the kind escalation of item for that stage from that time on has the
// resolution "accepted". A work item has one open escalation at a time.
function accepted(item, stage, at) {
  const [first] = (Array.isArray(item.notes) ? item.notes : [])
    .filter((one) => isObject(one) && one.kind === 'escalation' && one.stage_id === stage &&
      Date.parse(one.at) >= Date.parse(at))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return Boolean(first) && first.resolution === 'accepted';
}

// versionOfStage returns the entry of index.json of the artifact folder of the version id of
// verdict with the stage id stage, or null. A missing folder or index.json, or one that cannot
// be read, lists no such version.
function versionOfStage(io, id, stage) {
  if (typeof id !== 'string' || !id || typeof stage !== 'string' || !stage) return null;
  try {
    const index = JSON.parse(fs.readFileSync(path.join(artifactFolder(io), 'index.json'),
      'utf8'));
    return index.artifacts
      .filter((one) => isObject(one) && one.type === 'verdict' && Array.isArray(one.versions))
      .flatMap((one) => one.versions)
      .find((one) => isObject(one) && one.id === id && one.stage_id === stage) || null;
  } catch {
    return null;
  }
}

module.exports = {
  lookup,
  laterReturns,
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
