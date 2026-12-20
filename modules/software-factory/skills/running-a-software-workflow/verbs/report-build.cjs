// report-build: writes build-report.md, the report of the standard track, from records, and
// the output pull-request.json, which qory's push reads from the outbox. The tables come from
// lib/report-build.cjs, so no agent types a result; checks.cjs check build-report renders
// them again. report-build --drop only removes the output file.
// report-build --fast writes the report of the fast track and the same output file. It takes
// the kind from ## Track of the approved proposal in qory.start_artifacts, the folder that
// qory pulled at the start, not from the artifact folder of the session, which the agent can
// write, and the track of the run from the member track of the inputs file. It proves the
// commits of the run against that kind first (lib/proof.cjs), and with a finding, or with a
// run that is not on the fast track, it writes no file and removes an earlier output file.
// When film pages took pictures in .film/pages/ of the artifact folder, the first section of
// the report of the fast track has a line for each pictured page (lib/report-build.cjs).
// A session of the fast track that made no commit proves the change since qory.branch_base,
// which an earlier run committed, only in step small-change with no open finding (firstRound).
// Otherwise it gets no report, unless ## Left out has more lines for points outside the fast
// track than the newest version of build-report.md has (newOutside of
// lib/report-build.cjs): then the verb writes build-report.md alone, reads no
// submission.md, and removes an earlier output file, because qory has no new commit to send.
// For a work item taken in from a change request (takenIn of lib/build.cjs), the change request
// is there already: the verb writes build-report.md alone, reads no submission.md and no
// qory.outbox, and removes an earlier output file.
// report-build --fast --escalate writes the report of a session of the fast track that goes to
// a member, with ## Escalation at its end, and points.json with the one point of the
// escalation, both in the artifact folder. It finds the cause itself (lib/report-build.cjs,
// escalation): an open finding of a review that the change is not for the track, unless a
// member wrote a note after the pass that went to a member for it, and, once the step has
// ended, a changed file in a sensitive area or any other finding of the proof. It reads no
// submission.md, writes no output file and removes an earlier one. With no cause it prints the
// first line "No case.", writes no file, removes an earlier output file, and exits 0. With the
// member track fast-track and a ## Track with no kind, it writes points.json alone, with the
// one point of the cause track, before any step begins.
// report-build --variables <names>, with or without --fast before it, writes points.json with one
// point run_again for a check that is red because the variables of <names>, one name or more
// split by commas, are not set, with the names as its member variables. It writes no other file
// and removes an earlier output file: the change waits for the variables.
//
// The output file is <outbox>/pull-request/pull-request.json, as JSON
// { title, text, steps }. <outbox> is qory.outbox of the inputs.json of --inputs, an
// absolute path; without one the verb writes no file and exits 3. title and text come from
// .reports/submission.md of the artifact folder, which the agent submission-writer writes:
// the first line is `# <title>`, and the rest is text, whose parts are not checked. After it,
// the text has the part of the sensitive areas that the change of each folder of the run
// touches: "## Sensitive areas", then each area's name as a heading with its files, at most
// 50, and "and <N> more" for the rest (lib/sensitive-areas.cjs); with no area, or no
// qory.branch_base, it has no such part. A checkout that lacks its base exits 3 with the
// fault of the areas. The schema of the type judges the whole text. steps
// lists { commit, step } for each commit of a done row, the commits of base..commit of the
// row, within <base of the first row>..HEAD, oldest first; a commit in two rows goes to the
// later row. Each folder of the run with a row has its own list, from its
// rows in its checkout, and its entries have folder, its name: the working folder first.
// The session writes no target and no member that qory fills. With a text that breaks a rule
// the verb writes no file, removes an earlier output file, and exits 0 with the last line
// "Wrote no file: <N> findings on submission.md.", because the session starts the submission
// writer with them. With an output of more than the size limit of the type,
// which only the list of steps can cause and no step of the session can shorten, it exits 3.
// A ledger report whose list Left out: it cannot read adds one line to ## Left out and stops
// nothing. On every non-zero exit, it removes a regular file at the
// path of the output, so that qory never pushes the text of an earlier run. It writes the
// output file first and build-report.md second, each through a temporary file in its folder
// that it renames into place; a write that fails, or an outbox with a link in it, leaves
// neither file and exits 3 with a fix line.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const git = require('../lib/git.cjs');
const { takeInputs, takeValue } = require('../lib/limits.cjs');
const { SCHEMAS, sizeLimit } = require('../lib/template.cjs');
const { INPUTS_USAGE } = require('./run.cjs');

