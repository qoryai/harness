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
// it and a live `Demo: ` criterion exists. No folder is inferred from a file cell. A folder of
// --files, as panel finds one, is a screen file when a rule that reaches a screen matches a
// path below it, and is covered as the files below it are: by a folder cell that contains it.
//
// A path of --files `<name>: <path>`, where name is a folder of the run in
// qory.change_requests of inputs.json (foldersOf of lib/start.cjs), as folderEntry of core
// splits it, is <path> of that folder: the rules match <path>, the Files of that folder cover
// it (writeScope of lib/plan.cjs), and each line shows it as it is, with the name, as a
// finding names a file there. With --plan, a Files cell of another folder is shown the same
// way. Any other path is one of the working folder.
//
// With --files, a screen file that the change leaves as it is at the base counts as none: a
// file with the bytes and the mode that the base has, or a deleted path that the base does
// not have. So a step that undoes a screen change, as a member asked, ends. The base is
// qory.branch_base.commit of inputs.json, the commit where the work branch was cut, and for
// a path of another folder the branch_base of its entry in qory.change_requests, read in the
// checkout of that folder (folderTop of lib/start.cjs). qory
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
// Exit 0 with a result, also when a screen file is not covered, because the session acts on
// the lines. Each screen file that is not covered gets a line "needs a demo criterion for a
// screen change: <path>", at most MOST, then one line with the count of the rest, and the
// last line ends with "with no demo criterion.". The path has no control, refused or hidden
// character, so it can differ from the path of the file. It passes with one line when the
// work item has no acceptance criteria (changeDescription of lib/build.cjs), so that no
// criterion can plan a demo, when the draft of --plan of a work item from a change request
// (takenIn) has no deliverable, when no module lists a screen, or when no rule matches any
// path. With no criteria, scope alone judges a screen file outside
// the Files of a step. When a rule matches some paths and no rule matches others, a line
// before the last line counts those others and lists at most MOST of them, so that the
// acceptance review judges them from the diff. Exit 3 when an input cannot be read, or when
// the Deliverables table of the draft has no row.
//
// With a step, screens also writes .reports/outside-files.md of the artifact folder when a
// screen file of the step is below no folder cell of its Files: one line "Blocked: needs a
// file that the plan does not list: <path>" for each, as writeOutside lists.
//
// Besides that, screens writes only the file of --list, when it is given: one line per screen
// file that is not covered, as screens prints it, then one line "no screen rule matches:
// <path>" per path that no rule matches, each list whole, so that a reader gets the paths
// after the first MOST. It writes the file at each exit 0, empty when there is no such path.
//
// film pages --due asks changeScreens of facts, below, for the screen files of the whole change
// of the fast track, with the same rules.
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

