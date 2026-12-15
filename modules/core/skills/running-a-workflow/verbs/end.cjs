// end: the end check when the session tries to end, and end --offline after the session.
'use strict';

const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const {
  Missing, Run, isObject, parseJson, plural, qoryPath, readFile, sha256, short, workItemShow,
  writeJson,
} = require('../lib/base.cjs');
const { Context } = require('../lib/context.cjs');
const { allowed, checkFiles } = require('../lib/drafts.cjs');
const {
  FAULT_POINT, FAULT_SETUP, FAULT_UNREAD, OUTBOX_SETUP, POINTS_BROKEN, RECORDS_UNREAD,
  REPORT_BROKEN, REPORT_CHANGED, REPORT_FILE, REPORT_NONE, REPORT_UNCHECKED, VERDICT_UNREAD,
  endDrafts, endList, leftLine, verdictDrafts,
} = require('../lib/end.cjs');
const { offline, offlineArgs } = require('../lib/offline.cjs');
const {
  FAULT, faultFile, outboxDrafts, readFault, readInputs, writeFault,
} = require('../lib/outbox.cjs');
const { agentNames, pluginHome } = require('../lib/plugin.cjs');
const { results } = require('../lib/reports.cjs');
const { runId } = require('../lib/run-id.cjs');
const { openQuestions, pointCheck, pointRules, pointsType } = require('../types/points.cjs');

// end lets the session go on after this many failed checks less one; the next one ends the run.
const END_TRIES = 3;

// The reason that end writes to fault.json in the outbox when the session recorded no verdict
// and the third failed check has no point for a member, with finding, its first finding.
const FAULT_UNFIXED = (finding) => 'The run stopped at the end check, because the session ' +
  `could not fix this in ${END_TRIES} checks: ${finding}`;

// agentOf returns the agent that a name of starts.json counts, or null: the name itself,
// such as questions-reviewer, or the part after <workflow>-<n>-, such as questions-reviewer
// of explore-1-questions-reviewer. A name such as analyze-request, a follow of a workflow,
// has none.
function agentOf(name, agents) {
  if (agents.has(name)) return name;
  for (const match of name.matchAll(/-[0-9]+-/g)) {
    const rest = name.slice(match.index + match[0].length);
    if (agents.has(rest)) return rest;
  }
  return null;
}

// endReports checks that the newest report of each agent under root/.reports passed report,
// as that agent, with its text as it is now, and, unless review is set, that each agent that
// starts.json counts has one. Each result is { line, point, item }, as endList reads it, with
// the agent as item.
function endReports(root, plugin, review) {
  const dir = path.join(root, '.reports');
  const newest = new Map();
  for (const name of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    const match = REPORT_FILE.exec(name);
    if (!match) continue;
    const [, agent, number] = match;
    if (!newest.has(agent) || newest.get(agent).number < Number(number)) {
      newest.set(agent, { number: Number(number), name });
    }
  }
  const found = [];
  const list = results(root);
  for (const [agent, { name }] of [...newest].sort(([a], [b]) => a.localeCompare(b))) {
    const entry = list.findLast((one) => one.file === name && one.agent === agent);
    const text = readFile(path.join(dir, name), name);
    if (!entry) {
      found.push({
        line: `Run checks.cjs report on .reports/${short(name)}.\nNo check of .reports/${name} ` +
          `as the report of ${agent} is recorded.`,
        point: REPORT_UNCHECKED,
        item: agent,
      });
    } else if (!entry.passed) {
      found.push({
        line: `Start ${short(agent)} again to fix the report that failed its check.\n` +
          `.reports/${name} failed its report check. Give ${agent} the findings of that check.`,
        point: REPORT_BROKEN,
        item: agent,
      });
    } else if (entry.sha256 !== sha256(text)) {
      found.push({
        line: `Run checks.cjs report on .reports/${short(name)} again.\nThe report of ${agent} ` +
          'changed after its check.',
        point: REPORT_CHANGED,
        item: agent,
      });
    }
  }
  // A review session starts only reviewers, and each writes its report to
  // qory.review_session.reports, never here. findings round counts a missing one.
  if (review) return found;
  const file = path.join(dir, 'starts.json');
  const data = fs.existsSync(file) ? parseJson(readFile(file, file), file, null) : null;
  const agents = agentNames(plugin);
  const started = new Set();
  for (const names of Object.values(isObject(data) && isObject(data.counts) ? data.counts : {})) {
    for (const [name, count] of Object.entries(isObject(names) ? names : {})) {
      const agent = count > 0 && agentOf(name, agents);
      if (agent) started.add(agent);
    }
  }
  for (const agent of [...started].sort()) {
    if (!newest.has(agent)) {
      found.push({
        line: `Start ${short(agent)} again to write its report, and run checks.cjs report on it.` +
          `\nstarts.json counts a start of ${agent}, and the agent wrote no report. Its report ` +
          `goes to .reports/${agent}-<n>.md.`,
        point: REPORT_NONE,
        item: agent,
      });
    }
  }
  return found;
}

