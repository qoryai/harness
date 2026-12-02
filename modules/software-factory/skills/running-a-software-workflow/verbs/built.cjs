// built --inputs <inputs>: in a review session of Build, whether the last implement-changes
// session of the run built nothing, so that the session starts no reviewer. It reads the rows
// of .reports/build-ledger.json of the artifact folder, which resume writes: each row of the
// workflow implement-changes whose run is qory.run_id of the harness home, as the ledger
// writes it and whatever QORY_RUN_ID is, of the highest session of those rows
// below QORY_SESSION, the session of the review. qory numbers the sessions of a run from 1 up,
// so a row of this session or a later one is forged, and counts for none. A row with no run or
// no session, from a ledger before those members, counts for none, so the reviewers start. A
// row plan, the change to the build plan, counts as neither done nor failed, and so does a
// failed fix of a non-blocking finding that needs a change to the build plan (deferred).
//
// The session built nothing when it has a failed row, no done row, and the base of its first
// row is the commit of the review, qory.review_session.commit of the inputs. Then built writes
// one point run_again to .reports/nothing-built.json, checks it as check points checks a point,
// runs `<qory> run verdict changes-requested --points` with that file, prints the point and the
// line of the verdict, and exits 1. Its text starts "Nothing was built:" with the cause, from
// the report of the last failed row: a line "Blocked: needs a change to the build plan:" with
// the plan row of the session done, or with none done, or the reason of another report. It
// exits 0 in every other case, 2 for wrong arguments, and 3 for an input that it cannot read.
//
// The ledger is a copy that only the checks script writes: the guard denies agents its path.
// A row whose base an agent forged skips the reviewers of one round only, and built never
// records passed: Verify and the gate still run. The reason of the point is text of an agent,
// which a member reads, cut and with no control character; it starts no action of qory or
// Qory Apiary. built skips a text with a key and takes the next, which has fewer words of the
// report and the plan.
'use strict';

const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const { readQory } = require('../lib/repository-settings.cjs');
const secrets = require('../lib/secrets.cjs');

const USAGE = 'Give built --inputs <path of inputs.json>.';
const INPUTS_FIX = 'Give built --inputs the inputs.json that qory wrote for the run.';
const LEDGER = path.join('.reports', 'build-ledger.json');
const POINTS = path.join('.reports', 'nothing-built.json');
const WORKFLOW = 'implement-changes';
// The start of the line of a developer or the debugger whose step needs a change to the build
// plan, as the agents software-developer and software-debugger report it.
const PLAN_STOP = /^(?:\*\*)?Blocked:(?:\*\*)?[ \t]+needs a change to the build plan:/;
// The lines of a report whose text is the reason of a failed step: another Blocked: line, else
// the line Cause: of the debugger.
const REASONS = [/^(?:\*\*)?Blocked:(?:\*\*)?[ \t]+(\S.*)$/, /^(?:\*\*)?Cause:(?:\*\*)?[ \t]+(\S.*)$/];
// The words of a cut cell and of a cut reason, as the review cuts a list.
const CELL_WORDS = 8;
const REASON_WORDS = 40;