const make = (lib) => {
  const {
    Context, Missing, STEP, artifactFolder, brief, changeDescription, covers, filesCell,
    folderEntry, folderTest, isObject, listedPaths, liveCriteria, plainText, plural, reach,
    readFile, readPlan, readRules, sectionRows, takenIn, workingTop, writeScope,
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

  // draftCells returns the paths of the cells of Files of each deliverable of the draft, in
  // its order, each as entryOf returns it, with the folder of its cell.
  function draftCells(io) {
    const file = path.join(artifactFolder(io), FILE);
    if (!fs.existsSync(file)) {
      throw new Missing(`Write ${FILE} at the top of the artifact folder, then run screens ` +
        '--plan again.', [`The artifact folder has no ${FILE}.`]);
    }
    const text = readFile(file, `The draft ${FILE}`).replace(/\r\n?/g, '\n');
    const rows = sectionRows(text, 'Deliverables', COLUMNS, DRAFT_LACK);
    // A table with no row would pass with no screen file, as no file of the plan is known. A
    // work item from a change request can have no deliverable: its code may do what was asked.
    if (!rows.length && takenIn(new Context(artifactFolder(io), 'check', io.home)) !== null) {
      return [];
    }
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
      return cell.paths.map((one) => entryOf(cell.folder, one));
    });
  }

  // entryOf returns { name, inside, shown } of inside, a path of name, '.' or a folder of the
  // run: shown is the path as a line shows it, `<name>: <path>` in another folder.
  const entryOf = (name, inside) => ({ name, inside,
    shown: name === '.' ? inside : `${name}: ${inside}` });

  // runFolders returns a Map of the name of each folder of the run in qory.change_requests of
  // inputs to its folder, as foldersOf of lib/start.cjs reads them. It reads inputs only when
  // a path of paths has ": ".
  function runFolders(io, inputs, paths) {
    if (!paths.some((one) => one.includes(': '))) return new Map();
    const got = readQory(io.cwd, inputs, io.env);
    const fail = (why) => new Missing('Give --inputs the inputs.json that qory wrote for the ' +
      'run.', [`${why}.`]);
    if (got.problem) throw fail(got.problem);
    return new Map(starts.foldersOf(got.qory, fail).map((one) => [one.name, one.folder]));
  }

  // screenFiles returns { screens, unknown }: the entries of entries, each as entryOf returns
  // it, whose path in its folder reaches a surface that a module lists under screens, and
  // those whose path no rule matches, each in the order of entries. An entry that isFolder
  // finds a folder reaches the surface of each rule whose glob matches it or a path below it,
  // such as src/pages for **/*.html, as panel matches a folder.
  function screenFiles(rules, entries, isFolder) {
    const names = new Set(rules.flatMap((one) => one.screens));
    const folders = new Set(entries.filter((one) => isFolder(one)));
    const found = reach(rules, [...new Set(entries.filter((one) => !folders.has(one))
      .map((one) => one.inside))]);
    const reached = new Set(found.reached.filter((one) => names.has(one.surface))
      .flatMap((one) => one.files));
    const none = new Set(found.unknown);
    const hit = new Set(entries.filter((one) => !folders.has(one) && reached.has(one.inside)));
    const unknown = new Set(entries.filter((one) => !folders.has(one) && none.has(one.inside)));
    const rows = rules.flatMap((one) => one.rows);
    for (const folder of folders) {
      const below = rows.filter((row) => row.pattern.matches(folder.inside) ||
        row.pattern.matchesBelow(folder.inside));
      if (below.some((row) => names.has(row.surface))) hit.add(folder);
      if (below.length === 0) unknown.add(folder);
    }
    return { screens: entries.filter((one) => hit.has(one)),
      unknown: entries.filter((one) => unknown.has(one)) };
  }

  // cutOf returns a function of the name of a folder of the run that returns its base in inputs,
  // the path of --inputs: the commit of its qory.branch_base, or null with none.
  function cutOf(io, inputs) {
    const got = readQory(io.cwd, inputs, io.env);
    const qory = isObject(got.qory) ? got.qory : {};
    const lists = Array.isArray(qory.change_requests) ? qory.change_requests : [];
    return (name) => {
      const members = name === '.' ? qory
        : lists.find((one) => isObject(one) && one.name === name) || {};
      const base = isObject(members.branch_base) ? members.branch_base.commit : null;
      return typeof base === 'string' && git.COMMIT.test(base) ? base : null;
    };
  }

  // unchanged returns the set of the entries of entries, each as entryOf returns it, that the
  // change leaves as they are at the base of their folder in inputs, as the head of this file
  // lists it: the working folder in the checkout of io, and another folder of folders, what
  // runFolders returns, in its checkout below the top of that checkout.
  function unchanged(io, inputs, entries, folders) {
    const baseOf = cutOf(io, inputs);
    const names = [...new Set(entries.map((one) => one.name))].filter(baseOf);
    const same = new Set();
    if (!names.length) return same;
    const top = git.git(io.cwd, ['rev-parse', '--show-toplevel'], { env: io.env });
    if (top.error || top.status !== 0) return same;
    for (const name of names) {
      let dir = top.stdout.trim();
      if (name !== '.') {
        try {
          dir = starts.folderTop(io, fs.realpathSync(dir), folders.get(name));
        } catch (error) {
          if (!(error instanceof Missing) && !error.code) throw error;
          continue;
        }
      }
      const mine = entries.filter((one) => one.name === name);
      const kept = sameFiles(io, dir, baseOf(name), mine.map((one) => one.inside));
      for (const one of mine) if (kept.has(one.inside)) same.add(one);
    }
    return same;
  }

  // sameFiles returns the set of files, paths from dir, the top of a checkout, that the change
  // leaves as they are at base.
  function sameFiles(io, dir, base, files) {
    const same = new Set();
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

  // stepMissing returns { missing, words }: the screen files, entries as entryOf returns them,
  // that the Files of step in their folder do not cover, and the words of the build plan. The
  // Files come from writeScope, the call of scope <step>, so both verbs judge a path by the
  // same Files; a null step has every deliverable. start is what readStart returns. missing
  // has first the entries below no folder cell of those Files, which the session restores, so
  // that the lines of at most MOST show them first. An entry that isFolder finds a folder is
  // below a folder cell that has the folder.
  function stepMissing(io, start, screens, step, isFolder) {
    const plan = readPlan(starts.planIo(io, undefined, start), { none: true });
    const cells = new Map();
    const cellsOf = (name) => {
      if (!cells.has(name)) cells.set(name, writeScope(plan, step, false, 'screens', name).paths);
      return cells.get(name);
    };
    const open = screens.filter((one) => !cellsOf(one.name)
      .some((cell) => !cell.endsWith('/') && cell === one.inside));
    const below = (one) => covers(cellsOf(one.name).filter((cell) => cell.endsWith('/')),
      isFolder(one) ? `${one.inside}/` : one.inside);
    const outside = open.filter((one) => !below(one));
    const inside = open.filter((one) => below(one));
    const missing = inside.length && !hasDemo(io) ? [...outside, ...inside] : outside;
    if (step) writeOutside(io, outside.map((one) => one.shown));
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

  // writeList writes the file of --list of given, when it is given: the line of each entry of
  // missing, then of each entry of unknown, as the head of this file lists them.
  function writeList(io, given, missing, unknown) {
    if (given.list === undefined) return;
    const lines = [...missing.map((one) => uncoveredLine(plainText(one.shown))),
      ...unknown.map((one) => unknownLine(plainText(one.shown)))];
    const file = path.resolve(io.cwd, given.list);
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, lines.map((line) => `${line}\n`).join(''));
      // The session of the list, for the end check of a review session.
      require('./built.cjs').facts(lib).mark(io, file);
    } catch (error) {
      if (!error.code) throw error;
      throw new Missing('Give --list a file in a folder that exists, then run screens again.',
        [`${file} could not be written: ${error.code}.`]);
    }
  }

  // inTree returns the test of an entry, as entryOf returns it, that is a folder of the checkout
  // of its folder, for folders, what runFolders returns.
  function inTree(io, folders) {
    const top = workingTop(io.cwd);
    return (one) => folderTest(new Set(), one.name === '.' ? top
      : path.join(top, folders.get(one.name)))(one.inside);
  }

  // The causes that count files with no screen among them.
  const noRule = (files) => `no screen rule matches ${plural(files.length, 'changed file')}`;
  const noScreen = (files) => `no screen file among ${plural(files.length, 'changed file')}`;

  // changedEntries returns the changed files of the whole change in each folder of the run, each
  // once as entryOf returns it: those that differ from the base of the folder, and those that no
  // commit has. The base is that of the first row of steps, the rows of the build ledger, that
  // began in the folder or lists it in folder_bases, or, when the checkout lacks that commit, the
  // one of cutOf of inputs, since the session started after a part of the change. With none, it is
  // the start commit of the checkout in commits, as readStart of lib/start.cjs returns them. Each
  // is as startIn there takes it, for a session of a member that rewrote it.
  function changedEntries(io, inputs, steps, commits, verb) {
    const real = (dir) => (fs.existsSync(dir) ? fs.realpathSync(dir) : dir);
    const cut = cutOf(io, inputs);
    return ['.', ...starts.homeFolders(io, verb).map((one) => one.name)].flatMap((name) => {
      const work = git.checkout(Missing, { cwd: starts.homeFolder(io, name, verb).cwd,
        env: io.env });
      const bases = steps.flatMap((row) => ((row.folder || '.') === name ? [row.base]
        : (row.folder_bases || []).filter((one) => one.folder === name).map((one) => one.base)));
      const start = commits.find((one) => real(one.path) === real(work.top));
      const first = bases.find(Boolean);
      const known = first && !git.resolve(work.top, io.env, first) ? cut(name) : first;
      const from = known || (start ? start.commit : null);
      const base = from && (starts.startIn(io, work.top, from, work.commit) || from);
      const since = base === null ? [] : git.ok(Missing, work.top, ['diff', '--name-only',
        '--no-renames', '--ignore-submodules=none', '-z', base, '--'], 'Make git diff work in ' +
        `the checkout, then run ${verb} again`, { env: io.env }).split('\0').filter(Boolean);
      return [...new Set([...since, ...work.changed.filter((file) => !work.ignores.has(file))])]
        .filter((file) => !git.isQory(file)).map((file) => entryOf(name, file));
    });
  }

  // changedFiles returns the entries of changedEntries whose path in its folder matches takes,
  // without those that equal the base of the folder in inputs, the path of --inputs, such as
  // the files that a merge of the base brought.
  function changedFiles(io, inputs, steps, commits, verb, matches) {
    const entries = changedEntries(io, inputs, steps, commits, verb)
      .filter(({ inside }) => matches(inside));
    const folders = new Map(starts.homeFolders(io, verb).map((one) => [one.name, one.folder]));
    const same = unchanged(io, inputs, entries, folders);
    return entries.filter((one) => !same.has(one));
  }

  // rowEntries returns the files that the commits of row, a row of the build ledger, changed in
  // its folder, each as entryOf returns it.
  function rowEntries(io, row, verb) {
    const name = row.folder || '.';
    const top = git.top(Missing, starts.homeFolder(io, name, verb).cwd, io.env);
    return git.ok(Missing, top, ['diff', '--name-only', '--no-renames', '--ignore-submodules=none',
      '-z', row.base, row.commit, '--'], `Make git diff work in the checkout, then run ${verb} ` +
      'again', { env: io.env }).split('\0').filter(Boolean).map((file) => entryOf(name, file));
  }

  // changeScreens returns { screens, why } of the whole change of the fast track, for the
  // arguments of changedEntries: screens is the entries that
  // are screen files, as screens --files finds them, and why the cause when there is none.
  function changeScreens(io, inputs, steps, commits, verb) {
    const none = (why) => ({ screens: [], why });
    const rules = readRules(io.plugin);
    if (!rules.some((one) => one.screens.length)) {
      return none('no module has rules that find screens');
    }
    if (changeDescription(new Context(artifactFolder(io), 'check', io.home)) !== null) {
      return none('the work item has no acceptance criteria');
    }
    const entries = changedEntries(io, inputs, steps, commits, verb);
    const folders = new Map(starts.homeFolders(io, verb).map((one) => [one.name, one.folder]));
    const isFolder = inTree(io, folders);
    const found = screenFiles(rules, entries, isFolder);
    const same = unchanged(io, inputs, found.screens.filter((one) => !isFolder(one)), folders);
    const screens = found.screens.filter((one) => !same.has(one));
    if (screens.length) return { screens, why: null };
    return none(entries.length && found.unknown.length === entries.length ? noRule(entries)
      : noScreen(entries));
  }

  function run(io, given) {
    // inputs.json is read in both forms, so that a wrong file exits 3 before any rule counts.
    // For a step, the build plan comes from --inputs, so in a run it follows the start rule
    // (startOnly of lib/start.cjs), as scope does.
    const start = starts.readStart(io.cwd, given.inputs, io.env);
    if (!given.plan) starts.startOnly(io, given.inputs, 'screens');
    const rules = readRules(io.plugin);
    const finds = rules.some((one) => one.screens.length);
    // The index of the artifacts is read only when a rule can find a screen.
    if (finds && changeDescription(new Context(artifactFolder(io), 'check', io.home)) !== null) {
      writeList(io, given, [], []);
      io.print([], 'Passed: the work item has no acceptance criteria, so no screen file needs ' +
        'a demo criterion.');
      return 0;
    }
    const cells = given.plan ? draftCells(io) : null;
    if (cells && !cells.length) {
      writeList(io, given, [], []);
      io.print([], 'Passed: the build plan has no deliverable.');
      return 0;
    }
    // A path of --files is a folder as panel finds it: given with / at the end, or a folder of
    // the checkout of its folder.
    const listed = given.plan ? null : listedPaths(path.resolve(io.cwd, given.files));
    const folders = given.plan ? new Map() : runFolders(io, given.inputs, listed.paths);
    const paths = given.plan ? [...new Map(cells.filter((one) => !one.inside
      .endsWith('/')).map((one) => [one.shown, one])).values()]
      : listed.paths.map((one) => {
        const { name, inside } = folderEntry(one, folders);
        return entryOf(name, inside);
      });
    const below = given.plan ? null : inTree(io, folders);
    const isFolder = given.plan ? () => false
      : (one) => listed.folders.has(one.shown) || below(one);
    if (!finds) {
      writeList(io, given, [], []);
      io.print([], `${REVIEW}no module has rules that find screens.`);
      return 0;
    }
    const found = screenFiles(rules, paths, isFolder);
    const { unknown } = found;
    // A folder never counts as unchanged.
    const same = given.plan ? new Set()
      : unchanged(io, given.inputs, found.screens.filter((one) => !isFolder(one)), folders);
    const screens = found.screens.filter((one) => !same.has(one));
    if (paths.length && unknown.length === paths.length) {
      writeList(io, given, [], unknown);
      io.print([], `${REVIEW}${noRule(paths)}.`);
      return 0;
    }
    const { missing, words } = given.plan
      ? { missing: screens.length && !hasDemo(io) ? screens : [], words: `the Files of ${FILE}` }
      : stepMissing(io, start, screens, given.step, isFolder);
    // The paths that no rule matches, beside paths that a rule matches: one line lists them,
    // whole, as the lines of screen files do.
    const shown = unknown.slice(0, MOST).map((one) => plainText(one.shown)).join(', ') +
      (unknown.length > MOST ? `, and ${unknown.length - MOST} more` : '');
    const others = unknown.length ? [`${REVIEW}no screen rule matches ${unknown.length} of ` +
      `${plural(paths.length, 'changed file')}: ${shown}.`] : [];
    writeList(io, given, missing, unknown);
    if (!missing.length) {
      io.out.write(others.map((line) => `${line}\n`).join(''));
      const each = given.plan ? 'with a demo criterion' : `each covered by ${words}`;
      io.print([], screens.length
        ? `Passed: ${plural(screens.length, 'screen file')} of ` +
          `${plural(paths.length, 'changed file')}, ${each}.`
        : `Passed: ${noScreen(paths)}.`);
      return 0;
    }
    // The lines are no findings, whose lines are cut at 200 characters, so a long path stays
    // whole.
    const lines = missing.slice(0, MOST).map((one) => uncoveredLine(plainText(one.shown)));
    if (missing.length > MOST) {
      lines.push(`${plural(missing.length - MOST, 'more screen file')} with no demo criterion.`);
    }
    io.out.write(`${[...lines, ...others].join('\n')}\n`);
    io.print([], `Checked ${plural(screens.length, 'screen file')} against ${words}: ` +
      `${missing.length} with no demo criterion.`);
    return 0;
  }

  return { changeScreens, changedEntries, changedFiles, rowEntries, verbs: {
    screens: {
      usage: ['screens [<step>] --inputs <path> --files <file> | --inputs <path> --plan'],
      args: (io, what, rest) => options([what, ...rest].filter((one) => one !== undefined),
        STEP).problem || null,
      run: (io, what, rest) => run(io, options([what, ...rest]
        .filter((one) => one !== undefined), STEP)),
    },
  } };
};

module.exports = (lib) => make(lib).verbs;
// The facts of the changed files, for film pages --due (verbs/film.cjs).
module.exports.facts = (lib) => {
  const { changeScreens, changedEntries, changedFiles, rowEntries } = make(lib);
  return { changeScreens, changedEntries, changedFiles, rowEntries };
};
