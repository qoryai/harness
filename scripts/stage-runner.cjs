// A stand-in for the stage runner of Qory Apiary, for the tests of a stage of
// modules/software-factory/process.yaml on a qory stub. processOf reads the process document
// of the template, and stageOf a stage of one of its processes; runStage runs one stage's
// sequence with a function in place of qory, and returns the runs and how the stage ended.
// The rules follow lib/apiary/stages/runner.ex of Qory Apiary: an entry or a loop whose
// condition is not met is passed over; in a loop, passed from any workflow leaves the loop,
// escalate escalates, and another verdict or none runs the next workflow; outside a loop,
// passed and changes-requested go on, no verdict from a workflow whose stack entry has
// judges: false goes on too, and another verdict or none escalates; at the end, a required
// output with no version made in the stage on the work item runs another round of the last
// loop that was not passed over, and the gate follows.
// Outside a loop, changes-requested from an entry with a return key to an earlier stage
// returns the work item there, and escalates at the key's limit of returns. The limit applies
// to the returns of that entry, not of the stage, as returns/3 of lib/apiary/stages.ex
// counts them. In a loop, an entry may have a return key to its own stage: its run returns the
// work item to the first entry of the stage, as a new run, only when its verdict
// changes-requested has a point go_back, and any other verdict goes round as before. The
// return is not feedback, so an entry with {feedback: new} runs only when a member's note
// came with the return.
// requestChanges returns the stage that Request changes at a gate enters. A
// condition {track: <id>} is met when the track of the work item is that id, so a work item
// with no track meets none. A condition {feedback: new} on a workflow entry is met while the
// work item has feedback that no run of a reader handled, an entry with that condition or one
// of a process that starts on new feedback: note adds feedback, and a run that ends passed or
// changes-requested handles the feedback before its start, for each reader. A run that asks
// questions ends the stage waiting_answers, in any round, and handles nothing: the next
// runStage on the same work item stands for the answers, which run the entry again. An item
// with both when and unless throws, as the save of such a process fails in Qory Apiary, and
// so does {feedback: new} on a loop, an input or an output.
// The stub models no cancelled run and no withdrawn version, which
// the check of Qory Apiary leaves out. A key or a condition that this file does not run
// throws, so a test cannot pass over it; full_suite of an entry, which decides only whether
// qory runs the full suite after the session, is allowed and has no effect here.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const PROCESS = path.join(__dirname, '../modules/software-factory/process.yaml');
const STACK = path.join(__dirname, '../stacks/software/qory-stack.yaml');

// silent returns the names of the workflows whose entry in the stack has judges: false: a
// session of one records no verdict, and a later workflow of the stage judges. An entry can
// span lines; the key is read before the first map inside the entry ends.
const silent = () => [...fs.readFileSync(STACK, 'utf8')
  .matchAll(/^ {2}([a-z0-9-]+): \{[^}]*\bjudges: false\b/gm)].map((found) => found[1]);

// scalar returns the value of a plain YAML scalar: a boolean, an integer or a string.
function scalar(text) {
  if (text === 'true' || text === 'false') return text === 'true';
  if (/^-?[0-9]+$/.test(text)) return Number(text);
  return text;
}

// flow returns the value of a YAML flow mapping or sequence of plain scalars, such as
// `{kind: person, tracks: [standard]}`.
function flow(text) {
  let at = 0;
  const value = () => {
    while (text[at] === ' ') at += 1;
    const open = text[at];
    if (open !== '{' && open !== '[') {
      const end = text.slice(at).search(/[,}\]]/);
      const word = text.slice(at, end < 0 ? text.length : at + end).trim();
      at = end < 0 ? text.length : at + end;
      return scalar(word);
    }
    at += 1;
    const out = open === '{' ? {} : [];
    for (;;) {
      while (text[at] === ' ' || text[at] === ',') at += 1;
      if (text[at] === (open === '{' ? '}' : ']')) {
        at += 1;
        return out;
      }
      if (at >= text.length) throw new Error(`Close the flow value ${text}.`);
      if (open === '[') {
        out.push(value());
      } else {
        const colon = text.indexOf(':', at);
        const key = text.slice(at, colon).trim();
        at = colon + 1;
        out[key] = value();
      }
    }
  };
  return value();
}

