// What the types of Build and Verify share: the check of a JSON file against its schema, the
// files named after a scenario, the approved version of a type, the criteria version that the
// checks read, the newest version of a type of several names, and the sections of a Markdown
// file.
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { ANOTHER, KEEP, TITLE } = require('./ac-question.cjs');
const { SCHEMAS } = require('./template.cjs');

// The kinds of a record of a change of this module, for a check with no registry.
const OWN_KINDS = require('../change-kinds.json');

module.exports = (lib) => {
  const {
    Missing, cut, headings, isObject, isRow, parseJson, quote, readFile, same, sections, table,
    topSections, lines, lacks, sentenceParts, short: brief, schema, moduleSource,
    COMMAND_COLUMNS, checkoutFiles, placeholders, plainLine, rerunFields, rowNumbers, sharedFile,
    testFiles, testsRule, testKinds, pathKinds, withRerun,
  } = lib;
  // The kinds of the rows of ## Commands that plans had before the repository's qory.yaml set
  // these commands: a stored plan may still have them, and no reader reads them.
  const REPOSITORY_KINDS = ['lint', 'types', 'build', 'full'];
  const readers = require('./result-readers.cjs')(lib);
  // A full commit id, as qory's branch format has it: 40 or 64 lower-case hexadecimal digits.
  const COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

  // The record that the verb matrix writes in the artifact folder, which check verification
  // reads.
  const MATRIX_RECORD = '.reports/matrix-record.json';

  // The longest first line of a finding, which has the fix: a log viewer or an agent often
  // reads only that line.
  const FIRST = 100;

  // fitFirst returns full when it has at most FIRST characters, else other.
  const fitFirst = (full, other) => ([...full].length <= FIRST ? full : other);

  // brief is short of core (lib/base.cjs): text, or its start and its end with ... between
  // them, for a value on the first line of a finding. It is a member of lib for the types.
  //
  // short returns text from a draft in double quotes, cut to size characters, 40 by default,
  // for a value on the line after the fix.
  const short = (text, size = 40) => `"${cut(quote(text).slice(1, -1), size)}"`;

  // A file of a type with one artifact per demo scenario has the scenario's id in its name.
  const SCENARIO_JSON = /^(scenario-[1-9][0-9]?)\.json$/;

  // jsonFile parses text, the file of a structured type, and checks it against the schema of
  // type. It returns the data when the schema passes, else null. The schema check refuses a
  // document that nests too deep before any reader walks it. With raw, the text of the file as
  // written, it also refuses a number that JSON.parse rounds (lib/raw-json.cjs of core).
  function jsonFile(run, type, file, text, raw) {
    const data = parseJson(text, file);
    run.did('schema');
    const found = schema.errors(schema.load(SCHEMAS, type), data, file, undefined,
      raw === undefined ? {} : { raw: schema.scan(raw) });
    for (const line of found) run.find(line);
    return found.length ? null : data;
  }

  // newestNamed returns the number and the text of file in the newest version of the name of
  // type, from <type>/<name>/v<N>/, or null when that name has no version or is withdrawn. It
  // reads the version as Context.newest does: when index.json lists the name, the newest
  // version that counts, whatever higher folder an earlier pull left; with no entry of that
  // name, the highest folder that no cancelled run wrote; in end --offline, the base. It
  // exits 3 with the pull line on a store that lacks the folder of the version that counts.
  function newestNamed(context, type, name, file) {
    if (context.withdrawn(type, name)) return null;
    const dir = path.join(context.store, type, name);
    let number = -1;
    if (context.offline) {
      number = context.base ? context.base.get(`${type}/${name}`) ?? -1 : -1;
    } else if (context.index && context.index.artifacts.some((one) => one.type === type &&
      (one.name || 'main') === name)) {
      const top = context.counted(type, name);
      if (top !== null && !fs.existsSync(path.join(dir, `v${top}`))) throw lacks(type, top);
      number = top ?? -1;
    } else {
      let entries;
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return null;
      }
      const skipped = context.cancelled(type, name);
      for (const entry of entries) {
        const match = entry.isDirectory() && /^v([0-9]{1,9})$/.exec(entry.name);
        if (match && !skipped.has(Number(match[1]))) number = Math.max(number, Number(match[1]));
      }
    }
    if (number < 0) return null;
    const found = path.join(dir, `v${number}`, file);
    if (!fs.existsSync(found)) {
      throw new Missing(`Pull the artifacts again.\n${type}/${name}/v${number} has no ${file}.`);
    }
    return { number, text: readFile(found, `${type} ${name} version ${number}`) };
  }

  // scenarioFile returns the one file of files that SCENARIO_JSON matches, with its scenario
  // id, or null after a finding.
  function scenarioFile(run, type, files) {
    const names = [...files.keys()];
    // A file that the version may not have is a finding already.
    if (names.length === 0 && run.findings.length) return null;
    if (names.length !== 1) {
      run.find(`Give the ${type} version one file, scenario-<N>.json: it has ${names.length}.`);
      return null;
    }
    return { name: names[0], scenario: SCENARIO_JSON.exec(names[0])[1] };
  }

  // sectionTitles returns the ## headings of a Markdown file, and finds text before the first.
  const sectionTitles = (run, file, md) => topSections(run, file, lines(md));

  // inOrder finds sections of a Markdown file other than wanted, in that order. The first line
  // has the sections when it stays within FIRST characters, else the next line.
  function inOrder(run, file, parts, wanted) {
    run.did('sections');
    const titles = parts.map((part) => part.title);
    if (!same(titles, wanted)) {
      const list = headings(wanted);
      run.find(fitFirst(`Give ${file} the sections ${list}, in this order.`,
        `Give ${file} the ${wanted.length} sections of its type, in their order.\nThey are ` +
        `${list}.`) +
        `\nIt has ${cut(headings(titles), 120)}.`);
      return false;
    }
    return true;
  }

  // sectionTable returns the table of part, a section of file, whose header is columns, or
  // null after a finding. Each other table in the section is a finding, because no check
  // reads its rows, and so is a second table with the columns. A table of commands without
  // the column Rerun reads as withRerun returns it.
  function sectionTable(run, file, part, columns) {
    const tables = [];
    for (let place = 0; place < part.lines.length;) {
      const found = isRow(part.lines[place]) ? table(part.lines, place) : null;
      if (found) tables.push(columns === COMMAND_COLUMNS ? withRerun(found) : found);
      place = found ? found.end : place + 1;
    }
    const wanted = tables.filter((one) => same(one.header, columns));
    if (!wanted.length) {
      // The names of the columns go to the second line when the first would pass 100
      // characters.
      const whole = `Put a table with the columns ${columns.join(', ')} in ## ${part.title} ` +
        `of ${file}.`;
      run.find(whole.length <= 100 ? whole : `Put a table with these ${columns.length} ` +
        `columns in ## ${part.title} of ${file}.\nThe columns are ${columns.join(', ')}.`);
      return null;
    }
    for (const other of tables.filter((one) => !wanted.includes(one))) {
      const header = other.header.join(', ');
      const whole = short(header, 20) === short(header) ? ''
        : ` That table has the columns ${short(header, 80)}.`;
      run.find(`Remove the table with the columns ${short(header, 20)} from ## ${part.title} ` +
        `of ${file}.\nThe check reads only the table with the columns ${columns.join(', ')}.` +
        whole);
    }
    if (wanted.length > 1) {
      run.find(`Put the rows of ## ${part.title} of ${file} in one table: it has ` +
        `${wanted.length} tables.`);
    }
    return wanted[0];
  }

  // shown returns a value of a cell in quotes for the first line of a finding, with its start
  // and its end when it has more than size characters; full returns a later line with the
  // value when shown shortens it, else nothing.
  const shown = (value, size) => quote(brief(value, size));
  const full = (value, size) => (brief(value, size) === value ? ''
    : `\nThe whole value is ${short(value, 80)}.`);

  // folderLines returns text, a finding whose first line names section, the heading of the
  // section of a folder: a first line over FIRST characters, as a long name of the folder makes
  // it, says "the folder's section" in place of section, and the next line has the heading.
  function folderLines(text, section) {
    const [first, ...more] = text.split('\n');
    if ([...first].length <= FIRST) return text;
    return [first.split(section).join("the folder's section"), `The section is ${section}.`,
      ...more].join('\n');
  }

  // commandsTable checks the table of ## Commands in part, a section of file, whose columns are
  // Kind, Command, Test files, Result file, Result format, Rerun and Source. Each row has a kind of
  // kinds once, and the kind targeted may have a row per test tool. A row of a kind of
  // REPOSITORY_KINDS, which plans had before qory.yaml set them, is left out. A row has a Command
  // that is none with the reason in Source, or a Source of one of the forms: three in a proposal
  // and, with steps, four in a build plan. Each kind of required has a row. With steps, a Set of
  // the ids of the steps of the plan, a Source of the form "plan: d-<N>" is valid when steps has
  // d-<N>; without steps that form is no form. It returns { given, seen }: the kinds whose Command
  // is not none, and the kinds with a row, or null after the finding of a missing table. A Source
  // of the form "module: <name>" names a module that offers the command, as moduleSource of
  // lib/check-commands.cjs reads it. Each row has Test files, a Result file, a Result format, a
  // Rerun and placeholders as rowCells reads them. In a check with a checkout, no tracked file
  // matches the Test files of two rows of one kind. A row of a kind with several rows has no #, ;
  // or && in its command. folder is the folder of the checkout whose files count, as checkoutFiles
  // of lib/check-commands.cjs takes it: '.', the working folder, for ## Commands, and for
  // ## Commands in <name> the folder of that name, or null when the run lacks it.
  function commandsTable(run, part, { file, kinds, required, steps, folder = '.' }) {
    // section is the heading in the words of a finding, and where the place of a cell: the file
    // alone for ## Commands, which has one table of commands.
    const section = `## ${part.title} of ${file}`;
    const where = part.title === 'Commands' ? file : section;
    // find is run.find. In a section of a folder, a long first line names it as folderLines
    // does.
    const find = (text) => run.find(where === file ? text : folderLines(text, section));
    const finder = Object.assign(Object.create(run), { find });
    const found = sectionTable(finder, file, part, COMMAND_COLUMNS);
    if (!found) return null;
    run.did('commands');
    const plain = (cell) => cell.replace(/`/g, '').trim();
    const seen = new Set();
    const given = new Set();
    // The rows with Test files of each kind that takes several rows: { number, globs }.
    const tested = new Map();
    for (const [at, cells] of found.rows.entries()) {
      const [kind = '', command = '', tests = '', result = '', format = '', rerun = '',
        source = ''] = cells;
      const name = plain(kind);
      if (REPOSITORY_KINDS.includes(name)) continue;
      if (name === 'locked' && !kinds.includes(name)) {
        find(`Remove the locked row from ${section}: the table has no kind ` +
          'locked.\nThe command of a locked check comes from a targeted row of the build plan.');
        continue;
      }
      if (!kinds.includes(name)) {
        find(`Set the kind ${shown(name, 24)} in ${section} to ` + (kinds.length > 1
          ? `one of the ${kinds.length} kinds.\nThe kinds are ${kinds.join(', ')}.`
          : `${kinds[0]}.\nThe table has no other kind.`) + full(name, 24));
        continue;
      }
      const several = testsRule(name) === 'needed';
      if (seen.has(name) && !several) {
        find(`Give the kind ${name} one row in ${section}.`);
      }
      seen.add(name);
      const globs = rowCells(finder, where, name, { command: plain(command), tests,
        result: plain(result), format: plain(format), rerun: plain(rerun) });
      if (plain(command) === 'none') {
        if (!source.trim()) find(`Write in Source why ${name} has no command in ${where}.`);
        continue;
      }
      given.add(name);
      // The run adds the paths of the test files to a command of several rows, at {path} or
      // {folder} or at its end, so a # or a second command would leave them out.
      const operators = several ? [...new Set(plain(command).match(/#|;|&&/g) || [])] : [];
      if (operators.length) {
        find(`Remove #, ; and && from the ${name} command in ${where}.\nThe run adds the ` +
          `paths of the test files to the command, and the command has ${operators.join(' ')}.`);
      }
      if (several && globs) {
        if (!tested.has(name)) tested.set(name, []);
        tested.get(name).push({ number: at + 1, globs });
      }
      const step = steps && /^plan: `?(d-[1-9][0-9]*)`?$/.exec(source);
      if (step) {
        if (!steps.has(step[1])) {
          find(`Write a step ${step[1]} in the plan, or cite another source for ${name}.`);
        }
      } else if (!/^(?:repository|module): \S/.test(source) &&
        !/^found: `?[^\s`]+:[1-9][0-9]*`?$/.test(source)) {
        const forms = steps
          ? 'four forms.\nThe forms are "repository: <file>", "module: <name>", ' +
            '"found: <file>:<line>" and "plan: d-<N>"'
          : 'three forms.\nThe forms are "repository: <file>", "module: <name>" and ' +
            '"found: <file>:<line>"';
        find(`Write the Source of ${name} in ${where} in one of its ${forms}. The Source ` +
          `is ${short(source, 80)}.`);
      } else if (source.startsWith('module: ')) {
        // A Source of the form "module: <name>" is true only when that module offers the
        // command for the kind, as the verb commands prints it (lib/check-commands.cjs).
        const cited = plain(source.slice('module: '.length));
        const why = moduleSource(run.context, name, cited, plain(command), folder);
        if (why) {
          find(`Set the Source of ${name} in ${where} to a module that offers its command.` +
            `\nThe Source is ${short(source, 60)}, and ${why}. The lines of checks.cjs commands ` +
            'list the command that each module offers.');
        }
      }
    }
    for (const kind of required.filter((one) => !seen.has(one))) {
      find(`Add the kind ${kind} to ${section}.\nWith no command, write none in Command and ` +
        'the reason in Source.');
    }
    // shortcut: a push check has no checkout, so no file is compared there; replace it when
    // qory gives the push check the list of files.
    const files = [...tested.values()].some((rows) => rows.length > 1)
      ? checkoutFiles(run.context, folder) : null;
    for (const [kind, rows] of files ? tested : []) {
      const both = sharedFile(rows.map((row) => row.globs), files);
      if (both) {
        find(`Change the Test files of the ${kind} rows in ${where} so that no file ` +
          `matches two rows.\n${brief(plainLine(both.path), 80)} matches the Test files of ` +
          `rows ${rowNumbers(both.at.map((place) => rows[place].number))}.`);
      }
    }
    return { given, seen };
  }

  // rowCells finds, in the row of kind name of ## Commands of file, a Test files cell, a Result
  // file, a Result format or a placeholder that the row does not take. A row with the Command
  // none has none in each of the three cells. A Result file is a path or none, and an empty
  // cell is neither. A row with a Result file has a Result format that a composed module reads,
  // and a row with none has the Result format none. A Rerun is none, or for a targeted row
  // with a command a command with {file}, {classname} or {name} and no {path} or {folder}. It
  // returns the globs of Test files, or null.
  function rowCells(run, file, name, { command, tests, result, format, rerun }) {
    const off = command === 'none';
    const rule = off ? 'none' : testsRule(name);
    const globs = testFiles(tests);
    if (off && globs !== null) {
      run.find(`Write none in the Test files of ${name} in ${file}: the row has no command.`);
    } else if (rule === 'none' && globs !== null) {
      run.find(`Write none in the Test files of ${name} in ${file}: only ` +
        `${testKinds('have')} test files.`);
    } else if (rule === 'needed' && !globs) {
      run.find(`Write the Test files of ${name} in ${file} as globs in backticks, such as ` +
        `\`**/*.test.ts\`.\nThe cell is ${brief(tests.trim() || 'empty', 80)}.`);
    }
    if (result === '') {
      run.find(`Write a path or none in the Result file of ${name} in ${file}: the cell is ` +
        'empty.');
    } else if (off && result !== 'none') {
      run.find(`Write none in the Result file of ${name} in ${file}: the row has no command.`);
    } else if (result === 'none' && format !== 'none') {
      run.find(`Write none in the Result format of ${name} in ${file}: the row has no Result ` +
        'file.');
    } else if (result !== 'none') {
      const { formats, readerOf } = readers.readersOf(run.context.plugin);
      if (!readerOf(format)) {
        run.find(readers.noReader(`Set the Result format of ${name} in ${file} to`,
          format ? quote(brief(format, 40)) : 'an empty cell', formats));
      }
    }
    if (rerun === '') {
      run.find(`Write a command or none in the Rerun of ${name} in ${file}: the cell is empty.`);
    } else if (rerun !== 'none' && off) {
      run.find(`Write none in the Rerun of ${name} in ${file}: the row has no command.`);
    } else if (rerun !== 'none' && rule !== 'needed') {
      run.find(`Write none in the Rerun of ${name} in ${file}: only ${testKinds('have')} a ` +
        'rerun command.');
    } else if (rerun !== 'none' && placeholders(rerun).length) {
      run.find(`Remove {path} and {folder} from the Rerun of ${name} in ${file}.\nA rerun ` +
        'command runs one failed test, by {file}, {classname} or {name}.');
    } else if (rerun !== 'none' && !rerunFields(rerun).length) {
      run.find(`Write {file}, {classname} or {name} in the Rerun of ${name} in ${file}.\nA ` +
        'rerun command runs one failed test, so it names the test.');
    }
    const count = placeholders(command).length;
    if (rule === 'needed' && count > 1) {
      run.find(`Write {path} or {folder} at most once in the ${name} command of ${file}.\n` +
        `The command has ${count} of them.`);
    } else if (rule !== 'needed' && count) {
      run.find(`Remove {path} and {folder} from the ${name} command of ${file}: only ` +
        `${pathKinds('take')} paths.`);
    }
    return globs || null;
  }

  // commitLine returns the commit of the line "Commit: <id>" in a section, or null.
  function commitLine(part) {
    for (const line of part.lines) {
      const match = /^Commit: ([0-9a-f]+)\.?(?:\s|$)/.exec(line.text);
      if (match) return match[1];
    }
    return null;
  }

  // verifiedCommit returns { commit } for verification.json: the draft at the top of the
  // artifact folder in a check, else the newest version. commit is null when target_version is
  // no full commit id, or the file is no JSON object. It returns null when neither
  // verification exists.
  function verifiedCommit(run) {
    const top = path.join(run.context.root, 'verification.json');
    let text = null;
    if (run.context.mode === 'check' && fs.existsSync(top)) {
      text = readFile(top, 'verification.json');
    } else {
      const newest = run.context.newest('verification', 'verification.json');
      text = newest && newest.text;
    }
    if (text === null) return null;
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
    const version = isObject(data) ? data.target_version : null;
    return { commit: typeof version === 'string' && COMMIT.test(version) ? version : null };
  }

  // approvedNumber returns the number of the version of the main artifact of type that
  // approved_version in index.json is set to, or null with no index.json, no approval, an
  // approval of a version that a cancelled run wrote, or a withdrawn main: a stage input takes
  // nothing of a withdrawn name. An approval of a withdrawal is no approval either: a
  // withdrawal is no version that a person can approve.
  function approvedNumber(context, type) {
    if (!context.index || context.withdrawn(type)) return null;
    const artifact = context.index.artifacts.find((one) => one.type === type &&
      (one.name || 'main') === 'main');
    if (!artifact || artifact.approved_version === null) return null;
    const version = artifact.versions.find((one) => one.id === artifact.approved_version);
    return version && version.cancelled !== true && version.withdrawn !== true
      ? version.number : null;
  }

  // approved returns the number and the text of file in the approved version of type, when the
  // store has that version, else the newest version, as Context.newest reads it. The store of a
  // push has the newest version of each type that the check reads, and the approved version
  // when it is another one, so a push whose store lacks the approved version exits 3 with a
  // line for a member, and reads the newest version only when no version is approved. The
  // store that qory artifact pull fills has the approved version of each input of the stage.
  // With accepted, it reads only the approved version, and never another: null when there is
  // none, and exit 3 with the pull when the store lacks that version or no pull returned it
  // (context.pulled). Two contexts read as without accepted, because neither has an approved
  // version to read: end --offline reads the base of the run, and a folder with no index.json
  // its highest version folder. again is the step after the pull in that line, "check" by
  // default, or for a verb "run the verb".
  function approved(context, type, file, { accepted = false, again = 'check' } = {}) {
    if (!accepted || context.offline || !context.index) {
      const number = context.offline ? null : approvedNumber(context, type);
      const found = number === null ? null
        : path.join(context.store, type, 'main', `v${number}`, file);
      if (found && context.mode === 'push' && !fs.existsSync(found)) {
        throw new Missing(`Report to a member: the push store lacks ${type} version ` +
          `${num(number)}, the approved version.`);
      }
      if (!found || !fs.existsSync(found)) return context.newest(type, file);
      return { number, text: readFile(found, `${type} version ${number}`).replace(/\r\n?/g, '\n') };
    }
    const number = approvedNumber(context, type);
    if (number === null) return null;
    const found = path.join(context.store, type, 'main', `v${number}`, file);
    if (!context.has(type, 'main', number) || !context.listed(type, 'main', number, file) ||
      !fs.existsSync(found)) {
      throw new Missing(`Run \`qory artifact pull ${type} --version ${number}\`, then ${again} ` +
        'again.', [`The store lacks ${type} version ${num(number)}, the approved version.`]);
    }
    return { number, text: readFile(found, `${type} version ${number}`).replace(/\r\n?/g, '\n') };
  }

  // num returns n in digits when it is a whole number from 1 to 999999, else "over 999999"
  // or "below 1". index.json and a lock may have any whole number, and the first line of each
  // finding stays within FIRST characters.
  const num = (n) => {
    if (Number.isInteger(n) && n >= 1 && n <= 999999) return String(n);
    return n > 999999 ? 'over 999999' : 'below 1';
  };

  // The run API (docs/contract/run-api.md of Qory Apiary, "GET artifacts") lists each version
  // with `at`, the time it was stored, and `writer`, of kind person for a person's upload.
  const byPerson = (version) => isObject(version.writer) && version.writer.kind === 'person';

  // timeOf returns the milliseconds of an `at` or a `decision_at` of index.json, or NaN for a
  // value that is no string or does not parse as a time.
  const timeOf = (at) => (typeof at === 'string' ? Date.parse(at) : NaN);

  // linked reports whether a version of index.json is linked to a person's decision: its
  // `decision`, the id of the note, is a non-empty string, and its `decision_at`, the time of
  // that note, parses as a time. Qory Apiary writes both with `qory artifact push
  // --decision` (docs/contract/run-api.md of Qory Apiary, "GET artifacts").
  const linked = (version) => typeof version.decision === 'string' && version.decision !== '' &&
    !Number.isNaN(timeOf(version.decision_at));

  // versionsOf returns the versions in index of the artifact main of type, or none.
  function versionsOf(index, type) {
    const artifact = index && index.artifacts.find((one) => one.type === type &&
      (one.name || 'main') === 'main');
    return artifact ? artifact.versions : [];
  }

  // countedOf returns the versions of versionsOf that count, as counts of Context returns
  // them: none for a withdrawn main, else those that no cancelled run wrote and that are no
  // withdrawal. The run API (docs/contract/run-api.md of Qory Apiary, "GET artifacts") sets
  // `cancelled` to true on each version that a cancelled run wrote.
  const countedOf = (context, type) => context.counts(type);

  // pullAgain returns the error that exits 3 with the line to pull the artifacts and check
  // again. words is the type in words, such as "the build plan".
  const pullAgain = (words) => new Missing(`Run \`qory artifact pull\`, then check ${words} ` +
    'again.');

  // liveLocks returns the locks of index.json that the target reads, as the history of the lock
  // check reads them: those that no cancelled run wrote and that are no withdrawal, also while
  // acceptance-lock is withdrawn, because a lock protects approved checks, and a withdrawal
  // never takes it back. countedOf returns none for a withdrawn main.
  // A lock that the schema of the type refuses (lockCounts) is among them: it keeps its place
  // in time, so the target of the criteria does not move when a newer lock is stored. Its
  // checks, its files and its approval count for nothing (history and relocks of the type,
  // and the reader of the lock in core).
  const liveLocks = (context) => versionsOf(context.index, 'acceptance-lock')
    .filter((one) => one.cancelled !== true && one.withdrawn !== true);

  // lockCounts reports whether doc, a stored acceptance lock, passes the schema of the type.
  // A stored lock that the schema refuses counts as no lock for each reader: the work item
  // then gets a first lock, with its review, as a work item with no lock does.
  let lockSchema = null;
  function lockCounts(doc) {
    lockSchema = lockSchema || schema.load(SCHEMAS, 'acceptance-lock');
    return schema.errors(lockSchema, doc, 'acceptance-lock.json').length === 0;
  }

  // The ids of a `decision` that are free text, and the id of an answer to a question.
  const FREE = /^(?:gd|es|rc)_/;
  const ANSWER = /^an_/;

  // lockDoc returns the parsed acceptance-lock.json of lock version number in the store, or
  // null when the store has no such file, no pull returned it (context.pulled), the entry of
  // the version in index.json does not list the file, or it is no JSON object.
  function lockDoc(context, number) {
    if (context.has && (!context.has('acceptance-lock', 'main', number) ||
      !context.listed('acceptance-lock', 'main', number, 'acceptance-lock.json'))) return null;
    const file = path.join(context.store, 'acceptance-lock', 'main', `v${number}`,
      'acceptance-lock.json');
    try {
      const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
      return isObject(doc) ? doc : null;
    } catch {
      return null;
    }
  }

  // answered returns { has(id) }: whether the criterion id has an answered question in the
  // newest version of the questions, whose answer is later than since(question), in milliseconds,
  // and whose pick changes, withdraws or keeps that criterion. A question counts when its
  // `about` is the type acceptance-criteria and the name main, its `state` is answered, and its
  // `answer.at` parses as a time later than since. A question with an item counts for its item
  // when the pick is "Change AC-N" or "Withdraw AC-N", an option with a `proposal`, or an
  // answer with the member's own note; never "Make it met another way", which asks for a fix
  // and keeps the criterion as approved, nor "Keep AC-N and change <base> back" with no note,
  // nor another pick with no proposal and no note.
  // A record of a change that a member answered with its second option, the undo, counts for
  // its item in version, { entry, hashes, before }, only when version puts the approved words
  // back (undoCovers): entry is the entry of index.json of the version, or null for the draft
  // of a push, and hashes its criterionHashes. With no version, it counts for none.
  // It reads the stored version, never a draft at the top of the artifact folder, which an
  // agent can write. The time of an answer can be trusted: the questions store of Qory Apiary
  // does not accept a run's write of an `answer` or its `answer.at` (a new question arrives open
  // or decided, and an added, changed or removed `answer` of a known question fails with
  // `answer_changed`), so only a member's answer has one, and the server sets its time.
  function answered(context, since, version = null) {
    const found = context.newest('questions', 'questions.json');
    let list = [];
    try {
      const data = JSON.parse(found ? found.text : '{}');
      list = Array.isArray(data.questions) ? data.questions.filter(isObject) : [];
    } catch {
      list = [];
    }
    const given = list.filter((one) => one.state === 'answered' && isObject(one.answer) &&
      isObject(one.about) && one.about.type === 'acceptance-criteria' &&
      one.about.name === 'main' && timeOf(one.answer.at) > since(one));
    const ids = new Set(given.filter((one) => typeof one.about.item === 'string' && picks(one))
      .map((one) => one.about.item));
    const undos = version === null ? [] : given.filter((one) => undoes(context, one))
      .map((one) => undoCovers(context, one, version));
    // back reports whether an undo counts for the criterion id: the one answer that lets a
    // removed criterion back (idHistory of lib/documents.cjs).
    const back = (id) => undos.some((cover) => cover(id));
    return { has: (id) => ids.has(id) || back(id), back };
  }

  // commentAsks reports whether the newest feedback has a fix point of the acceptance
  // criteria on the criterion id with what, `add` or `remove`, as its `criterion`: the
  // point of a person's comment that adds or removes that criterion (types/feedback.cjs).
  // With until, a criterion-change on it from a note or an answer before that time counts too:
  // the record at that time can be of its removal. A feedback that cannot be read has none.
  function commentAsks(context, what, id, until = NaN) {
    try {
      const { points, sources } = lib.storedFeedback(context);
      return points.some((point) => point.output === 'acceptance-criteria' &&
        point.item === id && ((point.sort === 'fix' && point.criterion === what) ||
          (point.sort === 'criterion-change' && sources.some((one) => one.id === point.source &&
            timeOf(one.at) < until))));
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      return false;
    }
  }

  // undoes reports whether question is a record of a change of a criterion, of a kind with
  // opens in the data of the registry (change-kinds.json), that a member answered with its
  // second option, the undo. A withdrawn record is no such answer.
  function undoes(context, question) {
    if (!isObject(question) || question.state !== 'answered' || !isObject(question.answer) ||
      !isObject(question.decision) || !isObject(question.about) ||
      question.about.type !== 'acceptance-criteria' ||
      (question.about.name || 'main') !== 'main' ||
      typeof question.about.item !== 'string') return false;
    const kind = lib.changeKindsOf(context.plugin, OWN_KINDS).find((one) =>
      one.opens === true && one.kind === question.decision.changed);
    return Boolean(kind) && question.answer.option === lib.changeSecond(kind).title;
  }

  // recordRun returns the `writer.run_id` of the run that decided record, a record of a
  // change: the writer of the lowest version of the questions that has a question with its id.
  // Qory Apiary stores a new decided question only from the run whose number is its
  // `decision.run`, and sets no known question to decided, and index.json has no number of a
  // run. It returns null when no version has the record or its writer is no run, and undefined
  // when the store lacks a version below the first that has it, as a push store does.
  function recordRun(context, record) {
    const versions = versionsOf(context.index, 'questions')
      .filter((one) => one.withdrawn !== true).sort((a, b) => a.number - b.number);
    for (const one of versions) {
      const file = storedFile(context, 'questions', one.number, 'questions.json');
      if (file === null) return undefined;
      let list;
      try {
        list = JSON.parse(fs.readFileSync(file, 'utf8')).questions;
      } catch {
        return undefined;
      }
      if (Array.isArray(list) && list.some((each) => isObject(each) && each.id === record.id)) {
        return isObject(one.writer) && typeof one.writer.run_id === 'string'
          ? one.writer.run_id : null;
      }
    }
    return null;
  }

  // linkingRuns returns the `writer.run_id` of each run whose criteria versions Qory Apiary
  // links to a record: the runs that decided a record of a change about the criteria in the
  // newest questions, not withdrawn, also one that a member answered. It returns undefined
  // when recordRun cannot tell the run of one of them, or the questions cannot be read.
  function linkingRuns(context) {
    const found = context.newest('questions', 'questions.json');
    let list;
    try {
      list = JSON.parse(found ? found.text : '{}').questions;
    } catch {
      return undefined;
    }
    const runs = new Set();
    for (const one of Array.isArray(list) ? list.filter(isObject) : []) {
      if (one.state === 'withdrawn' || !isObject(one.decision) ||
        typeof one.decision.changed !== 'string' || !isObject(one.about) ||
        one.about.type !== 'acceptance-criteria' ||
        (one.about.name || 'main') !== 'main') continue;
      const run = recordRun(context, one);
      if (run === undefined) return undefined;
      if (run !== null) runs.add(run);
    }
    return runs;
  }

  // undoBase returns { number, own } for record, a record that undoes reports: own are the
  // numbers of the criteria versions that count and that the run of the record wrote with no
  // `decision`, which Qory Apiary links to the record alone, or, when the first version of
  // that run after the record has one from before the record, that version and each later one of
  // the run: analyze-feedback records the change of a note just before its version. A `decision`
  // from after the record, such as the answer that undoes it, is none. number is that of
  // the newest version below them that a person approved or that Qory Apiary served as approved,
  // which has the words that a member approved: a version with an approval, one with the `decision`
  // of a note, or one of a run of linkingRuns. A version of a run with no record, such as a
  // session whose push of the record failed, was never served, and is no base. A version of
  // the run of the record with a `decision` from before the record is a member's change, which
  // analyze-feedback pushed in an earlier session of the run: the undo keeps it. It returns null
  // when the run wrote no criteria version, or none is below them: the run then met the
  // criterion another
  // way, and the undo changes no criteria. It returns undefined when recordRun cannot tell the
  // run, or linkingRuns the runs.
  function undoBase(context, record) {
    const run = recordRun(context, record);
    if (!run) return run;
    const versions = countedOf(context, 'acceptance-criteria');
    const all = versions.filter((one) => !byPerson(one) && isObject(one.writer) &&
      one.writer.run_id === run).sort((a, b) => a.number - b.number);
    const first = all.find((one) => timeOf(one.at) > timeOf(record.decision.at));
    const noted = Boolean(first) && typeof first.decision === 'string' &&
      timeOf(first.decision_at) <= timeOf(record.decision.at);
    const own = all.filter((one) => (noted ? one.number >= first.number
      : typeof one.decision !== 'string')).map((one) => one.number);
    if (!own.length) return null;
    const runs = linkingRuns(context);
    if (runs === undefined) return undefined;
    const served = (one) => gateApproved(one) ||
      linked(one) || (!byPerson(one) && isObject(one.writer) && runs.has(one.writer.run_id));
    const below = versions.filter((one) => one.number < Math.min(...own) && served(one))
      .map((one) => one.number);
    return below.length ? { number: Math.max(...below), own } : null;
  }

  // undoCovers returns a function of an id: whether record, which undoes reports, counts
  // for that criterion of version, { entry, hashes, before }. It counts for the criterion
  // of the record alone, and only for the state that the criterion has in the version of
  // undoBase, with no other change:
  // - live there, and live in version with the same hash: the approved words. When before,
  //   the hashes of the version that version follows, lacks the criterion, version brings a
  //   removed criterion back, and the record counts only when a version of its run lacks it
  //   too: that run removed it.
  // - not live there, and not live in version, when a version of the run of the record has
  //   it live: that run added it, and the undo removes it.
  // A removal of a criterion that the version of undoBase has is no undo.
  // shortcut: a store that cannot tell that version, or lacks its criteria and a lock that
  // records them, such as a push store, cannot compare the words. There the record counts
  // for a stored version only when the version links the answer, a `decision` of an answer
  // whose `decision_at` has the second of the answer, and for the draft of a push only
  // while the approved version is not older than
  // the record: the criteria then changed after the record, by its run or by another. So
  // a push can count other words, or an undo of a record whose run wrote no criteria,
  // which a check refuses. There a removal counts only with a point of a person's comment
  // that adds the criterion, and a return only with one that removes it, or with a member's
  // note or answer that changes it, from before the record (commentAsks).
  // The session compares the words before the push (`feedback
  // amended`, and the check of the criteria in a run, whose store has each version);
  // replace it when a push store has the version before a record's.
  function undoCovers(context, record, version) {
    const { entry, hashes, before } = version;
    const id = record.about.item;
    const none = () => false;
    const own = (one) => one === id;
    const live = Object.hasOwn(hashes, id);
    const returns = live && isObject(before) && !Object.hasOwn(before, id);
    const base = undoBase(context, record);
    if (base === null) return none;
    const compared = base ? hashesOf(context, base.number) : null;
    if (compared !== null) {
      if (compared[id] !== hashes[id]) return none;
      if (live && !returns) return own;
      // Each version of the run can be read, or the record counts for nothing.
      const run = base.own.map((number) => hashesOf(context, number));
      return run.every((one) => one !== null) &&
        run.some((one) => Object.hasOwn(one, id) === !live) ? own : none;
    }
    if (!live && !commentAsks(context, 'add', id)) return none;
    if (returns && !commentAsks(context, 'remove', id, timeOf(record.decision.at))) return none;
    if (entry !== null) {
      return typeof entry.decision === 'string' && ANSWER.test(entry.decision) &&
        secondOf(entry.decision_at) === secondOf(record.answer.at) ? own : none;
    }
    const number = approvedNumber(context, 'acceptance-criteria');
    const approvedEntry = versionsOf(context.index, 'acceptance-criteria')
      .find((one) => one.number === number);
    return approvedEntry && timeOf(approvedEntry.at) >= timeOf(record.decision.at)
      ? own : none;
  }

  // picks returns whether the answer of question changes, withdraws or keeps the criterion of
  // its item, as answered counts it.
  function picks(question) {
    const { option, note } = question.answer;
    if (option === ANOTHER) return false;
    if (typeof note === 'string' && note.trim() !== '') return true;
    if (typeof option !== 'string' || KEEP.test(option)) return false;
    if (TITLE.test(option)) return true;
    const options = Array.isArray(question.options) ? question.options.filter(isObject) : [];
    const picked = options.find((one) => one.title === option);
    return Boolean(picked) && typeof picked.proposal === 'string' && picked.proposal.trim() !== '';
  }

  // The second of a time, as the answer and the note of the answer have it.
  const secondOf = (at) => Math.floor(timeOf(at) / 1000);

  // hashesOf returns the criterionHashes of criteria version number: from its file in the
  // store, else from a lock that locks it and records them, else null.
  function hashesOf(context, number) {
    const file = criteriaFile(context, number);
    if (file !== null) {
      return criterionHashes(readFile(file, `acceptance-criteria version ${number}`)
        .replace(/\r\n?/g, '\n'));
    }
    for (const lock of liveLocks(context)) {
      const doc = lockDoc(context, lock.number);
      const recorded = doc && isObject(doc.criteria) && doc.criteria.version === number
        ? doc.criteria[CRITERIA_HASHES] : null;
      if (isObject(recorded) && Object.keys(recorded).length) return recorded;
    }
    return null;
  }

  // bound returns { reason, command } when the question rule does not pass the answer that
  // links version, or null when the rule passes. command is the pull that fixes a store that
  // lacks what the rule reads, in a check or end --offline, or null (a push cannot pull).
  // lacks is true when the store lacks what the rule reads, so that the rule decided nothing.
  // Every live criterion that the version changes or removes since the lock `last`, a Demo
  // criterion too, needs an answered question about it, with an answer later than that lock
  // whose pick changes, withdraws or keeps it, as answered reads it.
  // The lock records the hash of each live criterion of the version that it locks
  // (`criteria.sha256`), so the rule needs no older criteria text, which a push store
  // lacks: an id whose recorded hash differs from the hash in version, or that is no
  // longer live, is changed. A criterion that version only adds is not. A lock with
  // no such record counts every criterion as changed, so a lock made before the record needs
  // an answer for each criterion. The rule does not apply when a counted version above the
  // locked one is linked to a free-text note that is newer than the lock: such a note can
  // contain any change. With no lock there is nothing to change, and the rule binds nothing.
  // In a stage whose criteria are locked (lib/criteria-locked.cjs), the push check of the
  // criteria let each version above the approval change only the criteria that a member
  // ticked, asked to change in a note or answered (lib/criteria-limit.cjs): a stored version
  // passed it, because a refused push stores nothing. A version stored before the push check
  // read stage.json, a person's upload, and a version of a stage whose criteria are not
  // locked, such as after a move back, never ran it.
  // shortcut: for a version that the limit did not check, a free-text note binds to no
  // criterion, so one such note frees the rule for every later answer; replace it when no such
  // version is above the approval.
  function bound(context, version, last) {
    if (last === null) return null;
    const pulls = (command) => (context.mode === 'push' ? null : command);
    const free = context.counts('acceptance-criteria').some((one) =>
      one.number > last.criteria && linked(one) && FREE.test(one.decision) &&
      timeOf(one.decision_at) > last.time);
    if (free) return null;
    const lockWords = `acceptance-lock version ${num(last.number)}`;
    if (last.doc === null) {
      // A push store has the newest lock only, so a push has no pull to give.
      return { reason: `Version ${num(version.number)} is linked to an answer, and ` +
        `${lockWords} is not in the store, so the check cannot bind it to a criterion.`,
      command: pulls(`acceptance-lock --version ${last.number}`), lacks: true };
    }
    const now = criteriaFile(context, version.number);
    if (now === null) {
      return { reason: `Version ${num(version.number)} is linked to an answer, and the store ` +
        `lacks criteria version ${num(version.number)}, so the check cannot bind it to a ` +
        'criterion.', command: null, lacks: true };
    }
    const hashes = criterionHashes(readFile(now, `acceptance-criteria version ${version.number}`)
      .replace(/\r\n?/g, '\n'));
    const member = isObject(last.doc.criteria) ? last.doc.criteria[CRITERIA_HASHES] : null;
    // A member that is empty or has a value that is no SHA-256 counts as no member.
    const recorded = isObject(member) && Object.keys(member).length > 0 &&
      Object.values(member).every((hash) => typeof hash === 'string' && HEX64.test(hash))
      ? member : null;
    const checks = Array.isArray(last.doc.checks) ? last.doc.checks.filter(isObject) : [];
    // A check of a criterion that the member lacks counts as changed, as with no member.
    const changed = recorded === null
      ? [...Object.keys(hashes), ...checks.map((check) => check.criterion)]
      : [...changedIds(recorded, hashes),
        ...checks.map((check) => check.criterion).filter((id) => !Object.hasOwn(recorded, id))];
    const ids = [...new Set(changed)];
    const shown = (list) => `${list.slice(0, 3).join(', ')}${list.length > 3 ? ' and more' : ''}`;
    // index.json lists questions, and the folder is not in the store: reading none would
    // report that no question has an answer, which is false.
    if (ids.length && countedOf(context, 'questions').length &&
      context.newest('questions', 'questions.json') === null) {
      return { reason: `Version ${num(version.number)} changes ${shown(ids)}, and the store ` +
        'lacks the questions, so which questions have an answer is unknown.',
      command: pulls('questions'), lacks: true };
    }
    const answers = answered(context, () => last.time, { entry: version, hashes });
    const open = ids.filter((id) => !answers.has(id));
    if (!open.length) return null;
    return { reason: `Version ${num(version.number)} changes ${shown(open)}, and no answer ` +
      `after ${lockWords} changes, withdraws or keeps ${open[0]}.`, command: null };
  }

  // boundProblem returns the reason of bound, or null.
  function boundProblem(context, version, last) {
    const found = bound(context, version, last);
    return found === null ? null : found.reason;
  }

  // linkProblem returns null when version, linked to a note, may open a lock after `last`, the
  // newest lock before it ({ number, at, time, criteria, doc }, or null for none), or the
  // reason that it does not: the kind of its `decision` (gd_, es_ and rc_ are free text, an_
  // is an answer, any other kind is refused), its `decision_at` not later than since, the time
  // in milliseconds of the newest lock, and for an answer the question rule of boundProblem.
  // The lock check calls it for an approved version that a note links.
  function linkProblem(context, version, last, since) {
    const id = version.decision;
    if (!FREE.test(id) && !ANSWER.test(id)) {
      return `Version ${num(version.number)} is linked to ${short(id, 40)}, and no lock ` +
        'opens for a note of that kind.';
    }
    if (last !== null && !(timeOf(version.decision_at) > since)) {
      return `Version ${num(version.number)} is linked to a note from ${version.decision_at}, ` +
        `and acceptance-lock version ${num(last.number)} is from ${last.at}.`;
    }
    return ANSWER.test(id) ? boundProblem(context, version, last) : null;
  }

  // criteriaTarget returns the number of the criteria version that acceptance-lock,
  // build-plan, verification and walkthrough read: the version that Qory Apiary serves as
  // approved, as approvedNumber reads it, or null with no index.json or no approved version.
  // Qory Apiary serves as approved the highest version that a note or a record links above
  // each version that an approval lists, else the newest approved one (docs/contract/
  // run-api.md of Qory Apiary, "GET artifacts"), so no check counts a link again: a newer
  // version that is not served stops no check, and each check reads the target, which a push
  // store has. Two criteria versions of one number in index.json exit 3 with the line of
  // pullAgain for words, because a number then matches two versions.
  function criteriaTarget(context, words) {
    const versions = versionsOf(context.index, 'acceptance-criteria');
    if (new Set(versions.map((one) => one.number)).size !== versions.length) {
      throw pullAgain(words);
    }
    return approvedNumber(context, 'acceptance-criteria');
  }

  // criteriaFile returns the path of acceptance-criteria.json of criteria version number in
  // the store, or null when the store has no such file, no pull returned it (context.pulled),
  // or the entry of the version in index.json does not list the file.
  function criteriaFile(context, number) {
    return storedFile(context, 'acceptance-criteria', number, 'acceptance-criteria.json');
  }

  // storedFile returns the path of the file name of version number of the main artifact of
  // type in the store, or null, as criteriaFile reads it. With context.fetch, as fetcher of
  // lib/stored-locks.cjs makes it for a verb, it pulls a version that the store lacks.
  function storedFile(context, type, number, name) {
    if (context.has && (!context.has(type, 'main', number) ||
      !context.listed(type, 'main', number, name))) return null;
    const file = path.join(context.store, type, 'main', `v${number}`, name);
    if (fs.existsSync(file)) return file;
    return context.fetch ? context.fetch(type, number, name) : null;
  }

  // noCriteria returns the line of a push of what, such as "the build plan", whose store has
  // no file of criteria version target. A push store has the approved version and the newest
  // one. So a store that lacks the approved version below a newer one gets a line for a
  // member, and any other the line to store the criteria.
  const noCriteria = (what, context = null, target = null) => {
    const above = context === null || !context.index ? []
      : countedOf(context, 'acceptance-criteria').filter((one) => one.number > target);
    if (above.length) {
      return 'Report to a member: the push store lacks acceptance-criteria version ' +
        `${num(target)}, the approved version.`;
    }
    return `Store the acceptance criteria before you push ${what}.\nThe push check found no ` +
      'version of them.';
  };

  // pullCriteria returns the line of a check whose artifact folder has no file of criteria
  // version number.
  const pullCriteria = (number) => `Pull version ${num(number)} of the acceptance criteria, ` +
    'then check again.\nThe artifact folder has no acceptance-criteria/main/' +
    `v${number}/acceptance-criteria.json.`;

  // criteriaText returns the number and the text of the target of criteriaTarget, which
  // build-plan, verification and walkthrough read in a check and in a push, or null after one
  // finding. Each of the three checks calls it before any other finding, so that the line
  // for a member comes in the first check. what is the type in words, such as "the build
  // plan". criteriaStop gives the findings before the file is read.
  function criteriaText(run, what) {
    const { context } = run;
    const target = criteriaStop(run, what);
    if (target === null) return null;
    const file = criteriaFile(context, target);
    if (file === null) {
      run.find(context.mode === 'push' ? noCriteria(what, context, target)
        : pullCriteria(target));
      return null;
    }
    return { number: target, text: readFile(file, `acceptance-criteria version ${target}`)
      .replace(/\r\n?/g, '\n') };
  }

  // takenIn returns the number of the newest change-description that counts, which Qory Apiary
  // writes for a work item that a member took in from a change request, else null. A version
  // of another writer counts for nothing: a run can push any type.
  function takenIn(context) {
    const numbers = context.counts('change-description')
      .filter(({ writer }) => isObject(writer) && writer.kind === 'apiary')
      .map((one) => one.number);
    return numbers.length ? Math.max(...numbers) : null;
  }

  // shapeProposal returns what a run of Shape does with the proposal of a work item taken in
  // from a change request: 'write' with no version that counts, else 'update'.
  function shapeProposal(context) {
    return context.counts('proposal').length === 0 ? 'write' : 'update';
  }

  // gateApproved reports whether a gate approved version, an entry of index.json, which lists
  // each approval of it, also after a member cancelled its run.
  const gateApproved = (version) => Array.isArray(version.approvals) &&
    version.approvals.some(isObject);

  // changeDescription returns the number of the newest change-description that counts, for a
  // work item that was taken in from a change request and has no acceptance criteria. Criteria
  // of a cancelled run count as none, unless a gate approved them: a cancel takes no approved
  // locked check away. It returns null for any other work item: one with a version of the
  // acceptance criteria, also one that is not approved or withdrawn, and one with no
  // description. A withdrawn one counts: a run may withdraw criteria, and no locked check
  // would run. It reads index.json alone, which also a push store has whole, whatever types a
  // push check reads.
  function changeDescription(context) {
    return !context.index || criterialess(context) ? takenIn(context) : null;
  }

  // fastBuilt reports whether a version of the build ledger by implement-fast-track counts:
  // the work item is on the fast track, also where no inputs.json names the track, as in a push.
  const fastBuilt = (context) => context.counts('build-ledger').some(({ writer }) =>
    isObject(writer) && writer.workflow === 'implement-fast-track');

  // criterialess reports whether the work item has no acceptance criteria that count, as
  // changeDescription reads them, and is one from a change request or one of the fast track,
  // which fastBuilt shows: Explore gave it no criteria, before 1333. Verify reads it. Build
  // keeps changeDescription, so the pictures of the fast track stay. With no index.json,
  // nothing is known: false, so that the read of the criteria stops.
  function criterialess(context) {
    if (!context.index) return false;
    const criteria = context.index.artifacts.some((one) => one.type === 'acceptance-criteria' &&
      one.versions.some((version) => version.cancelled !== true || gateApproved(version)));
    return !criteria && (takenIn(context) !== null || fastBuilt(context));
  }

  // criteriaStop returns the target of criteriaTarget, or null after one finding. With no
  // index.json, or two criteria versions of one number, the check exits 3 with the line of
  // pullAgain. With no approved version, the finding is to write the type after a person
  // approves the criteria. A newer version than the target is no finding.
  function criteriaStop(run, what) {
    const { context } = run;
    run.did('criteria');
    if (!context.index) throw pullAgain(what);
    const target = criteriaTarget(context, what);
    if (target === null) {
      run.find(context.withdrawn('acceptance-criteria')
        ? `Write ${what} after a member approves the acceptance criteria again.\nThey are ` +
          'withdrawn.'
        : `Write ${what} after a person approves the acceptance criteria.`);
      return null;
    }
    return target;
  }

  // criterionList returns the criteria of a Criteria cell, each as the id and the criterion's
  // first sentence in quotes, with "; " between them, such as AC-1, "Export saves a CSV file";
  // AC-2, "One row per item". Each entry has its id in lower case, as the criteria have it,
  // the text of its part of the cell and the words in quotes. A part of another form, such as
  // ac-1, ac-2, has form false and gives an entry per comma, and a value with no id, such as
  // TBD, stays as it is.
  function criterionList(cell) {
    const parts = cell.replace(/`/g, '').split(/;\s*(?=[A-Za-z]+-[0-9]+\s*(?:,|$))/)
      .map((part) => part.trim()).filter(Boolean);
    return parts.flatMap((part) => {
      const match = /^([A-Za-z]+-[0-9]+), +"(.+)"$/.exec(part);
      if (match) {
        return [{ id: match[1].toLowerCase(), text: part, form: true, quoted: match[2] }];
      }
      return part.split(',').map((one) => one.trim()).filter(Boolean)
        .map((one) => ({ id: /^[A-Za-z]+-[0-9]+$/.test(one) ? one.toLowerCase() : one,
          text: part, form: false }));
    });
  }

  // A text in quotes and the words of a criterion compare with no backtick, with each run of
  // spaces as one space, and with no space at either end.
  const flat = (text) => text.replace(/`/g, '').replace(/\s+/g, ' ').trim();

  // criterionWords returns the words of criterion that a Criteria cell and a walkthrough
  // heading have in quotes: its first sentence, as the check of the criteria
  // counts its sentences, so after e.g. it goes on, with no full stop at the end.
  function criterionWords(criterion) {
    return flat(sentenceParts(criterion.text)[0] || '');
  }

  // quotes reports whether text, the flat text after the opening quote beside the id of a
  // criterion, starts with words, the criterion's words, then at most one `.`, `!` or `?`,
  // then the closing quote. A quote ends after the criterion's words, so a quote inside the
  // words, as in The "Export" button, stays in them.
  const quotes = (text, words) => text.startsWith(words) &&
    /^[.!?]?"/.test(text.slice(words.length));

  // quoteFix returns the finding of a quote of criterion in where, such as "d-1 of
  // build-plan.md", that differs from its words. The first line has the fix, with a long id
  // shortened, and the next line the whole id and the words; when that line has more than 200
  // characters, LINE of core's lib/base.cjs, it has the place in the criteria in place of the
  // words.
  function quoteFix(criterion, where) {
    const id = criterion.id.toUpperCase();
    const line = `The first sentence of ${id} is "${criterionWords(criterion)}".`;
    return `Quote ${brief(id, 16)} in ${where} as its first sentence.\n${[...line].length <= 200
      ? line : `Copy the first sentence from ${id} in the criteria.`}`;
  }

  // wrongWords returns the finding of quoteFix when quoted, the whole text in quotes beside
  // the id of criterion in a cell or a heading, is not the words of criterion and at most one
  // `.`, `!` or `?`, else null.
  function wrongWords(quoted, criterion, where) {
    const text = `${flat(quoted)}"`;
    const words = criterionWords(criterion);
    return quotes(text, words) && /^[.!?]?"$/.test(text.slice(words.length)) ? null
      : quoteFix(criterion, where);
  }

  // START matches the id of a criterion and the opening quote after it, such as AC-3, " in
  // AC-3, "Export saves a file". The id has no letter, digit or - before it, so _AC-3 of
  // Markdown counts, and xac-3 or foo-AC-3 do not.
  const START = /(?<![\p{L}\p{N}-])(ac-[0-9]+), +"/giu;

  // wrongQuotes adds the finding of quoteFix for each id in text of a criterion of byId whose
  // quote, as quotes reads it, is not the criterion's words, once per line. where locates
  // text, such as "/matrix/0/evidence of verification.json". Wrapped lines count as one line.
  function wrongQuotes(run, text, byId, where) {
    const found = new Set();
    const plain = flat(text);
    for (const match of plain.matchAll(START)) {
      const criterion = byId.get(match[1].toLowerCase());
      if (criterion && !quotes(plain.slice(match.index + match[0].length),
        criterionWords(criterion))) {
        found.add(quoteFix(criterion, where));
      }
    }
    for (const line of found) run.find(line);
  }

  // quotedIds returns the ids of the criteria that text quotes, as START reads a quote.
  const quotedIds = (text) => new Set([...flat(text).matchAll(START)]
    .map((match) => match[1].toLowerCase()));

  // liveIn returns the criteria of text, an acceptance-criteria.json, that are not removed, one
  // per id, as criterionMap keeps them.
  function liveIn(text) {
    const list = lib.criteria(text);
    return [...new Map(list.map((criterion) => [criterion.id, criterion])).values()]
      .filter((criterion) => !criterion.removed);
  }

  // criteriaDiff compares two acceptance-criteria.json texts, before and after, by the live
  // criteria that liveIn returns, and returns the ids as lists: `removed` follows the order of
  // before, the other three follow the order of after.
  //   added: live in after, not live in before;
  //   changed: live in both, with another `text` or `check`;
  //   removed: live in before, removed in after or gone from it;
  //   unchanged: live in both, with the same `text` and `check`.
  // An id that is removed in both texts is in no list, and an entry with no id is in none.
  // A text that is no valid criteria file gives no error and no criteria: an invalid before
  // makes every id of after added, so a caller checks both texts first or fails closed.
  function criteriaDiff(before, after) {
    const idsOnly = (text) => liveIn(text).filter((criterion) => criterion.id !== '');
    const old = new Map(idsOnly(before).map((criterion) => [criterion.id, criterion]));
    const live = idsOnly(after);
    const kept = new Set(live.map((criterion) => criterion.id));
    const changed = (criterion) => {
      const was = old.get(criterion.id);
      return was.text !== criterion.text || was.check !== criterion.check;
    };
    const both = live.filter((criterion) => old.has(criterion.id));
    return {
      added: live.filter((criterion) => !old.has(criterion.id)).map((criterion) => criterion.id),
      changed: both.filter(changed).map((criterion) => criterion.id),
      removed: [...old.keys()].filter((id) => !kept.has(id)),
      unchanged: both.filter((criterion) => !changed(criterion)).map((criterion) => criterion.id),
    };
  }

  // criterionHash returns the SHA-256 of a criterion, as 64 lower-case hexadecimal digits: of
  // the JSON text [<text>, <check>] with the `text` and the `check` of the criterion in
  // acceptance-criteria.json. The lock lists it as `criterion_sha256` for each check, so a
  // push, which has no older criteria version, knows which checks a change of the criteria
  // touches.
  const criterionHash = (criterion) => crypto.createHash('sha256')
    .update(JSON.stringify([criterion.text, criterion.check])).digest('hex');

  // CRITERIA_HASHES is the member of /criteria in acceptance-lock.json that maps the id of
  // each live criterion of the locked version to its criterionHash. The schemas, the lock
  // verb and the question rule use this one name.
  const CRITERIA_HASHES = 'sha256';

  const HEX64 = /^[0-9a-f]{64}$/;

  // hashOf returns the hash of id in the object hashes that criterionHashes returns, or
  // undefined when id is no key of it: an inherited name such as `constructor` has none.
  const hashOf = (hashes, id) => (Object.hasOwn(hashes, id) ? hashes[id] : undefined);

  // changedIds returns the ids of recorded, an object of criterionHash by id, whose hash in
  // hashes differs or that hashes lacks: a criterion that hashes only adds is no change.
  const changedIds = (recorded, hashes) => Object.keys(recorded)
    .filter((id) => recorded[id] !== hashOf(hashes, id));

  // criterionHashes returns an object of criterionHash by id for the live criteria with an id
  // in the acceptance-criteria.json text. The key order is the order of the file.
  function criterionHashes(text) {
    return Object.fromEntries(liveIn(text).filter((criterion) => criterion.id !== '')
      .map((criterion) => [criterion.id, criterionHash(criterion)]));
  }

  // liveCriteria returns the live criteria of the version that criteriaText reads, or null
  // after its finding.
  function liveCriteria(run, what) {
    const found = criteriaText(run, what);
    return found ? liveIn(found.text) : null;
  }

  // lockedVersion returns criteria.version of the lock that qory ran, the version that
  // source.json of steps, the folder of qory.step_results, names, read from folder, the launch
  // snapshot, with the SHA-256 of source.json.
  function lockedVersion(folder, steps) {
    const source = require('./second-run.cjs')(lib).sourceOf(steps, 'acceptance-lock',
      'acceptance-lock.json');
    const ran = `acceptance-lock version ${source.version}`;
    const lockFile = path.join(folder, 'acceptance-lock', 'main', `v${source.version}`,
      'acceptance-lock.json');
    const bytes = fs.existsSync(lockFile) ? fs.readFileSync(lockFile) : null;
    if (!bytes || crypto.createHash('sha256').update(bytes).digest('hex') !== source.sha256) {
      throw new Missing(`Report to a member: the launch snapshot lacks ${ran}, which qory ran.`,
        ['It has no such lock with the SHA-256 of source.json of the step results, so the ' +
          'version of the acceptance criteria that the run reads is unknown.']);
    }
    const lock = parseJson(bytes.toString('utf8'), lockFile);
    // A lock that the schema of the type refuses counts as no lock, as for each reader.
    if (!lockCounts(lock)) {
      throw new Missing(`Write the acceptance-lock again: the stored ${ran} counts as no lock.`,
        [`The stored ${ran} does not pass the schema of its type.`]);
    }
    return lock.criteria.version;
  }

  // launchCriteria returns { number, text, file } of the acceptance criteria that qory compares
  // criteria_version of a verification with: the version that the lock qory ran before the
  // session locks, criteria.version of that lock, which qory's pinnedLock holds equal to the
  // approved version of the launch snapshot of session 1 (beforeSessionVersion of qory's
  // cmd/beforesession.go), and the text of that version from the launch snapshot. It reads
  // only the inputs.json of the harness home, which no agent can write: the lock is the
  // version that source.json of qory.step_results names, read from the folder of
  // qory.start_artifacts with the SHA-256 of source.json. In index.json of that folder, of the
  // artifacts of acceptance-criteria that are not withdrawn and that have an
  // approved_version, it takes the one named main, or else the only one, and its version whose
  // id is that approved_version and that is no withdrawal, as qory does; a cancelled run's
  // version counts. That version must be the one that the lock locks. With no
  // qory.step_results, qory ran no lock: then the approved version counts alone when it has no
  // live criterion with the check Tests, which needs a lock (1333). It returns null outside
  // a run, with no inputs.json in the home, and for a run with no launch snapshot, whose
  // qory.start_artifacts is "" or missing. Anything else that it cannot read, or two versions
  // that differ, throws Missing for verb. With noLock, as for matrix --no-lock, it reads no
  // lock, and a live criterion with the check Tests asks for the lock's version, unless noLock
  // is 'any'.
  function launchCriteria(io, verb, noLock = false) {
    const starts = require('./start.cjs')(lib);
    const qory = starts.homeQory(io, verb);
    const folder = qory === null ? '' : qory.start_artifacts;
    if (folder === undefined || folder === '') return null;
    const unknown = (why) => new Missing('Start the run again from the work item.',
      [`${why}, so the version of the acceptance criteria that the run reads is unknown.`]);
    if (typeof folder !== 'string' || !path.isAbsolute(folder)) {
      throw unknown('qory.start_artifacts in inputs.json is not an absolute path');
    }
    const session = starts.sessionOf(io, verb);
    const number = !noLock && session && session.folder ? lockedVersion(folder, session.folder)
      : null;
    const file = path.join(folder, 'index.json');
    if (!fs.existsSync(file)) throw unknown('The launch snapshot has no index.json');
    const index = parseJson(readFile(file, 'index.json of the launch snapshot'), file,
      'artifacts');
    // withdrawn: the newest version that no cancelled run wrote is a withdrawal, as qory reads
    // it.
    const withdrawn = (artifact) => {
      const stored = artifact.versions.filter((one) => isObject(one) && one.cancelled !== true);
      return stored.length > 0 && stored.reduce((a, b) => (b.number > a.number ? b : a))
        .withdrawn === true;
    };
    const approved = index.artifacts.filter((one) => isObject(one) &&
      one.type === 'acceptance-criteria' && Array.isArray(one.versions) &&
      typeof one.approved_version === 'string' && !withdrawn(one));
    const chosen = approved.find((one) => (one.name || 'main') === 'main' ||
      approved.length === 1);
    if (!chosen) {
      throw unknown(approved.length
        ? `The launch snapshot has ${approved.length} approved acceptance criteria, and none ` +
          'is named main'
        : 'The launch snapshot has no approved acceptance criteria');
    }
    const version = chosen.versions.find((one) => isObject(one) &&
      one.id === chosen.approved_version && one.withdrawn !== true);
    const name = chosen.name || 'main';
    if (!version || !Number.isInteger(version.number) || version.number < 1 ||
      path.basename(name) !== name || name === '..') {
      throw unknown('The launch snapshot has no approved version of the acceptance criteria');
    }
    if (number !== null && version.number !== number) {
      throw new Missing('Report to a member: the lock that qory ran is of other acceptance ' +
        'criteria than the approved ones.', [`It locks version ${number}, and the launch ` +
        `snapshot approves version ${version.number}, so the version that the verification ` +
        'checks is unknown.']);
    }
    const text = path.join(folder, 'acceptance-criteria', name, `v${version.number}`,
      'acceptance-criteria.json');
    if (!fs.existsSync(text)) {
      throw unknown(`The launch snapshot has no file of acceptance criteria version ` +
        `${version.number}`);
    }
    const read = readFile(text, `acceptance-criteria version ${version.number} of the launch ` +
      'snapshot').replace(/\r\n?/g, '\n');
    const tested = liveIn(read).find((criterion) => criterion.check === 'Tests');
    if (number === null && tested && noLock === true) {
      throw new Missing('Pass --version the approved acceptance-lock version.',
        [`${tested.id} has the check Tests, so the criteria have a lock.`]);
    }
    if (number === null && tested && !noLock) {
      throw unknown('inputs.json has no qory.step_results, the results of the lock that qory ran');
    }
    return { number: version.number, text: read, file: text };
  }

  // criteriaVersion returns { number, live } of the criteria that a verification is judged
  // against, or null after one finding: in a check, and in matrix, the version of
  // launchCriteria for io and verb, as qory reads it, after the findings of criteriaStop;
  // without a launch snapshot, or in a push, whose container has none, the version that
  // criteriaText reads. With need, a run with no launch snapshot throws Missing for verb.
  // criteriaTarget is above the snapshot's version when the approved version of index.json
  // moved after the launch. It is below it when the one artifact of the criteria has a name
  // other than main, or a cancelled run wrote the approved version: qory takes both, and
  // approvedNumber takes neither. The rows and criteria_version follow the snapshot. noLock is
  // that of launchCriteria.
  function criteriaVersion(run, what, io, verb, need = false, noLock = false) {
    const { context } = run;
    const launched = context.mode === 'check' && !context.offline
      ? launchCriteria(io, verb, noLock) : null;
    if (launched === null && need) {
      throw new Missing(`Run ${verb} in a run that Qory Apiary started from the work item.`,
        ['inputs.json of the harness home names no launch snapshot, so the version of the ' +
          'acceptance criteria that the run reads is unknown.']);
    }
    if (launched === null) {
      const found = criteriaText(run, what);
      return found ? { number: found.number, live: liveIn(found.text) } : null;
    }
    if (criteriaStop(run, what) === null) return null;
    return { number: launched.number, live: liveIn(launched.text) };
  }

  return {
    COMMIT, MATRIX_RECORD, SCENARIO_JSON, brief, short, shown, full, commandsTable, folderLines,
    jsonFile,
    newestNamed, scenarioFile, sectionTitles,
    inOrder, sectionTable, commitLine, verifiedCommit, approvedNumber, approved, num, byPerson,
    versionsOf, countedOf, timeOf, linked, criterionHash, criterionHashes, CRITERIA_HASHES,
    hashOf, hashesOf, changedIds, criteriaAnswered: answered, undoes, undoBase, quotedIds,
    liveLocks,
    pullAgain, criteriaTarget, criteriaFile, storedFile,
    noCriteria, linkProblem, lockDoc, lockCounts,
    pullCriteria, criterionList, criterionWords, wrongWords, wrongQuotes, liveIn, criteriaDiff,
    liveCriteria, changeDescription, criterialess, fastBuilt, takenIn, shapeProposal,
    criteriaVersion, launchCriteria,
  };
};
