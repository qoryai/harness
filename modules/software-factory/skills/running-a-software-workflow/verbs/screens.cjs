// screens: the screen files of a change that the build plan does not cover. A screen file is a
// path that the surface rules of a module (lib/surfaces.cjs of core) map to a surface that a
// module lists under screens.
//
//   screens --inputs <path> --files <file>   for a step: the paths of --files, read as for
//                                             panel, are the changed paths
//   screens --inputs <path> --plan           for plan-the-build: the paths are the file cells
//                                             of Files in the draft build-plan.md
//
// With --plan, the draft is build-plan.md at the top of the artifact folder of the session, as
// the planner writes it, never a pulled version: a first plan has none. Each screen file of
// its Files needs a live criterion whose check starts with `Demo: `. A folder cell, which ends
// in /, maps to no surface, so the check of a step covers the files below it. --plan takes no
// --files: its paths come from the draft.
//
// For a step, the build plan is the newest pulled version, read from the folder that --inputs
// gives, as scope reads it (lib/plan.cjs). A screen file is covered when a file cell of the
// Files of a deliverable is its path, or when a folder cell contains it and a live `Demo: `
// criterion exists. No folder is inferred from a file cell.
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
// can differ from the path of the file. Exit 3 when an input cannot be read, or when the
// Deliverables table of the draft has no row. screens writes nothing.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { INPUTS_USAGE } = require('./run.cjs');

// The file of the draft build plan, at the top of the artifact folder.
const FILE = 'build-plan.md';
const COLUMNS = ['Id', 'Change', 'Criteria', 'Files', 'Check'];

// At most this many screen files with no demo criterion are listed; one line counts the rest.
const MOST = 20;

const USAGE = 'Give screens --inputs <path> with --files <file>, the paths of the change, or ' +
  'with --plan.';
const FILES_USAGE = 'Give --files once, with the file that lists the paths of the change.';

// The fix of a draft whose Deliverables table sectionRows of lib/plan.cjs does not find, or
// whose table has no row.
const DRAFT_LACK = { fix: `Fix ## Deliverables of ${FILE} as check build-plan lists, then run ` +
  'screens again.', has: `${FILE} has` };

// The line of a screen file with no demo criterion. A Blocked: line of an agent repeats it.
const uncoveredLine = (file) => `needs a demo criterion for a screen change: ${file}`;

// options returns { plan, inputs, files } of the arguments, or { problem }, the line of wrong
// arguments.
function options(args) {
  const got = { plan: false };
  const lines = { '--inputs': INPUTS_USAGE, '--files': FILES_USAGE };
  for (let at = 0; at < args.length; at += 1) {
    const arg = args[at];
    if (arg === '--plan' && !got.plan) {
      got.plan = true;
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
  if (got['--inputs'] === undefined || got.plan === (got['--files'] !== undefined)) {
    return { problem: USAGE };
  }
  return { plan: got.plan, inputs: got['--inputs'], files: got['--files'] };
}

module.exports = (lib) => {
  const {
    Context, Missing, artifactFolder, brief, changed, covers, filesCell, liveCriteria, plainText,
    plural, reach, readFile, readPlan, readRules, sectionRows, writeScope,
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

  // stepMissing returns { missing, words }: the screen files of a step that the Files of the
  // build plan do not cover, and the words of that plan. start is what readStart returns.
  function stepMissing(io, start, screens) {
    const plan = readPlan(starts.planIo(io, undefined, start), { none: true });
    const cells = writeScope(plan, null, false, 'screens').paths;
    const files = cells.filter((one) => !one.endsWith('/'));
    const folders = cells.filter((one) => one.endsWith('/'));
    let demo;
    const missing = screens.filter((file) => {
      if (files.includes(file)) return false;
      if (!covers(folders, file)) return true;
      if (demo === undefined) demo = hasDemo(io);
      return !demo;
    });
    const words = plan.fast ? 'the fast track, which has no build plan'
      : plan.none ? 'no build plan' : `build plan version ${plan.version}`;
    return { missing, words };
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
      io.print([], 'Check the review for screen changes: no module has rules that find screens.');
      return 0;
    }
    const { screens, unknown } = screenFiles(rules, paths);
    if (paths.length && unknown.length === paths.length) {
      io.print([], 'Check the review for screen changes: no screen rule matches ' +
        `${plural(paths.length, 'changed file')}.`);
      return 0;
    }
    const { missing, words } = given.plan
      ? { missing: screens.length && !hasDemo(io) ? screens : [], words: `the Files of ${FILE}` }
      : stepMissing(io, start, screens);
    if (!missing.length) {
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
    io.out.write(`${lines.join('\n')}\n`);
    io.print([], `Checked ${plural(screens.length, 'screen file')} against ${words}: ` +
      `${missing.length} with no demo criterion.`);
    return 1;
  }

  return {
    screens: {
      usage: ['screens --inputs <path> --files <file> | --plan'],
      args: (io, what, rest) => options([what, ...rest].filter((one) => one !== undefined))
        .problem || null,
      run: (io, what, rest) => run(io, options([what, ...rest]
        .filter((one) => one !== undefined))),
    },
  };
};
