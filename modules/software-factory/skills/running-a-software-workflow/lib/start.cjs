// The start of a run, which qory writes to the run's inputs.json before the session, and the
// folder that a verb reads the build plan from. Three members of qory in inputs.json count:
// - start_commits, [{"path": "<absolute path of a checkout>", "commit": "<full id>"}], the
//   commit of each checkout at the start of the run, with the path as the agent sees it.
//   scope and freeze take the entry whose real path is the real path of the top of the
//   checkout, and use its commit as the base. So a remote-tracking ref that an agent writes
//   moves no base, and a --base other than that commit exits 3: an older one widens the
//   range of commits, and a newer one hides commits.
// - start_artifacts, the absolute path of the folder of the build plans that qory took at the
//   start of a run that Qory Apiary started. run, probe, scope and freeze read the build plan
//   from it, as --artifacts does, so that a version that an agent writes into the artifact
//   folder of the session counts as none; a folder with no build plan stops where a verb
//   reads the plan. An empty string is a run with no store, such as a person's run: the build
//   plan then comes from the artifact folder of the session, as without --inputs.
// - an entry of start_commits with read_only true is a read target, a repository that the
//   run only reads: readStart leaves it out, so no verb counts its folder as a checkout.
// - step_results, the absolute path of the folder of the results of the locked checks that
//   qory ran in step containers before the first session of the run; homeStart reads it
//   (stepsOf). qory writes it for each session of a run whose steps ran, so it marks no
//   review session: only the object review_session does, which qory writes for a review
//   session alone.
// With --inputs, a file without start_commits or start_artifacts exits 3, as one without
// harness_extensions does: qory writes both in every run. Without --inputs, the base is
// --base, and the build plan comes from --artifacts, else from the artifact folder of the
// session.
// The member track beside qory is the track of the work item, which Qory Apiary sets for a
// Build run, such as fast-track. No agent can write inputs.json, so the fast track counts only
// by this member (lib/plan.cjs). Without --inputs, or without the member, the track is null.
// qory writes the same bytes to the file of the prompt and to $QORY_HARNESS_HOME/inputs.json,
// which the tool guard keeps from a write in a review session. In a run, run locked reads only
// the second file (homeStart): --inputs counts only as that file or a file with its bytes.
// The member branch_base of qory, {"commit": "<full id>", "tree": "<full id>"}, is the commit
// where the work branch was cut and the id of its tree. qory leaves it out when it cannot
// compute it. revert-attempt restores that tree, and scope and freeze allow the one commit
// that has it (verbs/scope.cjs).
// The members merge_start, a full id, and unfinished_merge_commits, a list of full ids, are of
// the last merge of the base that had conflicts, and say which commit the changes of each
// commit count from (baseMerge and countsFrom of lib/git.cjs). qory leaves them out before
// such a merge. branch_base, merge_start and unfinished_merge_commits are those of the working
// folder of the run; the entry of qory.change_requests with another folder has that folder's.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const git = require('./git.cjs');
const extensions = require('./repository-settings.cjs');
const runLists = require('./run-lists.cjs');
const secrets = require('./secrets.cjs');

// A full commit id: 40 lower-case hexadecimal digits for SHA-1, 64 for SHA-256.
const FULL = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

// The folder of the checkouts of the change requests other than the working folder, and the
// form of the name of one: lower-case letters, digits and "-", as qory writes it
// (cmd/changerequests.go, changeRequestName).
const FOLDERS = '.qory/change-requests';
const FOLDER_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;

// The copy of inputs.json that qory writes in the harness home, and the fix of a call of verb
// that cannot read it. qory writes the copy for every run, a run that a person starts too,
// whose qory.start_artifacts is "": a run has no copy only when the file was removed, or with
// an older qory that writes none.
const HOME_FILE = 'inputs.json';
const HOME_FIX = (verb) => `Run ${verb} in a run that Qory Apiary dispatched: this run has no ` +
  'inputs from Qory Apiary.';

// The line of an --artifacts without a folder, or given twice.
const ARTIFACTS_USAGE = 'Give --artifacts once, with the path of the folder of the pulled ' +
  'build plans.';

// real returns the real path of file, or null when it does not exist.
function real(file) {
  try {
    return fs.realpathSync(file);
  } catch {
    return null;
  }
}

// where returns a path for a line: the end of a long path, so that its last folders show, or
// the words of secrets.shown for a path with a key or a secret value of env, as the line of
// the path of --inputs has them.
function where(file, env) {
  const masked = secrets.shown(file, secrets.secretValues(env));
  if (masked !== file) return masked;
  return JSON.stringify(file.length > 36 ? `...${file.slice(-33)}` : file)
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ');
}

