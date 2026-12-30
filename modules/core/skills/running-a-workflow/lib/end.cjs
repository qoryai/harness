// What end and end --offline share: the check of each draft at the top of the artifact folder,
// the points for a member, and the file name of a report.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { Missing, isObject, mostBytes, plural, sameContent } = require('./base.cjs');
const { BadQuestions, withdrawn } = require('./context.cjs');
const { allowed, checkFiles } = require('./drafts.cjs');
const { same } = require('./markdown.cjs');
const { MAX_POINTS } = require('../types/points.cjs');

// The points that end writes, which a member reads: each one sentence that keeps the rule of
// running-a-workflow (SKILL.md:194: "says nothing about what another round does").
// There is one point per kind of problem: a point names each agent or type of that kind in
// plain words, such as "the questions writer" or "the build report", because a point contains
// no hyphenated agent name, and endList gives it the list of those agents or types.

// words returns a name in plain words.
const words = (agent) => `the ${agent.replace(/-/g, ' ')}`;

// named returns the names in plain words, joined with commas and "and", the first 5 by name
// and the others counted, so that a point stays within 500 characters.
function named(agents) {
  const list = agents.slice(0, 5).map(words);
  if (agents.length > 5) list.push(`${agents.length - 5} more agents`);
  return list.length < 2 ? list[0] : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;
}

// capital returns text with its first letter upper case.
const capital = (text) => `${text[0].toUpperCase()}${text.slice(1)}`;

// The point that end writes last when the points would pass MAX_POINTS, with left, the count
// of the points left out, as the session writes it:
// running-a-workflow (SKILL.md:230: "The run left out <m> more points").
const END_POINT = (left) => `The run left out ${plural(left, 'more point')}.`;

// The point of end on the agents that started and returned no report.
const REPORT_NONE = (agents) => `${capital(named(agents))} returned ` +
  `${agents.length === 1 ? 'no report' : 'no reports'}.`;

// The point of end on the outputs that the stage declares, of a list of types, which named()
// writes in plain words.
const OUTBOX_BROKEN = (types) => (types.length === 1
  ? `${capital(named(types))} output breaks its format rules`
  : `${capital(named(types))} outputs break their format rules`) + '.';

// The point of end when the setup of the run gave the outbox check no usable inputs file,
// outputs.json beside it or qory.outbox in it: the session cannot fix that.
const OUTBOX_SETUP = 'The run could not check its outputs, because its setup gave no usable ' +
  'inputs file, outputs file or outbox folder.';

// The reason that end writes to fault.json in the outbox for an outputs.json that the setup of
// the run left missing, unreadable or malformed, with cause, the cause as readOutputs of
// lib/outbox.cjs gives it. The operator reads it in the log of the run.
const FAULT_SETUP = (cause) => 'The run stopped at the end check of its outputs, because ' +
  `${cause[0].toLowerCase()}${cause.slice(1)}`;

// The reason that end writes to fault.json in the outbox when the fault.json of the session
// has no reason that a script can read.
const FAULT_UNREAD = 'The run stopped at the end check, because the fault.json that the ' +
  'session wrote breaks its form, so the reason of the stop is lost.';

// The point of end when the session stopped on a fault and the outbox folder took no
// fault.json, and the reason that the session wrote breaks the rules for points. end prints the
// reason in its output.
const FAULT_POINT = 'The run stopped on a fault of the platform.';

// The point of end --offline for drafts that it checks with no report of their reviewers,
// each as its words, such as 'proposal'.
const REVIEW_NONE = (items) => {
  const drafts = items.map((draft) => `the ${draft}`);
  const list = drafts.length < 2 ? drafts[0]
    : `${drafts.slice(0, -1).join(', ')} and ${drafts.at(-1)}`;
  return `${items.length === 1 ? `The draft of ${list} has` : `The drafts of ${list} have`} ` +
    'no review.';
};

// The point of end in a session on the computer of a member for the outputs that the session
// stored with no report of a reviewer that is due: lists of them, each output as its type, its
// words and whether they are plural. The words of verdict mean every output of the session, so
// they stand only alone.
const NOT_REVIEWED = (lists) => {
  const all = [...new Map(lists.flat().map((one) => [one.words, one])).values()];
  const items = all.length > 1 ? all.filter((one) => one.type !== 'verdict') : all;
  const outputs = items.map(({ words: output }) => `the ${output}`);
  const list = outputs.length < 2 ? outputs[0]
    : `${outputs.slice(0, -1).join(', ')} and ${outputs.at(-1)}`;
  const verb = items.length > 1 || items[0].plural ? 'were' : 'was';
  return `${capital(list)} ${verb} not reviewed, so the stage did not pass.`;
};

