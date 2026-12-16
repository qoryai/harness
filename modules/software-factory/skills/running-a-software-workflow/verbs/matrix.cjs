// matrix: writes the draft verification.json of Verify from records, so that no agent types a
// state, and .reports/matrix-record.json, which check verification reads. matrix --version
// <N> takes the newest record of `run locked` for lock version N on the commit of HEAD,
// whatever its criteria, and uses it only when it is a full, clean run with results; a
// criterion with a locked check is met when each of its checks is green, not met when one is
// red, and not verified when the record has no result for it. The newest record of the
// second run of that record, `run locked --second-run`, changes the state: a check whose
// result differs between the two runs, or a binary file beside it, makes its criterion not
// met, and a met criterion with no such record, or with no result of the second run, is not
// verified (lib/second-run.cjs). A finding of any record of the second run of that first
// record makes its criterion not met, so a later green record hides no red one. A met
// criterion is verified only when matrix computes the bases of the newest record again, from
// the lock and $QORY_HARNESS_HOME/inputs.json, and they are the same (readOf of
// lib/second-run.cjs). A record counts only when each result that it judged is in the step
// results of qory.step_results, with the SHA-256 that it records (unproven), so a record that
// the session wrote before the results counts for nothing; a check with no result in the step
// results is not verified. A record of a second run is never a first record. A
// criterion with a demo check reads the newest demo-evidence of the scenario with that
// title. failed_scenarios has each scenario whose newest demo-evidence on that commit did not
// pass, with the cause, also one that no criterion rests on. The rows are judged against the
// version of the acceptance criteria that the lock that qory ran locks, which must be the
// approved version of the run's launch snapshot, with its text from that snapshot, and
// criteria_version is its number: the version that qory compares (launchCriteria of
// lib/build.cjs). A run with no launch snapshot, or one whose version is unknown, exits 3.
// The criteria, the demo-evidence and the build ledger are pulled from the run API, as lock
// --verify pulls the lock, because an agent can change the local store: the criteria for
// their target, which the rows are checked against. A pull of the criteria or
// of the demo-evidence that fails stops matrix, so that no failed scenario is left out; a
// ledger that cannot be pulled gives the family unknown. The records of `run
// locked` are read from the artifact folder, where the guard denies an agent's write. The
// model families are those of the models in Build's ledger, and of the Verify reviewers: the
// model: line of their agent files, else the model of the settings.json in the plugin folder
// or beside it, else unknown; on Codex, the model of their agents/<agent>.toml, else of
// config.toml; as lib/models.cjs reads them.
// matrix --no-criteria writes both for a work item with no acceptance criteria
// (changeDescription of lib/build.cjs), which has no lock: matrix and not_verified are empty.
// It exits 3 for any other work item, so that no missing criteria and no missing lock pass.
// It exits 3 outside a run, where nothing can be pulled: with no qory.run_id in inputs.json of
// the harness home, whatever QORY_RUN_ID is. A record counts only with that run ID.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const git = require('../lib/git.cjs');

// The agents of Verify that matrix reads the model of, and the files that it writes.
const REVIEWERS = ['tamper-reviewer', 'verification-reviewer'];
const FILE = 'verification.json';
const VERSION = /^[1-9][0-9]{0,8}$/;
// A model id as the build ledger takes it, and the schema's most characters of a family.
const MODEL = /^[!-~]{1,100}$/;
const MAX_FAMILY = 64;

// familyOf returns the family of a model id: the text after the last `/`, up to the first `-`.
// A missing, unknown or unreadable id gives unknown. No list of families exists, because no
// mapping from a model id to its family does.
function familyOf(id) {
  if (typeof id !== 'string' || !MODEL.test(id) || id === 'unknown') return 'unknown';
  const family = id.slice(id.lastIndexOf('/') + 1).split('-')[0];
  return family && family.length <= MAX_FAMILY ? family : 'unknown';
}

