// built --inputs <inputs>: in a review session of Build, whether the last implement-plan
// session of the run built nothing, so that the session starts no reviewer. It reads the rows
// of .reports/build-ledger.json of the artifact folder, which resume writes: each row of the
// workflow implement-plan whose run is qory.run_id of the harness home, as the ledger
// writes it and whatever QORY_RUN_ID is, of the highest session of those rows
// below QORY_SESSION, the session of the review. qory numbers the sessions of a run from 1 up,
// so a row of this session or a later one is forged, and counts for none. A row with no run or
// no session, from a ledger before those members, counts for none, so the reviewers start. A
// row plan, the change to the build plan, counts as neither done nor failed, and so does a
// failed fix of a non-blocking finding that needs a change to the build plan (deferred), and a
// step whose part cannot be built (lib/cannot-build.cjs).
//
// The session built nothing when it has a failed row, no done row, and in each folder where it
// has a row, the base of its first row there is the commit of the review of that folder:
// qory.review_session.commit of the inputs for the working folder, and for another folder the
// commit of its entry in qory.review_session.repositories, by name. A row with no folder is of
// the working folder. A folder with no such commit is not where the review started, so the
// reviewers start. Commits in a folder where the session has no row count for nothing, such
// as those that qory commits after the session: the next round reviews them. Then built writes
// one point run_again to .reports/nothing-built.json, checks it as check points checks a point,
// runs `<qory> run verdict changes-requested --points` with that file, and prints the point and
// the line of the verdict, which starts "Start no reviewer:". Its text starts "Nothing was
// built:" with the cause, from the report of the last failed row: a line "Blocked: needs a
// change to the build plan:" with the plan row of the session done, or with none done, or the
// reason of another report. It exits 0, also with the verdict, 1 when qory run verdict failed,
// 2 for wrong arguments, and 3 for an input that it cannot read.
//
// The session changed only demo scripts when each of its rows is a done step script:<scenario>
// whose demo showed no defect of the app (defectOf of lib/demo-script.cjs), with the same bases.
// A done step fix:<id> with no new commit counts too, when it disputed the failure of a demo and a corrected script answers it: the row after it is a step script:, and
// previous_findings, the findings of the reviewers, does not list its id. A session writes the
// scripts before its fixes, and one after a fix only when demo check asked for it (disputeOf of
// verbs/demo.cjs). A dispute of any other finding starts the reviewers. Then the newest review
// still counts, so built runs `<qory> run verdict passed` and prints "Start no reviewer:",
// when no version of REVIEWED is newer than the verdict of that review and no other folder of
// the review has a commit after its base. qory takes that verdict only when the newest verdict
// of the review workflow is passed, in this stage and on the commit of the working folder.
// When it refuses, the reviewers start.
//
// The ledger is a copy that only the checks script writes: the guard denies agents its path.
// A row whose base an agent forged skips the reviewers of one round only, or of a commit that
// passed its review: Verify and the gate still run. The reason of the point is text of an agent,
// which a member reads, cut and with no control character; it starts no action of qory or
// Qory Apiary. built skips a text with a key and takes the next, which has fewer words of the
// report and the plan.
//
// go-back --inputs <inputs> [--screens <file>]: in a review session of Build, whether the plan must
// change before a review can pass, so that the stage starts again at its first workflow. With no
// --screens, it reads the failed rows of the same session of implement-plan whose step no later
// row of that session ended done: the report of such a row has a line "Blocked: needs a change to
// criterion <ac-N>: <the change>", "Blocked: needs a change to the answer of <question id>: <what
// blocks it>" or "Blocked: needs a demo criterion for a screen change: <path>" of a developer or
// the debugger, or a line "Blocked: needs a file that the plan does not list: <path>" that screens
// <step> wrote, a line "Blocked: needs the build plan done again: ..." that step end wrote at
// the limit of changes to the build plan or in the last round of the build, or a line "Blocked:
// needs the acceptance checks written again" of a developer or the debugger, or "Write the
// acceptance checks again: ..." of run locked, when no lock counts, the checkout lacks its commit,
// or a finding asks to write a locked check again. It also reads the store: a work item whose acceptance checks were lost there (lost of
// lib/stored-locks.cjs) goes back as for that line. With --screens, it reads only the lines "needs
// a demo criterion for a screen change: <path>" of that file, which screens --list wrote for the
// paths of the change. A point shows <path> as screens wrote it, `<name>: <path>` for a file of
// another folder of the run. For each criterion, each answer, the screen files together, the files
// that the plan does not list together, each step at the limit and the lost acceptance checks
// together it writes one point go_back to
// .reports/go-back.json. In a session of review-fast-track, it reads only the lines "Blocked: the
// check of <ac-N> is wrong: <why>" of the last implement-fast-track session: it writes the point
// go_back of the lost acceptance checks and one point run_again per such check, which names the
// criterion for write-acceptance-checks (pointCauses of lib/rewrites.cjs). It then checks each
// point as check points does, runs `<qory> run verdict changes-requested --points` with that
// file, and prints each point and the line of the
// verdict, which starts "Start no reviewer:". Qory Apiary starts the stage again only where the
// process gives the workflow a return; elsewhere the point counts as run_again. It exits 0, also
// with the verdict, 1 when qory run verdict failed, 2 for wrong arguments, and 3 for an input
// that it cannot read: a ledger that is missing or cannot be read, a QORY_SESSION
// that is no number, or a file of --screens that cannot be read never counts as no line. It reads
// no qory.review_session: the rows of the session before it are the facts, whatever commit the
// review has. With the arguments of findings round, after that call, it writes the point go_back of
// the lost acceptance checks when an open blocking finding that Build did not answer yet, isCause
// of lib/rewrites.cjs, is on the file of a check of the newest lock: only write-acceptance-checks
// may change it, and in the last round no developer reports that. The verdict and the exits stay.
//
// cannot-build --inputs <inputs> and the arguments of findings round: in a review session of
// Build or of the fast track, after findings round, the stop for the parts that cannot be built
// (lib/cannot-build.cjs). It reads the rows of the build workflows of this run, of each session
// before the review. With no such part it changes nothing. While another blocking finding is
// open after the round and a round is left, it records nothing, so that the next round fixes it
// first. Otherwise it writes one point run_again per part to .reports/cannot-build.json, with
// the text of the row, and in the last round one per other blocking finding, with its own point.
// Of more than MAX_POINTS, the last one counts the points left out. It runs `<qory> run verdict
// escalate --points` with that file, and prints each point and the line of the verdict, which
// starts "Stopped:". A finding is of such a part when its step fix:<id> is one, or, with
// the step of the fast track, when its reviewer left it open. It exits 0, also with the verdict,
// 1 when qory run verdict failed, 2 for wrong arguments, and 3 for an input that it cannot read.
//
// A member reads the text of a point go_back when the stage went back as often as its limit
// allows, so each text says in plain words what the plan must change. The words after the
// colon are text of an agent, cut and with no control character, as the reason of built.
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
const GO_BACK_POINTS = path.join('.reports', 'go-back.json');
const PART_POINTS = path.join('.reports', 'cannot-build.json');
const WORKFLOW = 'implement-plan';
const REVIEW = 'review-implementation';
// The workflows of the fast track that build and review.
const TRACK_WORKFLOW = 'implement-fast-track';
const TRACK_REVIEW = 'review-fast-track';
// The outputs that a review judges the change by. A newer version of one needs a new review.
const REVIEWED = ['acceptance-criteria', 'acceptance-lock', 'build-plan', 'feedback', 'mockup',
  'spec'];