const indentOf = (line) => line.length - line.trimStart().length;

// block returns [value, next]: the value of the YAML block that starts at lines[at] with the
// indent indent, and the index of the first line after it. It reads block mappings, block
// sequences, folded scalars (>- and |-), flow values and plain scalars.
function block(lines, at, indent) {
  const sequence = lines[at].trimStart().startsWith('- ');
  const out = sequence ? [] : {};
  let i = at;
  while (i < lines.length && indentOf(lines[i]) === indent) {
    let text = lines[i].slice(indent);
    let into = out;
    let keyIndent = indent;
    if (sequence) {
      if (!text.startsWith('- ')) break;
      text = text.slice(2);
      keyIndent = indent + 2;
      if (!/^[a-z_][a-z0-9_-]*:( |$)/.test(text)) {
        out.push(text.startsWith('{') || text.startsWith('[') ? flow(text) : scalar(text));
        i += 1;
        continue;
      }
      into = {};
      out.push(into);
    }
    // The keys of a mapping, the first on the line of its item for an item of a sequence.
    let first = true;
    while (i < lines.length && (first || indentOf(lines[i]) === keyIndent)) {
      const line = first ? text : lines[i].slice(keyIndent);
      first = false;
      const match = /^([a-z_][a-z0-9_-]*):(?: (.*))?$/.exec(line);
      if (!match) throw new Error(`Write line ${i + 1} as a key and a value: ${line}`);
      const [, key, rest = ''] = match;
      i += 1;
      if (rest === '>-' || rest === '|-') {
        const parts = [];
        while (i < lines.length && (lines[i].trim() === '' || indentOf(lines[i]) > keyIndent)) {
          parts.push(lines[i].trim());
          i += 1;
        }
        into[key] = parts.join(rest === '>-' ? ' ' : '\n').trim();
      } else if (rest === '') {
        [into[key], i] = block(lines, i, indentOf(lines[i]));
      } else {
        into[key] = rest.startsWith('{') || rest.startsWith('[') ? flow(rest) : scalar(rest);
      }
    }
  }
  return [out, i];
}

// processOf returns the process document of the template text, the YAML under process:, as
// an object. It reads the lines between process: and artifact_types: alone.
function processOf(text = fs.readFileSync(PROCESS, 'utf8')) {
  const lines = text.split('\n');
  const from = lines.indexOf('process:') + 1;
  const to = lines.indexOf('artifact_types:');
  const numbers = [];
  const kept = lines.slice(from, to).filter((line, i) => {
    const used = line.trim() !== '' && !line.trimStart().startsWith('#');
    if (used) numbers.push(from + i + 1);
    return used;
  });
  const [doc, next] = block(kept, 0, 2);
  if (next < kept.length) {
    throw new Error(`Indent line ${numbers[next]} of process.yaml as its block: ${kept[next]}`);
  }
  return doc;
}

// processesOf returns the processes of doc, a process document: its list processes in a
// qory.process/v2 document, and in a v1 document one process of its stages that starts at take
// in, as Qory Apiary reads a v1 document.
function processesOf(doc) {
  if (doc.schema === 'qory.process/v2') return doc.processes;
  if (doc.schema === 'qory.process/v1') return [{ start: { take_in: true }, stages: doc.stages }];
  throw new Error('Set schema under process: in process.yaml to qory.process/v1 or ' +
    `qory.process/v2: ${doc.schema}`);
}

// stageOf returns the stage whose name is name, of any process of the process document.
function stageOf(name, text) {
  const stage = processesOf(processOf(text)).flatMap((one) => one.stages)
    .find((one) => one.name === name);
  if (!stage) throw new Error(`Add the stage ${name} to process.yaml.`);
  return stage;
}

