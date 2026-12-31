// The registry: the types, Blocked: lines and verbs that the skills of the harness add to the
// checks of running-a-workflow, each with a file workflow-checks.cjs.
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const base = require('./base.cjs');
const changeRecords = require('./change-records.cjs');
const context = require('./context.cjs');
const markdown = require('./markdown.cjs');
const plugin = require('./plugin.cjs');
const runIds = require('./run-id.cjs');
const { results } = require('./reports.cjs');
const points = require('../types/points.cjs');
const { findingKinds } = require('./findings.cjs');
const { moduleFolders } = require('./module-folders.cjs');
const questions = require('../types/questions.cjs');
const reviewComments = require('../types/review-comments.cjs');

// The file of a skill that adds to the registry. It exports a function that takes LIBRARY and
// returns { types, verbs, ledger }, each of which may be left out:
// - types: the types, each { type, main, words, reviewer, check(run, files) }, where
//   reviewer is the list of the agents that review the type, null, or a function of the harness
//   home that returns the list, as lib/reviews.cjs reads it: end --offline asks for the first
//   in every workflow; and optionally plural, true when words is a plural,
//   allowed(name), draft(names), mainOptional and verdict(text, body), the fixes
//   for the recorded verdict body against the text of the main file, as lib/drafts.cjs and
//   lib/end.cjs read them, and history, true for a type whose check reads the version that
//   Context.history reads, which end --offline needs in --store, and optional, for an
//   output that a run can end without, the list of the agents that write or review only that
//   type: end and end --offline check no draft of the type at the top of the artifact folder,
//   and end finds no missing report of these agents. check and push check its files as those
//   of any other type;
// - reviews: the reviewers of the outputs that only some workflows review, or that no type
//   checks, each { type, words, reviewer } and optionally plural, as in types, and when(root,
//   name), which reports whether the review of the output name is due. Only end in a session on
//   the computer of a member reads them, with the reviewers of the workflow;
// - verbs: more verbs, each { usage, args(io, what, rest), run(io, what, rest) }, and
//   optionally crash, the fix that a crash of the verb prints before it exits 4;
// - items: the readers of the ids of a type, each { type, form, example, read(context, name) },
//   which the questions check reads for the item of an about; read returns the ids of name,
//   or null when it cannot read them;
// - questionRules: the rules for the questions whose about has a type, each { type,
//   check(question, who, { context, earlier }) }, which the questions check runs for each
//   question whose about is an output of that type, with the context of the run and the
//   same question in the newest questions, or undefined; check returns a list of findings,
//   each text of two lines, the fix first, or an empty list. The check reads nothing of what
//   a rule checks;
// - changeKinds: the kinds of a record of a change that the outputs of the module have, each
//   { kind, type, question }, which lib/change-records.cjs reads: kind, the decision.changed of
//   a record, a to z, then at most 31 of a to z, 0 to 9 and _ (KIND_NAME), about an item of an
//   output of type, and the form of its question, with <ID> and <words>. A kind may also have
//   second, its own second option { title, explanation }, change and why, its fixed words, and
//   other members that the checks of modules read, such as opens. A name of another form, or
//   one that core or another skill has, stops the check. changeKindsOf of the library gives
//   the checks every kind, so a kind that one module adds also counts in another;
// - ledger: the rules of the ledger of steps, which verbs/ledger.cjs lists. One skill at most
//   adds them;
// - suite: the state of the result of the full suite, which findings round reads. One skill at
//   most adds it;
// - hook_program(io, hook, folder): writes the program of a workflow hook, as hooks.json lists
//   it, into folder from the place that the run pinned before the session, and returns
//   { file }, or { cause } when it cannot, which the verb hooks runs. One skill at most adds
//   it;
// - tree(cwd, env, plugin): the paths of the files of the working folder cwd, each from cwd, or
//   null when it lists none there, which notes --tree reads, with plugin the plugin folder of
//   the verb, from which a lister finds the harness home. A lister may add the files of the
//   other folders of the run, each from the top of its folder. Each skill may add one, and the
//   registry keeps them in trees, in the order in which the registry loads the skills: by
//   folder, then by skill name;
// - points: the rules of points.json, each (run, list, context), which the check of points runs
//   after the check of each point, with the list of points.json and the context of the check;
// - finding_kinds: the kinds of the source of a finding that the skill reads besides those of
//   core, reviewer, check and hook, as an object from each kind to its label, the word that a
//   line shows before the name of the source. Each kind is added once, by one skill;
// - end(io): more results of the end check, each { line, point, item } as lib/end.cjs lists
//   them, where io is the io of end with root, the artifact folder, points, the path of the
//   session's points.json, and failed, the count of the failed checks before this one. One
//   skill at most adds it;
// - questions_due(io): the findings of `check questions` that rest on other stored versions,
//   such as a change with no record, each text of two lines, the fix first. io is the io of
//   check with root, the artifact folder. The end check finds each of them again (end). One
//   skill at most adds it;
// - ends_without_verdict: the names of the workflows whose session ends with no verdict at
//   the third failed end check, when it recorded no verdict and wrote no points.json, in a
//   round of its loop before the last: the end check then writes no points.json and sends no
//   escalate, and the loop runs the workflow again. Only the harness reads it: qory and Qory
//   Apiary see only that the run has no verdict;
// - unfinished: an object from the name of a workflow to its line of what the workflow could
//   not finish, one sentence for a member, such as "The summary could not be written." At
//   the third failed end check, when no finding has a point, the session recorded no
//   verdict, its workflow judges, no round follows and no outbox folder takes fault.json,
//   the end check escalates with that line as its one point. With no line, it sends no
//   verdict there. A value that is no text, or an empty one, adds no line;
// - loop_ends_with: an object from the name of a workflow to an artifact type. The platform
//   leaves the loop of the workflow once the work item has a version of that type, so the
//   end check then counts no next round. A value that is no text adds none;
// - writes_in_any_stage: the names of the workflows whose session writes the work item's
//   place in any stage, whatever outputs its stage has. Only the end checks of the skills,
//   end(io), read it;
// - keeps_points: the names of the workflows whose verdict leaves the points of the verdicts
//   before it to fix, such as one that sorts feedback. newestVerdict of lib/verdicts.cjs
//   leaves out their verdicts;
// - inputs(io): the fix and the cause, as a list of lines, of an inputs.json of the harness
//   home of io that the skill cannot read, or null. runId of lib/run-id.cjs prints them before
//   its other reasons, so that every verb has the same lines for that file. One skill at
//   most adds it.
const FILE = 'workflow-checks.cjs';

