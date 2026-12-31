// scope and freeze: the write scope of a step, and the commit that freezes the step after a
// scan for keys. The write scope is the Files of the step's deliverable in the newest pulled
// build plan, for a fix the Files of every deliverable, and for --plan, the call of qory's
// push step, the Files of every deliverable too: a push has the commits of every step. With
// the base from --inputs, a path of a commit since the base is judged by the Files of the
// deliverable and of each deliverable before it in the build plan, as the commits freeze the
// earlier steps, and in a later pass of a deliverable, of each one that the session froze
// (lastFrozen); a path that is also changed now, by the step. Without --inputs, the step
// judges every changed path, committed or not. No file
// has a separate rule: qory.yaml, a hook program or a module counts as any path. A changed
// path under .qory counts as none, because qory leaves .qory out of its commit, and freeze
// does not commit it. A path under .qory in a commit since the base counts as outside the
// scope, because qory pushes that commit as it is. The base is the start commit of the
// checkout in inputs.json, else --base (lib/start.cjs). With a base, scope and freeze scan
// each commit since the base for keys: its files, its message and its headers. Without one,
// freeze scans every commit that no remote branch has. freeze requests no push: qory pushes
// after each session. On a checkout with no change, such as qory's clean copy of the commits,
// freeze makes no commit, and ends by the checks of the commits alone. scope <step> and
// freeze <step> exit 0 with findings, because the session acts on them: their last line then
// starts with "Froze nothing" or "Checked". scope --plan, qory's scope check, and freeze
// --plan exit 1 with findings. When
// the run is on the fast track, scope and freeze prove the commits against the kind of ## Track
// of the approved proposal, in place of the Files of a build plan (lib/proof.cjs). The run is
// on the fast track only when the member track of the inputs.json of --inputs is fast-track
// and that ## Track has a kind (lib/plan.cjs). The proof reads only commits, so freeze
// commits nothing on the fast track, and for freeze and for scope <step> an uncommitted change
// is a finding.
// freeze of a deliverable fails when no path of its Files differs between the tree that it
// commits and the tree where the step began, by the build ledger, nor the tree of
// qory.branch_base, where the work branch starts: the deliverable is not built. When that
// check cannot run, freeze prints why before its result (notBuilt).
// scope --plan, the call of qory's push step on a clean copy, reads only the commits.
// With no build plan the write scope is empty, and one commit still passes on a track other
// than the fast track: the revert of an attempt (verbs/revert-attempt.cjs). It is the only
// commit since the base, its one parent is the base, and its tree is the tree of
// qory.branch_base in the inputs.json of --inputs, which no agent can write. The check compares
// the two tree ids, so it needs no object of the commit of qory.branch_base. In a folder other
// than the working folder, and in the working folder as the folder of the source, the tree is
// that of the base of the attempt's first row there in the build ledger, as revert-attempt
// restores it (revertTree). The scan for keys reads that commit as any other.
// On a work item that was taken in from a change request, the scope of each step but checks,
// and of --plan, also has the files that differ between qory.branch_base and the start commit:
// the files of the change request, also with no build plan. A build plan with no deliverable
// there adds each path that one targeted row matches, for checks too: no row has the path of
// an acceptance check.
// With --folder <name>, which needs --inputs, scope and freeze check the folder of that name in
// qory.change_requests of inputs.json: the Files of its rows in the build plan, and the member
// branch_base of its entry. In a session they run in its checkout below the working folder; in
// qory's scope check of that folder, in the clone of it (namedFolder of lib/start.cjs). On the
// fast track the proof reads that checkout and that member. In the folder of a named change
// request, which no build plan has rows in, --plan allows the files of that change request and
// the conflicts of the merge of its base: the fixes of resolve-conflicts and
// fix-failed-checks there.
// With --clone <folder>, an absolute path, scope --plan checks the clone there as it does with
// the clone as its working folder, relative paths of the other options included. qory starts
// the check in another folder, because a version manager picks the node that runs it by a
// file of the working folder, and a commit can have that file.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const git = require('../lib/git.cjs');
const { limits } = require('../lib/limits.cjs');
const secrets = require('../lib/secrets.cjs');
const { ARTIFACTS_USAGE, FOLDER_NAME } = require('../lib/start.cjs');
const { INPUTS_USAGE } = require('./run.cjs');

// The author and committer of a frozen commit, as qory's commit of what an agent left.
const AUTHOR = { name: 'qory', email: 'qory@localhost' };
// The most commits that freeze scans for keys.
const MOST_COMMITS = 500;
// The largest file that freeze scans for keys: a larger one is a finding.
const MAX_BLOB = 16 * 1024 * 1024;
// The mode of a gitlink, the entry of a repository inside the checkout.
const GITLINK = '160000';
// The modes of a regular file in git.
const REGULAR = new Set(['100644', '100755']);

// The lines after a committed path outside the scope: the path must leave the commits, and
// git restore brings the path back as it was before it came in, or removes it when it was
// not there, in the index and the file system. A reset drops the commit that a row of the
// build ledger records, and a push that qory made cannot be redone: a member decides.
// Each line prints indented by two spaces after a finding, so each has at most 98 characters.
const EXAMPLE = 'For example: git reset --soft <c>, git restore -s <c> -SW -- <path>, commit\n' +
  '(<c>: before the path).';
const REPORT = 'If the path is in a frozen or pushed commit, report to a member.';
const NO_PLAN = 'Push a build plan before you change files: this session started with none, so ' +
  'its scope is empty.';

// The options of scope and freeze that take a value, each with the line of a wrong value.
const VALUES = {
  '--base': 'Give --base once, with the full id of the start commit.',
  '--inputs': INPUTS_USAGE,
  '--artifacts': ARTIFACTS_USAGE,
  '--folder': 'Give --folder once, with the name of a folder of the run.',
  '--clone': 'Give --clone once, with the absolute path of the folder of the clone.',
};

// isFolder reports whether file is a folder, or a link to one.
function isFolder(file) {
  try {
    return fs.statSync(file).isDirectory();
  } catch {
    return false;
  }
}

// STEPS returns the first line of wrong arguments of verb, scope or freeze: the ids of a step.
const STEPS = (verb) => `Give ${verb} deliverable:d-<N>, fix:f<N>, fix:p<N>, checks, --plan or, ` +
  'fast track only, small-change.';

