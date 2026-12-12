// Tests of the process file format, qory.process/v1 and v2: the schema of process.yaml in
// schemas/process.schema.json of running-a-software-workflow, each of its keys and each of its
// refusals, against process.yaml and an example of another workspace type, and the readers of
// the stages in scripts/stage-runner.cjs.
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const MODULES = path.join(__dirname, '../modules');
const SKILL = path.join(MODULES, 'software-factory/skills/running-a-software-workflow');
const PROCESS = path.join(MODULES, 'software-factory/process.yaml');
const core = require(path.join(MODULES, 'core/skills/running-a-workflow/lib/schema.cjs'));
const { processOf, processesOf, stageOf } = require('./stage-runner.cjs');

// SCHEMA is schemas/process.schema.json in the keywords that lib/schema.cjs reads: a default
// keyword is left out, and a false schema is {not: {}}. A member named default, as of
// start_stage, is a schema object and stays.
const SCHEMA = (() => {
  const file = path.join(SKILL, 'schemas/process.schema.json');
  const schema = JSON.parse(fs.readFileSync(file, 'utf8'), (key, value) => {
    if (key === 'default' && (value === null || typeof value !== 'object')) return undefined;
    if (value === false && key !== 'additionalProperties') return { not: {} };
    return value;
  });
  return { file, schema, patterns: core.compile(schema, file) };
})();

// template returns a process.yaml of a customer-care workspace with the process document doc.
const template = (doc) => ({
  apiVersion: 'qory.dev/v1alpha1', name: 'Support desk', summary: 'Agents answer cases.',
  description: 'An agent drafts each answer, and a person checks it.', type: 'customer-care',
  stack: 'support', process: doc,
});

// errorsOf returns the findings of the schema for the process document doc.
const errorsOf = (doc) => core.errors(SCHEMA, template(doc), 'process.yaml');

const ANSWER = 'pr_0000000001';
const CHECK = 'pr_0000000002';
const FOLLOW = 'pr_0000000003';

// full returns a qory.process/v2 document with every key of the format: three processes,
// each with another start, a single step, a stage with no workflow, start_stage and then.
function full() {
  return {
    schema: 'qory.process/v2',
    machine: 'default',
    chain_limit: 5,
    tracks: [{ id: 'standard', name: 'Standard', description: 'Every case.' }],
    processes: [
      {
        id: ANSWER, name: 'Answer', start: { take_in: true },
        start_stage: { picked_by: CHECK, from: ['st_0000000002', 'st_0000000003'],
          default: 'st_0000000003' },
        stages: [
          { id: 'st_0000000001', name: 'Read', sequence: [{ workflow: 'read-the-case' }],
            gate: { kind: 'none' } },
          { id: 'st_0000000002', name: 'Draft', hands_over: false,
            sequence: [{ loop: { rounds: 2, body: [{ workflow: 'draft-an-answer' }] } }],
            outputs: [{ type: 'reply-draft', required: true }] },
          { id: 'st_0000000003', name: 'Send', hands_over: true, sequence: [] },
        ],
      },
      {
        id: CHECK, name: 'Check a reply',
        start: { feedback: 'new', member: true,
          when: { stage_reached: { process: ANSWER, stage: 'st_0000000002' } } },
        round_limit: 2, access: 'read', machine: 'large',
        stages: [{ id: 'st_0000000004', name: 'Check a reply', shared_run: true,
          sequence: [{ workflow: 'check-the-tone' }] }],
        then: { 'changes-requested': { process: ANSWER, stage: 'st_0000000002' },
          passed: { process: FOLLOW, stage: 'st_0000000005' } },
      },
      {
        id: FOLLOW, name: 'Follow up', start: { event: 'case.replied' }, access: 'write',
        stages: [{ id: 'st_0000000005', name: 'Follow up', sequence: [] }],
      },
    ],
  };
}

// changed returns full() after change, a function of the document.
function changed(change) {
  const doc = full();
  change(doc);
  return doc;
}