// What a workflow-checks.cjs gets: the exports of base, context, markdown, plugin and run-id,
// and the other exports below.
const LIBRARY = Object.freeze({
  ...base, ...context, ...markdown, ...plugin, ...runIds, results,
  // markdown.cjs exports another plain, which replaces plain of base.cjs above.
  plainText: base.plain,
  draftFile: require('./drafts.cjs').draftFile,
  isChangeRecord: changeRecords.isRecord,
  changeSecond: changeRecords.secondOf,
  changeKindsOf,
  lockReader: require('../verbs/lock.cjs').lockReader,
  lockCache: require('./lock-cache.cjs'),
  newestVerdict: require('./verdicts.cjs').newestVerdict,
  readOpen: require('./findings.cjs').readOpen,
  laterReturns: require('../verbs/fixes.cjs').laterReturns,
  reviewerFindings: require('../verbs/findings.cjs').reviewerFindings,
  readLimited: require('../verbs/findings.cjs').readLimited,
  roundArgs: require('../verbs/findings.cjs').roundArgs,
  openAfter: require('../verbs/findings.cjs').openAfter,
  previousFindings: require('../verbs/findings.cjs').previousFindings,
  END_POINT: require('./end.cjs').END_POINT,
  outboxFolder: require('./outbox.cjs').outboxFolder,
  FAULT: require('./outbox.cjs').FAULT,
  faultFile: require('./outbox.cjs').faultFile,
  OUTBOX_FIX: require('./outbox.cjs').OUTBOX_FIX,
  outboxLinked: require('./outbox.cjs').linked,
  readOutputs: require('./outbox.cjs').readOutputs,
  schema: require('./schema.cjs'),
  POINT_TEXT: require('./findings.cjs').POINT_TEXT,
  FINDINGS_BYTES: require('./findings.cjs').FINDINGS_BYTES,
  FINDINGS_FIX: require('./findings.cjs').FINDINGS_FIX,
  pointCheck: points.pointCheck, MAX_POINTS: points.MAX_POINTS,
  moduleFolders,
  moduleFiles,
  globs: require('./globs.cjs'),
  hasTarget: require('./run-target.cjs').hasTarget,
  registryOf: points.registryOf,
  // The surface rules of the modules, the surfaces that paths reach by them, the demo surface
  // of the harness, and the paths of a file of --files, as the verb surfaces reads them, with
  // the folders among them and the top of the checkout that panel reads them in.
  readRules: require('./surfaces.cjs').readRules,
  readDemoSurface: require('./surfaces.cjs').readDemoSurface,
  reach: require('./surfaces.cjs').reach,
  changed: require('../verbs/panel.cjs').changed,
  listedPaths: require('../verbs/panel.cjs').listedPaths,
  folderEntry: require('../verbs/panel.cjs').folderEntry,
  folderTest: require('../verbs/panel.cjs').folderTest,
  workingTop: require('../verbs/panel.cjs').workingTop,
  // The members of a group role in roles.json of a harness home, as panel reads them.
  groupMembers: require('../verbs/panel.cjs').members,
});