// reviewSession reports whether the inputs.json at inputs, the file of --inputs, has
// qory.review_session as an object: the mark of a review session. A missing or broken file,
// and no inputs, mark none.
function reviewSession(inputs) {
  const { data } = inputs ? readInputs(inputs) : {};
  return isObject(data) && isObject(data.qory) && isObject(data.qory.review_session);
}

// failures reads how many checks of end failed so far in this session, from
// .reports/end.json. A file that cannot be read, or a count that is not a whole number of 0
// or more, counts as all checks but the last, so that the next failed check ends the run.
// With session, QORY_SESSION, a count that the file does not record for that session, as its
// member session, is the count of another session: the sessions of a run share the artifact
// folder, and a session that ended with changes-requested or with no verdict leaves its
// count, so this session starts from 0.
function failures(file, session = null) {
  if (!fs.existsSync(file)) return 0;
  let data = null;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    // The count below.
  }
  if (!isObject(data) || !Number.isInteger(data.failures) || data.failures < 0) {
    return END_TRIES - 1;
  }
  if (session !== null && data.session !== session) return 0;
  return data.failures;
}

// SESSION is the form of QORY_SESSION, the number of the session in the run, from 1 to 999999.
const SESSION = /^[1-9][0-9]{0,5}$/;

// sessionOf returns QORY_SESSION of env, the number of this session in the run, or null when
// it is unset or not a whole number from 1 to 999999.
function sessionOf(env) {
  const number = env.QORY_SESSION;
  return typeof number === 'string' && SESSION.test(number) ? number : null;
}

// seenVersions reads the member verdicts of .reports/end.json: for each session number, the
// newest version of verdict of the run that an end call of that session found. A file that
// cannot be read has none, and an entry that is not a whole number of 1 or more is left out.
function seenVersions(file) {
  let data = null;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
  const seen = {};
  for (const [session, number] of Object.entries(isObject(data) && isObject(data.verdicts)
    ? data.verdicts : {})) {
    if (SESSION.test(session) && Number.isInteger(number) && number > 0) seen[session] = number;
  }
  return seen;
}

// markOf returns { sha256, mtime } of file: its bytes and the time of its last change, so that
// a file written again with the same bytes has another mark. It returns null when the file
// cannot be read.
function markOf(file) {
  try {
    return { sha256: sha256(fs.readFileSync(file)), mtime: fs.statSync(file).mtimeMs };
  } catch {
    return null;
  }
}

// leftMark reads the member left of .reports/end.json: the mark of a points.json that an end
// call found beside a verdict passed or changes-requested of its session, or null.
function leftMark(file) {
  try {
    const { left } = JSON.parse(fs.readFileSync(file, 'utf8'));
    return isObject(left) && typeof left.sha256 === 'string' && typeof left.mtime === 'number'
      ? { sha256: left.sha256, mtime: left.mtime } : null;
  } catch {
    return null;
  }
}

// beforeLastRound reports whether stage, as storedVerdict returns it, is in a round of its loop
// before the last one: round and rounds are whole numbers, and round is below rounds. A stage
// that is null, or whose round or rounds is null, as outside a loop, is in no such round.
function beforeLastRound(stage) {
  return isObject(stage) && Number.isInteger(stage.round) && Number.isInteger(stage.rounds) &&
    stage.round >= 1 && stage.round < stage.rounds;
}