// workItem returns the state of a work item for runStage: the versions of each type, each
// with the time it was stored, its size and the stage it was made in, the newest passed
// run of each entry, the id of its track, null before a gate recorded one, the time of its
// newest feedback, null with none, and the start of the newest run that handled feedback.
function workItem(types = {}, track = null) {
  const item = { clock: 0, versions: {}, passed: {}, returns: {}, track, feedback: null,
    handled: 0 };
  for (const [type, size] of Object.entries(types)) store(item, type, size);
  return item;
}

// store adds a version of type, made in the stage with the id stage, to the work item, at the
// next time of its clock. A version of an earlier stage has no stage here.
function store(item, type, size = 1, stage = null) {
  item.clock += 1;
  (item.versions[type] = item.versions[type] || []).push({ at: item.clock, size, stage });
}

// note adds feedback to the work item at the next time of its clock: a member's note, answer
// or comment. A run's return of the work item to the stage adds none, a Move back on an
// escalation included. With shown, an entry of the notes of
// `work-item show`, item.notes keeps it for the runs that read them.
function note(item, shown = null) {
  item.clock += 1;
  item.feedback = item.clock;
  if (shown !== null) (item.notes = item.notes || []).push(shown);
}

const newest = (item, type) => (item.versions[type] || []).at(-1);

// met returns whether a condition holds for the entry at key, as the condition of
// v1.schema.json of Qory Apiary defines it.
function met(item, condition, key) {
  const keys = Object.keys(condition).sort().join(',');
  if (keys === 'track') return item.track === condition.track;
  if (keys === 'feedback' && condition.feedback === 'new') {
    return item.feedback !== null && item.handled < item.feedback;
  }
  const version = newest(item, condition.input);
  if (keys === 'changed,input' && condition.changed === true) {
    return Boolean(version) && (!(key in item.passed) || version.at > item.passed[key]);
  }
  if (keys === 'input') return Boolean(version) && version.size > 0;
  throw new Error(`Add the condition ${JSON.stringify(condition)} to scripts/stage-runner.cjs.`);
}

// onFeedback returns whether entry has the condition {feedback: new}, in when or unless.
const onFeedback = (entry) => [entry.when, entry.unless].some((one) => one &&
  one.feedback === 'new');

// startsOnFeedback returns whether stage is of a process of process.yaml that starts on new
// feedback.
const startsOnFeedback = (stage) => processesOf(processOf()).some((one) =>
  one.start.feedback === 'new' && one.stages.some((each) => each.id === stage.id));

// holds returns whether no condition holds entry back. An item has one condition, when or
// unless: Qory Apiary fails the save of a process whose item has both.
function holds(item, entry, key) {
  if (entry.when && entry.unless) {
    throw new Error('Give the item one condition, when or unless.\nQory Apiary saves no ' +
      `process with both: ${JSON.stringify(entry)}`);
  }
  if (!entry.workflow && onFeedback(entry)) {
    throw new Error('Move {feedback: new} to a workflow entry.\nQory Apiary saves no ' +
      `process with it on a loop, an input or an output: ${JSON.stringify(entry)}`);
  }
  return (!entry.when || met(item, entry.when, key)) &&
    (!entry.unless || !met(item, entry.unless, key));
}

// earlierOf returns the ids of the stages before stage in its process of process.yaml, the
// stages that a return key may name (facts.earlier of runner.ex); none for a stage that is not
// in it.
function earlierOf(stage) {
  for (const one of processesOf(processOf())) {
    const ids = one.stages.map((each) => each.id);
    const at = ids.indexOf(stage.id);
    if (at >= 0) return ids.slice(0, at);
  }
  return [];
}

// returnOf returns the stage of the return key of entry when that stage is earlier, else
// null, as return_key/3 of runner.ex reads it: the condition of the entry plays no part.
const returnOf = (stage, entry) => (entry.return && earlierOf(stage).includes(entry.return.stage)
  ? entry.return.stage : null);