module.exports = (lib) => {
  const { Missing, quote } = lib;

  // fault returns the Missing of an inputs.json whose start members cannot be read.
  const fault = (why) => new Missing('Give --inputs the inputs.json that qory wrote for the run.',
    [`${why}, so the start of the run is unknown.`]);

  // homeFault returns the Missing of a $QORY_HARNESS_HOME/inputs.json whose members cannot be
  // read: the fix of the reader of the run's lists, which every verb prints for that file,
  // and the cause. No file of --inputs replaces the file, and no session can restore it.
  const homeFault = (why) => new Missing(runLists.FIX,
    [`${why}, so the start of the run is unknown.`]);

  // readStart returns { commits, artifacts, review, track, branched, branchBase, merge, source,
  // named, workflow } of the file inputs, the path of --inputs from the folder cwd, or of none when
  // inputs is undefined.
  // commits is the list start_commits, each { path, commit }, without the entries of read
  // targets, read_only
  // true: no verb commits there, so a folder of a read target is no checkout of the run.
  // branched is true when start_commits lists an entry, a read target too, so that a list of
  // read targets only is no run with no work branch (baseOf).
  // artifacts is start_artifacts, null when it is "": the run has no store, as in a person's
  // run. review is review_session when qory has that object, the mark of a review session, as
  // reviewOf returns it, else null. All three are null without inputs. track is the member
  // track when it is a text, else null, and workflow the name of qory.workflow, or null.
  // branchBase is { commit, tree } of qory.branch_base, null without the member, and merge is
  // { start, unfinished } of qory.merge_start and qory.unfinished_merge_commits, null without
  // the first. Both are those of folder, as membersOf reads them. source is true when folder
  // is the one of the change request that the work item was taken in from, and named when
  // folder, other than '.', is the one of a change request with why named, which only this
  // run lists, and of none with why source: a folder that every run lists keeps the scope of
  // the source. A file without a member of qory or with a bad one, such as a read_only that is
  // not true or false, throws Missing. No line shows a secret value of env. With bytes, the
  // bytes of inputs that the caller read, it reads no file. fail returns the Missing of a
  // cause: fault, or homeFault for the file of the home.
  function readStart(cwd, inputs, env, bytes, fail = fault, folder = '.') {
    if (inputs === undefined) {
      return { commits: null, artifacts: null, review: null, track: null, branchBase: null,
        merge: null, source: false, named: false, workflow: null };
    }
    const got = bytes ? extensions.parseQory(bytes, inputs, env)
      : extensions.readQory(cwd, inputs, env);
    if (got.problem) throw fail(got.problem);
    const { qory } = got;
    const track = typeof got.track === 'string' ? got.track : null;
    if (got.qory === undefined) {
      throw fail('inputs.json has no member qory, which qory writes');
    }
    for (const name of ['start_commits', 'start_artifacts']) {
      if (qory[name] === undefined) {
        throw fail(`inputs.json has no member qory.${name}, which qory writes`);
      }
    }
    if (!Array.isArray(qory.start_commits)) {
      throw fail(`qory.start_commits in inputs.json is ` +
        `${extensions.kindOf(qory.start_commits)}, not a list`);
    }
    const commits = qory.start_commits.map((entry, at) => {
      if (!extensions.isMap(entry) || typeof entry.path !== 'string' ||
        !path.isAbsolute(entry.path)) {
        throw fail(`entry ${at + 1} of qory.start_commits has no absolute path`);
      }
      if (typeof entry.commit !== 'string' || !FULL.test(entry.commit)) {
        throw fail(`entry ${at + 1} of qory.start_commits has no commit of 40 or 64 ` +
          'lower-case hexadecimal digits');
      }
      if (entry.read_only !== undefined && typeof entry.read_only !== 'boolean') {
        throw fail(`entry ${at + 1} of qory.start_commits has a read_only that is not true ` +
          'or false');
      }
      return { path: entry.path, commit: entry.commit, read: entry.read_only === true };
    }).filter((entry) => !entry.read).map(({ path: where, commit }) => ({ path: where, commit }));
    const review = extensions.isMap(qory.review_session) ? 'review_session' : null;
    const branched = qory.start_commits.length > 0;
    const { branchBase, merge } = baseMembers(qory, fail, folder);
    const why = (kind) => Array.isArray(qory.change_requests) && qory.change_requests.some(
      (one) => extensions.isMap(one) && one.why === kind && one.folder === folder);
    const source = why('source');
    const named = folder !== '.' && !source && why('named');
    const workflow = extensions.isMap(qory.workflow) && typeof qory.workflow.name === 'string'
      ? qory.workflow.name : null;
    if (qory.start_artifacts === '') {
      return { commits, artifacts: null, review, track, branched, branchBase, merge, source,
        named, workflow };
    }
    if (typeof qory.start_artifacts !== 'string' || !path.isAbsolute(qory.start_artifacts)) {
      throw fail('qory.start_artifacts in inputs.json is not an absolute path');
    }
    return { commits, artifacts: qory.start_artifacts, review, track, branched, branchBase,
      merge, source, named, workflow };
  }

  // baseMembers returns { branchBase, merge } of folder, as membersOf reads them from qory, the
  // member qory of an inputs.json, and readStart returns them. A bad member throws the Missing
  // that fail returns for its cause.
  function baseMembers(qory, fail = fault, folder = '.') {
    const { branch_base: cut, merge_start: mergeStart,
      unfinished_merge_commits: unfinished = [] } = membersOf(qory, folder);
    const isId = (id) => typeof id === 'string' && FULL.test(id);
    if (cut !== undefined && !(extensions.isMap(cut) && [cut.commit, cut.tree].every(isId))) {
      throw fail('qory.branch_base in inputs.json has no commit and tree of 40 or 64 ' +
        'lower-case hexadecimal digits');
    }
    if (mergeStart !== undefined && !isId(mergeStart)) {
      throw fail('qory.merge_start in inputs.json is no commit of 40 or 64 lower-case ' +
        'hexadecimal digits');
    }
    if (!Array.isArray(unfinished) || !unfinished.every(isId)) {
      throw fail('qory.unfinished_merge_commits in inputs.json is no list of commits of 40 or ' +
        '64 lower-case hexadecimal digits');
    }
    return { branchBase: cut === undefined ? null : { commit: cut.commit, tree: cut.tree },
      merge: mergeStart === undefined ? null : { start: mergeStart, unfinished } };
  }

  // membersOf returns the object that has branch_base, merge_start and
  // unfinished_merge_commits of folder, a folder of the run as an entry of
  // qory.change_requests has it: qory for ".", the working folder, else the entry of folder,
  // or an empty object without one.
  function membersOf(qory, folder) {
    if (folder === '.') return qory;
    const entries = Array.isArray(qory.change_requests) ? qory.change_requests : [];
    return entries.find((one) => extensions.isMap(one) && one.folder === folder) || {};
  }

  // startOnly throws Missing for verb in a run, whose inputs.json in the harness home has
  // qory.run_id (runId), with no --inputs, the undefined inputs: the build plan would come from
  // the artifact folder of the session, which a member of the run can write, so a verb that
  // runs a command of the build plan, or types a secret, reads the folder of
  // qory.start_artifacts. A start_artifacts of "" (start.artifacts null) is a run with no store,
  // such as a person's run, which reads the artifact folder of the session; a folder with no
  // build plan stops where the verb reads the plan. The home copy decides that: a file of
  // --inputs with "" stops too when the home copy names a folder, as a member of the run could
  // write that file to read the plan of the session.
  function startOnly(io, inputs, verb) {
    if (!runId(io, verb)) return;
    const fix = 'Give --inputs $QORY_HARNESS_HOME/inputs.json to read the build plan the run ' +
      'started with.';
    if (inputs === undefined) {
      throw new Missing(fix, ['In a run, the build plan comes from qory.start_artifacts only, ' +
        'so no other folder counts.']);
    }
    const home = homeQory(io, verb);
    const stored = home && typeof home.start_artifacts === 'string' && home.start_artifacts;
    if (stored && readStart(io.cwd, inputs, io.env).artifacts === null) {
      throw new Missing(fix, [`qory.start_artifacts in ${where(path.resolve(io.cwd, inputs),
        io.env)} is empty, and the run started with a build plan.`]);
    }
  }

  // planIo returns io with the artifact folder that readPlan reads the build plan from: the
  // folder of artifacts, the --artifacts argument, else start.artifacts, else io as it is.
  // Both, when their real paths differ, exit 3. pinned marks such a folder for readPlan, and
  // track is start.track, the track of the run.
  function planIo(io, artifacts, start) {
    const given = artifacts === undefined ? null : path.resolve(io.cwd, artifacts);
    if (given && start.artifacts &&
      (real(given) || given) !== (real(start.artifacts) || start.artifacts)) {
      throw new Missing('Leave out --artifacts, or give it the folder of ' +
        'qory.start_artifacts in inputs.json.',
      [`--artifacts is not the folder of qory.start_artifacts, ` +
        `${where(start.artifacts, io.env)}.`]);
    }
    const folder = given || start.artifacts;
    if (!folder) return io;
    const found = real(folder);
    if (!found || !fs.statSync(found).isDirectory()) {
      throw given
        ? new Missing('Give --artifacts the folder of the pulled build plans.',
          [`${where(given, io.env)} is no folder.`])
        : fault(`its qory.start_artifacts, ${where(folder, io.env)}, is no folder`);
    }
    return { ...io, artifacts: [found], pinned: true, track: start.track };
  }

  // startIn returns the commit where the commits of the session start in the checkout at top,
  // with commit its start commit, such as the one in inputs.json, and head its HEAD: commit when
  // head descends from it, else null. In a session on the computer of a member (memberRun of core
  // lib/run-id.cjs), the agent may rewrite a commit that is only there, so when head does not
  // descend from commit, it is the merge base of the two, or null with none. That one is older,
  // so a check reads more commits, never fewer; qory refuses the push when the server has commit.
  function startIn(io, top, commit, head) {
    if (git.descends(top, io.env, commit, head)) return commit;
    if (!head || !lib.memberRun(io) || !git.resolve(top, io.env, commit)) return null;
    const found = git.git(top, ['merge-base', commit, head], { env: io.env });
    return found.status === 0 ? found.stdout.trim() : null;
  }

  // baseOf returns the full id of the base of verb in the checkout work, a git.checkout, or
  // null for none: startIn for the entry of start.commits for the checkout, else the commit
  // of given, the --base argument, which is undefined without --base. An empty start.commits,
  // a run with no work branch, counts as none; a list of read targets only, start.branched,
  // lists no checkout. HEAD descends from it.
  // given counts only as a full id that git.resolve finds as that commit, as in a start
  // commit: a ref, such as a tag named like the start of an id, never takes its place.
  function baseOf(io, verb, work, given, start) {
    const values = secrets.secretValues(io.env);
    const show = (text) => quote(secrets.shown(text, values));
    const descends = (commit) => Boolean(commit && work.commit) && git.git(work.top,
      ['merge-base', '--is-ancestor', commit, work.commit], { env: io.env }).status === 0;
    if (start.commits && (start.commits.length || start.branched)) {
      const top = real(work.top);
      const entries = start.commits.filter((one) => real(one.path) === top);
      if (!entries.length) {
        throw new Missing(`Run ${verb} in a checkout that qory.start_commits in inputs.json ` +
          'lists.', [`${where(work.top, io.env)} is none of them, so its start commit ` +
          'is unknown.']);
      }
      if (new Set(entries.map((one) => one.commit)).size > 1) {
        throw fault('qory.start_commits lists this checkout with two commits');
      }
      const { commit } = entries[0];
      const first = startIn(io, work.top, commit, work.commit);
      if (given !== undefined &&
        ![commit, first || commit].includes(git.resolve(work.top, io.env, given))) {
        throw new Missing('Leave out --base, or give it the start commit in inputs.json.',
          [`${show(given)} is not ${secrets.shown(commit, values)}, and another base widens or ` +
          `narrows the commits that ${verb} checks.`]);
      }
      if (first === null) {
        throw new Missing(`Restore the history of the run on HEAD, then run ${verb} again.`,
          [`HEAD does not descend from ${commit.slice(0, 12)}, the start commit in ` +
          'inputs.json, so the commits of the run are unknown.']);
      }
      return first;
    }
    if (given === undefined) return null;
    const base = git.resolve(work.top, io.env, given);
    if (!descends(base)) {
      throw new Missing('Give --base a commit that HEAD descends from.',
        [`${show(given)} is none of this checkout.`]);
    }
    return base;
  }

  // harnessHome returns the harness home of the plugin folder that the checks script started
  // from, as pluginHome reads it, or null. QORY_HARNESS_HOME of the command counts for
  // nothing: the session checks against what qory composed, and an agent can set a variable.
  const harnessHome = (io) => (io.plugin ? lib.pluginHome(io.plugin) : null);

  // homeInputs returns { file, bytes } of inputs.json of the harness home of io, or throws
  // Missing with HOME_FIX for verb: for no harness home, and for a file that is missing or
  // larger than readQory reads. A file that the reader of the run's lists cannot read, such
  // as a link or no regular file, throws its fix and cause, as in every verb.
  function homeInputs(io, verb = 'run locked') {
    const { env } = io;
    const home = harnessHome(io);
    const no = (why) => new Missing(HOME_FIX(verb),
      [`${why}, so the start of the run is unknown.`]);
    if (home === null) throw no('QORY_HARNESS_HOME is not set');
    const problem = runLists.homeProblem(env);
    if (problem) throw new Missing(problem[0], problem.slice(1));
    const file = path.join(home, HOME_FILE);
    let stat;
    try {
      stat = fs.lstatSync(file);
    } catch {
      throw no(`${where(file, env)} does not exist`);
    }
    if (stat.isSymbolicLink()) throw no(`${where(file, env)} is a link`);
    if (!stat.isFile()) throw no(`${where(file, env)} is no regular file`);
    if (stat.size > extensions.MAX_INPUTS) {
      throw no(`${where(file, env)} has more than ${extensions.MAX_INPUTS} bytes`);
    }
    try {
      return { file, bytes: fs.readFileSync(file) };
    } catch {
      throw no(`${where(file, env)} cannot be read`);
    }
  }

  // sameBytes reports whether the regular file at file has the bytes of bytes. A file that is
  // no regular file, such as a FIFO, is never read.
  function sameBytes(file, bytes) {
    try {
      const stat = fs.statSync(file);
      return stat.isFile() && stat.size === bytes.length && fs.readFileSync(file).equals(bytes);
    } catch {
      return false;
    }
  }

  // stepsOf returns { folder, review } of qory, the member qory of inputs.json: folder is
  // qory.step_results, the absolute path of the folder of the results of the steps that qory
  // ran in step containers before the session, or null when qory has no such member; review
  // is true when qory has qory.review_session, the mark of a review session. A step_results
  // that is no absolute path throws the Missing that fail returns for its cause.
  function stepsOf(qory, fail = fault) {
    const review = extensions.isMap(qory.review_session);
    if (qory.step_results === undefined) return { folder: null, review };
    if (typeof qory.step_results !== 'string' || !path.isAbsolute(qory.step_results)) {
      throw fail('qory.step_results in inputs.json is not an absolute path');
    }
    return { folder: qory.step_results, review };
  }

  // homeData returns { qory, track, target, destinations } of inputs.json of the harness home
  // of io, as parseQory of lib/repository-settings.cjs reads them, whether QORY_RUN_ID is set or
  // not, or null when io has no harness home or the home has no inputs.json, as in a session
  // outside a run. An inputs.json that is a link, no regular file or too large throws Missing,
  // as homeInputs does, for verb, and one that is no JSON as homeFault does.
  function homeData(io, verb) {
    const home = harnessHome(io);
    if (home === null) return null;
    try {
      fs.lstatSync(path.join(home, HOME_FILE));
    } catch {
      return null;
    }
    const { file, bytes } = homeInputs(io, verb);
    const got = extensions.parseQory(bytes, file, io.env);
    if (got.problem) throw homeFault(got.problem);
    return got;
  }

  // homeQory returns the member qory of inputs.json of the harness home of io, {} when it is
  // no map, or null outside a run, as homeData reads the file for verb.
  function homeQory(io, verb) {
    const got = homeData(io, verb);
    return got && (extensions.isMap(got.qory) ? got.qory : {});
  }

  // homeTrack returns the member track of inputs.json of the harness home of io when it is a
  // text, as readStart reads it, else null, as homeData reads the file for verb.
  function homeTrack(io, verb) {
    const got = homeData(io, verb);
    return got && typeof got.track === 'string' ? got.track : null;
  }

  // homeHighlight returns the member highlight of inputs.json of the harness home of io, Qory
  // Apiary's colour of the click rings of a film, as it is, or undefined outside a run, as
  // homeData reads the file for verb.
  function homeHighlight(io, verb) {
    const got = homeData(io, verb);
    return got ? got.highlight : undefined;
  }

  // runTrack returns the member track of inputs.json of the harness home of io, as homeTrack
  // reads it for verb, or null with no such member. Outside a run, and for a file that it
  // cannot read, whose fault the checks of the run report, it returns undefined: the track is
  // unknown.
  function runTrack(io, verb) {
    try {
      return homeQory(io, verb) === null ? undefined : homeTrack(io, verb);
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      return undefined;
    }
  }

  // sessionOf returns { folder, review } of inputs.json of the harness home, as stepsOf returns
  // them, or null outside a session, as homeQory reads the file for verb. A bad
  // qory.step_results throws Missing, as homeFault does.
  function sessionOf(io, verb) {
    const qory = homeQory(io, verb);
    return qory && stepsOf(qory, homeFault);
  }

  // reviewOf returns review_session when inputs.json of the harness home has that object, the
  // mark of a review session, as sessionOf reads it for verb, or null. step_results marks no
  // review session: a session that works in the checkout has it when the steps of the run ran.
  function reviewOf(io, verb) {
    const session = sessionOf(io, verb);
    return session && session.review ? 'review_session' : null;
  }

  // runId returns qory.run_id of inputs.json of the harness home of io for verb, as runId of
  // the module core (lib/run-id.cjs) reads it: null only for a home with no inputs.json, when
  // the verbs work as outside a run. No home, or a file without run_id, throws Missing.
  // QORY_RUN_ID counts for nothing, because an agent can set it on its command.
  const runId = (io, verb) => lib.runId(io, verb);

  // inReview returns the Missing of name, a verb that runs a command from the checkout, such as
  // targeted or probe, in a review session whose inputs.json has member: the session reviews
  // the change and runs no code from it. given is set when the member is in the file of
  // --inputs, not in $QORY_HARNESS_HOME/inputs.json. workflow is the workflow that runs name.
  // line, when set, is the whole output, in place of "Run <name> in <workflow>: ..." and its
  // cause: alone is set, so that no line on the input follows it.
  const inReview = (name, member, given = false, workflow = 'Build', line = null) => (line
    ? Object.assign(new Missing(line), { alone: true })
    : new Missing(`Run ${name} in ${workflow}: a review session runs no command from the ` +
      'checkout.', [`${given ? 'The file of --inputs' : '$QORY_HARNESS_HOME/inputs.json'} ` +
      `has qory.${member}, so the session reviews the change and runs no code from it.`]));

  // homeStart returns { inputs, start, steps } for run locked in a run: inputs is the path of
  // inputs.json of the harness home, as homeInputs reads it, start its start, as readStart
  // returns it, and steps its step results, as stepsOf returns them. inputs given, the path
  // of --inputs, counts only when its real path is the real path of that file or its bytes are
  // the bytes of that file. artifacts, the path of --artifacts, must be the artifact folder of
  // the session when qory.start_artifacts is empty; planIo tests it against a start_artifacts
  // that is set. Any other file or folder exits 3. verb is the command that the fix of a
  // missing file names. It parses the bytes that it compared, and reads the file once. start
  // is of folder, a folder of the run, as readStart reads it: ".", the working folder, else the
  // folder of an entry of qory.change_requests.
  // shortcut: in Build, code that a locked check runs, as a child process, can rewrite the
  // home copy, which qory writes with mode 0644, before a later call reads it; replace it when
  // qory writes the copy where no process of the run can write.
  function homeStart(io, given, artifacts, verb = 'run locked', folder = '.') {
    const home = homeInputs(io, verb);
    if (given !== undefined) {
      const file = path.resolve(io.cwd, given);
      if (real(file) !== real(home.file) && !sameBytes(file, home.bytes)) {
        throw new Missing('Leave out --inputs, or give it $QORY_HARNESS_HOME/inputs.json or a ' +
          'file with its bytes.', [`${where(file, io.env)} is another file with other bytes, ` +
          'so the start of the run in it counts for nothing.']);
      }
    }
    const start = readStart(io.cwd, home.file, io.env, home.bytes, homeFault, folder);
    const steps = stepsOf(extensions.parseQory(home.bytes, home.file, io.env).qory, homeFault);
    if (artifacts !== undefined && start.artifacts === null) {
      const folder = path.resolve(io.cwd, artifacts);
      if ((real(folder) || folder) !== lib.artifactFolder(io)) {
        throw new Missing('Leave out --artifacts, or give it the artifact folder of the session.',
          [`qory.start_artifacts in inputs.json is empty, and ${where(folder, io.env)} is ` +
          'another folder.']);
      }
    }
    return { inputs: home.file, start, steps };
  }

  // homeFolders returns { name, folder } of each folder of qory.change_requests in inputs.json
  // of the harness home other than ".", the working folder, once each, in the order of the list,
  // or [] outside a run, as homeQory reads the file for verb. qory writes such a folder as
  // .qory/change-requests/<name>, relative to the working folder (qory docs/run-code.md, "Work on a
  // person's change request"): an entry of another form throws Missing, as homeFault does.
  function homeFolders(io, verb) {
    return foldersOf(homeQory(io, verb), homeFault);
  }

  // foldersOf returns { name, folder } of each folder of qory.change_requests of qory, the
  // member qory of an inputs.json, as homeFolders returns them, or [] when qory has no list.
  // An entry of another form throws the Missing that fail returns for its cause.
  function foldersOf(qory, fail) {
    const list = extensions.isMap(qory) && Array.isArray(qory.change_requests)
      ? qory.change_requests : [];
    const out = [];
    for (const one of list) {
      if (!extensions.isMap(one) || one.folder === '.') continue;
      if (typeof one.name !== 'string' || !FOLDER_NAME.test(one.name) ||
        one.folder !== `${FOLDERS}/${one.name}`) {
        throw fail('an entry of qory.change_requests has a folder other than . and ' +
          `${FOLDERS}/<name>`);
      }
      if (!out.some((seen) => seen.folder === one.folder)) {
        out.push({ name: one.name, folder: one.folder });
      }
    }
    return out;
  }

  // namedFolder returns { name, folder, cwd } for name, the value of --folder of verb, with
  // inputs, the path of --inputs from io.cwd: folder is the folder of name as foldersOf reads
  // qory.change_requests of inputs, which readStart takes, and cwd the folder where the verb
  // runs git. In a session, qory.start_commits lists the checkout of folder below the top of
  // io.cwd (qory cmd/rundocs.go, startCommits): cwd is that checkout, as folderTop finds it.
  // In qory's scope check, io.cwd is the clone of that folder, which start_commits lists in its
  // place: cwd is io.cwd. So a session whose checkout of folder is gone exits 3, and never
  // checks the working folder in its place. With name undefined, it returns '.' and io.cwd,
  // and reads no file. A name that the list lacks throws Missing.
  function namedFolder(io, inputs, name, verb) {
    if (name === undefined) return { name: '.', folder: '.', cwd: io.cwd };
    const got = extensions.readQory(io.cwd, inputs, io.env);
    if (got.problem) throw fault(got.problem);
    const found = foldersOf(got.qory, fault).find((one) => one.name === name);
    if (!found) throw noFolder(name, verb);
    const top = git.top(Missing, io.cwd, io.env);
    const listed = Array.isArray(got.qory.start_commits) ? got.qory.start_commits : [];
    const below = listed.some((one) => extensions.isMap(one) && typeof one.path === 'string' &&
      one.path.endsWith(`/${found.folder}`) &&
      real(one.path.slice(0, -found.folder.length - 1)) === real(top));
    return { ...found, cwd: below ? folderTop(io, real(top), found.folder) : io.cwd };
  }

  // noFolder returns the Missing of a call of verb whose --folder names no folder of the run.
  const noFolder = (name, verb) => new Missing(`Give --folder the name of a folder of the run, ` +
    `then run ${verb} again.`, [`qory.change_requests in inputs.json lists no folder ${name}.`]);

  // homeFolder returns { name, folder, cwd } for name, a folder of the session's run: folder
  // and cwd as namedFolder returns them, from inputs.json of the harness home, as homeFolders
  // reads it for verb, and with cwd always the checkout below the top of io.cwd, as folderTop
  // finds it. With name '.', it returns the working folder and io.cwd, and reads no file. A
  // name that the list lacks throws Missing, and so does a checkout that is gone.
  function homeFolder(io, name, verb) {
    if (name === '.') return { name, folder: '.', cwd: io.cwd };
    const found = homeFolders(io, verb).find((one) => one.name === name);
    if (!found) throw noFolder(name, verb);
    return { ...found, cwd: folderTop(io, real(git.top(Missing, io.cwd, io.env)), found.folder) };
  }

  // headsOf returns a function of the name of a folder of the run, '.' for the working folder,
  // that returns the head of its checkout, as homeFolder finds it for verb, or null where it
  // has none, such as outside a run, for a name that the run lacks or for a checkout that is
  // gone. It reads each head once. Its member has reports whether that head is commit or
  // descends from it, false with no head. Its member cut returns the commit of
  // qory.branch_base for the working folder, and null for another folder, whose history qory
  // does not fetch, outside a run, and with no branch_base that can be read. Its member rewritten
  // returns what rewritten below returns for that head and the rows of the ledger of the folder,
  // which it asks once.
  function headsOf(io, verb) {
    const known = new Map();
    const asked = new Map();
    const read = (name) => {
      if (!known.has(name)) {
        let found = { head: null };
        try {
          const { cwd } = homeFolder(io, name, verb);
          found = { cwd, head: git.head(cwd, io.env) || null };
        } catch (error) {
          if (!(error instanceof Missing)) throw error;
        }
        known.set(name, found);
      }
      return known.get(name);
    };
    return Object.assign((name) => read(name).head, { has: (name, commit) => {
      const { cwd, head } = read(name);
      return head !== null && git.descends(cwd, io.env, commit, head);
    }, cut: (name) => {
      if (name !== '.') return null;
      try {
        const { branchBase } = baseMembers(homeQory(io, verb) || {});
        return branchBase && branchBase.commit;
      } catch (error) {
        if (!(error instanceof Missing)) throw error;
        return null;
      }
    }, rewritten: (name, rows) => {
      const { cwd, head } = read(name);
      if (!asked.has(name)) asked.set(name, rewritten(io, cwd, head, rows));
      return asked.get(name);
    } });
  }

  // rewritten returns the set of the commits of rows, the rows of a build ledger for the checkout
  // at cwd, that head lacks but whose work it has: in a session on the computer of a member
  // (memberRun of core lib/run-id.cjs), the agent may rewrite commits that are only there. last,
  // the newest commit of a row that head lacks, has the work as it was before the rewrite, and
  // the group is the rows that head lacks and last follows. One commit of head since the two
  // parted must have the content of last at each path that the group changed: all of the group
  // counts, or none, since a later step can change or move the files of an earlier one. A
  // checkout that lacks last, such as on another computer, gives none.
  function rewritten(io, cwd, head, rows) {
    if (!head || !lib.memberRun(io)) return new Set();
    const { env } = io;
    const read = (at, args, input) => git.ok(Missing, at, args, 'Run the step again',
      { env, input, maxBuffer: git.MAX_LIST });
    const gone = rows.filter(({ commit }) => typeof commit === 'string' &&
      !git.descends(cwd, env, commit, head));
    const last = gone.length && gone.at(-1).commit;
    const group = gone.filter(({ commit }) => git.descends(cwd, env, commit, last));
    try {
      const top = git.top(Missing, cwd, env);
      const paths = new Set(group.filter(({ base, commit }) => base !== commit)
        .flatMap(({ base, commit }) => git.changedSince(Missing, top, env, base, commit)));
      if (!paths.size) return new Set();
      const parted = read(top, ['merge-base', last, head]).trim();
      const trees = read(top, ['log', '--no-show-signature', '--format=%T', `${parted}..${head}`,
        '--']).split('\n').filter(Boolean);
      // git prints the two trees of each line, then the paths that differ: none for the same.
      const tree = read(top, ['rev-parse', `${last}^{tree}`]).trim();
      const out = read(top, ['diff-tree', '--stdin', '-r', '--name-only', '-z', '--no-renames',
        '--ignore-submodules=none', '--', ...paths],
      [...new Set(trees)].map((one) => `${tree} ${one}\n`).join(''));
      const same = new RegExp(`${tree} [0-9a-f]+\\n(?=${tree} |$)`).test(out);
      return new Set(same ? group.map(({ commit }) => commit) : []);
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      return new Set();
    }
  }

  // folderTop returns the path of folder, a folder of homeFolders, in top, the top of the
  // working folder, after it checks that folder is the top folder of a git checkout, with no
  // link on the way: else git would read the working folder, or another folder, under the
  // name of folder.
  function folderTop(io, top, folder) {
    const dir = path.join(top, folder);
    const ran = real(dir) === dir ? git.git(dir, ['rev-parse', '--show-toplevel'],
      { env: io.env }) : null;
    if (!ran || ran.status !== 0 || real(ran.stdout.trim()) !== dir) {
      throw new Missing('Start the run again from the work item.',
        [`${folder} is not the top folder of a git checkout.`]);
    }
    return dir;
  }

  // runInputs returns the path of inputs.json in the run's inputs folder, or null when start,
  // as readStart returns it, has no start artifacts. qory writes start_artifacts as
  // <in>/start-artifacts (qory docs/run-code.md) and open-findings.json only to <in>, never to the
  // harness home, whose inputs.json has the same bytes.
  const runInputs = (start) => (start.artifacts === null ? null
    : path.join(path.dirname(start.artifacts), HOME_FILE));

  // repositoriesOf returns the paths of the repositories of the run of one, the io of a verb, the
  // Context of a check or null, the run's repository first. They are the entries of
  // QORY_RUN_REPOSITORIES of env, which has a comma between two, and in a session on the computer
  // of a member, whose shell lacks it, the array qory.repositories of inputs.json (memberRun of
  // lib/run-id.cjs of core). With no list, the first path is empty or there is none.
  function repositoriesOf(one, env) {
    const member = one && lib.memberRun(one);
    if (member) return Array.isArray(member.repositories) ? member.repositories : [];
    return String(env.QORY_RUN_REPOSITORIES || '').split(',').map((path) => path.trim());
  }

  return { readStart, baseMembers, startOnly, planIo, startIn, baseOf, homeInputs, homeData,
    homeQory, homeTrack, homeHighlight, runTrack, homeStart, runInputs, sessionOf, reviewOf, runId,
    inReview, homeFolders, foldersOf, namedFolder, homeFolder, headsOf, folderTop,
    repositoriesOf };
};

module.exports.ARTIFACTS_USAGE = ARTIFACTS_USAGE;
module.exports.FULL = FULL;
module.exports.FOLDER_NAME = FOLDER_NAME;
module.exports.FOLDERS = FOLDERS;