// The point of a draft that breaks its format rules, with count findings.
const DRAFT_BROKEN = (draft, count) => `The draft of the ${draft} breaks ` +
  `${plural(count, 'format rule')}.`;

// The point of points.json with points that break the rules for points: left of them, or
// null when the file is no list, as the session writes it:
// running-a-workflow (SKILL.md:233: "that broke the rules for points").
const POINTS_BROKEN = (left) => (left
  ? `The run left out ${plural(left, 'point')} that broke the rules for points.`
  : 'The list of what the run needs from you breaks the rules for points.');

// A report of an agent at .reports/<agent>-<n>.md.
const REPORT_FILE = /^([a-z0-9][a-z0-9-]*)-([0-9]{1,9})\.md$/;

// hooksIn returns the workflow hooks that hooks.json of the harness home lists, as qory
// writes them: none without a home or a hooks.json.
function hooksIn(home) {
  const file = home && path.join(home, 'hooks.json');
  if (!file || !fs.existsSync(file)) return [];
  return JSON.parse(fs.readFileSync(file, 'utf8')).hooks;
}

// recordsFile returns the file of the records of the hooks that session ran inside it.
const recordsFile = (root, session) => path.join(root, '.reports', `hooks-${session}.json`);

// unchanged reports whether the files names at the top of root are the files of the newest
// version of type in store, as sameContent finds: such a copy is no draft of this run. With
// base, what baseVersions returns, the version is the base, and a type with none changed.
// Without base, a withdrawn name, as withdrawn of lib/context.cjs finds it in index.json of
// store, is no name here: its old version folders are no newest version.
function unchanged(root, type, names, store = root, base = null) {
  const index = base ? null : storedIndex(store, type);
  try {
    const dirs = fs.readdirSync(path.join(store, type), { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !withdrawn(index, type, entry.name))
      .map((entry) => entry.name);
    const folder = dirs.includes('main') ? 'main' : dirs.length === 1 ? dirs[0] : null;
    if (!folder) return false;
    const numbers = fs.readdirSync(path.join(store, type, folder))
      .map((entry) => /^v([0-9]{1,9})$/.exec(entry)).filter(Boolean)
      .map((match) => Number(match[1]));
    if (!numbers.length) return false;
    const number = base ? base.get(`${type}/${folder}`) ?? null : Math.max(...numbers);
    if (number === null) return false;
    const dir = path.join(store, type, folder, `v${number}`);
    const stored = fs.readdirSync(dir)
      .filter((entry) => fs.statSync(path.join(dir, entry)).isFile());
    return same([...stored].sort(), [...names].sort()) && names.every((name) =>
      sameContent(path.join(dir, name), path.join(root, name)));
  } catch {
    return false;
  }
}

// storedIndex returns the parsed index.json of store, or null when store has no version
// folder of type, <type>/<name>/v<N>/, and no index.json that can be read. A version folder
// beside an index.json that is missing or cannot be read exits 3 with the pull line, as the
// other readers of index.json do: without the index, an old version folder of a withdrawn
// name could pass for the newest version of a draft.
function storedIndex(store, type) {
  try {
    const index = JSON.parse(fs.readFileSync(path.join(store, 'index.json'), 'utf8'));
    if (index && Array.isArray(index.artifacts)) return index;
  } catch {
    // The version folders decide below.
  }
  let names = [];
  try {
    names = fs.readdirSync(path.join(store, type), { withFileTypes: true })
      .filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  } catch {
    return null;
  }
  const versioned = names.some((name) => {
    try {
      return fs.readdirSync(path.join(store, type, name))
        .some((entry) => /^v[0-9]{1,9}$/.test(entry));
    } catch {
      return false;
    }
  });
  if (!versioned) return null;
  throw new Missing('Pull the artifacts again: the index.json of the store cannot be read.',
    [`The store ${store} has version folders of ${type}.`]);
}

// The point of end when the lookup of the recorded verdict fails, so no draft is compared
// with it.
const VERDICT_UNREAD = 'The run cannot read the verdict that it recorded.';

// verdictFindings returns the fixes that def.verdict gives for the main file of def at the top
// of root, a regular file within its limit, against the recorded verdict that verdict
// returns. With no such function, file or verdict, or the verdict escalate, it returns none.
// verdict throws Missing with the fix when the lookup of the verdict fails: verdictFindings
// throws it on. workflow is the name of the workflow of the session, or null when it is
// unknown, and store the folder of the versions: def.verdict gets both last.
function verdictFindings(root, def, names, verdict, workflow, store = root) {
  if (!verdict || !def.verdict || !names.includes(def.main)) return [];
  const file = path.join(root, def.main);
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.size > mostBytes(def.main, def)) return [];
  const body = verdict();
  if (!isObject(body) || body.verdict === 'escalate') return [];
  return def.verdict(fs.readFileSync(file, 'utf8'), body, workflow, store);
}