// The lines of a developer or the debugger whose step needs a change that only the plan
// makes, as the agents software-developer and software-debugger report them, and the line of
// screens for a screen file that no demo criterion covers.
const STOPPED = '^(?:\\*\\*)?Blocked:(?:\\*\\*)?[ \\t]+';
const CRITERION_STOP = new RegExp(`${STOPPED}needs a change to criterion \`?(ac-[1-9][0-9]*)\`?` +
  '(?![\\w`-])(?::[ \\t]*(.*))?$');
const ANSWER_STOP = new RegExp(`${STOPPED}needs a change to the answer of ` +
  '`?([a-z0-9-]{1,32})`?:[ \\t]*(\\S.*)$');
const SCREEN_LINE = /^needs a demo criterion for a screen change: (\S.*)$/;
const SCREEN_STOP = new RegExp(`${STOPPED}${SCREEN_LINE.source.slice(1)}`);
// The line of screens <step> for a screen file that the step changed outside its Files
// (verbs/screens.cjs, OUTSIDE_LINE), which the session restores before the step ends failed.
const FILE_STOP = new RegExp(`${STOPPED}needs a file that the plan does not list: (\\S.*)$`);
// The line that step end wrote to the report of a failed step that needs a change to the
// build plan when the run was at its limit of such changes (lib/ledger.cjs, PLAN_LIMIT_LINE).
// ROUND_STOP is its line in the last round of the build (PLAN_ROUND_LINE there), with the point
// of the finding of a step fix:f<N> in double quotes.
const PLAN_LIMIT_STOP = new RegExp(`${STOPPED}needs the build plan done again:`);
const ROUND_STOP = new RegExp(`${PLAN_LIMIT_STOP.source} no round is left for (?:"(.+)"|.*)\\.$`);
// The line of a developer or the debugger after such a stop of run locked, or for a finding or
// a point on a locked check (changing-code), and the first line of that stop (verbs/run.cjs).
const LOST_STOP = new RegExp(`${STOPPED}needs the acceptance checks written again|` +
  '^Write the acceptance checks again:');
