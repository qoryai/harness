// The rules of the build ledger, which workflow-checks.cjs adds to the registry as ledger: the
// frame of the verbs step and resume is in verbs/ledger.cjs of running-a-workflow, and this file
// adds the type build-ledger, its ids, the members base, commit, script_sha256 and severity,
// the checks of edits made outside a step, the check that a step's reviewer passed its file,
// and the point of the full ledger.
//
// base, the commit a step started on, holds within one session only, because commits outside
// a step happen between sessions, and a cancelled run can leave its commits on no branch. A
// row replays only when its commit is an ancestor of the head, so a lost step runs again. Each
// row of a session takes the commit of the session's newest row with a commit, else the head
// at which the session started, which resume records as the origin of the session, and needs
// the head to be that commit. A failed or running row has no commit, so the session goes on
// from the commit before a failed step. step begin and step end done need a checkout with no
// change, an untracked file that git does not ignore included; step end done records the head
// as its commit. So each change of the checkout after a failed step is that step's change.
//
// A step runs in one folder of the run: the working folder, or with --folder <name> the folder
// of that name in qory.change_requests, whose row has the member folder. A row with no folder
// is of the working folder. Each folder has its own chain: a row takes the commit of the
// newest row of its folder in the session, else the head of that folder's checkout at resume,
// and base, commit, the checks of changes and the replay read that checkout. A revert takes
// back the rows of its folder only. Only git runs in the folder's checkout: the artifact
// folder and the path of --inputs stay those of the call.
'use strict';

const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const { FOLDER_NAME } = require('./start.cjs');
const { SCHEMAS } = require('./template.cjs');