// compareDraft returns the results of found, the findings of the check of the draft of def
// with the files names, plus the fixes of verdictFindings, as endDrafts lists them: the line
// before the findings, which counts both kinds; then the findings of the check; then the fixes
// of the verdict; then the line of a failed lookup of the verdict.
function compareDraft(root, def, names, found, verdict, workflow, store = root) {
  let unread = [];
  let compared = [];
  try {
    compared = verdictFindings(root, def, names, verdict, workflow, store);
  } catch (error) {
    if (!(error instanceof Missing)) throw error;
    unread = [{ line: error.message, point: VERDICT_UNREAD }];
  }
  const count = found.length + compared.length;
  const lines = !count ? [] : [{
    line: `Fix the ${plural(count, 'finding')} of the ${def.type} draft in the lines after ` +
      `this one:\nThe ${def.type} draft has ${plural(names.length, 'file')}: ` +
      `${names.join(', ')}.`,
    point: DRAFT_BROKEN(def.words, count),
  }, ...[...found, ...compared].map((line) => ({ line, point: null }))];
  return [...lines, ...unread];
}

// topFiles returns the names at the top of root that a draft can have: each entry with view,
// as end --offline reads them, else each regular file and link.
function topFiles(root, view) {
  return fs.readdirSync(root).filter((name) => {
    const stat = fs.lstatSync(path.join(root, name));
    return view || stat.isFile() || stat.isSymbolicLink();
  });
}

// verdictDrafts returns the results of verdictFindings for each draft at the top of root of
// types, as endDrafts lists them, and checks nothing else: end runs it for a run that has
// ended with points.json and a recorded verdict.
function verdictDrafts(root, types, verdict, workflow) {
  const top = topFiles(root, null);
  return types.flatMap((def) => {
    const names = top.filter((name) => allowed(def, name));
    if (!names.length || (def.draft && !def.draft(names))) return [];
    return compareDraft(root, def, names, [], verdict, workflow);
  });
}

// endDrafts checks each draft at the top of root as check does: the files of each type of
// types, the types of the registry, except a type with optional, as lib/registry.cjs lists
// it, and a copy that unchanged finds. The files of a type
// with draft are a draft only when draft returns true for their names: a proposal needs
// proposal.md or sources.json, and its wireframes alone are no draft. Each result is { line,
// point }: line is the finding for the session, and point the text of the point run_again for
// a member, or null for a line that adds to the point before it. store is the folder of
// index.json and the versions. With view and base, as end --offline gives them, each entry
// with a draft name is a draft, also a folder or a link, only regular files can be an
// unchanged copy of the base, and BadQuestions is a finding of the questions draft alone,
// which is checked then also when unchanged. checked gets each changed type that it checks,
// with the names of its files. plugin is the plugin folder, which gives the checks the agent
// names and the prefixes of ids, as check reads them. place is that of checkFiles. verdict,
// when given, returns the body of the verdict that the run recorded, or null, or throws
// Missing with the fix when its lookup fails: for each type with verdict, such as proposal,
// the fixes that def.verdict returns for its main file at the top are findings of its draft,
// also when the draft is unchanged, and a failed lookup is a finding. workflow is that of
// verdictFindings.
function endDrafts(root, home, types, {
  store = root, view = null, base = null, checked = new Map(), place = {}, verdict = null,
  workflow = null, plugin = null,
} = {}) {
  const offline = Boolean(view);
  const drafts = [];
  const regular = (name) => fs.lstatSync(path.join(root, name)).isFile();
  const top = topFiles(root, view);
  for (const def of types.filter((one) => !one.optional)) {
    const { type } = def;
    const names = top.filter((name) => allowed(def, name));
    if (!names.length || (def.draft && !def.draft(names))) continue;
    const same = (!offline || names.every(regular)) && unchanged(root, type, names, store, base);
    let found = [];
    // A bad top questions.json is a finding of the questions draft, also when unchanged.
    if (!same || (offline && type === 'questions' && view.questions)) {
      if (!same) checked.set(type, names);
      try {
        found = checkFiles('check', root, def, names.map((name) => path.join(root, name)), home,
          plugin, store, view, place).findings;
      } catch (error) {
        // A fault of the harness is no finding: no session can fix it.
        if (!(error instanceof Missing) || error.fault === 'harness') throw error;
        found = error instanceof BadQuestions && type !== 'questions' ? [] : [error.message];
        // The entries of more are findings when the error lists them, else the cause of the
        // first, on the lines after it.
        if (found.length && error.listed) found.push(...error.more);
        else if (found.length) found = [[error.message, ...(error.more || [])].join('\n')];
      }
    }
    drafts.push(...compareDraft(root, def, names, found, verdict, workflow, store));
  }
  return drafts;
}

