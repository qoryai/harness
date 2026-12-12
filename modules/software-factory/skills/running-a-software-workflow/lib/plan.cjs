// The parts of the build plan that the check runners read: the Files of each deliverable, the
// write scope of its step, the command of each kind of check, and the address of the app that
// the preflight opens. They read the version of build-plan that newest_version of the pulled
// index.json lists, never a draft and never a version folder that index.json does not list.
// This stops a version folder that an agent writes beside the pulled ones, such as
// build-plan/main/v9/, from changing a command or a scope. In the artifact folder of the
// session, an agent can still rewrite index.json or a pulled version. So a verb reads the plan
// from the folder of --artifacts, or of qory.start_artifacts in inputs.json, when one is
// given: the build plans that qory pulled at the start of the run (lib/start.cjs).
// On the fast track, which has no build plan, the commands come from ## Commands of the
// approved proposal in the same folder. The run is on the fast track only when the member
// track of inputs.json is fast-track and ## Track of that proposal has a kind.
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

module.exports = (lib) => {
  const {
    COMMAND_COLUMNS, Context, Missing, artifactFolder, brief, globs, isObject, isRow, lines,
    PLACEHOLDER, placeholders, plainLine, quote, readFile, rowNumbers, sections,
    table, testFiles,
  } = lib;

  const FILE = 'build-plan.md';

  // A path of the Files cell: parts of letters, digits and . _ @ + -, separated by /, none
  // of them . or .., the first not starting with -. A folder ends with /.
  const PART = /^[A-Za-z0-9._@+][A-Za-z0-9._@+-]*$/;

  // filesCell returns { paths, problem } for the Files cell of a deliverable: paths separated
  // by commas, each in backticks or not. problem is the words of the first path that breaks
  // the form, or null.
  function filesCell(cell) {
    const items = String(cell).split(',').map((item) => item.trim())
      .map((item) => item.replace(/^`([^`]*)`$/, '$1').trim());
    if (items.length === 1 && !items[0]) return { paths: [], problem: 'the cell is empty' };
    for (const item of items) {
      const parts = item.replace(/\/$/, '').split('/');
      if (!item || !parts.every((part) => PART.test(part) && part !== '.' && part !== '..')) {
        return { paths: [], problem: `${quote(item)} is no path in the checkout` };
      }
    }
    return { paths: items, problem: null };
  }

  // covers reports whether one of paths, a file or a folder ending in /, has file.
  const covers = (paths, file) => paths.some((one) =>
    (one.endsWith('/') ? file.startsWith(one) : file === one));

  // plainCell returns a cell without the backticks around it.
  const plainCell = (cell) => {
    const code = /^`([^`]+)`$/.exec(cell.trim());
    return code ? code[1].trim() : cell.replace(/`/g, '').trim();
  };

  // The line of the address of the app in ## Summary of the build plan, which the preflight
  // opens: "App address: <url>", with the URL in backticks or not.
  const ADDRESS = /^App address:(.*)$/;

  // The host of an App address: letters, digits, . and -, starting and ending with a letter or
  // digit, with no empty part between dots, or an IPv6 address in brackets. The browser of the
  // preflight gets the host in --proxy-bypass-list, where a ; or a , would add an entry, a *
  // would match other hosts, and a leading . would match each host under it, so a URL with
  // another host is none.
  const HOST = /^(?:(?!.*\.\.)[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?|\[[0-9A-Fa-f:.]+\])$/;

  // appAddress returns { value, url, badHost } of the first line "App address:" of summary,
  // the lines of ## Summary: value is the text after the colon, and url the http or https
  // URL that it is, with a host that HOST matches, or null when it is none. badHost is true
  // for an http or https URL whose host HOST does not match. value and url are null with no
  // such line outside a code block.
  function appAddress(summary) {
    const line = summary.find((one) => !one.fenced && ADDRESS.test(one.text.trim()));
    if (!line) return { value: null, url: null, badHost: false };
    const value = ADDRESS.exec(line.text.trim())[1].trim();
    const plain = value.replace(/^`([^`]*)`$/, '$1');
    let url = null;
    let badHost = false;
    try {
      const parsed = new URL(plain);
      if (['http:', 'https:'].includes(parsed.protocol) && !/\s/.test(plain)) {
        if (HOST.test(parsed.hostname)) url = parsed.href;
        else badHost = true;
      }
    } catch {
      // No URL: url stays null.
    }
    return { value, url, badHost };
  }

  // The fix and the subject of the cause of a Commands table that sectionRows does not find.
  const BUILD_PLAN_LACK = { fix: 'Push a build plan that passes its check.',
    has: 'The newest version has' };
  const PROPOSAL_LACK = { fix: 'Push a new version of the proposal with the table, get it ' +
    'approved, then pull the artifacts.', has: 'The approved proposal has' };

  // sectionRows returns the rows of the first table of the ## section title of text, each an
  // object by the header's names, or throws when the table has another header, with the fix
  // and the subject of the cause that lack gives.
  function sectionRows(text, title, columns, lack = BUILD_PLAN_LACK) {
    const part = sections(lines(text), 2).find((one) => one.title === title);
    const start = part ? part.lines.findIndex(isRow) : -1;
    const found = start < 0 ? null : table(part.lines, start);
    if (!found || found.header.join('|') !== columns.join('|')) {
      throw new Missing(`${lack.fix}\n${lack.has} no table with the columns ` +
        `${columns.join(', ')} under ## ${title}.`);
    }
    return found.rows.map((row) => Object.fromEntries(columns.map((name, at) =>
      [name, row[at] === undefined ? '' : row[at]])));
  }

  // pulled returns { number, text } of the version of build-plan that newest_version of the
  // pulled index.json of root lists: of the name main, or of the one name that index.json
  // lists for build-plan. A withdrawn name is no name here, as Context.withdrawn finds it.
  // Context has checked that newest_version is the largest number listed. With none set, it
  // returns null when index.json lists no version of build-plan, or only withdrawn names.
  function pulled(root, io, none) {
    const context = new Context(root, 'check', io.home);
    const { index } = context;
    if (!index) {
      throw new Missing('Pull the artifacts, then run the verb again: the artifact folder has ' +
        'no index.json.');
    }
    const { entries, entry } = planEntry(context);
    if (none && (!entries.length || (entries.length === 1 && entry.newest_version === null))) {
      return null;
    }
    if (entries.length > 1 && !entry) {
      throw new Missing('Pull the artifacts again: index.json lists build-plan under more than ' +
        'one name, and none is main.');
    }
    if (!entry && index.artifacts.some((one) => isObject(one) && one.type === 'build-plan')) {
      throw new Missing('Push the build plan again, then pull the artifacts: index.json lists ' +
        'build-plan as withdrawn.');
    }
    if (!entry || !Number.isInteger(entry.newest_version)) {
      throw new Missing('Push the build plan, then pull the artifacts: index.json lists no ' +
        'version of build-plan.');
    }
    const name = entry.name || 'main';
    if (typeof name !== 'string' || !/^[A-Za-z0-9._-]+$/.test(name) || /^\.\.?$/.test(name)) {
      throw new Missing('Pull the artifacts again.\nindex.json lists build-plan under the name ' +
        `${quote(String(name))}, which is no folder name.`);
    }
    const number = entry.newest_version;
    const file = path.join(root, 'build-plan', name, `v${number}`, FILE);
    const text = readFile(file, `build-plan version ${number}`);
    return { number, text: text.replace(/\r\n?/g, '\n') };
  }

  // planEntry returns { entries, entry } of the index.json of context: each entry of
  // build-plan whose name is not withdrawn, and the entry of the name main, or of the one
  // name, else null.
  function planEntry(context) {
    const entries = context.index.artifacts.filter((one) => isObject(one) &&
      one.type === 'build-plan' && !context.withdrawn('build-plan', one.name || 'main'));
    const entry = entries.find((one) => (one.name || 'main') === 'main') ||
      (entries.length === 1 ? entries[0] : null);
    return { entries, entry };
  }

  // planListed returns the folder name of build-plan when the index.json of root lists
  // version number of it, written by no cancelled run, else null.
  function planListed(root, io, number) {
    const context = new Context(root, 'check', io.home);
    if (!context.index) return null;
    const { entry } = planEntry(context);
    const name = entry ? entry.name || 'main' : null;
    const listed = entry && Array.isArray(entry.versions) && entry.versions.some((one) =>
      isObject(one) && one.number === number && one.cancelled !== true);
    return listed && typeof name === 'string' && /^[A-Za-z0-9._-]+$/.test(name) &&
      !/^\.\.?$/.test(name) ? name : null;
  }

  // newestPulled returns the number of the version of build-plan that pulled reads in root,
  // or null when root has none, or none that pulled can read.
  function newestPulled(root, io) {
    try {
      const got = pulled(root, io, true);
      return got ? got.number : null;
    } catch (error) {
      if (error instanceof Missing) return null;
      throw error;
    }
  }

  // versionOf returns { name, version } of build-plan version number in the index.json of
  // root: the folder name of the build plan and the entry of that version, with null for
  // version when index.json lists no such version, and null for both with no build plan.
  function versionOf(root, io, number) {
    const context = new Context(root, 'check', io.home);
    if (!context.index) return { name: null, version: null };
    const { entry } = planEntry(context);
    const name = entry ? entry.name || 'main' : null;
    if (typeof name !== 'string' || !/^[A-Za-z0-9._-]+$/.test(name) || /^\.\.?$/.test(name)) {
      return { name: null, version: null };
    }
    const version = Array.isArray(entry.versions) ? entry.versions.find((one) =>
      isObject(one) && one.number === number) : undefined;
    return { name, version: version || null };
  }

  // planHash returns the SHA-256 of build-plan.md of build-plan version number that the
  // index.json of root lists, in lower case, or null when it lists none.
  function planHash(root, io, number) {
    const { version } = versionOf(root, io, number);
    const files = version && Array.isArray(version.files) ? version.files : [];
    const file = files.find((one) => isObject(one) && one.filename === FILE);
    const hash = file && typeof file.sha256 === 'string' ? file.sha256.toLowerCase() : '';
    return /^[0-9a-f]{64}$/.test(hash) ? hash : null;
  }

  // planAt returns { version, deliverables, commands, sha256 } of build-plan version number in
  // root: the deliverables and the commands as readPlan reads them, and the SHA-256 of the bytes
  // of the file, read once. It returns null when index.json of root does not list that
  // version, as planListed reads it, or root lacks its file.
  function planAt(root, io, number) {
    const name = planListed(root, io, number);
    const file = name && path.join(root, 'build-plan', name, `v${number}`, FILE);
    if (!file || !fs.existsSync(file)) return null;
    let bytes;
    try {
      bytes = fs.readFileSync(file);
    } catch {
      throw new Missing('Name a file that exists and can be read.\nbuild-plan version ' +
        `${number} cannot be read.`);
    }
    const text = bytes.toString('utf8').replace(/\r\n?/g, '\n');
    return { version: number, deliverables: deliverablesOf(text), commands: commandsOf(text),
      sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
  }

  // deliverablesOf returns the deliverables of the table ## Deliverables of text, as readPlan
  // returns them.
  const deliverablesOf = (text) => sectionRows(text, 'Deliverables',
    ['Id', 'Change', 'Criteria', 'Files', 'Check']).map((row) => {
    const files = filesCell(row.Files);
    return { id: plainCell(row.Id), change: row.Change.trim(),
      criteria: lib.criterionList(row.Criteria).map((one) => one.id),
      check: plainCell(row.Check), ...files };
  });

  // commandsOf returns the rows of the table ## Commands of text by their kind, each kind a
  // list in the order of the table. A row is { row, command, tests, resultFile, format,
  // source }: row is its number in the table, from 1, tests is the list of the globs of Test
  // files, and none is null.
  function commandsOf(text, lack) {
    const commands = {};
    sectionRows(text, 'Commands', COMMAND_COLUMNS, lack).forEach((row, at) => {
      const none = (cell) => (['none', ''].includes(plainCell(cell)) ? null : plainCell(cell));
      const kind = plainCell(row.Kind);
      if (!Object.hasOwn(commands, kind)) commands[kind] = [];
      commands[kind].push({
        row: at + 1, command: none(row.Command), tests: testFiles(row['Test files']) || null,
        resultFile: none(row['Result file']), format: none(row['Result format']),
        source: row.Source.trim(),
      });
    });
    return commands;
  }

  // oneRow returns the row of kind in commands, as commandsOf returns them, that a caller of
  // a kind with one row, such as lint or serve, takes: the first row with a command, else the
  // first row, or undefined. A targeted row is picked by path, with rowsFor or checkRow.
  function oneRow(commands, kind) {
    const rows = commands[kind] || [];
    return rows.find((row) => row.command) || rows[0];
  }

  // valuesOf returns what fills command, the command of a targeted row, for paths: the
  // paths, or their folders when command has {folder}, with . for a file at the top, each
  // once. With no path, {folder} gets ., the top of the checkout, and {path} gets nothing.
  function valuesOf(command, paths) {
    const folder = placeholders(command || '').includes('{folder}');
    if (folder && !paths.length) return ['.'];
    return [...new Set(folder ? paths.map((one) => path.posix.dirname(one)) : paths)];
  }

  // fill returns command, the command of a targeted row, with values, as valuesOf returns
  // them: each word of command with {path} or {folder} repeats once per value, with the
  // value in place of the placeholder, so `go test ./{folder}/...` with a and b is `go test
  // ./a/... ./b/...`. The value . takes the / before {folder} out with it, so `./{folder}/...`
  // with . is `./...`. With no placeholder the values go at the end. With no value, the word
  // with the placeholder goes. The rest of the text stays as it is: no cd and no quotes are
  // added, so each value is a path of letters, digits and . _ / @ + -, as isPath of
  // verbs/run.cjs and relative of lib/runner.cjs take it.
  function fill(command, values) {
    if (!placeholders(command).length) return [command, ...values].join(' ');
    const put = (part, value) => (value === '.' ? part.replace(/(?<=.)\/\{folder\}/g, '')
      : part).replace(PLACEHOLDER, () => value);
    const out = [];
    for (const part of command.split(/(\s+)/)) {
      if (!placeholders(part).length) out.push(part);
      else if (values.length) out.push(values.map((value) => put(part, value)).join(' '));
      else if (out.length) out.pop();
    }
    return out.join('').trim();
  }

  // rowsFor returns { row, values } for each targeted row of plan, as readPlan returns it,
  // that matches a path of entries, in the order of the table. An entry is { repository, path
  // }, with path relative to the folder of its repository, and repository is not read: give
  // the entries of one repository in one call. values is what valuesOf returns for the paths
  // of the row. A path that no row or two rows match exits 3, with the words of probe when
  // probe is true: the one entry is then the check of a probe. A row with the Command none
  // and Test files, which the check of a plan finds, matches as any row, and is returned
  // with the command null.
  function rowsFor(plan, entries, probe = false) {
    const rows = plan.commands.targeted || [];
    const matching = matcher(rows);
    const paths = rows.map(() => []);
    for (const entry of entries) {
      const at = matching(entry.path);
      const shown = brief(plainLine(entry.path), 80);
      const named = probe ? `The check ${shown}` : shown;
      if (!at.length) {
        throw new Missing((probe ? 'Probe a check whose path matches the Test files of a ' +
          'targeted row.' : 'Give run targeted paths that the Test files of a targeted ' +
          'row match.') + `\n${named} matches no targeted row of build-plan version ` +
          `${plan.version}.`);
      }
      if (at.length > 1) {
        throw new Missing('Change the Test files of the targeted rows in the build plan so ' +
          `that one matches ${probe ? 'the check' : 'each path'}.\n${named} matches rows ` +
          `${rowNumbers(at.map((place) => rows[place].row))}.`);
      }
      paths[at[0]].push(entry.path);
    }
    return rows.flatMap((row, place) => (paths[place].length
      ? [{ row, values: valuesOf(row.command, paths[place]) }] : []));
  }

  // matcher returns the function that returns the places in rows, targeted rows, whose Test
  // files match a path, in the order of the table.
  function matcher(rows) {
    const compiled = rows.map((row) => globs.compileGlobs(row.tests || []));
    return (file) => rows.flatMap((row, place) => (globs.matchesAny(compiled[place], file)
      ? [place] : []));
  }

  // SHELL_PATH is the form of a check path that the lock puts in a shell command, which qory
  // runs with /bin/sh -c: letters, digits and . _ / @ + -, with no - first, so that the path
  // needs no quotes and is never read as an option.
  const SHELL_PATH = /^[A-Za-z0-9._@+][A-Za-z0-9._/@+-]*$/;

  // checkRow returns { row, command } of check, a check of the acceptance lock with criterion
  // and path, from plan, { version, commands } as readPlan returns it: the targeted row whose
  // Test files match the path, which is relative to the check's repository, and the row's
  // command filled with that path, as run targeted fills it, or null when the row has no
  // command. A path that the lock cannot put in a shell command, or that no row or two rows
  // match, gives { problem }, the fix and the cause.
  function checkRow(plan, check) {
    const named = `the check of ${check.criterion}`;
    const file = typeof check.path === 'string' ? check.path : '';
    const shown = brief(plainLine(file), 80);
    if (!SHELL_PATH.test(file)) {
      return { problem: [`Rename ${named} to a path of letters, digits and . _ / @ + -, then ` +
        'lock again.', `The lock puts the path in a shell command, and ${shown} ` +
        `${file.startsWith('-') ? 'starts with -' : 'has another character'}.`] };
    }
    const rows = plan.commands.targeted || [];
    const at = matcher(rows)(file);
    if (!at.length) {
      return { problem: [`Add a targeted row whose Test files match ${named} to the build ` +
        `plan, then lock again.`, `No targeted row of build-plan version ${plan.version} ` +
        `matches ${shown}.`] };
    }
    if (at.length > 1) {
      return { problem: ['Change the Test files of the targeted rows so that one row matches ' +
        `${named}.`, `Rows ${rowNumbers(at.map((place) => rows[place].row))} of build-plan ` +
        `version ${plan.version} match ${shown}.`] };
    }
    const row = rows[at[0]];
    return { row, command: row.command && fill(row.command, valuesOf(row.command, [file])) };
  }

  // approvedTrack returns what the track of the run and ## Track of the approved proposal in
  // the folder of context say: null when the folder has no approved version of proposal, or no
  // proposal.md in it; else { fast, kind, change, text }, where text is proposal.md. fast is
  // true only when track, the member track of inputs.json, is fast-track and the first line of
  // ## Track is the fast track with a kind; kind and change are then the parts of that line,
  // else null. Both are compared with the track id of short-path.json (TRACK_LISTS.track),
  // which Qory Apiary sets as the member track. Any other value, and no value, is the standard
  // track, the stricter check. After a switch to the standard track, ## Track still has the
  // fast track, and the member track is standard. An approval of a cancelled or a withdrawn
  // version is no approval (approvedNumber).
  function approvedTrack(context, track) {
    const number = lib.approvedNumber(context, 'proposal');
    if (number === null) return null;
    const file = path.join(context.store, 'proposal', 'main', `v${number}`, 'proposal.md');
    if (!fs.existsSync(file)) return null;
    const text = readFile(file, `proposal version ${number}`).replace(/\r\n?/g, '\n');
    const line = lib.trackLine(text);
    const fast = lib.TRACK_LISTS.track;
    const form = track === fast && line && line.id === fast &&
      /^: ([^ .][^.]*[^ .]|[^ .])\. (\S.*)$/.exec(line.rest);
    return form ? { fast: true, kind: form[1], change: form[2], text }
      : { fast: false, kind: null, change: null, text };
  }

  // readPlan returns { version, address, badHost, deliverables, commands } of the newest
  // pulled build plan: address is the URL of the line "App address:" of ## Summary, or null
  // for none, and badHost is the value of that line when it has a URL whose host breaks
  // HOST, or null;
  // each deliverable { id, change, criteria, check, files, problem }, where criteria has the
  // ids of the Criteria cell and check the Check cell without backticks, and the rows of
  // each kind of command, as commandsOf returns them. With none set, and a folder that
  // --artifacts or qory.start_artifacts gives (io.pinned), an index.json that lists no
  // version of build-plan gives { none: true }, a plan with no deliverable: the session
  // started with no build plan, so every changed path is outside it.
  // On the fast track, which approvedTrack finds in a pinned folder with io.track, it returns
  // the commands of ## Commands of the approved proposal, with version null, no address, no
  // deliverable, none true and fast true. A folder that is not pinned has no fast track: an
  // agent can write to it.
  function readPlan(io, { none = false } = {}) {
    const root = artifactFolder(io);
    const proposal = io.pinned ? approvedTrack(new Context(root, 'check', io.home), io.track)
      : null;
    if (proposal && proposal.fast) {
      return { root, version: null, address: null, badHost: null, deliverables: [],
        commands: commandsOf(proposal.text, PROPOSAL_LACK), none: true, fast: true };
    }
    const newest = pulled(root, io, none && io.pinned);
    if (!newest) {
      return { root, version: null, address: null, badHost: null, deliverables: [], commands: {},
        none: true };
    }
    const summary = sections(lines(newest.text), 2).find((one) => one.title === 'Summary');
    const found = appAddress(summary ? summary.lines : []);
    const { url: address } = found;
    const badHost = found.badHost ? found.value : null;
    const deliverables = deliverablesOf(newest.text);
    return { root, version: newest.number, address, badHost, deliverables,
      commands: commandsOf(newest.text) };
  }

  // STEP matches the id of a step of the build ledger that changes files: a deliverable, a
  // fix of a finding (f) or of a point of a member's feedback (p), checks, the step of
  // write-acceptance-checks that writes the acceptance checks, or small-change, the step of
  // implement-fast-track on the fast track. small-change has no row in a build plan, so scope
  // and freeze exit 2 for it on the standard track.
  const STEP = /^(?:deliverable:(d-[1-9][0-9]*)|fix:([fp][1-9][0-9]*)|(checks)|(small-change))$/;

  // isPath reports whether cell, a Check cell without backticks, is a check path: a relative
  // path of the work folder, with no space and no . or .. part, whose file name has an
  // extension, as a test file has, such as tests/export.test.ts. n/a, none, N/A, -, TBD and the
  // id of a scenario have none.
  const isPath = (cell) => /^[^\s/][^\s]*$/.test(cell) && !/(?:^|\/)\.\.?(?:\/|$)/.test(cell) &&
    /^[^/.][^/]*\.[A-Za-z0-9]+$/.test(cell.split('/').pop());

  // checkScope returns the paths that a deliverable with a check path allows to the step
  // checks: the check path, and each folder of its Files that is the first folder of the check
  // path or lies below it (src/ and src/test/resources/ for src/test/java/x/FooTest.java),
  // unless it contains a Files entry of any row in rows that is a file and no check path, such
  // as src/ with src/a.ts: that file is code under test. A check path with no folder adds none.
  // A code folder that contains its check, such as src/export/ for src/export/export.test.ts, is
  // in it, and the reviewer reports a write there to code under test; no check refuses it.
  const checkScope = (row, rows) => {
    const top = row.check.slice(0, row.check.indexOf('/') + 1);
    const checks = new Set(rows.filter((one) => isPath(one.check)).map((one) => one.check));
    const code = rows.flatMap((one) => one.paths)
      .filter((one) => !one.endsWith('/') && !checks.has(one));
    return [row.check, ...row.paths.filter((one) => top && one.endsWith('/') &&
      one.startsWith(top) && !code.some((file) => file.startsWith(one)))];
  };

  // writeScope returns { paths, words } for step: the Files of its deliverable, or for a fix,
  // the Files of every deliverable, because a finding of the review may be in any of them.
  // For checks, it is the checkScope of each deliverable whose Check is a check path: that path
  // and each folder of its Files that `checkScope` allows.
  // With no step, for scope --plan, it is the Files of every deliverable too: a push has the
  // commits of every step, and a commit names no step. With no build plan, it is no path.
  // With through set and a deliverable step, it is the Files of that deliverable and of each
  // deliverable before it in the order of the build plan, with the words "the files of d-1 and
  // d-2".
  function writeScope(plan, step, through = false, verb = 'scope') {
    if (plan.none) return { paths: [], words: 'an empty build plan' };
    const match = step ? STEP.exec(step) : [];
    let rows = match[1] ? plan.deliverables.filter((row) => row.id === match[1])
      : plan.deliverables;
    if (match[3]) rows = rows.filter((row) => isPath(row.check));
    if (match[1] && !rows.length) {
      const id = match[1].length > 30 ? `${match[1].slice(0, 27)}...` : match[1];
      throw new Missing(`Give ${verb} a deliverable of the build plan: version ${plan.version} ` +
        `has no ${id}.`);
    }
    if (through && match[1]) {
      rows = plan.deliverables.slice(0, plan.deliverables.indexOf(rows[0]) + 1);
      const ids = rows.map((row) => row.id);
      // Past three deliverables the words give the first and the last, to keep a line short.
      const named = ids.length > 3 ? [`${ids[0]} to ${ids.at(-1)}`] : ids;
      const bad = rows.find((row) => row.problem);
      if (bad) {
        throw new Missing(`Fix the Files of ${brief(bad.id, 24)} in the build plan, then push ` +
          `it.\nIn the Files of ${bad.id}, ${bad.problem}.`);
      }
      return {
        paths: [...new Set(rows.flatMap((row) => row.paths))],
        words: `the files of ${named.length > 1 ? `${named.slice(0, -1).join(', ')} and ` : ''}` +
          `${named.at(-1)}`,
      };
    }
    const bad = rows.find((row) => row.problem);
    if (bad) {
      throw new Missing(`Fix the Files of ${brief(bad.id, 24)} in the build plan, then push ` +
        `it.\nIn the Files of ${bad.id}, ${bad.problem}.`);
    }
    return {
      paths: [...new Set(rows.flatMap((row) => (match[3]
        ? checkScope(row, plan.deliverables) : row.paths)))],
      words: match[1] ? `the files of ${match[1]}`
        : match[3] ? 'the files of the acceptance checks'
          : step ? 'the files of the deliverables' : 'the files of the build plan',
    };
  }

  // changesOf returns the changed paths of work, a git.checkout, that count as a change: an
  // untracked result file of the plan, or of files when given, is output of a check, not a
  // change.
  function changesOf(work, plan, files = Object.values(plan.commands).flat()
    .map((row) => row.resultFile)) {
    const results = new Set(files.filter(Boolean).map((file) => (path.isAbsolute(file)
      ? path.relative(work.top, file) : path.normalize(file))));
    return work.changed.filter((file) => !(work.untracked.has(file) && results.has(file)));
  }

  return {
    filesCell, covers, plainCell, isPath, appAddress, readPlan, writeScope, changesOf, STEP,
    planAt, planHash, planListed, newestPulled, sectionRows, approvedTrack, commandsOf,
    deliverablesOf, oneRow, rowsFor, checkRow, valuesOf, fill,
  };
};
