// screens: the screen files of a change that the build plan does not cover. A screen file is a
// path that the surface rules of a module (lib/surfaces.cjs of core) map to a surface that a
// module lists under screens.
//
//   screens [<step>] --inputs <path> --files <file> [--list <file>]   for a change: the
//                                             paths of --files, read as for panel, are the
//                                             changed paths
//   screens --inputs <path> --plan           for plan-implementation: the paths are the file cells
//                                             of Files in the draft build-plan.md
//
// With --plan, the draft is build-plan.md at the top of the artifact folder of the session, as
// the planner writes it, never a pulled version: a first plan has none. Each screen file of
// its Files needs a live criterion whose check starts with `Demo: `. A folder cell, which ends
// in /, maps to no surface, so the check of a step covers the files below it. --plan takes no
// --files: its paths come from the draft.
//
// With --files, the build plan is the newest pulled version, read from the folder that
// --inputs gives, as scope reads it (lib/plan.cjs). The Files are those that scope <step>
// judges the step by, from the same call of writeScope: the step's deliverable, every
// deliverable for a fix; with no step, as for a review, every deliverable. A screen file is
// covered when a file cell of those Files is its path, or when a folder cell of them contains
// it and a live `Demo: ` criterion exists. No folder is inferred from a file cell.
//
// With --files, a screen file that the change leaves as it is at the base counts as none: a
// file with the bytes and the mode that the base has, or a deleted path that the base does
// not have. So a step that undoes a screen change, as a member asked, ends. The base is
// qory.branch_base.commit of inputs.json, the commit where the work branch was cut. qory
// reviews the change from the base that Qory Apiary stores for the target, which is the
// start of the first run that pushed the branch: that commit, when no run pushed a commit
// before the branch was cut. shortcut: with no branch_base, a base that the checkout lacks,
// or no checkout, as in the copy of a review, every screen file counts; replace when
// inputs.json has the base of the review.
//
// The criteria are those of the version that criteriaTarget returns (lib/build.cjs), read in
// the artifact folder of the session, as check build-plan reads them: the start artifacts
// list only the versions that a gate approved, not a version that an answer added. A finding
// on the criteria has the words of the check of build-plan, which reads the same version.
//
// Exit 0 when every screen file is covered; also, with one line, when no module lists a
// screen, or when no rule matches any path. Exit 1 prints a line "needs a demo criterion for
// a screen change: <path>" for each screen file that is not covered, at most MOST, then one
// line with the count of the rest. The path has no control, refused or hidden character, so it
// can differ from the path of the file. When a rule matches some paths and no rule matches
// others, a line before the last line counts those others and lists at most MOST of them, at
// exit 0 or 1, so that the acceptance review judges them from the diff. Exit 3 when an input
// cannot be read, or when the Deliverables table of the draft has no row.
//
// With a step, screens also writes .reports/outside-files.md of the artifact folder when a
// screen file of the step is below no folder cell of its Files: one line "Blocked: needs a
// file that the plan does not list: <path>" for each, as writeOutside lists.
//
// Besides that, screens writes only the file of --list, when it is given: one line per screen file that is
// not covered, as the line of exit 1, then one line "no screen rule matches: <path>" per path
// that no rule matches, each list whole, so that a reader gets the paths after the first MOST.
// It writes the file at each exit 0 or 1, empty when there is no such path.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const git = require('../lib/git.cjs');
const { readQory } = require('../lib/repository-settings.cjs');
const { INPUTS_USAGE } = require('./run.cjs');

// The file of the draft build plan, at the top of the artifact folder.
const FILE = 'build-plan.md';
const COLUMNS = ['Id', 'Change', 'Criteria', 'Files', 'Check'];

// At most this many screen files with no demo criterion are listed; one line counts the rest.
const MOST = 20;

const USAGE = 'Give screens [<step>] --inputs <path> --files <file>, or --inputs <path> --plan.';
const FILES_USAGE = 'Give --files once, with the file that lists the paths of the change.';
const LIST_USAGE = 'Give --list once, with --files and the path of the file to write.';

// The fix of a draft whose Deliverables table sectionRows of lib/plan.cjs does not find, or
// whose table has no row.
const DRAFT_LACK = { fix: `Fix ## Deliverables of ${FILE} as check build-plan lists, then run ` +
  'screens again.', has: `${FILE} has` };

// The line of a screen file with no demo criterion. A Blocked: line of an agent repeats it.
const uncoveredLine = (file) => `needs a demo criterion for a screen change: ${file}`;