// requestChanges returns the id of the stage that Request changes at the gate of stage enters,
// as step/4 of runner.ex does with :request_changes: the stage of the first entry with a
// return key (gate_return/2), which the work item enters at its first entry, with no return
// counted. A stage with no such key runs its sequence again from its first loop, which this
// file does not run, so it throws.
function requestChanges(stage) {
  const entry = (stage.sequence || []).find((one) => !one.loop && returnOf(stage, one));
  if (!entry) {
    throw new Error(`Add Request changes at the gate of ${stage.name} to ` +
      'scripts/stage-runner.cjs.');
  }
  return entry.return.stage;
}

// only throws when object has a key that keys does not list.
function only(object, keys, what) {
  const other = Object.keys(object).filter((key) => !keys.includes(key));
  if (other.length) {
    throw new Error(`Add ${other.join(', ')} of ${what} to scripts/stage-runner.cjs.`);
  }
}

// runStage runs the sequence of stage for item. qory(workflow, round) returns what the run
// did: { verdict, push, questions, go_back }, the verdict (passed, changes-requested, escalate,
// or null for none), the types that it stored, true when it left open questions, and true
// when a verdict changes-requested has a point go_back. The result has
// the runs, as { workflow, round }, and end: waiting_inputs, waiting_answers, escalated (with
// cause), at_gate, approved (with automatic: true), or returned (with stage, the id of the
// earlier stage that the work item enters, or of this stage after a go-back from a loop).
function runStage(stage, item, qory) {
  only(stage, ['id', 'name', 'description', 'shared_run', 'inputs', 'sequence', 'outputs',
    'gate'], `stage ${stage.name}`);
  const runs = [];
  const missing = (list) => (list || []).filter((one) => one.required && holds(item, one))
    .map((one) => one.type);
  if (missing(stage.inputs).filter((type) => !newest(item, type)).length) {
    return { runs, end: 'waiting_inputs' };
  }
  // start runs entry and returns its verdict, or WAITS when the run left open questions:
  // open questions come first, whatever the verdict of the run.
  const WAITS = Symbol('waiting_answers');
  const RETURNS = Symbol('returned');
  let wentBack = false;
  const start = (entry, key, round) => {
    item.clock += 1;
    const queued = item.clock;
    runs.push({ workflow: entry.workflow, round });
    const { verdict = null, push = [], questions = false, go_back: back = false } =
      qory(entry.workflow, round);
    wentBack = verdict === 'changes-requested' && back === true;
    for (const type of push) store(item, type, 1, stage.id);
    if (questions) return WAITS;
    if (verdict === 'passed') item.passed[key] = queued;
    if ((onFeedback(entry) || startsOnFeedback(stage)) &&
        (verdict === 'passed' || verdict === 'changes-requested')) {
      item.handled = queued;
    }
    return verdict;
  };
  const sequence = stage.sequence || [];
  let lastLoop = null;
  let rounds = 0;
  // loop runs the loop at index at from round first: null when a run passed, or when every
  // entry was passed over, WAITS when a run left open questions, RETURNS when a run of an
  // entry with a return key asked to go back, else the cause of its escalation.
  const loop = (entry, at, first) => {
    const { rounds: limit, body } = entry.loop;
    for (let round = first; round <= limit; round += 1) {
      rounds = round;
      let ran = false;
      for (const [j, one] of body.entries()) {
        only(one, ['workflow', 'when', 'unless', 'return', 'full_suite'],
          `an entry of the loop at ${at}`);
        if (one.return) {
          only(one.return, ['stage', 'limit'], `the return of an entry of the loop at ${at}`);
          if (one.return.stage !== stage.id) {
            throw new Error(`Set the return of ${one.workflow} to ${stage.id}: in a loop, an ` +
              'entry returns to its own stage only.');
          }
        }
        if (!holds(item, one, `${at}.${j}`)) continue;
        ran = true;
        const verdict = start(one, `${at}.${j}`, round);
        if (verdict === WAITS) return WAITS;
        if (wentBack && one.return) {
          const counted = `${stage.id} ${at}.${j}`;
          const returns = item.returns[counted] || 0;
          if (returns >= (one.return.limit || 2)) return 'return_limit';
          item.returns[counted] = returns + 1;
          return RETURNS;
        }
        if (verdict === 'passed') return null;
        if (verdict === 'escalate') return 'escalate';
      }
      if (!ran) return null;
    }
    return 'round_limit';
  };
  for (const [at, entry] of sequence.entries()) {
    if (entry.loop) {
      only(entry, ['loop', 'when', 'unless'], `the loop at ${at}`);
      only(entry.loop, ['rounds', 'body'], `the loop at ${at}`);
      if (!holds(item, entry, `${at}`)) continue;
      // A loop whose every body entry is held back is passed over, as in Qory Apiary.
      if (!entry.loop.body.some((one, place) => holds(item, one, `${at}.${place}`))) continue;
      lastLoop = [entry, at];
      const cause = loop(entry, at, 1);
      if (cause === WAITS) return { runs, end: 'waiting_answers' };
      if (cause === RETURNS) return { runs, end: 'returned', stage: stage.id };
      if (cause) return { runs, end: 'escalated', cause };
      continue;
    }
    only(entry, ['workflow', 'when', 'unless', 'return', 'full_suite'], `the entry at ${at}`);
    if (entry.return) only(entry.return, ['stage', 'limit'], `the return of the entry at ${at}`);
    if (!holds(item, entry, `${at}`)) continue;
    const verdict = start(entry, `${at}`, rounds);
    if (verdict === WAITS) return { runs, end: 'waiting_answers' };
    const back = returnOf(stage, entry);
    if (verdict === 'changes-requested' && back) {
      const counted = `${stage.id} ${at}`;
      const returns = item.returns[counted] || 0;
      if (returns >= (entry.return.limit || 2)) {
        return { runs, end: 'escalated', cause: 'return_limit' };
      }
      item.returns[counted] = returns + 1;
      return { runs, end: 'returned', stage: back };
    }
    // An entry with judges: false and no verdict goes on only when a later entry of the
    // sequence runs, as in Qory Apiary: with none, no workflow judges, and the run stops.
    const later = sequence.slice(at + 1).some((one, more) => {
      const place = at + 1 + more;
      if (!holds(item, one, `${place}`)) return false;
      return !one.loop || one.loop.body.some((part, j) => holds(item, part, `${place}.${j}`));
    });
    if (verdict === null && silent().includes(entry.workflow) && later) continue;
    if (verdict !== 'passed' && verdict !== 'changes-requested') {
      return { runs, end: 'escalated', cause: verdict === 'escalate' ? 'escalate' : 'run_stopped' };
    }
  }
  // The Exists checks: a required output with no version made in the stage on the work item,
  // by this entry into the stage or an earlier one, runs another round of the last loop.
  const made = (type) => (item.versions[type] || []).some((one) => one.stage === stage.id);
  for (;;) {
    const gaps = missing(stage.outputs).filter((type) => !made(type));
    if (!gaps.length) break;
    if (!lastLoop) return { runs, end: 'escalated', cause: 'check_failed', gaps };
    const [entry, at] = lastLoop;
    const cause = rounds < entry.loop.rounds ? loop(entry, at, rounds + 1) : 'round_limit';
    if (cause === WAITS) return { runs, end: 'waiting_answers' };
    if (cause === RETURNS) return { runs, end: 'returned', stage: stage.id };
    if (cause) return { runs, end: 'escalated', cause, gaps };
  }
  only(stage.gate, ['kind', 'approvers', 'tracks'], `the gate of ${stage.name}`);
  return stage.gate.kind === 'none'
    ? { runs, end: 'approved', automatic: true }
    : { runs, end: 'at_gate' };
}

module.exports = { processOf, processesOf, stageOf, workItem, store, note, runStage,
  requestChanges };
