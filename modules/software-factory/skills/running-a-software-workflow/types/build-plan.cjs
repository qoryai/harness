// The check of the type build-plan: build-plan.md, with the sections Summary, Deliverables and
// Commands, checked against the criteria version that criteriaTarget of lib/build.cjs returns.
// A plan with a serve row has the line "App address: <url>" in Summary (lib/plan.cjs). A plan of
// implement-plan keeps the version before it, and may only add to it (keptPlan).
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const changeRecord = require('../lib/change-record.cjs');
const { readQory, isMap, kindOf } = require('../lib/repository-settings.cjs');

// PLAN_WRITER is the workflow of this module that writes the build plan. PLAN_CHANGER is the
// workflow that adds to it, when a step needs a path or a row that the plan lacks: its plan
// keeps the version before it. No other session may push one. A plugin of the software
// factory that replaces the plan writer replaces it here.
const PLAN_WRITER = 'plan-implementation';
const PLAN_CHANGER = 'implement-plan';
// The fix line of the other checks of --inputs, for inputs that the check cannot read.
const INPUTS_FIX = 'Give --inputs the inputs.json that qory wrote for the run.';

module.exports = (lib) => {
  const {
    Missing, appAddress, brief, checkCell, checkoutFiles, commandsTable, counted, criteriaTarget,
    criterionList, filesCell, folderWords, full, headingLevel, inOrder, isObject, isPath,
    lastingFolders, lines, liveCriteria, liveLocks, markdownText, MAX_DELIVERABLES, memberLimit,
    oneFolder, parseJson, plural, sectionRows, scenarios, sectionTable, sectionTitles, sections,
    sentences, short, shown, wrongWords,
  } = lib;

  const FILE = 'build-plan.md';
  const WORDS = 'the build plan';
  const SECTIONS = ['Summary', 'Deliverables', 'Commands'];
  // The heading of the commands of a folder of the run other than the working folder, after
  // the sections of SECTIONS, with the name of the folder: one per folder that a row has.
  const FOLDER_TITLE = /^Commands in ([a-z0-9]+(?:-[a-z0-9]+)*)$/;
  const DELIVERABLE_COLUMNS = ['Id', 'Change', 'Criteria', 'Files', 'Check'];
  const KINDS = ['targeted', 'lint', 'types', 'build', 'full', 'serve'];
  // The kinds that each plan has: the session runs them after each agent. serve is needed
  // only for a criterion planned as Demo.
  const REQUIRED = KINDS.filter((kind) => kind !== 'serve');

  const plainCell = (cell) => cell.replace(/`/g, '').trim();

  // The check of a criterion planned as Demo: the id of its scenario.
  const isScenario = (cell) => /^scenario-[1-9][0-9]?$/.test(cell);

  // idOf returns the id of a deliverable or a criterion as the first line of a finding shows
  // it: up to 16 characters, else its start and its end. An id may have any number of digits.
  const idOf = (id) => brief(id, 16);
  // whole returns a later line with id when idOf shortens it, else nothing.
  const whole = (id) => (idOf(id) === id ? '' : `\nThe whole id is ${id}.`);
  // nameOf returns the name of a deliverable in a finding: its id of the form d-<N>, else
  // its place, which a finding on its id already has. A long id is shortened, with the whole
  // id in more.
  const nameOf = (id, place) => (/^d-[1-9][0-9]*$/.test(id)
    ? { name: idOf(id), more: whole(id) } : { name: `deliverable ${place + 1}`, more: '' });

  // runFolders returns { folders, names } of the inputs of the check. folders is
  // lastingFolders: the folder of each name that a row may have, or null outside a run, or with
  // inputs that cannot be read, whose finding writer makes. names is false in a run with one
  // folder (oneFolder), where a path has no name, so that a name before it breaks the form.
  function runFolders(run) {
    const { context } = run;
    if (!context.inputs) return { folders: null, names: true };
    const got = readQory(context.workingFolder || process.cwd(), context.inputs, context.env);
    return got.problem ? { folders: null, names: true }
      : { folders: lastingFolders(got.qory), names: !oneFolder(got.qory) };
  }

  // deliverables returns the rows of the table of part, or null after a finding. Each row has
  // folder, '.' or the name before its paths, check, its Check without that name, and place,
  // the folder of its checkout below the working folder, or null when the run lacks it.
  // folders and names are what runFolders returns. A name that folders lacks is a finding, but
  // for a row that the ledger lists as built: the run of a later change request may lack its
  // folder, and the row stays as it is. So a built row reads a name before its paths also in a
  // run with one folder; the ledger is read only for a row with such a name.
  function deliverables(run, part, folders, names) {
    const found = sectionTable(run, FILE, part, DELIVERABLE_COLUMNS);
    if (!found) return null;
    run.did('deliverables');
    let built = null;
    const named = (id, files, check) => names ||
      ((checkCell(plainCell(check), true).folder !== '.' ||
        filesCell(files, true).folders.some((one) => one !== '.')) &&
        (built = built || builtIds(run)).has(id));
    const rows = found.rows.map(([id = '', change = '', criteria = '', files = '', check = '']) => {
      const own = named(plainCell(id), files, check);
      const cell = checkCell(plainCell(check), own);
      const listed = filesCell(files, own);
      return { id: plainCell(id), change, criteria: criterionList(criteria), files, names: own,
        check: cell.check, checkFolder: cell.folder,
        folder: listed.paths.length ? listed.folder : cell.folder,
        cells: [id, change, criteria, files, check].map((cell) => cell.trim()) };
    });
    if (rows.length > MAX_DELIVERABLES) {
      // A plan over 7 deliverables ends the session with escalate, unless the newest
      // answer of a member on the work item allows its number.
      const { limit, why } = memberLimit(run.context);
      if (rows.length > limit) {
        run.find(`Plan at most ${limit} separate changes, or ask a member whether to build ` +
          `all ${rows.length}: the plan has ${rows.length}, and no member's answer allows more ` +
          `than ${limit}.${why ? `\nThe notes of the work item could not be read: ${why}.` : ''}`);
      }
    }
    const seen = new Set();
    rows.forEach((row, place) => {
      if (!/^d-[1-9][0-9]*$/.test(row.id)) {
        run.find(`Write the id of deliverable ${place + 1} in ${FILE} as d-<N>.\nThe id is ` +
          `${short(row.id, 80)}.`);
      } else if (seen.has(row.id)) {
        run.find(`Give each deliverable of ${FILE} a different id.\n${row.id} is there twice.`);
      }
      seen.add(row.id);
      // The write scope of the deliverable, which scope and freeze read.
      const files = filesCell(row.files, row.names);
      const both = [...new Set([...files.folders, ...(isPath(row.check) ? [row.checkFolder]
        : [])])];
      row.folders = both;
      row.place = row.folder === '.' ? '.' : folders && folders.get(row.folder) || null;
      if (both.length > 1) {
        const { name, more } = nameOf(row.id, place);
        run.find(`Put the Files and Check of ${name} of ${FILE} in one folder, or split the ` +
          `row.\nIts paths are in ${both.slice(0, -1).map(folderWords).join(', ')} and ` +
          `${folderWords(both.at(-1))}. Write a path of another folder as <name>: <path>.${more}`);
      } else if (files.problem) {
        const { name, more } = nameOf(row.id, place);
        const problem = `${files.problem[0].toUpperCase()}${files.problem.slice(1)}`;
        run.find(`Write the Files of ${name} in ${FILE} as paths below the top of the ` +
          `checkout.\nSeparate the paths by commas, and end a folder with /.\n${problem}.` +
          more);
      } else if (row.folder !== '.' && folders && !row.place &&
        !(built = built || builtIds(run)).has(row.id)) {
        const { name, more } = nameOf(row.id, place);
        row.wrong = true;
        const names = [...folders.keys()];
        run.find(`Write the paths of ${name} of ${FILE} in a folder of the run, or with no ` +
          `name.\n${shown(row.folder, 56)} is no folder of a change request that every run of ` +
          `the work item has. ${names.length ? `The folders are ${names.slice(0, -1).join(', ')}` +
          `${names.length > 1 ? ' and ' : ''}${names.at(-1)}.` : 'The run has none.'}${more}`);
      }
    });
    return rows;
  }

  // checkKind returns the kind of check of a criterion: Tests, Demo, or its check in quotes.
  // A scenario may show criteria of several Demo titles.
  const checkKind = (criterion) => (criterion.check === 'Tests' ? 'Tests'
    : criterion.check.startsWith('Demo: ') ? 'Demo' : short(criterion.check));

  // criteria checks the Criteria and Check cells against live, the criteria that liveCriteria
  // reads. A row lists criteria of one kind of check, as its Check has one value.
  function criteria(run, rows, live) {
    const byId = new Map(live.map((criterion) => [criterion.id, criterion]));
    rows.forEach((row, place) => {
      const { name, more } = nameOf(row.id, place);
      const bad = row.criteria.find((entry) => !entry.form);
      if (bad) {
        run.find(`Quote each criterion in ${name} of ${FILE} as AC-<N>, "<first sentence>".\n` +
          `Put "; " between two criteria. The cell has ${short(bad.text, 80)}.${more}`);
      }
      for (const entry of row.criteria) {
        const criterion = byId.get(entry.id);
        if (!criterion) {
          // Only a value of the form of an id is shown upper case, such as AC-9; TBD stays.
          const value = /^[a-z]+-[0-9]+$/.test(entry.id) ? entry.id.toUpperCase() : entry.id;
          run.find(`Remove ${shown(value, 40)} from ${name} of ${FILE}.\nThe acceptance ` +
            `criteria have no such criterion that is not removed.${full(value, 40)}${more}`);
        } else if (entry.form) {
          const wrong = wrongWords(entry.quoted, criterion, `${name} of ${FILE}`);
          if (wrong) run.find(wrong + more);
        }
      }
      // The kinds of check of the criteria of the row, each with its first criterion.
      const kinds = new Map();
      for (const criterion of row.criteria.map((entry) => byId.get(entry.id)).filter(Boolean)) {
        if (!kinds.has(checkKind(criterion))) kinds.set(checkKind(criterion), criterion);
      }
      if (kinds.size > 1) {
        const planned = [...kinds].map(([kind, one]) => `${one.id.toUpperCase()} as ${kind}`);
        run.find(`Split ${name} of ${FILE} into one deliverable per check of its criteria.\n` +
          `Its Check has one value, and it plans ${planned.slice(0, -1).join(', ')} and ` +
          `${planned.at(-1)}.${more}`);
      }
    });
    for (const criterion of live) {
      const id = criterion.id.toUpperCase();
      const listed = rows.filter((row) => row.criteria.some((entry) => entry.id === criterion.id));
      if (!listed.length) {
        run.find(`Add ${idOf(id)} to the Criteria of a deliverable of ${FILE}.\nNo row lists ` +
          `${id}.`);
      } else if (criterion.check === 'Tests' && !listed.some((row) => isPath(row.check))) {
        run.find(`Give a deliverable of ${idOf(id)} in ${FILE} the path of its acceptance check ` +
          `in Check.\nThe criterion is planned as Tests.${whole(id)}`);
      } else if (criterion.check.startsWith('Demo: ') &&
        !listed.some((row) => isScenario(row.check))) {
        run.find(`Give a deliverable of ${idOf(id)} in ${FILE} the id of its scenario in ` +
          `Check.\nThe criterion is planned as Demo. An example of a scenario id is scenario-1.` +
          whole(id));
      }
    }
  }

  // shownBy finds a row of own, the rows that written returns, whose Check is a scenario id
  // and that lists a criterion planned as Demo that the scenario does not show, as
  // planning-builds asks for the scenario of a Demo criterion. The scenario that shows a
  // criterion lists its id on its Shows: line, else has the title that the criterion plans, in
  // the newest demo-scenarios. A criterion that no scenario shows gets its finding in the check
  // of demo-scenarios, and with no demo scenarios, as in a push, the check finds nothing. It
  // counts as a check of the criteria, so that the line of what the check read stays within
  // 200 characters.
  function shownBy(run, rows, own, live) {
    const newest = run.context.history('demo-scenarios', 'demo-scenarios.md');
    if (!newest) return;
    const open = scenarios(newest.text).filter((one) => one.id && !one.removed);
    const byId = new Map(live.map((criterion) => [criterion.id, criterion]));
    rows.forEach((row, place) => {
      if (!own.has(row) || !isScenario(row.check)) return;
      for (const entry of row.criteria) {
        const criterion = byId.get(entry.id);
        if (!criterion || !criterion.check.startsWith('Demo: ')) continue;
        const title = criterion.check.slice('Demo: '.length).trim();
        const shows = open.filter((one) => one.shows.includes(criterion.id));
        const found = shows.length ? shows : open.filter((one) => one.title === title);
        if (!found.length || found.some((one) => one.id === row.check)) continue;
        const { name, more } = nameOf(row.id, place);
        const id = criterion.id.toUpperCase();
        run.find(`Set the Check of ${name} in ${FILE} to ${brief(found[0].id, 12)}, which ` +
          `shows ${idOf(id)}.\n${row.check} does not show ${id}. Plan the criteria of two ` +
          `scenarios in two rows.${more}`);
        return;
      }
    });
  }

  // changedRows finds each row of the draft that differs from the row of the same id in the
  // newest build plan, or has no such row, and lists no criterion that the change mode lists as
  // changed, added or removed: with the record of `checks.cjs changes` in the working folder,
  // a plan changes only the rows that a changed criterion touches. A push has no such record,
  // so only a check of a session reads it. A changed deliverable has a new id, so a row with
  // no row of its id in the newest plan also counts the criteria of the rows of that plan that
  // the draft lacks: the row of d-4 that replaces d-3 after a criterion of d-3 was withdrawn
  // lists none of the changed criteria.
  // It returns the ids of the rows with such a finding.
  // shortcut: a row that lists a changed criterion may change in any cell, and a deliverable
  // that the planner removes is not found; replace it when a row of the plan has its reason.
  function changedRows(run, rows) {
    const { context } = run;
    const told = new Set();
    const record = context.mode === 'check' && !context.offline && context.workingFolder
      ? changeRecord.read(context.workingFolder) : null;
    if (record && record.mode === 'changes') {
      const locks = liveLocks(context).map((one) => one.number);
      const top = locks.length ? Math.max(...locks) : null;
      const target = criteriaTarget(context, 'the build plan');
      if (record.lock !== top || record.target !== target) {
        run.find('Run checks.cjs changes again: its record is out of date.\n' +
          `The record is from acceptance-lock version ${short(String(record.lock), 12)} and ` +
          `criteria version ${short(String(record.target), 12)}, and the check reads ` +
          `${top} and ${target}.`);
        return told;
      }
    }
    const ids = record && record.mode === 'changes'
      ? new Set(['changed', 'added', 'removed'].flatMap((key) => record[key])) : null;
    const newest = ids && context.newest('build-plan', FILE);
    if (!newest) return told;
    let before;
    try {
      before = sectionRows(newest.text, 'Deliverables', DELIVERABLE_COLUMNS);
    } catch {
      return told;
    }
    run.did('changed rows');
    const kept = new Set(rows.map((row) => row.id));
    const gone = before.filter((one) => !kept.has(plainCell(one.Id)))
      .flatMap((one) => criterionList(one.Criteria));
    rows.forEach((row, place) => {
      const old = before.find((one) => plainCell(one.Id) === row.id);
      const same = old &&
        DELIVERABLE_COLUMNS.every((name, at) => old[name].trim() === row.cells[at]);
      const listed = [...row.criteria, ...(old ? criterionList(old.Criteria) : gone)]
        .some((entry) => ids.has(entry.id));
      if (!same && !listed) {
        const { name, more } = nameOf(row.id, place);
        told.add(row.id);
        run.find(`${old ? 'Restore' : 'Remove'} ${name} of ${FILE}${old ? ' as the newest ' +
          'version has it' : ''}.\nNo criterion of it changed since the acceptance lock.` +
          more);
      }
    });
    return told;
  }

  // The cells of a deliverable that a new id must follow: Build builds each id once.
  const BUILT_CELLS = ['Change', 'Criteria', 'Files', 'Check'];

  // differ returns the names of the cells of BUILT_CELLS in which row of the draft differs
  // from old, a row of an earlier version. Cells compare as changedRows compares them, with
  // no space at either end.
  const differ = (old, row) => BUILT_CELLS.filter((name) =>
    old[name].trim() !== row.cells[DELIVERABLE_COLUMNS.indexOf(name)]);

  // earlier returns { number, rows } of the version that the draft follows: for a plan of
  // PLAN_CHANGER, the version before it, as keptPlan reads it, else the newest version. It
  // returns null with no such version, or with no table that sectionRows reads.
  function earlier(run, mode) {
    const found = mode === 'keep' ? run.context.history('build-plan', FILE)
      : run.context.newest('build-plan', FILE);
    if (!found) return null;
    try {
      return { number: found.number,
        rows: sectionRows(found.text, 'Deliverables', DELIVERABLE_COLUMNS) };
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      return null;
    }
  }

  // written returns the rows of the draft that the writer wrote or may change: a row with no
  // row of its id in before, what earlier returns, and, but in a plan of PLAN_CHANGER, a row
  // that differs from that row. A row that keeps its id and its cells was checked when it was
  // written, and a change to it would need a new id.
  const written = (rows, before, mode) => new Set(rows.filter((row) => {
    const old = before && before.rows.find((one) => plainCell(one.Id) === row.id);
    return !old || (mode !== 'keep' && differ(old, row).length > 0);
  }));

  // keptIds finds each row of the draft that has the id of a row of before, the newest build
  // plan, and differs from that row in a cell of BUILT_CELLS: Build builds each id once, so it
  // would not build the changed row. told has the ids that changedRows found, whose fix is to
  // restore the row. A plan of PLAN_CHANGER gets keptPlan in place of this check.
  function keptIds(run, rows, before, told) {
    if (!before) return;
    run.did('new ids');
    const numbers = before.rows.map((one) => /^d-([1-9][0-9]*)$/.exec(plainCell(one.Id)))
      .filter(Boolean).map((match) => Number(match[1]));
    const top = numbers.length ? `d-${Math.max(...numbers)}` : null;
    rows.forEach((row, place) => {
      const old = before.rows.find((one) => plainCell(one.Id) === row.id);
      const cells = old && !told.has(row.id) ? differ(old, row) : [];
      if (!cells.length) return;
      const { name, more } = nameOf(row.id, place);
      run.find(`Give ${name} of ${FILE} a new id${top ? ` above ${top}` : ''}: it differs from ` +
        `version ${before.number}.\nBuild builds each id once, so it would not build the ` +
        `changed row. Its ${cells.slice(0, -1).join(', ')}${cells.length > 1 ? ' and ' : ''}` +
        `${cells.at(-1)} ${cells.length > 1 ? 'differ' : 'differs'}.${more}`);
    });
  }

  // FURTHER is the folder of the working folder where qory run fetches each further
  // repository of a run, at the repository's path (running-a-software-workflow, "Further
  // repositories").
  const FURTHER = '.qory/repositories';

  // newFiles finds the files of the Files cells of the rows of own, the rows that written
  // returns, that do not exist and that the Change of their row does not create, as
  // planning-builds asks for a file that the change creates. A folder may be new, such as the
  // folder of the new helpers of a check, and the Check path of a row is the file that the check
  // writer creates. A file exists in the working folder, or in a further repository of
  // QORY_RUN_REPOSITORIES under FURTHER, with the path relative to that repository. Each file
  // that does not exist belongs to the first row that lists it: a later row that lists it needs
  // no words for it. A Change creates one file for each time it has the words "new file", and
  // any number with "new files", as the Change names no path. Only a check of a session in a
  // checkout has a working folder to read; with further repositories and no list of them, the
  // check finds nothing. A file of a row of another folder of the run exists in the place of
  // that row, and a row whose folder the run lacks gets no finding.
  function newFiles(run, rows, own) {
    const { context } = run;
    if (context.mode !== 'check' || context.offline || !context.workingFolder ||
      !checkoutFiles(context)) return;
    const top = context.workingFolder;
    const listed = String((context.env || {}).QORY_RUN_REPOSITORIES || '').split(',')
      .map((one) => one.trim()).filter(Boolean).slice(1);
    if (!listed.length && fs.existsSync(path.join(top, FURTHER))) return;
    const working = [top, ...listed.map((one) => path.join(top, FURTHER, one))];
    run.did('new files');
    const seen = new Set();
    rows.forEach((row, place) => {
      if (!row.place) return;
      const folders = row.place === '.' ? working : [path.join(top, row.place)];
      // key keeps a path of one folder apart from the same path of another.
      const key = (one) => `${row.folder}\0${one}`;
      const missing = [...new Set(filesCell(row.files).paths)].filter((one) =>
        !one.endsWith('/') && one !== row.check && !seen.has(key(one)) &&
        !folders.some((folder) => fs.existsSync(path.join(folder, one))));
      for (const one of filesCell(row.files).paths) seen.add(key(one));
      if (!own.has(row) || /\bnew files\b/i.test(row.change)) return;
      const created = (row.change.match(/\bnew file\b/gi) || []).length;
      if (missing.length <= created) return;
      const { name, more } = nameOf(row.id, place);
      const others = missing.length > 1 ? ` and ${plural(missing.length - 1, 'other file')}` : '';
      const words = created ? `has the words "new file" ${created === 1 ? 'once'
        : `${created} times`}` : 'has no words "new file"';
      run.find(`Write "${created ? 'new files' : 'new file'}" in the Change of ${name} of ` +
        `${FILE}, or fix its Files.\n${short(missing[0], 80)}${others} of its Files ` +
        `${others ? 'do' : 'does'} not exist in the checkout, and the Change ${words}.` + more);
    });
  }

  // The words of a Change whose full stop ends a sentence only before a capital letter, as in
  // "the hours, the labels, etc. in the reply" or "from 8 a.m. to 8 p.m. on each day".
  const CHANGE_SENTENCES = { unlessCapital: new Set(['etc', 'a.m', 'p.m', 'vs', 'approx']) };
  // A text in quotes of a Change: in double quotes, or in single quotes that start a word and
  // end one, so that the apostrophe of "the member's reply" opens no text.
  const QUOTED = new RegExp('"[^"\\n]*"|\u201c[^\u201d\\n]*\u201d|(?<![\\p{L}\\p{N}])' +
    "(?:'[^'\\n]*'|\u2018[^\u2019\\n]*\u2019)(?![\\p{L}\\p{N}])", 'gu');

  // pathWord returns word with no backtick, quote or bracket around it, no mark that ends a
  // sentence after it, no 's after it and no line number, such as :4 or :4-9, after it.
  function pathWord(word) {
    let out = word.replace(/^[`"'([\u201c\u2018]+/, '');
    for (let before = ''; before !== out;) {
      before = out;
      out = out.replace(/[`"')\].,;:!?\u201d\u2019]+$/, '').replace(/['\u2019]s$/, '')
        .replace(/(?::[0-9]+(?:-[0-9]+)?)+$/, '');
    }
    return out;
  }

  // changeCells finds a Change of a row of own, the rows that written returns, that is not one
  // sentence, or that has an id of the plan or a path: a member reads it. A text in quotes,
  // as QUOTED reads it, counts as one word, so that a full stop in it ends no sentence. A path
  // counts as one
  // word, as pathWord reads it. A word is a path when a Files cell has it with a / or a ., when
  // it is the name of a file of a Files cell and has a ., and when it has a / and its last part
  // has an extension, a . with a letter after it. Whether the Change is in plain words stays
  // with the reviewer.
  function changeCells(run, rows, own) {
    const paths = new Set(rows.flatMap((row) => filesCell(row.files).paths)
      .flatMap((one) => [one, ...(one.endsWith('/') ? [] : [path.posix.basename(one)])])
      .filter((one) => /[./]/.test(one)));
    const isPathWord = (word) => paths.has(word) ||
      (word.includes('/') && /^[^/]*\.[\p{L}\p{N}]*\p{L}[\p{L}\p{N}]*$/u.test(
        word.slice(word.lastIndexOf('/') + 1)));
    rows.forEach((row, place) => {
      if (!own.has(row)) return;
      const { name, more } = nameOf(row.id, place);
      const count = sentences(row.change.replace(QUOTED, 'quote'), CHANGE_SENTENCES);
      if (count !== 1) {
        run.find(`Write the Change of ${name} in ${FILE} as one sentence: it has ${count}.` +
          more);
      }
      const id = /\b(?:d|ac|scenario)-[0-9]+\b/i.exec(row.change);
      const named = row.change.split(/\s+/).map(pathWord).find(isPathWord);
      if (id || named) {
        // The first line has at most 100 characters with a value of 28 and a name of 16.
        const value = id ? id[0] : named;
        run.find(`Remove ${id ? `the id ${brief(value, 28)}` : `the path ${shown(value, 28)}`} ` +
          `from the Change of ${name} in ${FILE}.\nA member reads the Change: say in words what ` +
          `changes, and write "new file" for a file that the change creates.${full(value, 28)}` +
          more);
      }
    });
  }

  // summaryCount checks one to three sentences in part, ## Summary, as summary of core counts
  // them, with no line App address: that line is the address of the app, which the preflight
  // reads. It counts as a check of the sections, so that the line of what the check read
  // stays within 200 characters.
  function summaryCount(run, part) {
    const end = part.lines.findIndex((line) => !line.fenced && headingLevel(line.text) > 0);
    const kept = (end < 0 ? part.lines : part.lines.slice(0, end))
      .filter((line) => line.fenced || !/^App address:/.test(line.text.trim()));
    const count = sentences(counted(kept.map((line) => line.text).join('\n'), false));
    if (count < 1 || count > 3) {
      run.find(`Write ## Summary of ${FILE} in 1 to 3 sentences: it has ${count}.\nThe line ` +
        'App address does not count.');
    }
  }

  // commands checks ## Commands as commandsTable of lib/build.cjs does, and adds the serve
  // kind for a criterion planned as Demo. It returns the kinds whose Command is not none.
  // A section ## Commands in <name> has the rows of ## Commands for the checkout of folder,
  // as commandsTable takes it.
  function commands(run, part, live, rows, folder = '.') {
    // The steps of the plan: a Source of the form "plan: d-<N>" cites one of them.
    // shortcut: the check reads only that d-<N> is a step; the reviewer judges that the step
    // creates the command; replace it with a check of the Files of the step when a plan
    // writes the suite in a file that Files can name.
    const steps = new Set((rows || []).map((row) => row.id));
    const found = commandsTable(run, part, { file: FILE, kinds: KINDS, required: REQUIRED, steps,
      folder, noSuite: `Write a command for full in ## ${part.title} of ${FILE}.\nIf the ` +
        'repository has no full test suite, add a step that creates one, and write its command ' +
        'in the row.' });
    if (!found || part.title !== 'Commands') return found && found.given;
    if (live.some((criterion) => criterion.check.startsWith('Demo: ')) &&
      !found.seen.has('serve')) {
      run.find(`Add the kind serve to ## Commands of ${FILE}.\nA criterion is planned as Demo.`);
    }
    return found.given;
  }

  // folderCommands checks parts, the sections ## Commands in <name>, against rows, the rows
  // that deliverables returns, or null: each folder other than the working folder of a row has
  // a section, and each section is of such a folder. A row with a name that the run lacks, and
  // that is not built, has its finding in deliverables. A section of a folder that the run
  // lacks, of a built row, reads no checkout.
  function folderCommands(run, parts, live, rows, folders) {
    const byFolder = new Map();
    for (const row of rows || []) {
      if (row.folder !== '.' && !row.wrong && !byFolder.has(row.folder)) {
        byFolder.set(row.folder, row);
      }
    }
    const titled = new Map(parts.map((part) => [FOLDER_TITLE.exec(part.title)[1], part]));
    for (const [folder, row] of rows ? byFolder : []) {
      if (titled.has(folder)) continue;
      run.find(`Add ## Commands in ${brief(folder, 56)} to ${FILE}.\n${idOf(row.id)} has ` +
        'files in that folder, and the run checks each folder with the commands of its section.' +
        whole(row.id));
    }
    for (const [folder, part] of titled) {
      if (rows && !rows.some((row) => row.folders.includes(folder))) {
        run.find(`Remove ## Commands in ${brief(folder, 56)} from ${FILE}.\nNo deliverable ` +
          'has files in that folder.');
        continue;
      }
      const place = folders ? folders.get(folder) || null : null;
      commands(run, part, live, rows, place);
    }
  }

  // address finds, in a plan with a serve command, no line "App address: <url>" in ## Summary,
  // one whose value is no http or https URL, or one whose host breaks the host rule of
  // lib/plan.cjs: the preflight opens the app at that address.
  function address(run, part) {
    run.did('app address');
    const { value, url, badHost } = appAddress(part.lines);
    if (value === null) {
      run.find(`Add the line "App address: <url>" to ## Summary of ${FILE}.\nThe preflight ` +
        'opens the app there. Write an http address in backticks: `http://localhost:3000/`.');
    } else if (badHost) {
      run.find(`Set the App address host in ## Summary of ${FILE} to letters, digits, . and -.` +
        '\nThe host starts and ends with a letter or digit and has no .., or is an IPv6 ' +
        `address in brackets. The value is ${short(value, 80)}.`);
    } else if (!url) {
      run.find(`Set the App address in ## Summary of ${FILE} to an http or https URL.\nThe ` +
        `value is ${short(value, 80)}.`);
    }
  }

  // writer returns how a check with --inputs lets the plan change: 'stop' after the finding of
  // a push of a workflow other than PLAN_WRITER and PLAN_CHANGER, 'keep' for a plan of
  // PLAN_CHANGER, which keptPlan compares with the version before it, and 'free' otherwise.
  // qory writes the name of the session's workflow as qory.workflow.name in inputs.json of the
  // session and in the copy that the push check reads, a value that no agent of the session can
  // write. In a push, a copy with no such name is a finding too, so that a run fails closed.
  // In a check of a session, inputs that cannot be read, or whose qory.workflow is no map, are
  // a finding, so that the compare is not skipped for them, and inputs with no qory.workflow,
  // which qory writes for a run with no workflow, compare nothing. Without --inputs, outside a
  // run, the check finds nothing here.
  function writer(run) {
    const { context } = run;
    if (!context.inputs) return 'free';
    const got = readQory(context.workingFolder || process.cwd(), context.inputs, context.env);
    const workflow = got.qory && isMap(got.qory.workflow) ? got.qory.workflow.name : undefined;
    if (context.mode !== 'push') {
      const value = got.qory ? got.qory.workflow : undefined;
      if (got.problem) {
        run.find(`${INPUTS_FIX}\n${got.problem}.`);
      } else if (value !== undefined && !isMap(value)) {
        run.find(`${INPUTS_FIX}\nqory.workflow in inputs.json is ${kindOf(value)}, not a map.`);
      }
      return workflow === PLAN_CHANGER ? 'keep' : 'free';
    }
    run.did('writer');
    if (workflow === PLAN_WRITER) return 'free';
    if (workflow === PLAN_CHANGER) return 'keep';
    const only = `Leave the build plan to ${PLAN_WRITER}: only ${PLAN_WRITER} and ` +
      `${PLAN_CHANGER} may push one.`;
    if (got.problem) {
      run.find(`${only}\nThe inputs file cannot be read: ${got.problem}, so the push check ` +
        'cannot tell which workflow pushes it.');
    } else if (typeof workflow !== 'string' || !workflow) {
      run.find(`${only}\nThe inputs have no workflow name, so the push check cannot tell which ` +
        'workflow pushes it.');
    } else {
      run.find(`Leave the build plan to ${PLAN_WRITER}: ${brief(workflow, 40)} may not push ` +
        `one.\nOnly ${PLAN_WRITER} writes the build plan, and ${PLAN_CHANGER} adds to it.`);
    }
    return 'stop';
  }

  // builtIds returns the ids of the deliverables that the newest build ledger lists as built:
  // the row of deliverable:<id> with the highest pass has the state done. With no ledger, none
  // is built.
  function builtIds(run) {
    const newest = run.context.history('build-ledger', 'build-ledger.json');
    if (!newest) return new Set();
    const data = parseJson(newest.text, `build-ledger version ${newest.number}`, 'steps');
    const top = new Map();
    for (const row of data.steps.filter(isObject)) {
      const found = /^deliverable:(d-[1-9][0-9]*)$/.exec(String(row.id));
      if (found && !(top.has(found[1]) && top.get(found[1]).pass > row.pass)) {
        top.set(found[1], row);
      }
    }
    return new Set([...top].filter(([, row]) => row.state === 'done').map(([id]) => id));
  }

  // partOf returns the lines of the section title of text, or none.
  const partOf = (text, title) => {
    const part = sections(lines(text), 2).find((one) => one.title === title);
    return part ? part.lines : [];
  };
  // partText returns the text of the section title of text, with no blank line at its end.
  const partText = (text, title) => partOf(text, title).map((line) => line.text).join('\n')
    .trimEnd();

  // keptPlan finds what a plan of PLAN_CHANGER changed in the version before it, the newest
  // version of main that is no withdrawal, as Context.history reads it: the section Commands,
  // the line App address, a row that the ledger lists as built, and the Id, Change, Criteria
  // and Check of each row, at its place, and each path of its Files. A Files cell may get more
  // paths, and rows may follow the last. With no version before it, the plan is a first plan,
  // which only PLAN_WRITER writes. A plan whose table cannot be read gets its finding from
  // deliverables. The check gets no name of the pushed artifact, so a plan of another name is
  // compared with main too.
  function keptPlan(run, md) {
    const previous = run.context.history('build-plan', FILE);
    run.did('the plan of the version before');
    if (!previous) {
      run.find(`Leave the first build plan to ${PLAN_WRITER}.\n${PLAN_CHANGER} only adds to a ` +
        'build plan, and no version of the build plan exists.');
      return;
    }
    const { number } = previous;
    // Each section of commands of the version before stays; a new row may add the section of
    // its folder.
    const kept = sections(lines(previous.text), 2).map((part) => part.title)
      .filter((title) => title === 'Commands' || FOLDER_TITLE.test(title));
    for (const title of [...new Set(kept)]) {
      if (partText(previous.text, title) !== partText(md, title)) {
        run.find(`Keep the section ${title} of ${FILE} as version ${number} has it.`);
      }
    }
    const address = (text) => appAddress(partOf(text, 'Summary')).value;
    if (address(previous.text) !== address(md)) {
      run.find(`Keep the line App address of ${FILE} as version ${number} has it.`);
    }
    let before;
    let now;
    try {
      before = sectionRows(previous.text, 'Deliverables', DELIVERABLE_COLUMNS);
      now = sectionRows(md, 'Deliverables', DELIVERABLE_COLUMNS);
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      return;
    }
    const built = builtIds(run);
    const same = (a, b, names) => names.every((name) => a[name].trim() === b[name].trim());
    before.forEach((old, place) => {
      const id = plainCell(old.Id);
      const row = now[place];
      if (built.has(id)) {
        if (!row || !same(old, row, DELIVERABLE_COLUMNS)) {
          run.find(`Keep row ${idOf(id)} as version ${number} has it: the ledger lists it as ` +
            `built.${whole(id)}`);
        }
        return;
      }
      const after = row ? filesCell(row.Files) : { paths: [], folder: null };
      const was = filesCell(old.Files);
      if (!row || !same(old, row, ['Id', 'Change', 'Criteria', 'Check']) ||
        (was.paths.length && after.folder !== was.folder) ||
        was.paths.some((one) => !after.paths.includes(one))) {
        run.find(`Keep the Id, Change, Criteria and Check of ${idOf(id)}, and each path of its ` +
          `Files.${whole(id)}`);
      }
    });
  }

  // buildPlan reads the criteria first: a finding of that read is the one finding, so that
  // the line for a member comes before any finding of the format. A push of another workflow
  // than PLAN_WRITER and PLAN_CHANGER (writer) is the one finding before them. A plan of
  // PLAN_CHANGER gets the findings of keptPlan in place of those of changedRows: the record of
  // checks.cjs changes is that of a plan of PLAN_WRITER, which may change a row.
  function buildPlan(run, files) {
    const mode = writer(run);
    if (mode === 'stop') return;
    const md = files.get(FILE);
    const live = liveCriteria(run, WORDS);
    if (!live) return;
    const parts = sectionTitles(run, FILE, md);
    // A section ## Commands in <name> follows SECTIONS, each once.
    const named = [...new Set(parts.map((part) => part.title)
      .filter((title) => FOLDER_TITLE.test(title)))];
    if (inOrder(run, FILE, parts, [...SECTIONS, ...named])) {
      summaryCount(run, parts[0]);
      const { folders, names: inFolders } = runFolders(run);
      const rows = deliverables(run, parts[1], folders, inFolders);
      if (rows) {
        criteria(run, rows, live);
        const before = earlier(run, mode);
        const own = written(rows, before, mode);
        changeCells(run, rows, own);
        newFiles(run, rows, own);
        shownBy(run, rows, own, live);
        if (mode !== 'keep') keptIds(run, rows, before, changedRows(run, rows));
      }
      const kinds = commands(run, parts[2], live, rows);
      folderCommands(run, parts.slice(SECTIONS.length), live, rows, folders);
      if (kinds && kinds.has('serve')) {
        address(run, parts[0]);
      } else if (kinds && appAddress(parts[0].lines).value !== null) {
        run.did('app address');
        run.find(`Remove the line App address from ## Summary of ${FILE}.\nNo serve row of ` +
          '## Commands has a command, so the preflight opens no app.');
      }
      if (rows) run.note = plural(rows.length, 'deliverable');
    }
    if (mode === 'keep') keptPlan(run, md);
    markdownText(run, FILE, md);
  }

  return {
    type: 'build-plan',
    main: FILE,
    words: 'build plan',
    reviewer: null,
    check: buildPlan,
  };
};
