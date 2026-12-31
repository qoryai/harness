// matrix: writes the draft verification.json of Verify from records, so that no agent changes a
// state, and .reports/matrix-record.json, which check verification reads. matrix --version
// <N> takes the newest record of `run locked` for lock version N on the commit of HEAD,
// whatever its criteria, and uses it only when it is a full, clean run with results; a
// criterion with a locked check is met when each of its checks is green, and not met when one
// is red or timed out, or the app of the checks did not start, or ended before the check had a
// result. Its evidence is the result that its checks wrote in the first run, how the criterion
// was checked and what came out, after the cause when it is not met; with no result, the
// observed lines of lock version N, how it was checked, for a met criterion, or the cause. Its
// proof is the pictures that its checks took in the first run, copied to .reports/checks/ for
// the screenshot checks (lib/measured.cjs). The newest record of the second run of that record,
// `run locked --second-run`, judges a met criterion again the same way, and a check
// whose result differs between the two runs, or a binary file beside it, makes its criterion
// not met (lib/second-run.cjs). matrix prints the cause of each criterion with the check
// Tests that is not met, with its check and files, for Build; the row names none. A
// criterion that the records cannot prove, such as a met one with no second run or no result
// of it, or one whose dependencies did not install, is a fault of the run: matrix writes
// nothing and exits 3 with the lines "Report to a member: the run could not prove <ac-N>."
// and the cause. A finding of any record of the second run of that first record makes its
// criterion not met, so a later green record hides no red one. A met
// criterion is proved only when matrix computes the bases of the newest record again, from
// the lock and $QORY_HARNESS_HOME/inputs.json, and they are the same (readOf of
// lib/second-run.cjs). A record counts only when each result that it judged is in the step
// results of qory.step_results, with the SHA-256 that it records (unproven), so a record that
// the session wrote before the results counts for nothing; a check with no result in the step
// results cannot be proved. A record of a second run is never a first record. A criterion with a
// demo check reads the newest demo-evidence of the scenario with that title, which counts only when
// a Record demos session pushed it and, for a film or pictures, its media version
// (lib/demo-evidence.cjs); its proof is that film at each step that shows the criterion, and a
// demo that failed has none. A criterion with the check Person, and no other, has the state and
// the line that the agent criteria-checker wrote to criteria-results.json for the commit of
// HEAD, and one with no such entry is a fault of the run. Its proof is the film at each scenario
// of the approved demo scenarios that shows it (forPerson of lib/demo-evidence.cjs).
// failed_scenarios has each scenario whose newest demo-evidence that counts on that commit did
// not pass, with the cause, also one that no criterion rests on. The rows
// are judged against the version of the acceptance criteria that the lock that qory ran locks,
// which must be the approved version of the run's launch snapshot, with its text from that
// snapshot, and criteria_version is its number: the version that qory compares (launchCriteria of
// lib/build.cjs). A run with no launch snapshot, or one whose version is unknown, exits 3. The
// criteria, the demo-evidence and the build ledger are pulled from the run API, as lock --verify
// pulls the lock, because an agent can change the local store: the criteria for their target, which
// the rows are checked against. A pull of the criteria or of the demo-evidence that fails stops
// matrix, so that no failed scenario is left out; a ledger that cannot be pulled gives the family
// unknown. The records of `run
// locked` are read from the artifact folder, where the guard denies an agent's write. The
// model families are those of the models in Build's ledger, and of the Verify reviewers, as
// agentModel of lib/run-lists.cjs reads them. Both files have sensitive_areas, each sensitive
// area that the change of each folder of the run touches, from its base in inputs.json of the
// harness home, with its files, and no such member when it touches none
// (lib/sensitive-areas.cjs). With no base, or a checkout that lacks it,
// matrix writes nothing and exits 3 with the first line "End the run: the sensitive areas of
// the change are unknown.", a fault of the run.
// matrix --no-criteria writes both for a work item with no acceptance criteria
// (criterialess of lib/build.cjs), which has no lock: matrix is empty. matrix --no-lock
// writes both for criteria with no check Tests, which need no lock, so qory ran none
// (launchCriteria of lib/build.cjs): a Demo and a Person criterion get their state as above.
// On the fast track, which records no demo, the proof of a Demo or Person criterion is the
// pictures of the changed pages that Build took for the verified commit (byPages of
// lib/demo-evidence.cjs).
// matrix --person writes nothing. It prints the ids of the approved criteria with the check
// Person and the path of their file, which criteria-checker gets, or the line "No criterion with
// the check Person."
// matrix --tests writes nothing. It prints the line "No criterion with the check Tests." for
// approved criteria with none, which the reviewers of a verification get, else a line with the
// first such criterion.
// It exits 3 outside a run, where nothing can be pulled: with no qory.run_id in inputs.json of
// the harness home, whatever QORY_RUN_ID is. A record counts only with that run ID.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const git = require('../lib/git.cjs');
const { agentModel } = require('../lib/run-lists.cjs');
const secrets = require('../lib/secrets.cjs');
const { appEnd, appStart } = require('../lib/runner.cjs');