// firstLine returns the first line of finding, with the whole JSON pointer in place of one
// that the line shortens.
function firstLine(finding) {
  const whole = /^The whole JSON pointer is (\S+)\.$/m.exec(finding);
  const [first] = finding.split('\n');
  return whole ? first.replace(/\/\S*\.\.\.\S*(?= of )/, whole[1]) : first;
}

// refused checks that the document of change has exactly the findings lines, the first line
// of each finding.
function refused(change, ...lines) {
  assert.deepEqual(errorsOf(changed(change)).map(firstLine), lines);
}

test('process.yaml matches the schema of the process file, and so does its v1 form', () => {
  const doc = processOf();
  assert.deepEqual(errorsOf(doc), []);
  // The v1 document that process.yaml was before v2: Deliver's stages alone.
  const { machine, tracks, processes } = doc;
  assert.deepEqual(errorsOf({ schema: 'qory.process/v1', machine, tracks,
    stages: processes.find((one) => one.name === 'Deliver').stages }), []);
});

// process.yaml has five processes. Deliver has the stages of the v1 file and starts at take
// in; Analyze feedback picks its start stage. Analyze feedback runs once Deliver has reached
// Build, and moves Deliver back to Build. Resolve conflicts and Fix failed checks each have
// one stage of one workflow, started by an event or a member. Update from base has one stage
// with no workflow, whose run writes.
test('process.yaml has the five processes in the order of their lanes', () => {
  const doc = processOf();
  assert.equal(doc.schema, 'qory.process/v2');
  assert.equal(doc.chain_limit, 5);
  const [deliver, resolve, analyze, fix, update] = doc.processes;
  const BUILD = 'st_6ns22c4pav';
  // The order is the rank, in the order of the lanes (1240 (a)), and Deliver comes first.
  // Analyze feedback may come after it: a member's note starts Analyze feedback, and only its
  // changes-requested moves Deliver back to Build, so Build never runs before the note is
  // sorted (1205 (a)).
  assert.deepEqual(doc.processes.map(({ id, name }) => [id, name]), [
    ['pr_7whv0xsbsg', 'Deliver'], ['pr_8htn51amwd', 'Resolve conflicts'],
    ['pr_sh3kxwa7kb', 'Analyze feedback'], ['pr_1s52kpm3y1', 'Fix failed checks'],
    ['pr_mk63qn1fdz', 'Update from base']]);
  assert.deepEqual(deliver.stages.map((stage) => stage.name),
    ['Explore', 'Shape', 'Build', 'Verify', 'Release']);
  assert.deepEqual(deliver.start, { take_in: true });
  assert.deepEqual(deliver.start_stage, { picked_by: analyze.id,
    from: ['st_p9w5cvh311', BUILD, 'st_m1mqbeywdg'], default: 'st_m1mqbeywdg' });
  assert.deepEqual(deliver.stages.filter((stage) => deliver.start_stage.from.includes(stage.id))
    .map((stage) => stage.name), ['Shape', 'Build', 'Verify']);
  assert.equal(deliver.stages[2].id, BUILD);
  const { stages: [triage], ...analyzeKeys } = analyze;
  assert.deepEqual(analyzeKeys, { id: analyze.id, name: 'Analyze feedback',
    start: { feedback: 'new', member: true,
      when: { stage_reached: { process: deliver.id, stage: BUILD } } },
    round_limit: 2, then: { 'changes-requested': { process: deliver.id, stage: BUILD } } });
  // The stage reads Build's inputs, none of them required: a work item taken in with a
  // draft may have no proposal, and Analyze feedback picks its start stage before any stage.
  const item = (type, required) => ({ type, required });
  assert.deepEqual(triage, { id: 'st_zr4p98sye1', name: 'Analyze feedback', shared_run: true,
    inputs: ['proposal', 'spec', 'acceptance-criteria', 'demo-scenarios']
      .map((type) => item(type, false)),
    sequence: [{ workflow: 'analyze-feedback' }],
    outputs: ['feedback', 'questions', 'build-ledger'].map((type) => item(type, false)),
    gate: { kind: 'none' } });
  // Resolve conflicts and Fix failed checks work on the delivered change: they read the
  // approved versions that it was built against, move no stage of Deliver and have no then.
  for (const [one, event, stage, workflow] of [
    [resolve, 'change.conflicted', 'st_7j81k6kkdz', 'resolve-conflicts'],
    [fix, 'change.checks_failed', 'st_dv07zvw92x', 'fix-failed-checks']]) {
    assert.deepEqual(one, { id: one.id, name: one.name, start: { event, member: true },
      round_limit: 2, stages: [{ id: stage, name: one.name, shared_run: true,
        inputs: ['proposal', 'acceptance-criteria', 'build-plan', 'acceptance-lock']
          .map((type) => item(type, false)),
        sequence: [{ workflow }], outputs: [item('questions', false)],
        gate: { kind: 'none' } }] });
  }
  // Build runs no analyze-feedback: one feedback starts one run, of Analyze feedback.
  const workflows = (stage) => JSON.stringify(stage.sequence).match(/"workflow":"[a-z-]+"/g);
  assert.deepEqual(deliver.stages.flatMap((stage) => workflows(stage) || [])
    .filter((one) => one.includes('analyze-feedback')), []);
  assert.deepEqual(update, { id: update.id, name: 'Update from base',
    start: { event: 'change.out_of_date' }, round_limit: 2, access: 'write',
    stages: [{ id: 'st_2p9202s6j9', name: 'Update from base', sequence: [],
      gate: { kind: 'none' } }] });
  // A run has shared_run only at write access, for a change request, or in a stage with
  // shared_run: true. Build and Verify have it, and so do the stages of Resolve conflicts,
  // Analyze feedback and Fix failed checks, which write the change. Release runs nothing, and
  // Update from base writes by its access.
  const shared = doc.processes.flatMap((one) => one.stages)
    .filter((stage) => stage.shared_run === true).map((stage) => stage.name);
  assert.deepEqual(shared,
    ['Build', 'Verify', 'Resolve conflicts', 'Analyze feedback', 'Fix failed checks']);
  // No two stages of the file have the same id.
  const ids = doc.processes.flatMap((one) => one.stages.map((stage) => stage.id));
  assert.equal(new Set(ids).size, ids.length);
});