// The start of the lines of files that screens did not check, which the acceptance review judges.
const REVIEW = 'Check the review for screen changes: ';

// The report of the screen files that a step changed outside its Files, and its line for one
// path, which stopsOf of built.cjs reads from the row of the failed step.
const OUTSIDE_FILE = path.join('.reports', 'outside-files.md');
const OUTSIDE_LINE = 'Blocked: needs a file that the plan does not list: ';
const OUTSIDE_MOST = 20;
// The line of the file of --list for a path that no rule matches.
const unknownLine = (file) => `no screen rule matches: ${file}`;

// options returns { plan, inputs, files, list, step } of the arguments, or { problem }, the
// line of wrong arguments. A step is an id that STEP of lib/plan.cjs matches, as for scope.
function options(args, STEP) {
  const got = { plan: false, step: null };
  const lines = { '--inputs': INPUTS_USAGE, '--files': FILES_USAGE, '--list': LIST_USAGE };
  for (let at = 0; at < args.length; at += 1) {
    const arg = args[at];
    if (arg === '--plan' && !got.plan) {
      got.plan = true;
    } else if (got.step === null && STEP.test(arg || '')) {
      got.step = arg;
    } else if (Object.hasOwn(lines, arg)) {
      const value = args[at + 1];
      at += 1;
      if (got[arg] !== undefined || typeof value !== 'string' || !value ||
        value.startsWith('-')) {
        return { problem: lines[arg] };
      }
      got[arg] = value;
    } else {
      return { problem: USAGE };
    }
  }
  if (got['--inputs'] === undefined || got.plan === (got['--files'] !== undefined) ||
    (got.plan && got.step !== null)) {
    return { problem: USAGE };
  }
  if (got.plan && got['--list'] !== undefined) return { problem: LIST_USAGE };
  return { plan: got.plan, inputs: got['--inputs'], files: got['--files'],
    list: got['--list'], step: got.step };
}