// The most bytes of submission.md. A step of the output is a ledger row id, which the ledger
// schema limits to 64 characters, below the 128 of the type.
const MAX_FILE = 262144;

const TEXT = 'submission.md';
const TYPE = 'pull-request';
// The file of the points of a session, at the top of the artifact folder.
const POINTS = 'points.json';
const SHOWN = `<outbox>/${TYPE}/${TYPE}.json`;

module.exports = (lib) => {
  const { Context, Missing, OUTBOX_FIX, artifactFolder,
    outboxFolder, outboxLinked, plural, schema, short } = lib;
  const SCHEMA = schema.load(SCHEMAS, 'pull-request');
  const starts = require('../lib/start.cjs')(lib);
  const { areasText, touchedAreas } = require('../lib/sensitive-areas.cjs')(lib);

  // readText returns { title, text } of .reports/submission.md in root, with part, the part of
  // the sensitive areas, after the text, or the findings of a text that is missing or breaks a
  // rule. env is the environment, whose key shapes the check of a secret uses.
  function readText(root, env, part = '') {
    const file = path.join(root, '.reports', 'submission.md');
    let stat;
    try {
      stat = fs.lstatSync(file);
    } catch {
      return { findings: ['Run the agent submission-writer to write .reports/submission.md.' +
        '\nThe file does not exist.'] };
    }
    if (!stat.isFile() || stat.size > MAX_FILE) {
      return { findings: [`Write ${TEXT} as a file of at most ${MAX_FILE / 1024} KB.\nIt is ` +
        'no regular file, or has more bytes.'] };
    }
    const all = fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n');
    const at = all.indexOf('\n');
    const first = at === -1 ? all : all.slice(0, at);
    if (!first.startsWith('# ')) {
      return { findings: [`Start ${TEXT} with the line # <title>.\nIts first line is not one.`] };
    }
    const written = (at === -1 ? '' : all.slice(at + 1)).replace(/^\n+/, '').replace(/\s+$/, '');
    // The part comes first, so that no unclosed comment of the writer's text hides it.
    const value = { title: first.slice(2).trim(),
      text: [part, written].filter(Boolean).join('\n\n') };
    // The finding for a character of the title that qory drops names its code point, so it
    // replaces the pattern finding of the schema for the title.
    const dropped = lib.titleFindings(value.title, `the title of ${TEXT}`);
    const findings = [...(dropped.length ? dropped
      : schema.errors(SCHEMA, value.title, `the title of ${TEXT}`, 'title')),
    ...schema.errors(SCHEMA, value.text, `the text of ${TEXT}`, 'text')];
    // The shared check of the text: the forms of a secret.
    findings.push(...lib.secretFindings({ title: value.title, text: value.text },
      (member) => `the ${member} of ${TEXT}`, env));
    return findings.length ? { findings } : { value };
  }

  // has reports whether the repository has the commit id. A commit that git does not have
  // is a lost row, not a failure; any other failure of git exits 3.
  function has(io, top, id) {
    const ran = git.git(top, ['cat-file', '-e', `${id}^{commit}`], { env: io.env });
    if (ran.error || (ran.status !== 0 && ran.status !== 1 && ran.status !== 128)) {
      throw new Missing('Run report-build in a checkout that git can read.\n' +
        `git cat-file failed: ${String(ran.error ? ran.error.message : ran.stderr).slice(0, 80)}`);
    }
    return ran.status === 0;
  }

  // revList returns the commits of base..end, newest first, or [] when git does not have
  // base or end: a cancelled run can leave the commits of a row on no branch, so the row has
  // no entry. Any other failure of git throws Missing.
  function revList(io, top, base, end) {
    if (!has(io, top, base) || (end !== 'HEAD' && !has(io, top, end))) return [];
    return git.ok(Missing, top, ['rev-list', `${base}..${end}`],
      'Run report-build in a checkout that git can read', { env: io.env })
      .split('\n').filter(Boolean);
  }

  // stepsOf returns [{ commit, step }] as the header lists, for each folder of the run with a
  // row, from the rows of that folder in its checkout (homeFolder of lib/start.cjs): the
  // working folder first, then each other folder in the order of its first row, whose entries
  // also have folder, its name. A row with no folder is of the working folder. A folder whose
  // checkout is gone has no entry.
  function stepsOf(io, top, ledger) {
    const folderOf = (row) => (typeof row.folder === 'string' ? row.folder : '.');
    return [...new Set(['.', ...ledger.steps.map(folderOf)])].flatMap((name) => {
      const rows = ledger.steps.filter((one) => folderOf(one) === name);
      if (!rows.length) return [];
      let at = top;
      if (name !== '.') {
        try {
          at = starts.homeFolder(io, name, 'report-build').cwd;
        } catch (error) {
          if (!(error instanceof Missing)) throw error;
          return [];
        }
      }
      const kept = revList(io, at, rows[0].base, 'HEAD').reverse();
      const owner = new Map();
      for (const row of rows.filter((one) => one.state === 'done')) {
        for (const commit of revList(io, at, row.base, row.commit)) owner.set(commit, row.id);
      }
      return kept.filter((commit) => owner.has(commit)).map((commit) => ({ commit,
        step: owner.get(commit), ...(name === '.' ? {} : { folder: name }) }));
    });
  }

  // dropOutput removes the output file in the outbox of inputs, so qory's push never reads the
  // text of an earlier run. It returns removed, absent with no qory.outbox, or failed after it
  // prints the fix; quiet prints no fix for a fault of inputs, which the verb reports itself.
  function dropOutput(io, inputs, quiet) {
    let outbox;
    try {
      outbox = outboxFolder(inputs && path.resolve(io.cwd, inputs));
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      if (!quiet) io.err.write(`${error.message}\n`);
      return 'failed';
    }
    if (!outbox) return 'absent';
    const link = outboxLinked(outbox, TYPE);
    if (link) {
      io.err.write('Remove the link in the path of the outbox by hand.\n' +
        `${short(link, 60)} is a link, so the verb removed no file.\n`);
      return 'failed';
    }
    const target = path.join(outbox, TYPE, `${TYPE}.json`);
    try {
      if (!fs.lstatSync(target).isFile()) return 'absent';
      fs.rmSync(target);
      return 'removed';
    } catch (error) {
      if (error.code === 'ENOENT') return 'absent';
      io.err.write(`Remove ${short(target, 60)} by hand.\nIt is the output file of an ` +
        `earlier run, and the verb could not delete it: ${error.code || error.message}.\n`);
      return 'failed';
    }
  }

  // makeFolder returns the path of the output file, after it makes the folder of the type. It
  // throws Missing when the outbox has a link in it, before and after it makes the folder.
  function makeFolder(outbox) {
    const folder = path.join(outbox, TYPE);
    const refuse = (link) => new Missing('Remove the link in the path of the outbox.\n' +
      `${short(link, 60)} is a link.`);
    let link = outboxLinked(outbox, TYPE);
    if (link) throw refuse(link);
    try {
      fs.mkdirSync(folder, { recursive: true });
    } catch (error) {
      throw new Missing(`Make ${short(folder, 60)} a folder that you can write.\n` +
        `It could not be created: ${error.code || error.message}.`);
    }
    link = outboxLinked(outbox, TYPE);
    if (link) throw refuse(link);
    return path.join(folder, `${TYPE}.json`);
  }

  // writeAll writes each of files, { target, body }, through a temporary file in the folder
  // of its target, then renames them into place in order. A failure removes the temporary
  // files and each renamed file, and throws Missing with the fix.
  function writeAll(files) {
    const pending = [];
    const placed = [];
    let current = files[0].target;
    try {
      const temps = files.map(({ target, body }, at) => {
        current = target;
        fs.mkdirSync(path.dirname(target), { recursive: true });
        const temp = path.join(path.dirname(target),
          `.${path.basename(target)}.${process.pid}.${at}.tmp`);
        pending.push(temp);
        fs.writeFileSync(temp, body, { flag: 'wx' });
        return temp;
      });
      files.forEach(({ target }, at) => {
        current = target;
        fs.renameSync(temps[at], target);
        pending.splice(pending.indexOf(temps[at]), 1);
        placed.push(target);
      });
    } catch (error) {
      for (const file of [...pending, ...placed]) fs.rmSync(file, { force: true });
      throw new Missing(`Make ${short(path.basename(current), 40)} a file that you can write, ` +
        'then run report-build again.\n' +
        `The write to ${short(current, 80)} failed with ${error.code || error.message}, so ` +
        'the verb left no file.');
    }
  }

  // proved returns what lib.prove returns for the commits of the run and the kind of the fast
  // track of the approved proposal in qory.start_artifacts, with that kind as kind. The run is
  // on the fast track only when the member track of the inputs file is fast-track and ## Track
  // has a kind (lib/plan.cjs). It throws Missing for a proposal that is missing or in no pulled
  // folder, and for a run on the standard track. With escalating and the member track
  // fast-track, a ## Track with no kind returns { kind: null } and proves nothing. The change
  // since qory.branch_base counts when the session has no commit only in the first round of
  // dataOf() (firstRound).
  function proved(io, inputs, top, dataOf, escalating = false) {
    const file = path.resolve(io.cwd, inputs);
    const planned = starts.planIo(io, undefined, starts.readStart(io.cwd, file, io.env));
    if (!planned.pinned) {
      throw new Missing('Run report-build --fast in a run that pulled its artifacts.\n' +
        'The inputs file has an empty qory.start_artifacts, so the proposal is unknown.');
    }
    const folder = planned.artifacts[0];
    const context = new Context(folder, 'check', io.home, folder);
    context.plugin = io.plugin;
    context.inputs = file;
    context.workingFolder = top;
    const track = lib.proposalTrack(context, planned.track);
    if (!track) {
      throw new Missing('Pull the proposal, then run report-build --fast again.\n' +
        'The pulled artifacts have no proposal, so the track of the run is unknown.');
    }
    if (!track.fast && escalating && planned.track === lib.TRACK_LISTS.track) {
      return { kind: null };
    }
    if (!track.fast) {
      throw new Missing('Run report-build without --fast.\nThe run is on the standard track: ' +
        'track of inputs.json is not fast-track, or ## Track has no kind.');
    }
    return { ...lib.proveTrack({ cwd: io.cwd, env: io.env, inputs: file, track,
      branch: firstRound(dataOf()) }), kind: track.kind };
  }

  // firstRound reports whether the newest step of data is small-change, with no open finding:
  // a session in a later round, or of a point of feedback, that made no commit made no change.
  const firstRound = (data) => (data.ledger.steps.at(-1) || {}).id === lib.TRACK_STEP &&
    !(data.round && data.round.findings.length);

  // gathered returns { root, top, data } for the verb: the artifact folder, the checkout and
  // what gatherReport returns. It throws Missing with no build ledger.
  function gathered(io, inputs) {
    const root = artifactFolder(io);
    const top = git.top(Missing, io.cwd, io.env);
    const context = new Context(root, 'check', io.home, root);
    context.workingFolder = top;
    const data = lib.gatherReport({ context, cwd: top, env: io.env,
      inputs: inputs && path.resolve(io.cwd, inputs), kinds: io.registry().finding_kinds,
      plugin: io.plugin });
    if (!data) {
      throw new Missing('Run checks.cjs resume first.\n.reports/build-ledger.json does not exist.');
    }
    return { root, top, data };
  }

  // escalate writes the report of a session that goes to a member, and points.json with its
  // one point, after it removed an earlier output file: qory sends no pull request for this
  // session. The report is written first, so that points.json is the newest file of the
  // session. No case is an answer, not a failure: the first line "No case." and exit 0.
  // A ## Track with no kind writes points.json alone: the session began no step, so it has no
  // build ledger and no report.
  function escalate(io, inputs) {
    let gather = null;
    const proof = proved(io, inputs, git.top(Missing, io.cwd, io.env),
      () => (gather = gathered(io, inputs)).data, true);
    const { root, data } = gather || { root: artifactFolder(io), data: null };
    const found = lib.escalation(data, proof.kind, proof);
    if (!found) {
      dropOutput(io, inputs, true);
      io.print(['No case.\nThe proof of the kind has no finding, and no open finding of a ' +
        'review says that the change is not for the track' + (lib.answered(data)
        ? ', or a member wrote a note after the pass that went to a member for it.' : '.') +
        (data.ledger.steps.some((row) => row.state === 'running')
          ? ' The step is running, so the proof is no case yet.' : '')],
      'Wrote no file: the run has no cause for an escalation.');
      return 0;
    }
    if (dropOutput(io, inputs) === 'failed') return 3;
    const point = { text: found.text, action: 'run_again' };
    const report = data ? [{ target: path.join(root, lib.BUILD_REPORT_FILE),
      body: lib.renderFast(data, proof.kind, found, lib.picturedPages(root)) }] : [];
    writeAll([...report,
      { target: path.join(root, POINTS), body: `${JSON.stringify([point], null, 2)}\n` }]);
    // The last line is cut at its length, so it names the case and not the text of the point.
    io.print([], `Wrote ${report.length ? `${lib.BUILD_REPORT_FILE} and ` : ''}${POINTS} ` +
      `for the case ${found.cause}.`);
    return 0;
  }

  // alone writes report, the file build-report.md, and no output file, for the cause why: a
  // work item taken in from a change request, or a session of the fast track that made no
  // commit while the report has a request outside the fast track that the newest version
  // lacks: qory has no new commit to send, and the member sees the request as not built.
  function alone(io, inputs, report, why) {
    if (dropOutput(io, inputs) === 'failed') return 3;
    writeAll([report]);
    io.print([], `Wrote ${lib.BUILD_REPORT_FILE} and no output file: ${why}.`);
    return 0;
  }

  // build writes the two files. On the fast track the proof comes before the text, so that a
  // session with no commit reads no submission.md.
  function build(io, inputs, fast) {
    const { root, top, data } = gathered(io, inputs);
    const outbox = data.taken ? null : outboxFolder(inputs && path.resolve(io.cwd, inputs));
    if (!data.taken && !outbox) {
      throw new Missing(`${OUTBOX_FIX}\nThe inputs file has no qory.outbox.`);
    }
    let kind;
    const rendered = () => ({ target: path.join(root, lib.BUILD_REPORT_FILE),
      body: fast ? lib.renderFast(data, kind, null, lib.picturedPages(root))
        : lib.renderReport(data) });
    if (fast) {
      const proof = proved(io, inputs, top, () => data);
      kind = proof.kind;
      if (proof.empty === true && lib.newOutside(data)) {
        return alone(io, inputs, rendered(), 'the session made no commit');
      }
      if (proof.findings.length) {
        io.print(proof.findings, `Wrote no file: the proof of the kind has ` +
          `${plural(proof.findings.length, 'finding')}.`);
        return 1;
      }
    }
    if (data.taken) {
      return alone(io, inputs, rendered(), 'the work item is a change request');
    }
    // The findings on the text are for the submission writer, so the call exits 0, and still
    // removes an earlier output file. The bases of the areas come from inputs.json of the
    // harness home, which no session can write, as matrix reads them. Outside a run, or with
    // no qory.branch_base there, the text has no part of the sensitive areas: matrix of Verify
    // then stops the run.
    // shortcut: the part of the areas counts toward the 20000 characters of the text, so many
    // areas of long paths leave a finding that the writer cannot fix by shortening its text;
    // replace it when a change that large is seen.
    const qory = starts.homeQory(io, 'report-build');
    const got = readText(root, io.env, qory ? areasText(touchedAreas(io, { qory, root, top,
      inputs: starts.homeInputs(io, 'report-build').file, head: git.head(top, io.env) })) : '');
    if (got.findings) {
      dropOutput(io, inputs, true);
      io.print(got.findings, `Wrote no file: ${plural(got.findings.length, 'finding')} ` +
        `on ${TEXT}.`);
      return 0;
    }
    const steps = stepsOf(io, top, data.ledger);
    const body = `${JSON.stringify({ title: got.value.title, text: got.value.text, steps })}\n`;
    const limit = sizeLimit(TYPE, lib);
    const bytes = Buffer.byteLength(body);
    if (bytes > limit) {
      throw new Missing('Build the change in fewer commits: steps has ' +
        `${steps.length} entries and the output ${bytes} bytes.\n${SHOWN} has at most ` +
        `${limit} bytes, and no step of the session can shorten the list of commits.`);
    }
    const target = makeFolder(outbox);
    writeAll([{ target, body }, rendered()]);
    io.print([], `Wrote ${lib.BUILD_REPORT_FILE} and ${SHOWN}.`);
    return 0;
  }

  // run removes an earlier output file on every non-zero exit, a thrown Missing included.
  function run(io, inputs, fast, escalating) {
    let status;
    try {
      status = escalating ? escalate(io, inputs) : build(io, inputs, fast);
    } catch (error) {
      dropOutput(io, inputs, true);
      throw error;
    }
    if (status !== 0) dropOutput(io, inputs, true);
    return status;
  }

  // notSet returns the text of the point of names: "A is not set.", "A and B are not set." or
  // "A, B and C are not set.".
  const notSet = (names) => (names.length === 1 ? `${names[0]} is not set.`
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)} are not set.`);

  // waitFor writes points.json with the one point of names, the variables that are not set,
  // after it removed an earlier output file: qory sends no pull request for this session.
  function waitFor(io, inputs, names) {
    if (dropOutput(io, inputs) === 'failed') return 3;
    const point = { text: notSet(names), action: 'run_again', variables: names };
    writeAll([{ target: path.join(artifactFolder(io), POINTS),
      body: `${JSON.stringify([point], null, 2)}\n` }]);
    io.print([], `Wrote ${POINTS}: ${point.text}`);
    return 0;
  }

  // drop removes the output file and nothing else, for an end of a session that is not
  // ready, after an earlier report-build wrote the file.
  function drop(io, inputs) {
    const state = dropOutput(io, inputs);
    if (state === 'failed') return 3;
    io.print([], state === 'removed' ? 'Removed the output file.'
      : `No output file at ${SHOWN} to remove.`);
    return 0;
  }

  // parse returns { dropping, fast, escalating, variables, inputs, other } of the arguments of
  // the verb: --fast is the first argument, as --drop is, and the verb takes only one of them.
  // --escalate comes right after --fast. variables is the list of names of --variables, empty
  // when it has no value, so that check points refuses the point, else undefined.
  function parse(what, rest) {
    const dropping = what === '--drop';
    const fast = what === '--fast';
    const escalating = fast && rest[0] === '--escalate';
    const { value, rest: more } = takeValue((dropping || fast
      ? rest.slice(escalating ? 1 : 0) : [what, ...rest]).filter((one) => one !== undefined),
    '--variables');
    const variables = value === undefined ? undefined : (value ? value.split(',') : []);
    const { inputs, rest: other } = takeInputs(more);
    return { dropping, fast, escalating, variables, inputs, other };
  }

  return {
    'report-build': {
      usage: ['report-build --inputs <path>', 'report-build --fast --inputs <path>',
        'report-build --fast --escalate --inputs <path>',
        'report-build [--fast] --variables <name>[,<name>...] --inputs <path>',
        'report-build --drop --inputs <path>'],
      args: (io, what, rest) => {
        const { dropping, inputs, other } = parse(what, rest);
        const why = inputs === null ? INPUTS_USAGE : other.length && (dropping
          ? 'Give report-build --drop only --inputs, with a path.'
          : 'Give report-build only --inputs, with a path, or --fast or --drop first, then ' +
            '--inputs.');
        if (why) dropOutput(io, inputs, true);
        return why || null;
      },
      run: (io, what, rest) => {
        const { dropping, fast, escalating, variables, inputs } = parse(what, rest);
        if (variables) return waitFor(io, inputs, variables);
        return dropping ? drop(io, inputs) : run(io, inputs, fast, escalating);
      },
    },
  };
};