test('a v2 document with every key passes, and so does a v1 document', () => {
  assert.deepEqual(errorsOf(full()), []);
  // Each access level, a process with only a member start, and none with no start.
  for (const access of ['read', 'write-no-push', 'write']) {
    assert.deepEqual(errorsOf(changed((doc) => { doc.processes[0].access = access; })), []);
  }
  assert.deepEqual(errorsOf(changed((doc) => { doc.processes[1].start = { member: true }; })),
    []);
  assert.deepEqual(errorsOf(changed((doc) => { delete doc.processes[2].start; })), []);
  // The optional keys of the document and of start_stage may be left out.
  assert.deepEqual(errorsOf(changed((doc) => {
    for (const key of ['machine', 'chain_limit', 'tracks']) delete doc[key];
    delete doc.processes[0].start_stage.picked_by;
  })), []);
  // 20 processes, at the limit.
  assert.deepEqual(errorsOf(changed((doc) => {
    doc.processes = Array.from({ length: 20 }, (_, at) => ({
      id: `pr_00000000${String(at).padStart(2, '0')}`, name: `Step ${at}`,
      start: { member: true }, stages: [{ sequence: [] }] }));
  })), []);
  // A v1 document: the stages of one process, with keys that v2 has on the document.
  const v1 = { schema: 'qory.process/v1', machine: 'default', tracks: [],
    stages: full().processes[0].stages };
  assert.deepEqual(errorsOf(v1), []);
});