module.exports = (lib) => {
  const {
    Context, Missing, STEP, artifactFolder, brief, changed, covers, filesCell, isObject,
    liveCriteria, plainText, plural, reach, readFile, readPlan, readRules, sectionRows,
    writeScope,
  } = lib;
  const starts = require('../lib/start.cjs')(lib);

  // hasDemo reports whether a live criterion of the criteria version that liveCriteria reads in
  // the artifact folder of the session has a check that starts with `Demo: `, as the check of
  // build-plan matches it. Its finding, such as no approved version, exits 3 with the words
  // of that check.
  function hasDemo(io) {
    const finds = [];
    const probe = { context: new Context(artifactFolder(io), 'check', io.home), did() {},
      find: (line) => finds.push(line) };
    const live = liveCriteria(probe, 'the build plan');
    if (!live) throw new Missing(finds[0]);
    return live.some((criterion) => criterion.check.startsWith('Demo: '));
  }

  // draftCells returns the cells of Files of each deliverable of the draft, in its order.
  function draftCells(io) {
    const file = path.join(artifactFolder(io), FILE);
    if (!fs.existsSync(file)) {
      throw new Missing(`Write ${FILE} at the top of the artifact folder, then run screens ` +
        '--plan again.', [`The artifact folder has no ${FILE}.`]);
    }
    const text = readFile(file, `The draft ${FILE}`).replace(/\r\n?/g, '\n');
    const rows = sectionRows(text, 'Deliverables', COLUMNS, DRAFT_LACK);
    // A table with no row would pass with no screen file, as no file of the plan is known.
    if (!rows.length) {
      throw new Missing(`${DRAFT_LACK.fix}\n${DRAFT_LACK.has} no row in the table under ` +
        '## Deliverables.');
    }
    return rows.flatMap((row) => {
      const cell = filesCell(row.Files);
      if (cell.problem) {
        const id = row.Id.replace(/`/g, '').trim();
        throw new Missing(`Fix the Files of ${brief(id, 24)} in ${FILE}, then run screens ` +
          `again.`, [`In the Files of ${id}, ${cell.problem}.`]);
      }
      return cell.paths;
    });
  }

  // screenFiles returns { screens, unknown }: the paths that reach a surface that a module lists
  // under screens, and those that no rule matches, each in the order of paths.
  function screenFiles(rules, paths) {
    const names = new Set(rules.flatMap((one) => one.screens));
    const found = reach(rules, paths);
    const hit = new Set(found.reached.filter((one) => names.has(one.surface))
      .flatMap((one) => one.files));
    return { screens: paths.filter((one) => hit.has(one)), unknown: found.unknown };
  }

  // unchanged returns the set of files, paths from the top of the checkout of io, that the
  // change leaves as they are at the base of inputs, as the head of this file lists it.
  function unchanged(io, inputs, files) {
    const got = readQory(io.cwd, inputs, io.env);
    const base = got.qory && isObject(got.qory.branch_base) ? got.qory.branch_base.commit : null;
    const same = new Set();
    if (!files.length || typeof base !== 'string' || !git.COMMIT.test(base)) return same;
    const top = git.git(io.cwd, ['rev-parse', '--show-toplevel'], { env: io.env });
    if (top.error || top.status !== 0) return same;
    const dir = top.stdout.trim();
    const listed = git.git(dir, ['ls-tree', '-z', '--full-tree', base, '--', ...files],
      { env: io.env, raw: true });
    if (listed.error || listed.status !== 0) return same;
    // Each entry is "<mode> <kind> <blob>\t<path>".
    const had = new Map(git.names(listed.stdout).flatMap(({ text }) => {
      const found = /^(\d+) blob ([0-9a-f]+)\t/.exec(text);
      return found ? [[text.slice(found[0].length), { mode: found[1], blob: found[2] }]] : [];
    }));
    const present = [];
    for (const file of files) {
      let stat = null;
      try {
        stat = fs.lstatSync(path.join(dir, file));
      } catch {
        if (!had.has(file)) same.add(file);
        continue;
      }
      const old = had.get(file);
      // A link, a folder or a changed mode differs from the base.
      const mode = (stat.mode & 0o111) ? '100755' : '100644';
      if (old && stat.isFile() && old.mode === mode && !file.includes('\n')) present.push(file);
    }
    if (!present.length) return same;
    // With the filters of the path, as git add stores the file.
    const hashed = git.git(dir, ['hash-object', '--stdin-paths'],
      { env: io.env, input: `${present.join('\n')}\n` });
    if (hashed.error || hashed.status !== 0) return same;
    const blobs = hashed.stdout.split('\n');
    present.forEach((file, at) => {
      if (blobs[at] === had.get(file).blob) same.add(file);
    });
    return same;
  }

  // stepMissing returns { missing, words }: the screen files that the Files of step do not
  // cover, and the words of the build plan. The Files come from writeScope, the call of scope
  // <step>, so both verbs judge a path by the same Files; a null step has every deliverable.
  // start is what readStart returns. missing has first the paths below no folder cell of those
  // Files, which the session restores, so that the lines of at most MOST show them first.
  function stepMissing(io, start, screens, step) {
    const plan = readPlan(starts.planIo(io, undefined, start), { none: true });
    const cells = writeScope(plan, step, false, 'screens').paths;
    const files = cells.filter((one) => !one.endsWith('/'));
    const folders = cells.filter((one) => one.endsWith('/'));
    const open = screens.filter((file) => !files.includes(file));
    const outside = open.filter((file) => !covers(folders, file));
    const inside = open.filter((file) => covers(folders, file));
    const missing = inside.length && !hasDemo(io) ? [...outside, ...inside] : outside;
    if (step) writeOutside(io, outside);
    const words = plan.fast ? 'the fast track, which has no build plan'
      : plan.none ? 'no build plan' : `build plan version ${plan.version}`;
    return { missing, words };
  }

  // writeOutside adds a line OUTSIDE_LINE for each path of outside, the screen files of a step
  // below no folder cell of its Files, to OUTSIDE_FILE of the artifact folder, each path once.
  // The session restores those paths, so no commit has them, and gives the file to step end
  // failed as the report: the row of the ledger then keeps the lines, and go-back of the
  // review session reads them (verbs/built.cjs). The file keeps the lines of the earlier calls
  // of this session, since a call after the restore finds no such path, and starts again in
  // another session, as the mark of built.cjs tells them apart.
  function writeOutside(io, outside) {
    if (!outside.length) return;
    const { mark, mine } = require('./built.cjs').facts(lib);
    const file = path.join(artifactFolder(io), OUTSIDE_FILE);
    let kept = [];
    if (mine(io, file)) {
      kept = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
    }
    // At most OUTSIDE_MOST lines, so that the row of the ledger can keep the report: a
    // longer report leaves the row with none (verbs/ledger.cjs of core, REPORT_BYTES).
    const lines = [...new Set([...kept, ...outside.map((one) => OUTSIDE_LINE + plainText(one))])]
      .slice(0, OUTSIDE_MOST);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, lines.map((line) => `${line}\n`).join(''));
    mark(io, file);
  }

  // writeList writes the file of --list of given, when it is given: the line of each path of
  // missing, then of each path of unknown, as the head of this file lists them.
  function writeList(io, given, missing, unknown) {
    if (given.list === undefined) return;
    const lines = [...missing.map((file) => uncoveredLine(plainText(file))),
      ...unknown.map((file) => unknownLine(plainText(file)))];
    const file = path.resolve(io.cwd, given.list);
    try {
      fs.writeFileSync(file, lines.map((line) => `${line}\n`).join(''));
      // The session of the list, for the end check of a review session.
      require('./built.cjs').facts(lib).mark(io, file);
    } catch (error) {
      if (!error.code) throw error;
      throw new Missing('Give --list a file in a folder that exists, then run screens again.',
        [`${file} could not be written: ${error.code}.`]);
    }
  }

  function run(io, given) {
    // inputs.json is read in both forms, so that a wrong file exits 3 before any rule counts.
    // For a step, the build plan comes from --inputs, so in a run it follows the start rule
    // (startOnly of lib/start.cjs), as scope does.
    const start = starts.readStart(io.cwd, given.inputs, io.env);
    if (!given.plan) starts.startOnly(io, given.inputs, 'screens');
    const paths = given.plan ? [...new Set(draftCells(io).filter((one) => !one.endsWith('/')))]
      : changed(path.resolve(io.cwd, given.files));
    const rules = readRules(io.plugin);
    if (!rules.some((one) => one.screens.length)) {
      writeList(io, given, [], []);
      io.print([], `${REVIEW}no module has rules that find screens.`);
      return 0;
    }
    const found = screenFiles(rules, paths);
    const { unknown } = found;
    const same = given.plan ? new Set() : unchanged(io, given.inputs, found.screens);
    const screens = found.screens.filter((one) => !same.has(one));
    if (paths.length && unknown.length === paths.length) {
      writeList(io, given, [], unknown);
      io.print([], `${REVIEW}no screen rule matches ${plural(paths.length, 'changed file')}.`);
      return 0;
    }
    const { missing, words } = given.plan
      ? { missing: screens.length && !hasDemo(io) ? screens : [], words: `the Files of ${FILE}` }
      : stepMissing(io, start, screens, given.step);
    // The paths that no rule matches, beside paths that a rule matches: one line lists them,
    // whole, as the lines of screen files do.
    const listed = unknown.slice(0, MOST).map(plainText).join(', ') +
      (unknown.length > MOST ? `, and ${unknown.length - MOST} more` : '');
    const others = unknown.length ? [`${REVIEW}no screen rule matches ${unknown.length} of ` +
      `${plural(paths.length, 'changed file')}: ${listed}.`] : [];
    writeList(io, given, missing, unknown);
    if (!missing.length) {
      io.out.write(others.map((line) => `${line}\n`).join(''));
      const each = given.plan ? 'with a demo criterion' : `each covered by ${words}`;
      io.print([], screens.length
        ? `Passed: ${plural(screens.length, 'screen file')} of ` +
          `${plural(paths.length, 'changed file')}, ${each}.`
        : `Passed: no screen file among ${plural(paths.length, 'changed file')}.`);
      return 0;
    }
    // The lines are no findings, whose lines are cut at 200 characters, so a long path stays
    // whole.
    const lines = missing.slice(0, MOST).map((file) => uncoveredLine(plainText(file)));
    if (missing.length > MOST) {
      lines.push(`${plural(missing.length - MOST, 'more screen file')} with no demo criterion.`);
    }
    io.out.write(`${[...lines, ...others].join('\n')}\n`);
    io.print([], `Checked ${plural(screens.length, 'screen file')} against ${words}: ` +
      `${missing.length} with no demo criterion.`);
    return 1;
  }

  return {
    screens: {
      usage: ['screens [<step>] --inputs <path> --files <file> | --inputs <path> --plan'],
      args: (io, what, rest) => options([what, ...rest].filter((one) => one !== undefined),
        STEP).problem || null,
      run: (io, what, rest) => run(io, options([what, ...rest]
        .filter((one) => one !== undefined), STEP)),
    },
  };
};