// The types that this skill checks: they need the words of no kind of work.
const CORE_TYPES = [questions, reviewComments];

// TRUSTED is the list that the module core ships of the folders of the stack's modules that the
// checks trust, the sha256 of each, as treeHash computes it: each skill folder whose
// workflow-checks.cjs the registry may load, each folder result-readers, replay, parsers and
// text-formats that moduleFiles lists files of, and each module folder whose surface-rules.json
// has demo_surface, which readDemoSurface of lib/surfaces.cjs reads. The registry reads it
// beside this skill's files, from the real path of this file, so no plugin folder, module or
// variable changes which list it reads. In a walled run with push checks, qory mounts the
// home, and this list with it, read-only (cmd/run.go and cmd/harness.go, pushChecksWritable,
// at qory 0e02282).
const TRUSTED = path.join(__dirname, '..', 'trusted-checks.json');

// LOADABLE matches the names of the files that require can load from a skill folder. treeHash
// hashes these files alone, so a change to SKILL.md keeps the hash.
const LOADABLE = /\.(?:js|cjs|mjs|json|node)$/;

// The limits of a skill folder that treeHash reads: the folders below it, the entries in it
// at any depth, and the bytes of one file.
const MAX_DEPTH = 8;
const MAX_ENTRIES = 2000;
const MAX_BYTES = 1024 * 1024;

// CONTROL_NAME matches a name with a control character, a tab and a newline among them.
const CONTROL_NAME = /[\u0000-\u001f\u007f-\u009f]/;

// treeHash returns the sha256 of the real folder of folder: of the JSON of the sorted pairs
// [path below the folder, sha256 of the bytes] of each file that LOADABLE matches. It reads
// the entries with lstat and throws, so that the folder is refused, for a link, a FIFO, a
// socket, a device or any other entry that is neither a file nor a folder, for a name with a
// control character, and past MAX_DEPTH, MAX_ENTRIES or MAX_BYTES. So require, which loads
// a file from its real path, reads only the files that the hash covers.
function treeHash(folder) {
  return hashedTree(folder).hash;
}