// The agents of Verify that matrix reads the model of, and the files that it writes.
const REVIEWERS = ['tamper-reviewer', 'verification-reviewer'];
const FILE = 'verification.json';
// The file of criteria-checker, at the top of the artifact folder, and the states in it.
const RESULTS = 'criteria-results.json';
const STATES = ['met', 'not_met', 'person'];
const VERSION = /^[1-9][0-9]{0,8}$/;
// A model id as the build ledger takes it, and the schema's most characters of a family.
const MODEL = /^[!-~]{1,100}$/;
const MAX_FAMILY = 64;
// The schema's most characters of the evidence of a row.
const MAX_EVIDENCE = 2000;
// The schema's most sentences of look_at.
const MAX_LOOK_AT = 5;

// familyOf returns the family of a model id: the text after the last `/` and after a prefix of
// dotted words, such as us.anthropic., up to the first `-`. A missing, unknown or unreadable
// id gives unknown. No list of families exists, because no mapping from a model id to its
// family does.
function familyOf(id) {
  if (typeof id !== 'string' || !MODEL.test(id) || id === 'unknown') return 'unknown';
  const family = id.slice(id.lastIndexOf('/') + 1).replace(/^(?:[a-z]+\.)+/, '').split('-')[0];
  return family && family.length <= MAX_FAMILY ? family : 'unknown';
}