test('the schema refuses a document of another schema, and each v1 refusal stays', () => {
  refused((doc) => { doc.schema = 'qory.process/v3'; },
    'Set /process/schema of process.yaml to a value that the schema lists.');
  const lines = (doc) => errorsOf(doc).map(firstLine);
  assert.deepEqual(lines({ stages: [] }), ['Add the member schema to /process of process.yaml.']);
  const v1 = (stages) => ({ schema: 'qory.process/v1', stages });
  assert.deepEqual(lines({ schema: 'qory.process/v1' }),
    ['Add the member stages to /process of process.yaml.']);
  assert.deepEqual(lines(v1([{ id: 'st_000000000i' }])),
    ['Write /process/stages/0/id of process.yaml so that it matches its pattern.']);
  assert.deepEqual(lines(v1([{ sequence: [{ workflow: ' ' }] }])),
    ['Write /process/stages/0/sequence/0/workflow of process.yaml so that it matches its ' +
      'pattern.']);
  // A v1 document has none of the keys of v2.
  const { processes: [answer], chain_limit } = full();
  for (const extra of [{ processes: [answer] }, { chain_limit },
    { start_stage: answer.start_stage }]) {
    assert.deepEqual(lines({ ...v1(answer.stages), ...extra }),
      [`Write /process/${Object.keys(extra)[0]} of process.yaml in another form.`]);
  }
});

test('the schema refuses each wrong key of a v2 document', () => {
  refused((doc) => { delete doc.processes; },
    'Add the member processes to /process of process.yaml.');
  refused((doc) => { doc.stages = doc.processes[0].stages; },
    'Remove the member "stages" from /process of process.yaml.');
  refused((doc) => { doc.work_stage = 'st_0000000002'; },
    'Remove the member "work_stage" from /process of process.yaml.');
  refused((doc) => { doc.processes = []; },
    'Give /process/processes of process.yaml at least 1 entry.');
  refused((doc) => { doc.processes = { [ANSWER]: doc.processes[0] }; },
    'Write /process/processes of process.yaml as a list.');
  refused((doc) => {
    doc.processes = Array.from({ length: 21 }, () => doc.processes[2]);
  }, 'Cut /process/processes of process.yaml to at most 20 entries.');
  refused((doc) => { doc.machine = 'Large'; },
    'Write /process/machine of process.yaml so that it matches its pattern.');
  refused((doc) => { doc.tracks = {}; }, 'Write /process/tracks of process.yaml as a list.');
  for (const [limit, verb, line] of [[0, 'Set', 'to at least 1'], [21, 'Set', 'to at most 20'],
    [2.5, 'Write', 'as a whole number'], ['5', 'Write', 'as a whole number']]) {
    refused((doc) => { doc.chain_limit = limit; },
      `${verb} /process/chain_limit of process.yaml ${line}.`);
  }
});

test('the schema refuses each wrong key of a process', () => {
  const at = '/process/processes/1';
  refused((doc) => { doc.processes[1] = CHECK; }, `Write ${at} of process.yaml as an object.`);
  for (const key of ['id', 'name', 'stages']) {
    refused((doc) => { delete doc.processes[1][key]; },
      `Add the member ${key} to ${at} of process.yaml.`);
  }
  for (const id of ['pr_000000000', 'pr_00000000001', 'pr_000000000i', 'pr_000000000U',
    'st_0000000001', 'check-a-reply']) {
    refused((doc) => { doc.processes[1].id = id; },
      `Write ${at}/id of process.yaml so that it matches its pattern.`);
  }
  for (const name of ['', ' ']) {
    refused((doc) => { doc.processes[1].name = name; },
      `Write ${at}/name of process.yaml so that it matches its pattern.`);
  }
  refused((doc) => { doc.processes[1].name = 'Check\na reply'; },
    `Remove U+000A from line 1 of ${at}/name of process.yaml.`);
  for (const key of ['workflow', 'when', 'work_stage', 'description']) {
    refused((doc) => { doc.processes[1][key] = 'x'; },
      `Remove the member "${key}" from ${at} of process.yaml.`);
  }
  refused((doc) => { doc.processes[1].stages = []; },
    `Give ${at}/stages of process.yaml at least 1 entry.`);
  for (const [limit, verb, line] of [[0, 'Set', 'to at least 1'], [11, 'Set', 'to at most 10'],
    [1.5, 'Write', 'as a whole number']]) {
    refused((doc) => { doc.processes[1].round_limit = limit; },
      `${verb} ${at}/round_limit of process.yaml ${line}.`);
  }
  refused((doc) => { doc.processes[1].access = 'admin'; },
    `Set ${at}/access of process.yaml to a value that the schema lists.`);
  refused((doc) => { doc.processes[1].machine = 'big machine'; },
    `Write ${at}/machine of process.yaml so that it matches its pattern.`);
  refused((doc) => { doc.processes[1].stages[0] = 'st_0000000003'; },
    `Write ${at}/stages/0 of process.yaml as an object.`);
  refused((doc) => { doc.processes[1].stages[0].sequence = { workflow: 'check-reply' }; },
    `Write ${at}/stages/0/sequence of process.yaml as a list.`);
  refused((doc) => { doc.processes[1].stages[0].shared_run = 'yes'; },
    `Write ${at}/stages/0/shared_run of process.yaml as true or false.`);
  // The st_ rules of a stage hold in a process too.
  refused((doc) => { doc.processes[1].stages[0].id = 'st_00000000o1'; },
    `Write ${at}/stages/0/id of process.yaml so that it matches its pattern.`);
});