// noRoundFollows reports whether no round follows the round of stage, as storedVerdict returns
// it. round is a whole number of 1 or more, and one of these holds: rounds is null, as outside
// a loop, which has no limit of rounds; rounds is a whole number of 1 or more and round is
// rounds or more, the last round or one after it; or rounds is such a number and ended is
// true, since the loop has ended. A stage that is null, or with another round or rounds, is
// not known, so it is none of these.
function noRoundFollows(stage, ended) {
  if (!isObject(stage) || !Number.isInteger(stage.round) || stage.round < 1) return false;
  if (stage.rounds === null) return true;
  return Number.isInteger(stage.rounds) && stage.rounds >= 1 &&
    (stage.round >= stage.rounds || ended);
}

// workflowOf returns { name, judges } of the workflow of the session, qory.workflow of
// inputs.json in the harness home of io.plugin, where runId reads the run. name is null when
// the file has none or cannot be read. judges is false only when the file has judges: false:
// such a workflow records no verdict, and a later session of the round judges its work.
function workflowOf(io) {
  const home = io.plugin ? pluginHome(io.plugin) : null;
  const { data } = home ? readInputs(path.join(home, 'inputs.json')) : {};
  const workflow = isObject(data) && isObject(data.qory) && isObject(data.qory.workflow)
    ? data.qory.workflow : {};
  return { name: typeof workflow.name === 'string' ? workflow.name : null,
    judges: workflow.judges !== false };
}

// listed returns the member name of the registry of io, or null when the registry cannot be
// read.
function listed(io, name) {
  try {
    return io.registry()[name];
  } catch (error) {
    if (!(error instanceof Missing)) throw error;
    return null;
  }
}

// endsWithoutVerdict reports whether the registry of io lists the workflow of the session
// under ends_without_verdict: at the third failed check, its session ends with no verdict in
// place of escalate. A registry or an inputs.json that cannot be read lists none.
function endsWithoutVerdict(io) {
  const names = listed(io, 'ends_without_verdict');
  const { name } = workflowOf(io);
  return Array.isArray(names) && name !== null && names.includes(name);
}

// ofWorkflow returns what the member key of the registry of io, an object from the name of a
// workflow to a text, has for the workflow of the session, or null when it has none. A
// registry or an inputs.json that cannot be read has none.
function ofWorkflow(io, key) {
  const map = listed(io, key);
  const { name } = workflowOf(io);
  return isObject(map) && name !== null && Object.hasOwn(map, name) ? map[name] : null;
}

// loopEnded reports whether the loop of the workflow of the session has ended: the registry
// of io has a type for the workflow under loop_ends_with, and index.json at the top of root
// lists a version of that type. An index.json that cannot be read lists none.
function loopEnded(io, root) {
  const type = ofWorkflow(io, 'loop_ends_with');
  if (type === null) return false;
  try {
    const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
    return index.artifacts.some((one) => isObject(one) && one.type === type &&
      Array.isArray(one.versions) && one.versions.length > 0);
  } catch {
    return false;
  }
}

// newerThan reports whether a report <agent>-<n>.md under root/.reports, or a draft of a
// type of types at the top of root, changed after file.
function newerThan(root, file, types) {
  const since = fs.statSync(file).mtimeMs;
  const newer = (dir, wanted) => {
    try {
      return fs.readdirSync(dir).some((name) => wanted(name) &&
        fs.lstatSync(path.join(dir, name)).mtimeMs > since);
    } catch {
      return false;
    }
  };
  return newer(path.join(root, '.reports'), (name) => REPORT_FILE.test(name)) ||
    newer(root, (name) => types.some((def) => allowed(def, name)));
}