// The point of end on the hook points that the session reached with no record of their hooks.
const HOOKS_NONE = (points) => `The run skipped the hooks at ${points.length < 2 ? points[0]
  : `${points.slice(0, -1).join(', ')} and ${points.at(-1)}`}.`;

// endHooks finds each point inside a session, of the hooks that home lists, that the session
// reached with no record of its hooks. A point is reached when the ledger of steps under
// root/.reports has a row of the run and the session, of the point's workflow, of the kind
// that points of the ledger's rules gives for the point, and done. Each result is { line,
// point, item }, as endList reads it, with the point's name as item.
function endHooks(root, home, ledger, run, session) {
  if (!ledger || !ledger.points) return [];
  const inside = hooksIn(home).filter((hook) => hook.point_at === 'inside');
  if (!inside.length) return [];
  let rows = [];
  try {
    rows = JSON.parse(fs.readFileSync(path.join(root, '.reports', ledger.file), 'utf8')).steps;
  } catch {
    // No ledger, so no point is reached.
  }
  const file = recordsFile(root, session);
  const recorded = new Set(fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, 'utf8')).hooks.map((record) => record.at) : []);
  const reached = new Set(inside.filter((hook) => !recorded.has(hook.at) &&
    rows.some((row) => row.run === run && row.session === session && row.state === 'done' &&
      row.workflow === hook.workflow && row.kind === ledger.points[hook.at]))
    .map((hook) => hook.at));
  return [...reached].map((at) => ({
    line: `Run checks.cjs hooks ${at}, which the session reached with no record of its hooks.\n` +
      `The records of the session are in .reports/${path.basename(file)}.`,
    point: HOOKS_NONE,
    item: at,
  }));
}

// leftLine returns the line of the output of end for the text of a point that endList left
// out, which END_POINT counts.
const leftLine = (text) => 'Fix the problem of the point on the next line, which points.json ' +
  `left out.\n${text}`;

// endList returns the points that end writes: the points kept, then one point run_again for
// each kind of problem of found. The point of an entry of found is a text, or a function of
// the items of its kind, such as OUTBOX_BROKEN with item the type: the entries of one
// function give one point, with their items in order, each once. When the points would pass
// MAX_POINTS, it keeps MAX_POINTS - 1 of them, the answer points first, each group in its
// order, and adds END_POINT with the count left out. left has the texts of the points left
// out.
function endList(kept, found) {
  const kinds = new Map();
  for (const { point, item } of found) {
    if (!point) continue;
    if (!kinds.has(point)) kinds.set(point, []);
    const items = kinds.get(point);
    if (item !== undefined && !items.some((one) => JSON.stringify(one) === JSON.stringify(item))) {
      items.push(item);
    }
  }
  const mine = [...kinds].map(([point, items]) => ({
    text: typeof point === 'function' ? point(items) : point, action: 'run_again',
  }));
  let all = [...kept, ...mine];
  let left = [];
  if (all.length > MAX_POINTS) {
    all = [...all.filter((point) => point.action === 'answer'),
      ...all.filter((point) => point.action !== 'answer')];
    left = all.slice(MAX_POINTS - 1);
    all = [...all.slice(0, MAX_POINTS - 1),
      { text: END_POINT(left.length), action: 'run_again' }];
  }
  return { kept: all.filter((point) => kept.includes(point)),
    mine: all.filter((point) => !kept.includes(point)).map((point) => point.text),
    list: all, left: left.map((point) => point.text) };
}

module.exports = {
  END_POINT, NOT_REVIEWED, REPORT_NONE, REVIEW_NONE, DRAFT_BROKEN, POINTS_BROKEN, OUTBOX_BROKEN,
  OUTBOX_SETUP, FAULT_POINT, FAULT_SETUP, FAULT_UNREAD, HOOKS_NONE, REPORT_FILE, VERDICT_UNREAD,
  unchanged, endDrafts, endHooks, endList, hooksIn, leftLine, recordsFile, verdictDrafts,
};