test('the schema refuses each wrong start', () => {
  const at = '/process/processes/1/start';
  refused((doc) => { doc.processes[1].start = {}; },
    `Write ${at} of process.yaml in one of its 4 forms.`);
  refused((doc) => { doc.processes[1].start = 'member'; },
    `Write ${at} of process.yaml as an object.`);
  // when alone starts nothing.
  refused((doc) => {
    delete doc.processes[1].start.feedback;
    delete doc.processes[1].start.member;
  },
    `Write ${at} of process.yaml in one of its 4 forms.`);
  refused((doc) => { doc.processes[1].start.take_in = false; },
    `Set ${at}/take_in of process.yaml to true.`);
  refused((doc) => { doc.processes[1].start.member = false; },
    `Set ${at}/member of process.yaml to true.`);
  refused((doc) => { doc.processes[1].start.feedback = 'old'; },
    `Set ${at}/feedback of process.yaml to "new".`);
  refused((doc) => { doc.processes[1].start.then = {}; },
    `Remove the member "then" from ${at} of process.yaml.`);
  // An event of a kind that starts no run, and an event kind of another form.
  for (const kind of ['change.review_commented', 'change.base_failed']) {
    refused((doc) => { doc.processes[1].start.event = kind; },
      `Write ${at}/event of process.yaml in another form.`);
  }
  for (const kind of ['Case.replied', 'case..replied', 'case.replied.', 'x'.repeat(65)]) {
    refused((doc) => { doc.processes[1].start.event = kind; },
      ...(kind.length > 64 ? [`Cut ${at}/event of process.yaml to at most 64 characters.`]
        : [`Write ${at}/event of process.yaml so that it matches its pattern.`]));
  }
  // when has one form: stage_reached, with a process id and a stage id.
  const when = `${at}/when`;
  const set = (value) => (doc) => { doc.processes[1].start.when = value; };
  refused(set({}), `Add the member stage_reached to ${when} of process.yaml.`);
  refused(set({ stage_reached: { process: ANSWER, stage: 'st_0000000002' }, track: 'standard' }),
    `Remove the member "track" from ${when} of process.yaml.`);
  refused(set({ stage_reached: { process: ANSWER } }),
    `Add the member stage to ${when}/stage_reached of process.yaml.`);
  refused(set({ stage_reached: { [ANSWER]: 'st_0000000002' } }),
    `Add the member process to ${when}/stage_reached of process.yaml.`,
    `Add the member stage to ${when}/stage_reached of process.yaml.`,
    `Remove the member "${ANSWER}" from ${when}/stage_reached of process.yaml.`);
  refused(set({ stage_reached: { process: 'Answer', stage: 'Draft' } }),
    `Write ${when}/stage_reached/process of process.yaml so that it matches its pattern.`,
    `Write ${when}/stage_reached/stage of process.yaml so that it matches its pattern.`);
});