module.exports = (lib) => {
  const { Missing, cut, plural, quote } = lib;
  const starts = require('../lib/start.cjs')(lib);

  // fitted returns line(quote(name)) with name cut so that the line has at most width
  // characters, 100 by default, down to 6 characters of the name.
  function fitted(name, line, width = 100) {
    let text = line(quote(name));
    for (let size = 80; text.length > width && size > 6; size -= 1) {
      text = line(quote(cut(name, size)));
    }
    return text;
  }

  // keyValues returns the values of scanValues of lib/secrets.cjs for io, with the key shapes,
  // for the scan for keys of scope and freeze. It throws the Missing of an inputs.json or a
  // qory.key_shapes that cannot be used: no scan runs without the shapes that the deployment
  // adds.
  function keyValues(io) {
    const got = secrets.scanValues(io.env);
    if (got.problem) throw new Missing(got.problem[0], [got.problem[1]]);
    return got.values;
  }

  // options returns { step, plan, base, inputs, artifacts, folder, clone } of the arguments of
  // scope or freeze, each option undefined when it is not given, or { problem }, the line of wrong
  // arguments. --folder needs --inputs, whose qory.change_requests lists the folders, and only
  // scope --plan takes --clone.
  function options(io, verb, args) {
    const got = { step: null, plan: false };
    for (let at = 0; at < args.length; at += 1) {
      const arg = args[at];
      const name = arg && arg.startsWith('--') ? arg.slice(2) : null;
      if (Object.hasOwn(VALUES, arg) && (arg !== '--clone' || verb === 'scope')) {
        const value = args[at + 1];
        at += 1;
        if (got[name] !== undefined || typeof value !== 'string' || !value ||
          value.startsWith('-') || (arg === '--base' && !git.COMMIT.test(value)) ||
          (arg === '--folder' && !FOLDER_NAME.test(value)) ||
          (arg === '--clone' && !(path.isAbsolute(value) && isFolder(value)))) {
          return { problem: VALUES[arg] };
        }
        got[name] = value;
      } else if (arg === '--plan' && !got.plan) {
        got.plan = true;
      } else if (got.step === null && lib.STEP.test(arg || '')) {
        got.step = arg;
      } else {
        // The cause prints indented by two spaces, so it has at most 98 characters.
        const shown = secrets.shown(String(arg), secrets.secretValues(io.env));
        return { problem: `${STEPS(verb)}\n` +
          `${fitted(shown, (name) => `${name} is none of them, nor --base, --inputs, ` +
            `--artifacts${verb === 'scope' ? ', --folder or --clone' : ' or --folder'}.`, 98)}` };
      }
    }
    if ((got.step === null) === !got.plan) {
      return { problem: `Give ${verb} either the id of a step or --plan.\n` +
        'A step is deliverable:d-<N>, fix:f<N>, fix:p<N>, checks or, fast track only, ' +
        'small-change.' };
    }
    if (got.folder !== undefined && got.inputs === undefined) {
      return { problem: 'Give --folder with --inputs <path>.' };
    }
    if (got.clone !== undefined && !got.plan) return { problem: 'Give --clone with --plan.' };
    return got;
  }

  // placeOf returns the folder of the call, as namedFolder of lib/start.cjs returns it for the
  // --folder of given: '.' and io.cwd without one.
  const placeOf = (io, verb, given) => starts.namedFolder(io, given.inputs, given.folder, verb);

  // offTrack returns the line of wrong arguments for the step small-change in a run that is
  // not on the fast track, else null. Only the fast track has that step: on the standard
  // track, no row of a build plan has it, so no Files judge it.
  function offTrack(io, verb, given) {
    if (given.step !== 'small-change' || fastTrack(io, given)) return null;
    return `Give ${verb} small-change only on the fast track.\n` +
      (given.inputs === undefined ? 'With no --inputs, the run is on the standard track.'
        : 'The run is on the standard track: track of inputs.json is not fast-track, or ' +
          '## Track has no kind.');
  }

  // revertOnly reports whether the commits since base are one commit with base as its one
  // parent and tree as its tree: the commit that revert-attempt makes on the start commit.
  function revertOnly(io, top, base, tree) {
    const fix = 'Run the check again';
    const commits = git.unpushed(Missing, top, io.env, base, 1);
    if (commits.length !== 1) return false;
    const [, ...parents] = git.ok(Missing, top, ['rev-list', '--parents', '-n', '1', commits[0]],
      fix, { env: io.env }).trim().split(' ');
    return parents.length === 1 && parents[0] === base && git.ok(Missing, top,
      ['rev-parse', `${commits[0]}^{tree}`], fix, { env: io.env }).trim() === tree;
  }

  // ledgerSteps returns the rows of the build ledger of the artifact folder of planned, or
  // null: .reports/build-ledger.json, which resume copies from the newest stored version, else
  // the newest stored version.
  function ledgerSteps(planned) {
    try {
      const root = lib.artifactFolder(planned);
      const copy = lib.readLedger(root);
      const stored = copy ? null : new lib.Context(root, 'check', null)
        .newest('build-ledger', 'build-ledger.json');
      const steps = copy ? copy.steps : stored && JSON.parse(stored.text).steps;
      return Array.isArray(steps) ? steps : null;
    } catch (error) {
      if (!(error instanceof Missing) && !(error instanceof SyntaxError)) throw error;
      return null;
    }
  }

  // revertTree returns the tree that the revert of an attempt restores in the folder name, as
  // revert-attempt does, or null: in a folder other than the working folder, and in the
  // working folder as the folder of the source, that of the base of the attempt's first row
  // there (attemptBase of lib/feedback.cjs), when the checkout has it before HEAD, as
  // revert-attempt requires, else that of qory.branch_base.
  function revertTree(io, planned, top, start, name) {
    if (name === '.' && start.source !== true) {
      return start.branchBase ? start.branchBase.tree : null;
    }
    const steps = ledgerSteps(planned);
    const head = git.head(top, io.env);
    const base = steps && lib.attemptBase(steps, name, head, lib.TRACK_STEP);
    const got = base && git.git(top, ['rev-parse', '--verify', '-q', `${base}^{tree}`],
      { env: io.env });
    return got && got.status === 0 && git.git(top, ['merge-base', '--is-ancestor', base, head],
      { env: io.env }).status === 0 ? got.stdout.trim() : null;
  }

  // builtOn returns the commit that Build's first step in the folder name started on, when it
  // is base or a commit before it, else null: the base of the first row of that folder in the
  // build ledger of the artifact folder of planned whose base is so (ledgerSteps). A row with no
  // folder is of the working folder, '.'. A ledger that cannot be read has no row.
  function builtOn(io, planned, top, base, name) {
    const row = (ledgerSteps(planned) || []).find((one) => lib.isObject(one) &&
      (typeof one.folder === 'string' ? one.folder : '.') === name &&
      typeof one.base === 'string' && /^[0-9a-f]{40,64}$/.test(one.base) &&
      git.git(top, ['merge-base', '--is-ancestor', one.base, base], { env: io.env })
        .status === 0);
    return row ? row.base : null;
  }

  // lastFrozen returns the step whose Files, with those of each deliverable before it, judge
  // the committed paths of step, a deliverable step: the last in the build plan of step and of
  // the deliverables that the session of its running row ended done, by the build ledger of
  // io. So a later pass of d-1 takes the commit of d-2. After a fix, whose scope is the Files of
  // each deliverable, it is the last one of the plan. A forged row takes no path outside the
  // build plan, whose Files are the scope of qory's push.
  function lastFrozen(io, plan, step) {
    const steps = (ledgerSteps(io) || []).filter(lib.isObject);
    const row = steps.findLast((one) => one.id === step && one.state === 'running');
    const done = new Set(steps.filter((one) => row && one.state === 'done' &&
      one.run === row.run && one.session === row.session).map((one) => one.id));
    const fixed = [...done].some((id) => /^fix:/.test(id));
    const last = plan.deliverables.map(({ id }) => `deliverable:${id}`)
      .findLast((id) => fixed || id === step || done.has(id));
    return last || step;
  }

  // alsoOf returns what a write scope allows besides the Files of plan, a function of a path:
  // with start.source, the files of the change request, which differ between start.branchBase
  // and the commit that Build's first step in the folder name started on (builtOn), else base,
  // the start commit, but for the step checks, and the paths of the targeted rows of a plan
  // with no deliverable. A file that a run of Build committed is not one of the change
  // request, nor is a file of a later push of the person. A checkout that lacks
  // qory.branch_base gives no file. qory gives no head of the change request as a member took
  // it in. In the folder of a named change request, which no build plan has rows in, --plan
  // (step null), the check of a fix of resolve-conflicts or fix-failed-checks, allows the same
  // files, and the conflicts of merge, the merge of the base (conflicts of lib/git.cjs).
  function alsoOf(io, planned, work, start, base, plan, step, name, merge, why) {
    if (fastChecks(plan, step, start)) {
      return (file) => Boolean(lib.checkRow(plan, { criterion: 'it', path: file }).command) &&
        !why(file);
    }
    const named = start.named && step === null;
    if (!start.source && !named) return () => false;
    const from = start.branchBase && start.branchBase.tree;
    const has = base && from && step !== 'checks' &&
      git.git(work.top, ['cat-file', '-e', `${from}^{tree}`], { env: io.env }).status === 0;
    const upTo = has ? builtOn(io, planned, work.top, base, name) || base : null;
    const own = new Set([...(has ? treeChanges(io, work.top, from, upTo).map((one) => one.file)
      : []), ...(named ? git.conflicts(work.top, io.env, merge) : [])]);
    const bare = !plan.none && !plan.deliverables.length;
    return (file) => own.has(file) ||
      (bare && Boolean(lib.checkRow(plan, { criterion: 'it', path: file }).command));
  }

  // fastChecks reports whether step is the step checks of write-acceptance-checks on the fast
  // track, or null, the --plan of qory's push of that run, by the workflow of the run's
  // inputs.json, which no agent writes: its scope is each path that a targeted row of the
  // approved proposal matches, and it freezes as with a plan.
  const fastChecks = (plan, step, start) => Boolean(plan.fast) &&
    (step === 'checks' || step === null) && start.workflow === 'write-acceptance-checks';

  // contextOf returns the Context of the artifact folder of planned, as planIo returns it, for
  // the call of given: the check of the fast track reads the proposal and the lists there.
  function contextOf(io, given, planned) {
    const folder = planned.artifacts[0];
    const context = new lib.Context(folder, 'check', io.home, folder);
    context.plugin = io.plugin;
    context.inputs = given.inputs === undefined ? null : path.resolve(io.cwd, given.inputs);
    context.workingFolder = git.top(Missing, io.cwd, io.env);
    return context;
  }

  // rewritable returns a function that reports whether the step checks may write file, a path at
  // the base, again, in the working folder: the run's repository, whose checks a lock has with no
  // repository. In a session, it is the file of a check of the lock that counts, as lockedChecks
  // of lib/proof.cjs pulls it. qory's check before the push, scope --plan, has no network and not
  // that lock, since qory.start_artifacts has only approved versions: there it is a file that the
  // work branch added, one that the tree of qory.branch_base in inputs.json lacks. So the push
  // takes no change to a test of the base. In a work item taken in from a change request, a file
  // that the branch added can be a person's, so it is none. modes returns the paths of a tree, as
  // in newChecks.
  function rewritable(io, given, planned, work, start, place, modes) {
    if (place.name !== '.') return () => false;
    if (given.step !== null) {
      const { locked } = lib.proposalTrack(contextOf(io, given, planned), start.track, io,
        'scope');
      const files = new Set(locked().map((one) => one.path));
      return (file) => files.has(file);
    }
    const tree = start.branchBase && !start.source ? start.branchBase.tree : null;
    if (!tree || git.git(work.top, ['cat-file', '-e', `${tree}^{tree}`], { env: io.env })
      .status !== 0) return () => false;
    const base = modes(tree);
    return (file) => !base.has(file);
  }

  // newChecks returns why(file): the line of a path that fastChecks may not take, though a
  // targeted row matches it, or null. Each check of the fast track is a regular file outside
  // the sensitive areas of the track (trackLists), as implement-fast-track's proof reads them:
  // the commits of write-acceptance-checks become the run's start, which that proof never
  // reads. The file is new, or one of again, which the step may write again (rewritable). Another
  // path at from, the base, is refused, a deleted one included. A path in now, the paths changed
  // now, is read on disk, any other in the tree of HEAD. Each line follows a finding, indented by
  // two spaces, so it has at most 98 characters.
  function newChecks(io, given, planned, work, from, paths, now, start, place) {
    const values = secrets.secretValues(io.env);
    const modes = (commit) => new Map((commit && paths.length ? git.names(git.ok(Missing,
      work.top, ['ls-tree', '-r', '-z', '--full-tree', commit, '--', ...paths],
      'Run scope again', { env: io.env, raw: true })) : []).filter((one) => one.text)
      .map((one) => [one.text.slice(one.text.indexOf('\t') + 1), one.text.split(' ')[0]]));
    const before = modes(from);
    const again = before.size ? rewritable(io, given, planned, work, start, place, modes) : null;
    const head = modes(work.commit);
    const areas = lib.trackLists(contextOf(io, given, planned)).areas;
    const regular = (file) => {
      if (!now.has(file)) return REGULAR.has(head.get(file));
      try {
        return fs.lstatSync(path.join(work.top, file)).isFile();
      } catch {
        return false;
      }
    };
    return (file) => {
      const line = (text) => fitted(secrets.shown(file, values), text, 98);
      if (before.has(file) && !again(file)) {
        return line((name) => `${name} is at the base: a check of the fast track is a new file ` +
          'or a locked one.');
      }
      if (!regular(file)) {
        return line((name) => `${name} is no regular file: each check of the fast track is one.`);
      }
      const area = lib.areaOf(file, areas);
      return area ? line((name) => `${name} is in the sensitive area ${quote(area.name)} ` +
        `(${quote(area.pattern)}).`) : null;
    };
  }

  // inScope returns { work, plan, scope, committedScope, counted, outside, committedOutside,
  // base, merge, request, name, step, changedNow, narrow, revert, branchBase, checks } for the
  // options of verb: counted is each changed path that scope judges, and outside the ones that the
  // write scope lacks. request is true when the files of the change request are the whole
  // scope. name is the name of the folder of --folder, '.' without one. With a base, the paths
  // of the commits since the base count too. With the base from --inputs, narrow is true for a
  // deliverable step, and committedScope, the Files of that deliverable and of each one before
  // it in the build plan (lastFrozen), judges the committed paths; in every other case,
  // committedScope is scope. A path that is also changed now is judged by scope.
  // committedOutside is the set of the outside paths that no change now has. A path under .qory
  // is outside. revert is true when the commits since the base are the revert of an attempt, as
  // revertOnly finds it with the tree of revertTree, in a run with no build plan on a track
  // other than the fast track: then no path of that commit is outside, and a path that is
  // changed now is judged by scope as ever. branchBase is qory.branch_base of the inputs.json
  // of --inputs, or null, and merge the merge of the base, as git.baseMerge returns it, which
  // says what each commit counts from.
  function inScope(io, verb, given) {
    const place = placeOf(io, verb, given);
    const work = git.checkout(Missing, { ...io, cwd: place.cwd }, lib.runId);
    const start = starts.readStart(io.cwd, given.inputs, io.env, undefined, undefined,
      place.folder);
    const planned = starts.planIo(io, given.artifacts, start);
    const plan = lib.readPlan(planned, { none: true });
    const files = lib.writeScope(plan, given.step, false, verb, place.name);
    // scope and freeze use no time limit; a bad file of --inputs still exits 3, as in run.
    if (given.inputs !== undefined) {
      const limit = limits({ inputs: path.resolve(io.cwd, given.inputs), top: work.top,
        env: io.env });
      if (limit.problem) throw new Missing(limit.problem, limit.more, limit.listed);
    }
    const base = starts.baseOf(io, verb, work, given.base, start);
    const merge = git.baseMerge(work.top, io.env, start.merge);
    // With no build plan too, an uncommitted path under .qory counts as none: qory keeps
    // further repositories under .qory/repositories (qory docs/run-push.md, "Changes left by run").
    // While qory's merge of the base is in progress, the base's files differ from HEAD too: for
    // scope, the changes are those of the commit that qory makes of the merge.
    const changed = lib.changesOf(verb === 'scope' && git.inProgress(work.top, io.env, merge)
      ? { ...work, changed: git.resolved(Missing, work, io.env, merge) } : work, plan);
    const committed = base
      ? git.changedSince(Missing, work.top, io.env, base, work.commit, undefined, merge) : [];
    const counted = [...new Set([...changed, ...committed])];
    // A path that is also uncommitted is judged by the scope of the step, as it is changed again.
    const now = new Set(changed);
    const checks = fastChecks(plan, given.step, start);
    const why = checks ? newChecks(io, given, planned, work, base, counted, now, start, place)
      : () => null;
    const also = alsoOf(io, planned, work, start, base, plan, given.step, place.name, merge, why);
    // request is true when the files of the change request are all the scope: with no build
    // plan in the folder of the source, and for --plan in the folder of a named one.
    const request = (plan.none && start.source) || (start.named && given.step === null);
    const scope = { ...files, also, why,
      ...(request ? { words: 'the files of the change request' } : {}),
      ...(checks ? { words: 'the paths that a targeted row of the proposal matches' } : {}) };
    // With the base from --inputs, a commit since the base may freeze an earlier step, so the
    // Files of the deliverables before the step judge a committed path too. Without --inputs,
    // the step judges every changed path, committed or not. A fix has the Files of every
    // deliverable, and no build plan has none: only a deliverable has a narrower scope.
    const narrow = Boolean(start.commits && start.commits.length && given.step && !plan.none &&
      lib.STEP.exec(given.step)[1]);
    const through = (step) => ({ ...lib.writeScope(plan, step, true, verb, place.name), also });
    let committedScope = narrow ? through(given.step) : scope;
    if (narrow && committed.some((file) => !now.has(file) && !within(committedScope, file))) {
      committedScope = through(lastFrozen(io, plan, given.step));
    }
    // The tree of the revert is read only where a revert counts: with no build plan, on a
    // track other than the fast track.
    const tree = plan.none && base && start.track !== lib.TRACK_LISTS.track
      ? revertTree(io, planned, work.top, start, place.name) : null;
    const revert = Boolean(tree) && revertOnly(io, work.top, base, tree);
    const outside = counted.filter((file) => !(revert && !now.has(file)) &&
      !within(now.has(file) ? scope : committedScope, file));
    const committedOutside = new Set(outside.filter((file) => !now.has(file)));
    return { work, plan, scope, committedScope, counted, outside, committedOutside, base, merge,
      request, name: place.name, checks,
      step: given.step, changedNow: now, narrow, revert, branchBase: start.branchBase };
  }

  // within reports whether file, a changed or committed path, is inside the write scope: no
  // path under .qory is.
  const within = (scope, file) => !git.isQory(file) &&
    (lib.covers(scope.paths, file) || scope.also(file));

  // outsideLines returns the finding of a pattern in .git/info/exclude, when there is one, and
  // the line of each path of paths, by default the paths outside the write scope.
  function outsideLines(io, found, paths = found.outside) {
    const values = secrets.secretValues(io.env);
    const committed = paths.filter((file) => found.committedOutside.has(file));
    const now = paths.filter((file) => !found.committedOutside.has(file));
    // When the list of Files does not fit the line, it is the next line. Both lines print
    // indented by two spaces, so each has at most 98 characters.
    const explain = (scope, some) => {
      if (!some.length) return [];
      if (found.request || found.checks) return [`The scope is ${scope.words}.`];
      if (found.plan.none) return [NO_PLAN];
      // A folder of --folder may have no row of the step in the build plan.
      if (!scope.paths.length && found.name !== '.') {
        return [`The scope is ${scope.words}: build plan version ${found.plan.version} lists ` +
          'none in this folder.'];
      }
      const head = `The scope is ${scope.words}, which build plan version ${found.plan.version} ` +
        'lists as';
      const listed = scope.paths.join(', ');
      return head.length + listed.length + 2 <= 98 ? [`${head} ${listed}.`]
        : [`${head}:`, `${cut(listed, 97)}.`];
    };
    // A commit cannot be undone: the commits since the base must not contain the path. A
    // committed path that the step does not judge alone is outside the words of its scope.
    const words = found.narrow ? found.committedScope.words : 'the scope';
    const take = (outside) => (name) => `Take ${name} out of the commits since the base: it ` +
      `is outside ${outside}.`;
    const findings = paths.map((file) => {
      const shown = secrets.shown(file, values);
      if (found.committedOutside.has(file)) {
        // The words of many deliverables can push the line past 100 characters even with the
        // name cut: then the words are on the line after it.
        const line = fitted(shown, take(words));
        return line.length <= 100 ? line
          : `${fitted(shown, take('the scope of the commits'))}\nThat scope is ${words}.`;
      }
      return fitted(shown, (name) => `Undo the change to ${name}` +
        `${found.step ? ', or end the step as failed' : ''}: it is outside the scope.`);
    }).map((line, at) => {
      // A path that a targeted row matches is outside for the cause of why (newChecks).
      const cause = found.checks && found.scope.why(paths[at]);
      return cause ? `${line}\n${cause}` : line;
    });
    const explained = found.committedScope.words === found.scope.words
      ? explain(found.scope, paths)
      : [...explain(found.scope, now), ...explain(found.committedScope, committed)];
    // The lines of the cause go under the last finding of the kind that they hold for: the
    // lines of the scope of the step under the last finding to undo a change, and the example,
    // the line to report and the lines of the scope of the commits under the last finding to
    // take a path out of the commits. The line to push a build plan is a separate finding.
    const append = (some, lines) => {
      const plain = lines.filter((line) => line !== NO_PLAN);
      if (some.length && plain.length) {
        findings[paths.lastIndexOf(some[some.length - 1])] += `\n${plain.join('\n')}`;
      }
    };
    append(now, explain(found.scope, now));
    append(committed, [EXAMPLE, REPORT, ...explain(found.committedScope, committed)]);
    return [...(found.work.excluded ? [found.work.excluded] : []), ...findings,
      ...explained.filter((line) => line === NO_PLAN)];
  }

  // checkedWords returns the words of the Files that scope checked the paths against: the
  // Files of the step for the paths that are changed now, and for a deliverable with a base
  // from --inputs, those of the deliverables up to it for the paths of commits only.
  function checkedWords(found) {
    // The paths of the revert of an attempt are judged by the tree of the commit, not by Files.
    if (found.revert && !found.changedNow.size) return 'the revert of the attempt';
    if (!found.narrow) return found.scope.words;
    const committed = found.counted.filter((file) => !found.changedNow.has(file)).length;
    if (!committed || found.committedScope.words === found.scope.words) {
      return found.scope.words;
    }
    return committed === found.counted.length ? found.committedScope.words
      : `${found.scope.words} (commits: ` +
        `${found.committedScope.words.replace(/^the files of /, '')})`;
  }

  // outsideWords returns the words of the scope that the outside paths are outside of: the
  // one of the commits when only paths of commits are outside, else the one of the step.
  const outsideWords = (found, paths = found.outside) => (found.narrow && paths.length &&
    paths.every((file) => found.committedOutside.has(file)) ? found.committedScope
    : found.scope).words;

  // since returns the words of the commits that a scan reads: since the base, or with none,
  // on no remote branch.
  const since = (base) => (base ? `since ${base.slice(0, 12)}` : 'on no remote branch');

  // exitOf is the exit with findings. scope --plan is qory's scope check, which reads exit 1
  // as the refusal, and freeze --plan exits as it does. scope <step> and freeze <step> answer
  // a session, which acts on the lines, so they exit 0, and their last line says what they
  // found.
  const exitOf = (given) => (given.plan ? 1 : 0);

  // fastTrack returns what the track of the run and the pulled proposal say about the fast
  // track, as lib.proposalTrack returns it, when the run is on the fast track, else null. The
  // track is the member track of the inputs.json of --inputs, and the proposal is the approved
  // one in the folder of --artifacts or of qory.start_artifacts, the same folder that the build
  // plan comes from. A call with no such folder, and a folder with no approved proposal, give
  // null. --plan reads no lock: qory runs it with no network.
  function fastTrack(io, given) {
    const start = starts.readStart(io.cwd, given.inputs, io.env);
    const planned = starts.planIo(io, given.artifacts, start);
    if (!planned.pinned) return null;
    const track = lib.proposalTrack(contextOf(io, given, planned), start.track,
      given.plan ? null : io, 'scope');
    return track && track.fast ? track : null;
  }

  // scopeFast is scope --plan, and freeze, for a run on the fast track: the commits are judged by
  // the proof of the declared kind, not by the Files of a build plan, which the fast track has
  // none of, and each commit is scanned for keys as scope does. The start commit is --base, or
  // the start commit of inputs.json. verb is scope or freeze, for the lines.
  function scopeFast(io, given, track, verb = 'scope') {
    const place = placeOf(io, verb, given);
    const work = git.checkout(Missing, { ...io, cwd: place.cwd }, lib.runId);
    const start = starts.readStart(io.cwd, given.inputs, io.env, undefined, undefined,
      place.folder);
    const base = starts.baseOf(io, verb, work, given.base, start);
    if (!base) {
      throw new Missing(`Give ${verb} --plan --base, or --inputs: the proof of the fast track ` +
        'needs the start commit.');
    }
    const inputs = given.inputs === undefined ? undefined : path.resolve(io.cwd, given.inputs);
    let done = lib.prove({ cwd: place.cwd, folder: place.folder, env: io.env, base, inputs,
      kind: track.kind, lists: track.lists,
      ...(place.name === '.' ? { locked: track.locked, before: track.before } : {}),
      approved: lib.trackPaths(track.change, place.name), caller: io });
    // The push of a session whose commits only delete the tests of removed criteria passes.
    if (given.plan && done.empty === true && done.checks) done = { findings: [], count: 0 };
    // A folder with no commit since its start passes while another folder that the fast track
    // changes has one: the commits of the change are there (lib.proveTrack).
    if (done.empty === true && inputs !== undefined &&
      lib.proveTrack({ cwd: io.cwd, env: io.env, inputs, track, caller: io }).empty !== true) {
      done = { findings: [], count: 0 };
    }
    const keys = scanHistory(io, work.top, base, verb,
      git.baseMerge(work.top, io.env, start.merge));
    const scanned = `Scanned ${plural(keys.commits, 'commit')} ${since(base)} for keys: ` +
      `${plural(keys.count, 'finding')}.`;
    if (!done.findings.length && !keys.lines.length && !work.excluded) {
      io.print([], `Passed: ${plural(done.count, 'changed path')} prove ${quote(track.kind)}, ` +
        `${plural(keys.commits, 'commit')} with no key.`);
      return 0;
    }
    io.print([...(work.excluded ? [work.excluded] : []), ...done.findings, ...keys.lines,
      scanned], `Checked ${plural(done.count, 'changed path')} against ${quote(track.kind)}: ` +
      `${plural(done.findings.length, 'finding')}.`);
    return exitOf(given);
  }

  function scope(io, given) {
    // scope --plan runs in the push of plan-implementation, before the run has a build plan.
    if (!given.plan) starts.startOnly(io, given.inputs, 'scope');
    const fast = given.plan ? fastTrack(io, given) : null;
    // The push of write-acceptance-checks is judged by the targeted rows (fastChecks): its
    // launch snapshot has no lock yet, so the proof would refuse the new checks.
    if (fast && starts.readStart(io.cwd, given.inputs, io.env).workflow !==
      'write-acceptance-checks') return scopeFast(io, given, fast);
    const found = inScope(io, 'scope', given);
    if (found.plan.fast && !found.checks) return stepFast(io, given, found, 'scope');
    // Without a base no commit is scanned, but a bad file of key shapes still stops scope.
    keyValues(io);
    const keys = found.base
      ? scanHistory(io, found.work.top, found.base, 'scope', found.merge) : null;
    const red = found.outside.length || found.work.excluded || (keys && keys.lines.length);
    // A passing call prints one line of at most 100 characters.
    if (!red) {
      io.print([], `Passed: ${plural(found.counted.length, 'changed path')} in ` +
        `${checkedWords(found)}${keys ? `, ${plural(keys.commits, 'commit')} with no key` : ''}.`);
      return 0;
    }
    // The scan result is the line before the result of the check, so that no line is long.
    const scanned = keys ? [`Scanned ${plural(keys.commits, 'commit')} ${since(found.base)} ` +
      `for keys: ${plural(keys.count, 'finding')}.`] : [];
    io.print([...outsideLines(io, found), ...(keys ? keys.lines : []), ...scanned],
      `Checked ${plural(found.counted.length, 'changed path')} against ${checkedWords(found)}: ` +
      `${found.outside.length} outside.`);
    return exitOf(given);
  }

  // treeChanges returns { file, utf8, mode, blob, oldMode, oldBlob } for each path that
  // differs between from and tree, a deleted path included with the mode 000000. utf8 is false
  // for a name whose bytes are not UTF-8: file then has U+FFFD in place of those bytes.
  function treeChanges(io, top, from, tree) {
    const args = ['diff', '--raw', '-z', '--no-renames', '--no-abbrev', '--ignore-submodules=none'];
    const out = git.names(git.ok(Missing, top, [...args, from, tree, '--'], 'Freeze the step again',
      { env: io.env, raw: true }));
    const found = [];
    for (let at = 0; at + 1 < out.length; at += 2) {
      const meta = out[at].text.split(' ');
      if (meta.length < 5) break;
      found.push({ file: out[at + 1].text, utf8: out[at + 1].utf8, mode: meta[1], blob: meta[3],
        oldMode: meta[0].replace(/^:/, ''), oldBlob: meta[2] });
    }
    return found;
  }

  // sizes returns the size in bytes of each blob of blobs, by its id.
  function sizes(io, top, blobs) {
    if (!blobs.length) return new Map();
    const out = git.ok(Missing, top, ['cat-file', '--batch-check=%(objectname) %(objectsize)'],
      'Freeze the step again', { env: io.env, input: `${blobs.join('\n')}\n` });
    return new Map(out.split('\n').filter(Boolean).map((line) => {
      const [id, size] = line.split(' ');
      return [id, Number(size)];
    }));
  }

  // scan returns a line for each key that the names or the lines of the files added or changed
  // between from and tree contain. A file that git cannot show as a patch within its limits,
  // a file over MAX_BLOB bytes, a name that is not UTF-8, and, in a commit, a repository
  // inside the checkout, is a line too; the lines of a file whose name is not UTF-8 are
  // scanned too. The patch compares the two blobs by their ids, not by
  // the name, so that no name that git and this script spell in two ways leaves a file out.
  // commit, when set, is the commit that tree belongs to, for the words of a line, and verb
  // the verb that the fix runs again.
  function scan(io, top, from, tree, commit, verb = 'freeze') {
    const values = keyValues(io);
    const files = treeChanges(io, top, from, tree).filter((one) => !/^0+$/.test(one.mode));
    const size = sizes(io, top, files.filter((one) => one.mode !== GITLINK)
      .map((one) => one.blob));
    const empty = files.length ? git.emptyBlob(Missing, top, io.env) : null;
    const lines = [];
    const short = commit && commit.slice(0, 12);
    // Each line is the fix alone, with the kind of key on the line after it when the fix would
    // pass 100 characters: qory pushes every commit, and a key in a commit leaks.
    const line = (kind, where) => (commit ? `Rewrite commit ${short} without ${kind} in ${where}.`
      : `Remove ${kind} from ${where}, then ${verb} again.`);
    const fix = (kind, where) => secrets.fitKind((one) => line(one, where), kind);
    // The name is cut so that the line keeps the kind, down to 6 characters of the name.
    const fixAt = (kind, name, at) => secrets.fitKind((one) => fitted(name, (quoted) => line(one,
      `${quoted}, line ${at}`)), kind);
    for (const { file: name, utf8, mode, blob, oldMode, oldBlob } of files) {
      const kind = secrets.scanLine(name, values);
      if (kind) {
        lines.push(fix(kind, 'the name of a file'));
        continue;
      }
      // Each name is cut so that the line stays at most 100 characters.
      if (!utf8) {
        lines.push(commit ? `Rename ${quote(cut(name, 16))} in commit ${short} to UTF-8, then ` +
          `${verb} again: the name is not UTF-8.`
          : `Rename ${quote(cut(name, 38))} to UTF-8, then ${verb} again: the name is not UTF-8.`);
      }
      if (mode === GITLINK) {
        // A repository in the change is a finding before the scan; this one is in a commit.
        if (commit) {
          lines.push(`Rewrite commit ${short} without the repository ${quote(cut(name, 18))}: ` +
            `${verb} scans no repository.`);
        }
        continue;
      }
      if (!(size.get(blob) <= MAX_BLOB)) {
        lines.push(fitted(name, (quoted) => `${commit ? `Rewrite commit ${short} without ` +
          `${quoted}` : `Remove ${quoted} from the change`}, or cut it: it is over 16 MiB.`));
        continue;
      }
      if (blob === oldBlob) continue;
      // An added file, or one that was a repository or a link of another mode, is compared
      // with the empty blob.
      const before = /^0+$/.test(oldMode) || oldMode === GITLINK ? empty : oldBlob;
      // Two blob ids have no path, so no textconv driver applies; --no-textconv stays as a
      // guard that no option above covers.
      const patch = git.git(top, ['diff', '-U0', '--text', '--no-color', '--no-ext-diff',
        '--no-textconv', before, blob], { env: io.env });
      if (patch.error || patch.status !== 0 || (!patch.stdout && size.get(blob) > 0)) {
        lines.push(`${fitted(name, (quoted) => `Remove ${quoted} from the change, or make it ` +
          'smaller.')}\ngit showed no lines of ${quote(name)}${commit ? ` in commit ${short}`
          : ''} to scan.`);
        continue;
      }
      for (const hit of secrets.scanPatch(patch.stdout, values)) {
        lines.push(fixAt(hit.kind, name, hit.line));
      }
    }
    return lines;
  }

  // scanCommit returns a line for each key in the message or the headers of commit, such as
  // the author, which git cat-file commit prints. A commit with a NUL byte, or with an
  // encoding header other than UTF-8, such as UTF-16, is a line too: the scan reads UTF-8,
  // and a key in another encoding has other bytes. verb is the verb that the fix runs again.
  function scanCommit(io, top, commit, verb) {
    const values = keyValues(io);
    const bytes = git.ok(Missing, top, ['cat-file', 'commit', commit], `Run ${verb} again`,
      { env: io.env, raw: true });
    const text = bytes.toString('utf8');
    const head = text.split('\n\n')[0].split('\n');
    const encoding = head.find((line) => line.startsWith('encoding '));
    if (bytes.includes(0) ||
      (encoding && !/^encoding utf-?8$/i.test(encoding.trim()))) {
      return [`Rewrite commit ${commit.slice(0, 12)} with a message in UTF-8, then ${verb} ` +
        'again: the scan reads only UTF-8.'];
    }
    // A key in two headers, such as the author and the committer, results in one line.
    return [...new Set(text.split('\n').flatMap((line) => {
      const kind = secrets.scanLine(line, values);
      return kind ? [secrets.fitKind((one) => 'Rewrite the message and headers of commit ' +
        `${commit.slice(0, 12)} without ${one}.`, kind)] : [];
    }))];
  }

  // scanHistory returns { lines, commits, count }: a line for each key in the commits that
  // qory pushes, as git.unpushed lists them for base and merge, the number of those commits,
  // and the count of findings for the summary line. Each commit is compared with the first
  // commit that git.countsFrom lists: its first parent, unless merge says another. Past
  // MOST_COMMITS commits, the one line has the fix and its cause, and count is 2, one for each.
  function scanHistory(io, top, base, verb, merge) {
    // The stop of a bad file of key shapes applies also when no commit is there to scan.
    keyValues(io);
    const commits = git.unpushed(Missing, top, io.env, base, MOST_COMMITS, merge);
    if (commits.length > MOST_COMMITS) {
      return { commits: commits.length, count: 2, lines: base
        ? [`Push at most ${MOST_COMMITS} commits since ${base.slice(0, 12)}, such as by ` +
          `squashing them, then ${verb} again.\n${verb} scans at most ${MOST_COMMITS} ` +
          'commits for keys, and there are more.']
        : ['Freeze with --base <commit>, the commit that the session started from.\n' +
          `More than ${MOST_COMMITS} commits are on no remote branch, and freeze scans at ` +
          `most ${MOST_COMMITS}.`] };
    }
    const empty = commits.length ? git.emptyTree(Missing, top, io.env) : null;
    const lines = commits.flatMap((commit) => {
      const [from = empty] = git.countsFrom(merge, commit, git.parentsOf(top, io.env, commit));
      return [...scanCommit(io, top, commit, verb),
        ...scan(io, top, from, commit, commit, verb)];
    });
    return { commits: commits.length, lines, count: lines.length };
  }

  // message returns the one-line message of the commit of step.
  function message(io, found, step) {
    const id = lib.STEP.exec(step)[1];
    const row = id && found.plan.deliverables.find((one) => one.id === id);
    const text = row ? `${step}: ${row.change.replace(/`/g, '')}` : step;
    const line = cut(text.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').trim(), 200);
    return secrets.scanLine(line, secrets.secretValues(io.env)) ? step : line;
  }

  // stepFast is freeze, and scope <step>, on the fast track, with found, what inScope returns,
  // but for the step checks of write-acceptance-checks (found.checks):
  // the proof reads only commits, so the verb commits nothing, prints a finding for an
  // uncommitted change, and checks the commits since the base as scope --plan does.
  function stepFast(io, given, found, verb) {
    if (found.changedNow.size) {
      const [does, did] = verb === 'freeze' ? ['freeze commits nothing: it', 'Froze']
        : ['scope reads only commits: it', 'Checked'];
      io.print([`Commit the change, then ${verb} again.\nOn the fast track, ${does} proves ` +
        'the commits since the start against the kind.'],
      `${did} nothing: ${plural(found.changedNow.size, 'changed path')} not committed.`);
      return exitOf(given);
    }
    return scopeFast(io, given, fastTrack(io, given), verb);
  }

  // stepBase returns the commit where the step of found began: the base of its running row in
  // .reports/build-ledger.json of the artifact folder of io, which step begin writes, of the
  // folder of found, when it descends from the start commit of inputs.json and HEAD descends
  // from it, else HEAD, the parent of the commit that freeze makes. A ledger that cannot be
  // read has no row.
  // shortcut: a session can edit .reports/build-ledger.json, so a forged base can pass a step
  // that changes none of its Files. Replace it when freeze reads the stored ledger.
  function stepBase(io, found) {
    const { top, commit } = found.work;
    let steps = [];
    try {
      const ledger = lib.readLedger(lib.artifactFolder(io));
      if (ledger && Array.isArray(ledger.steps)) steps = ledger.steps;
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
    }
    const row = steps.findLast((one) => lib.isObject(one) &&
      one.id === found.step && one.state === 'running' &&
      (typeof one.folder === 'string' ? one.folder : '.') === found.name);
    const base = row && typeof row.base === 'string' && git.COMMIT.test(row.base) ? row.base
      : null;
    const follows = (from, to) => git.git(top, ['merge-base', '--is-ancestor', from, to],
      { env: io.env }).status === 0;
    return base && found.base && follows(found.base, base) && follows(base, commit) ? base
      : commit;
  }

  // notBuilt returns { red, line } for freeze of a deliverable step that commits tree, or null
  // for any other step. red is true, with the finding as line, when no path of the
  // deliverable's Files differs between tree and the tree where the step began (stepBase),
  // nor between tree and the tree of qory.branch_base, where the work branch starts: the step
  // would mark the deliverable done, though neither the step nor the work branch changes it.
  // So a step that undoes the change of an earlier step, such as one that removes a file that
  // an earlier step added, passes. A deliverable that an earlier round built has its paths in
  // the diff from qory.branch_base, so it passes with no change. When the check does not run,
  // red is false and line says why: with no qory.branch_base or a tree of it that the checkout
  // lacks, and for a deliverable with a Files path under .qory, with a Files path that exists
  // in a further repository, or with no Files path in the tree of qory.branch_base, of the
  // step's base, of HEAD or tree. Such a path can be a file of a further repository, which
  // this tree diff does not show. The further repositories are those of repositoriesOf
  // after its first entry, each under .qory/repositories, and a Files path may be relative to
  // one of them, also when this repository has the same path: check build-plan reads the Files
  // that way. Any other deliverable with a Files path in one of those trees is checked, so a
  // path that is in none of them, such as a file that the deliverable adds, does not stop the
  // check.
  function notBuilt(io, found, given, tree) {
    const id = lib.STEP.exec(found.step || '')?.[1];
    if (!id) return null;
    const skip = (why) => ({ red: false,
      line: `Did not check that ${cut(id, 12)} changes its Files: ${why}.` });
    const branch = found.branchBase;
    if (!branch) {
      return skip(given.inputs === undefined ? 'freeze has no --inputs'
        : 'inputs.json has no qory.branch_base');
    }
    const { top } = found.work;
    if (git.git(top, ['cat-file', '-e', `${branch.tree}^{tree}`], { env: io.env }).status !== 0) {
      return skip('the checkout lacks the tree of qory.branch_base');
    }
    const { paths } = found.scope;
    if (paths.some((one) => git.isQory(one))) {
      return skip('one of them is under .qory, which no commit has');
    }
    const further = starts.repositoriesOf(io, io.env).filter(Boolean).slice(1)
      .map((one) => path.join(top, '.qory', 'repositories', one));
    if (paths.some((one) => further.some((folder) => fs.existsSync(path.join(folder, one))))) {
      return skip('one of them is in a further repository');
    }
    const fix = 'Freeze the step again';
    const began = stepBase(io, found);
    const kept = [branch.tree, began, found.work.commit, tree].some((at) => git.ok(Missing, top,
      ['ls-tree', '-r', '-z', '--name-only', '--full-tree', at, '--', ...paths], fix,
      { env: io.env }).length);
    if (!kept) return skip('none of them is in this repository');
    const changed = [began, branch.tree].flatMap((from) => treeChanges(io, top, from, tree))
      .map((one) => one.file);
    if (changed.some((file) => lib.covers(paths, file))) return null;
    return { red: true, line: `Make the change of ${cut(id, 20)} in its Files, or report that ` +
      `the build plan needs a change.\nIts Files are as at ${began.slice(0, 12)}, where the ` +
      `step began, and ${branch.commit.slice(0, 12)}, where the branch began.` };
  }

  function freeze(io, given) {
    starts.startOnly(io, given.inputs, 'freeze');
    const found = inScope(io, 'freeze', given);
    if (found.plan.fast && !found.checks) return stepFast(io, given, found, 'freeze');
    const { step } = given;
    const label = step || 'the build plan';
    if (found.outside.length || found.work.excluded) {
      io.print(outsideLines(io, found), `Froze nothing: ${plural(found.outside.length, 'changed ' +
        'path')} ${found.outside.length === 1 ? 'is' : 'are'} outside ${outsideWords(found)}.`);
      return exitOf(given);
    }
    const { top, commit: head } = found.work;
    if (!head) {
      throw new Missing('Commit once before the first step.\nThe checkout has no commit, so ' +
        'freeze has no parent for the step.');
    }
    const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'qory-freeze-'));
    const index = path.join(temporary, 'index');
    const options = { env: io.env, index };
    try {
      const fix = 'Freeze the step again';
      const staged = found.work.changed.filter((file) => found.counted.includes(file));
      const tree = git.stagedTree(Missing, top, io.env, head, staged, found.work.ignores, index,
        fix);
      const headTree = git.ok(Missing, top, ['rev-parse', `${head}^{tree}`], fix, options).trim();
      const change = tree !== headTree;
      // A step with no change and no base has nothing to freeze. With a base, such as on
      // qory's clean copy of the commits, the commits since the base are the work to check.
      if (!change && step && !found.base) {
        io.print([`Change a file of the scope first, or end the step as failed: the checkout ` +
          'has no change to commit.'], `Froze nothing for ${step}.`);
        return exitOf(given);
      }
      if (change && !step) {
        io.print(['Freeze the change with freeze <step>, or undo it, then freeze --plan again.\n' +
          'freeze --plan commits nothing, and the checkout has ' +
          `${plural(found.counted.length, 'changed path')}.`], 'Froze nothing for the build plan.');
        return exitOf(given);
      }
      // The paths of the tree to commit count, not those of git status: a filter of the
      // checkout runs during git add and may write to the index.
      const entries = treeChanges(io, top, head, tree);
      const wrong = entries.filter((one) => !within(found.scope, one.file)).map((one) => one.file);
      if (wrong.length) {
        io.print(outsideLines(io, found, wrong), `Froze nothing: the tree to commit has ` +
          `${plural(wrong.length, 'path')} outside ${outsideWords(found, wrong)}.`);
        return exitOf(given);
      }
      const nested = entries.filter((one) => one.mode === GITLINK);
      if (nested.length) {
        const values = secrets.secretValues(io.env);
        // Each finding has the path on its first line, cut to keep that line within 100
        // characters, and the whole path on the line after it.
        io.print(nested.map((one) => {
          const shown = secrets.shown(one.file, values);
          return `Remove the repository ${quote(lib.brief(shown, 32))} from the change, or end ` +
            `the step as failed.\nfreeze commits no repository inside the checkout, such as ` +
            `${quote(shown)}: the scan does not read the files of one.`;
        }),
        `Froze nothing: the change has ${plural(nested.length, 'repository', 'repositories')}.`);
        return exitOf(given);
      }
      const history = scanHistory(io, top, found.base, 'freeze', found.merge);
      const scanned = change ? scan(io, top, head, tree) : [];
      const keys = [...history.lines, ...scanned];
      if (keys.length) {
        io.print(keys, 'Froze nothing: the scan for keys has ' +
          `${plural(history.count + scanned.length, 'finding')}.`);
        return exitOf(given);
      }
      const built = notBuilt(io, found, given, tree);
      if (built && built.red) {
        io.print([built.line], `Froze nothing for ${step}: it changes none of its Files.`);
        return exitOf(given);
      }
      // The line of a check of the Files that did not run comes before the result.
      const skipped = built ? [built.line] : [];
      if (!change) {
        // The commits passed the scope and the scan for keys; the line has at most 100 characters.
        io.print(skipped, `Froze no new commit for ${cut(label, 22)}: no change; ` +
          `${plural(history.commits, 'commit')} ${since(found.base)} passed.`);
        return 0;
      }
      // Also for the reflog entry of update-ref, so that no call needs a git identity.
      const who = {
        GIT_AUTHOR_NAME: AUTHOR.name, GIT_AUTHOR_EMAIL: AUTHOR.email,
        GIT_COMMITTER_NAME: AUTHOR.name, GIT_COMMITTER_EMAIL: AUTHOR.email,
      };
      const frozen = git.ok(Missing, top, ['commit-tree', tree, '-p', head, '-F', '-'], fix,
        { env: io.env, input: `${message(io, found, step)}\n`, set: who }).trim();
      git.ok(Missing, top, ['update-ref', '-m', `freeze ${step}`, 'HEAD', frozen, head], fix,
        { env: io.env, set: who });
      // Only the committed paths of the index take the new HEAD, so that the marks of the
      // other paths stay: skip-worktree, assume-unchanged and intent-to-add.
      git.ok(Missing, top, ['reset', '-q', '--pathspec-from-file=-', '--pathspec-file-nul'],
        'Run git status, then freeze again',
        { env: io.env, input: entries.map((one) => one.file).join('\0') });
      git.git(top, ['update-index', '-q', '--refresh'], { env: io.env });
      io.print(skipped, `Froze ${step} as commit ${frozen}: ${plural(found.counted.length,
        'changed path')}.`);
      return 0;
    } finally {
      fs.rmSync(temporary, { recursive: true, force: true });
    }
  }

  // inClone returns io with the clone of given, the options, as its working folder, by its real
  // path, as a process that starts there has it, or io as it is without --clone. Each git call
  // gets its folder with -C, so git starts in the folder of the call too.
  const inClone = (io, given) => (given.clone === undefined ? io
    : { ...io, cwd: fs.realpathSync(given.clone) });

  // verb returns the verb name of the checks script for scope or freeze, with run.
  const verb = (name, run) => {
    const all = (what, rest) => [what, ...rest].filter((one) => one !== undefined);
    return {
      usage: [`${name} <step> | --plan ${name === 'scope' ? '[--clone <folder>] ' : ''}` +
        '[--base <commit>] [--inputs <path> [--folder <name>]] [--artifacts <folder>]'],
      args: (io, what, rest) => {
        const given = options(io, name, all(what, rest));
        return given.problem || offTrack(io, name, given);
      },
      run: (io, what, rest) => {
        const given = options(io, name, all(what, rest));
        return run(inClone(io, given), given);
      },
    };
  };

  return { scope: verb('scope', scope), freeze: verb('freeze', freeze) };
};