module.exports = (lib) => {
  const {
    FINDINGS_BYTES, MAX_BYTES, Missing, isObject, quote, reviewerFindings, schema, sha256,
  } = lib;
  const rewrites = require('./rewrites.cjs')(lib);

  const TYPE = 'build-ledger';
  const LOADED = schema.load(SCHEMAS, TYPE);
  const DEFS = LOADED.schema.$defs;
  const ID = new RegExp(DEFS.step.properties.id.pattern);
  const SHA256 = new RegExp(DEFS.sha256.pattern);
  const COMMIT = new RegExp(DEFS.commit.pattern);

  // The point of the 101st row: its text names the criteria that are not built. It has no fix:
  // the buttons of the escalation are the steps for the person.
  const LIMIT = 'The build is at its limit of 100 steps, and';
  // The longest text of a point, as
  // running-a-workflow (SKILL.md:267: "one line of 1 to 500 characters") lists.
  const POINT_TEXT = 500;
  const MORE = (m) => `and ${m} more, listed in the acceptance criteria of this work item.`;
  // A file name, which the check of a point refuses in its text: FILE_NAME of types/points.cjs.
  const FILE_NAME = /(?:^|[^\w.-])[a-z0-9][a-z0-9_-]*\.(?:md|json|js|cjs|svg)(?![\w-])/;

  // The most changes to the build plan in implement-plan for one run, which start counts.
  const PLAN_CHANGES = 3;
  // The line that finish writes at that limit to the report of a failed step that needs a
  // change to the build plan (PLAN_STOP, the line of its writer), which stopsOf of
  // verbs/built.cjs reads (PLAN_LIMIT_STOP), and the most bytes of a report as the ledger
  // has it (types/build-ledger.cjs, REPORT_BYTES).
  const PLAN_LIMIT_LINE = 'Blocked: needs the build plan done again: the run started ' +
    `${PLAN_CHANGES} changes to the build plan.`;
  const REPORT_BYTES = 8192;
  const PLAN_STOP = /^(?:\*\*)?Blocked:(?:\*\*)?[ \t]+needs a change to the build plan:/;
  // planLimit reports whether the rows steps have PLAN_CHANGES rows plan with the run run, in
  // any state, of a workflow other than plan-implementation, whose step plan is the first plan
  // and no change to it: a row under any other name counts, so a wrong name passes no limit.
  const planLimit = (steps, run) => steps.filter((row) => row.id === 'plan' &&
    row.workflow !== 'plan-implementation' && row.run === run).length >= PLAN_CHANGES;

  // sessionWorkflow returns the workflow of the session, qory.workflow.name of the
  // inputs.json in the harness home of the plugin of io, which no argument of a call sets, or
  // null with no home, with an inputs.json that cannot be read, or with no such name, as
  // outside a run and with a qory that writes no qory.workflow.
  function sessionWorkflow(io) {
    const home = homeOf(io.plugin);
    if (!home) return null;
    try {
      const { name } = JSON.parse(fs.readFileSync(path.join(home, 'inputs.json'), 'utf8'))
        .qory.workflow;
      return typeof name === 'string' ? name : null;
    } catch {
      return null;
    }
  }

  const LOCK = 'acceptance-lock.json';
  const REPORT_LINE = (file) => `The report of this file is ${file}.`;

  const brief = (commit) => commit.slice(0, 12);

  // A step that fixes a finding of the work item, whose reply qory posts after the session, a
  // step that fixes a point of feedback, whose reply the build report lists, and the line of
  // the reply in its report. The reason has 1 to 2,000 characters, as qory reads it.
  const FINDING_STEP = /^fix:f[1-9][0-9]{0,8}$/;
  const POINT_STEP = /^fix:p[1-9][0-9]{0,8}$/;
  const REPLY = /^(?:\*\*)?Reply:(?:\*\*)?[ \t]+(fixed|disputed):[ \t]*(.*)$/;
  const REASON = 2000;

  // reply returns the reply of the report of the step id, { kind, reason }, or the finding of a
  // report that has no line Reply: with a reason, or more than one. A point of feedback is what
  // a person asked for, so the reply of its step is fixed, never disputed.
  // A report of null is a call with no --report, or, when reported, a report that is too long
  // for the ledger, as the other finding of the call shows: the limit is 8,192 bytes, REPORT_BYTES
  // of the ledger verb of running-a-workflow.
  function reply(id, report, reported) {
    const found = (report || '').replace(/\r\n?/g, '\n').split('\n')
      .map((line) => REPLY.exec(line.trimEnd())).filter(Boolean);
    const reason = found.length === 1 ? lib.cut(lib.plainText(found[0][2]), REASON) : '';
    const point = POINT_STEP.test(id);
    if (reason && point && found[0][1] === 'disputed') {
      return { finding: `Write Reply: fixed: <reason> in the report of ${id}.\nA person's point ` +
        'has no dispute.' };
    }
    if (reason) return { reply: { kind: found[0][1], reason } };
    const none = reported ? 'Shorten the report to at most 8 KB: it is too long for the ledger, ' +
      'so its line Reply: is not read.' : 'Give the call --report.';
    const cause = report === null ? none : (found.length > 1
      ? `The report has ${found.length} lines Reply:.`
      : (found.length ? 'The line Reply: has no reason.' : 'The report has no line Reply:.'));
    return { finding: `Add one line Reply: fixed: <what changed> ${point ? ''
      : 'or Reply: disputed: <why> '}to the report of ${id}.\n${cause}` };
  }
  const starts = require('./start.cjs')(lib);
  const { stepFiles } = require('./step-files.cjs')(lib);
  const { agentOf, homeOf } = require('./roles.cjs')(lib);
  const { keeps } = require('./kept-checks.cjs');
  const locks = require('./stored-locks.cjs')(lib);

  // git runs git in the working folder of the session.
  function git(io, args) {
    return childProcess.spawnSync('git', ['-C', io.cwd, ...args],
      { env: io.env, encoding: 'utf8', timeout: 60000, maxBuffer: 64 * 1024 * 1024 });
  }

  // head returns the full id of the commit that the checkout is on.
  function head(io) {
    const ran = git(io, ['rev-parse', '--verify', 'HEAD^{commit}']);
    const id = ran.status === 0 ? ran.stdout.trim() : '';
    if (!COMMIT.test(id)) {
      throw new Missing('Run step and resume in the checkout of the work.\ngit rev-parse HEAD ' +
        'failed in the working folder.');
    }
    return id;
  }

  // follows reports whether commit is top or one of its ancestors. A commit that the checkout
  // does not have, such as one of a cancelled run, is none.
  function follows(io, commit, top) {
    if (commit === top) return true;
    return git(io, ['merge-base', '--is-ancestor', commit, top]).status === 0;
  }

  // changed returns the path of each file of the checkout that differs from its head, an
  // untracked file that git does not ignore included. The paths of porcelain v1 start at the
  // top of the checkout, also from a subfolder, and a rename has its source in the next part.
  // qory keeps .qory out of every commit, so its files count as none.
  function changed(io) {
    const ran = git(io, ['status', '--porcelain=v1', '-z', '--untracked-files=all']);
    if (ran.status !== 0) {
      throw new Missing('Run checks.cjs step in the checkout of the work.\ngit status failed in ' +
        'the working folder.');
    }
    const parts = ran.stdout.split('\0');
    const files = [];
    for (let at = 0; at < parts.length; at += 1) {
      const entry = parts[at];
      if (entry.length < 4) continue;
      if (/^[RC]/.test(entry)) at += 1;
      const file = entry.slice(3);
      if (file !== '.qory' && !file.startsWith('.qory/')) files.push(file);
    }
    return files;
  }

  // listedFiles returns the paths of the list "Files:" of text, a report: the lines directly
  // under the first line outside a code block that is only "Files:", each "- <path>", up to
  // the first other line, with no code marks around a path, as the report writes it.
  function listedFiles(text) {
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    let fenced = false;
    let at = -1;
    for (const [place, line] of lines.entries()) {
      if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
      else if (!fenced && line.trim() === 'Files:') {
        at = place;
        break;
      }
    }
    const files = [];
    for (let place = at + 1; at >= 0 && place < lines.length; place += 1) {
      const item = /^\s*- `?([^`\s]+)`?\s*$/.exec(lines[place]);
      if (!item) break;
      files.push(item[1]);
    }
    return files;
  }

  // realOf returns the real path of file, an absolute path, through its nearest folder that
  // exists, since a listed file can be deleted.
  function realOf(file) {
    try {
      return fs.realpathSync(file);
    } catch {
      const parent = path.dirname(file);
      return parent === file ? file : path.join(realOf(parent), path.basename(file));
    }
  }

  // unlisted returns the line of each path that changed since its base in the checkout of each
  // of places, each { name, io, base }: the name of a folder of the run, the io of its checkout
  // and the commit to compare with, that no list "Files:" of a report of the writer of checks
  // in root lists, or null. A place whose checkout git cannot read is left out. A report of the
  // writer is .reports/<agent>-<n>.md of root, with the agent of the role check-writer as
  // roles.json binds it, and each start of the writer lists only the files of that start, so
  // every report counts. A listed path is from the working folder of io, or absolute, and git's
  // paths are from the top of each checkout, so each listed path and each Result file counts by
  // its path from that top, as changesOf of lib/plan.cjs reads a Result file: a file of another
  // folder is listed by its path below the working folder. A path under .qory/, which the
  // harness writes, and a Result file of the build plan, of ## Commands for the working folder
  // and of ## Commands in <name> for another, the output of a check, count as none. A path of
  // another folder shows as <name>: <path>. The writer gets the line from
  // workflow-write-acceptance-checks (SKILL.md:156-160: "Undo each change that no").
  function unlisted(io, places, root) {
    const cwd = realOf(path.resolve(io.cwd));
    const agent = agentOf(homeOf(io.plugin), 'check-writer', 'acceptance-check-writer');
    const name = (one) => one.startsWith(`${agent}-`) &&
      /^[0-9]{1,9}\.md$/.test(one.slice(agent.length + 1));
    let names = [];
    try {
      names = fs.readdirSync(path.join(root, '.reports')).filter(name);
    } catch {
      names = [];
    }
    const given = names.flatMap((one) => {
      try {
        return listedFiles(fs.readFileSync(path.join(root, '.reports', one), 'utf8'));
      } catch {
        return [];
      }
    });
    const missing = [];
    for (const place of places) {
      const diff = git(place.io, ['diff', '--name-only', '--no-renames', '-z', place.base]);
      const shown = git(place.io, ['rev-parse', '--show-toplevel']);
      if (diff.status !== 0 || shown.status !== 0 || !shown.stdout.trim()) continue;
      const top = realOf(shown.stdout.trim());
      // fromTop returns file, absolute or from the folder from, as a path from the top.
      const fromTop = (file, from) => path.relative(top, realOf(path.resolve(from, file)));
      let results = [];
      try {
        results = Object.values(lib.readPlan(io, { none: true, folder: place.name }).commands)
          .flat().map((row) => row.resultFile).filter(Boolean).map((file) => fromTop(file, top));
      } catch (error) {
        if (!(error instanceof Missing)) throw error;
      }
      const listed = new Set(given.map((file) => fromTop(file, cwd)));
      missing.push(...[...new Set([...changed(place.io),
        ...diff.stdout.split('\0').filter(Boolean)])]
        .filter((file) => file !== '.qory' && !file.startsWith('.qory/') &&
          !results.includes(path.normalize(file)) && !listed.has(path.normalize(file)))
        .map((file) => (place.name === '.' ? file : `${place.name}: ${file}`)));
    }
    if (!missing.length) return null;
    const are = missing.length === 1 ? 'is' : 'are';
    return 'Undo each change that no report of the writer lists under "Files:", or list it ' +
      `there.\n${lib.plural(missing.length, 'changed path')} ${are} in no such list, such as ` +
      `${quote(missing[0])}.`;
  }

  // checkPlaces returns the places of unlisted for row, a row of the step checks of the folder
  // began, whose checkout at has: that checkout from the base of the row, and each other folder
  // of the run whose head resume recorded in origin, from that head, since the writer of
  // checks may write in any folder of the run. A folder whose checkout is gone is left out.
  function checkPlaces(io, row, began, at, origin) {
    const places = [{ name: began, io: at, base: row.base }];
    for (const name of isObject(origin) ? Object.keys(origin) : []) {
      if (name === began || typeof origin[name] !== 'string') continue;
      try {
        places.push({ name, io: placeOf(io, name, 'step end').io, base: origin[name] });
      } catch (error) {
        if (!(error instanceof Missing)) throw error;
      }
    }
    return places;
  }

  // newestCommit returns the newest row of rows with a commit, and its place, or null.
  function newestCommit(rows) {
    for (let at = rows.length - 1; at >= 0; at -= 1) {
      if (typeof rows[at].commit === 'string') return { row: rows[at], place: at };
    }
    return null;
  }

  // folderOf returns the folder of row: its member folder, else '.', the working folder.
  const folderOf = (row) => (typeof row.folder === 'string' ? row.folder : '.');

  // placeOf returns { name, folder, io } of name, a folder of the run or '.', as homeFolder of
  // lib/start.cjs finds it for verb: folder is its path from the working folder, and io the io
  // of the call with the folder's checkout as cwd, for the calls of git only.
  function placeOf(io, name, verb) {
    const found = starts.homeFolder(io, name, verb);
    return { name, folder: found.folder,
      io: found.cwd === io.cwd ? io : { ...io, cwd: found.cwd } };
  }

  // shownFile returns file, a path from the top of the checkout of the folder name, as a
  // finding shows it: <name>: <path> outside the working folder.
  const shownFile = (name, file) => quote(name === '.' ? file : `${name}: ${file}`);

  // replay reports whether row, a done row of steps, replays for a step begin in the folder
  // folder, '.' by default: row is of that folder, and its commit is the head of the folder's
  // checkout or an ancestor of it. A row before the newest revert of that folder that counts
  // replays none: the revert took its change back. A folder that the run lacks replays none.
  function replay(io, row, steps, folder = '.') {
    if (folderOf(row) !== folder) return false;
    let at;
    try {
      at = placeOf(io, folder, 'step begin').io;
    } catch (error) {
      if (error instanceof Missing) return false;
      throw error;
    }
    const top = head(at);
    const rows = steps.filter((one) => folderOf(one) === folder);
    return rows.indexOf(row) >= lib.revertAt(rows, top) && follows(at, row.commit, top);
  }

  // origin returns the head at which the session starts, which resume records: the head of the
  // working folder, or, in a run with other folders, an object with the head of the working
  // folder under '.' and the head of each other folder under its name. A folder whose
  // checkout cannot be read, such as in a session that has none, is left out, and so are all
  // when inputs.json cannot list them: step begin in such a folder stops (originOf).
  function origin(io) {
    const top = head(io);
    const heads = {};
    try {
      for (const { name } of starts.homeFolders(io, 'resume')) {
        try {
          heads[name] = head(placeOf(io, name, 'resume').io);
        } catch (error) {
          if (!(error instanceof Missing)) throw error;
        }
      }
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
    }
    return Object.keys(heads).length ? { '.': top, ...heads } : top;
  }

  // originOf returns the head of the folder name in first, what origin returned at resume, or
  // undefined when it has none.
  const originOf = (first, name) => (isObject(first)
    ? (Object.hasOwn(first, name) ? first[name] : undefined)
    : (name === '.' ? first : undefined));

  // severityOf returns the severity of the finding of a step fix:f<N>: non-blocking when the
  // open-findings.json beside inputs, the inputs.json of --inputs, lists f<N> as non-blocking,
  // else blocking. qory writes that file read-only, but the session gives the --inputs path,
  // and nothing checks that the file beside it is the one of qory. The row then leaves the
  // fix out of the counts of review-implementation; qory keeps the finding open either way. A
  // finding of Verify is in no such file and counts as blocking, as implement-plan lists, and so
  // does a finding when the file is missing or cannot be read.
  function severityOf(io, id, inputs) {
    if (typeof inputs !== 'string' || !inputs) return 'blocking';
    const file = path.join(path.dirname(path.resolve(io.cwd, inputs)), 'open-findings.json');
    try {
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || stat.size > FINDINGS_BYTES) return 'blocking';
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      const found = isObject(data) && Array.isArray(data.findings) ? data.findings
        .find((one) => isObject(one) && one.id === id.slice('fix:'.length)) : null;
      return found && found.severity === 'non-blocking' ? 'non-blocking' : 'blocking';
    } catch {
      return 'blocking';
    }
  }

  // start returns the base of a new row, or the finding of a checkout that has a change or a
  // head that breaks the chain. mine is the rows that this session started, origin the head at
  // which it started, and crashed the rows that a session of the same run left running. The
  // command of a finding keeps each change it takes away: git stash keeps the files in a
  // stash, and git reset --keep keeps the files that differ from the head, and leaves the
  // commits in the reflog.
  //
  // A step begins only on a checkout with no change, so after a crash the changes and the
  // commits after its base are the crashed step's, when its row is the newest row before
  // this session's rows: the session then starts at that base, and its first row gets the
  // lines of a failed step. For the step checks, start first records the input causes of the
  // run (lib/rewrites.cjs), before any start of the writer of the checks.
  //
  // A run changes the build plan in implement-plan at most PLAN_CHANGES times: start
  // refuses the next row plan of that workflow, in any session of the run, before any other
  // line, so that the session stashes nothing for a step that does not start. The workflow
  // is that of the session (sessionWorkflow), and a session of implement-plan names it in
  // the argument too. Where the session's workflow is not known, the argument counts, and
  // only plan-implementation has no limit.
  //
  // folder is the name of --folder, or undefined for the working folder: the rows, the origin
  // and the checkout above are those of that folder, and the row gets the member folder. The
  // command of a finding in another folder names its checkout with git -C.
  function start(io, { ledger, mine: all, origin: given, crashed = [], id, workflow, run, inputs,
    folder = '.' }) {
    const real = id === 'plan' ? sessionWorkflow(io) : null;
    if (real === 'implement-plan' && workflow !== real) {
      return { findings: ['Give step begin plan the workflow implement-plan.\nThe session ' +
        `runs implement-plan, and the argument is ${quote(workflow)}.`], members: {} };
    }
    if (id === 'plan' && (real === null ? workflow !== 'plan-implementation'
      : real === 'implement-plan') && planLimit(ledger.steps, run)) {
      return { findings: ['Change no plan, and go on as step 3 of "A change to the build ' +
        `plan" lists.\nThe run started ${PLAN_CHANGES} changes to the build plan, the most ` +
        'for one run.'], members: {} };
    }
    if (id === 'checks') rewrites.recordInput(io, lib.artifactFolder(io), inputs);
    const place = placeOf(io, folder, 'step begin');
    const at = place.io;
    const top = head(at);
    const first = originOf(given, folder);
    if (typeof first !== 'string' || !COMMIT.test(first)) {
      throw new Missing('Run checks.cjs resume, then step begin again.\n.reports/ledger.json has ' +
        'no head at which the session started.');
    }
    const here = (row) => folderOf(row) === folder;
    const mine = all.filter(here);
    const before = ledger.steps.filter((row) => !all.includes(row) && here(row)).at(-1);
    const stopped = before && crashed.includes(before) && typeof before.base === 'string' &&
      follows(at, before.base, first) ? before : null;
    const files = changed(at);
    // elsewhere returns the lines of command, a command of git that the session runs in another
    // folder, then step begin again, and cause: the path of the folder makes the first line too
    // long, so the command, with git -C and that path, is the second line. In the working
    // folder, the command is in the first line. Each line is written out whole, as the rules of
    // qory that allow the session's commands are compared with this file.
    const elsewhere = (command, cause) => 'Run the git command below, then step begin ' +
      `again.\ngit -C ${place.folder} ${command}\n${cause}`;
    const last = mine.length ? mine[mine.length - 1] : stopped;
    const count = (n) => `${n} ${n === 1 ? 'file' : 'files'}`;
    // The checkout had no change when the failed step began, so each change is that step's.
    if (files.length && last && last.state === 'failed') {
      const cause = `The failed step ${last.id} left ${count(files.length)} changed.`;
      return { findings: [folder === '.'
        ? `Run git stash push --include-untracked -- ':/' ':!/.qory', then step begin ` +
          `again.\n${cause}`
        : elsewhere("stash push --include-untracked -- ':/' ':!/.qory'", cause)], members: {} };
    }
    if (files.length) {
      return { findings: ['End the session, and keep the checkout as it is.\n' +
        `${count(files.length)} changed outside a step, such as ${shownFile(folder, files[0])}.`],
      members: {} };
    }
    const newest = newestCommit(mine);
    const base = newest ? newest.row.commit : (stopped ? stopped.base : first);
    // The severity of the finding of a fix, which built and the ledger check of
    // review-implementation read for a fix that needs a change to the build plan.
    const severity = FINDING_STEP.test(String(id))
      ? { severity: severityOf(io, id, inputs) } : {};
    const since = id === 'revert' ? lastPoint(io) : {};
    const where = folder === '.' ? {} : { folder };
    if (top === base) {
      return { findings: [], members: { ...where, base, ...severity, ...since,
        ...(lib.trackStep(id, workflow) && folder === '.' ? folderBases(io, given) : {}) } };
    }
    // A failed step after the base whose commit the head follows left that commit: the session
    // goes on from the base, so the line is the command that moves the checkout back to it.
    const failed = mine.slice(newest ? newest.place + 1 : 0).reverse()
      .find((row) => row.state === 'failed') || (newest ? null : stopped);
    // The first line has the full id of the base, 40 or 64 digits, so that a rule that allows
    // only git reset --keep with a full commit id takes the command as it is, and stays within
    // 100 characters for both. The line ends with the id, with no full stop: a full stop after
    // the id is part of the command that such a rule reads, and the rule denies it. In another
    // folder, the second line has the command, as elsewhere writes it.
    if (failed && follows(at, base, top)) {
      const cause = `failed step ${failed.id} left the commit ${brief(top)}.`;
      return { findings: [folder === '.'
        ? `Run git reset --keep ${base}\nThen run step begin again: the ${cause}`
        : elsewhere(`reset --keep ${base}`, `The ${cause}`)], members: {} };
    }
    const spot = newest ? `where ${newest.row.id} ended`
      : (stopped ? `where ${stopped.id} started` : 'where the session started');
    // A step id has at most 44 characters, fix: and 40, so the first line stays within 100;
    // the second line names another folder.
    const of = folder === '.' ? '' : ` of ${place.folder}`;
    return { findings: [`Return the checkout to ${brief(base)}, ${spot}.\nThe head ` +
      `${brief(top)}${of} has a change that no step of this session made.`], members: {} };
  }

  // folderBases returns { folder_bases } for a step of the fast track that has no folder and
  // commits in each folder of its change, as trackStep of lib/short-path.cjs reads it: for each
  // other folder of the run, as first, what origin returned at resume, lists the folders, its
  // name and its head, where the step begins there. step end keeps those of the folders where
  // the step committed, so a revert after a switch to Standard takes such a folder back to where
  // the attempt began in it (attemptBase of lib/feedback.cjs). A folder whose checkout is gone
  // has none. It returns {} with none.
  function folderBases(io, first) {
    const bases = [];
    for (const name of isObject(first) ? Object.keys(first).filter((one) => one !== '.') : []) {
      try {
        bases.push({ folder: name, base: head(placeOf(io, name, 'step begin').io) });
      } catch (error) {
        if (!(error instanceof Missing)) throw error;
      }
    }
    return bases.length ? { folder_bases: bases } : {};
  }

  // movedBases returns { folder_bases } of row at step end, done or failed: those of the folders
  // whose head is no longer the base, or undefined with none, so that the row keeps only the
  // folders where the step committed. A row with no folder_bases gets {}.
  function movedBases(io, row) {
    if (!Array.isArray(row.folder_bases)) return {};
    const moved = row.folder_bases.filter(({ folder, base }) => {
      try {
        return head(placeOf(io, folder, 'step end').io) !== base;
      } catch (error) {
        if (!(error instanceof Missing)) throw error;
        return false;
      }
    });
    return { folder_bases: moved.length ? moved : undefined };
  }

  // lastPoint returns { last_point } for a row revert: the highest id of a point of the newest
  // feedback in the artifact folder of io, or {} when it has none. Ids only grow, and a version
  // keeps each point of the version before it, so a point with a higher id was sorted after
  // the revert (outsidePoints of lib/report-build.cjs).
  function lastPoint(io) {
    const context = new lib.Context(lib.artifactFolder(io), 'check', io.env && io.env.HOME);
    const ids = lib.storedFeedback(context).points.map((point) => lib.pointNumber(point.id));
    const most = Math.max(0, ...ids);
    return most ? { last_point: `p${most}` } : {};
  }

  // reviewed returns { reviewer, file } of the step id, whose file a reviewer reviews, with the
  // path of the file from the artifact folder, or null for any other step.
  function reviewed(id) {
    if (id === 'plan') return { reviewer: 'plan-reviewer', file: 'build-plan.md' };
    if (id === 'checks') return { reviewer: 'check-reviewer', file: LOCK };
    const script = /^script:(scenario-\d+)/.exec(id);
    return script ? { reviewer: 'check-reviewer', file: `.demo/${script[1]}.json` } : null;
  }

  // sorted returns value, a value of JSON, with the members of each object in the order of
  // their names.
  function sorted(value) {
    if (Array.isArray(value)) return value.map(sorted);
    if (!isObject(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])]));
  }

  // lockSha returns { sha, problems } of the lock of text: the SHA-256 of its content with no
  // commit, no build_plan and no step_manifest, which lock sets, no `/criteria/sha256`, and no
  // `criterion_sha256`, no `command` and no `format` of a check (the members that `lock` fills
  // from the criteria and the build plan), and with the sha256 of each listed file from the
  // working folder, so that it is the same before and after freeze and lock, and the findings
  // of a text or a file with no hash.
  function lockSha(io, text) {
    const { lockType, fill } = lib.lockReader;
    let data;
    try {
      data = lib.parseJson(text, LOCK);
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      return { sha: null, problems: [error.message] };
    }
    const { problems } = fill(io, lockType(io), data, 'step end', 'end the step again');
    if (isObject(data)) {
      delete data.commit;
      delete data.build_plan;
      delete data.step_manifest;
      if (isObject(data.criteria)) delete data.criteria[lib.CRITERIA_HASHES];
      if (Array.isArray(data.checks)) {
        for (const check of data.checks.filter(isObject)) {
          delete check.criterion_sha256;
          delete check.command;
          delete check.format;
        }
      }
    }
    return { sha: sha256(JSON.stringify(sorted(data))), problems };
  }

  // reviewSha returns the SHA-256 in the path of the report of the check review of text, a
  // draft of the lock with the lockSha sha, in the artifact folder root: sha, or, when a cause
  // of the run of the session (lib/rewrites.cjs) names a criterion of a check of the draft, the
  // SHA-256 of sha, the run, the session, and each such criterion with the number of records
  // of the session that have it, which grows with each call of run locked of the session in
  // which its check did not fail. A check of a cause that the writer keeps changes no byte of
  // the draft, so the review of an earlier session, or of this session before such a call of
  // run locked, does not count for it: each claim that the start commit meets a criterion
  // follows such a call, and so gets its review.
  function reviewSha(io, root, sha, text) {
    const session = rewrites.sessionOf(io.env);
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      // lockSha reports a text that is no JSON.
    }
    if (session === null || !isObject(data) || !Array.isArray(data.checks)) return sha;
    const causes = rewrites.causes(root, io.env);
    const named = [...new Set(data.checks.filter(isObject).map((check) => check.criterion)
      .filter((id) => typeof id === 'string' && causes.has(id.toLowerCase())))].sort();
    const calls = rewrites.calls(root, io.env);
    return named.length ? sha256(`${sha}\n${session}\n${named.map((id) =>
      `${id}:${calls.get(id.toLowerCase()) || 0}`).join(',')}`) : sha;
  }

  // unpassed returns { findings, report, sha, answer } of row: sha is the SHA-256 of its file,
  // report the path of its report from root, the artifact folder, each null with no such file,
  // and findings are those of a file with no valid report of its reviewer, or with a blocking
  // finding. The report of a lock is at the path of reviewSha. answer is true when the findings
  // only state the review to run or to fix: the file to review can be read. lock passes
  // text, the draft that it locks, in place of the file, and again, the command to run again.
  function unpassed(io, row, root, { text = null, again = `run step end ${row.id} done again` }
    = {}) {
    // shortcut: any agent with a shell can write the report with a script, as for .reports, and
    // on Gemini CLI, Cursor and Copilot CLI any agent can; replace when qory runs these
    // reviewers as sessions.
    const found = reviewed(row.id);
    if (!found) return { findings: [], report: null, sha: null };
    const { reviewer, file } = found;
    const bytes = text !== null ? Buffer.from(text)
      : lib.lockReader.fileBytes(root, file, MAX_BYTES);
    if (bytes === null) {
      return { report: null, sha: null, findings: [`Write ${file} in the artifact folder, then ` +
        `end the step again.\n${path.join(root, file)} is missing, is a link, or is not a ` +
        `regular file of at most ${MAX_BYTES} bytes.`] };
    }
    const { sha, problems } = row.kind === 'checks' ? lockSha(io, bytes.toString('utf8'))
      : { sha: sha256(bytes), problems: [] };
    if (problems.length) {
      return { report: null, sha: null,
        findings: problems.map((one) => [].concat(one).join('\n')) };
    }
    const key = row.kind === 'checks' ? reviewSha(io, root, sha, bytes.toString('utf8')) : sha;
    const report = `.step-reports/${reviewer}/${key}.json`;
    // reviewerFindings reads the last part of the path only, so place reads the folders.
    const linked = lib.lockReader.place(root, { path: report }).problem;
    const blocking = linked ? [{ proof: null, point: `Reviewer ${reviewer} wrote no valid ` +
      'report: its path has a link, or is not a regular file.' }]
      : reviewerFindings(path.join(root, report), reviewer).found
        .filter((one) => one.severity === 'blocking');
    if (!blocking.length) return { findings: [], report, sha, answer: true };
    // A finding with no proof is the reader's: the report is missing or invalid.
    const line = blocking[0].proof === null
      ? `Start ${reviewer} on ${file}, then ${again}.\n` +
        blocking[0].point
      : `Fix the blocking findings on ${file}, then start ${reviewer} again.\n` +
        `${lib.plural(blocking.length, 'blocking finding')} in the report, such as: ` +
        blocking[0].point;
    return { report, sha, answer: true, findings: [`${line}\n${REPORT_LINE(report)}`] };
  }

  // finish returns the commit and the reply of a done row, or the findings of edits outside the
  // step, of a list `Left out:` that leftOut cannot read, of a file its reviewer did not pass, of
  // a missing flag, of a fix of a finding or of a point with no reply, of a fix of a point
  // with the reply disputed, and in the checks step of a change that no report of the writer
  // lists (unlisted). A failed row gets none of them, and a call of the checks step with
  // no --report no finding of an edit. answer is true when the findings are only those of a
  // missing flag and of the review to run or to fix. A done or failed row keeps folder_bases
  // only of the folders where it committed (movedBases).
  //
  // folder is the name of --folder, or undefined for the working folder: it must be the folder
  // of the row, whose checkout the checks of a done row read. origin is what origin returned
  // at resume, the heads of the folders where the session started.
  function finish(io, { ledger, place, state, report, reported, root, values, folder = '.',
    origin }) {
    const row = ledger.steps[place];
    const began = folderOf(row);
    if (folder !== began) {
      // A step id has at most 44 characters, so the first line stays within 100; a name of a
      // folder, of up to 64, is on the second.
      return { findings: [began === '.' ? `Give step end no --folder: ${row.id} began in the ` +
        'working folder.' : 'Give step end --folder with the name of the folder where the step ' +
        `began.\n${row.id} began in ${began}.`], members: {} };
    }
    if (state === 'failed') {
      // A failed step of implement-plan whose writer needs a change to the build plan,
      // in a run at the limit of such changes: the row keeps PLAN_LIMIT_LINE as the first
      // line of its report, cut at its end to the bytes of a report, so that go-back of the
      // review session sends Build back to its plan. A fix of a non-blocking finding
      // changes no plan, so it gets no line. The workflow is that of the session where it
      // is known, as in start, so a step begun under another name gets the line too.
      const limit = (sessionWorkflow(io) || row.workflow) === 'implement-plan' &&
        row.id !== 'plan' &&
        row.severity !== 'non-blocking' && typeof report === 'string' &&
        report.replace(/\r\n?/g, '\n').split('\n').some((line) => PLAN_STOP.test(line.trim())) &&
        planLimit(ledger.steps, row.run);
      const moved = movedBases(io, row);
      if (!limit) return { findings: [], members: moved };
      let text = `${PLAN_LIMIT_LINE}\n${report}`;
      while (Buffer.byteLength(JSON.stringify(text), 'utf8') - 2 > REPORT_BYTES) {
        text = [...text].slice(0, -64).join('');
      }
      return { findings: [], members: moved, report: text };
    }
    const at = placeOf(io, began, 'step end').io;
    const top = head(at);
    const findings = [];
    const { problems } = typeof report === 'string' ? lib.leftOut(report) : { problems: [] };
    if (problems.length) findings.push(['Fix the list Left out: of your report.', ...problems]
      .join('\n'));
    const answer = FINDING_STEP.test(row.id) || POINT_STEP.test(row.id)
      ? reply(row.id, report ?? null, reported) : {};
    if (answer.finding) findings.push(answer.finding);
    // A call of the checks step with no --report records nothing, and the checks are frozen
    // after their review (workflow-write-acceptance-checks, SKILL.md:174-179), so an edit
    // that no step committed is no finding of it: the call with --report checks the edits.
    const files = row.kind === 'checks' && !reported ? [] : changed(at);
    if (files.length) {
      const differ = files.length === 1 ? 'file of the checkout differs'
        : 'files of the checkout differ';
      findings.push(`Commit each change in the step, or undo it.\n${files.length} ${differ} ` +
        `from ${brief(top)}, such as ${shownFile(began, files[0])}.`);
    }
    if (row.kind === 'checks') {
      const line = unlisted(io, checkPlaces(io, row, began, at, origin), root);
      if (line) findings.push(line);
    }
    if (!follows(at, row.base, top)) {
      findings.push(`Check out a commit that follows ${brief(row.base)}, the base of the step.` +
        `\n${row.id} started on ${brief(row.base)}, and the head ${brief(top)} does not follow ` +
        'it.');
    }
    const start = row.kind === 'checks' && reported
      ? startResults(io, root, ledger.steps.slice(0, place)) : { findings: [], members: {} };
    findings.push(...start.findings);
    const review = unpassed(io, row, root);
    // The call for the path of the report has no result of the step yet, so it records nothing.
    let missing = null;
    if (row.kind === 'script') {
      const given = values.script_sha256;
      const { file } = reviewed(row.id);
      if (given === undefined) {
        missing = 'Give --script-sha256 to end a script step as done.';
      } else if (review.sha !== null && given !== review.sha) {
        findings.push(`Run demo run ${path.basename(file, '.json')} again, and give ` +
          `--script-sha256 the SHA-256 it prints.\n${file} has the SHA-256 ${review.sha}, not ` +
          `${given}.`);
      }
    } else if (reviewed(row.id) && !reported) {
      missing = `Give --report with the writer's last report to end ${row.id} as done.`;
    }
    const faults = findings.length;
    // While the review is not clear, the call only asks for the path of the report, which the
    // line of the review has, so the flag to end the step is not missing yet.
    if (missing && !review.findings.length) {
      findings.push(review.report ? `${missing}\n${REPORT_LINE(review.report)}` : missing);
    }
    findings.push(...review.findings);
    return { findings, answer: findings.length > 0 && faults === 0 && review.answer === true,
      members: findings.length ? {}
        : { commit: top, ...(answer.reply ? { reply: answer.reply } : {}), ...start.members,
          ...movedBases(io, row) } };
  }

  // startResults returns { findings, members } for the end of the step checks as done in
  // root, the artifact folder: members has lock, the number of the lock that counts at the
  // end of the step, and already_met, each criterion of that lock whose checks all passed in
  // their last run of run locked on the commit of the lock, the start commit with the commit
  // of the checks. That result is the fact that the start commit already meets the
  // criterion, whatever a report says, and the end check asks for its record
  // (lib/blocked-criterion.cjs). A check with not_run ran nowhere and has no result.
  // The lock that counts, and each older lock, is read as lib/stored-locks.cjs reads it: in
  // a run from a pull in this call, never from a folder as it is, and a lock that cannot be
  // read exits 3.
  // A check that the lock keeps from the lock of the newest done row checks of before, the
  // rows before this one, and that no cause of the session names, need not run again: it has
  // the result of that row, which its already_met states.
  // A check that the lock keeps from the lock that the newest stored verification ran on
  // (baseline of lib/stored-locks.cjs), and that no cause names, needs no result either:
  // Verify ran it, so no run writes it again. It is not recorded as already met.
  // The findings fail closed: any other check with no result of that lock, and a check that
  // the lock has as already met and that did not pass. With no lock that counts, it returns
  // neither.
  function startResults(io, root, before) {
    const lock = locks.counted(io, 'step end');
    if (!lock) return { findings: [], members: {} };
    const { number } = lock;
    const checks = Array.isArray(lock.data.checks) ? lock.data.checks : [];
    const last = new Map();
    for (const record of lib.readRecords(root)) {
      if (record.kind !== 'locked' || record.lock !== number ||
        record.commit !== lock.data.commit || !Array.isArray(record.checks)) continue;
      for (const one of record.checks.filter(isObject)) {
        last.set(`${one.criterion}\n${one.path}`, one.state);
      }
    }
    const done = before.findLast((one) => isObject(one) && one.id === 'checks' &&
      one.state === 'done' && Number.isInteger(one.lock));
    const checksOf = (data) => (data && Array.isArray(data.checks)
      ? data.checks.filter(isObject) : []);
    const held = checksOf(done ? locks.older(io, lock, done.lock, 'step end') : null);
    const met = new Set(done && Array.isArray(done.already_met) ? done.already_met : []);
    const causes = rewrites.causes(root, io.env);
    // The baseline costs pulls, so it is read once, for the first check that needs it.
    let taken = null;
    const verified = () => {
      if (taken === null) {
        const base = locks.baseline(io, lock, 'step end');
        taken = checksOf(base && base.data);
      }
      return taken;
    };
    const findings = [];
    const states = new Map();
    for (const check of checks.filter((one) => isObject(one) && one.not_run === undefined)) {
      let state = last.get(`${check.criterion}\n${check.path}`);
      const free = state === undefined && !causes.has(String(check.criterion).toLowerCase());
      const kept = (list) => list.some((one) => one.criterion === check.criterion &&
        keeps(one, check));
      if (free && kept(held)) {
        state = met.has(check.criterion) ? 'green' : 'red';
      } else if (free && kept(verified())) {
        continue;
      }
      if (state === undefined) {
        findings.push('Run the locked checks on the start commit, then end the step again.\n' +
          `No run locked has a result of the check of ${check.criterion} in ` +
          `acceptance-lock version ${number} on the start commit.`);
        break;
      }
      if (check.already_met === true && state !== 'green') {
        findings.push(`Write the check of ${check.criterion} again, then end the step again.` +
          '\nIt is locked as already met, and it did not pass in its last run on the start ' +
          'commit.');
      }
      states.set(check.criterion, states.get(check.criterion) !== false && state === 'green');
    }
    return { findings, members: { lock: number,
      already_met: [...states].filter(([, one]) => one).map(([id]) => id).sort() } };
  }

  // firstSentence returns the first sentence of a criterion, with no full stop at its end, no
  // code mark, and ' for each ", so that its quotes in the point stay whole, or null when the
  // check of a point would refuse it in a text.
  function firstSentence(text) {
    const plain = text.replace(/`/g, '').replace(/"/g, "'").replace(/\s+/g, ' ').trim();
    const count = lib.sentences(plain);
    let first = plain;
    if (count > 1) {
      const ends = /[.!?]+["')\]]*\s/g;
      for (let match = ends.exec(plain); match; match = ends.exec(plain)) {
        const end = match.index + match[0].length;
        if (lib.sentences(plain.slice(end)) === count - 1) {
          first = plain.slice(0, end).trim();
          break;
        }
      }
    }
    first = first.replace(/\.$/, '');
    if (!first || lib.MARKDOWN.test(first) || FILE_NAME.test(first) ||
      lib.sentences(`${first}.`) !== 1) return null;
    return first;
  }

  // planned returns the deliverables of the build plan that readPlan of lib/plan.cjs reads with
  // io, each { id, criteria }, where criteria has the ids of the Criteria cell, or null when
  // there is none. io is what pin returns: with --inputs or --artifacts, the plan is the one
  // that qory pulled at the start of the run, else the newest pulled version in the artifact
  // folder of the session, never a draft.
  function planned(io) {
    const plan = lib.readPlan(io, { none: true });
    return plan.none ? null
      : plan.deliverables.map((one) => ({ id: one.id, criteria: one.criteria }));
  }

  // targetCriteria returns the live criteria of the version that criteriaTarget returns, or
  // null when there is none or its file cannot be read.
  function targetCriteria(context) {
    const target = lib.criteriaTarget(context, 'the build plan');
    if (target === null) return null;
    const file = lib.criteriaFile(context, target);
    if (file === null) return null;
    try {
      return lib.liveIn(fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n'));
    } catch {
      return null;
    }
  }

  // listText returns the text of k of n criteria that are not built, with the first sentence
  // of each in quotes, cut with "and <m> more" to at most 500 characters.
  function listText(open, n) {
    const k = open.length;
    const head = `${LIMIT} ${k} of ${n} criteria ${k === 1 ? 'is' : 'are'} not built`;
    const texts = open.map((one) => firstSentence(one.text)).filter(Boolean);
    if (!texts.length) return `${head}, listed in the acceptance criteria of this work item.`;
    const quoted = texts.map((one) => `"${one}"`);
    const all = `${head}: ${quoted.join(', ')}.`;
    if (texts.length === k && [...all].length <= POINT_TEXT) return all;
    for (let shown = Math.min(texts.length, k - 1); shown >= 1; shown -= 1) {
      const text = `${head}: ${quoted.slice(0, shown).join(', ')}, ${MORE(k - shown)}`;
      if ([...text].length <= POINT_TEXT) return text;
    }
    // Not even one text fits whole: the first is cut.
    const tail = k > 1 ? `, ${MORE(k - 1)}` : '.';
    const room = POINT_TEXT - [...head].length - [...tail].length - 4;
    return `${head}: "${lib.cut(texts[0], room)}"${tail}`;
  }

  // point returns the point of the 101st row. A criterion is not built when a deliverable of
  // the build plan that lists it has no done row at its highest pass, or when none lists it.
  // With no build plan or no criteria, the text counts the deliverables of the ledger, the
  // planned changes, instead, since no criterion was read. Only the rows after the newest
  // revert of their folder that counts, as standing of lib/feedback.cjs reads them with the
  // head of each folder, count: the revert took back the change of each row of its folder
  // before it. io is what pin returns, and planned reads the build plan with it.
  function point(io, { ledger, root }) {
    const rows = lib.standing(ledger.steps, starts.headsOf(io, 'step begin'));
    const top = (id) => rows.filter((row) => row.id === id)
      .reduce((best, row) => (!best || row.pass > best.pass ? row : best), null);
    const built = (id) => {
      const row = top(`deliverable:${id}`);
      return Boolean(row) && row.state === 'done';
    };
    let live = null;
    let plan = null;
    let context = null;
    try {
      context = new lib.Context(root, 'check', io.env && io.env.HOME);
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
    }
    if (context) live = targetCriteria(context);
    try {
      plan = planned(io);
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
    }
    if (live && live.length && plan) {
      const open = live.filter((criterion) => {
        const rows = plan.filter((row) => row.criteria.includes(criterion.id));
        return !rows.length || rows.some((row) => !built(row.id));
      });
      return open.length
        ? { text: listText(open, live.length), action: 'run_again' }
        : { text: `${LIMIT} every criterion is built.`, action: 'run_again' };
    }
    const ids = [...new Set(rows.filter((row) => row.kind === 'deliverable')
      .map((row) => row.id))];
    const open = ids.filter((id) => top(id).state !== 'done').length;
    if (!ids.length) {
      return { text: `${LIMIT} no planned change is built.`, action: 'run_again' };
    }
    if (!open) {
      return { text: `${LIMIT} every planned change is built.`, action: 'run_again' };
    }
    return { text: `${LIMIT} ${open} of ${ids.length} planned changes ` +
      `${open === 1 ? 'is' : 'are'} not built.`, action: 'run_again' };
  }

  return {
    type: TYPE,
    file: `${TYPE}.json`,
    id: ID,
    ids: 'plan, checks, deliverable:d-1, fix:f1 or fix:p1',
    check: (data) => schema.errors(LOADED, data, `${TYPE}.json`),
    flags: {
      '--script-sha256': {
        member: 'script_sha256',
        valid: (value) => SHA256.test(value),
        wrong: 'Give --script-sha256 64 lower-case hex digits',
      },
      // The pass went to a member for a finding of a review, with no start of an agent
      // (lib/report-build.cjs, answered).
      '--escalated': {
        member: 'escalated',
        valid: (value) => value === 'finding',
        wrong: 'Give --escalated the value finding',
      },
    },
    // The form of the name of --folder of step begin and step end, a folder of the run, as
    // FOLDER_NAME of lib/start.cjs.
    folder: (name) => FOLDER_NAME.test(name),
    origin,
    start,
    replay,
    // The skill and the agent files of a step, as lib/step-files.cjs finds them.
    files: stepFiles,
    // The model of an agent start, as lib/models.cjs reads it from the plugin folder.
    model: (io, agent) => lib.agentModel(io.plugin, agent, io.env),
    finish,
    point,
    // The review of a file of a step, which lock of types/acceptance-lock.cjs reads too.
    unpassed,
    // The build plan of the point: from the folder of --artifacts, or of qory.start_artifacts
    // in the inputs.json of --inputs, as lib/start.cjs reads it.
    pin: (io, { inputs, artifacts }) => {
      starts.startOnly(io, inputs, 'step begin');
      return starts.planIo(io, artifacts, starts.readStart(io.cwd, inputs, io.env));
    },
  };
};