// hashedTree returns { hash, pairs } of folder: hash as treeHash returns it, and pairs the
// sorted pairs that it hashed, so a caller lists the same files that the hash covers.
function hashedTree(folder) {
  const pairs = [];
  let entries = 0;
  const walk = (dir, under, depth) => {
    if (depth > MAX_DEPTH) throw new Error(`a folder is more than ${MAX_DEPTH} folders deep`);
    for (const name of fs.readdirSync(dir)) {
      if (CONTROL_NAME.test(name)) throw new Error('a name has a control character');
      entries += 1;
      if (entries > MAX_ENTRIES) throw new Error(`the folder has more than ${MAX_ENTRIES} entries`);
      const file = path.join(dir, name);
      const shown = under ? `${under}/${name}` : name;
      const stat = fs.lstatSync(file);
      if (stat.isDirectory()) {
        walk(file, shown, depth + 1);
      } else if (!stat.isFile()) {
        throw new Error(`${shown} is neither a file nor a folder`);
      } else if (stat.size > MAX_BYTES) {
        throw new Error(`${shown} has more than ${MAX_BYTES} bytes`);
      } else if (LOADABLE.test(name)) {
        pairs.push([shown, crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')]);
      }
    }
  };
  walk(fs.realpathSync(folder), '', 0);
  pairs.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return { hash: crypto.createHash('sha256').update(JSON.stringify(pairs)).digest('hex'), pairs };
}

// readTrusted returns the hashes of TRUSTED. A list that cannot be read is a fault of the
// harness: the Error names the file.
function readTrusted(file = TRUSTED) {
  let list;
  try {
    list = JSON.parse(fs.readFileSync(file, 'utf8')).sha256;
  } catch (error) {
    throw new Error(`Fix ${file}: reading it failed: ${String(error && error.message)}`,
      { cause: error });
  }
  if (!Array.isArray(list) || !list.every((hash) => /^[0-9a-f]{64}$/.test(hash))) {
    throw new Error(`Fix ${file}: give sha256 as a list of hashes of 64 lower-case hex digits.`);
  }
  return list;
}

// owner returns the name of the module of a skills folder, <home>/modules/<name>/skills or
// <module>/skills of a source with qory-module.yaml, else the folder above it.
function owner(skillFolder) {
  let real = skillFolder;
  try {
    real = fs.realpathSync(skillFolder);
  } catch {
    // The path as it is.
  }
  const module = path.dirname(path.dirname(real));
  try {
    const name = /^name:[ \t]*['"]?([a-z0-9][a-z0-9-]*)/m
      .exec(fs.readFileSync(path.join(module, 'qory-module.yaml'), 'utf8'));
    if (name) return name[1];
  } catch {
    // No manifest.
  }
  const shown = path.dirname(path.dirname(skillFolder));
  return path.basename(path.dirname(shown)) === 'modules' ? path.basename(shown) : shown;
}

// trustedFile returns the real path of the workflow-checks.cjs of skillFolder, which require
// loads, when the real folder has a hash of trusted and the file is a file of it. Else it
// throws the refusal, and the registry loads no file of the folder.
function trustedFile(skillFolder, trusted) {
  const refused = () => new Error(`Remove skills/${base.plainLine(path.basename(skillFolder))}/` +
    `${FILE} from ${base.plainLine(owner(skillFolder))}: only the stack's modules add checks.`);
  let file;
  try {
    const real = fs.realpathSync(skillFolder);
    if (!trusted.includes(treeHash(real))) throw refused();
    file = path.join(real, FILE);
    if (fs.realpathSync(file) !== file) throw refused();
  } catch {
    throw refused();
  }
  return file;
}

// moduleFiles returns { module, name, file } of each .cjs file right in <module>/<folder> of
// each composed module of pluginFolder, by module and then by name: name is the file name
// without .cjs, and file is its real path. It reads a folder only when its real folder has a
// hash of trusted, by default the list of TRUSTED, and takes the names from the files that the
// hash covers. The hash is the guard: a folder with the same bytes passes in any module. It
// lists a file only when its real path is in the folder that holds the real folder of the
// module core of the home. With linked modules, that drops the modules of the workspace; with
// copied modules, they sit in that folder too. The modules of a harness that extends the
// stack, whose real folder is another, give no file; that is fine until such a harness ships a
// file that moduleFiles lists.
function moduleFiles(pluginFolder, folder, trusted = readTrusted()) {
  const folders = moduleFolders(pluginFolder);
  let own;
  try {
    own = path.dirname(fs.realpathSync(folders.find(({ name }) => name === 'core').folder));
  } catch {
    return [];
  }
  const files = [];
  for (const { name: module, folder: home } of folders) {
    let real;
    let tree;
    try {
      real = fs.realpathSync(path.join(home, folder));
      tree = hashedTree(real);
    } catch {
      continue;
    }
    if (!trusted.includes(tree.hash)) continue;
    for (const [name] of tree.pairs) {
      if (name.includes('/') || !name.endsWith('.cjs')) continue;
      let file;
      try {
        file = fs.realpathSync(path.join(real, name));
      } catch {
        continue;
      }
      if (!file.startsWith(`${own}${path.sep}`)) continue;
      files.push({ module, name: name.slice(0, -'.cjs'.length), file });
    }
  }
  return files;
}

// skillsFolders returns the folders of skills whose workflow-checks.cjs the registry loads:
// <plugin>/skills, the skills folder of a runtime or of a module, and, when the plugin folder
// is a module of the harness home, <home>/modules/<name>/, the skills folder of each module
// beside it, by name. No other folder beside the plugin folder counts.
function skillsFolders(pluginFolder) {
  const folders = [pluginFolder];
  if (path.basename(path.dirname(pluginFolder)) === 'modules') {
    folders.push(...plugin.pluginFolders(pluginFolder).slice(1));
  }
  return folders.map((folder) => path.join(folder, 'skills'));
}

// changeKindsOf returns the kinds of a record of a change that the registry of pluginFolder
// has, the kinds of core first, so that a check of a module also reads the kinds that another
// module adds. A registry that loads without the module that asks gives none of own. With no
// plugin folder, or a registry that cannot load, it returns the kinds of core and own, the
// kinds of the module that asks.
function changeKindsOf(pluginFolder, own = []) {
  if (pluginFolder) {
    try {
      return [...changeRecords.DATA.kinds, ...loadRegistry(pluginFolder).changeKinds];
    } catch {
      // The kinds of core and own below.
    }
  }
  return [...changeRecords.DATA.kinds, ...own];
}

// part returns what the file workflow-checks.cjs adds, from its function called with library.
// A file that throws, that exports no function, or whose function returns no object is a fault
// of the harness, not of the input: the Error names the file, and the verbs report it as a
// crash.
function part(file, library) {
  let factory;
  let value;
  try {
    factory = require(file);
  } catch (error) {
    throw new Error(`Fix ${file}: loading it threw: ${String(error && error.message)}`,
      { cause: error });
  }
  if (typeof factory !== 'function') {
    throw new Error(`Fix ${file}: export a function that takes the library, not ` +
      `${base.jsonKind(factory)}.`);
  }
  try {
    value = factory(library);
  } catch (error) {
    throw new Error(`Fix ${file}: its function threw: ${String(error && error.message)}`,
      { cause: error });
  }
  if (!base.isObject(value)) {
    throw new Error(`Fix ${file}: return { types, verbs } from its function, not ` +
      `${base.jsonKind(value)}.`);
  }
  return value;
}

// loadRegistry returns the registry of the skills of the folders that skillsFolders
// returns: the types of each workflow-checks.cjs, in the order of the folders and of the
// skill names, then CORE_TYPES. It loads a workflow-checks.cjs only when trustedFile accepts
// its folder for trusted, by default the list of TRUSTED, and throws the refusal of the first
// folder that trustedFile refuses before any file loads. A skill name that two folders have
// counts once, from the first. A type that two files add, or that this skill checks, stops
// the check: it is Missing.
// finding_kinds is the map that findingKinds of lib/findings.cjs returns for the
// finding_kinds of the files.
function loadRegistry(pluginFolder, trusted = readTrusted()) {
  const registry = {
    types: [], reviews: [], verbs: {}, items: [],
    questionRules: [], changeKinds: [], points: [], ledger: null, suite: null, trees: [],
    end: null, questions_due: null, inputs: null, hook_program: null, finding_kinds: null,
    ends_without_verdict: [], unfinished: {}, loop_ends_with: {}, writes_in_any_stage: [],
    keeps_points: [],
  };
  const kinds = [];
  const seen = new Set();
  const files = [];
  for (const folder of skillsFolders(pluginFolder)) {
    let skills;
    try {
      skills = fs.readdirSync(folder).sort();
    } catch {
      continue;
    }
    for (const skill of skills) {
      const file = path.join(folder, skill, FILE);
      if (seen.has(skill) || !fs.existsSync(file)) continue;
      seen.add(skill);
      // Every folder is checked before the first file loads, so a refused file never runs.
      files.push(trustedFile(path.join(folder, skill), trusted));
    }
  }
  // The checks read the demo surface with trusted, the list that their files load with.
  const library = Object.freeze({ ...LIBRARY, readDemoSurface: (plugin, verb, list = trusted) =>
    LIBRARY.readDemoSurface(plugin, verb, list) });
  for (const file of files) {
    const added = part(file, library);
    registry.types.push(...(added.types || []));
    if (Array.isArray(added.reviews)) registry.reviews.push(...added.reviews);
    if (Array.isArray(added.items)) registry.items.push(...added.items);
    if (Array.isArray(added.questionRules)) registry.questionRules.push(...added.questionRules);
    if (Array.isArray(added.changeKinds)) {
      for (const one of added.changeKinds) {
        const name = base.isObject(one) ? one.kind : undefined;
        const skill = base.short(base.plainLine(path.basename(path.dirname(file))), 33);
        const shown = typeof name === 'string' ? base.short(base.plainLine(name), 40) : 'none';
        if (typeof name !== 'string' || !changeRecords.KIND_NAME.test(name)) {
          throw new base.Missing(`Rename the kind ${shown} of a change in ${skill}.\nA kind is ` +
            'a to z, then at most 31 of a to z, 0 to 9 and _.');
        }
        // A second kind of one name would never be used: kindOf takes the first.
        if ([...changeRecords.DATA.kinds, ...registry.changeKinds].some((kind) =>
          kind.kind === name)) {
          throw new base.Missing(`Rename the kind ${shown} of a change in ${skill}.\nCore or ` +
            'a skill already has a kind of that name.');
        }
        registry.changeKinds.push(one);
      }
    }
    if (Array.isArray(added.points)) registry.points.push(...added.points);
    for (const key of ['ends_without_verdict', 'writes_in_any_stage', 'keeps_points']) {
      if (Array.isArray(added[key])) {
        registry[key].push(...added[key].filter((name) => typeof name === 'string' && name));
      }
    }
    for (const key of ['unfinished', 'loop_ends_with']) {
      for (const [name, text] of Object.entries(base.isObject(added[key]) ? added[key] : {})) {
        if (typeof text === 'string' && text) registry[key][name] = text;
      }
    }
    if (added.finding_kinds !== undefined) kinds.push(added.finding_kinds);
    Object.assign(registry.verbs, added.verbs || {});
    if (added.ledger && registry.ledger) {
      throw new base.Missing('Remove one of the two rules of the ledger: two skills add them ' +
        'to the registry.');
    }
    if (added.ledger) registry.ledger = added.ledger;
    if (added.suite && (registry.suite || typeof added.suite !== 'function')) {
      throw new base.Missing('Give the registry one rule of the suite result, as a function: ' +
        'a skill adds a second rule or no function.');
    }
    if (added.suite) registry.suite = added.suite;
    if (added.tree != null && typeof added.tree !== 'function') {
      const skill = base.short(base.plainLine(path.basename(path.dirname(file))), 33);
      throw new base.Missing(`Register the file lister in ${skill} as a function: it ` +
        `registers ${base.jsonKind(added.tree)}.`);
    }
    if (added.tree != null) registry.trees.push(added.tree);
    if (added.end && (registry.end || typeof added.end !== 'function')) {
      throw new base.Missing('Give the registry one check at the end, as a function: a skill ' +
        'adds a second check or no function.');
    }
    if (added.end) registry.end = added.end;
    if (added.questions_due && (registry.questions_due ||
      typeof added.questions_due !== 'function')) {
      throw new base.Missing('Give the registry one rule of the due questions, as a function: ' +
        'a skill adds a second rule or no function.');
    }
    if (added.questions_due) registry.questions_due = added.questions_due;
    if (added.inputs && (registry.inputs || typeof added.inputs !== 'function')) {
      throw new base.Missing('Give the registry one reader of inputs.json, as a function: a ' +
        'skill adds a second reader or no function.');
    }
    if (added.inputs) registry.inputs = added.inputs;
    if (added.hook_program) registry.hook_program = added.hook_program;
  }
  registry.finding_kinds = findingKinds(kinds);
  registry.types.push(...CORE_TYPES);
  const types = new Set();
  for (const { type } of registry.types) {
    if (types.has(type)) {
      throw new base.Missing(`Remove one of the two checks of the type ${type}: two skills ` +
        `add it to the registry.`);
    }
    types.add(type);
  }
  return registry;
}

module.exports = {
  FILE, LIBRARY, TRUSTED, loadRegistry, moduleFiles, readTrusted, treeHash,
};