module.exports = (lib) => {
  const {
    CONTROL_ALL, Context, Missing, POINT_TEXT, Run, agentNames, artifactFolder, isObject,
    plural, pointCheck, pointRules, qoryPath, readPlan, sentenceParts, storedFeedback, wordsOf,
    writeJson,
  } = lib;
  const starts = require('../lib/start.cjs')(lib);

  // runOf returns { run, session }: the run id of the harness home of io (runId), which the
  // rows of the ledger have, and the number of QORY_SESSION, 0 for a value that is no whole
  // number from 1 to 999999, so that no row is below it and the reviewers start. It throws
  // when one is not set: without the number of the session, two sessions of one run count as
  // one.
  function runOf(io) {
    const env = io.env || {};
    const run = starts.runId(io, 'built');
    if (!run) {
      throw new Missing('Run built in a run of qory.', ['The session is in no run that qory ' +
        'started, so built cannot select the rows of this run.']);
    }
    if (!env.QORY_SESSION) {
      throw new Missing('Run built in a session of qory.', ['QORY_SESSION is not set, so ' +
        'built cannot select the rows of this session.']);
    }
    const number = /^[1-9][0-9]{0,5}$/.test(env.QORY_SESSION) ? Number(env.QORY_SESSION) : 0;
    return { run, session: number };
  }

  // commitOf returns qory.review_session.commit of the inputs, the commit of the review.
  function commitOf(io, inputs) {
    const got = readQory(io.cwd, inputs, io.env);
    if (got.problem) throw new Missing(INPUTS_FIX, [`${got.problem}.`]);
    const session = isObject(got.qory) ? got.qory.review_session : undefined;
    const commit = isObject(session) ? session.commit : undefined;
    if (typeof commit !== 'string' || !commit) {
      throw new Missing(INPUTS_FIX, [`${inputs} has no qory.review_session.commit.`]);
    }
    return commit;
  }

  // rowsOf returns the steps of the copy of the ledger, or none when resume wrote no copy.
  function rowsOf(root) {
    const file = path.join(root, LEDGER);
    if (!fs.existsSync(file)) return [];
    let data;
    try {
      data = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      data = null;
    }
    if (!isObject(data) || !Array.isArray(data.steps)) {
      throw new Missing('Run checks.cjs resume, then built again.',
        [`${LEDGER} cannot be read as JSON.`]);
    }
    return data.steps.filter(isObject);
  }

  // lastSession returns the rows of implement-changes of run, of the highest session below
  // current, the session of the review. A row of current or a later session is forged.
  function lastSession(steps, run, current) {
    const mine = steps.filter((row) => row.workflow === WORKFLOW && row.run === run &&
      Number.isInteger(row.session) && row.session < current);
    const top = mine.reduce((most, row) => Math.max(most, row.session), 0);
    return mine.filter((row) => row.session === top);
  }

  // plainOf returns text as words of a point: no control character, no code mark, ' for each
  // double quote, one sentence, with no full stop at its end.
  function plainOf(text) {
    const clean = String(text).replace(CONTROL_ALL, ' ').replace(/`|\*\*|__/g, '')
      .replace(/["“”]/g, '\'').replace(/\s+/g, ' ').trim();
    const [first = ''] = sentenceParts(clean);
    return first.trim().replace(/[.!?…]+$/, '');
  }

  // cutWords returns text cut to its first count words and "...", when it has more.
  const cutWords = (text, count) => {
    const words = text.split(' ').filter(Boolean);
    return words.length > count ? `${words.slice(0, count).join(' ')}...` : text;
  };

  // stepOf returns { head, words, tail, other } of the step of row, as <the step> of the texts
  // of the skill: words is the part that a long point cuts, and other the words of the step
  // with no id and no words of an agent, for a point whose text fails the check of a point.
  function stepOf(io, inputs, row, root) {
    const deliverable = /^deliverable:(d-[1-9][0-9]*)$/.exec(row.id);
    if (deliverable) {
      const start = starts.readStart(io.cwd, inputs, io.env);
      let plan;
      try {
        plan = readPlan(starts.planIo(io, undefined, start));
      } catch (error) {
        if (!(error instanceof Missing)) throw error;
        throw new Missing(INPUTS_FIX, [`${start.artifacts || artifactFolder(io)} cannot be read.`]);
      }
      const found = plan.deliverables.find((one) => one.id === deliverable[1]);
      const change = found ? plainOf(found.change) : '';
      const other = 'a planned change';
      return change ? { head: `the planned change ${deliverable[1]}, "`, words: change, tail: '"',
        other } : { head: `the planned change ${deliverable[1]}`, words: '', tail: '', other };
    }
    const point = /^fix:(p[1-9][0-9]*)$/.exec(row.id);
    if (point) {
      let words = '';
      try {
        const found = storedFeedback(new Context(root, 'check', io.home)).points
          .find((one) => isObject(one) && one.id === point[1]);
        words = found && typeof found.quote === 'string' ? wordsOf(found.quote) : '';
      } catch (error) {
        if (!(error instanceof Missing)) throw error;
      }
      const other = 'the fix of a point of feedback';
      return words ? { head: 'the fix of the feedback "', words, tail: '"', other }
        : { head: other, words: '', tail: '', other };
    }
    const fixed = (head) => ({ head, words: '', tail: '', other: head });
    if (/^fix:/.test(row.id)) return fixed('the fix of a finding');
    if (/^script:/.test(row.id)) return fixed('the demo script of a demo scenario');
    return fixed('a step of the build');
  }

  // causeOf returns { form, reason } of the report of row: plan with the line of a change to
  // the build plan, else other with the reason of its first other Blocked: line or its Cause:
  // line, or none.
  function causeOf(row) {
    const report = typeof row.report === 'string' ? row.report.replace(/\r\n?/g, '\n') : '';
    const lines = report.split('\n').map((line) => line.trim());
    if (lines.some((line) => PLAN_STOP.test(line))) return { form: 'plan', reason: '' };
    for (const pattern of REASONS) {
      const found = lines.map((line) => pattern.exec(line)).find(Boolean);
      if (found) return { form: 'other', reason: plainOf(found[1]) };
    }
    return { form: 'other', reason: '' };
  }

  // deferred reports whether row is a failed step fix:f<N> whose severity is non-blocking and
  // whose report has the line of a change to the build plan. implement-changes changes no plan
  // for such a finding, which stays open, and goes on with the next step, so the row counts as
  // neither done nor failed. The ledger check of review-changes has the same rule for its open
  // step. step begin sets the severity from the open-findings.json of qory.
  const deferred = (row) => row.state === 'failed' && /^fix:f[1-9][0-9]*$/.test(String(row.id)) &&
    row.severity === 'non-blocking' && causeOf(row).form === 'plan';

  // textOf returns the text of the point for the step, the cause, and whether the session's
  // plan row is done, cut to POINT_TEXT characters as the review cuts a list: first the words
  // of the step, then the reason.
  function textOf(step, cause, planned) {
    const render = (words, reason) => {
      const it = `${step.head}${words}${step.tail}`;
      if (cause.form === 'plan') {
        return `Nothing was built: ${it} needs a change to the build plan, which the run ` +
          `${planned ? 'made for the next round' : 'could not make'}.`;
      }
      // A cut reason ends with "...", and gets no full stop after it.
      const end = reason.endsWith('...') ? '' : '.';
      return reason ? `Nothing was built: the run could not build ${it}: ${reason}${end}`
        : `Nothing was built: the run could not build ${it}.`;
    };
    const { reason } = cause;
    let text = render(step.words, reason);
    if ([...text].length > POINT_TEXT) text = render(cutWords(step.words, CELL_WORDS), reason);
    if ([...text].length > POINT_TEXT) {
      text = render(cutWords(step.words, CELL_WORDS), cutWords(reason, REASON_WORDS));
    }
    if ([...text].length > POINT_TEXT) text = render(cutWords(step.words, CELL_WORDS), '');
    return text;
  }

  // findingOf returns the first finding of the check of a point on point, as check points
  // runs it, or null when it passes.
  function findingOf(io, point) {
    let registry = {};
    try {
      registry = io.registry ? io.registry() : {};
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
    }
    const run = new Run(null);
    pointCheck(run, point, 1, new Set(), io.plugin ? agentNames(io.plugin) : new Set(),
      pointRules(registry));
    return run.findings.length === 0 ? null : run.findings[0];
  }

  // verdict runs `<qory> run verdict changes-requested --points <file>`, and returns whether it
  // exited 0.
  function verdict(io, file) {
    const ran = childProcess.spawnSync(io.qory || qoryPath(),
      ['run', 'verdict', 'changes-requested', '--points', file],
      { cwd: io.cwd, env: io.env, encoding: 'utf8', timeout: 100000 });
    return !ran.error && ran.status === 0;
  }

  function run(io, inputs) {
    const current = runOf(io);
    const commit = commitOf(io, inputs);
    const root = artifactFolder(io);
    const rows = lastSession(rowsOf(root), current.run, current.session);
    const steps = rows.filter((row) => row.id !== 'plan' && !deferred(row));
    const failed = steps.filter((row) => row.state === 'failed');
    const done = steps.filter((row) => row.state === 'done');
    if (!failed.length || done.length || rows[0].base !== commit) {
      io.out.write('Review the change: the last implement-changes session of this run has ' +
        `${done.length} done and ${plural(failed.length, 'failed step')}.\n`);
      return 0;
    }
    const last = failed.at(-1);
    const plan = rows.filter((row) => row.id === 'plan')
      .reduce((top, row) => (!top || row.pass > top.pass ? row : top), null);
    const step = stepOf(io, inputs, last, root);
    const cause = causeOf(last);
    const planned = Boolean(plan) && plan.state === 'done';
    // The first text with no key that passes the check of a point: with the reason, without
    // it, and with the words of the step that no agent wrote. A key is a shape of a key or a
    // value of a secret variable, as freeze scans for them.
    const texts = [textOf(step, cause, planned), textOf(step, { ...cause, reason: '' }, planned),
      textOf({ head: step.other, words: '', tail: '' }, { ...cause, reason: '' }, planned)];
    const values = secrets.secretValues(io.env);
    let point = null;
    let finding = null;
    for (const text of texts) {
      const one = { text, action: 'run_again' };
      const found = secrets.scanLine(text, values) ? 'The text of the point has a key.'
        : findingOf(io, one);
      if (!found) {
        point = one;
        break;
      }
      finding = finding || found;
    }
    if (!point) {
      throw new Missing('Send this line to the harness maintainers.', [finding.split('\n')[0]]);
    }
    const file = path.join(root, POINTS);
    writeJson(file, [point]);
    const recorded = verdict(io, file);
    io.out.write(`${point.text}\n${recorded
      ? 'Start no reviewer: the run recorded changes-requested with that point.'
      : 'Start no reviewer: qory run verdict failed, so the run ends with no verdict.'}\n`);
    return 1;
  }

  return {
    built: {
      usage: ['built --inputs <path>'],
      args: (io, what, rest) => (what === '--inputs' && rest.length === 1 && rest[0] &&
        !rest[0].startsWith('-') ? null : USAGE),
      run: (io, what, rest) => run(io, rest[0]),
    },
  };
};
