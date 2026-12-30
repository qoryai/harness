// The run of one check and its judgement, which run and probe use. A check is green only when its
// result file and its exit status show a pass; whatever is unknown is red: a missing tool, a format
// of the result file that no composed module reads (lib/result-readers.cjs), a timeout, a process
// of the command that still runs after the stop, no result file, a result file that the run did not
// write, zero tests, a skipped test, or a mismatch in the file that the reader of its format finds.
// A failed test of the targeted checks runs once more alone before it counts as failed, while the
// limit of the row has time left: the first run and the reruns share one limit. With no rerun
// template, it runs by its file: when the result file has its file, that file is one that the
// caller allows and at most 10 files fail, with the command of the same row filled with that file,
// or with its folder for a row with {folder}. With a rerun template, each failed test runs alone,
// when at most 10 fail, each has the fields that the template names, and the caller allows the file
// of each, when the result file has it, with the template filled from its fields. A run alone
// passes only when it is green and passes each test that it runs again, matched by the key of the
// test in the format of the result file, such as classname and name in JUnit XML. In Verify,
// readStep judges a locked check from the result that qory wrote before the session.
'use strict';

const childProcess = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { stripVTControlCharacters } = require('node:util');

const { MOST } = require('./limits.cjs');
const { setting } = require('./repository-settings.cjs');
const { shellCallMax } = require('./run-lists.cjs');
const secrets = require('./secrets.cjs');

const SUPERVISOR = path.join(__dirname, 'supervise.cjs');
// The reserve before the cap of a Bash call, shellCallMax of lib/run-lists.cjs: every command
// of a call stops RESERVE_MS before the cap, so the verb still writes its record and its red
// line. The wait for the supervisor adds WAIT_MS to the limit of its command, so that the
// supervisor, which stops the command with SIGINT for some test tools, 5 seconds later SIGTERM
// and 5 seconds later SIGKILL, stops it first; the wait ends within the reserve, so the
// reserve covers both.
const RESERVE_MS = 60 * 1000;
const WAIT_MS = 15 * 1000;
// The most files, or tests with a rerun template, that run once more alone, and the most bytes
// of a result file that the check reads.
const MAX_RERUNS = 10;
const MAX_RESULT_BYTES = 16 * 1024 * 1024;
// The most bytes of a result.json or source.json of the step results, and of a log that the
// record copies: qory cuts a log at 1 MiB and adds a last line.
const MAX_STEP_BYTES = 1024 * 1024;
const MAX_LOG_BYTES = 2 * 1024 * 1024;

// The exit codes of a shell for a command that it cannot find or cannot start.
const NOT_FOUND = 127;
const NOT_EXECUTABLE = 126;

// KEYS returns the key of command_limits_minutes of a kind of the build plan.
const KEYS = (kind) => (kind === 'targeted' ? 'targeted_checks' : 'fast_checks');

// printable returns text with each control character escaped, as \n or \u001b, so that a
// path in a line of output stays on that line.
const printable = (text) => String(text).replace(/[\p{Cc}\u2028\u2029]/gu, (char) => ({
  '\n': '\\n', '\r': '\\r', '\t': '\\t' }[char] ||
  `\\u${char.codePointAt(0).toString(16).padStart(4, '0')}`));

// regular returns the bytes of file when it is a regular file of at most most bytes, else
// null. A link is never followed.
function regular(file, most) {
  try {
    const stat = fs.lstatSync(file);
    return stat.isFile() && stat.size <= most ? fs.readFileSync(file) : null;
  } catch {
    return null;
  }
}

// qoryLine returns line, a first line that qory or a test tool wrote, with each control
// character escaped and cut to at most 100 characters, so that it stays one line of the
// output.
function qoryLine(line) {
  const chars = [...printable(line.trim())];
  return chars.length <= 100 ? chars.join('') : `${chars.slice(0, 97).join('')}...`;
}

// startOf returns the start.json of pass, first or second, in steps, the folder of the step
// results: undefined when qory wrote none, as for a step manifest with no start, and null when
// it is no JSON.
function startOf(steps, pass) {
  const bytes = regular(path.join(steps, pass, 'start.json'), MAX_STEP_BYTES);
  if (!bytes) return undefined;
  try {
    return JSON.parse(bytes.toString('utf8'));
  } catch {
    return null;
  }
}

// appStart returns the cause of the app start of pass in steps, as startOf reads it, when the
// app did not start: the cause that qory wrote, which starts with its fix, as qoryLine cuts
// it. It returns null when the app started, and when qory wrote no start.json.
function appStart(steps, pass) {
  const data = startOf(steps, pass);
  if (data === undefined || (data && data.result === 'started')) return null;
  return data && typeof data.cause === 'string' && data.cause.trim() ? qoryLine(data.cause)
    : 'Report a qory bug at github.com/qoryai/qory/issues: the app did not start, and qory ' +
      'gave no cause.';
}

// appEnd returns the cause of the end of the app of pass in steps, as startOf reads it, when
// the app started and then ended during the checks: the cause of its member ended, which starts
// with its fix, as qoryLine cuts it. It returns null with no such member. qory stopped each
// step that then had no result, so such a step shows a fault of the change, not of the run.
function appEnd(steps, pass) {
  const data = startOf(steps, pass);
  const cause = data && data.result === 'started' && data.ended && data.ended.cause;
  return typeof cause === 'string' && cause.trim() ? qoryLine(cause) : null;
}