// storedVerdict returns { id, seen, number, body }, or { failed } with why the lookup failed:
// id is the run's id from `<qory> work-item show`, or known when the caller gives the id that
// an earlier lookup of the same end call found, and the writers of the versions are read from
// the index.json that `<qory> artifact pull verdict` writes. seen is the newest version of
// verdict that this run wrote, 0 for none. number is the newest such version above hidden, the
// newest version that an end call of another session found, and null when there is none. body
// is the verdict.json of that version, which the pull writes in verdict/main/v<number>/, or
// null. A body that cannot be read is a failed lookup too, whose result has id and seen as
// well. stage has round and rounds of the stage of the work item, as work-item show prints
// them, or is null when it printed no stage or the caller gave known. io.spawn, when a caller
// sets it, replaces spawnSync. It reads the work item from qory each time, never from the cache
// of lib/lock-cache.cjs, which a process of an agent can write.
function storedVerdict(io, qory, hidden, known = null) {
  const run = (args) => (io.spawn || childProcess.spawnSync)(qory, args,
    { env: io.env, encoding: 'utf8', timeout: 20000 });
  const exited = (args, ran) => `qory ${args} ` +
    (ran.error ? `could not run: ${ran.error.message}` : `exited ${ran.status}`);
  let id = known;
  let stage = null;
  if (!id) {
    const { ran: show, item } = workItemShow(qory, io.env, io.spawn);
    if (show.error || show.status !== 0) return { failed: exited('work-item show', show) };
    id = isObject(item) && isObject(item.run) ? item.run.id : null;
    stage = isObject(item) && isObject(item.stage)
      ? { round: item.stage.round, rounds: item.stage.rounds } : null;
    if (typeof id !== 'string' || !id) {
      return { failed: 'qory work-item show printed no run.id' };
    }
  }
  const pull = run(['artifact', 'pull', 'verdict']);
  if (pull.error || pull.status !== 0) {
    return { failed: exited('artifact pull verdict', pull), id, stage };
  }
  const dir = (pull.stdout || '').trim().split('\n').at(-1).trim();
  if (!path.isAbsolute(dir)) {
    return { failed: 'qory artifact pull verdict printed no absolute folder', id, stage };
  }
  let numbers;
  try {
    const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
    numbers = index.artifacts
      .filter((one) => isObject(one) && one.type === 'verdict' && Array.isArray(one.versions))
      .flatMap((one) => one.versions)
      .filter((one) => isObject(one) && isObject(one.writer) && one.writer.kind === 'run' &&
        one.writer.run_id === id && Number.isInteger(one.number))
      .map((one) => one.number);
  } catch {
    return { failed: `${path.join(dir, 'index.json')} cannot be read`, id, stage };
  }
  const seen = Math.max(0, ...numbers);
  const mine = numbers.filter((one) => one > hidden);
  if (!mine.length) return { id, stage, seen, number: null, body: null };
  const number = Math.max(...mine);
  const file = path.join(dir, 'verdict', 'main', `v${number}`, 'verdict.json');
  try {
    return { id, stage, seen, number, body: JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch {
    return { failed: `${file} cannot be read`, id, stage, seen };
  }
}

// unreadLine returns the finding of found, a failed lookup of storedVerdict.
const unreadLine = (found) => `Run end again: the lookup of the run's verdict failed.\n` +
  `${found.failed}.`;

// verdictBody returns the body of found, what storedVerdict returned, or null when the session
// recorded no verdict. A failed lookup throws Missing with the fix, which endDrafts gives as a
// finding when a draft needs the verdict.
function verdictBody(found) {
  if (found.failed) throw new Missing(unreadLine(found));
  return found.body;
}

// verdict runs `<qory> run verdict escalate --points <points>` and returns a line on how it
// went.
// io.spawn, when a caller sets it, replaces spawnSync.
function verdict(io, points) {
  const qory = qoryPath();
  const ran = (io.spawn || childProcess.spawnSync)(qory,
    ['run', 'verdict', 'escalate', '--points', points],
    { env: io.env, encoding: 'utf8', timeout: 100000 });
  if (ran.error) return `${qory} run verdict escalate could not run: ${ran.error.message}.`;
  const first = `${ran.stdout || ''}\n${ran.stderr || ''}`.split('\n').find((line) => line.trim());
  return `${qory} run verdict escalate exited with ${ran.status}` +
    (first ? `: ${first.trim()}` : '.');
}

// endPoints checks points.json of root as check does. Each result is { line, point }, as
// endDrafts lists.
function endPoints(root, file, io) {
  let found;
  try {
    found = checkFiles('check', root, pointsType, [file], io.home, io.plugin, root, null,
      { phraseFiles: null, env: io.env }).findings;
  } catch (error) {
    if (!(error instanceof Missing)) throw error;
    // The lines of more are the cause of the message, on the lines after it.
    found = [[error.message, ...(error.more || [])].join('\n')];
  }
  if (!found.length) return [];
  return [{
    line: `Fix the ${plural(found.length, 'finding')} of points.json in the lines after this ` +
      `one:`,
    point: POINTS_BROKEN(leftOut(root, file, io)),
  }, ...found.map((line) => ({ line, point: null }))];
}

// leftOut returns how many points of points.json of root fail the check of a point, or null
// when the file cannot be read or is no list.
function leftOut(root, file, io) {
  let list;
  try {
    list = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
  return Array.isArray(list) ? list.length - keptPoints(root, file, io).length : null;
}

// keptPoints returns each point of points.json of root that passes the check of a point, or
// none when the file cannot be read or is no list.
function keptPoints(root, file, io) {
  let list;
  try {
    list = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return [];
  }
  return Array.isArray(list) ? passing(root, list, io) : [];
}

// passing returns each point of list that passes the check of a point in the folder root.
function passing(root, list, io) {
  let open = new Set();
  try {
    const context = new Context(root, 'check', io.home);
    open = openQuestions(context);
  } catch (error) {
    if (!(error instanceof Missing)) throw error;
    // No open question can be read, so no point answer stays.
  }
  const agents = agentNames(io.plugin);
  let registry = {};
  try {
    registry = io.registry();
  } catch (error) {
    if (!(error instanceof Missing)) throw error;
  }
  const rules = pointRules(registry);
  return list.filter((point, place) => {
    const run = new Run(null);
    pointCheck(run, point, place + 1, open, agents, rules);
    return !run.findings.length;
  });
}

// end checks the run's drafts and reports when the session tries to end; see the top of the
// script. It returns the status, the findings and the last line. The run is the one that runId
// of lib/run-id.cjs reads from the harness home, never QORY_RUN_ID.
function end(io, folder) {
  // With fault.json of the session and an outbox folder, runId reads the run's id without the
  // registry, and end reads the registry only after fault.json: a registry that cannot be
  // read, exit 3, stops no fault from reaching the outbox.
  const fault = faultFile(io.inputs);
  const early = Boolean(fault) && fs.existsSync(path.join(path.resolve(io.cwd, folder), FAULT));
  if (!runId(early ? { ...io, registry: null } : io, 'end')) {
    return { status: 0, findings: [], last: 'Checked nothing: the session runs outside a run ' +
      'that qory started.' };
  }
  let root;
  try {
    root = fs.realpathSync(path.resolve(io.cwd, folder));
  } catch {
    return { status: 0, findings: [], last: `Checked nothing: ${folder} does not exist, so no ` +
      `workflow run is there.` };
  }
  const points = path.join(root, 'points.json');
  const counter = path.join(root, '.reports', 'end.json');
  // Every session of a run has the run's id, so a verdict of the run may be one that an
  // earlier session stored. With QORY_SESSION, end counts no version of verdict at or below
  // the newest one that an end call of another session found, as end.json lists it. Without
  // QORY_SESSION, end counts every version of the run.
  const session = sessionOf(io.env || {});
  const seen = seenVersions(counter);
  const hidden = session === null ? 0 : Math.max(0, ...Object.entries(seen)
    .filter(([number]) => number !== session).map(([, version]) => version));
  // With QORY_SESSION, a points.json that an end call found beside a verdict passed or
  // changes-requested of its session, as left of end.json marks it, is left from an earlier
  // step while it has that mark: it is no points.json of a later session, which no longer
  // counts that verdict.
  let left = leftMark(counter);
  const mark = left && markOf(points);
  const hasPoints = fs.existsSync(points) &&
    !(mark && mark.sha256 === left.sha256 && mark.mtime === left.mtime);
  // The verdict that this session recorded, looked up once: with QORY_SESSION in each end
  // call, else only when a check needs it.
  let lookup;
  const stored = () => {
    if (lookup === undefined) lookup = storedVerdict(io, qoryPath(), hidden);
    return lookup;
  };
  // note adds to seen, for this session, the newest version of verdict of the run that the
  // lookup found, if it found one.
  const note = () => {
    if (stored().seen > (seen[session] || 0)) seen[session] = stored().seen;
  };
  // save writes end.json with failed as the count of failed checks of this session, session
  // when QORY_SESSION is set, verdicts, the versions of seen, with that of this session from
  // the lookup when QORY_SESSION is set, and left.
  // shortcut: only an end call records the version of a session, so on a runtime with no end
  // hook a later session counts the verdict of an earlier one as a verdict of this session;
  // replace seen with the number of the verdict of each session when qory gives it.
  const save = (failed) => {
    if (session !== null) note();
    writeJson(counter, { failures: failed, ...(session !== null ? { session } : {}),
      ...(Object.keys(seen).length ? { verdicts: seen } : {}), ...(left ? { left } : {}) });
  };
  // An end through points.json that the session did not record records escalate, also for a
  // workflow whose stack entry sets judges: false, which records no other verdict: end cannot
  // tell whether the run goes round, so a member decides. With QORY_SESSION, end pulls the verdict
  // again after it, with the run's id of the first lookup, and saves end.json with failed, so
  // that seen has that version too. So one end call runs at most one work-item show and two
  // pulls of 20 s each, besides the verdict, and the checks at the end at most one pull of 5 s
  // for each rule of a module that runs one, such as a pull of the questions, within the
  // time of the end hook. When the first lookup found no id, end pulls nothing after the verdict.
  const sent = (failed) => {
    const line = verdict(io, points);
    if (session !== null) {
      note();
      const { id } = stored();
      if (id) lookup = storedVerdict(io, qoryPath(), hidden, id);
      save(failed);
    }
    return line;
  };
  const body = () => verdictBody(stored());
  // ended reports whether the session recorded a verdict other than passed.
  const ended = () => !stored().failed && stored().number !== null &&
    !(isObject(stored().body) && stored().body.verdict === 'passed');
  // fault.json in the artifact folder, which the session writes when the platform failed it,
  // such as a checks script that cannot run, ends the run: end checks only that file, writes
  // it to the outbox folder for qory and runs no verdict. A file that breaks its form is a
  // finding until the third check, which writes FAULT_UNREAD. With no qory.outbox, or one that
  // is not an absolute path, end has no outbox folder and checks the run as it does without
  // the file. When the outbox folder takes no file, such as a link, the run ends through
  // points.json, with the reason as its one point.
  const stop = fault && readFault(path.join(root, FAULT));
  if (stop) {
    // A run with points.json and a stored verdict other than passed has ended through
    // "Points", such as a session that ended so after a fault.json that broke its form: a
    // fault.json now would end it twice. An end call after a link took no fault.json finds the
    // escalate that it stored here too.
    if (fs.existsSync(points) && ended()) {
      if (session !== null) save(failures(counter, session));
      return { status: 0, findings: [], last: 'Checked fault.json: the run has points.json and ' +
        `stored version ${stored().number} of verdict, so it has ended.` };
    }
    let { reason } = stop;
    let findings = [];
    let checked = 'Checked fault.json';
    if (!reason) {
      const failed = failures(counter, session) + 1;
      save(failed);
      findings = [`Write fault.json again as {"reason": "<one line>"}, with no other member.\n` +
        `${path.join(root, FAULT)}\n${stop.cause}`];
      checked += `: 1 finding; check ${Math.min(failed, END_TRIES)} of ${END_TRIES}`;
      if (failed < END_TRIES) {
        return { status: 1, findings, last: `${checked}. Fix it, then end again. At check ` +
          `${END_TRIES}, the session ends with no verdict.` };
      }
      reason = FAULT_UNREAD;
    }
    if (writeFault(fault, reason)) {
      return { status: 0, findings, last: `${checked}, so the run stops: wrote it to the ` +
        'outbox, and the session ends with no verdict.' };
    }
    const point = { text: reason, action: 'run_again' };
    writeJson(points, passing(root, [point], io).length ? [point]
      : [{ text: FAULT_POINT, action: 'run_again' }]);
    return { status: 0, findings: [...findings, 'Make the outbox folder writable, no link: it ' +
      `took no fault.json for the stop on the next line.\n${reason}`],
      last: `${checked}, so the run stops, but the outbox folder cannot take the file: wrote 1 ` +
        `point to points.json, and ${sent(failures(counter, session))}` };
  }
  // A fault.json that end wrote to the outbox at an earlier check, for the setup of the run.
  const written = fault && readFault(fault);
  if (written && written.reason) {
    return { status: 0, findings: [], last: 'Checked fault.json in the outbox: the run ' +
      'stopped on a fault, so the session ends with no verdict.' };
  }
  const { types, end: moduleEnd } = io.registry();
  // With QORY_SESSION, a failed lookup is a finding, so that the session runs end again and
  // end.json gets the version of verdict of this session, which the next session would else
  // count as its verdict.
  const unread = session !== null && stored().failed
    ? { line: unreadLine(stored()), point: VERDICT_UNREAD } : null;
  let found;
  const recorded = fs.existsSync(points) && !stored().failed && stored().number !== null;
  // A points.json beside a stored verdict passed is left from an earlier step, such as a
  // small workflow under Shape that a later follow settled: it ends nothing, and its points
  // are no points of the run. end.json marks it, for the end calls of later sessions. It marks
  // a points.json beside a stored verdict changes-requested of the session too: the next round
  // of a loop runs as a later session of the same run, and that session must not end through
  // the points of this one.
  const passed = recorded && isObject(stored().body) && stored().body.verdict === 'passed';
  const again = recorded && isObject(stored().body) &&
    stored().body.verdict === 'changes-requested';
  if ((passed || again) && session !== null) left = markOf(points);
  if (recorded && !passed) {
    // A run with points.json and a stored verdict other than passed has ended through
    // "Points", such as Shape after a small workflow's points.json. Only the drafts that the
    // verdict must match, such as the track of a proposal, are compared with it. A run with
    // a verdict passed, or with no points.json, is still checked: its drafts and reports must
    // keep their rules.
    found = verdictDrafts(root, types, body);
    if (!found.length) {
      if (session !== null) save(failures(counter, session));
      return { status: 0, findings: [], last: `Checked nothing: the run has points.json and ` +
        `stored version ${stored().number} of verdict, so it has ended.` };
    }
  } else {
    let pointResults = [];
    if (hasPoints && !passed && !unread && !newerThan(root, points, types)) {
      // The run ended with points.json: a file that breaks its rules is a finding, so that the
      // session fixes it before qory refuses it.
      pointResults = endPoints(root, points, io);
      if (!pointResults.length) {
        return { status: 0, findings: [], last: 'Checked points.json: the run ended with it, ' +
          `and ${sent(failures(counter, session))}` };
      }
    }
    // A finding of the setup of the run, which the session cannot fix, stops the run with
    // fault.json, when the inputs file gives an outbox folder to write it to.
    const outboxResults = outboxDrafts(io);
    const setup = outboxResults.find((one) => one.point === OUTBOX_SETUP);
    if (setup && setup.cause && fault && writeFault(fault, FAULT_SETUP(setup.cause))) {
      return { status: 0, findings: [setup.line], last: 'Checked the outputs at the end: the ' +
        'setup of the run is broken, so the run stops: wrote fault.json in the outbox, and the ' +
        'session ends with no verdict.' };
    }
    let reportResults;
    try {
      reportResults = endReports(root, io.plugin, reviewSession(io.inputs));
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      // The lines of more are the cause of the message, on the lines after it.
      reportResults = [{ line: [error.message, ...(error.more || [])].join('\n'),
        point: RECORDS_UNREAD }];
    }
    // moduleEnd is the check at the end that a module of the stack adds, if any. verdict
    // returns the body of the verdict that this session recorded, or null, as body does.
    found = [...pointResults, ...endDrafts(root, io.home, types, { plugin: io.plugin,
      place: { workingFolder: path.resolve(io.cwd), inputs: io.inputs, env: io.env,
        phraseFiles: io.registry().phraseFiles }, verdict: body }),
    ...reportResults, ...outboxResults,
    ...(moduleEnd ? moduleEnd({ ...io, root, failed: failures(counter, session),
      verdict: body }) : [])];
  }
  // A draft that the verdict must match gives the finding of a failed lookup already.
  if (unread && !found.some((one) => one.point === VERDICT_UNREAD)) found.push(unread);
  const findings = found.map((one) => one.line);
  const failed = findings.length ? failures(counter, session) + 1 : 0;
  save(failed);
  const what = `Checked the drafts and reports at the end: ${plural(findings.length, 'finding')}`;
  if (!findings.length) return { status: 0, findings, last: `${what}.` };
  // A workflow that the registry lists under ends_without_verdict, whose session recorded no
  // verdict and wrote no points.json of its own, ends with no verdict at the third failed
  // check in a round of its loop before the last: end writes no points.json and sends nothing,
  // so the loop of the stage runs the workflow again, as the next round. A points.json of the
  // session is work for a member, so the session still escalates with it. So does the last
  // round, a loop that has ended, and a stage with no round or a failed lookup, so that a
  // member sees what blocks: a failed lookup has no number.
  const own = hasPoints && !passed;
  let over;
  const loopOver = () => {
    if (over === undefined) over = loopEnded(io, root);
    return over;
  };
  const quiet = !own && endsWithoutVerdict(io) && stored().number === null &&
    beforeLastRound(stored().stage) && !loopOver();
  // Findings with no point, such as a change that a module's check found with no record, are
  // work of the session alone, and no member reads them. An escalate needs a point, so with
  // no point to write, the third failed check writes no points.json and sends nothing. When
  // the session recorded no verdict, its workflow judges and no round follows, faulted writes
  // fault.json to the outbox, as FAULT_UNFIXED has it, so that the run stops as a fault of the
  // harness; else, or with no outbox folder that takes the file, end sends no verdict, and a
  // later session or round does the work again.
  // It escalates there with one point, the line that the module has for the workflow of what
  // it could not finish, only when all three hold: the session recorded no verdict, since a
  // recorded verdict stands; the workflow judges, since after one with judges: false a later
  // session of the round does; and no round follows, as noRoundFollows lists. With no such
  // line, or a stage that is not known, as when qory showed no work item, end sends no
  // verdict there too. A failed lookup found no verdict, so it counts as none recorded.
  const none = () => Boolean(stored().failed) || stored().number === null;
  const lastLine = () => (none() && workflowOf(io).judges &&
    noRoundFollows(stored().stage, loopOver()) ? ofWorkflow(io, 'unfinished') : null);
  const faulted = () => none() && workflowOf(io).judges &&
    noRoundFollows(stored().stage, loopOver()) && Boolean(fault);
  if (failed < END_TRIES) {
    const silent = !own && !found.some((one) => one.point) && !lastLine();
    const next = quiet ? 'the run ends with no verdict'
      : silent && faulted() ? 'the run stops with fault.json'
        : silent ? 'end sends no verdict' : 'the run ends with the verdict escalate';
    return { status: 1, findings, last: `${what}; check ${failed} of ${END_TRIES}. Fix them, ` +
      `then end again. At check ${END_TRIES}, ${next}.` };
  }
  if (quiet) {
    return { status: 0, findings, last: `${what}; check ${Math.min(failed, END_TRIES)} of ` +
      `${END_TRIES}, so the run ends with no verdict, and the next round of its loop runs it ` +
      'again.' };
  }
  // The points of a points.json of the run stay, each that passes the check of a point, but
  // not those of a points.json beside a verdict passed, or left from one.
  const { kept, mine, list, left: out } = endList(own ? keptPoints(root, points, io) : [], found);
  if (!list.length) {
    const line = lastLine();
    // With no verdict of a session that judges, in no round that another follows, the run
    // stops as a fault of the harness, so that it does not read as succeeded.
    if (!line && faulted() && writeFault(fault, FAULT_UNFIXED(findings[0]))) {
      return { status: 0, findings, last: `${what}; check ${Math.min(failed, END_TRIES)} of ` +
        `${END_TRIES}, so the run stops: wrote fault.json in the outbox, and the session ends ` +
        'with no verdict.' };
    }
    if (!line) {
      return { status: 0, findings, last: `${what}; check ${Math.min(failed, END_TRIES)} of ` +
        `${END_TRIES}, so end sends no verdict.` };
    }
    list.push({ text: line, action: 'run_again' });
    mine.push(line);
  }
  writeJson(points, list);
  // The points left out come first, so that the limit of lines in the output keeps them.
  return { status: 0, findings: [...out.map(leftLine), ...findings],
    last: `${what}; check ${Math.min(failed, END_TRIES)} of ` +
    `${END_TRIES}, so the run ends: ${kept.length ? 'added' : 'wrote'} ` +
    `${plural(mine.length, 'point')} to points.json, and ${sent(failed)}` };
}

// The usage of end --offline, on two lines.
const OFFLINE_USAGE = 'end --offline --artifacts <dir> --store <dir> --verdict <file> ' +
  '--out <dir>\n       --run <id> [--continues <id>[,<id>...]] [--inputs <file>]';

module.exports = {
  verbs: {
    end: {
      usage: ['end <folder> [--inputs <file>]', OFFLINE_USAGE],
      args(io, what, rest) {
        if (what === '--offline') return offlineArgs(rest).wrong || null;
        return !what || rest.length ? 'Give end one artifact folder.' : null;
      },
      run(io, what, rest) {
        // main sends a crash of end --offline to crashed of lib/offline.cjs.
        const result = what === '--offline' ? offline(io, offlineArgs(rest).args) : end(io, what);
        io.print(result.findings, result.last);
        return result.status;
      },
    },
  },
  endList,
};
