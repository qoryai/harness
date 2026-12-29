// demo: the demo scripts of Build, one for each approved demo scenario.
//
//   demo check [<scenario>] [--inputs <path>] [--artifacts <folder>]
//                         reads the approved demo scenarios. With a scenario that is not
//                         removed and no demo surface in the composed harness (readDemoSurface
//                         of core), it exits 1 with the fix. Otherwise it checks the script of
//                         each scenario, the draft <folder>/.demo/<scenario>.json, else the
//                         pushed one, against the scenario: a title, an intro, a step title
//                         or an expected result that differs by one character, a Starting
//                         state that changed since the version in source, an action that
//                         the action schema of the demo surface refuses, and, on a surface
//                         whose address is a url, an open of the setup, the sign-in, that is no
//                         page under the App address of the build plan. It prints the fix
//                         first for each fault, and the line "Load the skill <skill> of module
//                         <module>." of the demo surface. A script that differs
//                         from the one that its newest done script step of the build ledger
//                         froze is a correction: the third one is a fault, and the first and the
//                         second print the line "Start check-reviewer". A frozen script that
//                         the newest demo evidence faults as failed with the class script is a
//                         fault too, and the fix is a correction, with the finding, the cause
//                         and the path of that evidence. So is one that the evidence faults
//                         with the class product when a done step fix:<id> of Build disputed
//                         it: the developer found the app right. A pushed script that differs
//                         from that script and has no draft is a fault. With no scenario, it
//                         also reads the open-findings.json beside --inputs and the points of
//                         a verdict of a later stage that returned the work item, for those
//                         that only the failed demo of a scenario caused. For the class
//                         script, or a disputed failure of the class product, and a newer
//                         script with no fault, it prints "Start no developer for <ids>: the
//                         script of <scenario> was corrected.", and for the class product
//                         "Give the developer of <ids> the cause of the failed demo of
//                         <scenario>.", with the path, and the cause if any. When no other
//                         blocking finding or point is open beside those of corrected scripts,
//                         it prints ONLY_SCRIPTS, so that the session makes no commit and the
//                         review of the commit still counts. Its last line
//                         lists the scenarios that have no demo script yet, else counts the
//                         faults. With a scenario, it checks that scenario's script alone.
//                         The finding of a scenario that no evidence of the newest return has,
//                         as when qory returned the work item before the first session of
//                         Verify, is treated as the class product, with the text of the finding
//                         as the cause.
//   demo write <scenario> builds <folder>/.demo/<scenario>.json from the approved scenario and
//                         the actions in <folder>/.demo/<scenario>.actions.json, which the
//                         demo author writes: the title, the intro, the expected result of each
//                         step and the version of the scenarios are the script's, so no
//                         agent types them, stand_ins is the list of the actions
//                         file, [] included, and variables lists AGENT_ and the name of each
//                         variable that a type action types. It checks the result against the
//                         schema of demo-script, and prints a finding for each fault, with the
//                         last line "Wrote no demo script.".
//   demo run <scenario> [--inputs <path>] [--artifacts <folder>]
//                         runs <folder>/.demo/<scenario>.json once with video off, through the
//                         replay program of the demo surface: the serve command of the build
//                         plan starts the app, the setup signs in, and each step runs its
//                         actions. With a replay program that stores frames, it leaves those
//                         of each step in <folder>/.demo/<scenario>-frames/ and prints that
//                         folder: step-<N>-start.jpg, step-<N>-before-<A>.jpg and
//                         step-<N>-reached.jpg, as film frames takes them. The folder has
//                         only the frames of the last run, and goes when that run failed. It
//                         prints the sha256 of the script, which the session passes to step
//                         end as the freeze of the script, or the fix first for an action that fails, with the last
//                         line "Ran <scenario> with video off: it failed in <where>.".
//   demo surface         prints the demo surface of the composed harness: its name and
//                         module, the kind of its address, the references of its action
//                         schema and its replay program in the modules folder, and last
//                         the line "Load the skill <skill> of module <module>.". Before
//                         that line, "What a demo can show:" has the description of the
//                         action schema and that of each action, for the agents that write
//                         or judge a demo.
//
// Each form exits 0 with its answer, the faults included. demo check and demo surface exit 1
// with no demo surface, and a form exits 1 for a scenario that is not in the approved demo
// scenarios.
// demo check and demo write read the newest version of the demo scenarios that a person
// accepted, as the check of demo-script in a session does. Only demo run runs the replay
// program of the demo surface. Exit 3 means that the artifacts are missing or unreadable, or
// that the app or the tool of the surface, such as a browser, did not run.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { shotsOf } = require('../lib/capture.cjs');
const { takeInputs, takeValue } = require('../lib/limits.cjs');
const { ARTIFACTS_USAGE } = require('../lib/start.cjs');
const { INPUTS_USAGE } = require('./run.cjs');