test('the schema refuses each wrong start_stage, and start_stage on another process', () => {
  const at = '/process/processes/0/start_stage';
  refused((doc) => { doc.processes[1].start_stage = doc.processes[0].start_stage; },
    'Add the member take_in to /process/processes/1/start of process.yaml.');
  refused((doc) => { delete doc.processes[0].start; },
    'Add the member start to /process/processes/0 of process.yaml.');
  for (const key of ['from', 'default']) {
    refused((doc) => { delete doc.processes[0].start_stage[key]; },
      `Add the member ${key} to ${at} of process.yaml.`);
  }
  refused((doc) => { doc.processes[0].start_stage.from = []; },
    `Give ${at}/from of process.yaml at least 1 entry.`);
  refused((doc) => { doc.processes[0].start_stage.from[0] = 'Draft'; },
    `Write ${at}/from/0 of process.yaml so that it matches its pattern.`);
  refused((doc) => { doc.processes[0].start_stage.from.push('st_0000000002'); },
    `Give ${at}/from of process.yaml each entry once.`);
  refused((doc) => { doc.processes[0].start_stage.default = 'Send'; },
    `Write ${at}/default of process.yaml so that it matches its pattern.`);
  refused((doc) => { doc.processes[0].start_stage.picked_by = 'st_0000000004'; },
    `Write ${at}/picked_by of process.yaml so that it matches its pattern.`);
  refused((doc) => { doc.processes[0].start_stage.reason = 'x'; },
    `Remove the member "reason" from ${at} of process.yaml.`);
});

test('the schema refuses each wrong then', () => {
  const at = '/process/processes/1/then';
  refused((doc) => { doc.processes[1].then = {}; },
    `Write ${at} of process.yaml in one of its 2 forms.`);
  refused((doc) => { doc.processes[1].then.escalate = doc.processes[1].then.passed; },
    `Remove the member "escalate" from ${at} of process.yaml.`);
  refused((doc) => { delete doc.processes[1].then.passed.process; },
    `Add the member process to ${at}/passed of process.yaml.`);
  refused((doc) => { doc.processes[1].then['changes-requested'].stage = 'Build'; },
    `Write ${at}/changes-requested/stage of process.yaml so that it matches its pattern.`);
  refused((doc) => { doc.processes[1].then = 'pr_0000000001'; },
    `Write ${at} of process.yaml as an object.`);
});

// The readers of scripts/stage-runner.cjs read a v1 document as one process that starts at
// take in, and a v2 document as its processes.
test('stage-runner reads the processes of a v1 and of a v2 document', () => {
  const doc = full();
  assert.equal(processesOf(doc), doc.processes);
  const v1 = { schema: 'qory.process/v1', stages: doc.processes[0].stages };
  assert.deepEqual(processesOf(v1), [{ start: { take_in: true }, stages: v1.stages }]);
  assert.throws(() => processesOf({ schema: 'qory.process/v3' }), new RegExp('^Error: Set ' +
    'schema under process: in process.yaml to qory.process/v1 or qory.process/v2: ' +
    'qory.process/v3$'));
  // processOf parses a flow start, and a block then with a key of a hyphen.
  const text = 'process:\n  schema: qory.process/v2\n  processes:\n' +
    `    - id: ${CHECK}\n      name: Check a reply\n` +
    `      start: {feedback: new, when: {stage_reached: {process: ${ANSWER}, stage: st_1}}}\n` +
    '      then:\n        changes-requested: {process: pr_2, stage: st_2}\n' +
    '      stages:\n        - id: st_3\n          name: Check a reply\n          sequence: []\n' +
    'artifact_types:\n';
  assert.deepEqual(processOf(text).processes, [{ id: CHECK, name: 'Check a reply',
    start: { feedback: 'new', when: { stage_reached: { process: ANSWER, stage: 'st_1' } } },
    then: { 'changes-requested': { process: 'pr_2', stage: 'st_2' } },
    stages: [{ id: 'st_3', name: 'Check a reply', sequence: [] }] }]);
  assert.deepEqual(stageOf('Check a reply', text), { id: 'st_3', name: 'Check a reply',
    sequence: [] });
  assert.throws(() => stageOf('Build', text), /^Error: Add the stage Build to process\.yaml\.$/);
});