// readers is the registry of lib/result-readers.cjs, which only a test replaces.
module.exports = (lib, readers = require('./result-readers.cjs')(lib)) => {
  const { quote } = lib;
  // needFormat throws when format is no text or is empty: every caller passes the format of
  // the result file, so a missing one is a fault of the code, not of the check.
  const needFormat = (format) => {
    if (typeof format !== 'string' || !format) {
      throw new Error(`The format of a result file is ${JSON.stringify(format)}, not a text.`);
    }
  };

  // execute runs command with paths, or with args as its positional parameters, in cwd for at
  // most limitMs, with its output in log, as lib/supervise.cjs takes them. proc replaces
  // /proc, the process table that the supervisor reads, and memoryEvents the memory.events that it
  // reads, only in a test. With interrupt true, a command that reaches limitMs gets SIGINT first.
  function execute({ cwd, command, paths, args, limitMs, log, env, proc, interrupt,
    memoryEvents }) {
    const ran = childProcess.spawnSync(process.execPath, [SUPERVISOR], {
      input: JSON.stringify({ command, paths, args, cwd, limitMs, log, proc, interrupt,
        memoryEvents }), env, encoding: 'utf8',
      timeout: limitMs + WAIT_MS, killSignal: 'SIGTERM',
    });
    try {
      return JSON.parse(ran.stdout.trim().split('\n').pop());
    } catch {
      return { exit: null, signal: ran.signal, timedOut: Boolean(ran.error), error: 'supervisor' };
    }
  }

  // stamp returns the modification time in nanoseconds and the SHA-256 of file, which differ
  // for a later state of it, or null when it is missing or no regular file.
  function stamp(file) {
    try {
      const stat = fs.lstatSync(file, { bigint: true });
      if (!stat.isFile() || stat.size > BigInt(MAX_RESULT_BYTES)) return null;
      const bytes = fs.readFileSync(file);
      return { time: String(stat.mtimeNs), sha256: crypto.createHash('sha256').update(bytes)
        .digest('hex'), text: bytes.toString('utf8') };
    } catch {
      return null;
    }
  }

  // freshOf returns after, the stamp of a file after a run, or null when the run did not write it.
  const freshOf = (before, after) => (after &&
    (!before || after.time !== before.time || after.sha256 !== before.sha256) ? after : null);

  // keepResult writes the text of written, what a run wrote to its Result file as freshOf returns
  // it, beside log, the output file of the run, with .result in place of .log, and returns the
  // path. The Result file itself does not last: guard of lib/put-back.cjs removes or restores
  // it, and the next run of the call overwrites it. It returns null with nothing written, which
  // a file of more than MAX_RESULT_BYTES or a link counts as, and when the copy fails.
  function keepResult(log, written) {
    if (!written) return null;
    const copy = `${log.replace(/\.log$/, '')}.result`;
    try {
      fs.writeFileSync(copy, written.text, { flag: 'wx' });
      return copy;
    } catch {
      return null;
    }
  }

  // unlinked returns written, or null when a folder of resultFile below cwd is a link.
  function unlinked(cwd, resultFile, written) {
    try {
      return written && fs.realpathSync(path.join(cwd, resultFile)) ===
        path.join(fs.realpathSync(cwd), resultFile) ? written : null;
    } catch {
      return null;
    }
  }

  // The finding of each fault of a run, each a list of the entries of a record with its fix
  // first: planWords for the command of a kind, with key the key of its limit and file the
  // file of its row on the fast track, proposal.md, or null for the build plan, and
  // lockedWords for the command of a locked check, which the session cannot change. An entry
  // may have more lines: the fix on the first line, and the cause on the lines after it.
  // A limit of MOST minutes cannot be raised, so the first line for it is another step. A
  // targeted run asks for fewer files first, but with alone true, a run of one file, it cannot.
  const raise = (key) => setting('command_limits_minutes', `/${key}`);
  // The reason when the command ran until the reserve before the cap of the Bash call.
  const CAPPED = `The script stopped it ${RESERVE_MS / 1000} seconds before the cap of the ` +
    'Bash call.';
  // The reason when a process of the command still ran after the supervisor stopped it.
  const escapedLine = (count) => `${count === 1 ? '1 process' : `${count} processes`} of the ` +
    'command still ran after SIGKILL, so the check is red.';
  const ranPast = (minutes) => `It ran past its limit of ${minutes} minutes and was stopped` +
    `${minutes >= MOST ? ', the most that qory.yaml allows' : ''}.`;
  const FEWER = 'Give run targeted fewer files';
  const faster = (name, alone) => (name !== 'targeted'
    ? `Split the ${name} command into faster commands.`
    : `${alone ? 'Make' : `${FEWER}, or make`} the targeted command faster.`);
  // The finding of a command name that ran out of memory. targeted and test run only tests, so
  // they can run fewer at the same time. The first line has at most 100 characters, so that
  // sentence goes on in the next line.
  const OOM = 'ran out of memory, and the system ended one of its processes.';
  const oomOf = (name) => (['targeted', 'test'].includes(name)
    ? [`Make the ${name} command use less memory, such as with fewer tests at the same time,`,
      `then run it again. It ${OOM}`]
    : [`Make the ${name} command use less memory, then run it again.`, `It ${OOM}`]);
  const planWords = (name, { key = KEYS(name), file: planFile = null, alone = false } = {}) => ({
    timeout: (minutes) => [minutes < MOST
      ? `${name === 'targeted' && !alone ? FEWER : `Make the ${name} command faster`}, or ` +
        `raise ${raise(key)}.`
      : faster(name, alone), ranPast(minutes)],
    capped: () => [faster(name, alone), CAPPED],
    error: (why) => ['Start the session again, and report a fault of the harness if it repeats.',
      `The ${name} command could not start (${why}).`],
    missing: (exit) => [`Install the tool that the ${name} command needs` +
      `${name === 'targeted' ? `, or fix it in ${planFile || 'the build plan'}` : ''}.`,
    `The shell exited ${exit}, so the program does not exist or cannot run.`],
    signal: (signal) => [`Find what stopped the ${name} command, then run it again.\nIt ` +
      `ended on the signal ${signal}.`],
    noFile: (file) => [`Make the ${name} command write its results to its Result file, as ` +
      `${planFile || 'the build plan'} states.`, `The Result file is ${file}. This run wrote ` +
      'no such file, so no test counts.'],
    noReader: (format, formats) => readers.noReader(`Set the Result format of ${name} in ` +
      `${planFile || 'build-plan.md'} to`, quote(format), formats).split(/\n(.*)/s).slice(0, 2),
    noSuite: (file, reader) => [`Make the ${name} command write ${reader.name} to its Result ` +
      'file.', `The Result file ${file} ${reader.empty}, so no test counts.`],
    mismatch: (file, why, reader) => [`Fix the ${reader.name} that the ${name} command writes ` +
      'to its Result file.', `The Result file is ${file}. The run is red: ${why}.`],
    zero: () => [`Give run ${name} the path of a test file, or fix the command.`,
      'It ran zero tests, and a run with zero tests is red.'],
    // A probe of a check under a {folder} row judges the testcases of the check's file only.
    unnamed: () => ['Make the test tool write the file of each test into the result file, ' +
      'then probe again.', 'The result file has no file path for its tests, so the probe cannot ' +
      'tell the tests of the check from the other tests of its folder.'],
    skipped: (count) => [`Remove the skip from ${count === 1 ? 'the skipped test' :
      `the ${count} skipped tests`}, or end the step as failed.\nA skipped test is red.`],
    // The skipped tests that a run on the start commit could not judge: late when no time was left.
    uncompared: (count, late) => {
      const what = `${count === 1 ? '1 skipped test' : `${count} skipped tests`} could not be ` +
        'compared with the start commit';
      return [late ? `${alone ? 'Make the targeted command faster' : FEWER}: ${what}.\nNo time ` +
        'was left for the run there. A skipped test is red.'
        : 'Remove each skip that the work added, or end the step as failed.\n' +
        `${what}: the run there was not green. A skipped test is red.`];
    },
    // The same in a step of Build, whose report can explain a skip: names are the files.
    unexplained: (count, names) => ['Remove each skip that the work added, and give each other ' +
      `file with its reason in your report.\n${count === 1 ? '1 skipped test' :
        `${count} skipped tests`} could not be compared with the start commit:\n` +
      names.join('\n')],
    // The same after an install on the start commit that failed or ran out of time.
    uninstalled: (count) => ['Remove each skip that the work added, or end the step as failed.\n' +
      `The install on the start commit gave no result, so ${count === 1 ? '1 skipped test stays'
        : `${count} skipped tests stay`} red.`],
    notRun: (file, count, why) => [`Fix the failure in ${file}, then run ${name} again.\n` +
      `${count === 1 ? 'Its skipped test' : `Its ${count} skipped tests`} did not run after a ` +
      `failure in the file${why ? `: ${why}` : ''}.`],
    failed: (failed, tests) => [`Fix the code or the test of each failed test, then run ` +
      `${name} again.\n${failed} of ${tests} tests failed.`],
    exit: (exit) => [`Find why the ${name} command exited ${exit}, then run it again.\nThe ` +
      'result file has no failed test.'],
    escaped: (count) => [`Make the ${name} command end every process that it starts, then run ` +
      `${name} again.`, escapedLine(count)],
    oom: () => oomOf(name),
  });
  const lockedWords = (criterion) => {
    const check = `the locked check of ${criterion}`;
    const Check = `The locked check of ${criterion}`;
    return {
      timeout: (minutes) => [minutes < MOST
        ? `Make the code faster, or raise ${raise('targeted_checks')}.`
        : `Make the code that ${check} runs faster, or report to a member.`,
      `${Check} ran past its limit of ${minutes} minutes and was stopped.`],
      capped: () => ['Give run locked fewer criteria, then run the others in another call.',
        CAPPED],
      error: (why) => ['Start the session again, and report a fault of the harness if it ' +
        'repeats.', `${Check} could not start (${why}).`],
      missing: (exit) => [`Install the tool that ${check} needs, then run locked again.`,
        `The shell exited ${exit}, so the program does not exist or cannot run.`],
      signal: (signal) => [`Find what stopped ${check}, then run locked again.\nIt ended on ` +
        `the signal ${signal}.`],
      noFile: (file) => [`Report to a member: ${check} wrote no results to the Result file.`,
        `${file} is the Result file of targeted in the build plan, so no test counts.`],
      noReader: (format) => [`Ask a workspace member to fix the check for ${criterion}: Qory ` +
        `can't read its ${quote(format)} results.`],
      noSuite: (file, reader) => [`Report to a member: ${check} wrote no ${reader.name} to the ` +
        'Result file.', `The Result file ${file} ${reader.empty}, so no test counts.`],
      mismatch: (file, why, reader) => [`Report to a member: ${check} wrote invalid ` +
        `${reader.name}.`,
        `The run is red: ${why}.`],
      zero: () => [`Fix the code so that ${check} runs its tests, or report to a member.`,
        'It ran zero tests, and a run with zero tests is red.'],
      skipped: () => [`Report to a member: ${check} skips a test, and a skipped test is red.`],
      notRun: (file, count, why) => [`Fix the code until ${check} passes.\n${count} of its ` +
        `tests did not run after a failure in ${file}${why ? `: ${why}` : ''}.`],
      failed: (failed, tests) => [`Fix the code until ${check} passes.\n${failed} of ` +
        `${tests} tests failed.`],
      exit: (exit) => [`Find why ${check} exited ${exit}, then run locked again.`,
        'The result file has no failed test, and a check that exits other than 0 is red.'],
      escaped: (count) => [`Fix the code so that ${check} ends every process that it starts.`,
        escapedLine(count)],
      oom: () => [`Make the code that ${check} runs use less memory, or report to a member.`,
        `${Check} ${OOM}`],
      noResult: (place, why) => [`Report to a member: the step results lack the result of ` +
        `${check}.`, `${place} ${why}, so the check has no result.`],
      otherStep: (place, id) => [`Report to a member: the result of ${check} is of another ` +
        'step.', `${place} has another id than ${id}, so the check has no result.`],
      otherPass: (place, pass) => [`Report to a member: the result of ${check} is of another ` +
        'run of the step.', `${place} has another pass than ${pass}, so the check has no ` +
        'result.'],
      foreign: (cause) => [`Report to a member: ${check} runs in a repository with no locked ` +
        'file.', `${cause}, so the check has no result.`],
      unread: (call) => [`Report to a member: git failed on the commit under review for ${check}.`,
        `${call}, so the check has no result.`],
      committed: (brief, file) => [`Remove ${brief} from the commit: the locked checks write it.`,
        `The commit under review has ${file}, the Result file of ${check}, so its bytes show ` +
        'no run of the check.'],
      noHash: (brief, file) => [`Report to a member: the step results lack a hash of ${brief}.`,
        `The result of ${check} lists no SHA-256 of ${file} before and after the check.`],
      changedBy: (file, what) => [`Fix the code so that ${check} changes no locked file.`,
        `The bytes of ${file} differ from ${what} after the check ran.`],
    };
  };

  // exitReason returns the finding of an exit that is no result of the check, by words, or
  // null. capped is true when the reserve before the cap of the Bash call, not the limit,
  // ended the time of the command.
  function exitReason(words, result, minutes, capped = false) {
    if (result.escaped) return words.escaped(result.escaped);
    if (result.oomKilled) return words.oom();
    if (result.timedOut) return capped ? words.capped() : words.timeout(minutes);
    if (result.error) return words.error(String(result.error).slice(0, 40));
    if (result.exit === NOT_FOUND || result.exit === NOT_EXECUTABLE) {
      return words.missing(result.exit);
    }
    if (result.exit === null) return words.signal(result.signal);
    return null;
  }

  // found returns { findings, reasons } of findings, each a list of entries: reasons has the
  // entries of all findings in one list, as a record has them, and a verb prints each finding
  // as one text.
  const found = (findings) => ({ findings, reasons: findings.flat() });

  // tally returns the Map of each of keys with its number of times.
  const tally = (keys) => {
    const found = new Map();
    for (const key of keys) found.set(key, (found.get(key) || 0) + 1);
    return found;
  };

  // judge returns { state, findings, reasons, counts, unknown, skips } for one run of a command
  // with a result file of format: green or red, with the finding of words for each reason, each fix
  // first. unknown is true for a red with no result of the tests: an exit that exitReason
  // finds, no reader, no fresh Result file, no suite in it, a mismatch, a testcase with no file
  // under only, zero tests or a skipped test.
  // With only, a test of a file path, the run is judged by the testcases whose file only
  // accepts, and its exit status counts for nothing, since the other tests of the run decide
  // it too: a testcase with no file makes the run red with unnamed set, as no testcase can be
  // told apart. skips lists the testcases that make a run red as skipped tests. excused, the
  // tally of the keys of skipped tests, takes each of them out of skips once.
  // secretsOf returns the secret values of the run, which no line shows. plugin
  // is the plugin folder, whose composed modules have the readers.
  function judge({
    result, before, after, resultFile, format, minutes, words = planWords('targeted'),
    capped = false, only = null, secretsOf = () => [], plugin, excused = new Map(),
  }) {
    needFormat(format);
    const unknown = (finding, counts = null) => ({ state: 'red', counts, unknown: true,
      ...found([finding]) });
    const reason = exitReason(words, result, minutes, capped);
    if (reason) return unknown(reason);
    const { formats, readerOf } = readers.readersOf(plugin);
    const reader = readerOf(format);
    if (!reader) return unknown(words.noReader(format, formats));
    if (!freshOf(before, after)) return unknown(words.noFile(resultFile));
    const all = reader.counts(after.text);
    if (!all) return unknown(words.noSuite(resultFile, reader));
    if (all.mismatch) return unknown(words.mismatch(resultFile, all.mismatch, reader), all);
    if (only && all.cases.some((one) => !one.file)) {
      return { ...unknown(words.unnamed()), unnamed: true };
    }
    const counts = only ? narrowed(all, only) : all;
    // With a reader whose failureSkipsFile is true, a skipped test of a file with a failed test
    // did not run because of that failure, as vitest skips each test of a file whose beforeAll
    // throws. Only the other skips are skips, and the line of failed tests prints only when
    // another test failed too.
    const fileOf = (one) => (reader.failureSkipsFile ? one.file || one.classname : null);
    const failedIn = new Map();
    for (const one of counts.failures) {
      if (fileOf(one) && !failedIn.has(fileOf(one))) failedIn.set(fileOf(one), one);
    }
    const notRun = new Map();
    const skips = [];
    const left = new Map(excused);
    let taken = 0;
    for (const one of counts.cases) {
      if (one.state !== 'skipped') continue;
      const failure = fileOf(one) ? failedIn.get(fileOf(one)) : null;
      if (failure) notRun.set(failure, (notRun.get(failure) || 0) + 1);
      else if (left.get(one.key)) {
        left.set(one.key, left.get(one.key) - 1);
        taken += 1;
      } else skips.push(one);
    }
    const skipped = counts.skipped - taken -
      [...notRun.values()].reduce((sum, n) => sum + n, 0);
    const findings = [];
    if (counts.tests === 0) findings.push(words.zero());
    if (skipped > 0) findings.push(words.skipped(skipped));
    if (counts.failed > notRun.size) findings.push(words.failed(counts.failed, counts.tests));
    const values = notRun.size ? secretsOf() : [];
    for (const [one, n] of notRun) {
      const message = one.message || '';
      const why = secrets.scanLine(message, values) ? '' : message.replace(/\.$/, '');
      findings.push(words.notRun(printable(secrets.shown(fileOf(one), values)), n,
        why && qoryLine(why)));
    }
    if (!findings.length && result.exit !== 0 && !only) findings.push(words.exit(result.exit));
    return { state: findings.length ? 'red' : 'green', ...found(findings), counts, skips,
      // A skip beside a failed test still gives a result: the failure.
      unknown: counts.tests === 0 || (skipped > 0 && counts.failed === 0) };
  }

  // narrowed returns counts, as a reader returns them, with only the testcases whose file only
  // accepts.
  function narrowed(counts, only) {
    const cases = counts.cases.filter((one) => only(one.file));
    const state = (name) => cases.filter((one) => one.state === name).length;
    return { tests: cases.length, failed: state('failed'), skipped: state('skipped'),
      failures: counts.failures.filter((one) => one.file && only(one.file)), cases,
      mismatch: null };
  }

  // offeredRows returns the targeted rows of check-commands.json with command, the command of a
  // run before it is filled, or [] when a check-commands.json has a fault. plugin is the plugin
  // folder.
  function offeredRows(plugin, command) {
    try {
      return require('./check-commands.cjs')(lib).moduleRows(plugin)
        .flatMap(({ rows }) => rows)
        .filter((row) => row.kind === 'targeted' && row.command === command);
    } catch {
      return [];
    }
  }

  // passedFiles returns the files of tests, the paths of a stopped run, whose tests all passed
  // before the stop. rows are the rows of offeredRows. A row with unrun_listed has a tool whose
  // result file also lists the tests that did not run, so a file passed when cases, the testcases
  // of that file, all did; fileOf returns the file of a testcase. A row with passed_file has a tool
  // that writes no result file when it is stopped and prints a line for each file that passed,
  // which passed_file matches in log, the output of the run. For any other tool it returns [],
  // as a passed test does not show that its file has no other test.
  function passedFiles({ rows, cases, fileOf, log, cwd, tests }) {
    const passed = new Set();
    if (rows.some((row) => row.unrun_listed)) {
      const open = new Set(cases.filter((one) => one.state !== 'passed').map(fileOf));
      for (const file of cases.map(fileOf)) if (!open.has(file)) passed.add(file);
    }
    const patterns = rows.filter((row) => row.passed_file)
      .map((row) => new RegExp(row.passed_file, 'u'));
    const output = patterns.length ? regular(log, MAX_RESULT_BYTES) : null;
    for (const line of output
      ? stripVTControlCharacters(output.toString('utf8')).split(/\r?\n/) : []) {
      for (const pattern of patterns) {
        const found = pattern.exec(line);
        if (found) passed.add(relative(cwd, found[1]));
      }
    }
    return tests.filter((one) => passed.has(one));
  }

  // relative returns file as a path below cwd that lib.isTestPath takes, or null when it is
  // none.
  function relative(cwd, file) {
    if (typeof file !== 'string' || !file) return null;
    const shown = path.isAbsolute(file) ? path.relative(cwd, file) : path.normalize(file);
    return lib.isTestPath(shown) ? shown : null;
  }

  // targeted runs command, the command of one targeted row, once, filled with values as fill of
  // lib/plan.cjs fills it, and once more for each file of a failed test, filled with that file
  // alone, or with rerun, the rerun template of the row, once more for each failed test, filled as
  // rerunCommand of lib/plan.cjs fills it, all within one limit, which ends at deadline, and judges
  // each run by the reader of format. allowed(file) reports whether a file may run alone, and tests
  // lists the paths of the run, or with none the files that git tracks. With repeat false, a file
  // whose run alone is the first run again does not run again. It returns { state, findings,
  // reasons, counts, reruns, result, logs, results, failed, timedOut }, with findings and reasons
  // as found returns them, results the copies of keepResult of every run, and failed that of the
  // first run, which has every failed test: timedOut is true when a run ran past the deadline, or
  // the deadline came before the reruns. When a run alone runs out of memory, no other starts,
  // result has oomKilled true and unknown is true. With only, a test file below cwd, each run is
  // judged by the testcases of that file alone, as judge does with only. minuteMs is the
  // milliseconds of a minute, and proc and memoryEvents the files that execute takes: only a test
  // sets them. plugin is the plugin folder, and words the findings, as judge takes them. When the
  // first run is stopped, its finding lists the files of passedFiles. With skipsLater, the caller
  // judges the skipped tests of the first run: skips lists { key, file } of each, file null when
  // the result file does not name it, and no finding or state counts them. deadline is the time at
  // which every command of the row stops. known is undefined, or returns a function that reports
  // whether a failed test, { key, file }, is of before the fix (lib/red-before.cjs): such a test
  // does not run again alone, and a file with another failed test passes alone with it. With a
  // result of the tests, left returns { failures, unrun, passed }: each failed test that passed in
  // no run alone, with its message, each skipped test that skips lacks, and each test that passed
  // in the first run, as { key, file } each.
  function targeted({
    cwd, command, resultFile, format, values: given, minutes, logOf, env, allowed, tests = [],
    repeat = true, minuteMs = 60000, rerun = null,
    deadline: limitEnd = Date.now() + minutes * minuteMs, cap = Infinity, proc, memoryEvents,
    only = null, plugin, words = planWords('targeted'), skipsLater = false, known,
  }) {
    const inFile = only === null ? null : (one) => relative(cwd, one) === only;
    const capped = cap < limitEnd;
    const deadline = Math.min(limitEnd, cap);
    const values = secrets.secretValues(env);
    const shown = (file) => quote(secrets.shown(file, values));
    const file = path.join(cwd, resultFile);
    const rows = offeredRows(plugin, command);
    const interrupt = rows.some((row) => row.unrun_listed);
    // once runs text, a filled command, with args as its positional parameters, if any.
    const once = (text, at, args = undefined, excused = undefined) => {
      const log = logOf(at);
      const before = stamp(file);
      const limitMs = Math.max(deadline - Date.now(), 1);
      const result = execute({ cwd, command: text, paths: [], args, limitMs, log, env, proc,
        interrupt, memoryEvents });
      const after = stamp(file);
      const judged = (some) => judge({ result, before, after, resultFile, format, minutes,
        capped, only: inFile, secretsOf: () => values, plugin, words, excused: some });
      const written = freshOf(before, after);
      const copy = keepResult(log, unlinked(cwd, resultFile, written));
      return { result, log, written, copies: copy ? [copy] : [], judged, ...judged(excused) };
    };
    // fileOf returns the file of a test below cwd: its file in the result file, else its
    // classname as vitest writes it, a path of tests, or as playwright writes it, the end of
    // the one path of tests that ends in it.
    const fileOf = (test) => {
      if (test.file) return relative(cwd, test.file);
      const named = relative(cwd, test.classname);
      if (!named || tests.includes(named)) return named;
      const ends = tests.filter((one) => one.endsWith(`/${named}`));
      return ends.length === 1 ? ends[0] : null;
    };
    const run = once(lib.fill(command, given), 0);
    const skips = skipsLater ? run.skips || [] : [];
    const excused = tally(skips.map((one) => one.key));
    const first = skips.length ? { ...run, ...run.judged(excused) } : run;
    const out = { ...first, reruns: [], logs: [first.log], deadline,
      results: [...first.copies], failed: [...first.copies],
      skips: skips.map((one) => ({ key: one.key, file: fileOf(one) })),
      timedOut: Boolean(first.result.timedOut) };
    if (first.result.timedOut && !first.result.oomKilled) {
      const reader = interrupt && first.written && readers.readersOf(plugin).readerOf(format);
      const counts = reader && reader.counts(first.written.text);
      const passed = passedFiles({ rows, cases: counts && !counts.mismatch ? counts.cases : [],
        fileOf, log: first.log, cwd, tests });
      // With every file passed, the stop came after the tests, and no file is left to run.
      if (passed.length && passed.length < tests.length) {
        return Object.assign(out, found([[...first.findings[0],
          `Leave out ${passed.length === 1 ? 'this file' : 'these files'}: each test passed ` +
          'before the stop.', ...passed.map(shown)]]));
      }
    }
    const placed = (one) => ({ key: one.key, file: fileOf(one), message: one.message });
    const fresh = (list) => {
      const old = known ? known() : () => false;
      return list.filter((one) => !old(placed(one)));
    };
    const failures = first.counts ? fresh(first.counts.failures) : [];
    const alone = new Set();
    if (first.counts && first.counts.tests && !first.counts.mismatch) {
      out.left = () => ({
        failures: first.counts.failures.filter((one) => !alone.has(one)).map(placed),
        unrun: run.counts.cases.filter((one) => one.state === 'skipped' && !skips.includes(one))
          .map(placed),
        passed: run.counts.cases.filter((one) => one.state === 'passed').map(placed),
      });
    }
    if (first.state === 'green' || !failures.length || first.counts.tests === 0 ||
      first.counts.skipped > skips.length || first.counts.mismatch) {
      return out;
    }
    // finish returns out with findings, and their entries as reasons.
    const finish = (findings) => Object.assign(out, found(findings));
    const noRerun = (why) => finish([...first.findings,
      ['Fix each failed test: none ran again alone.', why]]);
    const outside = 'The result file has a failed test in a file that is not a path of the ' +
      'run, or that git does not track.';
    // runs lists each run alone: { name, tests, text, args }, with name its file or the name of
    // its test, and tests the failed tests that it runs again.
    let runs;
    if (rerun) {
      const filled = lib.rerunCommand(rerun);
      const valueOf = (test, field) => (field === 'file' ? fileOf(test) : test[field]);
      const lacking = filled.fields.find((field) => failures.some((test) =>
        typeof valueOf(test, field) !== 'string'));
      if (lacking) {
        return noRerun(`The result file has no ${lacking} for a failed test, and the Rerun ` +
          `command has {${lacking}}.`);
      }
      if (failures.length > MAX_RERUNS) {
        return noRerun(`${failures.length} tests failed, and at most ${MAX_RERUNS} tests run ` +
          'again.');
      }
      // A failed test runs alone only from a path of the run, when its file is known,
      // whatever the template has.
      if (failures.some((test) => fileOf(test) !== null && !allowed(fileOf(test)))) {
        return noRerun(outside);
      }
      runs = failures.map((test) => ({ name: test.name, tests: [test], text: filled.command,
        args: lib.RERUN_FIELDS.map((field) => (filled.fields.includes(field)
          ? valueOf(test, field) : '')) }));
    } else {
      const files = [...new Set(failures.map(fileOf))];
      if (files.includes(null)) {
        return noRerun('The result file has no file below the checkout for a failed test.');
      }
      if (files.length > MAX_RERUNS) {
        return noRerun(`Tests failed in ${files.length} files, and at most ${MAX_RERUNS} files ` +
          'run again.');
      }
      if (!files.every((one) => allowed(one))) return noRerun(outside);
      if (!repeat && files.every((one) =>
        lib.fill(command, lib.valuesOf(command, [one])) === lib.fill(command, given))) {
        return out;
      }
      runs = files.map((one) => ({ name: one, tests: failures.filter((test) => fileOf(test) ===
        one), text: lib.fill(command, lib.valuesOf(command, [one])) }));
    }
    const unit = rerun ? 'test' : 'file';
    const late = (what, ...more) => [tests.length !== 1
      ? 'Fix each failed test, or give run targeted fewer files.' : minutes < MOST && !capped
      ? `Fix each failed test, or raise ${raise('targeted_checks')}.`
      : 'Fix each failed test, then run targeted again.', `${capped
      ? `The call ran out of time, ${RESERVE_MS / 1000} seconds before the cap of the Bash call,`
      : `The limit of ${minutes} minutes ran out`} before ${what}.`, ...more];
    // The names of the reruns that failed, of the one that the deadline stopped, and of those
    // that did not start.
    const still = [];
    const cut = [];
    let rest = [];
    for (const [at, one] of runs.entries()) {
      if (Date.now() >= deadline) {
        out.timedOut = true;
        if (!at) return finish([...first.findings, late('the failed tests ran again alone')]);
        rest = runs.slice(at).map((each) => secrets.shown(each.name, values));
        break;
      }
      const again = once(one.text, at + 1, one.args, excused);
      out.logs.push(again.log);
      out.results.push(...again.copies);
      if (again.result.timedOut) out.timedOut = true;
      if (again.result.oomKilled) {
        out.result = { ...out.result, oomKilled: true };
        out.unknown = true;
        return finish([...first.findings, words.oom()]);
      }
      const passed = new Set(again.counts ? again.counts.cases
        .filter((test) => test.state === 'passed').map((test) => test.key) : []);
      const same = one.tests.every((test) => passed.has(test.key));
      const name = secrets.shown(one.name, values);
      const passes = again.state === 'green' || (known && again.counts &&
        !again.counts.mismatch && again.counts.failures.length > 0 &&
        !fresh(again.counts.failures).length);
      const state = passes && same ? 'green' : 'red';
      out.reruns.push({ [unit]: name, state });
      if (state === 'green') for (const test of one.tests) alone.add(test);
      if (state === 'red') (again.result.timedOut ? cut : still).push(name);
    }
    if (![...still, ...cut, ...rest].length) {
      out.state = 'green';
      return finish([]);
    }
    // listed names the tests of names, as in: tests of "a" and 2 more files.
    const listed = (names) => `${rerun ? `test${names.length === 1 ? '' : 's'}` : 'tests of'} ` +
      `${names.slice(0, 3).map(shown).join(', ')}` +
      `${names.length > 3 ? ` and ${names.length - 3} more ${unit}s` : ''}`;
    const unfinished = cut.length ? [late(`the ${listed(cut)} finished when run alone`,
      ...(rest.length ? [`The ${listed(rest)} did not run again alone.`] : []))]
      : rest.length ? [late(`the ${listed(rest)} ran again alone`)] : [];
    if (!still.length) return finish(unfinished);
    return finish([[`Fix ${rerun
      ? still.length === 1 ? 'the failed test' : `the ${still.length} failed tests`
      : `the failed tests of ${still.length === 1 ? 'one file' : `${still.length} files`}`}, ` +
      'then run targeted again.', `The ${listed(still)} failed again when run alone.`],
    ...unfinished]);
  }

  // fast runs the command of a fast check, lint, types or build, or the test command on the
  // fast track, once: its exit status is the result. verb is the kind of run that runs it
  // again. It returns { state, findings, reasons, result, logs, results, failed, unknown }, with
  // unknown true for an exit that exitReason finds, and results and failed the copies of
  // keepResult of resultFiles, the Result files that the command can write.
  function fast({
    cwd, kind, command, minutes, logOf, env, words = planWords(kind), verb = kind,
    minuteMs = 60000, cap = Infinity, proc, memoryEvents, resultFiles = [],
    deadline = Date.now() + minutes * minuteMs,
  }) {
    const log = logOf(0);
    const before = resultFiles.map((file) => stamp(path.join(cwd, file)));
    const capped = cap < deadline;
    const result = execute({ cwd, command, paths: [],
      limitMs: Math.max(Math.min(deadline, cap) - Date.now(), 1), log, env, proc, memoryEvents });
    const results = resultFiles.map((file, at) => keepResult(at ? logOf(`0-${at}`) : log,
      unlinked(cwd, file, freshOf(before[at], stamp(path.join(cwd, file)))))).filter(Boolean);
    const lost = exitReason(words, result, minutes, capped);
    const reason = lost || (result.exit === 0 ? null
      : [`Fix what the ${kind} command reports, then run ${verb} again.\nIt exited ` +
        `${result.exit}.`]);
    return { state: reason ? 'red' : 'green', ...found(reason ? [reason] : []), result,
      logs: [log], results, failed: results, reruns: [], counts: null, unknown: Boolean(lost),
      deadline };
  }

  // locked runs the command of a locked check once, with no path and no rerun, for at most
  // minutes, and judges it by resultFile, the Result file of targeted in the build plan, read
  // by the reader of format, as a targeted run: green only when the command exits 0 and wrote
  // resultFile with 1 test or more, none skipped or failed. It returns { state, findings,
  // reasons, counts, result, log, copy }, with copy that of keepResult. plugin is the plugin
  // folder, as judge takes it.
  function locked({
    cwd, criterion, command, resultFile, format, minutes, log, env, minuteMs = 60000,
    cap = Infinity, proc, memoryEvents, plugin,
  }) {
    needFormat(format);
    const file = path.join(cwd, resultFile);
    const before = stamp(file);
    const limitMs = minutes * minuteMs;
    const capped = cap < Date.now() + limitMs;
    const result = execute({ cwd, command, paths: [],
      limitMs: Math.max(Math.min(limitMs, cap - Date.now()), 1), log, env, proc, memoryEvents });
    const after = stamp(file);
    const copy = keepResult(log, unlinked(cwd, resultFile, freshOf(before, after)));
    return { result, log, copy, ...judge({ result, before, after, resultFile, format,
      minutes, words: lockedWords(criterion), capped,
      secretsOf: () => secrets.secretValues(env), plugin }) };
  }

  const sha256Of = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

  // A result.json of a step that ran, with the members that the judgement reads.
  const ranStep = (data) => data.state === 'ran' &&
    (data.exit === null || Number.isInteger(data.exit)) && typeof data.timed_out === 'boolean' &&
    Array.isArray(data.read_only) && lib.isObject(data.result_file) &&
    (data.exit !== null || data.signal !== null || data.timed_out || data.oom_killed === true);

  // The members of an entry of install of a result.json, as qory writes it.
  const INSTALL_KEYS = new Set(['repository', 'exit', 'signal', 'timed_out', 'ms']);

  // installEntry reports whether entry, an entry of install of a result.json, has the form
  // that qory writes: { repository?, exit, signal, timed_out, ms }, with an exit or a signal
  // unless it timed out.
  const installEntry = (entry) => lib.isObject(entry) &&
    Object.keys(entry).every((key) => INSTALL_KEYS.has(key)) &&
    ['undefined', 'string'].includes(typeof entry.repository) &&
    (entry.exit === null || Number.isInteger(entry.exit)) &&
    (entry.signal === null || Number.isInteger(entry.signal)) &&
    typeof entry.timed_out === 'boolean' && Number.isFinite(entry.ms) &&
    (entry.exit !== null || entry.signal !== null || entry.timed_out);

  // installEnd returns how the installs of data, a result.json of a step that ran, ended, as
  // installs, the install of the step manifest, lists them: null when each ran and none
  // failed, { at, entry } of the one that failed, which is the last, or undefined for a list
  // of another form. An install failed when it timed out, ended on a signal or exited other
  // than 0. Another form is an entry of another form or repository than the manifest's at its
  // place, more entries than the manifest, a failed entry before the last, fewer entries with
  // none failed, or no install while the manifest has one.
  function installEnd(data, installs) {
    const list = data.install;
    if (list === undefined) return installs.length ? undefined : null;
    if (!Array.isArray(list) || list.length > installs.length) return undefined;
    for (const [at, entry] of list.entries()) {
      if (!installEntry(entry) || entry.repository !== installs[at].repository) return undefined;
      if (entry.timed_out || entry.signal !== null || entry.exit !== 0) {
        return at === list.length - 1 ? { at, entry } : undefined;
      }
    }
    return list.length === installs.length ? null : undefined;
  }

  // installLines returns the finding of the failed install of the locked check of criterion:
  // entry, as installEnd returns it, of the install of the step manifest that has command and
  // minutes. The cause is the first of a timeout, a signal and an exit, as exitReason orders
  // them. log is the name of the copy of install.log in .reports/runs/, or null for none.
  function installLines(criterion, { command, minutes }, entry, log) {
    const how = entry.timed_out ? `ran longer than ${minutes} minutes`
      : entry.signal !== null ? `was stopped (signal ${entry.signal})`
        : `exited with ${entry.exit}`;
    return [`Read the install log of ${criterion}, fix why the dependencies did not install, ` +
      'then verify again.', `${lib.cut(command, 100)} ${how}, so the check of ${criterion} did ` +
      `not run.${log ? ` Its output is in .reports/runs/${log}.` : ''}`];
  }

  // readStep returns the judgement of a locked check of criterion from its result in dir,
  // <step results>/<pass>/<id>/, which qory wrote when it ran the check in a step container
  // before the session: { state, findings, reasons, counts, result, sha256, changed, stopped,
  // noResult }. No process starts. place is dir as a line shows it. The Result file is the
  // file result, fresh only when result_file.present is true and its SHA-256 is
  // result_file.sha256. locked is each locked file, { repository, path, sha256, shown, brief,
  // required }, with brief its path shortened for a first line: changed has the finding of
  // each file whose hash in read_only of result.json differs from the lock before or after
  // the check, and of each required file with no hash.
  // A step that qory stopped, or whose Result file qory did not copy, is red with qory's line.
  // A missing or unreadable result.json, or one of another id or of another pass than pass,
  // first or second, is red with noResult true, as is a stopped step. sha256 is the SHA-256 of
  // the result.json that it judged, else null. It copies the log of the step to log, and sets
  // the log of the result to null when it cannot, and for a red check the Result file, as copy of
  // the result. resultFile is the Result file of the step,
  // as the lock has it, and minutes its limit: fromLock is true when the step manifest of the
  // lock gives it. No setting of the session changes that limit, so the line of a timeout
  // names no setting. committed is the path of the Result file shortened for a first line when
  // the commit under review has that file, else null: then its bytes in the step container can
  // be the committed ones, and the check is red. unread is the failed call of git when the
  // look-up of the Result file in that commit failed, and foreign the cause of a step whose
  // repository has no locked file (foreignOf of run): either check is red with no result. A call
  // again reads the same results, so no line asks for one. format is the format of the Result
  // file, which judge reads with its reader. installs is the install of the step manifest,
  // each { repository?, command, minutes }: a step whose install failed is red with no result
  // and installFailed true, with the lines of installLines, and its install.log copied to
  // installLog, which the result has, or null when it cannot. The hashes of the locked files
  // count then too. Its install of another form is red as a result.json of another form.
  // secretsOf returns the secret values of the run, as judge takes it. app is the cause of an
  // app start of the pass that failed (appStart): the check is then red with no result. plugin
  // is the plugin folder, as judge takes it.
  function readStep({
    dir, place, id, pass, criterion, resultFile, format, minutes, fromLock, locked, what, log,
    committed = null, unread = null, foreign = null, installs = [], installLog = null,
    secretsOf = () => [], app = null, plugin,
  }) {
    const check = lockedWords(criterion);
    const Check = `The locked check of ${criterion}`;
    const words = { ...check, noFile: (file) => [check.noFile(file)[0],
      `${file} is the Result file of the step, so no test counts.`],
    timeout: (limit) => [`Make the code that the locked check of ${criterion} runs faster, ` +
      'or report to a member.', `${Check} ran past ` +
      `${fromLock ? `the ${limit} minutes that the lock gives its step`
        : `its limit of ${limit} minutes`}, and qory stopped it.`],
    missing: (exit) => [`Report to a member: the step container lacks a tool that the locked ` +
      `check of ${criterion} needs.`, `The shell exited ${exit}, so the program does not ` +
      'exist or cannot run.'],
    signal: (signal) => [`Fix the code so that the locked check of ${criterion} ends with no ` +
      `signal, or report to a member.\n${Check} ended on the signal ${signal}.`],
    exit: (exit) => [`Fix the code so that the locked check of ${criterion} exits 0, or ` +
      `report to a member.`, `${Check} exited ${exit}, the result file has no failed test, ` +
      'and a check that exits other than 0 is red.'],
    // Agents change no code in Verify, so a failed test is a result with no fix.
    notRun: (file, count, why) => [`${Check} failed: ${count} of its tests did not run after a ` +
      `failure in ${file}${why ? `: ${why}` : ''}.`],
    failed: (failed, tests) => [`${Check} failed: ${failed} of ${tests} tests failed.`] };
    const none = { exit: null, signal: null, timedOut: false, ms: 0 };
    const red = (finding, more) => ({ state: 'red', counts: null, result: none, sha256: null,
      changed: [], log: null, unknown: true, ...found([finding]), ...more });
    if (app) {
      return red([app, `The app did not start, so the locked check of ${criterion} did not ` +
        'run.'], { noResult: true });
    }
    const bytes = regular(path.join(dir, 'result.json'), MAX_STEP_BYTES);
    if (!bytes) {
      let found = true;
      try {
        fs.lstatSync(path.join(dir, 'result.json'));
      } catch {
        found = false;
      }
      return red(words.noResult(place, found ? 'has a result.json that is no regular file of ' +
        `at most ${MAX_STEP_BYTES / 1024 / 1024} MiB` : 'has no result.json'), { noResult: true });
    }
    const sha256 = sha256Of(bytes);
    let data = null;
    try {
      data = JSON.parse(bytes.toString('utf8'));
    } catch {
      // A result.json that is no JSON is red, below.
    }
    if (!lib.isObject(data)) {
      return red(words.noResult(place, 'has a result.json that is no JSON object'),
        { noResult: true, sha256 });
    }
    if (data.id !== id) return red(words.otherStep(place, id), { noResult: true, sha256 });
    if (data.pass !== pass) return red(words.otherPass(place, pass), { noResult: true, sha256 });
    if (data.state === 'stopped' && typeof data.stop === 'string' && data.stop.trim()) {
      return red([qoryLine(data.stop)], { noResult: true, stopped: true, sha256 });
    }
    const other = () => red(words.noResult(place, 'has a result.json of another form'),
      { noResult: true, sha256 });
    // changedOf returns the finding of each locked file whose hash in read_only differs.
    const changedOf = () => {
      const changed = [];
      for (const file of locked) {
        const entry = data.read_only.find((one) => lib.isObject(one) && one.path === file.path &&
          (one.repository === undefined ? null : one.repository) === file.repository);
        if (!entry) {
          if (file.required) changed.push(words.noHash(file.brief, file.shown));
        } else if (entry.before !== file.sha256) {
          changed.push([`Restore ${file.brief}.`,
            `The bytes of ${file.shown} differ from ${what}.`]);
        } else if (entry.after !== file.sha256) {
          changed.push(words.changedBy(file.shown, what));
        }
      }
      return changed;
    };
    const installed = data.state === 'ran' ? installEnd(data, installs) : null;
    if (installed === undefined) return other();
    if (installed) {
      if (!Array.isArray(data.read_only)) return other();
      const output = regular(path.join(dir, 'install.log'), MAX_LOG_BYTES);
      let copy = null;
      try {
        if (output && installLog) {
          fs.writeFileSync(installLog, output);
          copy = installLog;
        }
      } catch {
        // The record then has no install log.
      }
      return red(installLines(criterion, installs[installed.at], installed.entry,
        copy && path.basename(copy)), { noResult: true, sha256, changed: changedOf(),
        installFailed: true, installLog: copy });
    }
    if (!ranStep(data)) return other();
    const copied = regular(path.join(dir, 'log'), MAX_LOG_BYTES);
    try {
      if (copied) fs.writeFileSync(log, copied);
    } catch {
      // The record then has no log.
    }
    const result = { exit: data.exit, signal: data.signal === undefined ? null : data.signal,
      timedOut: data.timed_out, ms: Number.isFinite(data.ms) ? data.ms : 0,
      oomKilled: data.oom_killed === true };
    const kept = { result, sha256, log: copied ? log : null };
    const changed = changedOf();
    const { refused, present } = data.result_file;
    if (typeof refused === 'string' && refused.trim()) {
      return { ...red([qoryLine(refused)]), ...kept, changed };
    }
    if (foreign || unread) {
      return { ...red(foreign ? words.foreign(foreign) : words.unread(unread),
        { noResult: true, sha256, log: kept.log }), changed };
    }
    if (committed) return { ...red(words.committed(committed, resultFile)), ...kept, changed };
    const text = present === true && typeof data.result_file.sha256 === 'string'
      ? regular(path.join(dir, 'result'), MAX_RESULT_BYTES) : null;
    const after = text && sha256Of(text) === data.result_file.sha256
      ? { time: '', sha256: data.result_file.sha256, text: text.toString('utf8') } : null;
    const judged = judge({ result, before: null, after, resultFile, format, minutes, words,
      secretsOf, plugin });
    // qory keeps the step results, so only a red check needs its copy beside the log.
    return { ...judged, ...kept, changed,
      copy: judged.state === 'red' ? keepResult(log, after) : null };
  }

  // capOf returns the time, in milliseconds since the epoch, at which every command of the
  // call of io stops: RESERVE_MS before the cap of the Bash call, counted from the start of
  // this process, or Infinity for a session with no cap. io.callStart replaces the start only
  // in a test. A time is a whole number, as spawnSync takes no other timeout.
  const capOf = (io) => Math.floor(io.callStart === undefined ? performance.timeOrigin
    : io.callStart) + shellCallMax(io.env) - RESERVE_MS;

  // changeWords returns the findings of a fault of the run of command name of a module, which
  // the verb command runs, as planWords does for a kind of the build plan. takes is true when
  // the row takes arguments, so that fewer arguments can make a run shorter.
  const changeWords = (name, takes) => {
    const shorter = takes ? `Give command ${name} fewer arguments.`
      : `Find what keeps command ${name} running, then run it again.`;
    return {
      timeout: (minutes) => [minutes < MOST
        ? `Raise ${raise('fast_checks')}${takes ? ', or give fewer arguments' : ''}.\n` +
          ranPast(minutes)
        : `${shorter}\n${ranPast(minutes)}`],
      capped: () => [shorter, CAPPED],
      error: (why) => ['Start the session again, and report a fault of the harness if it ' +
        'repeats.', `Command ${name} could not start (${why}).`],
      missing: (exit) => [`Install the program of command ${name}, or fix its row.`,
        `The shell exited ${exit}, so the program does not exist or cannot run. The row is ` +
        'in change-commands.json of its module.'],
      signal: (signal) => [`Find what stopped command ${name}, then run it again.`,
        `It ended on the signal ${signal}.`],
      escaped: (count) => [`Report to a member: command ${name} leaves processes running.`,
        `${count === 1 ? '1 process' : `${count} processes`} of the command still ran after ` +
        'SIGKILL.'],
      oom: () => oomOf(name),
    };
  };

  // change runs command, the command of a row of change-commands.json, once in cwd, with args
  // after it as plain arguments of the shell, never as shell text, for at most minutes and
  // never past cap. takes is true when the row takes arguments. It returns
  // { state, findings, result }: green only when it exits 0.
  function change({
    cwd, name, command, args, takes = false, minutes, log, env, minuteMs = 60000,
    cap = Infinity, proc, memoryEvents,
  }) {
    const limitMs = minutes * minuteMs;
    const capped = cap < Date.now() + limitMs;
    const result = execute({ cwd, command, paths: args,
      limitMs: Math.max(Math.min(limitMs, cap - Date.now()), 1), log, env, proc, memoryEvents });
    const reason = exitReason(changeWords(name, takes), result, minutes, capped) ||
      (result.exit === 0 ? null : [`Fix what command ${name} reports in its output, then run ` +
        `it again.\nIt exited ${result.exit}.`]);
    return { state: reason ? 'red' : 'green', ...found(reason ? [reason] : []), result };
  }

  // The first line of a red install command, which running-checks ends as a point.
  const INSTALL_FIX = 'Report to a member that the install command of qory.yaml failed, so ' +
    'no check ran.';

  // fetch runs command, a fetch command of a composed module, or with kind install the
  // install command of qory.yaml, once in cwd, for at most minutes and never past cap, with
  // its output in log, a file of .reports/runs/. when says when it runs, such as "after
  // command add". It returns { state, findings, result }: green only when it exits 0. The fix
  // of a red fetch is a report, and a red install ends the run as a point: each runs once, so
  // a call again runs none.
  function fetch({ cwd, when, command, minutes, log, env, minuteMs = 60000, cap = Infinity,
    proc, memoryEvents, kind = 'fetch' }) {
    const limitMs = minutes * minuteMs;
    const capped = cap < Date.now() + limitMs;
    const result = execute({ cwd, command, paths: [],
      limitMs: Math.max(Math.min(limitMs, cap - Date.now()), 1), log, env, proc, memoryEvents });
    const cause = kind === 'install' ? (text) => [INSTALL_FIX, text]
      : (text) => [`Report to a member that a fetch failed ${when}.`,
        `${text} ${lib.cut(command, 60)} fetches the binaries of the installed versions.`];
    const reason = exitReason({
      timeout: (most) => cause(ranPast(most)),
      capped: () => cause(CAPPED),
      error: (why) => cause(`It could not start (${why}).`),
      missing: (exit) => cause(`The shell exited ${exit}, so the program does not exist or ` +
        'cannot run.'),
      signal: (signal) => cause(`It ended on the signal ${signal}.`),
      escaped: (count) => cause(`${count === 1 ? '1 process' : `${count} processes`} of the ` +
        'command still ran after SIGKILL.'),
      oom: () => cause(`It ${OOM}`),
    }, result, minutes, capped) || (result.exit === 0 ? null
      : cause(`It exited ${result.exit}. Its output is in .reports/runs/` +
        `${path.basename(log)}.`));
    return { state: reason ? 'red' : 'green', ...found(reason ? [reason] : []), result };
  }

  return { targeted, fast, locked, readStep, change, fetch, judge, planWords, relative, capOf,
    RESERVE_MS };
};

module.exports.MAX_STEP_BYTES = MAX_STEP_BYTES;
module.exports.regular = regular;
module.exports.printable = printable;
module.exports.appStart = appStart;
module.exports.appEnd = appEnd;