// The line of a developer on the fast track for a locked check that is wrong.
const WRONG_STOP = new RegExp(`${STOPPED}the check of \`?(ac-[1-9][0-9]*)\`? is wrong` +
  '(?::[ \\t]*(.*))?$');
// The text of the point of acceptance checks that were lost or are wrong, or that a finding asks
// to write again.
const LOST_TEXT = 'The acceptance checks must be written again.';
// The most paths of screen files in the text of a point, and the most points of a verdict.
const SCREEN_PATHS = 3;
const MAX_POINTS = 20;
// The most words of a member's answer in the text of a point.
const ANSWER_WORDS = 20;
// The start of the line of a developer or the debugger whose step needs a change to the build
// plan, as the agents software-developer and software-debugger report it.
const PLAN_STOP = /^(?:\*\*)?Blocked:(?:\*\*)?[ \t]+needs a change to the build plan:/;
// The lines of a report whose text is the reason of a failed step: another Blocked: line, else
// the line Cause: of the debugger.
const REASONS = [/^(?:\*\*)?Blocked:(?:\*\*)?[ \t]+(\S.*)$/, /^(?:\*\*)?Cause:(?:\*\*)?[ \t]+(\S.*)$/];
// The words of a cut cell and of a cut reason, as the review cuts a list.
const CELL_WORDS = 8;
const REASON_WORDS = 40;