module.exports = (lib) => {
  const { pull } = lib.lockReader;
  const { Context, MATRIX_RECORD, Missing, agentModel, approvedNumber, artifactFolder,
    changeDescription, cut, criteriaVersion, isObject, liveLocks, lockDoc, parseJson, plainLine,
    plural, writeJson } = lib;

  // families returns the families of the models of Build's ledger, in the newest
  // version of build-ledger of context, and of the agents of Verify, once each. With no
  // context, because the ledger could not be pulled, the family of its models is unknown. env
  // is the environment of the session.
  function families(context, plugin, env) {
    const ledger = context ? context.newest('build-ledger', 'build-ledger.json') : null;
    const data = ledger ? parseJson(ledger.text, `build-ledger version ${ledger.number}`) : null;
    const steps = data && Array.isArray(data.steps) ? data.steps.filter(isObject) : [];
    const models = steps.flatMap((step) => (Array.isArray(step.attempts) ? step.attempts : []))
      .filter(isObject).map((attempt) => attempt.model);
    if (!context) models.push('unknown');
    models.push(...REVIEWERS.map((agent) => agentModel(plugin, agent, env)));
    return [...new Set(models.map(familyOf))];
  }

  const secondRuns = require('../lib/second-run.cjs')(lib);
  const starts = require('../lib/start.cjs')(lib);

  // withSecond returns got, the state of a criterion by byTests, as the second runs change
  // it: not met with each finding of any record of linked first in its evidence; else a met
  // criterion is not verified when second, the newest record that counts, has no result of
  // one of its checks, or when read() returns the reason that second read another start of
  // the run. A criterion that the first run shows as not met stays not met. With no second
  // run that counts, a met criterion is not verified, for reason.
  function withSecond(got, { second, linked, read }, checks, id, reason) {
    if (!got.state) return got;
    const findings = [...new Set(linked.flatMap((one) =>
      secondRuns.againOf(one, checks, id).findings || []))];
    if (findings.length) {
      return { state: 'not_met', text: cut([...findings, got.text].join(' '), 2000) };
    }
    if (got.state !== 'met') return got;
    if (!second) return { reason };
    const found = secondRuns.againOf(second, checks, id);
    if (found.reason) return { reason: found.reason };
    const distrust = read();
    return distrust ? { reason: distrust } : got;
  }

  // byTests returns { state, text } of a criterion with a locked check from the checks of the
  // record for id, or { reason } when none has a result, the install of one failed, one did
  // not run, or one has no result in the step results.
  function byTests(checks, id) {
    const own = checks.filter((check) => isObject(check) && check.criterion === id);
    if (!own.length) return { reason: 'The locked checks have no check of this criterion.' };
    if (own.some((check) => check.state === 'red' && check.install_failed === true)) {
      return { reason: `The dependencies did not install, so the check of ${id} did not run: ` +
        'read its install log.' };
    }
    const unrun = own.find((check) => check.state === 'red' && (check.no_result === true ||
      (Array.isArray(check.reasons) && String(check.reasons[0]).startsWith('not run:'))));
    if (unrun) {
      return { reason: `The locked check \`${unrun.path}\` did not run, so it shows nothing.` };
    }
    const sentence = (check) => {
      if (check.state === 'green') {
        return `Locked check \`${check.path}\` passed: exit ${check.exit}, ` +
          `${plural(check.counts ? check.counts.tests : 0, 'test')}.`;
      }
      const counts = check.counts ? `, ${check.counts.failed} of ` +
        `${plural(check.counts.tests, 'test')} failed` : '';
      if (check.timed_out) {
        return `Locked check \`${check.path}\` timed out after ${check.seconds} s.`;
      }
      return `Locked check \`${check.path}\` failed: exit ${check.exit}${counts}.`;
    };
    return { state: own.every((check) => check.state === 'green') ? 'met' : 'not_met',
      text: cut(own.map(sentence).join(' '), 2000) };
  }

  // demosOf returns the newest demo-evidence of each scenario in the store, as { scenario,
  // data }, in the order of the scenario names. A withdrawn scenario has none. A pull gives a
  // type with no version no folder, so only a store with no such folder has no evidence; a
  // folder that cannot be read stops matrix.
  function demosOf(context) {
    let names = [];
    try {
      names = fs.readdirSync(path.join(context.store, 'demo-evidence'));
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw new Missing('Run `qory artifact pull demo-evidence`, then matrix again.\nThe ' +
        `folder demo-evidence of the pulled artifacts cannot be read: ${error.code}.`);
    }
    return names.filter((name) => /^scenario-[1-9][0-9]?$/.test(name)).sort().flatMap((name) => {
      const found = lib.newestNamed(context, 'demo-evidence', name, `${name}.json`);
      const data = found ? parseJson(found.text, `demo-evidence ${name}`) : null;
      return isObject(data) ? [{ scenario: name, data }] : [];
    });
  }

  // demoNamed returns the entries of demosOf for the title that title names.
  const demoNamed = (context, title) => demosOf(context)
    .filter((one) => one.data.title === title);

  // failedScenarios returns failed_scenarios of the verification: { scenario, cause } of each
  // scenario whose newest demo-evidence is of commit and has a verdict other than passed, also
  // one that no criterion rests on. The cause is the sentence of failedText.
  const failedScenarios = (context, commit) => demosOf(context)
    .filter((one) => one.data.commit === commit && one.data.verdict !== 'passed')
    .map((one) => ({ scenario: one.scenario, cause: failedText(one) }));

  // failedText returns the sentence for a demo that failed, such as "The demo of scenario-1
  // failed in step 2 (setup): The app did not start." Build reads it in the row of the matrix.
  // It has the scenario, the step, the class and the finding of that step, as one plain line,
  // so that the text keeps the bound of the schema.
  function failedText({ scenario, data }) {
    const step = (Array.isArray(data.steps) ? data.steps : [])
      .find((one) => isObject(one) && one.verdict === 'failed');
    const finding = step && typeof step.finding === 'string'
      ? plainLine(step.finding).replace(/[\s.]+$/, '') : '';
    return cut(`The demo of ${scenario} failed${step ? ` in step ${step.step}` : ''}` +
      `${data.class ? ` (${data.class})` : ''}${finding ? `: ${finding}` : ''}.`, 2000);
  }

  // byDemo returns { state, text } of a criterion with the check `Demo: <title>` from the
  // demo-evidence of the scenario with that title on commit, or { reason }.
  function byDemo(context, title, commit) {
    const found = demoNamed(context, title);
    if (!found.length) return { reason: 'The run has no demo evidence of its scenario.' };
    const bad = found.find((one) => one.data.commit !== commit);
    if (bad) {
      return { reason: `The demo evidence of ${bad.scenario} is of another commit than the ` +
        'verified one.' };
    }
    const failed = found.find((one) => one.data.verdict !== 'passed');
    if (failed) {
      return { state: 'not_met', text: failedText(failed) };
    }
    const shown = found.find((one) => one.data.evidence === 'film' ||
      one.data.evidence === 'pictures');
    if (!shown) {
      return { reason: `The demo of ${found[0].scenario} passed with no film and no pictures.` };
    }
    // Qory Apiary links "scenario <N>", with a space, to the evidence of scenario-<N>.
    return { state: 'met', text: `${shown.data.evidence === 'film' ? 'Demo video' : 'Pictures'}: ` +
      `${shown.scenario.replace(/^scenario-/, 'scenario ')}` };
  }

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

  // writeDraft writes verification.json for commit, with the failed scenarios of the evidence
  // of demos, and its record, for the lock version lock. With no number, the file has no
  // criteria_version.
  function writeDraft(io, { root, commit, pulled }, draft) {
    const { lock, number, matrix, notVerified, demos } = draft;
    const failed = failedScenarios(demos, commit);
    writeJson(path.join(root, FILE), { target_version: commit,
      ...(number === undefined ? {} : { criteria_version: number }),
      matrix, not_verified: notVerified, failed_scenarios: failed,
      model_families: families(pulled('build-ledger', false), io.plugin, io.env) });
    writeJson(path.join(root, MATRIX_RECORD), { commit, lock,
      matrix: matrix.map(({ criterion, state }) => ({ criterion, state })),
      not_verified: notVerified.map((one) => one.criterion),
      failed_scenarios: failed.map((one) => one.scenario) });
  }

  // noCriteria is matrix --no-criteria.
  function noCriteria(io) {
    const call = begin(io);
    const context = call.pulled('acceptance-criteria', true);
    if (changeDescription(context) === null) {
      throw new Missing('Give matrix --version with the approved acceptance-lock version.',
        ['The work item has acceptance criteria, or it has no change description.']);
    }
    writeDraft(io, call, { lock: null, matrix: [], notVerified: [],
      demos: call.pulled('demo-evidence', true) });
    io.print([], `Wrote ${FILE} for ${call.commit.slice(0, 12)}: the work item has no ` +
      'acceptance criteria.');
    return 0;
  }

  function run(io, version) {
    const call = begin(io);
    const { runId, root, top, commit, pulled } = call;
    // relocked reads the locks, so they are pulled; a pull of the lock that fails exits 3. A
    // plain pull fetches one version of the lock (the approved one, or the newest), so each
    // other live lock of index.json that the store lacks is pulled by its number.
    // shortcut: it pulls every live lock, one call each, and the questions, which the target
    // of the criteria read before it became the approved version alone; replace it when
    // relocked lists the versions that it reads.
    const locks = new Context(pull(io, 'acceptance-lock', null, 'matrix'), 'check', io.home);
    for (const one of liveLocks(locks)) {
      if (lockDoc(locks, one.number) === null) pull(io, 'acceptance-lock', one.number, 'matrix');
    }
    try {
      pull(io, 'questions', null, 'matrix');
    } catch (error) {
      // A work item may have no questions, and then there is nothing to pull.
      if (!(error instanceof Missing)) throw error;
    }
    const context = pulled('acceptance-criteria', true);
    const finds = [];
    const probe = { context, did() {}, find: (line) => finds.push(line) };
    const judged = criteriaVersion(probe, 'the verification', io, 'matrix', true);
    if (!judged) throw new Missing(finds[0]);
    const { live } = judged;
    const number = Number(version);
    // The lock that Verify checks is the approved one, or a newer lock of its criteria version
    // that the run made again by itself, as lock --verify checks (relocks of the type
    // acceptance-lock).
    const approved = approvedNumber(context, 'acceptance-lock');
    if (approved !== number && !relocked(io, locks, approved, number)) {
      throw new Missing('Pass --version the approved acceptance-lock version.',
        [approved === null ? 'acceptance-lock has no approved version.'
          : `Version ${approved} is the approved one, not ${number}.`]);
    }
    // The demo evidence is pulled once, for a criterion with a demo check and for the failed
    // scenarios, before matrix writes a file.
    let demos;
    const evidence = () => {
      if (demos === undefined) demos = pulled('demo-evidence', true);
      return demos;
    };
    // Each record counts only with its results in the step results of the run.
    const steps = stepResults(io, number);
    const unproven = (one, pass) => steps.reason ||
      secondRuns.unproven(steps.folder, one, pass);
    const newest = secondRuns.firstRun(root, number, commit, runId);
    const firstWhy = newest && unproven(newest, 'first');
    const record = firstWhy ? null : newest;
    const latest = record &&
      secondRuns.secondRun(root, record, number, commit, runId);
    const secondWhy = latest && unproven(latest, 'second');
    const second = secondWhy ? null : latest;
    // The bases of second are computed again once, for the first met criterion that rests on
    // it.
    let distrust;
    const runs = { second, linked: record
      ? secondRuns.linkedRuns(root, record, number, commit, runId)
        .filter((one) => !unproven(one, 'second')) : [],
    read: () => {
      if (distrust === undefined) distrust = secondRuns.readOf(io, second, number, top);
      return distrust;
    } };
    const noSecond = secondWhy || `No clean record of run locked --second-run of version ` +
      `${number} on ${commit.slice(0, 12)} compares the newest first run.`;
    const matrix = [];
    const notVerified = [];
    for (const criterion of live) {
      const demo = /^Demo: (.+)$/.exec(criterion.check || '');
      let got;
      if (demo) got = byDemo(evidence(), demo[1].trim(), commit);
      else if (record) {
        got = withSecond(byTests(record.checks, criterion.id), runs, record.checks,
          criterion.id, noSecond);
      }
      else {
        got = { reason: firstWhy || `The newest record of run locked of version ${number} on ` +
          `${commit.slice(0, 12)} is no clean run of every check.` };
      }
      if (got.state) matrix.push({ criterion: criterion.id, state: got.state, evidence: got.text });
      else notVerified.push({ criterion: criterion.id, reason: got.reason });
    }
    writeDraft(io, call, { lock: number, number: judged.number, matrix, notVerified,
      demos: evidence() });
    const met = matrix.filter((row) => row.state === 'met').length;
    io.print([], `Wrote ${FILE} for ${commit.slice(0, 12)}: ${met} met, ${matrix.length - met} ` +
      `not met, ${notVerified.length} not verified.`);
    return 0;
  }

  return {
    matrix: {
      usage: ['matrix --version <N>', 'matrix --no-criteria'],
      args: (io, flag, rest) => ((flag === '--version' && rest.length === 1 &&
        VERSION.test(rest[0])) || (flag === '--no-criteria' && !rest.length) ? null
        : 'Give matrix --version with the approved acceptance-lock version, or --no-criteria.'),
      run: (io, flag, rest) => (flag === '--no-criteria' ? noCriteria(io) : run(io, rest[0])),
    },
  };
};

module.exports.familyOf = familyOf;