module.exports = (lib) => {
  const { pull } = lib.lockReader;
  const { Context, MATRIX_RECORD, Missing, TRACK_LISTS, approvedNumber, artifactFolder, byDemo,
    byPages, cleanLine, cut, criteriaVersion, failedScenarios, forPerson, isObject,
    launchCriteria, liveIn, liveLocks, lockDoc, parseJson, withoutMachine, writeJson } = lib;

  // families returns the families of the models of Build's ledger, in the newest
  // version of build-ledger of context, and of the agents of Verify, once each. With no
  // context, because the ledger could not be pulled, the family of its models is unknown. env
  // is the environment of the session.
  function families(context, env) {
    const ledger = context ? context.newest('build-ledger', 'build-ledger.json') : null;
    const data = ledger ? parseJson(ledger.text, `build-ledger version ${ledger.number}`) : null;
    const steps = data && Array.isArray(data.steps) ? data.steps.filter(isObject) : [];
    const models = steps.flatMap((step) => (Array.isArray(step.attempts) ? step.attempts : []))
      .filter(isObject).map((attempt) => attempt.model);
    if (!context) models.push('unknown');
    models.push(...REVIEWERS.map((agent) => agentModel(env, agent)));
    return [...new Set(models.map(familyOf))];
  }

  const secondRuns = require('../lib/second-run.cjs')(lib);
  const { measured, storePictures } = require('../lib/measured.cjs')(lib);
  const starts = require('../lib/start.cjs')(lib);
  const { touchedAreas } = require('../lib/sensitive-areas.cjs')(lib);

  // The evidence of a criterion with the check Tests that is not met, for the member.
  const TEXT = { app: 'The app did not start.', ended: 'The app stopped during the checks.',
    memory: 'Its tests ran out of memory.', time: 'Its tests ran out of time.',
    failed: 'Its tests failed.',
    other: 'Other changed files alter its test result.' };

  // byChecks returns, for entries, the results of the checks of one criterion in one run,
  // { reason } when one did not run for a cause of the run, { state, text, causes } when one
  // shows the criterion not met, or null when each is green. causes names each check and file
  // for Build: matrix prints it and writes it to its record; the row never has it. ended is the
  // cause of an app that ended during the checks of the run (appEnd of lib/runner.cjs), or null:
  // a check that qory stopped then shows the criterion not met. second is true for the second
  // run.
  function byChecks(entries, ended, second = false) {
    const run = second ? 'the second run of' : 'the';
    const Run = second ? 'The second run of' : 'The';
    const shown = (check) => {
      const why = Array.isArray(check.reasons) ? check.reasons.join(' ') : '';
      return `Locked check \`${check.path}\`${why ? `: ${cut(why, 300)}` : '.'}`;
    };
    const notMet = (text, list) => ({ state: 'not_met', text, causes: list.map(shown) });
    if (entries.some((check) => check.install_failed === true)) {
      return { reason: `The dependencies did not install, so ${run} locked checks did not run.` };
    }
    const gone = ended ? entries.filter((check) => check.stopped === true) : [];
    const unrun = entries.find((check) => !gone.includes(check) && (check.no_result === true ||
      !['green', 'red'].includes(check.state) ||
      (Array.isArray(check.reasons) && String(check.reasons[0]).startsWith('not run:'))));
    if (unrun) {
      return { reason: `${Run} locked check \`${unrun.path}\` did not run, so it shows nothing.` };
    }
    if (gone.length) {
      const got = notMet(TEXT.ended, entries.filter((check) => check.state !== 'green' &&
        !gone.includes(check)));
      return { ...got, causes: [ended, ...got.causes] };
    }
    const big = entries.filter((check) => check.oom_killed);
    if (big.length) return notMet(TEXT.memory, big);
    const slow = entries.filter((check) => check.timed_out);
    if (slow.length) return notMet(TEXT.time, slow);
    const red = entries.filter((check) => check.state !== 'green');
    return red.length ? notMet(TEXT.failed, red) : null;
  }

  // withSecond returns got, the state of a criterion by byTests, as the second runs change
  // it: not met when any record of linked has a finding of it. A met criterion is judged again
  // by the second run, as the first run is: not met when down, the cause of its app that did
  // not start, is set, or second, the newest record that counts, has a check that timed out, that
  // ran out of memory, or that qory stopped when its app ended for the cause ended; not proved
  // when second has no result of one of its checks, or when read() returns the reason that second
  // read another start of the run. With no second run that counts, a met criterion cannot be
  // proved, for reason.
  function withSecond(got, { second, linked, read, down, ended }, checks, id, reason) {
    if (!got.state) return got;
    const found = linked.flatMap((one) => secondRuns.againOf(one, checks, id).findings || []);
    if (found.length) return { state: 'not_met', text: TEXT.other, causes: found };
    if (got.state !== 'met') return got;
    if (down) return { state: 'not_met', text: TEXT.app, causes: [down] };
    if (!second) return { reason };
    const again = secondRuns.againOf(second, checks, id);
    if (again.reason) return { reason: again.reason };
    const judged = byChecks(again.entries, ended, true);
    if (judged) return judged;
    const distrust = read();
    return distrust ? { reason: distrust } : got;
  }

  // byTests returns { state, text } of a criterion with a locked check from the checks of the
  // record for id, or { reason } when none has a result, or one did not run for a cause of the
  // run. The text is for the member, and names no check, path or count. ended is as byChecks
  // takes it.
  function byTests(checks, id, locked, ended) {
    const own = checks.filter((check) => isObject(check) && check.criterion === id);
    if (!own.length) return { reason: 'The locked checks have no check of this criterion.' };
    return byChecks(own, ended) ||
      { state: 'met', text: observedOf(locked, id) || 'Its tests pass.' };
  }

  // observedOf returns the observed line of each check of the criterion id in locked, the checks
  // of the lock, once each, or '' for none.
  const observedOf = (locked, id) => [...new Set(locked.filter((check) => isObject(check) &&
    check.criterion === id && typeof check.observed === 'string')
    .map((check) => check.observed))].join(' ');

  // withResult returns the evidence of a criterion with the check Tests: with result, what its
  // checks wrote in the first run, the result, after text, the cause, when it is not met; with
  // no result, text.
  const withResult = ({ state, text }, result) => cut(!result ? text
    : state === 'met' ? result : `${text} ${result}`, MAX_EVIDENCE);

  // stepResults returns { folder } of qory.step_results in $QORY_HARNESS_HOME/inputs.json, the
  // results of the locked checks that qory ran before the session, or { reason } when the run
  // has none, or when the lock that their source.json names is not version number, or cannot
  // be read with its SHA-256: then no record of run locked counts.
  function stepResults(io, number) {
    const why = (cause) => ({ reason: 'No record of run locked can be checked against the ' +
      `step results of the run: ${cause}` });
    try {
      const { steps } = starts.homeStart(io, undefined, undefined, 'matrix');
      if (!steps.folder) return why('inputs.json has no member qory.step_results.');
      const { lockType, readLock } = lib.lockReader;
      const def = lockType(io);
      readLock(io, def, number, 'matrix', { pinned: true });
      return { folder: steps.folder };
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      const lines = [...error.message.split('\n'), ...(error.more || [])];
      return why(cut((lines.length > 1 ? lines.slice(1) : lines).join(' '), 1000));
    }
  }

  // relocked reports whether lock version number, of index.json of locks, replaces the
  // approved version with no approval of its own, as relocks of the type acceptance-lock
  // reports it.
  function relocked(io, locks, approved, number) {
    const artifact = locks.index ? locks.index.artifacts.find((one) =>
      one.type === 'acceptance-lock' && (one.name || 'main') === 'main') : null;
    const at = (wanted) => (artifact ? artifact.versions.find((one) => one.number === wanted)
      : null);
    const [older, newer] = [at(approved), at(number)];
    const def = lib.lockReader.lockType(io);
    return Boolean(older && newer && newer.cancelled !== true &&
      typeof def.lock.relocks === 'function' && def.lock.relocks(io, locks, older, newer));
  }

  // begin returns { runId, root, top, commit, pulled } of a call of matrix: the run, the
  // artifact folder, the checkout, the commit of its HEAD, and the pull of a type.
  function begin(io) {
    const runId = starts.runId(io, 'matrix');
    if (!runId) {
      throw new Missing('Run matrix in a run that qory started.\nWithout a run, no ' +
        'record of run locked is one that Verify made.');
    }
    const root = artifactFolder(io);
    const top = git.top(Missing, io.cwd, io.env);
    const commit = git.head(top, io.env);
    if (!commit) throw new Missing('Run matrix in the checkout of the work.\ngit has no HEAD.');
    // A store that an agent can change counts for nothing: the criteria, the demo evidence and
    // the ledger come from the run API. A pull of the criteria or of the demo evidence that
    // fails exits 3: with no evidence read, a failed scenario would be left out. A ledger
    // that cannot be pulled gives the family unknown.
    const pulled = (type, need) => {
      try {
        return new Context(pull(io, type, null, 'matrix'), 'check', io.home);
      } catch (error) {
        if (need || !(error instanceof Missing)) throw error;
        return null;
      }
    };
    return { runId, root, top, commit, pulled };
  }

  // sensitive returns { sensitive_areas } of the change of each folder of the run, from its
  // base in inputs.json of the harness home, the working folder to commit, or {} when it
  // touches no sensitive area (lib/sensitive-areas.cjs). A base that is not there exits 3 with
  // the fault of the areas: no area may be left out.
  function sensitive(io, { root, top, commit }) {
    const { inputs } = starts.homeStart(io, undefined, undefined, 'matrix');
    const touched = touchedAreas(io, { inputs, qory: starts.homeQory(io, 'matrix'), root, top,
      head: commit });
    return touched.length ? { sensitive_areas: touched } : {};
  }

  // writeDraft writes verification.json for commit, with the failed scenarios of the evidence
  // of demos and the sensitive areas of the change, and its record, for the lock version lock.
  // With no number, the file has no criteria_version. causes maps a criterion that is not met to
  // the lines of its cause.
  // standIns has the systems that a stand-in replaced for a met criterion, once each: look_at
  // has a line for each, which look-at keeps, but the last of 5 when the writer has a sentence.
  function writeDraft(io, call, draft) {
    const { root, commit, pulled } = call;
    const { lock, number, matrix, demos, causes = new Map(), standIns = [] } = draft;
    const ledger = draft.ledger === undefined ? pulled('build-ledger', false) : draft.ledger;
    const failed = failedScenarios(demos, commit);
    const areas = sensitive(io, call);
    const lines = standIns.length ? { look_at: standIns.slice(0, MAX_LOOK_AT)
      .map((system) => `Not tested with the real ${system}.`) } : {};
    writeJson(path.join(root, FILE), { target_version: commit,
      ...(number === undefined ? {} : { criteria_version: number }),
      matrix, failed_scenarios: failed,
      model_families: families(ledger, io.env), ...areas, ...lines });
    writeJson(path.join(root, MATRIX_RECORD), { commit, lock,
      matrix: matrix.map(({ criterion, state, evidence, proof, stand_ins: replaced }) => ({
        criterion, state, ...(evidence ? { evidence } : {}), ...(proof ? { proof } : {}),
        ...(replaced ? { stand_ins: replaced } : {}),
        ...(causes.has(criterion) ? { cause: causes.get(criterion) } : {}) })),
      failed_scenarios: failed.map((one) => one.scenario), ...areas, ...lines });
  }

  // noCriteria is matrix --no-criteria.
  function noCriteria(io) {
    const call = begin(io);
    writeDraft(io, call, { lock: null, matrix: [], demos: call.pulled('demo-evidence', true) });
    io.print([], `No acceptance criteria at ${call.commit.slice(0, 8)}.`);
    return 0;
  }

  // launchedCriteria returns launchCriteria, or throws Missing with no launch snapshot.
  function launchedCriteria(io) {
    const launched = launchCriteria(io, 'matrix', 'any');
    if (!launched) {
      throw new Missing('Run matrix in a run that Qory Apiary started from the work item.',
        ['inputs.json of the harness home names no launch snapshot.']);
    }
    return launched;
  }

  // person is matrix --person.
  function person(io) {
    const { text, file } = launchedCriteria(io);
    const ids = liveIn(text).filter((one) => one.check === 'Person').map((one) => one.id);
    io.out.write(ids.length ? `Check ${ids.join(', ')} of ${file}\n`
      : 'No criterion with the check Person.\n');
    return 0;
  }

  // checkedOf returns the { state, text } of the criterion id in RESULTS of root, the artifact
  // folder, or { reason } when it has none for commit or a key in its line. machines is as
  // withoutMachine takes it, and env is the environment of the session.
  function checkedOf(root, id, commit, machines, env) {
    let data = null;
    try {
      data = JSON.parse(fs.readFileSync(path.join(root, RESULTS), 'utf8'));
    } catch {
      return { reason: `${RESULTS} does not exist or is no JSON.` };
    }
    if (!isObject(data) || data.commit !== commit) {
      return { reason: `${RESULTS} is not of the verified commit, ${commit}.` };
    }
    const row = Array.isArray(data.criteria)
      ? data.criteria.find((one) => isObject(one) && one.criterion === id) : null;
    const text = row && typeof row.evidence === 'string'
      ? withoutMachine(machines, cleanLine(row.evidence)).trim() : '';
    if (!text || !STATES.includes(row.state)) {
      return { reason: `${RESULTS} has no entry with a state and evidence for ${id}.` };
    }
    if (secrets.scanLine(text, secrets.secretValues(env))) {
      return { reason: `The line for ${id} in ${RESULTS} has a key.` };
    }
    return { state: row.state, text: cut(text, MAX_EVIDENCE) };
  }

  // tests is matrix --tests.
  function tests(io) {
    const tested = liveIn(launchedCriteria(io).text).find((one) => one.check === 'Tests');
    io.print([], tested ? `${tested.id} has the check Tests.`
      : 'No criterion with the check Tests.');
    return 0;
  }

  // pullLocks pulls the locks, which relocked reads; a pull of the lock that fails exits 3. A
  // plain pull fetches one version of the lock (the approved one, or the newest), so each
  // other live lock of index.json that the store lacks is pulled by its number.
  // shortcut: it pulls every live lock, one call each, and the questions, which the target
  // of the criteria read before it became the approved version alone; replace it when
  // relocked lists the versions that it reads.
  function pullLocks(io) {
    const locks = new Context(pull(io, 'acceptance-lock', null, 'matrix'), 'check', io.home);
    for (const one of liveLocks(locks)) {
      if (lockDoc(locks, one.number) === null) pull(io, 'acceptance-lock', one.number, 'matrix');
    }
    return locks;
  }

  // run is matrix --version <version>, or matrix --no-lock with version null.
  function run(io, version) {
    const call = begin(io);
    const { runId, root, top, commit, pulled } = call;
    const locks = version === null ? null : pullLocks(io);
    try {
      pull(io, 'questions', null, 'matrix');
    } catch (error) {
      // A work item may have no questions, and then there is nothing to pull.
      if (!(error instanceof Missing)) throw error;
    }
    const context = pulled('acceptance-criteria', true);
    const finds = [];
    const probe = { context, did() {}, find: (line) => finds.push(line) };
    const judged = criteriaVersion(probe, 'the verification', io, 'matrix', true,
      version === null);
    if (!judged) throw new Missing(finds[0]);
    const { live } = judged;
    const number = Number(version);
    // The lock that Verify checks is the approved one, or a newer lock of its criteria version
    // that the run made again by itself, as lock --verify checks (relocks of the type
    // acceptance-lock).
    const approved = locks && approvedNumber(context, 'acceptance-lock');
    if (locks && approved !== number && !relocked(io, locks, approved, number)) {
      throw new Missing('Pass --version the approved acceptance-lock version.',
        [approved === null ? 'acceptance-lock has no approved version.'
          : `Version ${approved} is the approved one, not ${number}.`]);
    }
    // The demo evidence is pulled once, for a criterion with a demo check and for the failed
    // scenarios, before matrix writes a file; with a criterion with the check Person, the
    // approved demo scenarios first, whose Shows: lines list the scenarios that show it.
    let demos;
    const evidence = () => {
      if (demos === undefined) {
        if (live.some((one) => one.check === 'Person')) {
          const store = pull(io, 'demo-scenarios', null, 'matrix');
          const accepted = approvedNumber(new Context(store, 'check', io.home),
            'demo-scenarios');
          if (accepted !== null) pull(io, 'demo-scenarios', accepted, 'matrix');
        }
        demos = pulled('demo-evidence', true);
      }
      return demos;
    };
    // Each record counts only with its results in the step results of the run. An app that
    // did not start for a pass, as the step results show, makes each criterion with the check
    // Tests that it reaches not met, with the cause for Build. So does an app that ended during
    // the checks of a pass, for each criterion with a check that qory then stopped.
    const steps = locks ? stepResults(io, number) : { reason: 'The work item has no lock.' };
    const down = (pass) => (steps.folder ? appStart(steps.folder, pass) : null);
    const ended = (pass) => (steps.folder ? appEnd(steps.folder, pass) : null);
    const unproven = (one, pass) => steps.reason ||
      secondRuns.unproven(steps.folder, one, pass);
    const newest = locks && secondRuns.firstRun(root, number, commit, runId);
    const firstWhy = newest && unproven(newest, 'first');
    const record = firstWhy ? null : newest;
    const latest = record &&
      secondRuns.secondRun(root, record, number, commit, runId);
    const secondWhy = latest && unproven(latest, 'second');
    const second = secondWhy ? null : latest;
    // The bases of second are computed again once, for the first met criterion that rests on
    // it.
    let distrust;
    const runs = { second, down: down('second'), ended: ended('second'), linked: record
      ? secondRuns.linkedRuns(root, record, number, commit, runId)
        .filter((one) => !unproven(one, 'second')) : [],
    read: () => {
      if (distrust === undefined) distrust = secondRuns.readOf(io, second, number, top);
      return distrust;
    } };
    const noSecond = secondWhy || `No clean record of run locked --second-run of version ` +
      `${number} on ${commit.slice(0, 12)} compares the newest first run.`;
    const lockData = locks && lockDoc(locks, number);
    const locked = lockData && Array.isArray(lockData.checks) ? lockData.checks : [];
    const matrix = [];
    const causes = new Map();
    const fixes = [];
    const taken = new Map();
    const standIns = new Set();
    // On the fast track, the ledger of Build, whose steps name the pictures they pushed.
    const ledger = starts.runTrack(io, 'matrix') === TRACK_LISTS.track
      ? pulled('build-ledger', true) : undefined;
    for (const criterion of live) {
      const demo = /^Demo: (.+)$/.exec(criterion.check || '');
      const checked = criterion.check === 'Person';
      let got;
      const first = demo || checked ? null : down('first');
      if (checked) {
        got = { ...checkedOf(root, criterion.id, commit, context.machine, io.env),
          proof: ledger ? byPages(evidence(), ledger, commit).proof
            : forPerson(evidence(), criterion.id, commit) };
      } else if (demo && ledger) got = byPages(evidence(), ledger, commit);
      else if (demo) got = byDemo(evidence(), criterion.id, demo[1].trim(), commit);
      else if (first) got = { state: 'not_met', text: TEXT.app, causes: [first] };
      else if (record) {
        got = withSecond(byTests(record.checks, criterion.id, locked, ended('first')), runs,
          record.checks, criterion.id, noSecond);
      }
      else {
        got = { reason: firstWhy || `The newest record of run locked of version ${number} on ` +
          `${commit.slice(0, 12)} is no clean run of every check.` };
      }
      // A criterion that the run cannot prove is a fault of the run, which no Build round
      // fixes: the session stops the run with this line (workflow-verify-implementation).
      if (!got.state) {
        throw new Missing(`Report to a member: the run could not prove ${criterion.id}.\n` +
          got.reason);
      }
      if (got.causes) {
        causes.set(criterion.id, got.causes);
        fixes.push([`Fix ${criterion.id} in Build: ${got.text}`, ...got.causes].join('\n'));
      }
      for (const system of got.standIns || []) standIns.add(system);
      if (!demo && !checked && record) {
        const { text, pictures } = measured(io, context, steps.folder, record.checks,
          criterion.id);
        got.text = withResult(got, text);
        taken.set(criterion.id, pictures);
      }
      matrix.push({ criterion: criterion.id, state: got.state,
        ...(got.text ? { evidence: got.text } : {}),
        ...(got.proof && got.proof.length ? { proof: got.proof } : {}),
        ...(got.standIns && got.standIns.length ? { stand_ins: got.standIns } : {}) });
    }
    const kept = storePictures(root, taken);
    for (const row of matrix) {
      const files = kept.get(row.criterion);
      if (files) row.proof = files.map((file) => ({ type: 'screenshot', file }));
    }
    writeDraft(io, call, { lock: locks ? number : null, number: judged.number, matrix,
      demos: evidence(), causes, ledger, standIns: [...standIns] });
    const count = (state) => matrix.filter((row) => row.state === state).length;
    const people = count('person') ? `, ${count('person')} for a person to judge` : '';
    if (kept.size) fixes.push('Push the pictures of the checks before the verification.');
    io.print(fixes,
      `${count('met')} met, ${count('not_met')} not met${people} at ${commit.slice(0, 8)}.`);
    return 0;
  }

  return {
    matrix: {
      usage: ['matrix --version <N>', 'matrix --no-lock', 'matrix --no-criteria',
        'matrix --tests', 'matrix --person'],
      args: (io, flag, rest) => ((flag === '--version' && rest.length === 1 &&
        VERSION.test(rest[0])) || (['--no-criteria', '--no-lock', '--tests',
        '--person'].includes(flag) && !rest.length) ? null : 'Give matrix --version with the ' +
        'approved lock version, --no-lock, --no-criteria, --tests or --person.'),
      run: (io, flag, rest) => {
        if (flag === '--no-criteria') return noCriteria(io);
        if (flag === '--tests') return tests(io);
        if (flag === '--person') return person(io);
        return run(io, flag === '--no-lock' ? null : rest[0]);
      },
    },
  };
};

module.exports.familyOf = familyOf;