const make = (lib) => {
  const {
    CONTROL_ALL, Context, Missing, POINT_TEXT, Run, artifactFolder, defectOf, isObject,
    plural, pointCheck, qoryPath, readPlan, sentenceParts, storedFeedback, wordsOf, writeJson,
  } = lib;
  const starts = require('../lib/start.cjs')(lib);
  const locks = require('../lib/stored-locks.cjs')(lib);
  const { BUILDS, stopped } = require('../lib/cannot-build.cjs')(lib);
  const { lastRound, sessionWorkflow } = require('../lib/session.cjs')(lib);
  const { isCause, isFile, lockedChecks } = require('../lib/rewrites.cjs')(lib);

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

  // commitsOf returns { commits, alone, previous }. commits is a Map of each folder of the
  // review to its commit: '.' to qory.review_session.commit of the inputs, the commit of the
  // review, and the name of each entry of qory.review_session.repositories with a name and a
  // commit to that commit. alone reports whether no such entry has a commit after its base.
  // previous is qory.review_session.previous_findings, the path of the findings of the
  // reviewers, or undefined.
  function commitsOf(io, inputs) {
    const got = readQory(io.cwd, inputs, io.env);
    if (got.problem) throw new Missing(INPUTS_FIX, [`${got.problem}.`]);
    const session = isObject(got.qory) ? got.qory.review_session : undefined;
    const commit = isObject(session) ? session.commit : undefined;
    if (typeof commit !== 'string' || !commit) {
      throw new Missing(INPUTS_FIX, [`${inputs} has no qory.review_session.commit.`]);
    }
    const commits = new Map([['.', commit]]);
    const others = Array.isArray(session.repositories) ? session.repositories : [];
    for (const one of others) {
      if (isObject(one) && typeof one.name === 'string' && one.name !== '.' &&
        typeof one.commit === 'string' && one.commit && !commits.has(one.name)) {
        commits.set(one.name, one.commit);
      }
    }
    return { commits, alone: others.every((one) => isObject(one) &&
      typeof one.commit === 'string' && one.commit === one.base),
    previous: session.previous_findings };
  }

  // reviewCounts reports whether the newest review still judges the change by what counts now:
  // of each type of REVIEWED, the newest version counts and is older than the verdict of that
  // review. A version of the same second counts as newer.
  function reviewCounts(root, io) {
    const { index } = new Context(root, 'check', io.home);
    const versions = (type) => (index ? index.artifacts : [])
      .filter((one) => one.type === type).map((one) => one.versions);
    const live = (one) => one.cancelled !== true && one.withdrawn !== true;
    const newest = (list) => list.reduce((top, one) => (!top || one.number > top.number ? one
      : top), null);
    const review = newest(versions('verdict').flat().filter((one) => live(one) &&
      isObject(one.writer) && one.writer.workflow === REVIEW));
    return review !== null && REVIEWED.every((type) => versions(type).every((list) =>
      !list.length || (live(newest(list)) &&
        list.every((one) => Date.parse(one.at) < Date.parse(review.at)))));
  }

  // fromReview reports whether rows, the rows of a session, start at the commits of the review:
  // the base of the first row of each folder is the commit of that folder in commits.
  function fromReview(rows, commits) {
    const firsts = new Map();
    for (const row of rows) {
      const folder = typeof row.folder === 'string' ? row.folder : '.';
      if (!firsts.has(folder)) firsts.set(folder, row.base);
    }
    return [...firsts].every(([folder, base]) => commits.get(folder) === base);
  }

  // onlyScripts reports whether rows, the rows of a session, are done steps script: and disputes
  // that the script after them answers; see the top of the script. previous is the path of the
  // findings of the reviewers. A file that cannot be read lets no dispute count.
  function onlyScripts(rows, previous) {
    const script = (row) => row !== undefined && row.state === 'done' &&
      /^script:/.test(row.id) && !defectOf(row);
    const disputes = rows.filter((row) => !script(row));
    if (!rows.length || !disputes.every((row) => row.state === 'done' &&
      /^fix:f[1-9][0-9]*$/.test(row.id) && isObject(row.reply) &&
      row.reply.kind === 'disputed' && row.commit === row.base &&
      script(rows[rows.indexOf(row) + 1]))) return false;
    if (!disputes.length || previous === undefined) return true;
    try {
      const { findings } = JSON.parse(fs.readFileSync(previous, 'utf8'));
      return !disputes.some((row) => findings.some((one) => `fix:${one.id}` === row.id));
    } catch {
      return false;
    }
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

  // builder returns the workflow whose last session the review session of io reads.
  const builder = (io) => (sessionWorkflow(io) === TRACK_REVIEW ? TRACK_WORKFLOW : WORKFLOW);

  // lastSession returns the rows of workflow of run, of the highest session below
  // current, the session of the review. A row of current or a later session is forged.
  function lastSession(steps, run, current, workflow = WORKFLOW) {
    const mine = steps.filter((row) => row.workflow === workflow && row.run === run &&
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
  // whose report has the line of a change to the build plan. implement-plan changes no plan
  // for such a finding, which stays open, and goes on with the next step, so the row counts as
  // neither done nor failed. The ledger check of review-implementation has the same rule for its
  // open step. step begin sets the severity from the open-findings.json of qory.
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
  function findingOf(point) {
    const run = new Run(null);
    pointCheck(run, point, 1, new Set());
    return run.findings.length === 0 ? null : run.findings[0];
  }

  // send runs `<qory> run verdict` with args, and returns whether it exited 0.
  function send(io, ...args) {
    const ran = childProcess.spawnSync(io.qory || qoryPath(), ['run', 'verdict', ...args],
      { cwd: io.cwd, env: io.env, encoding: 'utf8', timeout: 100000 });
    return !ran.error && ran.status === 0;
  }

  // verdict runs `<qory> run verdict changes-requested --points <file>`, and once more with no
  // points when that fails, and returns the last line of the verb: a session that records no
  // verdict here ends as qory decides, which may be passed, so a verdict that qory refuses with
  // the points still makes the loop go round. count is the number of the points.
  // verdict returns { line, sent }: the line of the verdict, and whether qory recorded one.
  function verdict(io, file, count) {
    if (send(io, 'changes-requested', '--points', file)) {
      return { sent: true, line: `Start no reviewer: the run recorded changes-requested with ${
        count === 1 ? 'that point' : 'those points'}.` };
    }
    return send(io, 'changes-requested')
      ? { sent: true, line: 'Start no reviewer: qory refused the points, so the run recorded ' +
        'changes-requested with no point.' }
      : { sent: false,
        line: 'Start no reviewer: qory run verdict failed, so the run ends with no verdict.' };
  }

  function run(io, inputs) {
    const current = runOf(io);
    const { commits, alone, previous } = commitsOf(io, inputs);
    const root = artifactFolder(io);
    const rows = lastSession(rowsOf(root), current.run, current.session);
    if (onlyScripts(rows, previous) && alone && fromReview(rows, commits) &&
      reviewCounts(root, io)) {
      const sent = send(io, 'passed');
      io.out.write(sent
        ? 'The last review still counts: only demo scripts changed.\n' +
          'Start no reviewer: the run recorded passed.\n'
        : 'Review the change: qory refused the verdict passed.\n');
      return 0;
    }
    const parts = stopped(rows).map(({ row }) => row);
    const steps = rows.filter((row) => row.id !== 'plan' && !deferred(row) &&
      !parts.includes(row));
    const failed = steps.filter((row) => row.state === 'failed');
    const done = steps.filter((row) => row.state === 'done');
    if (!failed.length || done.length || !fromReview(rows, commits)) {
      io.out.write('Review the change: the last implement-plan session of this run has ' +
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
        : findingOf(one);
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
    const sent = verdict(io, file, 1);
    io.out.write(`${point.text}\n${sent.line}\n`);
    return sent.sent ? 0 : 1;
  }

  // record writes points to file of root, runs the verdict with it, prints the text of each
  // point and the line of the verdict, and returns 0, or 1 when qory recorded no verdict.
  function record(io, root, name, points) {
    const file = path.join(root, name);
    writeJson(file, points);
    mark(io, file);
    const sent = verdict(io, file, points.length);
    io.out.write(`${points.map((point) => point.text).join('\n')}\n${sent.line}\n`);
    return sent.sent ? 0 : 1;
  }

  // pointOf returns the first of texts, each the text of a point with the action action, that
  // has no key and passes the check of a point, as a point. The last text has no word of an
  // agent, so a text that fails is a fault of the harness.
  function pointOf(io, texts, action) {
    const values = secrets.secretValues(io.env);
    let finding = null;
    for (const text of texts) {
      const one = { text, action };
      const found = secrets.scanLine(text, values) ? 'The text of the point has a key.'
        : findingOf(one);
      if (!found) return one;
      finding = finding || found;
    }
    throw new Missing('Send this line to the harness maintainers.', [finding.split('\n')[0]]);
  }

  // stopsOf returns { criteria, answers, screens, files, limits, lost, wrong } of the Blocked:
  // lines of rows, the rows of one session: the reason of each criterion id and of each
  // question id, the paths of the screen files, the paths of the files that the plan does not
  // list, the rows at the limit of changes to the build plan, and the rows whose acceptance checks
  // were lost, each once, from the report of each failed row whose step no later row ended
  // done. wrong has the reason of each criterion whose locked check is wrong, the only line of
  // the fast track.
  function stopsOf(rows) {
    const out = { criteria: new Map(), answers: new Map(), screens: [], files: [], limits: [],
      lost: [], wrong: new Map() };
    rows.forEach((row, at) => {
      if (row.state !== 'failed' || row.id === 'plan' || typeof row.report !== 'string' ||
        rows.slice(at + 1).some((one) => one.id === row.id && one.state === 'done')) return;
      for (const line of row.report.replace(/\r\n?/g, '\n').split('\n').map((one) => one.trim())) {
        if (row.workflow === TRACK_WORKFLOW) {
          const wrong = WRONG_STOP.exec(line);
          if (wrong && !out.wrong.has(wrong[1])) out.wrong.set(wrong[1], plainOf(wrong[2] || ''));
          continue;
        }
        const criterion = CRITERION_STOP.exec(line);
        const answer = ANSWER_STOP.exec(line);
        const screen = SCREEN_STOP.exec(line);
        if (criterion && !out.criteria.has(criterion[1])) {
          out.criteria.set(criterion[1], plainOf(criterion[2] || ''));
        }
        if (answer && !out.answers.has(answer[1])) out.answers.set(answer[1], plainOf(answer[2]));
        if (screen && !out.screens.includes(screen[1])) out.screens.push(screen[1]);
        const file = FILE_STOP.exec(line);
        if (file && !out.files.includes(file[1])) out.files.push(file[1]);
        if (PLAN_LIMIT_STOP.test(line) && !out.limits.includes(row)) out.limits.push(row);
        if (LOST_STOP.test(line) && !out.lost.includes(row)) out.lost.push(row);
      }
    });
    return out;
  }

  // criterionTexts returns the texts of the point of the criterion id with reason, the first
  // with the first sentence of the criterion in the newest acceptance criteria of root and the
  // reason, the last with no word of an agent or of the criteria. head, none and says are the
  // words before the criterion, those in place of it, and what the point says of it.
  function criterionTexts(io, root, id, reason, { head = '', none = 'An acceptance criterion',
    says = 'cannot be met as approved' } = {}) {
    let words = '';
    try {
      const newest = new Context(root, 'check', io.home)
        .newest('acceptance-criteria', 'acceptance-criteria.json');
      const found = JSON.parse(newest.text).criteria
        .find((one) => isObject(one) && one.id === id);
      words = found && typeof found.text === 'string' ? plainOf(found.text) : '';
    } catch {
      words = '';
    }
    const name = `${head}${id.toUpperCase()}`;
    const end = reason.endsWith('...') ? '' : '.';
    return [
      ...(words && reason ? [`${name}, "${words}", ${says}: ${reason}${end}`,
        `${name}, "${cutWords(words, CELL_WORDS)}", ${says}: ` +
          `${cutWords(reason, REASON_WORDS)}${cutWords(reason, REASON_WORDS).endsWith('...')
            ? '' : '.'}`] : []),
      ...(words ? [`${name}, "${cutWords(words, CELL_WORDS)}", ${says}.`] : []),
      ...(reason ? [`${none} ${says}: ` +
        `${cutWords(reason, REASON_WORDS)}${cutWords(reason, REASON_WORDS).endsWith('...')
          ? '' : '.'}`] : []),
      `${none} ${says}.`,
    ];
  }

  // wrongTexts returns the texts of the point of the locked check of the criterion id that is
  // wrong for reason. Each has the id outside double quotes, as namedIn of lib/rewrites.cjs
  // reads it.
  const wrongTexts = (io, root, id, reason) => criterionTexts(io, root, id, reason,
    { head: 'The check of ', none: `The check of ${id.toUpperCase()}`, says: 'is wrong' });

  // answerTexts returns the texts of the point of the answer to the question id with reason,
  // the first with the answer of that question in the questions of root: its option, else the
  // first sentence of its note, cut to ANSWER_WORDS words.
  function answerTexts(io, root, id, reason) {
    let words = '';
    try {
      const found = new Context(root, 'check', io.home).questions()
        .find((one) => isObject(one) && one.id === id);
      const answer = found && isObject(found.answer) ? found.answer : {};
      const given = [answer.option, answer.note].find((one) => typeof one === 'string' &&
        one.trim());
      words = given ? cutWords(plainOf(given), ANSWER_WORDS) : '';
    } catch {
      words = '';
    }
    const cut = cutWords(reason, REASON_WORDS);
    const end = cut.endsWith('...') ? '' : '.';
    return [
      ...(words ? [`The build cannot follow the answer "${words}": ${cut}${end}`] : []),
      `The build cannot follow an answer of a member: ${cut}${end}`,
      'The build cannot follow an answer of a member.',
    ];
  }

  // roundTexts returns the texts of the point of step, as stepOf returns it, whose change to the
  // build plan no later round could build. report is that of its row: the first text has the
  // change that the writer named, and the last no word of an agent.
  function roundTexts(step, report) {
    const lines = report.replace(/\r\n?/g, '\n').split('\n').map((line) => line.trim());
    const line = lines.find((one) => PLAN_STOP.test(one)) || '';
    const reason = cutWords(plainOf(line.replace(PLAN_STOP, '')), REASON_WORDS);
    const render = (it, why) => `${it[0].toUpperCase()}${it.slice(1)} needs a change to the ` +
      `build plan${why ? `: ${why}` : ''}${why.endsWith('...') ? '' : '.'}`;
    const whole = `${step.head}${step.words}${step.tail}`;
    const cut = `${step.head}${cutWords(step.words, CELL_WORDS)}${step.tail}`;
    return [render(whole, reason), render(cut, reason), render(cut, ''), render(step.other, '')];
  }

  // screenTexts returns the texts of the point of the screen files paths: the first with the
  // first SCREEN_PATHS paths, the last with none.
  function screenTexts(paths) {
    return pathTexts('The change alters a screen that has no demo in the acceptance criteria',
      paths);
  }

  // pathTexts returns the texts of a point that starts with start and lists paths: the first
  // with the first SCREEN_PATHS paths, the last with none.
  function pathTexts(start, paths) {
    const rest = paths.length - SCREEN_PATHS;
    const shown = paths.slice(0, SCREEN_PATHS).map((one) => one.replace(CONTROL_ALL, ' '))
      .join(', ');
    return [`${start}: ${shown}${rest > 0 ? `, and ${rest} more` : ''}.`, `${start}.`];
  }

  // limitTexts returns the texts of the point of step, as stepOf returns it, whose change the
  // build plan did not get at the limit: the first with the words of the step, the last with
  // no word of an agent.
  function limitTexts(step) {
    const render = (it) => `Qory could not change the build plan for ${it}, so it is not ` +
      'built.';
    return [render(`${step.head}${step.words}${step.tail}`),
      render(`${step.head}${cutWords(step.words, CELL_WORDS)}${step.tail}`), render(step.other)];
  }

  // planTexts returns the texts of the point of row, a row of limits of stopsOf: roundTexts for
  // the line of the last round of the build, whose finding gives the words of the step, else
  // limitTexts.
  function planTexts(io, inputs, row, root) {
    const step = stepOf(io, inputs, row, root);
    const line = ROUND_STOP.exec(row.report.split('\n')[0]);
    if (!line) return limitTexts(step);
    return roundTexts(line[1] ? { head: '"', words: plainOf(line[1]), tail: '"',
      other: step.other } : step, row.report);
  }

  // screenFile returns the paths of the lines of screens in file, each once. A file that
  // cannot be read throws: it never counts as a change with no such screen file.
  function screenFile(io, file) {
    let text;
    try {
      text = fs.readFileSync(path.resolve(io.cwd, file), 'utf8');
    } catch {
      throw new Missing('Run screens with --list, then give go-back --screens that file.',
        [`${file} cannot be read.`]);
    }
    const paths = text.replace(/\r\n?/g, '\n').split('\n')
      .map((line) => SCREEN_LINE.exec(line)).filter(Boolean).map((found) => found[1]);
    return [...new Set(paths)];
  }

  // known throws when verb cannot tell the rows of the last implement-plan session: with
  // no copy of the ledger, which resume writes, or with a QORY_SESSION that is no number. built
  // starts the reviewers then; go-back never counts either as no line.
  function known(root, current, verb = 'go-back') {
    if (!fs.existsSync(path.join(root, LEDGER))) {
      throw new Missing(`Run checks.cjs resume, then ${verb} again.`,
        [`${LEDGER} is missing.`]);
    }
    if (!current.session) {
      throw new Missing(`Run ${verb} in a session of qory.`, ['QORY_SESSION is no number ' +
        `of a session, so ${verb} cannot select the rows of the session before it.`]);
    }
  }

  // stops returns the stops of the last session of builder below the session of io, as
  // stopsOf lists them, for the end check of a review session, which has root, the artifact
  // folder. It returns null when the session or the ledger is not known.
  function stops(io, root) {
    try {
      const current = runOf(io);
      known(root, current);
      return stopsOf(lastSession(rowsOf(root), current.run, current.session, builder(io)));
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      return null;
    }
  }

  // The sessions of one run share the artifact folder, so a file of an earlier session can
  // outlive it. mark writes the run and the session of io beside file, as <file>.session, and
  // nothing when they are not known; mine reports whether file has the mark of the run and
  // the session of io. A file with no mark, or with another one, is of no session that the
  // end check can name, so it does not count.
  const markOf = (file) => `${file}.session`;
  function session(io) {
    try {
      const current = runOf(io);
      return current.session ? current : null;
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      return null;
    }
  }
  function mark(io, file) {
    const current = session(io);
    if (current) writeJson(markOf(file), current);
    else fs.rmSync(markOf(file), { force: true });
  }
  function mine(io, file) {
    const current = session(io);
    if (!current || !fs.existsSync(file)) return false;
    try {
      const kept = JSON.parse(fs.readFileSync(markOf(file), 'utf8'));
      return isObject(kept) && kept.run === current.run && kept.session === current.session;
    } catch {
      return false;
    }
  }

  function goBack(io, inputs, screens) {
    const current = runOf(io);
    const got = readQory(io.cwd, inputs, io.env);
    if (got.problem) {
      throw new Missing('Give go-back --inputs the inputs.json that qory wrote for the run.',
        [`${got.problem}.`]);
    }
    const root = artifactFolder(io);
    const workflow = builder(io);
    if (screens === null) known(root, current);
    const stops = screens === null
      ? stopsOf(lastSession(rowsOf(root), current.run, current.session, workflow))
      : { criteria: new Map(), answers: new Map(), screens: screenFile(io, screens),
        files: [], limits: [], lost: [], wrong: new Map() };
    // A lock lost in the store, such as one of a cancelled run, stops no step when no step runs
    // run locked, so go-back reads the store too.
    if (screens === null && workflow === WORKFLOW && !stops.lost.length &&
      locks.lost(io, 'go-back')) {
      stops.lost.push(null);
    }
    const points = [
      ...[...stops.criteria].map(([id, reason]) => criterionTexts(io, root, id, reason)),
      ...[...stops.answers].map(([id, reason]) => answerTexts(io, root, id, reason)),
      ...(stops.screens.length ? [screenTexts(stops.screens)] : []),
      ...(stops.files.length ? [pathTexts('The change needs a file that the plan does not ' +
        'list', stops.files)] : []),
      ...stops.limits.map((row) => planTexts(io, inputs, row, root)),
      ...(stops.lost.length || stops.wrong.size ? [[LOST_TEXT]] : []),
    ].slice(0, MAX_POINTS).map((texts) => pointOf(io, texts, 'go_back'));
    points.push(...[...stops.wrong].slice(0, MAX_POINTS - points.length)
      .map(([id, reason]) => pointOf(io, wrongTexts(io, root, id, reason), 'run_again')));
    if (!points.length) {
      io.out.write(screens === null
        ? `Go on: the last ${workflow} session of this run reported no change that ` +
          'the plan must make.\n'
        : 'Go on: no screen file of the change needs a demo criterion.\n');
      return 0;
    }
    return record(io, root, GO_BACK_POINTS, points);
  }

  // checksBack is go-back with rest, the arguments of findings round.
  function checksBack(io, rest) {
    const root = artifactFolder(io);
    const { checks } = lockedChecks(io, root, 'go-back');
    const given = lib.roundArgs(rest);
    const earlier = given.previous === null ? [] : lib.previousFindings(io, given.previous);
    // A finding that its reviewer left out of the report is still as the earlier round has it.
    const open = lib.openAfter(io, given).found.map((one) => (one.left
      ? earlier.find(({ id }) => id === one.id) : { ...one, state: 'open' }));
    if (!open.some((one) => isCause(one) && checks.some((check) => isFile(one.file, check)))) {
      io.out.write('Go on: no blocking finding is on the file of a locked check.\n');
      return 0;
    }
    return record(io, root, GO_BACK_POINTS, [pointOf(io, [LOST_TEXT], 'go_back')]);
  }

  // partsOf returns the parts that cannot be built of the sessions of this run before that of io,
  // in the ledger of root.
  function partsOf(io, root) {
    const current = runOf(io);
    known(root, current, 'cannot-build');
    return stopped(rowsOf(root).filter((row) => BUILDS.includes(row.workflow) &&
      row.run === current.run && Number.isInteger(row.session) && row.session < current.session));
  }

  // unstopped reports whether the review session of io has to run cannot-build and did not.
  function unstopped(io, root) {
    try {
      return partsOf(io, root).length > 0 && !mine(io, path.join(root, PART_POINTS));
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      return false;
    }
  }

  function cannotBuild(io, rest) {
    const root = artifactFolder(io);
    const parts = partsOf(io, root);
    if (!parts.length) {
      io.out.write('Go on: no step of this run has a part that cannot be built.\n');
      return 0;
    }
    const ids = parts.map(({ row }) => row.id);
    const others = lib.openAfter(io, lib.roundArgs(rest)).found.filter((one) =>
      one.severity === 'blocking' && !(one.id !== null && (ids.includes(`fix:${one.id}`) ||
        (one.left && ids.includes(lib.TRACK_STEP)))));
    const file = path.join(root, PART_POINTS);
    const save = (points) => {
      writeJson(file, points);
      mark(io, file);
    };
    if (others.length && !lastRound(io)) {
      save([]);
      io.out.write(`Go on: the next round fixes ${plural(others.length,
        'other blocking finding')} first.\n`);
      return 0;
    }
    const once = (texts, other) => [...new Set(texts)].map((text) => [text,
      cutWords(text, REASON_WORDS), other]);
    const all = [...once(parts.map(({ text }) => text),
      'A part that a person asked for can\'t be built.'),
    ...once(others.map(({ point }) => point), 'The review left a finding open.')];
    const kept = all.length > MAX_POINTS ? all.slice(0, MAX_POINTS - 1) : all;
    const points = kept.map((texts) => pointOf(io, texts, 'run_again'));
    if (kept.length < all.length) {
      points.push({ text: lib.END_POINT(all.length - kept.length), action: 'run_again' });
    }
    save(points);
    const sent = send(io, 'escalate', '--points', file) || send(io, 'escalate');
    io.out.write(`${points.map((point) => point.text).join('\n')}\n${sent
      ? 'Stopped: the run recorded escalate with the points.'
      : 'Stopped: qory run verdict failed, so the run ends with no verdict.'}\n`);
    return sent ? 0 : 1;
  }

  const PARTS_USAGE = 'Give cannot-build --inputs <path of inputs.json>, then the arguments of ' +
    'findings round.';
  const GO_BACK_USAGE = 'Give go-back --inputs <path of inputs.json>, and --screens <file> ' +
    'for the list of screens.';
  const plainArg = (value) => typeof value === 'string' && value && !value.startsWith('-');

  return { stops, screenFile, mark, mine, unstopped, verbs: {
    'cannot-build': {
      usage: ['cannot-build --inputs <path> <reports> --reviewers <names> [--suite <file>]' +
        '\n       [--previous <file>]'],
      args: (io, what, rest) => (what !== '--inputs' || !plainArg(rest[0]) ? PARTS_USAGE
        : [lib.roundArgs(rest.slice(1))].find((one) => typeof one === 'string') || null),
      run: (io, what, rest) => cannotBuild(io, rest.slice(1)),
    },
    'go-back': {
      usage: ['go-back --inputs <path> [--screens <file>]',
        'go-back --inputs <path> <reports> --reviewers <names> [--suite <file>]' +
        '\n       [--previous <file>]'],
      args: (io, what, rest) => {
        if (what !== '--inputs' || !plainArg(rest[0])) return GO_BACK_USAGE;
        if (plainArg(rest[1])) {
          return [lib.roundArgs(rest.slice(1))].find((one) => typeof one === 'string') || null;
        }
        return rest.length === 1 || (rest.length === 3 && rest[1] === '--screens' &&
          plainArg(rest[2])) ? null : GO_BACK_USAGE;
      },
      run: (io, what, rest) => (plainArg(rest[1]) ? checksBack(io, rest.slice(1))
        : goBack(io, rest[0], rest.length === 3 ? rest[2] : null)),
    },
    built: {
      usage: ['built --inputs <path>'],
      args: (io, what, rest) => (what === '--inputs' && rest.length === 1 && rest[0] &&
        !rest[0].startsWith('-') ? null : USAGE),
      run: (io, what, rest) => run(io, rest[0]),
    },
  } };
};

module.exports = (lib) => make(lib).verbs;
// stops, unstopped, screenFile and mine, for the end check of a review session
// (lib/blocked-criterion.cjs), and mark, for the list of screens (verbs/screens.cjs).
module.exports.facts = (lib) => {
  const { stops, screenFile, mark, mine, unstopped } = make(lib);
  return { stops, screenFile, mark, mine, unstopped };
};
