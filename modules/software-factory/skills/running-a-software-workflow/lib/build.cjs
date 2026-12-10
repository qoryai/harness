// What the types of Build and Verify share: the check of a JSON file against its schema, the
// files named after a scenario, the approved version of a type, the criteria version that the
// checks read, the newest version of a type of several names, and the sections of a Markdown
// file.
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { ANOTHER, TITLE } = require('./ac-question.cjs');
const { FORMATS } = require('./result-readers.cjs');
const { SCHEMAS } = require('./template.cjs');

const dueQuestions = require('./due-questions.cjs');

const { NEWER_OPTIONS } = dueQuestions;
// The kinds of a record of a change of this module, for a check with no registry.
const OWN_KINDS = require('../change-kinds.json');

module.exports = (lib) => {
  const {
    Missing, cut, headings, isObject, isRow, parseJson, quote, readFile, same, sections, table,
    topSections, lines, lacks, sentenceParts, short: brief, schema, moduleSource,
    COMMAND_COLUMNS, checkoutFiles, placeholders, plainLine, rowNumbers, sharedFile,
    testFiles, testsRule, testKinds, pathKinds,
  } = lib;
  // The record of the questions that a check asks for (lib/due-questions.cjs).
  const due = dueQuestions(lib);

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
  // reads its rows, and so is a second table with the columns.
  function sectionTable(run, file, part, columns) {
    const tables = [];
    for (let place = 0; place < part.lines.length;) {
      const found = isRow(part.lines[place]) ? table(part.lines, place) : null;
      if (found) tables.push(found);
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

  // commandsTable checks the table of ## Commands in part, a section of file, whose columns
  // are Kind, Command, Test files, Result file, Result format and Source. Each row has a kind
  // of kinds once, and the kind targeted may have a row per test tool. A row has a
  // Command that is none with the reason in Source, or a Source of one of the forms: three
  // in a proposal and, with steps, four in a build plan. The kind full has a command, as qory
  // starts the suite from it: a Command of none or an empty Command gets the finding noSuite,
  // the text that the caller gives. Each kind of required has a row. With steps, a Set of the
  // ids of the steps of the plan, a Source of the form "plan: d-<N>" is valid when steps has
  // d-<N>; without steps that form is no form. It returns { given, seen }: the kinds whose
  // Command is not none, and the kinds with a row, or null after the finding of a missing
  // table. A Source of the form "module: <name>" names a module that offers the command, as
  // moduleSource of lib/check-commands.cjs reads it. Each row has Test files, a
  // Result file, a Result format and placeholders as rowCells reads them. In a check with a
  // checkout, no tracked file matches the Test files of two rows of one kind. A row of a kind
  // with several rows has no #, ; or && in its command.
  function commandsTable(run, part, { file, kinds, required, noSuite, steps }) {
    const found = sectionTable(run, file, part, COMMAND_COLUMNS);
    if (!found) return null;
    run.did('commands');
    const plain = (cell) => cell.replace(/`/g, '').trim();
    const seen = new Set();
    const given = new Set();
    // The rows with Test files of each kind that takes several rows: { number, globs }.
    const tested = new Map();
    for (const [at, cells] of found.rows.entries()) {
      const [kind = '', command = '', tests = '', result = '', format = '', source = ''] = cells;
      const name = plain(kind);
      if (name === 'locked' && !kinds.includes(name)) {
        run.find(`Remove the locked row from ## Commands of ${file}: the table has no kind ` +
          'locked.\nThe command of a locked check comes from a targeted row of the build plan.');
        continue;
      }
      if (!kinds.includes(name)) {
        run.find(`Set the kind ${shown(name, 24)} in ## Commands of ${file} to one of the ` +
          `${kinds.length} kinds.\nThe kinds are ${kinds.join(', ')}.${full(name, 24)}`);
        continue;
      }
      const several = testsRule(name) === 'needed';
      if (seen.has(name) && !several) {
        run.find(`Give the kind ${name} one row in ## Commands of ${file}.`);
      }
      seen.add(name);
      if (name === 'full' && ['none', ''].includes(plain(command))) {
        run.find(noSuite);
        continue;
      }
      const globs = rowCells(run, file, name, { command: plain(command), tests,
        result: plain(result), format: plain(format) });
      if (plain(command) === 'none') {
        if (!source.trim()) run.find(`Write in Source why ${name} has no command in ${file}.`);
        continue;
      }
      given.add(name);
      // The run adds the paths of the test files to a command of several rows, at {path} or
      // {folder} or at its end, so a # or a second command would leave them out.
      const operators = several ? [...new Set(plain(command).match(/#|;|&&/g) || [])] : [];
      if (operators.length) {
        run.find(`Remove #, ; and && from the ${name} command in ${file}.\nThe run adds the ` +
          `paths of the test files to the command, and the command has ${operators.join(' ')}.`);
      }
      if (several && globs) {
        if (!tested.has(name)) tested.set(name, []);
        tested.get(name).push({ number: at + 1, globs });
      }
      const step = steps && /^plan: `?(d-[1-9][0-9]*)`?$/.exec(source);
      if (step) {
        if (!steps.has(step[1])) {
          run.find(`Write a step ${step[1]} in the plan, or cite another source for ${name}.`);
        }
      } else if (!/^(?:repository|module): \S/.test(source) &&
        !/^found: `?[^\s`]+:[1-9][0-9]*`?$/.test(source)) {
        const forms = steps
          ? 'four forms.\nThe forms are "repository: <file>", "module: <name>", ' +
            '"found: <file>:<line>" and "plan: d-<N>"'
          : 'three forms.\nThe forms are "repository: <file>", "module: <name>" and ' +
            '"found: <file>:<line>"';
        run.find(`Write the Source of ${name} in ${file} in one of its ${forms}. The Source ` +
          `is ${short(source, 80)}.`);
      } else if (source.startsWith('module: ')) {
        // A Source of the form "module: <name>" is true only when that module offers the
        // command for the kind, as the verb commands prints it (lib/check-commands.cjs).
        const cited = plain(source.slice('module: '.length));
        const why = moduleSource(run.context, name, cited, plain(command));
        if (why) {
          run.find(`Set the Source of ${name} in ${file} to a module that offers its command.` +
            `\nThe Source is ${short(source, 60)}, and ${why}. The lines of checks.cjs commands ` +
            'list the command that each module offers.');
        }
      }
    }
    for (const kind of required.filter((one) => !seen.has(one))) {
      run.find(`Add the kind ${kind} to ## Commands of ${file}.` + (kind === 'full' ? '' :
        '\nWith no command, write none in Command and the reason in Source.'));
    }
    // shortcut: a push check has no checkout, so no file is compared there; replace it when
    // qory gives the push check the list of files.
    const files = [...tested.values()].some((rows) => rows.length > 1)
      ? checkoutFiles(run.context) : null;
    for (const [kind, rows] of files ? tested : []) {
      const both = sharedFile(rows.map((row) => row.globs), files);
      if (both) {
        run.find(`Change the Test files of the ${kind} rows in ${file} so that no file ` +
          `matches two rows.\n${brief(plainLine(both.path), 80)} matches the Test files of ` +
          `rows ${rowNumbers(both.at.map((place) => rows[place].number))}.`);
      }
    }
    return { given, seen };
  }

  // rowCells finds, in the row of kind name of ## Commands of file, a Test files cell, a Result
  // file, a Result format or a placeholder that the row does not take. A row with the Command
  // none has none in each of the three cells. A Result file is a path or none, and an empty
  // cell is neither. A row with a Result file has a Result format with a reader, and a row
  // with none has the Result format none. It returns the globs of Test files, or null.
  function rowCells(run, file, name, { command, tests, result, format }) {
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
    } else if (globs === undefined) {
      run.find(`Write the Test files of ${name} in ${file} as globs in backticks, or as ` +
        `none.\nAn example of a glob is \`**/*.test.ts\`. The cell is ` +
        `${brief(tests.trim(), 80)}.`);
    }
    if (result === '') {
      run.find(`Write a path or none in the Result file of ${name} in ${file}: the cell is ` +
        'empty.');
    } else if (off && result !== 'none') {
      run.find(`Write none in the Result file of ${name} in ${file}: the row has no command.`);
    } else if (result === 'none' && format !== 'none') {
      run.find(`Write none in the Result format of ${name} in ${file}: the row has no Result ` +
        'file.');
    } else if (result !== 'none' && !FORMATS.includes(format)) {
      run.find(`Set the Result format of ${name} in ${file} to a format that the harness ` +
        `reads.\nThe formats are ${FORMATS.join(', ')}. The harness has no reader for ` +
        `${brief(format || 'an empty cell', 40)}.`);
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
  // push has only the newest version of each type that the check reads, so there the approved
  // version is read only when it is the newest. The store that qory artifact pull fills has the
  // approved version of each input of the stage.
  // With accepted, it reads only a version that a person accepted, the one of acceptedNumber,
  // and never another: null when there is none, and exit 3 with the pull when the store lacks
  // that version, no pull returned it (context.pulled), or a version above it is linked to an
  // answer that the store cannot read. Two contexts read as without accepted, because neither
  // can tell which version a person accepted: end --offline reads the base of the run, and a
  // folder with no index.json its highest version folder. again is the step after the pull in
  // that line, "check" by default, or for a verb "run the verb".
  function approved(context, type, file, { accepted = false, again = 'check' } = {}) {
    if (!accepted || context.offline || !context.index) {
      const number = context.offline ? null : approvedNumber(context, type);
      const found = number === null ? null
        : path.join(context.store, type, 'main', `v${number}`, file);
      if (!found || !fs.existsSync(found)) return context.newest(type, file);
      return { number, text: readFile(found, `${type} version ${number}`).replace(/\r\n?/g, '\n') };
    }
    const { number, pull } = acceptedNumber(context, type);
    if (pull !== null) {
      throw new Missing(`Run \`qory artifact pull ${pull.command}\`, then ${again} again.`,
        [`Without it, the answer that ${type} version ${num(pull.version)} is linked to ` +
          'cannot be read.']);
    }
    if (number === null) return null;
    const found = path.join(context.store, type, 'main', `v${number}`, file);
    if (!context.has(type, 'main', number) || !context.listed(type, 'main', number, file) ||
      !fs.existsSync(found)) {
      throw new Missing(`Run \`qory artifact pull ${type} --version ${number}\`, then ${again} ` +
        'again.', [`The store lacks ${type} version ${num(number)}, the newest version that a ` +
        'person accepted.']);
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
  const liveLocks = (context) => versionsOf(context.index, 'acceptance-lock')
    .filter((one) => one.cancelled !== true && one.withdrawn !== true);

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
  // newest version of the questions, whose answer is later than since, a time in milliseconds,
  // and whose pick changes, withdraws or keeps that criterion. A question counts when its
  // `about` is the type acceptance-criteria and the name main, its `state` is answered, and its
  // `answer.at` parses as a time later than since. A question with an item counts for its item
  // when the pick is "Change AC-N" or "Withdraw AC-N", an option with a `proposal`, or an
  // answer with the member's own note; never "Make it met another way", which asks for a fix
  // and keeps the criterion as approved, nor another pick with no proposal and no note.
  // A question with no item and a pick of NEWER_OPTIONS counts for version, { entry, hashes }:
  // entry is the entry of index.json of the version, or null for the draft of a push, and
  // hashes its criterionHashes (newerCovers). With no version, it counts for none.
  // A record of a change that a member answered with its second option, the undo, counts for
  // its item in version only when version puts the approved words back (undoCovers).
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
      one.about.name === 'main' && timeOf(one.answer.at) > since);
    const covers = version === null ? [] : given.filter((one) => one.about.item === undefined &&
      NEWER_OPTIONS.includes(one.answer.option)).map((one) => newerCovers(context, one, version));
    const ids = new Set(given.filter((one) => typeof one.about.item === 'string' && picks(one))
      .map((one) => one.about.item));
    const undos = version === null ? [] : given.filter((one) => undoes(context, one))
      .map((one) => undoCovers(context, one, version));
    // back reports whether an undo counts for the criterion id: the one answer that lets a
    // removed criterion back (idHistory of lib/documents.cjs).
    const back = (id) => undos.some((cover) => cover(id));
    return { has: (id) => ids.has(id) || covers.some((cover) => cover(id)) || back(id), back };
  }

  // commentAsks reports whether the newest feedback has a fix point of the acceptance
  // criteria on the criterion id with what, `add` or `remove`, as its `criterion`: the
  // point of a person's comment that adds or removes that criterion (types/feedback.cjs).
  // A feedback that cannot be read has none.
  function commentAsks(context, what, id) {
    try {
      return lib.storedFeedback(context).points.some((point) => point.sort === 'fix' &&
        point.output === 'acceptance-criteria' && point.criterion === what &&
        point.item === id);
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
  // change: the writer of the lowest version of the questions that has a question with its
  // id. Qory Apiary stores a new decided question only from the run whose number is its
  // `decision.run`, and sets no known question to decided
  // (Apiary.Explore.Questions.check_run/3), and index.json has no number of a run. It
  // returns null when no version has the record or its writer is no run, and undefined when
  // the store lacks a version below the first that has it, as a push store does.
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

  // undoBase returns { number, own } for record, a record that undoes reports: own are the
  // numbers of the criteria versions that count and that the run of the record wrote with no
  // `decision`, which Qory Apiary links to the record alone
  // (Apiary.Explore.Questions.linked/1), and number that of the newest version that counts
  // below them, which has the words that a member approved. A version of that run with a
  // `decision` is a member's change, which triage-review pushed in an earlier session of
  // the run: the undo keeps it.
  // It returns null when the run wrote no criteria version, or none is below them: the run
  // then met the criterion another way, and the undo changes no criteria. It returns
  // undefined when recordRun cannot tell the run.
  function undoBase(context, record) {
    const run = recordRun(context, record);
    if (!run) return run;
    const versions = countedOf(context, 'acceptance-criteria');
    const own = versions.filter((one) => !byPerson(one) && isObject(one.writer) &&
      one.writer.run_id === run && typeof one.decision !== 'string')
      .map((one) => one.number);
    const below = versions.map((one) => one.number).filter((number) => number < Math.min(...own));
    return own.length && below.length ? { number: Math.max(...below), own } : null;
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
  // for a stored version only when the version links the answer, as newerCovers reads the
  // link, and for the draft of a push only while the approved version is not older than
  // the record: the criteria then changed after the record, by its run or by another. So
  // a push can count other words, or an undo of a record whose run wrote no criteria,
  // which a check refuses. There a removal counts only with a point of a person's comment
  // that adds the criterion, and a return only with one that removes it (commentAsks).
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
    if (returns && !commentAsks(context, 'remove', id)) return none;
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
    if (typeof option !== 'string') return false;
    if (TITLE.test(option)) return true;
    const options = Array.isArray(question.options) ? question.options.filter(isObject) : [];
    const picked = options.find((one) => one.title === option);
    return Boolean(picked) && typeof picked.proposal === 'string' && picked.proposal.trim() !== '';
  }

  // The second of a time, as the answer and the note of the answer have it.
  const secondOf = (at) => Math.floor(timeOf(at) / 1000);

  // newerCovers returns a function of an id: whether question, answered with one of
  // NEWER_OPTIONS, counts for that criterion of version, { entry, hashes }. It counts only for
  // the version that links the answer, a `decision` of an answer whose `decision_at` has the
  // second of the answer, and only with the criteria that the question named:
  // - "Use the newer criteria", for a linked version with the criteria of the newest version
  //   stored before the answer, which the question was about. The draft of a push gets nothing
  //   from it: the push of that version changes nothing.
  // - "Keep the approved criteria", for a linked version and for a draft, with the criteria of
  //   version <M> of "after the approved version <M>." in the context of the question.
  // A store that lacks the criteria that the answer compares, such as a push store, which has
  // the newest criteria version only, counts the ids that the **Why:** paragraph of the
  // context names, each as AC-N, in place of the compare. The check of points.json holds the
  // context to the version and the ids that the check of the question recorded
  // (lib/due-questions.cjs).
  // shortcut: with no file of version <M> and no lock that records its hashes, Keep counts the
  // named ids, so a push can count a change of a named criterion that a check would refuse;
  // replace it when a push store has the version that an answer names.
  function newerCovers(context, question, version) {
    const { entry, hashes } = version;
    const { option, at } = question.answer;
    const text = typeof question.context === 'string' ? question.context : '';
    const links = entry !== null && typeof entry.decision === 'string' &&
      ANSWER.test(entry.decision) && secondOf(entry.decision_at) === secondOf(at);
    const none = () => false;
    let compared = null;
    if (option === NEWER_OPTIONS[0]) {
      if (!links) return none;
      const before = countedOf(context, 'acceptance-criteria').filter((one) =>
        one.number < entry.number && timeOf(one.at) <= timeOf(at));
      if (!before.length) return none;
      compared = hashesOf(context, Math.max(...before.map((one) => one.number)));
    } else {
      if (entry !== null && !links) return none;
      const named = /after the approved version ([1-9][0-9]*)\./.exec(text);
      if (!named) return none;
      compared = hashesOf(context, Number(named[1]));
    }
    if (compared !== null) return sameHashes(compared, hashes) ? () => true : none;
    const why = text.split(/\n[ \t]*\n/).find((part) => part.trimStart().startsWith('**Why:**'));
    const ids = new Set([...(why || '').matchAll(/\bAC-([1-9][0-9]*)(?![0-9])/g)]
      .map((found) => `ac-${found[1]}`));
    return (id) => ids.has(id);
  }

  // sameHashes returns whether two objects of criterionHashes have the same criteria.
  const sameHashes = (a, b) => isObject(a) && isObject(b) &&
    Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every((id) => b[id] === a[id]);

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
  // ticked or answered (lib/criteria-limit.cjs): a stored version passed it, because a refused
  // push stores nothing. A version stored before the push check read stage.json, a person's
  // upload, and a version of a stage whose criteria are not locked, such as after a move back,
  // never ran it.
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
      command: pulls(`acceptance-lock --version ${last.number}`) };
    }
    const now = criteriaFile(context, version.number);
    if (now === null) {
      return { reason: `Version ${num(version.number)} is linked to an answer, and the store ` +
        `lacks criteria version ${num(version.number)}, so the check cannot bind it to a ` +
        'criterion.', command: null };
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
      command: pulls('questions') };
    }
    const answers = answered(context, last.time, { entry: version, hashes });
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
  // The lock check and criteriaTarget both call it, so a refused link is never a target.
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

  // lockBefore returns { last, since } of version: the newest of locks that is older than the
  // version ({ number, at, time, criteria, doc }, or null for none) and its time in
  // milliseconds, as linkProblem takes them. A lock time that does not parse is later than any.
  function lockBefore(context, locks, version) {
    const at = timeOf(version.at);
    const before = locks.filter((one) => !(timeOf(one.at) >= at));
    let last = null;
    if (before.length) {
      const top = before.reduce((a, b) => (b.number > a.number ? b : a));
      const doc = lockDoc(context, top.number);
      const criteria = doc && isObject(doc.criteria) ? doc.criteria.version : NaN;
      last = { number: top.number, at: top.at, time: timeOf(top.at), criteria, doc };
    }
    const since = last === null ? -Infinity : (Number.isNaN(last.time) ? Infinity : last.time);
    return { last, since };
  }

  // criteriaTarget returns the number of the criteria version that acceptance-lock,
  // build-plan, verification and walkthrough read: the approved version, or the newest version
  // that a person stored after it, or the newest version that is linked to a decision that
  // counts. It returns null with no index.json or no approved version. A run's version never
  // counts, nor a version that a cancelled run wrote, as in countedOf, nor a lock of a
  // cancelled run or a withdrawal.
  // A linked version counts when linkProblem passes it beside the newest lock that is older
  // than the version, so a lock that a version gets later does not take the version back, and
  // index.json is the only source of the times. With no lock older than the version, it counts
  // when its kind is known. A time that does not parse, in the version or the lock, counts for
  // nothing. A plan or a verification may read an older version than the run was fed, and a
  // check that asks a member then fails closed. An approval of a version that a cancelled run
  // wrote is no approval. Two criteria versions of one number in index.json exit 3 with the
  // line of pullAgain for words, because a number then matches two versions.
  // A version that is linked to an answer also counts when the newest lock locks it: that
  // lock passed the question rule when it was pushed, and a push store has the newest lock
  // only, not the lock before the version that the rule compares.
  function criteriaTarget(context, words) {
    const found = criteriaCounted(context, words);
    return found === null ? null
      : Math.max(found.approved, ...found.versions.map((one) => one.number));
  }

  // criteriaCounted returns { approved, versions, locks } of the criteria, as criteriaTarget
  // counts them, or null with no approved version: approved is the number of the approved
  // version, versions the entries of index.json that a person stored or whose link passed, and
  // locks those of liveLocks. It is the one reader of a link: criteriaTarget takes the highest
  // number, and acceptedNumber the `decision` of each version whose link passed.
  function criteriaCounted(context, words) {
    const versions = versionsOf(context.index, 'acceptance-criteria');
    if (new Set(versions.map((one) => one.number)).size !== versions.length) {
      throw pullAgain(words);
    }
    const approvedVersion = approvedNumber(context, 'acceptance-criteria');
    if (approvedVersion === null) return null;
    const locks = liveLocks(context);
    // lockedByNewest returns the criteria version that the newest lock locks, or null when
    // there is no lock, the store lacks it, or acceptance-lock is withdrawn: a withdrawn lock
    // type is no lock that locks it, and the question rule decides alone.
    const lockedByNewest = () => {
      if (!locks.length || context.withdrawn('acceptance-lock')) return null;
      const doc = lockDoc(context, locks.reduce((a, b) => (b.number > a.number ? b : a)).number);
      return doc !== null && isObject(doc.criteria) ? doc.criteria.version : null;
    };
    const opens = (version) => {
      if (Number.isNaN(timeOf(version.at))) return false;
      const { last, since } = lockBefore(context, locks, version);
      if (ANSWER.test(version.decision) && lockedByNewest() === version.number) return true;
      return linkProblem(context, version, last, since) === null;
    };
    const counted = countedOf(context, 'acceptance-criteria')
      .filter((one) => byPerson(one) || (linked(one) && opens(one)));
    return { approved: approvedVersion, versions: counted, locks };
  }

  // acceptedNumber returns { number, pull } of type, a type whose versions follow the
  // criteria, such as the demo scenarios. number is the newest version that a person accepted,
  // or null for none: the approved version, or a newer version that counts and whose
  // `decision` is the `decision` of a criteria version above the approved one that no person
  // stored and whose link passed in criteriaCounted. A link to any other note counts for
  // nothing, and so does a version that a person stored and no gate approved. A criteria
  // version at or below the approved one passes no link on, as criteriaReads lists no read
  // for it. pull is null, or { version, command } when a version above number has the
  // `decision` of such a criteria version whose link did not pass because the store lacks
  // what the question rule reads: command is the pull of bound, or outside a push the pull of
  // the criteria version when the store lacks its file, for which bound gives no pull.
  function acceptedNumber(context, type) {
    const base = approvedNumber(context, type);
    const criteria = criteriaCounted(context, `the ${type.replace(/-/g, ' ')}`);
    const above = (one) => one.number > criteria.approved && !byPerson(one);
    const passed = new Set((criteria ? criteria.versions : []).filter(above)
      .map((one) => one.decision));
    const newer = countedOf(context, type).filter((one) => linked(one) && !byPerson(one) &&
      one.number > (base ?? 0));
    const number = Math.max(base ?? 0, ...newer.filter((one) => passed.has(one.decision))
      .map((one) => one.number)) || null;
    let pull = null;
    for (const one of newer.filter((each) => each.number > (number ?? 0))) {
      const entry = criteria === null ? null : countedOf(context, 'acceptance-criteria')
        .find((each) => each.decision === one.decision && linked(each) && above(each) &&
          ANSWER.test(each.decision) && !Number.isNaN(timeOf(each.at)));
      const lacks = entry
        ? bound(context, entry, lockBefore(context, criteria.locks, entry).last) : null;
      const command = lacks === null ? null : (lacks.command ?? (context.mode !== 'push' &&
        criteriaFile(context, entry.number) === null
        ? `acceptance-criteria --version ${entry.number}` : null));
      if (command !== null) pull = { version: one.number, command };
    }
    return { number, pull };
  }

  // criteriaReads returns { questions, locks, criteria }: what criteriaTarget reads of the store
  // besides index.json. Only a version above the approved one, which a note links to an answer,
  // that no person wrote and whose time parses, can change its result by a read: the others
  // read none. A version that no lock is older than counts with no read (bound returns null).
  // For any other, locks lists the lock that lockBefore picks and the newest lock, which
  // lockedByNewest reads, criteria lists the version, whose file the question rule reads, and
  // questions is the number of the newest version of the questions that counts in index.json,
  // as newest reads it, or null.
  // shortcut: the questions, and the criteria version unless it is the target, are listed also
  // when a free-text note makes bound return before it reads them, so those pulls are needless;
  // replace it when criteriaReads repeats that test of bound.
  // A run pulls each of them, by number, before it calls criteriaTarget.
  function criteriaReads(context) {
    const found = { questions: null, locks: new Set(), criteria: new Set() };
    const approvedVersion = approvedNumber(context, 'acceptance-criteria');
    if (approvedVersion === null) return { questions: null, locks: [], criteria: [] };
    const locks = liveLocks(context);
    for (const one of countedOf(context, 'acceptance-criteria')) {
      if (one.number <= approvedVersion || byPerson(one) || !linked(one) ||
        !ANSWER.test(one.decision) || Number.isNaN(timeOf(one.at))) continue;
      const { last } = lockBefore(context, locks, one);
      if (last === null) continue;
      if (locks.length && !context.withdrawn('acceptance-lock')) {
        found.locks.add(locks.reduce((a, b) => (b.number > a.number ? b : a)).number);
      }
      found.locks.add(last.number);
      found.criteria.add(one.number);
      found.questions = context.counted('questions');
    }
    return { questions: found.questions, locks: [...found.locks], criteria: [...found.criteria] };
  }

  // criteriaFile returns the path of acceptance-criteria.json of criteria version number in
  // the store, or null when the store has no such file, no pull returned it (context.pulled),
  // or the entry of the version in index.json does not list the file.
  function criteriaFile(context, number) {
    return storedFile(context, 'acceptance-criteria', number, 'acceptance-criteria.json');
  }

  // storedFile returns the path of the file name of version number of the main artifact of
  // type in the store, or null, as criteriaFile reads it.
  function storedFile(context, type, number, name) {
    if (context.has && (!context.has(type, 'main', number) ||
      !context.listed(type, 'main', number, name))) return null;
    const file = path.join(context.store, type, 'main', `v${number}`, name);
    return fs.existsSync(file) ? file : null;
  }

  // newestCriteria returns the number of the newest criteria version in index.json that no
  // cancelled run wrote, the one version that qory mounts for a push once its push folder
  // holds the newest version that counts, or null when index.json lists none.
  // A check reads the number from index.json, not from the folders of the store, so that a
  // check and a push agree. In end --offline, it is the newest version of the base, as
  // Context.newest reads it.
  function newestCriteria(context) {
    if (context.offline) {
      return context.base ? context.base.get('acceptance-criteria/main') ?? null : null;
    }
    const numbers = countedOf(context, 'acceptance-criteria').map((one) => one.number);
    return numbers.length ? Math.max(...numbers) : null;
  }

  // askAbove returns the line when index.json lists criteria version newest above target:
  // the push gets that version in place of the target, so a check gets the line too. No
  // person stored newest, because the target is the newest version that a person stored, or
  // the approved version above it. Only a member's answer settles it, so the first line asks
  // the run for a question, and the next line lists the criteria that newest changes, removes
  // or adds after target (newerIds), which the question names. A check whose store lacks what
  // that line reads gets the line to pull it in place of the question. A push has no ids: its
  // store has only the newest criteria version, it cannot pull, and the run asks after the
  // check, which comes before each push. step is the action after a pull, such as "lock that
  // version". With asks false, in the checks of Verify, the first line sends the work item
  // back to Build, and the next line has the reason: Verify has no run that pushes the version
  // that an answer picks.
  const BACK = 'Send the work item back to Build.';
  function askAbove(context, step, target, newest, detail = '', asks = true) {
    const why = target === approvedNumber(context, 'acceptance-criteria')
      ? `the approved version ${num(target)}` : `version ${num(target)}, which a member wrote`;
    const entry = versionsOf(context.index, 'acceptance-criteria')
      .find((one) => one.number === newest);
    const byRun = Boolean(entry) && isObject(entry.writer) && entry.writer.kind === 'run';
    const again = context.offline ? 'end' : 'check';
    let because = detail;
    let pull = null;
    if (entry && !byPerson(entry) && linked(entry)) {
      // A linked version that no lock opens for gets the reason of linkProblem against the
      // lock before the version, as criteriaTarget compares it, which is not the newest lock
      // when a later lock exists. A store that lacks a lock or the questions gets the pull of
      // that lock, or of the questions, as its first line.
      const locks = liveLocks(context);
      const before = Number.isNaN(timeOf(entry.at)) ? null : lockBefore(context, locks, entry);
      const problem = before === null ? null
        : linkProblem(context, entry, before.last, before.since);
      because = because || problem || '';
      const lacks = ANSWER.test(entry.decision) && before !== null
        ? bound(context, entry, before.last) : null;
      if (lacks !== null && lacks.command !== null && lacks.reason === problem) {
        because = lacks.reason;
        pull = `Run \`qory artifact pull ${lacks.command}\`, then ${again} again.`;
      }
    }
    const reason = because.replace(/\.$/, '') || (byRun
      ? `the run stored version ${num(newest)} after ${why}`
      : `no member wrote the newer criteria version ${num(newest)}`);
    if (!asks) {
      return pull === null ? `${BACK}\n${reason[0].toUpperCase()}${reason.slice(1)}.`
        : `${pull}\nThen ${step}: ${reason}.`;
    }
    const ids = pull === null && context.mode !== 'push'
      ? newerIds(context, target, newest) : null;
    if (pull === null && ids === null && context.mode !== 'push') {
      const lacking = criteriaFile(context, newest) === null ? newest : target;
      pull = `Run \`qory artifact pull acceptance-criteria --version ${lacking}\`, then ` +
        `${again} again.`;
    }
    if (pull !== null) return `${pull}\nThen ${step}: ${reason}.`;
    return [`Ask a question about the newer criteria, changed after version ${num(target)}.`,
      ...(ids === null ? [] : [`Changed: ${ids.length ? ids.join(', ') : 'none'}.`]),
      `${reason[0].toUpperCase()}${reason.slice(1)}.`].join('\n');
  }

  // newerIds returns the ids of the criteria that criteria version newest changes, removes or
  // adds after version target, in the order of their numbers, or null when the store lacks
  // what it compares: the file of newest, and the file of target or the hash of each criterion
  // that the newest lock records when it locks target, as a push store has only the newest
  // criteria version.
  function newerIds(context, target, newest) {
    const hashesAt = (number) => {
      const file = criteriaFile(context, number);
      return file === null ? null : criterionHashes(readFile(file,
        `acceptance-criteria version ${number}`).replace(/\r\n?/g, '\n'));
    };
    const after = hashesAt(newest);
    let before = hashesAt(target);
    if (before === null) {
      const locks = liveLocks(context);
      const doc = locks.length
        ? lockDoc(context, locks.reduce((a, b) => (b.number > a.number ? b : a)).number) : null;
      const recorded = doc && isObject(doc.criteria) && doc.criteria.version === target
        ? doc.criteria[CRITERIA_HASHES] : null;
      before = isObject(recorded) && Object.keys(recorded).length ? recorded : null;
    }
    if (before === null || after === null) return null;
    const ids = new Set([...changedIds(before, after),
      ...Object.keys(after).filter((id) => !Object.hasOwn(before, id))]);
    const order = (id) => Number((/[0-9]+$/.exec(id) || [])[0]);
    return [...ids].sort((a, b) => order(a) - order(b));
  }

  // noCriteria returns the line of a push of what, such as "the build plan", whose store has
  // no file of the target.
  const noCriteria = (what) => `Store the acceptance criteria before you push ${what}.\nThe ` +
    'push check found no version of them.';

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
      run.find(context.mode === 'push' ? noCriteria(what) : pullCriteria(target));
      return null;
    }
    return { number: target, text: readFile(file, `acceptance-criteria version ${target}`)
      .replace(/\r\n?/g, '\n') };
  }

  // criteriaStop returns the target of criteriaTarget, or null after one finding. With no
  // index.json, or two criteria versions of one number, the check exits 3 with the line of
  // pullAgain. With no approved version, the finding is to write the type after a person
  // approves the criteria. When index.json lists a newer version than the target, the push
  // gets that version in place of the target, and a check and a push both get the line of
  // askAbove.
  function criteriaStop(run, what) {
    const { context } = run;
    run.did('criteria');
    // The check of the build plan records the question that its line asks for, and else none
    // (lib/due-questions.cjs).
    const plan = what === 'the build plan';
    if (plan) due.record(context, 'build-plan', []);
    if (!context.index) throw pullAgain(what);
    const target = criteriaTarget(context, what);
    if (target === null) {
      run.find(context.withdrawn('acceptance-criteria')
        ? `Write ${what} after a member approves the acceptance criteria again.\nThey are ` +
          'withdrawn.'
        : `Write ${what} after a person approves the acceptance criteria.`);
      return null;
    }
    const newest = newestCriteria(context);
    if (newest !== null && newest > target) {
      const line = askAbove(context, `push ${what} again`, target, newest, '', plan);
      run.find(line);
      if (plan) due.record(context, 'build-plan', due.fromFindings([line]));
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

  // launchCriteria returns { number, text } of the acceptance criteria that qory compares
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
  // version counts. That version must be the one that the lock locks. It returns null outside
  // a run, with no inputs.json in the home, and for a run with no launch snapshot, whose
  // qory.start_artifacts is "" or missing. Anything else that it cannot read, or two versions
  // that differ, throws Missing for verb.
  function launchCriteria(io, verb) {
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
    if (!session || !session.folder) {
      throw unknown('inputs.json has no qory.step_results, the results of the lock that qory ran');
    }
    const source = require('./second-run.cjs')(lib).sourceOf(session.folder, 'acceptance-lock',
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
    const number = isObject(lock) && isObject(lock.criteria) ? lock.criteria.version : null;
    if (!Number.isInteger(number) || number < 1) {
      throw new Missing(`Report to a member: ${ran}, which qory ran, names no criteria ` +
        'version.', ['Its criteria.version is no whole number from 1.']);
    }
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
    if (version.number !== number) {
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
    return { number: version.number, text: readFile(text,
      `acceptance-criteria version ${version.number} of the launch snapshot`)
      .replace(/\r\n?/g, '\n') };
  }

  // criteriaVersion returns { number, live } of the criteria that a verification is judged
  // against, or null after one finding: in a check, and in matrix, the version of
  // launchCriteria for io and verb, as qory reads it, after the findings of criteriaStop;
  // without a launch snapshot, or in a push, whose container has none, the version that
  // criteriaText reads. With need, a run with no launch snapshot throws Missing for verb.
  // criteriaTarget is above the snapshot's version when a person stored a newer version that
  // no gate approved, when a linked version passes the link rule here and the snapshot's
  // approval is older, as for one stored after the launch, and when the approval in
  // index.json moved after the launch. It is below it when the one artifact of the criteria
  // has a name other than main, or a cancelled run wrote the approved version: qory takes
  // both, and approvedNumber takes neither. The rows and criteria_version follow the
  // snapshot; criteriaStop still sends the work item back to Build for a newer version that
  // criteriaTarget does not count.
  function criteriaVersion(run, what, io, verb, need = false) {
    const { context } = run;
    const launched = context.mode === 'check' && !context.offline
      ? launchCriteria(io, verb) : null;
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
    COMMIT, MATRIX_RECORD, SCENARIO_JSON, brief, short, shown, full, commandsTable, jsonFile,
    newestNamed, scenarioFile, sectionTitles,
    inOrder, sectionTable, commitLine, verifiedCommit, approvedNumber, approved, num, byPerson,
    versionsOf, countedOf, timeOf, linked, criterionHash, criterionHashes, CRITERIA_HASHES,
    hashOf, hashesOf, changedIds, criteriaAnswered: answered, undoes, undoBase, quotedIds,
    NEWER_OPTIONS,
    liveLocks,
    pullAgain, criteriaTarget, criteriaReads, criteriaFile, acceptedNumber,
    newestCriteria, askAbove, noCriteria, linkProblem, lockDoc,
    pullCriteria, criterionList, criterionWords, wrongWords, wrongQuotes, liveIn, criteriaDiff,
    liveCriteria, criteriaVersion, launchCriteria,
  };
};