// The line for a session with nothing to repair but demo scripts, which it corrected.
const ONLY_SCRIPTS = 'Fix no finding left unfixed: only a demo script was at fault.';
const USAGE = 'Give demo check or demo surface, or demo write or demo run with a scenario id.';

module.exports = (lib) => {
  const { Context, DEMO_FOLDER: FOLDER, MAX_BYTES, Missing, NO_SURFACE,
    acceptedScenarios, artifactFolder, boundedText, cleanLine, cut, doneRows, draftScript,
    failedStart, failedStep, failedSteps, isObject, newestNamed, plural, readLedger,
    runVariables, scenarios, scriptErrors, scriptFindings, sha256, short, spent, stepRows,
    surfaceOf, within, writeJson } = lib;
  const checks = require('../lib/preflight.cjs')(lib);
  const { fetcher } = require('../lib/stored-locks.cjs')(lib);

  // readScenarios returns { root, number, live } of the demo scenarios that a person
  // accepted, as acceptedScenarios reads them: the version number and each scenario that is
  // not removed, or null for number and [] when no version exists.
  function readScenarios(io) {
    const root = artifactFolder(io);
    const version = acceptedScenarios(io);
    if (!version) return { root, number: null, live: [] };
    const live = scenarios(version.text).filter((one) => one.id && !one.removed);
    return { root, number: version.number, live };
  }

  // loadLine returns the line of the skill of surface, the demo surface, that the demo author
  // loads.
  const loadLine = (surface) => `Load the skill ${surface.skill} of module ${surface.module}.`;

  // scripted returns the ids of the scenarios of root that have a demo script that counts.
  function scripted(root, io) {
    const context = new Context(root, 'check', io.home);
    return new Set((context.index ? context.index.artifacts : [])
      .filter((one) => isObject(one) && one.type === 'demo-script' &&
        !context.withdrawn('demo-script', one.name || 'main') &&
        context.counted('demo-script', one.name || 'main') !== null)
      .map((one) => one.name));
  }

  // options returns { inputs, artifacts, rest } of the arguments, each undefined when it is not
  // given, or { problem }, the line of wrong arguments.
  function options(args) {
    const { inputs, rest: other } = takeInputs(args);
    if (inputs === null) return { problem: INPUTS_USAGE };
    const { value: artifacts, rest } = takeValue(other, '--artifacts');
    if (artifacts === null) return { problem: ARTIFACTS_USAGE };
    return { inputs, artifacts, rest };
  }

  // addressOf returns the App address of the build plan in --inputs or --artifacts, else in
  // the artifact folder, or null when there is no plan or it has no address. The sign-in of
  // a script is checked against it only then. In a run with no --inputs, startOnly stops demo
  // check before it reads a build plan.
  // shortcut: with no readable build plan or no App address, the sign-in is not compared; the
  // run of demo run still loads only pages of the origin of the app, so replace this with a
  // refusal when a Build session can start with no plan.
  function addressOf(io, given) {
    const starts = require('../lib/start.cjs')(lib);
    starts.startOnly(io, given.inputs, 'demo check');
    try {
      const start = starts.readStart(io.cwd, given.inputs, io.env);
      return lib.readPlan(starts.planIo(io, given.artifacts, start), { none: true }).address;
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      return null;
    }
  }

  // pushedFile returns the path in the artifact folder of the newest version of the demo script
  // of id that counts.
  const pushedFile = (root, io, id) => path.join('demo-script', id, `v${new Context(root,
    'check', io.home).counted('demo-script', id)}`, `${id}.json`);

  // scriptOf returns { shown, text, data, drafted } of the script of id that check reads: the
  // draft of the artifact folder, else the newest pushed version that counts. It returns
  // { none: true } for a scenario with no script, and { findings } for a script that cannot be
  // read, no JSON or breaks the schema of demo-script with the actions of surface, the demo
  // surface.
  function scriptOf(root, io, id, pushed, surface) {
    const draft = path.join(FOLDER, `${id}.json`);
    const drafted = fs.existsSync(path.join(root, draft));
    if (!drafted && !pushed.has(id)) return { none: true };
    const shown = drafted ? draft : pushedFile(root, io, id);
    const got = boundedText(path.join(root, shown));
    if (got.why) {
      return { findings: [drafted
        ? `Run demo write ${id} again.\n${shown} is no regular file of at most ${MAX_BYTES} bytes.`
        : `Pull the artifacts again, then run demo check again.\n${shown} cannot be read.`] };
    }
    let data;
    try {
      data = JSON.parse(got.text);
    } catch {
      return { findings: [`Run demo write ${id} again.\n${shown} does not parse.`] };
    }
    const found = isObject(data) ? scriptErrors(io.plugin, data, `${id}.json`, 'demo check')
      : ['it is no object'];
    if (found.length) {
      return { findings: [`Use only the actions of ${surface.surface} in ${id}, then run demo ` +
        `write ${id}.\n${shown} breaks its schema: ` +
        `${short(found[0].split('\n')[0], 120)}`] };
    }
    if (data.scenario !== id) {
      return { findings: [`Run demo write ${id} again.\n${shown} is the script of ` +
        `${short(String(data.scenario), 30)}.`] };
    }
    return { shown, text: got.text, data, drafted };
  }

  // outsideOpens returns a finding for each open of the setup and the steps of data, the demo
  // script, whose page is not under address, the App address of the build plan. The run
  // refuses the same opens: it replays the setup and each step with that address.
  function outsideOpens(data, address) {
    const parts = [[' in the sign-in steps of', data.setup],
      ...data.steps.map((step, at) => [` in step ${at + 1} of`, step.actions])];
    return parts.flatMap(([where, actions]) => {
      const tail = `${where} ${data.scenario}.json.`;
      // The first line keeps the fix within 100 characters, so a long address is cut there and
      // shown whole on the line after the step.
      const room = 100 - 'Open only pages under '.length - tail.length;
      return actions.filter((action) => action.do === 'open' && !within(action.url, address))
        .map((action) => `Open only pages under ${cut(address, room)}${tail}\n` +
          `The step opens ${cut(action.url, 80)}.` +
          (address.length > room ? `\nThe App address is ${address}.` : ''));
    });
  }

  // unrecorded returns a finding when the pushed script of id, the newest version that counts,
  // has another sha256 than the newest done row of the ledger, whatever the draft is: a session
  // that pushed a script and skipped `step end`, or that pushed a change to a frozen script.
  // So is a pushed script whose step never ended done and whose newest pass failed: the session
  // stopped between the push and `step end`, so its frames may have shown a defect.
  // The exception is a draft that is a copy of the pushed file, the correction path of
  // scripting-demos, which gets the line for check-reviewer. It returns null with no row.
  function unrecorded(root, io, got, id, { rows, done, ledger }) {
    const first = ledger && ledger.steps.findLast((row) => row.id === `script:${id}`);
    if (!done.has(id) || !(rows.length || (first && first.state === 'failed'))) return null;
    const shown = got.drafted ? pushedFile(root, io, id) : got.shown;
    const pushed = got.drafted ? boundedText(path.join(root, shown)) : { text: got.text };
    const last = rows[rows.length - 1];
    if (!last) {
      return `Push the frozen script of ${id} again as the step script:${id}.\nThe session that ` +
        'pushed it stopped before the step ended.';
    }
    if (pushed.why || sha256(pushed.text) === last.script_sha256 ||
      (got.drafted && sha256(got.text) === sha256(pushed.text))) return null;
    return `Push the frozen script of ${id} again, or run the step script:${id}#` +
      `${rows.length + 1} for the pushed one.\n${shown} has another sha256 than the newest ` +
      `done step ${last.id}.`;
  }

  // The most characters of a line of wrapped, with the two spaces and the label before it: print
  // cuts a line at 200.
  const WRAP = 180;

  // wrapped returns label and text, an agent's words or the output of a run, as whole lines of
  // at most WRAP characters.
  const wrapped = (label, text) => {
    const words = cleanLine(text).replace(/\s+/g, ' ').trim();
    return words ? [`${label}: ${words}`.match(
      new RegExp(`\\S.{0,${WRAP - 1}}(?=\\s|$)|\\S{1,${WRAP}}`, 'gu')).join('\n')] : [];
  };

  // failedDemo returns { data, version, run, lines } of the newest demo evidence of scenario id
  // when it failed, or null: version is that of the demo script that counts, run the id of the
  // run that wrote the evidence, and lines the cause of the evidence, whole, when it has one, and
  // the path of its file.
  function failedDemo(root, io, id) {
    const context = new Context(root, 'check', io.home);
    const newest = newestNamed(context, 'demo-evidence', id, `${id}.json`);
    let data = null;
    try {
      data = newest ? JSON.parse(newest.text) : null;
    } catch {
      return null;
    }
    if (!isObject(data) || data.verdict !== 'failed' || !isObject(data.script)) return null;
    const { writer } = context.counts('demo-evidence', id)
      .find((one) => one.number === newest.number) || {};
    return { data, version: context.counted('demo-script', id),
      run: isObject(writer) ? writer.run_id : undefined,
      lines: [...(typeof data.cause === 'string' ? wrapped('Cause', data.cause) : []),
        `Evidence: ${path.resolve(root, 'demo-evidence', id, `v${newest.number}`,
          `${id}.json`)}`] };
  }

  // faulted returns the finding for a script that Verify found at fault: the newest demo
  // evidence of id is failed with the class script, for the version of the script that counts.
  // It has the finding of each failed step.
  // It returns null for no such evidence.
  function faulted(root, io, id) {
    const failed = failedDemo(root, io, id);
    if (!failed || failed.data.class !== 'script' ||
      failed.data.script.version !== failed.version) return null;
    const steps = failedSteps(failed.data);
    const named = steps.map((one) => one.step).join(', ');
    return [`Fix the actions of ${id}: Verify found the script at fault` +
      `${named ? ` in step${steps.length > 1 ? 's' : ''} ${named}` : ''}.`,
    ...steps.flatMap((one) => wrapped(`Step ${one.step}`, one.finding || '')),
    ...failed.lines].join('\n');
  }

  // causedBy reports whether finding, an open finding of readRound or a point of a return, has
  // the failed demo of data, the demo evidence of scenario id, as its only cause: the finding of
  // the scenario when the evidence is current, of the newest return, or any finding or point
  // with the sentence of that demo (failedText of lib/demo-evidence.cjs).
  // Any other finding of the criterion, such as that no run verified it, has another cause.
  function causedBy(finding, id, data, current) {
    const { kind, name } = finding.source;
    if (kind === 'scenario' && (name !== id || current)) return name === id;
    const start = failedStart(data);
    return ['scenario', 'criterion', 'point'].includes(kind) && finding.problem !== null &&
      finding.problem.startsWith(start) && /^[.:]/.test(finding.problem.slice(start.length));
  }

  // openOf returns a function of { findings, back }, which it reads at its first call: the open
  // findings beside --inputs with the points of each return from a later stage, and the newest
  // of these returns (laterReturns of the core checks), or null.
  function openOf(io, given) {
    let found = given.inputs === undefined ? { findings: [], back: null } : null;
    return () => {
      if (found) return found;
      const round = lib.readRound(path.resolve(io.cwd, given.inputs),
        io.registry().finding_kinds);
      const returns = lib.laterReturns(io, 'demo check');
      found = { back: returns[0] || null, findings: [...(round ? round.findings : []),
        ...returns.flatMap((one) => one.points).map(({ id, text }) => (
          { id, source: { kind: 'point' }, problem: text }))] };
      return found;
    };
  }

  // failuresOf returns the failures of the demo of scenario id that open findings or points
  // have, each { findings, klass, step, corrected, lines }: klass is the class of the failure,
  // step the failed step, corrected whether the script that counts is newer than the failure, and
  // lines the cause and a path, for the one who repairs it. The first is that of the newest demo
  // evidence. The second is that of a finding of the scenario whose failure has no evidence: one
  // with answered, or, from a qory that does not write it, one that a return with no points left.
  // The finding has no commit and no version of the script, and its answered is of the start of
  // the session, so the time of the return tells whether the script was corrected after it.
  function failuresOf(root, io, id, open) {
    const { findings, back } = open();
    const failed = failedDemo(root, io, id);
    const current = Boolean(failed) && (!back || failed.run === back.run);
    const told = failed ? findings.filter((one) => causedBy(one, id, failed.data, current)) : [];
    const found = told.length ? [{ findings: told, klass: failed.data.class,
      step: failedStep(failed.data), corrected: failed.version > failed.data.script.version,
      lines: failed.lines }] : [];
    const own = back ? findings.filter((one) => one.source.kind === 'scenario' &&
      one.source.name === id && !told.includes(one) &&
      (one.answered !== undefined || !back.points.length)) : [];
    if (!own.length) return found;
    const context = new Context(root, 'check', io.home);
    const { at } = context.counts('demo-script', id)
      .find((one) => one.number === context.counted('demo-script', id)) || {};
    return [...found, { findings: own, klass: 'product', corrected: lib.timeOf(at) > back.at,
      lines: [...wrapped('Cause', own[0].problem || own[0].point),
        `Script: ${path.resolve(root, pushedFile(root, io, id))}`] }];
  }

  // disputeOf returns { at, reason } of the newest step fix:<id> of ledger, which may be null,
  // for one of findings, those of a failure of failuresOf, when that step ended done with the
  // reply disputed. at is its place in the ledger. It returns null for no such step. A dispute
  // after a pass that replied fixed, both since back, the newest return or null, does not count:
  // the session of that pass ended before qory posted the reply, and the pass repaired the app.
  function disputeOf(ledger, findings, back) {
    const steps = ledger ? ledger.steps : [];
    const disputed = (row) => row.state === 'done' && isObject(row.reply) &&
      row.reply.kind === 'disputed';
    const newest = new Map(steps.map((row, at) => [row.id, { row, at }]));
    const repaired = ({ row, at }) => back !== null && steps.slice(0, at).some((one) =>
      one.id === row.id && one.state === 'done' && isObject(one.reply) &&
      one.reply.kind === 'fixed' && Date.parse(one.started_at) > back.at);
    return findings.map((one) => newest.get(`fix:${one.id}`))
      .filter((one) => one && disputed(one.row) && !repaired(one))
      .map(({ row, at }) => ({ at, reason: row.reply.reason }))
      .sort((a, b) => b.at - a.at)[0] || null;
  }

  // unanswered returns the finding for the script of scenario id that a developer found at fault:
  // a failure of the script that counts, with the class product, that a step disputed after last,
  // the newest done script step. It returns null else. An answered finding counts too: qory
  // posts a dispute when the session ends, also when no author corrected the script yet.
  function unanswered(root, io, id, { ledger, open, last }) {
    for (const { findings, klass, step, corrected, lines } of failuresOf(root, io, id, open)) {
      const dispute = klass !== 'product' || corrected ? null
        : disputeOf(ledger, findings, open().back);
      if (dispute && dispute.at > ledger.steps.indexOf(last)) {
        return [`Fix the actions of ${id}: the developer found the app right` +
          `${step ? ` in step ${step.step}` : ''}.`, ...wrapped('Reason', dispute.reason),
        ...lines].join('\n');
      }
    }
    return null;
  }

  // answers returns the lines of demo check on the failures of live, as failuresOf returns them:
  // that no developer starts, for a script that was corrected after the failure and that has no
  // fault, an id of faulty, when the script was at fault or a developer disputed the failure; and
  // for another failure of the class product, its lines. An answered finding gets no line and
  // nobody, as findings open leaves it out, and any other finding gets no line, and a developer.
  // The last line is ONLY_SCRIPTS when corrected scripts answer each blocking finding and point.
  function answers(io, { root, live, faulty, ledger, open }) {
    const settled = new Set();
    const told = live.flatMap(({ id }) => failuresOf(root, io, id, open)
      .flatMap(({ findings, klass, corrected, lines }) => {
        const waiting = findings.filter((one) => !one.answered);
        const ids = waiting.map((one) => one.id).join(', ');
        if (!ids) return [];
        if (!faulty.has(id) && corrected &&
          (klass === 'script' || disputeOf(ledger, findings, open().back))) {
          waiting.forEach((one) => settled.add(one.id));
          return [`Start no developer for ${ids}: the script of ${id} was corrected.`];
        }
        return klass === 'product'
          ? [[`Give the developer of ${ids} the cause of the failed demo of ${id}.`, ...lines]
            .join('\n')] : [];
      }));
    const left = open().findings.some((one) => !one.answered && !settled.has(one.id) &&
      (one.source.kind === 'point' || one.severity === 'blocking'));
    return settled.size && !left ? [...told, ONLY_SCRIPTS] : told;
  }

  // restarted returns a finding when the Starting state of scenario differs from that of the
  // version of the demo scenarios that data, its script, was written from: the script has no
  // copy of it, so scriptFindings cannot compare it, and its setup can start in the old state.
  function restarted(root, io, scenario, data) {
    const context = new Context(root, 'check', io.home);
    const { version } = data.source;
    if (!context.counts('demo-scenarios').some((one) => one.number === version)) return null;
    context.fetch = fetcher(io, 'demo check');
    const start = (one) => (one.lines.find((line) =>
      line.text.startsWith('Starting state:')) || { text: '' }).text.trim();
    const was = scenarios(lib.rawVersion(context, 'demo-scenarios', version))
      .find((one) => one.id === scenario.id);
    return !was || start(was) === start(scenario) ? null
      : `Start the script of ${scenario.id} from its Starting state.\nThat changed since ` +
        `version ${version} of the demo scenarios, from which the script was written.`;
  }

  // inspect returns { findings, notes } of the script of scenario: its faults, with the fix
  // first, then the line for check-reviewer when a draft changes a script that a pass froze,
  // whether the author wrote it or it is a copy of the pushed file. A change to a script that
  // has had 2 corrections in this run is a fault, and so is a pushed change to a frozen script
  // that the draft does not copy.
  function inspect(scenario, got, where) {
    const { address, ledger, number, root, io, done, open } = where;
    const id = scenario.id;
    const rows = doneRows(ledger, id);
    const findings = [...scriptFindings(scenario, got.data, `${id}.json`),
      ...(address ? outsideOpens(got.data, address) : [])];
    const old = got.data.source.version === number ? null
      : restarted(root, io, scenario, got.data);
    if (old) findings.push(old);
    const changed = rows.length > 0 && sha256(got.text) !== rows[rows.length - 1].script_sha256;
    // A script that Build did not change since Verify or a developer faulted it is a correction
    // too.
    const fault = rows.length > 0 && !changed ? faulted(root, io, id) ||
      unanswered(root, io, id, { ledger, open, last: rows[rows.length - 1] }) : null;
    if (fault) findings.push(fault);
    const skipped = unrecorded(root, io, got, id, { rows, done, ledger });
    const corrections = spent(rows, lib.runId(io, 'demo check'));
    if ((findings.length || changed || skipped) && corrections) {
      return { findings: [`Keep the script of ${id} as it is: this run corrected it 2 times, ` +
        `and a third is refused.\nThis run has the done steps ${corrections.join(' and ')}.` +
        (skipped ? `\nPush the frozen script of ${id} again, the file that the done step ` +
          `${rows[rows.length - 1].id} froze: it is the only way out.` : ''),
      ], notes: [] };
    }
    const step = `script:${id}#${rows.length + 1}`;
    if (findings.length && rows.length) {
      findings.push(`Write ${id} again as the step ${step}, then run demo check ${id}.`);
    }
    if (skipped) findings.push(skipped);
    return { findings, notes: changed && !findings.length
      ? [`Start check-reviewer on the change to ${id}, then run the step ${step}.`] : [] };
  }

  // check is demo check, for the scenario `only` when it is given.
  function check(io, given, only) {
    const { root, number, live } = readScenarios(io);
    if (!live.length) {
      io.print([], 'No demo script to write: the approved demo scenarios have no scenario.');
      return 0;
    }
    const surface = lib.readDemoSurface(io.plugin, 'demo check');
    if (!surface) {
      io.print([`${NO_SURFACE}\nThe approved demo scenarios, version ${number}, have ` +
        `${plural(live.length, 'scenario')}, and no module of the composed harness has ` +
        'demo_surface in its surface-rules.json.'], 'Wrote no demo script.');
      return 1;
    }
    if (only && !live.some((one) => one.id === only)) {
      io.print([`Check a scenario of the approved demo scenarios.\n${only} is not one of ` +
        'them, or it is removed.'], 'Checked no demo script.');
      return 1;
    }
    const done = scripted(root, io);
    // Only a surface whose address is a url opens pages, which outsideOpens checks.
    const address = surface.address.kind === 'url' ? addressOf(io, given) : null;
    const ledger = readLedger(root);
    const open = openOf(io, given);
    const findings = [];
    const notes = [];
    const reviews = [];
    const faulty = new Set();
    for (const scenario of live.filter((one) => !only || one.id === only)) {
      const got = scriptOf(root, io, scenario.id, done, surface);
      if (got.none) continue;
      const found = got.findings ? got
        : inspect(scenario, got, { address, ledger, number, root, io, done, open });
      findings.push(...found.findings);
      if (found.findings.length) faulty.add(scenario.id);
      notes.push(...(found.notes || []));
      if (found.notes && found.notes.length) reviews.push(scenario.id);
    }
    const todo = live.filter((one) => !done.has(one.id)).map((one) => one.id);
    const last = todo.length
      ? `Write the demo script of ${todo.join(', ')}, from version ${number} of the demo ` +
        'scenarios.'
      : findings.length ? `Found ${plural(findings.length, 'fault')} in the demo scripts.`
        : reviews.length ? `Review the change to the demo script of ${reviews.join(', ')} with ` +
          'check-reviewer.' : 'No demo script to write: each scenario has one.';
    // The demo author loads the skill only when there is a script to write, fix or review.
    const work = todo.length || findings.length || reviews.length;
    const told = only ? [] : answers(io, { root, live, faulty, ledger, open });
    io.print([...findings, ...notes, ...told, ...(work ? [loadLine(surface)] : [])], last);
    return 0;
  }

  // showLines returns the description of the action schema of surface, then that of each action.
  function showLines(surface) {
    const { schema: actions } = lib.schema.load(path.dirname(surface.scriptSchema),
      path.basename(surface.scriptSchema, '.schema.json'));
    const each = (actions.oneOf || []).map((one) => (one.$ref
      ? actions.$defs[one.$ref.split('/').pop()] : one).description);
    // print cuts a line at 200 characters, so a longer description goes on in the next line.
    return [actions.description, ...each.filter(Boolean).map((one) => `- ${one}`)]
      .filter(Boolean).flatMap((one) => one.match(/\S.{0,98}(?=\s|$)|\S+/g));
  }

  // surfaceLines is demo surface.
  function surfaceLines(io) {
    const surface = lib.readDemoSurface(io.plugin, 'demo surface');
    if (!surface) {
      io.print([`${NO_SURFACE}\nNo module of the composed harness has demo_surface in its ` +
        'surface-rules.json.'], 'Found no demo surface.');
      return 1;
    }
    const { kind, pattern } = surface.address;
    io.print([`Surface: ${surface.surface}, from the module ${surface.module}.`,
      `Address: ${kind}${kind === 'pattern' ? ` ${pattern}` : ''}.`,
      `Actions: ${surface.references.scriptSchema}`, `Replay: ${surface.references.replay}`,
      ['What a demo can show:', ...showLines(surface)].join('\n')], loadLine(surface));
    return 0;
  }

  // actionsOf returns { actions } from the file, or { findings }: the actions file is a regular
  // file of at most MAX_BYTES, has the keys setup, steps and stand_ins and no other, and has one
  // list of steps for each row.
  function actionsOf(file, shown, rows) {
    const cannot = { findings: [`Write ${shown} with the actions of the scenario, then run ` +
      `demo write again.\n${shown} cannot be read.`] };
    const got = boundedText(file);
    if (got.why === 'unreadable') return cannot;
    if (got.why) {
      return { findings: [`Write ${shown} in at most ${MAX_BYTES} bytes.\n${shown} is longer.`] };
    }
    const text = got.text;
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return { findings: [`Write ${shown} as valid JSON.\n${shown} does not parse.`] };
    }
    const keys = isObject(data) ? Object.keys(data).sort().join(', ') : '';
    if (keys !== 'setup, stand_ins, steps' || !Object.values(data).every(Array.isArray)) {
      return { findings: [`Give ${shown} the lists setup, steps and stand_ins, and no other ` +
        `key.\nWith no stand-in, stand_ins is []. ${shown} has ` +
        `${keys ? `the keys ${short(keys, 80)}` : 'no JSON object'}.`] };
    }
    if (data.steps.length !== rows.length || !data.steps.every(Array.isArray)) {
      const lists = data.steps.every(Array.isArray) ? 'lists' : 'items, not all lists';
      return { findings: [`Give ${shown} one list of actions for each step of the scenario, ` +
        `in order.\nThe scenario has ${plural(rows.length, 'step')}, and steps has ` +
        `${data.steps.length} ${lists}.`] };
    }
    return { actions: data };
  }

  // inActions returns finding with its place in the schema, such as /steps/0/actions/1 of
  // scenario-1.json, replaced by its place in the actions file that the demo author fixes:
  // action 2 of step 1 of <shown>.
  function inActions(finding, id, shown) {
    const of = ` of ${id}.json`;
    return finding.split(of).join(` of ${shown}`)
      .replace(/\/steps\/(\d+)\/actions\/(\d+)/g, (all, step, action) =>
        `action ${Number(action) + 1} of step ${Number(step) + 1}`)
      .replace(/\/steps\/(\d+)\/actions/g, (all, step) => `the actions of step ${Number(step) + 1}`)
      .replace(/\/setup\/(\d+)/g, (all, action) => `action ${Number(action) + 1} of setup`)
      .replace(/\/setup/g, 'setup');
  }

  function write(io, id) {
    const { root, number, live } = readScenarios(io);
    const scenario = live.find((one) => one.id === id);
    if (!scenario) {
      io.print([`Write a script for a scenario of the approved demo scenarios.\n${id} is not ` +
        'one of them, or it is removed.'], 'Wrote no demo script.');
      return 1;
    }
    const rows = stepRows(scenario);
    if (!rows || !rows.length) {
      io.print([`Fix the scenario ${id} in the demo scenarios.\n${id} has no table of steps ` +
        'that demo write can read.'], 'Wrote no demo script.');
      return 0;
    }
    const shown = path.join(FOLDER, `${id}.actions.json`);
    const read = actionsOf(path.join(root, shown), shown, rows);
    if (read.findings) {
      io.print(read.findings, 'Wrote no demo script.');
      return 0;
    }
    const script = {
      scenario: id,
      title: scenario.title,
      ...(scenario.intro ? { intro: scenario.intro } : {}),
      source: { version: number },
      setup: read.actions.setup,
      steps: rows.map((row, place) => ({ step: place + 1, title: row.action, expected: row.sees,
        actions: read.actions.steps[place] })),
      stand_ins: read.actions.stand_ins,
    };
    script.variables = runVariables(script);
    const found = scriptErrors(io.plugin, script, `${id}.json`, 'demo write');
    if (found.length) {
      // A finding of the scenario's text (title, step title, expected result) is no fault of the
      // actions file: it comes first, with the fix for the scenario.
      const inActionsFile = (one) => /\/(setup|steps\/\d+\/actions|stand_ins)(\/|\b)/
        .test(one.split('\n')[0]);
      const text = found.filter((one) => !inActionsFile(one));
      const findings = found.filter(inActionsFile).map((one) => inActions(one, id, shown));
      if (text.length) {
        findings.unshift(`Fix the scenario ${id} in the demo scenarios.\n` +
          text.map((one) => `  ${one.split('\n')[0]}`).join('\n'));
      }
      io.print(findings, 'Wrote no demo script.');
      return 0;
    }
    const file = path.join(root, FOLDER, `${id}.json`);
    writeJson(file, script);
    io.print([], `Wrote ${path.join(FOLDER, `${id}.json`)}, the demo script of ${id}.`);
    return 0;
  }

  // keepShots leaves in dir only the pictures of the steps of taken, the capture of a run that
  // stored its frames there, and reports whether it has any.
  function keepShots(dir, taken) {
    const { frames } = taken || {};
    if (!Array.isArray(frames) || !frames.length) return false;
    for (const { step, name, file } of shotsOf(taken)) {
      fs.copyFileSync(path.join(dir, file),
        path.join(dir, `step-${step}-${name.replace(/\.png$/, '.jpg')}`));
    }
    for (const { file } of frames) fs.rmSync(path.join(dir, file), { force: true });
    return true;
  }

  // runDraft runs the draft script of scenario id, .demo/<id>.json, once with video off through
  // the replay program of the demo surface, as runScript of lib/preflight.cjs does. It exits 0
  // with the folder of the frames, if any, and the sha256 of the script, or with the fix for the
  // action that failed, and 3 when the app or the tool of the surface did not run.
  function runDraft(io, id, given) {
    const root = artifactFolder(io);
    const shown = path.join(FOLDER, `${id}.json`);
    const draft = draftScript(root, id, io.plugin);
    if (!draft) {
      throw new Missing(`Run demo write ${id}, then run demo run again.\n${shown} does not exist.`);
    }
    const serve = checks.serveOf(io, given, 'demo run');
    if (!serve) {
      throw new Missing('Add a serve row with a command to ## Commands of the build plan, then ' +
        'run Plan implementation again.\nThe build plan has no serve command, so ' +
        `${id} has no app to run.`);
    }
    const frames = path.join(FOLDER, `${id}-frames`);
    const dir = path.join(root, frames);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir);
    let kept = false;
    try {
      const ran = ranDraft(io, root, { serve, draft, id, dir });
      if (!ran) return 0;
      kept = keepShots(dir, ran.capture);
    } finally {
      if (!kept) fs.rmSync(dir, { recursive: true, force: true });
    }
    io.print(kept ? [`The frames of each step are in ${frames}/.`] : [], `Ran ${id} with video ` +
      `off: ${plural(draft.data.steps.length, 'step')} passed. The sha256 of ${shown} is ` +
      `${sha256(draft.text)}.`);
    return 0;
  }

  // ranDraft returns the run of draft, the draft script of scenario id, whose frames go to dir,
  // or null for a run that failed in a step, after it prints the fix.
  function ranDraft(io, root, { serve, draft, id, dir }) {
    const ran = checks.runScript(io, root, { serve, script: draft.data, dry: true,
      capture: { kind: 'film', dir }, replay: surfaceOf(io.plugin, 'demo run').replay,
      keyFix: `Remove the key from ${path.join(FOLDER, `${id}.actions.json`)}, then run demo ` +
        `write ${id}.` });
    if (ran.missing) {
      throw new Missing(checks.forMember(io, `${ran.missing.fix.replace(/\.$/, '')}, then run ` +
        'preflight again.') + `\n${ran.missing.why}`);
    }
    if (!ran.app.started) {
      throw new Missing(`Make ${short(serve.command, 40)} start the app in the dev container, ` +
        `then run demo run again.\nThe app did not start: ${ran.app.why}.`);
    }
    if (!ran.run || ran.run.browser) {
      throw new Missing('End the run: the browser did not finish the script.\n' +
        `${ran.run ? ran.run.why : 'The runner returned no result'}.`);
    }
    if (!ran.run.ok) {
      const where = ran.run.step === 0 ? 'the setup' : `step ${ran.run.step}`;
      io.print([`Fix ${where} in ${path.join(FOLDER, `${id}.actions.json`)}, then run demo ` +
        `write ${id}.\n${ran.run.why}.`], `Ran ${id} with video off: it failed in ${where}.`);
      return null;
    }
    return ran.run;
  }

  const ID = /^scenario-[1-9][0-9]?$/;

  return {
    demo: {
      usage: ['demo check [<scenario>] [--inputs <path>] [--artifacts <folder>]',
        'demo write <scenario>', 'demo run <scenario> [--inputs <path>] [--artifacts <folder>]',
        'demo surface'],
      args: (io, what, rest) => {
        if (what === 'write' && rest.length === 1 && ID.test(rest[0])) return null;
        if (what === 'surface' && !rest.length) return null;
        if (what === 'check' || what === 'run') {
          const given = options(rest);
          if (given.problem) return given.problem;
          if (what === 'check' ? given.rest.every((one) => ID.test(one)) && given.rest.length < 2
            : given.rest.length === 1 && ID.test(given.rest[0])) return null;
        }
        return USAGE;
      },
      run: (io, what, rest) => {
        if (what === 'write') return write(io, rest[0]);
        if (what === 'surface') return surfaceLines(io);
        const given = options(rest);
        return what === 'check' ? check(io, given, given.rest[0])
          : runDraft(io, given.rest[0], given);
      },
    },
  };
};
