// Tests of the checks of the types of Build and Verify, which workflow-checks.cjs of
// running-a-software-workflow adds to the checks script. scripts/check.sh runs them. Each type
// has a version that passes, and each rule a test that breaks it and watches the check fail.
// scripts/testdata/build-verify-samples.json has 58 documents of five JSON types, and
// MORE_SAMPLES has documents of acceptance-criteria, verification and feedback, each valid or
// invalid against the type's JSON Schema. A push runs on a store with the files that qory
// mounts for a push check: index.json and the newest version of the type and of each type that
// its entry in qory-module.yaml reads.
'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const MODULES = path.join(__dirname, '../modules');
const SCRIPT = path.join(MODULES, 'core/skills/running-a-workflow/checks.cjs');
const SKILL = path.join(MODULES, 'software-factory/skills/running-a-software-workflow');
const TESTDATA = path.join(MODULES, 'software-factory/testdata');
const PROCESS = path.join(MODULES, 'software-factory/process.yaml');
const MANIFEST = path.join(MODULES, 'software-factory/qory-module.yaml');
const SAMPLES = require('./testdata/build-verify-samples.json');
const core = require(path.join(MODULES, 'core/skills/running-a-workflow/lib/schema.cjs'));
// schema.load takes the type alone here: the schemas of the software module.
const schema = { ...core, load: (type) => core.load(path.join(SKILL, 'schemas'), type) };
const { main } = require(SCRIPT);
const { watch } = require('./first-line.js');
const { folderOf } = require('./composed-home.js');

const JSON_TYPES = ['pull-request', 'build-ledger', 'acceptance-lock', 'demo-script',
  'demo-evidence', 'feedback', 'verification'];
const DOCUMENT_TYPES = ['build-plan', 'build-report'];
// The JSON types that process.yaml defines with a json_schema: every JSON type but verification,
// a standard type of Qory Apiary.
const CUSTOM_JSON_TYPES = JSON_TYPES.filter((type) => type !== 'verification');
// The custom types that only agents read: process.yaml sets audience: agents on each.
const AGENT_TYPES = ['build-plan', 'build-ledger', 'acceptance-lock', 'demo-script',
  'demo-evidence'];
const C1 = '5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e';
const C2 = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';
const H = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const T = '2026-11-15T10:00:00Z';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'build-verify-test-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const clone = (value) => JSON.parse(JSON.stringify(value));
const text = (value) => (typeof value === 'string' ? value : JSON.stringify(value));

// ---- Valid versions of each type, on the testdata's criteria and scenarios -----------------

// CRITERIA is the acceptance-criteria.json of the testdata, parsed.
const CRITERIA = JSON.parse(fs.readFileSync(path.join(TESTDATA, 'acceptance-criteria.json'),
  'utf8'));

// criteriaDoc returns CRITERIA after change, a function of its list of criteria.
function criteriaDoc(change = () => {}) {
  const doc = clone(CRITERIA);
  change(doc.criteria);
  return doc;
}

// criterionOf returns the criterion id of the list of criteria.
const criterionOf = (list, id) => list.find((one) => one.id === id);

const STEPS = [
  ['Open the saved reply for delayed orders.',
    'The reply lists the support hours as 8:00 to 20:00.'],
  ['Read the sentence after the hours.',
    'The hours apply every day, on weekends and public holidays too.'],
];

const SCRIPT_DOC = {
  scenario: 'scenario-1',
  title: 'Read the new hours',
  evidence: 'film',
  source: { version: 1 },
  setup: [
    { do: 'open', url: '/sign-in' },
    { do: 'type', target: '#email', text: 'sam@example.com' },
    { do: 'type', target: '#password', variable: 'DEMO_PASSWORD' },
    { do: 'press', key: 'Enter' },
  ],
  steps: STEPS.map(([title, expected], place) => ({
    step: place + 1, title, expected,
    actions: [{ do: 'click', target: 'text=Delayed order' }],
  })),
};

const EVIDENCE_DOC = {
  scenario: 'scenario-1',
  title: 'Read the new hours',
  commit: C2,
  planned: 'film',
  evidence: 'film',
  verdict: 'passed',
  script: { type: 'demo-script', name: 'scenario-1', version: 1 },
  media: { type: 'demo-video', name: 'scenario-1', version: 1 },
  steps: STEPS.map(([title, expected], place) => ({
    step: place + 1, title, expected, verdict: 'passed',
    frames: [{ at: 'start', time_ms: place * 4000 }, { at: 'reached', time_ms: place * 4000 + 2000 }],
  })),
};

// The hash that a lock lists for the check of ac-4: the SHA-256 of the JSON text of its text and
// its check.
const AC4_HASH = crypto.createHash('sha256').update(JSON.stringify(
  [criterionOf(CRITERIA.criteria, 'ac-4').text, criterionOf(CRITERIA.criteria, 'ac-4').check]))
  .digest('hex');

// hashesOf returns the hash of each live criterion of doc by id, as a lock records it in
// /criteria/sha256.
const hashesOf = (doc) => Object.fromEntries(doc.criteria.filter((one) => !one.removed)
  .map((one) => [one.id, crypto.createHash('sha256')
    .update(JSON.stringify([one.text, one.check])).digest('hex')]));

const LOCK_DOC = {
  criteria: { version: 1, sha256: hashesOf(CRITERIA) },
  start_commit: C1,
  commit: C2,
  checks: [{ criterion: 'ac-4', path: 'tests/corrected-reply.test.ts', sha256: H,
    command: 'npm test -- tests/corrected-reply.test.ts', format: 'junit', failed_with: 1,
    criterion_sha256: AC4_HASH }],
  step_manifest: {
    steps: [{ id: 'ac-4-1', command: 'npm test -- tests/corrected-reply.test.ts',
      result_file: 'reports/junit.xml', minutes: 5,
      read_only: [{ path: 'tests/corrected-reply.test.ts' }] }],
    put_back: { base: [{ commit: C2 }], folders: [{ path: 'tests' }], keep: [],
      steps: ['ac-4-1'] },
  },
};

const ledgerRow = (id, pass, extra = {}) => ({
  id, pass, kind: id.split(':')[0], workflow: 'implement-changes', inputs: H, state: 'done',
  base: C1, commit: C2, replays: 0, started_at: T, ended_at: T, attempts: [], ...extra,
});

// The Criteria cells of the plan: each criterion as its id and its text in quotes.
const CR1 = 'AC-1, "The saved reply for delayed orders lists the support hours as 8:00 to 20:00"';
const AC2 = 'The reply states that the hours apply every day, on weekends and public holidays too';
const CR2 = `AC-2, "${AC2}"`;
const CR3 = 'AC-3, "The reply states that support is closed on 25 December"';
const CR4 = 'AC-4, "Each customer who got the reply with the old hours receives a corrected reply that lists the new hours"';
const ALL = [CR1, CR2, CR3, CR4].join('; ');

const PLAN = `## Summary

The new support hours go into the saved reply in three deliverables.

App address: \`http://localhost:3000/\`

## Deliverables

| Id | Change | Criteria | Files | Check |
|---|---|---|---|---|
| d-1 | Change the hours in the saved reply. | ${CR1}; ${CR2} | \`replies/delayed-order.md\` | scenario-1 |
| d-2 | Send a corrected reply to each customer. | ${CR4} | \`jobs/corrected-reply.ts\` | \`tests/corrected-reply.test.ts\` |
| d-3 | Add the closed day to the saved reply. | ${CR3} | \`replies/delayed-order.md\` | scenario-2 |

## Commands

| Kind | Command | Test files | Result file | Result format | Source |
|---|---|---|---|---|---|
| targeted | \`npm test --\` | \`**\` | \`reports/junit.xml\` | junit | repository: \`qory.yaml\` |
| full | \`npm test\` | none | \`reports/junit.xml\` | junit | found: \`package.json:12\` |
| lint | none | none | none | none | The storefront has no linter. |
| types | \`npx tsc --noEmit\` | none | none | none | found: \`package.json:9\` |
| build | none | none | none | none | \`package.json\` has no build script. |
| serve | \`npm run dev\` | none | none | none | found: \`package.json:6\` |
`;

const section = (title) => `## ${title}\n\nNone.\n`;
const REPORT_FULL = ['Summary', 'Steps', 'Review rounds', 'Replies', 'Checks', 'Counts',
  'Not run', 'Left out'].map(section).join('\n');
// The fast track: an opening before the first ## heading, then three sections, the first with
// the kind words in its heading.
const OPENING = '# Build report: Fast track\n\nThe change is a document, made on commit abc1234.\n';
const CHECKS = 'Checks that the change is a document';
const REPORT_SHORT = [OPENING, ...[CHECKS, 'Not run', 'Left out'].map(section)].join('\n');

// VERIFICATION is a verification of C2: ac-3 is not verified, each other criterion is met.
const VERIFICATION = {
  target_version: C2,
  criteria_version: 1,
  matrix: [
    { criterion: 'ac-1', state: 'met', evidence: 'Demo video: scenario-1' },
    { criterion: 'ac-2', state: 'met', evidence: 'Demo video: scenario-1' },
    { criterion: 'ac-4', state: 'met',
      evidence: 'Locked check `tests/corrected-reply.test.ts` passed: exit 0, 4 tests.' },
  ],
  not_verified: [{ criterion: 'ac-3', reason: 'The run could not record the demo video of ' +
    '"Read the closed day": the app\'s setup failed.' }],
  failed_scenarios: [],
  model_families: ['claude', 'deepseek'],
};

// verified returns VERIFICATION after change, a function of a copy of it.
function verified(change = () => {}) {
  const doc = clone(VERIFICATION);
  change(doc);
  return doc;
}

// FEEDBACK has one source and one point, and feedbackDoc returns it after change.
const FEEDBACK = {
  sources: [{ kind: 'note', id: 'gd_01jc4t9v2m6x8p3q', at: T, by: 'Sam Example',
    text: 'Show the hours in bold.' }],
  points: [{ id: 'p1', source: 'gd_01jc4t9v2m6x8p3q', quote: 'Show the hours in bold.',
    sort: 'fix', change: 'Show the hours in bold.', reply: 'The run shows the hours in bold.' }],
};
function feedbackDoc(change) {
  const doc = clone(FEEDBACK);
  change(doc);
  return doc;
}

// MORE_SAMPLES has valid and invalid documents of the types whose samples are not in
// scripts/testdata/build-verify-samples.json, in its form.
const MORE_SAMPLES = {
  'acceptance-criteria': {
    valid: [
      { why: 'the criteria of the testdata', doc: CRITERIA },
      { why: 'a removed criterion keeps its text and check', doc: criteriaDoc((list) => {
        criterionOf(list, 'ac-3').removed = { reason: 'The shop never closes.' };
      }) },
    ],
    invalid: [
      { why: 'an id with a leading zero', doc: criteriaDoc((list) => { list[0].id = 'ac-01'; }) },
      { why: 'no criterion', doc: criteriaDoc((list) => list.splice(0)) },
      { why: 'a criterion with no check', doc: criteriaDoc((list) => { delete list[0].check; }) },
      { why: 'a removed criterion with no reason',
        doc: criteriaDoc((list) => { list[2].removed = {}; }) },
      { why: 'a member the schema does not define',
        doc: { ...CRITERIA, version: 1 } },
    ],
  },
  feedback: {
    valid: [
      { why: 'a fix', doc: FEEDBACK },
      { why: 'a source with no point', doc: feedbackDoc((doc) => { doc.points = []; }) },
      ...['es_01jc4t9v2m6x8p3q', 'an_01jc4t9v2m6x8p3q', 'rc_01jc4t9v2m6x8p3q',
        'cm_0123456789abcdef'].map((id) =>
        ({ why: `the source ${id}`, doc: feedbackDoc((doc) => { doc.sources[0].id = id; }) })),
    ],
    invalid: [
      { why: 'no source', doc: feedbackDoc((doc) => { doc.sources = []; }) },
      { why: 'a source of an unknown kind',
        doc: feedbackDoc((doc) => { doc.sources[0].kind = 'check'; }) },
      { why: 'an id of another object',
        doc: feedbackDoc((doc) => { doc.sources[0].id = 'av_01jc4t9v2m6x8p3q'; }) },
      { why: 'an id of another kind of note',
        doc: feedbackDoc((doc) => { doc.sources[0].id = 'xx_01jc4t9v2m6x8p3q'; }) },
      { why: 'a source with no text', doc: feedbackDoc((doc) => { doc.sources[0].text = ''; }) },
      { why: 'a fourth sort', doc: feedbackDoc((doc) => { doc.points[0].sort = 'dispute'; }) },
      { why: 'a state', doc: feedbackDoc((doc) => { doc.points[0].state = 'open'; }) },
      { why: 'a point with no quote', doc: feedbackDoc((doc) => { delete doc.points[0].quote; }) },
      { why: 'a change on two lines',
        doc: feedbackDoc((doc) => { doc.points[0].change = 'a\nb'; }) },
    ],
  },
  verification: {
    valid: [
      { why: 'a criterion not verified', doc: VERIFICATION },
      { why: 'a full id of 64 digits, a criterion not met and none unverified',
        doc: verified((doc) => {
          doc.target_version = H;
          doc.matrix[0].state = 'not_met';
          doc.not_verified = [];
        }) },
      { why: 'a version that is no commit fits the grammar of any target',
        doc: verified((doc) => { doc.target_version = 'release/2026.11'; }) },
      { why: 'a failed scenario with its cause', doc: verified((doc) => {
        doc.failed_scenarios = [{ scenario: 'scenario-2', cause: 'The demo failed in step 2.' }];
      }) },
    ],
    invalid: [
      { why: 'no failed_scenarios', doc: verified((doc) => { delete doc.failed_scenarios; }) },
      { why: 'a failed scenario with no cause',
        doc: verified((doc) => { doc.failed_scenarios = [{ scenario: 'scenario-2' }]; }) },
      { why: 'a state other than met and not_met',
        doc: verified((doc) => { doc.matrix[0].state = 'needs a person'; }) },
      { why: 'a model family twice', doc: verified((doc) => doc.model_families.push('claude')) },
      { why: 'no model family', doc: verified((doc) => { doc.model_families = []; }) },
      { why: 'a criterion id in upper case',
        doc: verified((doc) => { doc.matrix[0].criterion = 'AC-1'; }) },
      { why: 'no target_version', doc: verified((doc) => { delete doc.target_version; }) },
      { why: 'no criteria_version', doc: verified((doc) => { delete doc.criteria_version; }) },
      { why: 'a criteria_version of 0', doc: verified((doc) => { doc.criteria_version = 0; }) },
      { why: 'a criteria_version as text',
        doc: verified((doc) => { doc.criteria_version = '1'; }) },
      { why: 'a target_version with a space',
        doc: verified((doc) => { doc.target_version = 'main branch'; }) },
      { why: 'an empty reason', doc: verified((doc) => { doc.not_verified[0].reason = ''; }) },
    ],
  },
};

// samplesOf returns the samples of type.
const samplesOf = (type) => SAMPLES[type] || MORE_SAMPLES[type];

const WALKTHROUGH = `# Walkthrough: New support hours
Commit ${C2.slice(0, 7)} · 4 files · 41 lines

## What and why

- Problem: customers read the old hours in the saved reply. (matrix row AC-1)
- Approach: the reply file has the new hours, and a job sends a corrected reply to each customer. \`jobs/corrected-reply.ts:10\`
- Not chosen: a banner on the site; customers read the reply, not the site.
- Shortcoming: the job has no retry. \`jobs/corrected-reply.ts:24\`

## Changes, in build order: reply, then job

### 1. Saved reply
The reply lists the new hours and the closed day.
- \`replies/delayed-order.md\` (changed): the hours and the closed day. \`replies/delayed-order.md:3\`

### 2. Corrected reply job
Sends one reply to each customer who got the old hours.
- \`jobs/corrected-reply.ts\` (new): the job. \`jobs/corrected-reply.ts:10-24\`
- \`tests/corrected-reply.test.ts\` (new): 4 cases.

### Other changes
- \`package-lock.json\` (changed): generated.

## Criteria

| Criterion | Changes | Evidence |
|---|---|---|
| ${CR1} | 1 | matrix row AC-1 |
| ${CR2} | 1 | matrix row AC-2 |
| ${CR3} | 1 | matrix row AC-3 |
| ${CR4} | 2 | matrix row AC-4 |

## Risk on merge

- Undo: reverting the merge is enough; no stored data changes.
- Affects: customers who got the reply with the old hours.

## Not checked

Nothing.
`;

// CHANGED_FILES is the record of the verb files for WALKTHROUGH: the commit C2, 4 files.
const CHANGED_FILES = {
  base: C1, head: C2, changed_lines: 41,
  files: [
    { path: 'replies/delayed-order.md', status: 'M', old_path: null, similarity: null,
      generated: false, binary: false, added: 4, deleted: 2 },
    { path: 'jobs/corrected-reply.ts', status: 'A', old_path: null, similarity: null,
      generated: false, binary: false, added: 25, deleted: 0 },
    { path: 'tests/corrected-reply.test.ts', status: 'A', old_path: null, similarity: null,
      generated: false, binary: false, added: 8, deleted: 0 },
    { path: 'package-lock.json', status: 'M', old_path: null, similarity: null,
      generated: true, binary: false, added: 1, deleted: 1 },
  ],
};

const VTT = `WEBVTT

1
00:00:00.000 --> 00:00:04.000
${STEPS[0][0]}

2
00:00:04.000 --> 00:00:09.000
${STEPS[1][0]}
`;

// ---- The fixture --------------------------------------------------------------------------

let folders = 0;

// recriteria changes the criteria of version number in root by change, a function of the list
// of criteria.
function recriteria(root, number, change) {
  const file = path.join(root, 'acceptance-criteria', 'main', `v${number}`,
    'acceptance-criteria.json');
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  change(doc.criteria);
  fs.writeFileSync(file, JSON.stringify(doc));
}

// filmed returns the text of the demo scenarios with the Evidence line of scenario-1 set to
// film, as the script of the fixtures has it: the push check refuses another evidence.
const filmed = (text) => text.replace('Evidence: pictures', 'Evidence: film');

// fixture copies the testdata to a new artifact folder, with version 1 of the acceptance
// criteria and the demo scenarios, and an index.json in which a person approved criteria
// version 1.
function fixture() {
  const root = path.join(tmp, `run-${++folders}`);
  fs.cpSync(TESTDATA, root, { recursive: true });
  for (const [type, file] of [['acceptance-criteria', 'acceptance-criteria.json'],
    ['demo-scenarios', 'demo-scenarios.md']]) {
    version(root, type, 'main', 1, file, filmed(fs.readFileSync(path.join(root, file), 'utf8')));
  }
  const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
  index.artifacts.find((one) => one.type === 'acceptance-criteria').approved_version = 'av_ac1';
  write(root, 'index.json', index);
  return root;
}

// version writes value as file of version number of the name of type.
function version(root, type, name, number, file, value) {
  const dir = path.join(root, type, name, `v${number}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, file), text(value));
}

// indexed changes the index.json of root by change, a function of its parsed text.
function indexed(root, change) {
  const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
  change(index);
  write(root, 'index.json', index);
}

// listed adds version number of type, with id, to the index.json of root, as its newest
// version, stored by a run at T, with the members of fields in place of those. It adds the
// artifact of type when index.json has none.
function listed(root, type, number, id, fields = {}) {
  indexed(root, (index) => {
    let artifact = index.artifacts.find((one) => one.type === type);
    if (!artifact) {
      artifact = { type, name: 'main', stage_id: 'st_6ns22c4pav', approved_version: null,
        newest_version: null, changed_after_approval: false, versions: [] };
      index.artifacts.push(artifact);
    }
    artifact.versions.unshift({ id, number, writer: { kind: 'run', run_id: 'run_7c3k1' },
      stage_id: artifact.stage_id, note: null, at: T, files: [], approvals: [], ...fields });
    artifact.newest_version = number;
  });
}

function write(root, file, value) {
  fs.writeFileSync(path.join(root, file), Buffer.isBuffer(value) ? value : text(value));
}

function call(deps, argv) {
  let out = '';
  let err = '';
  const first = watch();
  const status = main(argv, {
    out: { write: (chunk) => { out += chunk; } },
    err: { write: (chunk) => { err += chunk; } },
    plugin: path.join(MODULES, 'core'),
    firstLine: first.firstLine,
    ...deps,
  });
  first.check(status, err);
  // check, push and end print the line of what they checked on stderr, first. out has it last,
  // as a session reads it.
  const stdout = out;
  if (['check', 'push', 'end'].includes(argv[0]) && [0, 1, 3].includes(status)) {
    const at = err.indexOf('\n') + 1;
    out += err.slice(0, at);
    err = err.slice(at);
  }
  const lines = out.split('\n').filter(Boolean);
  return { status, out, stdout, err, lines, findings: findingsOf(lines) };
}

// findingsOf joins each line that starts with two spaces, the cause and the values of a
// finding, to the line before it with one space, so that a pattern can match the whole
// finding. The last line, what the script checked, stays a separate line.
function findingsOf(lines) {
  const out = [];
  for (const line of lines) {
    if (line.startsWith('  ') && out.length) out[out.length - 1] += ` ${line.trim()}`;
    else out.push(line);
  }
  return out;
}

// printed returns the lines that checks.cjs prints for finding: its first line, and each later
// line indented by two spaces.
const printed = (finding) => finding.split('\n').map((line, at) => (at ? `  ${line}` : line));

// READS has, for each type, the types that its push check reads in qory-module.yaml.
const READS = (() => {
  const manifest = fs.readFileSync(MANIFEST, 'utf8');
  const out = new Map();
  for (const block of manifest.slice(manifest.indexOf('\npush_checks:\n')).split('\n  - type: ')
    .slice(1)) {
    const reads = /\n    reads: \[([^\]]*)\]/.exec(block);
    out.set(block.split('\n')[0], reads ? reads[1].split(',').map((one) => one.trim()) : []);
  }
  return out;
})();

// pushStore returns a new folder with the files that qory mounts for the push check of type:
// index.json of root and the newest version of each name of type and of each type that the
// check reads.
function pushStore(root, type) {
  assert.ok(READS.has(type), `qory-module.yaml has no push check for ${type}`);
  const store = path.join(tmp, `store-${++folders}`);
  fs.mkdirSync(store);
  if (fs.existsSync(path.join(root, 'index.json'))) {
    fs.copyFileSync(path.join(root, 'index.json'), path.join(store, 'index.json'));
  }
  for (const one of [type, ...READS.get(type)]) {
    const dir = path.join(root, one);
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      const numbers = fs.readdirSync(path.join(dir, name)).map((entry) => /^v([0-9]+)$/.exec(entry))
        .filter(Boolean).map((match) => Number(match[1]));
      if (!numbers.length) continue;
      const newest = `v${Math.max(...numbers)}`;
      fs.cpSync(path.join(dir, name, newest), path.join(store, one, name, newest),
        { recursive: true });
    }
  }
  // The build plan of the push check of acceptance-lock, for a root with none: its targeted
  // command and the path of each check are the command of LOCK_DOC.
  if (READS.get(type).includes('build-plan') && !fs.existsSync(path.join(root, 'build-plan'))) {
    version(store, 'build-plan', 'main', 1, 'build-plan.md', PLAN);
  }
  // The list of changed files that the walkthrough check reads, as qory mounts it.
  const list = path.join(root, '.reports', 'changed-files.json');
  if (type === 'walkthrough' && fs.existsSync(list)) {
    fs.mkdirSync(path.join(store, '.reports'), { recursive: true });
    fs.copyFileSync(list, path.join(store, '.reports', 'changed-files.json'));
  }
  return store;
}

// push runs the push form of type on the push store of root, on files written first to a new
// folder outside the store, as qory mounts them: [name, value] pairs.
function push(root, type, ...files) {
  const folder = path.join(tmp, `files-${++folders}`);
  fs.mkdirSync(folder);
  for (const [name, value] of atNewest(root, files)) write(folder, name, value);
  const result = call({ cwd: pushStore(root, type), artifacts: [] },
    ['push', type, ...files.map(([name]) => path.join(folder, name))]);
  return { ...result, pushed: true, type };
}

// atNewest returns files with the criteria_version of a verification.json that has the one of
// VERIFICATION set to the newest criteria version in index.json of root that no cancelled run
// wrote: a sample checks the newest criteria, whichever version a fixture adds. A test of
// another criteria_version sets one that differs from VERIFICATION's, or gives the file as text.
function atNewest(root, files) {
  return files.map(([name, value]) => {
    if (name !== 'verification.json' || !value || typeof value !== 'object' ||
      Buffer.isBuffer(value) || value.criteria_version !== VERIFICATION.criteria_version) {
      return [name, value];
    }
    const file = path.join(root, 'index.json');
    const index = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
    const entry = index && index.artifacts.find((one) => one.type === 'acceptance-criteria');
    const numbers = entry ? entry.versions.filter((one) => !one.cancelled)
      .map((one) => one.number) : [];
    return [name, numbers.length ? { ...value, criteria_version: Math.max(...numbers) } : value];
  });
}

// check runs the check form, with root as the artifact folder. For a verification it first
// writes a record of matrix that equals the file, unless root has one, so that the rule of the
// record finds nothing; checkBare leaves the record as it is.
function check(root, type, ...files) {
  files = atNewest(root, files);
  for (const [name, value] of files) write(root, name, value);
  const record = path.join(root, '.reports', 'matrix-record.json');
  const given = files.find(([name]) => name === 'verification.json');
  if (type === 'verification' && given && !fs.existsSync(record)) {
    const doc = typeof given[1] === 'string' || Buffer.isBuffer(given[1])
      ? JSON.parse(String(given[1])) : given[1];
    fs.mkdirSync(path.dirname(record), { recursive: true });
    write(root, '.reports/matrix-record.json', { commit: doc.target_version, lock: 1,
      // A criterion in two rows takes its best state, so that the record is never below the file.
      matrix: [...(doc.matrix || []).reduce((best, { criterion, state }) => best.set(criterion,
        best.get(criterion) === 'met' ? 'met' : state), new Map())]
        .map(([criterion, state]) => ({ criterion, state })),
      not_verified: (doc.not_verified || []).map((one) => one.criterion) });
  }
  return checkBare(root, type, ...files);
}

function checkBare(root, type, ...files) {
  for (const [name, value] of files) write(root, name, value);
  return { ...call({ cwd: tmp, artifacts: [root] },
    ['check', type, ...files.map(([name]) => path.join(root, name))]), type };
}

// fails asserts exit 1 and a line, or a finding with its lines joined by findingsOf, that
// matches pattern.
function fails(result, pattern) {
  assert.equal(result.status, 1, result.out);
  assert.ok([...result.lines.slice(0, -1), ...result.findings.slice(0, -1)]
    .some((line) => pattern.test(line)), result.out);
}

function passes(result, type) {
  assert.equal(result.status, 0, result.out);
  assert.match(result.lines.at(-1), new RegExp(`^Checked ${type} \\(.*; 0 findings\\.$`));
}

// ---- The template, the schemas and the push checks ----------------------------------------

// decodeSchema returns JSON for text, a json_schema block of process.yaml: indented JSON in
// which each string is a YAML double-quoted scalar. Node has no YAML library, so this reads the
// one escape that YAML has and JSON lacks, \UXXXXXXXX, as qory's YAML reader does (the library
// gopkg.in/yaml.v3). It throws for a backslash outside a double-quoted scalar and for an escape
// that JSON does not have. An escaped backslash before a U stays as it is: it is no \U escape.
function decodeSchema(text) {
  let out = '';
  let quoted = false;
  for (let at = 0; at < text.length; at += 1) {
    const char = text[at];
    if (char === '"') quoted = !quoted;
    if (char !== '\\') {
      out += char;
      continue;
    }
    if (!quoted) throw new Error(`a backslash outside a double-quoted scalar at ${at}`);
    const next = text[at + 1];
    if (next === 'U') {
      const hex = text.slice(at + 2, at + 10);
      if (!/^[0-9a-fA-F]{8}$/.test(hex) || parseInt(hex, 16) < 0x10000
        || parseInt(hex, 16) > 0x10ffff) throw new Error(`a bad \\U escape at ${at}`);
      const code = parseInt(hex, 16) - 0x10000;
      const pair = [0xd800 + (code >> 10), 0xdc00 + (code & 0x3ff)];
      out += pair.map((unit) => `\\u${unit.toString(16)}`).join('');
      at += 9;
    } else if (next !== undefined && '"\\/bfnrtu'.includes(next)) {
      out += char + next;
      at += 1;
    } else {
      throw new Error(`an escape that JSON lacks at ${at}`);
    }
  }
  return out;
}

// artifactEntries returns each entry of artifact_types in process.yaml, with its keys, and its
// json_schema parsed: the template writes each schema as indented JSON, with YAML's escape
// \UXXXXXXXX for a character above U+FFFF (decodeSchema).
function artifactEntries() {
  const yaml = fs.readFileSync(PROCESS, 'utf8');
  const list = yaml.slice(yaml.indexOf('\nartifact_types:\n'));
  return list.split(/\n  - name: /).slice(1).map((block) => {
    const [name, ...rest] = block.split('\n');
    const entry = { name };
    const schemaAt = rest.findIndex((line) => line === '    json_schema:');
    const keys = schemaAt < 0 ? rest : rest.slice(0, schemaAt);
    for (const line of keys) {
      const match = /^    ([a-z_]+): (.+)$/.exec(line);
      if (match) entry[match[1]] = /^[0-9]+$/.test(match[2]) ? Number(match[2]) : match[2];
    }
    if (schemaAt >= 0) {
      entry.json_schema = JSON.parse(decodeSchema(rest.slice(schemaAt + 1).join('\n')));
    }
    return entry;
  });
}

// templateEntries returns each entry of artifactEntries after demo-scenarios: the types of
// Build and Verify.
function templateEntries() {
  const entries = artifactEntries();
  return entries.slice(entries.findIndex((entry) => entry.name === 'demo-scenarios') + 1);
}

test('process.yaml lists the eight custom types of Build and Verify last, with their limits', () => {
  const entries = templateEntries();
  assert.deepEqual(entries.map((entry) => entry.name), ['pull-request', 'build-plan',
    'build-report', 'build-ledger', 'acceptance-lock', 'demo-script', 'demo-evidence',
    'feedback']);
  for (const entry of entries) {
    const structured = CUSTOM_JSON_TYPES.includes(entry.name);
    assert.equal(entry.base_view, structured ? 'structured' : 'document', entry.name);
    assert.equal(entry.size_limit, entry.name === 'pull-request' ? 786432 : 1048576, entry.name);
    assert.equal(entry.max_files, 1, entry.name);
    assert.equal(Boolean(entry.json_schema), structured, entry.name);
    // The types that only agents read are marked so; the others are for people, the default.
    assert.equal(entry.audience, AGENT_TYPES.includes(entry.name) ? 'agents' : undefined,
      entry.name);
  }
  // Qory Apiary reads a template of at most 65,536 bytes.
  assert.ok(fs.statSync(PROCESS).size <= 65536);
  // The standard types stay listed by name alone.
  const yaml = fs.readFileSync(PROCESS, 'utf8');
  for (const name of ['acceptance-criteria', 'verification', 'screenshot', 'demo-video',
    'walkthrough', 'questions']) {
    assert.match(yaml, new RegExp(`\\n  - name: ${name}\\n  - name: `));
  }
});

// Qory Apiary offers a track at a gate only when the document declares it, and returns 422
// for a verdict with another track.
test('process.yaml declares the tracks standard and fast-track, and Explore\'s gate offers both', () => {
  const yaml = fs.readFileSync(PROCESS, 'utf8');
  const declared = /\n {2}tracks:\n((?: {4}.*\n| {6}.*\n| {8}.*\n)+) {2}stages:\n/.exec(yaml);
  assert.ok(declared, 'tracks sits between machine and stages');
  assert.equal(declared[1].replace(/\s+/g, ' ').trim(),
    '- id: standard name: Standard description: >- Shape writes a spec and acceptance ' +
    'criteria. Build then plans, tests and reviews the change. ' +
    '- id: fast-track name: Fast track description: >- For a small change to a text, a ' +
    'button name or the look (colour, typography, spacing, borders, corner radius or ' +
    'shadows) that keeps what the product does. The work item skips Shape and Verify\'s ' +
    'run. One session makes the change, and one short review reads it.');
  const gates = yaml.split('\n').filter((line) => /^ {6}gate: /.test(line));
  // Build's gate has kind none: Qory Apiary records its approval with no member.
  assert.deepEqual(gates, [
    '      gate: {kind: person, approvers: members, tracks: [standard, fast-track]}',
    '      gate: {kind: person, approvers: members}',
    '      gate: {kind: none}',
    ...Array(2).fill('      gate: {kind: person, approvers: members}'),
  ]);
});

// Qory Apiary passes over the whole stage Shape, with its output checks and its gate, on a
// work item on the fast track, only when the stage has the condition. A condition on the entry
// passes over the run, and the stage still checks its required outputs. An item has one
// condition, and a track condition names a track that an earlier gate offers.
test('process.yaml: the stage Shape has unless on the fast track, and its entry has no condition', () => {
  const yaml = fs.readFileSync(PROCESS, 'utf8');
  const shape = /\n {4}- id: st_p9w5cvh311\n((?: {6}.*\n|\n| {8}.*\n| {10}.*\n)+)/.exec(yaml);
  assert.ok(shape, 'the stage Shape has its id');
  const lines = shape[1].split('\n');
  assert.deepEqual(lines.filter((line) => /^ +(when|unless): /.test(line)),
    ['      unless: {track: fast-track}'], 'the one condition is a key of the stage Shape');
  assert.deepEqual(lines.filter((line) => /^ {8}- workflow: /.test(line)),
    ['        - workflow: shape-a-ticket']);
});

// Build's description tells a member who reads the Workflows page what Build does on the Fast
// track. The track is declared in the same file, by the name the sentence uses.
test('process.yaml: the description of Build names the Fast track, and the file declares it', () => {
  const yaml = fs.readFileSync(PROCESS, 'utf8');
  const build = /\n {4}- id: st_6ns22c4pav\n {6}name: Build\n {6}description: >-\n((?: {8}.*\n)+)/
    .exec(yaml);
  assert.ok(build, 'the stage Build has a description');
  const text = build[1].replace(/\s+/g, ' ').trim();
  assert.ok(text.endsWith(' On the Fast track, one session makes the change and one short ' +
    'review reads it.'));
  assert.ok(text.length <= 500, `${text.length} characters`);
  assert.match(yaml, /\n {4}- id: fast-track\n {6}name: Fast track\n/);
});

// The draft check of build-ledger refuses what the push refuses, by the size_limit that
// lib/template.cjs reads from process.yaml. verification, a standard type, has the default
// draft limit, as acceptance-criteria has.
test('the draft size limit of build-ledger is its size_limit, and verification has the default', () => {
  const { loadRegistry } = require(path.join(MODULES,
    'core/skills/running-a-workflow/lib/registry.cjs'));
  const { types } = loadRegistry(path.join(MODULES, 'core'));
  const limits = Object.fromEntries(artifactEntries().map((entry) => [entry.name,
    entry.size_limit]));
  assert.equal(limits['build-ledger'], 1048576);
  assert.equal(types.find((one) => one.type === 'build-ledger').maxBytes, 1048576);
  assert.equal(types.find((one) => one.type === 'verification').maxBytes, undefined);
  // A type listed by name alone has no size_limit to read: the reader throws.
  const { sizeLimit } = require(path.join(MODULES,
    'software-factory/skills/running-a-software-workflow/lib/template.cjs'));
  assert.throws(() => sizeLimit('verification'),
    /^Error: Set size_limit of verification under artifact_types in /);
  // A ledger of 300 KB, above the default of 256 KB, gets no finding on its size; one byte
  // above 1 MiB gets the finding.
  const line = JSON.stringify(LEDGER);
  const padded = (size) =>
    `${line.slice(0, -1)}${' '.repeat(size - 1 - Buffer.byteLength(line))}}\n`;
  const ledgerSize = /^Cut build-ledger\.json to at most 1024 KB\./;
  const ledger = (bytes) => check(fixture(), 'build-ledger', ['build-ledger.json', padded(bytes)]);
  assert.ok(!ledger(300 * 1024).lines.some((one) => ledgerSize.test(one)));
  fails(ledger(1024 * 1024 + 1), ledgerSize);
  // A verification draft one byte above 256 KB gets the finding.
  const text = JSON.stringify(VERIFICATION, null, 2);
  const over = `${text.slice(0, -1)}${' '.repeat(256 * 1024 + 1 - Buffer.byteLength(text))}}`;
  fails(check(fixture(), 'verification', ['verification.json', over]),
    /^Cut verification\.json to at most 256 KB\./);
});

// A run cannot withdraw a name of acceptance-lock, build-ledger or feedback. The flag is a
// plain YAML bool: qory exits with an error for any other form, such as a quoted "false".
test('process.yaml sets withdrawable: false for acceptance-lock, build-ledger and feedback ' +
  'alone', () => {
  const flags = Object.fromEntries(templateEntries()
    .filter((entry) => 'withdrawable' in entry)
    .map((entry) => [entry.name, entry.withdrawable]));
  assert.deepEqual(flags,
    { 'build-ledger': 'false', 'acceptance-lock': 'false', feedback: 'false' });
  const yaml = fs.readFileSync(PROCESS, 'utf8');
  assert.equal((yaml.match(/withdrawable:/g) || []).length, 3);
});

test('each JSON Schema of schemas/ is the json_schema of its type in process.yaml', () => {
  // acceptance-criteria and verification are standard types of Qory Apiary, listed by name
  // alone, so process.yaml has no JSON Schema of either to compare: their draft checks read
  // schemas/acceptance-criteria.schema.json and schemas/verification.schema.json, the
  // formats of qory's contract.
  const [criteria, verification] = artifactEntries();
  assert.deepEqual(criteria, { name: 'acceptance-criteria' });
  assert.deepEqual(verification, { name: 'verification' });
  const entries = artifactEntries().filter((entry) => entry.json_schema);
  assert.deepEqual(entries.map((entry) => entry.name).sort(), [...CUSTOM_JSON_TYPES].sort());
  for (const entry of entries) {
    const file = path.join(SKILL, 'schemas', `${entry.name}.schema.json`);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), entry.json_schema, entry.name);
  }
});

// manifestDefs returns the definitions that the lock schema has for the step manifest of
// manifest, the agreed schema: its root as step_manifest, and each of its definitions with
// manifest_ before its name and in its references, so that no reference of the manifest
// reaches a definition of the lock.
function manifestDefs(manifest) {
  const rename = (node) => {
    if (Array.isArray(node)) return node.map(rename);
    if (node === null || typeof node !== 'object') return node;
    return Object.fromEntries(Object.entries(node).map(([key, value]) => [key,
      key === '$ref' ? value.replace(/^#\/\$defs\//, '#/$defs/manifest_') : rename(value)]));
  };
  const { $schema, $defs, ...root } = manifest;
  return { step_manifest: rename(root), ...Object.fromEntries(Object.entries($defs)
    .map(([name, value]) => [`manifest_${name}`, rename(value)])) };
}

test('the lock schema requires the step manifest, with the definitions of the agreed ' +
  'schema', () => {
  // Catches: a lock schema whose step manifest drifts from the agreed file, or whose
  // references of the manifest reach a definition of the lock, such as its path.
  const manifest = JSON.parse(fs.readFileSync(path.join(SKILL, 'schemas',
    'step-manifest.schema.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(SKILL, 'schemas',
    'acceptance-lock.schema.json'), 'utf8'));
  // The lock requires the manifest after its other members, so that a fault of the draft that
  // keeps lock from writing the manifest, such as a bad commit, is the first finding.
  assert.deepEqual(lock.allOf, [{ required: ['step_manifest'] }]);
  assert.ok(!lock.required.includes('step_manifest'));
  assert.deepEqual(lock.properties.step_manifest, { $ref: '#/$defs/step_manifest' });
  const derived = manifestDefs(manifest);
  for (const [name, value] of Object.entries(derived)) {
    assert.deepEqual(lock.$defs[name], value, name);
  }
  assert.deepEqual(Object.keys(lock.$defs).filter((name) => /manifest/.test(name)).sort(),
    Object.keys(derived).sort());
  // The two schemas give one result on each sample of the step manifest.
  const alone = schema.load('step-manifest');
  const embedded = schema.load('acceptance-lock');
  const doc = clone(LOCK_DOC.step_manifest);
  for (const change of [() => {}, (one) => { one.put_back.folders[0].path = '.'; },
    (one) => { one.put_back.folders[0].path = './tests'; },
    (one) => { one.steps[0].result_file = 'reports/a\u0001.xml'; },
    (one) => { one.steps[0].id = 'AC-4'; },
    (one) => { one.install = [{ command: 'npm ci', minutes: 60 }]; },
    (one) => {
      one.install = [{ repository: 'example/shared-ui', command: 'npm ci', minutes: 0 }];
    },
    (one) => { one.install = [{ command: 'npm ci', minutes: 5, result_file: 'a.xml' }]; }]) {
    const sample = clone(doc);
    change(sample);
    assert.equal(core.errors(alone, sample, 'x.json').length === 0,
      core.errors(embedded, sample, 'x.json', 'step_manifest').length === 0,
      JSON.stringify(sample));
  }
});

test('both copies of the build-ledger schema take a reply of a fix, and reject a bad one', () => {
  const entry = artifactEntries().find((one) => one.name === 'build-ledger');
  const copies = [schema.load('build-ledger'),
    { file: 'process.yaml', schema: entry.json_schema,
      patterns: schema.compile(entry.json_schema, 'process.yaml') }];
  const base = SAMPLES['build-ledger'].valid[0].doc;
  const withReply = (reply) => {
    const doc = JSON.parse(JSON.stringify(base));
    Object.assign(doc.steps[0], { id: 'fix:f3', kind: 'fix', reply });
    return doc;
  };
  for (const loaded of copies) {
    for (const reply of [{ kind: 'fixed', reason: 'The export returns the first limit rows.' },
      { kind: 'disputed', reason: 'x'.repeat(2000) }]) {
      assert.deepEqual(schema.errors(loaded, withReply(reply), 'x.json'), [], loaded.file);
    }
    for (const reply of [{ kind: 'agreed', reason: 'x' }, { kind: 'fixed', reason: '' },
      { kind: 'fixed', reason: 'x'.repeat(2001) }, { kind: 'fixed' }, 'fixed: x',
      { kind: 'fixed', reason: 'x', round: 2 }]) {
      assert.notDeepEqual(schema.errors(loaded, withReply(reply), 'x.json'), [],
        `${loaded.file}: ${JSON.stringify(reply)}`);
    }
  }
});

// types returns the type of each input and output in text, a part of a stage.
const types = (text) => [...text.matchAll(/^\s+- type: ([a-z-]+)$/gm)].map((one) => one[1]);

// stagesOf returns the text of each stage of the template yaml, by the stage's name.
function stagesOf(yaml) {
  const stages = yaml.slice(yaml.indexOf('\n  stages:\n'), yaml.indexOf('\nartifact_types:\n'));
  return Object.fromEntries(stages.split(/\n    - id: /).slice(1)
    .map((block) => [/^      name: (.+)$/m.exec(block)[1], `    - id: ${block}\n`]));
}

// On the fast track, Verify runs nothing: capture-demos has no demo scenarios to read, and
// verify-a-ticket has the condition. Its required output has the same condition, so the stage
// fails no check and waits at its gate for a member. The spec and the criteria, which Shape
// did not make, have it too, so the stage does not wait for them.
test('Verify runs its three workflows in one run, on outputs of the stages before it', () => {
  const { Explore, Shape, Build, Verify } = stagesOf(fs.readFileSync(PROCESS, 'utf8'));
  const text = [
    'Agents record each demo scenario as a demo video or pictures on the approved commit.',
    'They run the acceptance checks from Build. Then they mark each acceptance criterion',
    'Met or Not met. If a criterion is not met, or a demo fails in the app\'s setup, the',
    'work item returns to Build, at most 2 times for each reason. The stage changes no',
    'code. It ends with the verification and the recorded demos. On the Fast track, no',
    'agent runs here: you check and approve the change.'].map((line) => `        ${line}\n`).join('');
  // A save in Qory Apiary fails for a description of more than 500 characters.
  assert.ok(text.replace(/\s+/g, ' ').trim().length <= 500);
  const item = (required) => (type) => `        - type: ${type}\n          required: ${required}\n`;
  const UNLESS = '          unless: {track: fast-track}\n';
  const standard = (type) => `${item(true)(type)}${UNLESS}`;
  const inputs = [item(true)('pull-request'), ...['spec', 'acceptance-criteria'].map(standard),
    ...['acceptance-lock', 'build-ledger', 'build-plan', 'demo-scenarios', 'demo-script']
      .map(item(false))].join('');
  const outputs = [standard('verification'), ...['demo-evidence', 'demo-video', 'screenshot',
    'walkthrough'].map(item(false))].join('');
  assert.equal(Verify, '    - id: st_m1mqbeywdg\n      name: Verify\n' +
    `      description: >-\n${text}      shared_run: true\n      inputs:\n${inputs}      sequence:\n` +
    '        - workflow: capture-demos\n          return: {stage: st_6ns22c4pav, limit: 2}\n' +
    '          when: {input: demo-scenarios}\n' +
    `        - workflow: verify-a-ticket\n${UNLESS}` +
    '        - workflow: review-verification\n' +
    '          return: {stage: st_6ns22c4pav, limit: 2}\n' +
    `${UNLESS}` +
    `      outputs:\n${outputs}      gate: {kind: person, approvers: members}\n`);
  // Each input is an output of an earlier stage, and the return is to an earlier stage.
  const earlier = [Explore, Shape, Build].flatMap((stage) =>
    types(stage.slice(stage.indexOf('\n      outputs:'))));
  assert.deepEqual(types(inputs).filter((type) => !earlier.includes(type)), []);
  assert.ok(Build.startsWith('    - id: st_6ns22c4pav\n'));
});

test('each type that a stage names has an entry in artifact_types, proposal by name only', () => {
  const yaml = fs.readFileSync(PROCESS, 'utf8');
  const named = new Set(Object.values(stagesOf(yaml)).flatMap(types));
  const entries = artifactEntries();
  const listed = new Set(entries.map((entry) => entry.name));
  assert.deepEqual([...named].filter((name) => !listed.has(name)), []);
  assert.ok(named.has('proposal'));
  assert.deepEqual(entries.find((entry) => entry.name === 'proposal'), { name: 'proposal' });
});

test('qory-module.yaml has a push check per type, with the types that each check reads', () => {
  const manifest = fs.readFileSync(MANIFEST, 'utf8');
  const program = 'skills/running-a-software-workflow/workflow-checks.cjs';
  const reads = {
    'pull-request': null,
    'build-plan': 'acceptance-criteria, acceptance-lock, questions, build-ledger',
    'build-report': null,
    'build-ledger': null, 'acceptance-lock': 'acceptance-criteria, build-plan, questions',
    'demo-script': 'demo-scenarios, build-ledger', 'demo-evidence': 'demo-script',
    'demo-video': 'demo-script', screenshot: 'demo-script',
    verification: 'acceptance-criteria, acceptance-lock, questions',
    walkthrough: 'verification, acceptance-criteria, acceptance-lock, questions',
    feedback: 'acceptance-criteria, questions',
  };
  for (const [type, read] of Object.entries(reads)) {
    const entry = `  - type: ${type}\n    command: [${program}, push, ${type}]\n` +
      (read ? `    reads: [${read}]\n` : '');
    assert.ok(manifest.includes(entry) &&
      (read || !manifest.includes(`${entry}    reads:`)), `${type}:\n${manifest}`);
  }
});

test('the schema check throws for a keyword it does not check, and checks uniqueItems', () => {
  assert.throws(() => schema.compile({ type: 'object', maxProperties: 2 }, 'x.json'),
    /Fix x\.json\.\nThe keyword maxProperties at # of x\.json is one that lib\/schema\.cjs does /);
  // uniqueItems is a keyword that it checks.
  const unique = { type: 'array', uniqueItems: true };
  schema.compile(unique, 'x.json');
  const loaded = { schema: unique, patterns: new Map() };
  assert.deepEqual(schema.errors(loaded, [{ a: 1, b: 2 }, 'a', { b: 2, a: 1 }], 'x.json'),
    ['Give x.json each entry once.\n{"b":2,"a":1} is there twice.']);
  assert.deepEqual(schema.errors(loaded, [1, '1', [1]], 'x.json'), []);
  assert.throws(() => schema.compile({ properties: { a: { minContains: 1 } } }, 'x.json'),
    /minContains at #\/properties\/a/);
  // anyOf is a keyword that it checks: a value passes when it fits one form or more.
  const either = { anyOf: [{ const: '.' }, { type: 'string', pattern: '^[a-z]+$' }] };
  schema.compile(either, 'x.json');
  const forms = { schema: either, patterns: new Map([['^[a-z]+$', /^[a-z]+$/u]]) };
  assert.deepEqual(schema.errors(forms, '.', 'x.json'), []);
  assert.deepEqual(schema.errors(forms, 'docs', 'x.json'), []);
  assert.deepEqual(schema.errors(forms, './docs', 'x.json'),
    ['Write x.json in one of its 2 forms.\nIt fits none.']);
});

test('the schema check throws for a form of a keyword that it does not check', () => {
  const thrown = (node, pattern) => assert.throws(() => schema.compile(node, 'x.json'), pattern);
  thrown({ type: 'object', additionalProperties: { type: 'string' } },
    /^Error: Fix x.json.\nWrite additionalProperties at # of x.json as true or false, the only /);
  thrown({ properties: { a: { type: ['string', 'null'] } } },
    /^Error: Fix x.json.\nWrite type at #\/properties\/a of x.json as one type name, the only /);
  thrown({ type: 'text' }, /Write type at # of x.json as one type name/);
  thrown({ enum: [{ a: 1 }, 'b'] }, /Write enum at # of x.json as a list of text, numbers, true, /);
  thrown({ enum: 'b' }, /Write enum at # of x.json as a list of text/);
  thrown({ const: [1] }, /Write const at # of x.json as text, a number, true, false or null, /);
  thrown({ uniqueItems: false }, /Write uniqueItems at # of x.json as true, /);
  // The forms that the schemas of schemas/ use.
  for (const type of ['acceptance-criteria', ...JSON_TYPES]) schema.load(type);
  // The words of x-qory-fill are annotations that core reads, and the check applies none.
  schema.compile({ type: 'object', properties: { a: { type: 'string', 'x-qory-fill': 'a' } } },
    'x.json');
  schema.compile({ type: 'object', additionalProperties: true, properties: {
    a: { enum: ['x', 1, true, null] }, b: { const: null } } }, 'x.json');
});

test('the 59 samples: each valid one passes its schema, each invalid one fails it', () => {
  let count = 0;
  for (const [type, kinds] of Object.entries(SAMPLES)) {
    const loaded = schema.load(type);
    for (const sample of kinds.valid) {
      assert.deepEqual(schema.errors(loaded, sample.doc, 'x.json'), [], `${type}: ${sample.why}`);
      count += 1;
    }
    for (const sample of kinds.invalid) {
      assert.notDeepEqual(schema.errors(loaded, sample.doc, 'x.json'), [],
        `${type}: ${sample.why}`);
      count += 1;
    }
  }
  assert.equal(count, 59);
});

test('the samples of acceptance-criteria, verification and feedback pass or fail their schema', () => {
  for (const [type, kinds] of Object.entries(MORE_SAMPLES)) {
    const loaded = schema.load(type);
    for (const sample of kinds.valid) {
      assert.deepEqual(schema.errors(loaded, sample.doc, 'x.json'), [], `${type}: ${sample.why}`);
    }
    for (const sample of kinds.invalid) {
      assert.notDeepEqual(schema.errors(loaded, sample.doc, 'x.json'), [],
        `${type}: ${sample.why}`);
    }
  }
});

test('each finding of the schema check has the member and the fix of its keyword', () => {
  const loaded = schema.load('pull-request');
  const doc = clone(SAMPLES['pull-request'].valid[0].doc);
  const found = (change) => {
    const bad = clone(doc);
    change(bad);
    return schema.errors(loaded, bad, 'pull-request.json');
  };
  assert.deepEqual(found((d) => { d.draft = 'yes'; }),
    ['Write /draft of pull-request.json as true or false.\nIt is text.']);
  assert.deepEqual(found((d) => { delete d.title; }),
    ['Add the member title to pull-request.json.']);
  assert.deepEqual(found((d) => { d.pull_request = 34; }), ['Remove the member "pull_request" ' +
    'from pull-request.json.\nThe schema has no such member.']);
  assert.match(found((d) => { d.head.address.path = 'abc'; })[0],
    /^Write \/head\/address\/path of pull-request.json so that it matches its pattern\.\n/);
  assert.deepEqual(found((d) => { d.commits = []; }),
    ['Give /commits of pull-request.json at least 1 entry.\nIt has 0.']);
  assert.deepEqual(found((d) => { d.title = 'x'.repeat(257); }),
    ['Cut /title of pull-request.json to at most 256 characters.\nIt has 257.']);
  assert.deepEqual(found((d) => { d.branch = 'a..b'; }),
    ['Write /branch of pull-request.json in another form.\nThe schema excludes "a..b".']);
  assert.deepEqual(found((d) => { d.commits = {}; }),
    ['Write /commits of pull-request.json as a list.\nIt is an object.']);
  // A long member name and a long pointer keep the first line within 100 characters, and the
  // later lines have the whole pointer and the member name as shown.
  const long = 'a long member name '.repeat(4).trim();
  const deep = found((d) => { d.head[long] = { [long]: 1 }; });
  assert.deepEqual(deep, ['Remove the member "a long member nam..." from /head of ' +
    'pull-request.json.\nThe schema has no member "a long member name a long member name...".']);
  const pointer = schema.errors({ schema: { type: 'object', properties: { [long]: {
    type: 'object', properties: { [long]: { type: 'string' } } } } }, patterns: new Map() },
  { [long]: { [long]: 1 } }, 'acceptance-lock.json');
  assert.deepEqual(pointer, [`Write /a long membe... member name of acceptance-lock.json as ` +
    `text.\nIt is a whole number.\nThe whole JSON pointer is /${long}/${long}.`]);
  for (const finding of [...deep, ...pointer]) {
    assert.ok(finding.split('\n')[0].length <= 100, finding);
  }
});

test('the pointer of the depth finding escapes each key, and adds no line or reversal', () => {
  const lists = `${'['.repeat(65)}${']'.repeat(65)}`;
  // Keys short enough that the cut pointer keeps each escape: U+202E and "~/" at the start,
  // and a key with a line feed as the last member, 65 levels deep.
  const doc = JSON.parse(`{"\\u202e": {"~/": ${'['.repeat(61)}{"x\\ny": []}${']'.repeat(61)}}}`);
  const found = schema.errors(schema.load('verification'), doc, 'verification.json');
  assert.deepEqual(found, ['Cut the nesting of verification.json to 64 levels.\nThe list at ' +
    '/\\u202e/~0~1/...0/0/0/0/x\\ny is 65 levels deep.']);
  const pointer = found[0].split('\n')[1];
  // ~ is ~0 and / is ~1, as JSON Pointer escapes them; U+202E and the line feed are their
  // escapes as text, a backslash and letters.
  assert.ok(pointer.includes('/~0~1/'), pointer);
  assert.ok(pointer.includes('/\\u202e/'), pointer);
  assert.ok(pointer.includes('/x\\ny '), pointer);
  assert.equal(found[0].split('\n').length, 2);
  assert.ok(!found[0].includes('\u202e'));
  // A key that looks like an integer comes first, from the lowest, as Object.keys takes it.
  const order = JSON.parse(`{"b": ${lists}, "10": ${lists}, "2": ${lists}}`);
  assert.match(schema.depthLine(order), /^The list at \/2\/0\/0/);
  assert.equal(schema.depthLine(JSON.parse(`{"a": ${'['.repeat(63)}${']'.repeat(63)}}`)), null);
});

test('each JSON type fails each invalid sample in its push', () => {
  for (const type of JSON_TYPES) {
    const name = type.startsWith('demo-') ? 'scenario-1.json' : `${type}.json`;
    for (const sample of samplesOf(type).invalid) {
      const root = fixture();
      const result = push(root, type, [name, sample.doc]);
      assert.equal(result.status, 1, `${type}: ${sample.why}\n${result.out}`);
      // The lock checks the approval of the criteria before the schema, and the verification
      // reads the criteria first.
      const before = { 'acceptance-lock': 'approval, ', verification: 'criteria, ' }[type] ||
        '(compact JSON, )?';
      // feedback skips the reply phrases: it quotes and replies to a person.
      const phrases = type === 'feedback' ? '' : ', phrases';
      assert.match(result.lines.at(-1),
        new RegExp(`^Checked ${type} \\(${name}\\): ${before}schema${phrases}; `));
    }
  }
});

// ---- pull-request -------------------------------------------------------------------------

const PULL_REQUEST = SAMPLES['pull-request'].valid[0].doc;
const PR_FILE = 'pull-request.json';

test('pull-request: both valid samples pass push, and check leaves the schema to end', () => {
  for (const sample of SAMPLES['pull-request'].valid) {
    passes(push(fixture(), 'pull-request', [PR_FILE, sample.doc]), 'pull-request');
    passes(check(fixture(), 'pull-request', [PR_FILE, sample.doc]), 'pull-request');
  }
  // In check, before qory sets target and fills the marked members, the file has neither.
  const written = clone(PULL_REQUEST);
  for (const name of ['target', 'commits', 'head', 'base', 'branch', 'base_branch']) {
    delete written[name];
  }
  passes(check(fixture(), 'pull-request', [PR_FILE, written]), 'pull-request');
  fails(push(fixture(), 'pull-request', [PR_FILE, written]), /^Add the member target to /);
});

test('pull-request: the text has the four parts in order', () => {
  const doc = clone(PULL_REQUEST);
  doc.text = '## Change\n...\n## Problem\n...\n## Tests\n...\n## Disclosed\n...';
  for (const run of [push, check]) {
    fails(run(fixture(), 'pull-request', [PR_FILE, doc]),
      new RegExp('^Write /text of pull-request.json in four parts, in their order\\. ' +
        'They are ## Problem, ## Change, ## Tests, ## Disclosed\\. It has ## Change, ## Problem'));
  }
  doc.text = 'The change.';
  fails(push(fixture(), 'pull-request', [PR_FILE, doc]), / It has no ## heading\.$/);
});

test('pull-request: no secret in the title or the text', () => {
  const secrets = ['-----BEGIN RSA PRIVATE KEY-----', `AKIA${'A'.repeat(16)}`,
    `ghp_${'a'.repeat(36)}`, `github_pat_${'a'.repeat(22)}`, `glpat-${'a'.repeat(20)}`,
    `xoxb-${'1'.repeat(12)}`, `sk-${'a'.repeat(24)}`];
  const removed = new RegExp('^Remove (?:a private key|a key(?: of the shape [a-z0-9-]+)?) ' +
    'from /text of pull-request\\.json\\.$', 'm');
  for (const secret of secrets) {
    const doc = clone(PULL_REQUEST);
    doc.text = doc.text.replace('## Change\n...', `## Change\n${secret}`);
    for (const run of [push, check]) {
      fails(run(fixture(), 'pull-request', [PR_FILE, doc]), removed);
    }
  }
  // A token one character shorter than its key shape is no secret.
  for (const short of [`github_pat_${'a'.repeat(15)}`, `glpat-${'a'.repeat(19)}`]) {
    const doc = clone(PULL_REQUEST);
    doc.text = doc.text.replace('## Change\n...', `## Change\n${short}`);
    passes(push(fixture(), 'pull-request', [PR_FILE, doc]), 'pull-request');
  }
  const doc = clone(PULL_REQUEST);
  doc.title = `Add export ghp_${'a'.repeat(36)}`;
  fails(push(fixture(), 'pull-request', [PR_FILE, doc]),
    /^Remove a key of the shape github-personal-access-token from \/title/);
});

test('pull-request: the key shapes of the harness home of the plugin folder find a key', () => {
  // A harness home whose inputs.json names a file with one more key shape, and whose modules
  // core and software-factory link to those of this tree, as qory links them.
  const home = path.join(tmp, `home-${++folders}`);
  fs.mkdirSync(home);
  fs.writeFileSync(path.join(home, 'inputs.json'),
    JSON.stringify({ qory: { key_shapes: 'k.json' } }));
  fs.writeFileSync(path.join(home, 'k.json'), JSON.stringify({ shapes: [{
    name: 'acme-deploy-key', prefix: 'acme_', any_case: false, blank: false, word_start: false,
    alphabet: 'a-f0-9', min: 12, max: 64 }] }));
  const doc = clone(PULL_REQUEST);
  doc.text = doc.text.replace('## Change\n...', `## Change\nacme_${'0a'.repeat(6)}`);
  fs.mkdirSync(path.join(home, 'modules'));
  for (const name of ['core', 'software-factory']) {
    fs.symlinkSync(path.join(MODULES, name), path.join(home, 'modules', name));
  }
  const plugin = path.join(home, 'modules', 'core');
  // A home in $QORY_HARNESS_HOME is no home of the verb: the empty one changes nothing.
  const env = { ...process.env, QORY_HARNESS_HOME: '' };
  const folder = path.join(tmp, `files-${++folders}`);
  fs.mkdirSync(folder);
  write(folder, PR_FILE, doc);
  const store = pushStore(fixture(), 'pull-request');
  const pushed = (deps) => call({ cwd: store, artifacts: [], ...deps },
    ['push', 'pull-request', path.join(folder, PR_FILE)]);
  const removed = new RegExp('^Remove a key of the shape acme-deploy-key from ' +
    '/text of pull-request\\.json\\.$', 'm');
  fails(pushed({ plugin, env }), removed);
  const root = fixture();
  write(root, PR_FILE, doc);
  fails(call({ cwd: tmp, artifacts: [root], plugin, env },
    ['check', 'pull-request', path.join(root, PR_FILE)]), removed);
  // With a plugin folder in no harness home, the default shapes find no key in the text, also
  // with that home in $QORY_HARNESS_HOME.
  passes(pushed({ env: { ...process.env, QORY_HARNESS_HOME: home } }), 'pull-request');
});

// The schema of pull-request takes the bounds of qory's format, and the shape of the members
// that qory sets and fills: references, a branch, and a count of earlier commits.
const pullRequestErrors = (change) => {
  const doc = clone(PULL_REQUEST);
  change(doc);
  return schema.errors(schema.load('pull-request'), doc, PR_FILE);
};

test('pull-request: a null, in any member, is refused at push', () => {
  for (const member of ['title', 'text', 'draft', 'branch', 'earlier_commits', 'target', 'steps']) {
    const doc = clone(PULL_REQUEST);
    doc[member] = null;
    fails(push(fixture(), 'pull-request', [PR_FILE, doc]), new RegExp(`^Write /${member} of `));
  }
});

test('pull-request: a commit id has 40 or 64 hex characters, not 41', () => {
  const id = (value) => pullRequestErrors((d) => { d.commits[0].address.path = value; });
  assert.deepEqual(id('a'.repeat(40)), []);
  assert.deepEqual(id('a'.repeat(64)), []);
  assert.notDeepEqual(id('a'.repeat(41)), []);
  assert.notDeepEqual(id('A'.repeat(40)), []);
  const doc = clone(PULL_REQUEST);
  doc.commits[0].address.path = 'a'.repeat(41);
  fails(push(fixture(), 'pull-request', [PR_FILE, doc]),
    /^Write \/commits\/0\/address\/path of pull-request.json so that it matches its pattern\./);
  assert.notDeepEqual(pullRequestErrors((d) => { d.head.address = {}; }), []);
  assert.notDeepEqual(pullRequestErrors((d) => { delete d.base.address; }), []);
});

test('pull-request: the address of every reference needs a system and a path', () => {
  const paths = { target: 'example/shop', head: 'a'.repeat(40), base: 'b'.repeat(40) };
  for (const [member, path] of Object.entries(paths)) {
    assert.deepEqual(pullRequestErrors((d) => { d[member].address = { system: 'x.org', path }; }),
      [], member);
    assert.notDeepEqual(pullRequestErrors((d) => { d[member].address = { path }; }), [], member);
    assert.notDeepEqual(pullRequestErrors((d) => { d[member].address = { system: 'x.org' }; }),
      [], member);
  }
  const system = pullRequestErrors((d) => { d.commits[0].address = { path: 'a'.repeat(40) }; });
  assert.deepEqual(system, ['Add the member system to /commits/0/address of pull-request.json.']);
});

test('pull-request: a step has 1 to 128 characters, and the commits have no upper bound', () => {
  const step = (value) => pullRequestErrors((d) => { d.steps = [{ commit: C1, step: value }]; });
  assert.deepEqual(step('x'.repeat(128)), []);
  assert.deepEqual(step('x'.repeat(129)), ['Cut /steps/0/step of pull-request.json to at ' +
    'most 128 characters.\nIt has 129.']);
  assert.notDeepEqual(step(''), []);
  assert.notDeepEqual(step('a\u0000b'), []);
  const many = (count) => {
    const doc = clone(PULL_REQUEST);
    doc.commits = Array.from({ length: count }, () => doc.head);
    doc.steps = Array.from({ length: count }, () => ({ commit: C1, step: 's' }));
    return doc;
  };
  assert.deepEqual(schema.errors(schema.load('pull-request'), many(100), PR_FILE), []);
  assert.deepEqual(schema.errors(schema.load('pull-request'), many(101), PR_FILE), []);
  // The push check of the type takes 101 commits in one target, as qory does.
  passes(push(fixture(), 'pull-request', [PR_FILE, many(101)]), 'pull-request');
});

test('pull-request: the title is one line, with no control, bidi or invisible character', () => {
  const title = (value) => pullRequestErrors((d) => { d.title = value; });
  assert.deepEqual(title('Add export to CSV'), []);
  for (const bad of ['Add\texport', 'Add\u0085export', 'Add\u202eexport', 'Add\u2028export',
    'Add\u200bexport', 'Add\u007fexport', '', '   ', ' 　']) {
    assert.notDeepEqual(title(bad), [], JSON.stringify(bad));
  }
  // Each character of the class Cf but U+200C and U+200D is refused by the pattern.
  for (const bad of ['Add\u00adexport', 'Add\u0600export', 'Add\u{110bd}export']) {
    assert.notDeepEqual(title(bad), [], JSON.stringify(bad));
    fails(push(fixture(), 'pull-request', [PR_FILE, { ...clone(PULL_REQUEST), title: bad }]),
      /^Remove U\+[0-9A-F]{4,5} from \/title of /);
  }
});

test('pull-request: a title keeps an emoji joiner and refuses a tag or bidi character', () => {
  const run = (title) => {
    const doc = clone(PULL_REQUEST);
    doc.title = title;
    return push(fixture(), 'pull-request', [PR_FILE, doc]);
  };
  // U+1F468 U+200D U+1F469: the joiner U+200D is inside the emoji.
  passes(run('Add family \u{1F468}\u200D\u{1F469} export'), 'pull-request');
  passes(run('Add\u200Cexport'), 'pull-request');
  for (const [title, code] of [['Add\u202Eexport', '202E'],
    ['Add\u{E0041}export', 'E0041']]) {
    const got = run(title);
    fails(got, new RegExp(`^Remove U\\+${code} from /title of `));
    assert.ok(!got.out.includes(title.charAt(3)), `${code}: the raw character is in a finding`);
  }
});

test('pull-request: the text may be empty, has at most 20000 characters, no marker line', () => {
  const text = (value) => pullRequestErrors((d) => { d.text = value; });
  assert.deepEqual(text(''), []);
  assert.deepEqual(text('x'.repeat(20000)), []);
  assert.deepEqual(text('See <!-- qory:start --> in a line.'), []);
  assert.deepEqual(text('x'.repeat(20001)), ['Cut /text of pull-request.json to at most ' +
    '20000 characters.\nIt has 20001.']);
  for (const marker of ['<!-- qory:start -->', '<!-- qory:end -->']) {
    for (const bad of [marker, `## Problem\n${marker}\n## Change`, `${marker} \r\nx`]) {
      assert.notDeepEqual(text(bad), [], JSON.stringify(bad));
    }
  }
});

test('the marker rule is on the text of pull-request, the primitive text has none', () => {
  const marker = 'a\n<!-- qory:start -->\nb';
  assert.deepEqual(pullRequestErrors((d) => { d.text = marker; }), ['Write /text of ' +
    `pull-request.json in another form.\nThe schema excludes ${JSON.stringify(marker)}.`]);
  for (const doc of [JSON.parse(fs.readFileSync(path.join(SKILL,
    'schemas/pull-request.schema.json'), 'utf8')), artifactEntries()
    .find((entry) => entry.name === 'pull-request').json_schema]) {
    assert.equal(doc.$defs.text.not.pattern, '(^|\\n)<!-- qory:(start|end) -->');
    assert.deepEqual(doc.properties.text, { title: 'Description', $ref: '#/$defs/text' });
  }
  const primitives = JSON.parse(fs.readFileSync(path.join(SKILL,
    'schemas/primitives.schema.json'), 'utf8'));
  assert.equal(primitives.$defs.text.not, undefined);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marker-'));
  fs.copyFileSync(path.join(SKILL, 'schemas/primitives.schema.json'),
    path.join(dir, 'primitives.schema.json'));
  fs.writeFileSync(path.join(dir, 'plain.schema.json'), JSON.stringify({ type: 'object',
    properties: { body: { $ref: `${primitives.$id}#/$defs/text` } } }));
  assert.deepEqual(core.errors(core.load(dir, 'plain'), { body: marker }, 'plain.json'), []);
});

test('pull-request: a branch follows the rules of a name, earlier_commits is optional', () => {
  const branch = (value) => pullRequestErrors((d) => { d.branch = value; });
  assert.deepEqual(branch('qory/wi_abc'), []);
  assert.deepEqual(branch('x'.repeat(255)), []);
  for (const bad of ['x'.repeat(256), 'a..b', '-a', 'a b', 'a.lock', '@', 'a/']) {
    assert.notDeepEqual(branch(bad), [], bad);
  }
  assert.notDeepEqual(pullRequestErrors((d) => { d.base_branch = 'a~b'; }), []);
  assert.deepEqual(pullRequestErrors((d) => { delete d.earlier_commits; }), []);
  assert.deepEqual(pullRequestErrors((d) => { d.earlier_commits = 1; }), []);
  assert.notDeepEqual(pullRequestErrors((d) => { d.earlier_commits = 0; }), []);
  assert.notDeepEqual(pullRequestErrors((d) => { d.draft = 1; }), []);
});

test('pull-request: a whole number with a fraction, an exponent or a huge value is refused', () => {
  const base = clone(PULL_REQUEST);
  delete base.earlier_commits;
  const written = (count) => JSON.stringify(base).replace('"draft":true',
    `"draft":true,"earlier_commits":${count}`);
  for (const count of ['34.0', '3.4e1', '3E1', '34e0']) {
    fails(push(fixture(), 'pull-request', [PR_FILE, written(count)]),
      /^Write \/earlier_commits of pull-request.json as a whole number with no fraction/);
  }
  passes(push(fixture(), 'pull-request', [PR_FILE, written('9223372036854775807')]),
    'pull-request');
  fails(push(fixture(), 'pull-request', [PR_FILE, written('9223372036854775808')]),
    /^Set \/earlier_commits of pull-request.json to at most 9223372036854775807\./);
  // The same digits in a string are text.
  const note = JSON.stringify({ ...PULL_REQUEST, title: '34.0' });
  passes(push(fixture(), 'pull-request', [PR_FILE, note]), 'pull-request');
});

test('process.yaml has no submit step, lists pull-request as an output of Build', () => {
  const yaml = fs.readFileSync(PROCESS, 'utf8');
  assert.ok(!/^submit:/m.test(yaml));
  assert.ok(!yaml.includes('submission'));
  assert.ok(yaml.includes(
    '      outputs:\n        - type: pull-request\n          required: true\n'));
  const entry = artifactEntries().find((one) => one.name === 'pull-request');
  assert.equal(entry.size_limit, 786432);
  assert.equal(entry.base_view, 'structured');
});

// Build runs as one run: a save of a stage with shared_run: true fails in Qory Apiary when its
// entries mix access levels other than read beside write, or differ in machine type.
//
// The fast track has four forms here, each as Qory Apiary reads it. An input with a condition
// is not waited for while the condition holds it back, so Build starts on a work item that
// passed over Shape. A loop takes its condition beside the key loop, never inside it. The two
// loops of the change are in one sequence, and the track decides which one runs.
// plan-the-build and write-acceptance-checks are each the one entry of a loop of 3 rounds, so
// that a run whose starts ran out goes round; each loop has unless on the track and no other
// condition, because an item with when and unless is refused.
// triage-review runs on new feedback on both tracks: it is the one entry of a loop of 3
// rounds, and the entry has when on the feedback, and the loop no condition on the track.
test('process.yaml runs Build as one shared run, with one loop for each track and the gate none', () => {
  const yaml = fs.readFileSync(PROCESS, 'utf8');
  const from = yaml.indexOf('    - id: st_6ns22c4pav\n');
  const build = yaml.slice(from, yaml.indexOf('    - id: st_m1mqbeywdg\n'));
  const keys = build.slice(build.indexOf('      shared_run:'));
  assert.equal(keys, [
    '      shared_run: true',
    '      inputs:',
    '        - type: proposal', '          required: true',
    ...['spec', 'acceptance-criteria'].flatMap((type) => [`        - type: ${type}`,
      '          required: true', '          unless: {track: fast-track}']),
    '        - type: demo-scenarios', '          required: false',
    '      sequence:',
    '        - loop:',
    '            rounds: 3',
    '            body:',
    '              - workflow: triage-review',
    '                when: {feedback: new}',
    // write-acceptance-checks and review-changes return to Build's own id, inside their
    // loops: a go_back point of their run starts Build again at its plan. The plan, the
    // feedback entry and implement-changes, which records no request for changes, have none.
    ...['plan-the-build', 'write-acceptance-checks'].flatMap((workflow) => ['        - loop:',
      '            rounds: 3', '            body:', `              - workflow: ${workflow}`,
      ...(workflow === 'plan-the-build' ? []
        : ['                return: {stage: st_6ns22c4pav, limit: 2}']),
      '          unless: {track: fast-track}']),
    '        - loop:',
    '            rounds: 3',
    '            body:',
    '              - workflow: implement-changes',
    '              - workflow: review-changes',
    '                return: {stage: st_6ns22c4pav, limit: 2}',
    '          unless: {track: fast-track}',
    '        - loop:',
    '            rounds: 2',
    '            body:',
    '              - workflow: make-a-small-change',
    '              - workflow: review-a-small-change',
    '          when: {track: fast-track}',
    '      outputs:',
    ...[['pull-request', true], ['questions', false], ['build-report', true],
      ['build-plan', false], ['acceptance-lock', false], ['build-ledger', false],
      ['demo-script', false], ['screenshot', false], ['feedback', false]]
      .flatMap(([type, required]) =>
        [`        - type: ${type}`, `          required: ${required}`]),
    '      gate: {kind: none}',
    '',
  ].join('\n'));
  // No entry sets machine, so every entry runs on the process's machine type.
  assert.doesNotMatch(build, /machine:/);
  const stack = fs.readFileSync(path.join(__dirname, '../stacks/software/qory-stack.yaml'),
    'utf8');
  const levels = ['triage-review', 'plan-the-build', 'write-acceptance-checks',
    'implement-changes', 'review-changes', 'make-a-small-change',
    'review-a-small-change'].map((name) => {
    const entry = new RegExp(`\\n {2}${name}: \\{[^}\\n]*access: ([a-z-]+)`).exec(stack);
    assert.ok(entry, name);
    return entry[1];
  });
  assert.deepEqual(levels, ['write', 'write', 'write', 'write', 'read', 'write', 'read']);
  // A condition on a track needs an earlier gate that offers the track, and a loop reads a
  // condition only as a key of its entry: the parsed entry has it beside loop.
  const offer = yaml.indexOf(
    '\n      gate: {kind: person, approvers: members, tracks: [standard, fast-track]}\n');
  assert.ok(offer > 0 && offer < yaml.indexOf('\n    - id: st_6ns22c4pav\n'));
  // Explore runs in a loop of 3 rounds too. No description counts the rounds: an answer
  // and Another round each run one more.
  assert.deepEqual(stageOf('Explore').sequence,
    [{ loop: { rounds: 3, body: [{ workflow: 'explore-a-ticket' }] } }]);
  for (const name of ['Explore', 'Build']) {
    assert.doesNotMatch(stageOf(name).description, /\d rounds/, name);
  }
  // Nor does a track's description or the module's README.
  const tracks = yaml.slice(yaml.indexOf('\n  tracks:\n'), yaml.indexOf('\n  stages:\n'));
  assert.ok(tracks.includes('- id: fast-track'));
  assert.doesNotMatch(tracks, /\d rounds/);
  const readme = fs.readFileSync(path.join(MODULES, 'software-factory/README.md'), 'utf8');
  assert.doesNotMatch(readme, /\d\s+rounds/);
  assert.deepEqual(stageOf('Build').sequence[0], { loop: { rounds: 3, body: [
    { workflow: 'triage-review', when: { feedback: 'new' } }] } });
  assert.deepEqual(stageOf('Build').sequence.slice(1, 3), [{ workflow: 'plan-the-build' },
    { workflow: 'write-acceptance-checks', return: { stage: 'st_6ns22c4pav', limit: 2 } }]
    .map((entry) => ({ loop: { rounds: 3, body: [entry] }, unless: { track: 'fast-track' } })));
  assert.deepEqual(stageOf('Build').sequence.slice(3).map((entry) => [Object.keys(entry),
    Object.keys(entry.loop), entry.unless || entry.when]), [
    [['loop', 'unless'], ['rounds', 'body'], { track: 'fast-track' }],
    [['loop', 'when'], ['rounds', 'body'], { track: 'fast-track' }]]);
});

// ---- Build's stage on a qory stub ---------------------------------------------------------

const { stageOf, workItem, store, note, runStage, requestChanges } =
  require('./stage-runner.cjs');

// The types that each workflow of Build stores in a clean run.
const BUILD_PUSHES = {
  'triage-review': ['feedback'],
  'plan-the-build': ['build-plan', 'build-ledger'],
  'write-acceptance-checks': ['acceptance-lock'],
  'implement-changes': ['build-ledger', 'pull-request', 'build-report'],
  'review-changes': [],
  'make-a-small-change': ['build-ledger', 'pull-request', 'build-report'],
  'review-a-small-change': [],
};

// buildStub returns a qory stub for Build: a review session, review-changes or
// review-a-small-change, records the next verdict of reviews, passed when none is left;
// implement-changes and make-a-small-change record none, as with judges: false; the other
// three record passed. No run stores a type of skip.
function buildStub(reviews = [], skip = []) {
  const left = [...reviews];
  return (workflow) => {
    const push = BUILD_PUSHES[workflow].filter((type) => !skip.includes(type));
    if (workflow.startsWith('review-')) return { verdict: left.shift() || 'passed', push };
    const judges = !['implement-changes', 'make-a-small-change'].includes(workflow);
    return { verdict: judges ? 'passed' : null, push };
  };
}

// A work item after Shape's gate, and the runs of a result, with the round of each loop run.
const shaped = () => workItem({ proposal: 1, spec: 1, 'acceptance-criteria': 1 });
const runsOf = (result) => result.runs.map(({ workflow, round }) =>
  (round ? `${workflow} ${round}` : workflow));
const ROUND = (n) => [`implement-changes ${n}`, `review-changes ${n}`];
const PLANNED = ['plan-the-build', 'write-acceptance-checks'];
// The runs of the two loops of PLANNED, each in round n.
const PLANS = (n) => PLANNED.map((workflow) => `${workflow} ${n}`);

// Each of the two workflows reads in its session what is due, with `checks.cjs changes` and
// the build ledger. An entry with a condition on the criteria would not start on a run that
// has work for it and no new version of the criteria: a new version of the spec on a work
// item with no acceptance lock, whose `spec.md` is a file of the step `plan`. Each is the one
// entry of a loop of 3 rounds, so that a run whose starts ran out goes round.
test('Build on a qory stub: a go_back point of the checks or the review starts Build again ' +
  'at its plan, at most 2 times for each', () => {
  const build = stageOf('Build');
  // goes returns a stub whose run of workflow asks to go back while left counts down.
  const goes = (workflow, times) => {
    let left = times;
    return (one) => {
      if (one !== workflow || left <= 0) return buildStub()(one);
      left -= 1;
      return { verdict: 'changes-requested', go_back: true };
    };
  };
  for (const [workflow, before] of [['write-acceptance-checks', ['plan-the-build 1']],
    ['review-changes', [...PLANS(1), 'implement-changes 1']]]) {
    const item = shaped();
    const stub = goes(workflow, 2);
    // The run ends, and the stage starts again at its first entry: the return is feedback,
    // so triage-review runs first, then the plan, each loop at round 1.
    const first = runStage(build, item, stub);
    assert.deepEqual([runsOf(first), first.end, first.stage],
      [[...before, `${workflow} 1`], 'returned', build.id]);
    const second = runStage(build, item, stub);
    assert.deepEqual([runsOf(second), second.end],
      [['triage-review 1', ...before, `${workflow} 1`], 'returned']);
    const third = runStage(build, item, stub);
    assert.deepEqual([runsOf(third), third.end],
      [['triage-review 1', ...PLANS(1), ...ROUND(1)], 'approved']);
    // Past the limit of 2 returns of the entry, the stage escalates.
    const many = shaped();
    const always = goes(workflow, 9);
    runStage(build, many, always);
    runStage(build, many, always);
    const last = runStage(build, many, always);
    assert.deepEqual([last.end, last.cause], ['escalated', 'return_limit']);
  }
  // A request for changes with no go_back point goes round the loop, as before, and so does
  // a go_back point of an entry with no return key: implement-changes and the plan.
  let tries = 0;
  const round = runStage(build, shaped(), (one) => {
    if (one !== 'review-changes' || tries > 0) return buildStub()(one);
    tries += 1;
    return { verdict: 'changes-requested' };
  });
  assert.deepEqual([runsOf(round), round.end], [[...PLANS(1), ...ROUND(1), ...ROUND(2)],
    'approved']);
  const plan = runStage(build, shaped(), goes('plan-the-build', 1));
  assert.deepEqual([runsOf(plan).slice(0, 2), plan.end],
    [['plan-the-build 1', 'plan-the-build 2'], 'approved']);
});

test('Build on a qory stub: the plan and the checks have no condition on the criteria, before the loop', () => {
  const build = stageOf('Build');
  const BACK = { return: { stage: build.id, limit: 2 } };
  assert.deepEqual(build.sequence.slice(1, 3), PLANNED.map((workflow, at) =>
    ({ loop: { rounds: 3, body: [{ workflow, ...(at === 1 ? BACK : {}) }] },
      unless: { track: 'fast-track' } })));
  assert.deepEqual(build.sequence[3].loop.body, [{ workflow: 'implement-changes' },
    { workflow: 'review-changes', ...BACK }]);
  assert.deepEqual(Object.keys(build.sequence[3]), ['loop', 'unless']);
  const item = shaped();
  assert.deepEqual(runsOf(runStage(build, item, buildStub())), [...PLANS(1), ...ROUND(1)]);
  // Build again on the same criteria, as after a return from Verify: neither entry is passed
  // over. A session that finds nothing due ends passed and stores no version, and the loop
  // follows.
  const idle = (workflow) => (PLANNED.includes(workflow) ? { verdict: 'passed', push: [] }
    : buildStub()(workflow));
  const again = runStage(build, item, idle);
  assert.deepEqual([runsOf(again), again.end], [[...PLANS(1), ...ROUND(1)], 'approved']);
  // A session of the plan that records no verdict runs it again in the next round, and after
  // the third the stage escalates with the round limit, before the checks start.
  const silent = runStage(build, item, (workflow) => (workflow === PLANNED[0] ? {}
    : buildStub()(workflow)));
  assert.deepEqual([runsOf(silent), silent.end, silent.cause],
    [[1, 2, 3].map((round) => `${PLANNED[0]} ${round}`), 'escalated', 'round_limit']);
  // changes-requested, as a run whose starts ran out records it, runs the entry again in the
  // next round, and passed leaves the loop. So does the loop of the checks.
  for (const [at, workflow] of PLANNED.entries()) {
    let tries = 0;
    const twice = runStage(build, item, (one) => {
      if (one !== workflow) return buildStub()(one);
      tries += 1;
      return tries < 2 ? { verdict: 'changes-requested' } : buildStub()(one);
    });
    assert.deepEqual([runsOf(twice), twice.end], [[...PLANS(1).slice(0, at + 1),
      `${workflow} 2`, ...PLANS(1).slice(at + 1), ...ROUND(1)], 'approved'], workflow);
    // At the loop's limit of rounds, the points go to a member.
    const stuck = runStage(build, item, (one) => (one === workflow
      ? { verdict: 'changes-requested' } : buildStub()(one)));
    assert.deepEqual([runsOf(stuck), stuck.end, stuck.cause], [[...PLANS(1).slice(0, at),
      ...[1, 2, 3].map((round) => `${workflow} ${round}`)], 'escalated', 'round_limit'],
    workflow);
  }
});

// The loop of triage-review, as Qory Apiary runs a loop of 3 rounds whose one entry has
// when: {feedback: new}. Feedback is a member's note, answer or comment, or the return of a
// run of a later stage, such as Verify.
test('Build on a qory stub: triage-review runs first, and only on new feedback', () => {
  const build = stageOf('Build');
  const names = (result) => result.runs.map((run) => run.workflow);
  const REST = [...PLANNED, 'implement-changes', 'review-changes'];
  // With no feedback the entry is passed over, so the loop is passed over whole: no run, no
  // round, and the sequence goes on.
  const item = shaped();
  assert.deepEqual(runsOf(runStage(build, item, buildStub())), [...PLANS(1), ...ROUND(1)]);
  // New feedback runs triage-review once, as round 1 of its loop. passed ends the loop, and
  // the sequence goes on.
  note(item);
  const sorted = runStage(build, item, buildStub());
  assert.deepEqual(sorted.runs[0], { workflow: 'triage-review', round: 1 });
  assert.deepEqual([names(sorted), sorted.end], [['triage-review', ...REST], 'approved']);
  // That run handled the feedback: the next entry into Build passes the loop over, and new
  // feedback runs it again.
  assert.deepEqual(names(runStage(build, item, buildStub())), REST);
  note(item);
  assert.deepEqual(names(runStage(build, item, buildStub())), ['triage-review', ...REST]);
  // A run that ends with questions makes the stage wait, with no check of the round. The
  // answers run the entry again, and passed then goes on.
  const asked = shaped();
  note(asked);
  const asks = (workflow) => (workflow === 'triage-review'
    ? { verdict: 'escalate', questions: true, push: ['feedback', 'questions'] }
    : buildStub()(workflow));
  assert.deepEqual(runStage(build, asked, asks),
    { runs: [{ workflow: 'triage-review', round: 1 }], end: 'waiting_answers' });
  const answered = runStage(build, asked, buildStub());
  assert.deepEqual([names(answered), answered.end], [['triage-review', ...REST], 'approved']);
  assert.deepEqual(names(runStage(build, asked, buildStub())), REST);
  // No verdict handles nothing, so the entry runs in each round, and the stage escalates with
  // the round limit after the third, with no later entry. triage-review ends so when its own
  // drafts still fail their checks: it writes no points.json and records no verdict, and the
  // end check sends no escalate for it. Feedback that only a member can clear up escalates.
  const skill = fs.readFileSync(path.join(MODULES,
    'software-factory/skills/workflow-triage-review/SKILL.md'), 'utf8').replace(/\s+/g, ' ');
  assert.ok(skill.includes('## Feedback that cannot be sorted Push nothing more.'));
  // The last round, and a round that is unknown, escalate with a point for the member.
  assert.ok(skill.includes('In the last round of the loop, when `stage.round` of step 1 is ' +
    '`stage.rounds` or more, and also when either is null or step 1 got no work item, end as ' +
    '"Points" of `running-a-workflow` lists, with one `run_again` point. From step 4, its text ' +
    'is "The feedback could not be sorted." From step 5, its text is "The feedback could not ' +
    'be sorted: <why>." `<why>` is what in the feedback is unclear'));
  assert.ok(skill.includes('Its verdict is `escalate`, so the member sees what still blocks.'));
  assert.ok(skill.includes('1. Pull, then run `<qory> work-item show`. Also take its ' +
    '`stage.round` and `stage.rounds`, for "Feedback that cannot be sorted".'));
  // An earlier round ends with no verdict.
  assert.ok(skill.includes('In an earlier round, write no `points.json`, run no `<qory> run ' +
    'verdict` command, and end with "The run could not sort the feedback "<words>"."'));
  assert.ok(skill.includes('With no verdict, the loop runs this workflow again, as its next ' +
    'round. When the end check finds a draft that still fails its check, end again with no ' +
    'fix: at its third failed check, it ends the run with no verdict, as "The end check" of ' +
    '`running-a-workflow` lists for this workflow.'));
  assert.ok(skill.includes('When `check` still exits with 1 after the writer\'s second start, ' +
    'push nothing and do "Feedback that cannot be sorted".'));
  assert.doesNotMatch(skill, /run verdict changes-requested|goes round/);
  // A round with no verdict, then a round that sorts the feedback: the loop goes on after it.
  const again = shaped();
  note(again);
  let tries = 0;
  const second = runStage(build, again, (workflow) => {
    if (workflow !== 'triage-review') return buildStub()(workflow);
    tries += 1;
    return tries < 2 ? {} : buildStub()(workflow);
  });
  assert.deepEqual([runsOf(second), second.end], [['triage-review 1', 'triage-review 2',
    ...PLANS(1), ...ROUND(1)], 'approved']);
  const silent = shaped();
  note(silent);
  const over = runStage(build, silent, (workflow) => (workflow === 'triage-review' ? {}
    : buildStub()(workflow)));
  assert.deepEqual([runsOf(over), over.end, over.cause],
    [['triage-review 1', 'triage-review 2', 'triage-review 3'], 'escalated', 'round_limit']);
  assert.deepEqual(names(runStage(build, silent, buildStub())), ['triage-review', ...REST]);
  // changes-requested handles the feedback, so in round 2 the condition holds the entry back,
  // the loop is passed over, and the sequence goes on with the feedback unsorted. So
  // triage-review never ends changes-requested: it ends with no verdict, as above.
  const handled = shaped();
  note(handled);
  const lost = runStage(build, handled, (workflow) => (workflow === 'triage-review'
    ? { verdict: 'changes-requested' } : buildStub()(workflow)));
  assert.deepEqual([runsOf(lost), lost.end], [['triage-review 1', ...PLANS(1), ...ROUND(1)],
    'approved']);
  // A note that arrives while the run sorts the feedback is not handled by that run: it came
  // after the run started, so the next entry into Build runs triage-review again.
  const late = shaped();
  note(late);
  const during = runStage(build, late, (workflow) => {
    if (workflow === 'triage-review') note(late);
    return buildStub()(workflow);
  });
  assert.deepEqual([names(during), during.end], [['triage-review', ...REST], 'approved']);
  assert.deepEqual(names(runStage(build, late, buildStub())), ['triage-review', ...REST]);
  assert.deepEqual(names(runStage(build, late, buildStub())), REST);
  // Open questions come first: a run that ends passed with questions makes the stage wait
  // too, and handles nothing.
  const both = shaped();
  note(both);
  assert.deepEqual(runStage(build, both, (workflow) => ({ verdict: 'passed', questions: true,
    push: BUILD_PUSHES[workflow] })),
  { runs: [{ workflow: 'triage-review', round: 1 }], end: 'waiting_answers' });
  assert.deepEqual(names(runStage(build, both, buildStub())), ['triage-review', ...REST]);
  // escalate, as triage-review records it with a point that is no question, escalates.
  const failed = shaped();
  note(failed);
  const stopped = runStage(build, failed, (workflow) => (workflow === 'triage-review'
    ? { verdict: 'escalate' } : buildStub()(workflow)));
  assert.deepEqual([runsOf(stopped), stopped.end, stopped.cause],
    [['triage-review 1'], 'escalated', 'escalate']);
  // Feedback that cannot be sorted: rounds 1 and 2 end with no verdict, and round 3, the last,
  // escalates with its point, so the stage escalates on that point, not on round_limit.
  const unsorted = shaped();
  note(unsorted);
  const lastRound = runStage(build, unsorted, (workflow, round) => {
    if (workflow !== 'triage-review') return buildStub()(workflow);
    return round < 3 ? {} : { verdict: 'escalate' };
  });
  assert.deepEqual([runsOf(lastRound), lastRound.end, lastRound.cause],
    [['triage-review 1', 'triage-review 2', 'triage-review 3'], 'escalated', 'escalate']);
  // On the fast track too, new feedback runs triage-review first, then the loop of the small
  // change, which reads the points of that feedback.
  const small = fast();
  note(small);
  const quick = runStage(build, small, buildStub());
  assert.deepEqual([runsOf(quick), quick.end], [['triage-review 1', ...SMALL(1)], 'approved']);
  // A required output that no run stores runs the standard loop again, not the loop of
  // triage-review: the last loop that ran.
  const gap = shaped();
  note(gap);
  const short = runStage(build, gap, buildStub([], ['build-report']));
  assert.deepEqual(names(short), ['triage-review', ...PLANNED, ...Array(3).fill(
    ['implement-changes', 'review-changes']).flat()]);
  assert.deepEqual([short.end, short.cause, short.gaps],
    ['escalated', 'round_limit', ['build-report']]);
});

// A member's note at Verify's gate that changes one criterion, through Build on a qory stub.
// The stand-in of triage-review runs the checks script on one artifact folder, as the steps of
// "Criterion changes" of workflow-triage-review do: it sorts the note into one criterion change,
// writes the draft of the writer, runs feedback amended and the check of the type, and pushes
// the draft as a version linked to the note. Each later workflow reads feedback points.
test('Build on a qory stub: a note with one criterion change makes one linked criteria version, other lines kept', () => {
  const build = stageOf('Build');
  const verify = stageOf('Verify');
  const item = shaped();
  assert.equal(runStage(build, item, buildStub()).end, 'approved');
  assert.equal(requestChanges(verify), build.id);
  const NEW_TEXT = 'Each customer who got the reply with the old hours receives a corrected ' +
    'reply within one day.';
  const asked = { id: 'gd_01jd7c', kind: 'request_changes', stage_id: verify.id,
    by: { name: 'Sam Example' }, note: 'Send the corrected reply within one day.',
    artifact_version_id: null, at: T };
  note(item);
  const root = fixture();
  const bin = path.join(tmp, `bin-${++folders}`);
  fs.mkdirSync(bin);
  write(bin, 'qory', `#!/bin/sh\n[ "$1 $2" = "work-item show" ] || exit 9\n` +
    `cat '${path.join(bin, 'show.json')}'\n`);
  fs.chmodSync(path.join(bin, 'qory'), 0o755);
  write(bin, 'show.json', { notes: [asked] });
  // checks runs the checks script on root, with the note in work-item show.
  const checks = (...argv) => {
    const before = process.env.PATH;
    process.env.PATH = `${bin}${path.delimiter}${before}`;
    try {
      return call({ cwd: root, artifacts: [root] }, argv);
    } finally {
      process.env.PATH = before;
    }
  };
  const criteriaFile = (number) => path.join(root, 'acceptance-criteria', 'main', `v${number}`,
    'acceptance-criteria.json');
  const approved = fs.readFileSync(criteriaFile(1), 'utf8');
  const NONE = 'Open points: 0 to fix; 0 groups of criterion changes.';
  const seen = [];
  const stand = (workflow, round) => {
    if (workflow === 'triage-review') {
      const source = JSON.parse(checks('feedback', 'open').lines[0]);
      assert.equal(source.id, asked.id);
      const doc = { sources: [source], points: [{ id: 'p1', source: source.id,
        quote: asked.note, sort: 'criterion-change', output: 'acceptance-criteria',
        item: 'ac-4', change: 'Send the corrected reply within one day.' }] };
      write(root, 'feedback.json', doc);
      passes(checks('check', 'feedback', path.join(root, 'feedback.json')), 'feedback');
      fs.rmSync(path.join(root, 'feedback.json'));
      version(root, 'feedback', 'main', 1, 'feedback.json', doc);
      listed(root, 'feedback', 1, 'av_fb1');
      // One group: the note's change of ac-4.
      const printed = checks('feedback', 'points');
      const groups = printed.lines.filter((line) => line.startsWith('{')).map((line) =>
        JSON.parse(line));
      assert.deepEqual(groups.map((group) => [group.decision, group.output,
        group.points.map((point) => point.item)]), [[asked.id, 'acceptance-criteria', ['ac-4']]]);
      // The run takes the source of the group from feedback points, as the skill does.
      const { decision } = groups[0];
      // The writer changes the text of ac-4 alone.
      const old = criterionOf(CRITERIA.criteria, 'ac-4').text;
      assert.ok(approved.includes(JSON.stringify(old)));
      const draft = approved.replace(JSON.stringify(old), JSON.stringify(NEW_TEXT));
      const amended = (text) => {
        write(root, 'acceptance-criteria.json', text);
        return checks('feedback', 'amended', 'acceptance-criteria', '--decision', decision);
      };
      const good = amended(draft);
      assert.equal(good.status, 0, good.out);
      assert.equal(good.lines.at(-1), 'Checked acceptance-criteria.json against version 1 ' +
        `for ${decision}: 0 findings.`);
      // A draft that also changes ac-3 fails with one finding, and the good draft is written back.
      assert.ok(draft.includes('closed on 25 December'));
      const wider = amended(draft.replace('closed on 25 December', 'closed on 26 December'));
      assert.equal(wider.status, 1, wider.out);
      assert.ok(wider.lines.includes('Restore ac-3 in acceptance-criteria.json.'), wider.out);
      assert.equal(wider.lines.at(-1), 'Checked acceptance-criteria.json against version 1 ' +
        `for ${decision}: 1 finding.`);
      assert.equal(amended(draft).status, 0);
      passes(checks('check', 'acceptance-criteria', path.join(root, 'acceptance-criteria.json')),
        'acceptance-criteria');
      // The push check of the type passes the draft.
      passes(push(root, 'acceptance-criteria', ['acceptance-criteria.json', draft]),
        'acceptance-criteria');
      // The push: version 2, which the run wrote, linked to the source of the group.
      version(root, 'acceptance-criteria', 'main', 2, 'acceptance-criteria.json', draft);
      listed(root, 'acceptance-criteria', 2, 'av_ac2', { decision });
      seen.push([workflow, round, checks('feedback', 'points').lines]);
      return { verdict: 'passed', push: ['feedback', 'acceptance-criteria'] };
    }
    seen.push([workflow, round, checks('feedback', 'points').lines]);
    return buildStub()(workflow);
  };
  const result = runStage(build, item, stand);
  assert.deepEqual([runsOf(result), result.end],
    [['triage-review 1', ...PLANNED.map((workflow) => `${workflow} 1`), ...ROUND(1)],
      'approved']);
  // After the push no group is open, for triage-review and each later workflow.
  assert.deepEqual(seen, [['triage-review', 1, [NONE]],
    ...[...PLANNED, 'implement-changes', 'review-changes'].map((workflow) =>
      [workflow, 1, [NONE]])]);
  // The rest records what the stand-in stored: one version made in Build, linked to the note.
  assert.equal(item.versions['acceptance-criteria'].filter((one) => one.stage === build.id)
    .length, 1);
  const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
  const entry = index.artifacts.find((one) => one.type === 'acceptance-criteria');
  assert.deepEqual(entry.versions.map((one) => one.number).sort(), [1, 2]);
  const linked = entry.versions.find((one) => one.number === 2);
  assert.deepEqual([entry.newest_version, linked.decision, linked.writer.kind],
    [2, asked.id, 'run']);
  // Every line but that of ac-4 is unchanged.
  const before = approved.split('\n');
  const after = fs.readFileSync(criteriaFile(2), 'utf8').split('\n');
  assert.equal(after.length, before.length);
  assert.deepEqual(after.flatMap((line, at) => (line === before[at] ? [] : [at])),
    [before.findIndex((line) => line.includes('"ac-4"'))]);
  assert.ok(after.join('\n').includes(JSON.stringify(NEW_TEXT)));
  // The run handled the note: feedback open prints no source, and the next entry into Build
  // runs no triage-review.
  assert.deepEqual(checks('feedback', 'open').lines.filter((line) => line.startsWith('{')), []);
  assert.ok(!runsOf(runStage(build, item, buildStub())).includes('triage-review 1'));
});

test('Build on a qory stub: the loop runs at most 3 rounds and ends after a clean review', () => {
  const build = stageOf('Build');
  const run = (reviews) => runStage(build, shaped(), buildStub(reviews));
  const clean = run([]);
  assert.deepEqual(runsOf(clean), [...PLANS(1), ...ROUND(1)]);
  assert.equal(clean.end, 'approved');
  const third = run(['changes-requested', 'changes-requested']);
  assert.deepEqual(runsOf(third), [...PLANS(1), ...ROUND(1), ...ROUND(2), ...ROUND(3)]);
  assert.equal(third.end, 'approved');
  const over = run(Array(3).fill('changes-requested'));
  assert.deepEqual(runsOf(over), [...PLANS(1), ...ROUND(1), ...ROUND(2), ...ROUND(3)]);
  assert.deepEqual([over.end, over.cause], ['escalated', 'round_limit']);
});

test('Build on a qory stub: the gate is none, and the outputs are as declared', () => {
  const build = stageOf('Build');
  assert.equal(build.shared_run, true);
  assert.deepEqual(build.gate, { kind: 'none' });
  assert.deepEqual(build.outputs.map(({ type, required }) => [type, required]), [
    ['pull-request', true], ['questions', false], ['build-report', true],
    ['build-plan', false], ['acceptance-lock', false], ['build-ledger', false],
    ['demo-script', false], ['screenshot', false], ['feedback', false]]);
  // A clean build that asks no question is approved with no member.
  const clean = runStage(build, shaped(), buildStub());
  assert.deepEqual([clean.end, clean.automatic], ['approved', true]);
  // A required output that no run stores runs the loop again, until its limit.
  for (const type of ['pull-request', 'build-report']) {
    const gap = runStage(build, shaped(), buildStub([], [type]));
    assert.deepEqual(runsOf(gap), [...PLANS(1), ...ROUND(1), ...ROUND(2), ...ROUND(3)], type);
    assert.deepEqual([gap.end, gap.cause, gap.gaps], ['escalated', 'round_limit', [type]]);
  }
  // Build waits for each required input of Shape and Explore, and runs nothing before.
  for (const type of ['proposal', 'spec', 'acceptance-criteria']) {
    const item = workItem(Object.fromEntries(['proposal', 'spec', 'acceptance-criteria']
      .filter((one) => one !== type).map((one) => [one, 1])));
    assert.deepEqual(runStage(build, item, buildStub()), { runs: [], end: 'waiting_inputs' },
      type);
  }
});

// A work item that took the Fast track at Explore's gate: Shape was passed over, so it has the
// proposal alone.
const fast = (types = { proposal: 1 }) => workItem(types, 'fast-track');
const SMALL = (n) => [`make-a-small-change ${n}`, `review-a-small-change ${n}`];

test('Build on a qory stub: on the fast track only the loop of the small change runs, at most 2 rounds', () => {
  const build = stageOf('Build');
  // Build does not wait for the spec and the criteria, and the plan and the checks are passed
  // over by their unless on the track.
  const clean = runStage(build, fast(), buildStub());
  assert.deepEqual(runsOf(clean), SMALL(1));
  assert.deepEqual([clean.end, clean.automatic], ['approved', true]);
  const second = runStage(build, fast(), buildStub(['changes-requested']));
  assert.deepEqual([runsOf(second), second.end], [[...SMALL(1), ...SMALL(2)], 'approved']);
  // Two reviews that request changes end at the limit of 2 rounds, for a member.
  const over = runStage(build, fast(), buildStub(Array(2).fill('changes-requested')));
  assert.deepEqual(runsOf(over), [...SMALL(1), ...SMALL(2)]);
  assert.deepEqual([over.end, over.cause], ['escalated', 'round_limit']);
  // A required output that no run stores runs the loop of the small change again, not the
  // standard loop, which the track passed over.
  const gap = runStage(build, fast(), buildStub([], ['build-report']));
  assert.deepEqual(runsOf(gap), [...SMALL(1), ...SMALL(2)]);
  assert.deepEqual([gap.end, gap.cause, gap.gaps], ['escalated', 'round_limit', ['build-report']]);
  // The proposal is required on both tracks.
  assert.deepEqual(runStage(build, fast({}), buildStub()), { runs: [], end: 'waiting_inputs' });
});

test('Build on a qory stub: the standard track and a work item with no track run the standard loop alone', () => {
  const build = stageOf('Build');
  for (const track of [null, 'standard']) {
    const item = workItem({ proposal: 1, spec: 1, 'acceptance-criteria': 1 }, track);
    const third = runStage(build, item, buildStub(['changes-requested', 'changes-requested']));
    assert.deepEqual(runsOf(third), [...PLANS(1), ...ROUND(1), ...ROUND(2), ...ROUND(3)], track);
    assert.equal(third.end, 'approved');
    // Without the fast track, Build waits for the spec and the criteria.
    assert.deepEqual(runStage(build, workItem({ proposal: 1 }, track), buildStub()),
      { runs: [], end: 'waiting_inputs' }, track);
    // A required output that no run stores runs the standard loop again. Qory Apiary takes
    // the last loop that no condition passes over, and the loop of the small change, the
    // last one of the sequence, is passed over here.
    const gap = runStage(build, workItem({ proposal: 1, spec: 1, 'acceptance-criteria': 1 },
      track), buildStub([], ['build-report']));
    assert.deepEqual(runsOf(gap), [...PLANS(1), ...ROUND(1), ...ROUND(2), ...ROUND(3)], track);
    assert.deepEqual([gap.end, gap.cause, gap.gaps], ['escalated', 'round_limit',
      ['build-report']], track);
  }
  // A work item on the fast track runs neither the plan nor the checks, also when it has
  // criteria: the track holds both entries back, whatever the work item has.
  const moved = fast({ proposal: 1, spec: 1, 'acceptance-criteria': 1 });
  assert.deepEqual(runsOf(runStage(build, moved, buildStub())), SMALL(1));
});

test('Verify on a qory stub: the fast track runs no verification and waits at its gate', () => {
  const verify = stageOf('Verify');
  assert.deepEqual(verify.sequence, [
    { workflow: 'capture-demos', return: { stage: 'st_6ns22c4pav', limit: 2 },
      when: { input: 'demo-scenarios' } },
    { workflow: 'verify-a-ticket', unless: { track: 'fast-track' } },
    { workflow: 'review-verification', return: { stage: 'st_6ns22c4pav', limit: 2 },
      unless: { track: 'fast-track' } }]);
  assert.deepEqual(verify.inputs.filter((one) => one.required), [
    { type: 'pull-request', required: true },
    { type: 'spec', required: true, unless: { track: 'fast-track' } },
    { type: 'acceptance-criteria', required: true, unless: { track: 'fast-track' } }]);
  assert.deepEqual(verify.outputs.filter((one) => one.required),
    [{ type: 'verification', required: true, unless: { track: 'fast-track' } }]);
  // On the fast track the review, the entry after verify-a-ticket with the return key, is
  // passed over before any verdict of it could return the work item. capture-demos has the
  // same return key.
  assert.equal(verify.sequence[1].return, undefined);
  const back = verify.sequence[2].return;
  const stage = verify;
  // verify-a-ticket stores the verification and records no verdict, as with judges: false.
  const stub = (push) => (workflow) => (workflow === 'verify-a-ticket'
    ? { verdict: null, push } : { verdict: 'passed', push: [] });
  // After Build on the fast track: the proposal and the draft, no spec and no criteria.
  const item = fast({ proposal: 1, 'pull-request': 1 });
  assert.deepEqual(runStage(stage, item, stub(['verification'])), { runs: [], end: 'at_gate' });
  assert.deepEqual(runStage(stage, fast(), stub([])), { runs: [], end: 'waiting_inputs' });
  // On the standard track the stage waits for the spec and the criteria, runs verify-a-ticket
  // and then review-verification, and fails its check when no run stored the verification.
  const types = { 'pull-request': 1, spec: 1, 'acceptance-criteria': 1 };
  for (const track of [null, 'standard']) {
    assert.deepEqual(runStage(stage, workItem({ 'pull-request': 1 }, track), stub([])),
      { runs: [], end: 'waiting_inputs' }, track);
    const ran = runStage(stage, workItem(types, track), stub(['verification']));
    assert.deepEqual([runsOf(ran), ran.end],
      [['verify-a-ticket', 'review-verification'], 'at_gate'], track);
    const none = runStage(stage, workItem(types, track), stub([]));
    assert.deepEqual([none.cause, none.gaps], ['check_failed', ['verification']], track);
  }
  // capture-demos has no condition on the track: it runs only with demo scenarios, which
  // Shape makes. If a work item on the fast track has them, it runs alone.
  const demos = runStage(stage, workItem({ ...types, 'demo-scenarios': 1 }, 'standard'),
    stub(['verification']));
  assert.deepEqual(runsOf(demos), ['capture-demos', 'verify-a-ticket', 'review-verification']);
  const shown = runStage(stage, fast({ 'pull-request': 1, 'demo-scenarios': 1 }), stub([]));
  assert.deepEqual([runsOf(shown), shown.end], [['capture-demos'], 'at_gate']);
  assert.deepEqual(back, { stage: stageOf('Build').id, limit: 2 });
  // On the standard track a criterion that is not met returns the work item to Build, at
  // most 2 times; the third escalates for a member.
  const unmet = workItem(types, 'standard');
  const requested = (workflow) => (workflow === 'verify-a-ticket'
    ? { verdict: null, push: ['verification'] } : { verdict: 'changes-requested', push: [] });
  for (let n = 0; n < 2; n += 1) {
    assert.deepEqual(runStage(stage, unmet, requested), { runs: [{ workflow:
      'verify-a-ticket', round: 0 }, { workflow: 'review-verification', round: 0 }],
    end: 'returned', stage: back.stage });
  }
  // A workflow with no judges: false that records no verdict stops the run.
  assert.deepEqual(runStage(stage, workItem(types, 'standard'), () => ({ verdict: null })).cause,
    'run_stopped');
  // An entry with judges: false goes on only when a later entry of the sequence runs, as in
  // Qory Apiary. With no later entry, or with each later entry held back, no workflow judges
  // and the run stops.
  // Catches: a silent entry that ends the sequence as passed, with no verdict of the stage.
  const silentAt = verify.sequence.findIndex((one) => one.workflow === 'verify-a-ticket');
  const ending = { ...verify, sequence: verify.sequence.slice(0, silentAt + 1) };
  const alone = runStage(ending, workItem(types, 'standard'), stub(['verification']));
  assert.deepEqual([runsOf(alone).at(-1), alone.end, alone.cause],
    ['verify-a-ticket', 'escalated', 'run_stopped']);
  const held = { ...verify, sequence: [...ending.sequence,
    { workflow: 'review-verification', when: { track: 'fast-track' } }] };
  const kept = runStage(held, workItem(types, 'standard'), stub(['verification']));
  assert.deepEqual([runsOf(kept).at(-1), kept.end, kept.cause],
    ['verify-a-ticket', 'escalated', 'run_stopped']);
  const third = runStage(stage, unmet, requested);
  assert.deepEqual([third.end, third.cause], ['escalated', 'return_limit']);
  // capture-demos has the same return key. A setup fault, its changes-requested, returns the
  // work item to Build before verify-a-ticket runs, and passed goes on to verify-a-ticket.
  assert.deepEqual(verify.sequence[0].return, back);
  const filmed = workItem({ ...types, 'demo-scenarios': 1 }, 'standard');
  const fault = (workflow) => (workflow === 'capture-demos'
    ? { verdict: 'changes-requested', push: ['demo-evidence'] }
    : { verdict: null, push: ['verification'] });
  assert.deepEqual(runStage(stage, filmed, fault), { runs: [{ workflow: 'capture-demos',
    round: 0 }], end: 'returned', stage: back.stage });
  // Qory Apiary counts the returns of each entry apart, so each reason returns the work item
  // at most 2 times: after one return of capture-demos, the review still returns it 2
  // times, and capture-demos once more, before either escalates. verify-a-ticket records no
  // verdict, and the review after it judges.
  const film = (workflow) => ({ 'capture-demos': { verdict: 'passed', push: ['demo-evidence'] },
    'verify-a-ticket': { verdict: null, push: ['verification'] } }[workflow] ||
    { verdict: 'changes-requested', push: [] });
  const all = ['capture-demos', 'verify-a-ticket', 'review-verification'];
  for (let n = 0; n < 2; n += 1) {
    const again = runStage(stage, filmed, film);
    assert.deepEqual([runsOf(again), again.end], [all, 'returned']);
  }
  const unverified = runStage(stage, filmed, film);
  assert.deepEqual([runsOf(unverified), unverified.end, unverified.cause],
    [all, 'escalated', 'return_limit']);
  const second = runStage(stage, filmed, fault);
  assert.deepEqual([runsOf(second), second.end], [['capture-demos'], 'returned']);
  const last = runStage(stage, filmed, fault);
  assert.deepEqual([runsOf(last), last.end, last.cause], [['capture-demos'], 'escalated',
    'return_limit']);
});

test('Request changes at Verify\'s gate on the fast track runs make-a-small-change again', () => {
  const build = stageOf('Build');
  const verify = stageOf('Verify');
  const item = fast();
  assert.deepEqual(runsOf(runStage(build, item, buildStub())), SMALL(1));
  assert.equal(runStage(verify, item, () => ({})).end, 'at_gate');
  // Request changes at the gate returns the work item to Build, the stage of the return keys
  // of Verify's entries, though the fast track passes review-verification over and the work
  // item has no demo scenarios for capture-demos. Qory Apiary counts no return for it.
  assert.equal(requestChanges(verify), build.id);
  assert.deepEqual(item.returns, {});
  // Build starts at its first entry: the plan and the checks are passed over again by their
  // unless on the track, and the loop of the small change runs from round 1. Its session
  // reads the member's note in `work-item show` (scripts/make-a-small-change.test.js).
  const again = runStage(build, item, buildStub());
  assert.deepEqual([runsOf(again), again.end], [SMALL(1), 'approved']);
  for (const workflow of PLANNED) assert.ok(!runsOf(again).includes(workflow), workflow);
  assert.equal(runStage(verify, item, () => ({})).end, 'at_gate');
});

// A Request changes note at Verify's gate, through Build on a qory stub. The stand-ins of the
// three workflows run the checks script on one artifact folder, as their sessions do: the
// stand-in of triage-review sorts the open note into the point p1, implement-changes takes
// the lines of feedback points and records a done row fix:p1 in a new version of the build
// ledger, and review-changes requests changes while feedback points prints a point.
test('Build on a qory stub: a Request changes note becomes the point p1 and the step fix:p1', () => {
  const build = stageOf('Build');
  const verify = stageOf('Verify');
  const item = shaped();
  assert.equal(runStage(build, item, buildStub()).end, 'approved');
  assert.equal(requestChanges(verify), build.id);
  const asked = { id: 'gd_01jd5r', kind: 'request_changes', stage_id: verify.id,
    by: { name: 'Sam Example' }, note: 'The reply has no header row.', artifact_version_id: null,
    at: T };
  note(item, asked);
  const root = fixture();
  const bin = path.join(tmp, `bin-${++folders}`);
  fs.mkdirSync(bin);
  write(bin, 'qory', `#!/bin/sh\n[ "$1 $2" = "work-item show" ] || exit 9\n` +
    `cat '${path.join(bin, 'show.json')}'\n`);
  fs.chmodSync(path.join(bin, 'qory'), 0o755);
  // checks runs the checks script on root, with the notes of the work item in work-item show.
  const checks = (...argv) => {
    write(bin, 'show.json', { notes: item.notes });
    const before = process.env.PATH;
    process.env.PATH = `${bin}${path.delimiter}${before}`;
    try {
      return call({ cwd: root, artifacts: [root] }, argv);
    } finally {
      process.env.PATH = before;
    }
  };
  const FIX = ['Fix first: p1: Add a header row to the reply.',
    'Words of p1: The reply has no header row'];
  const NONE = 'Open points: 0 to fix; 0 groups of criterion changes.';
  const seen = [];
  const steps = [];
  let ledgers = 0;
  const stand = (workflow, round) => {
    if (workflow === 'triage-review') {
      const source = JSON.parse(checks('feedback', 'open').lines[0]);
      const doc = { sources: [source], points: [{ id: 'p1', source: source.id,
        quote: asked.note, sort: 'fix', change: 'Add a header row to the reply.' }] };
      write(root, 'feedback.json', doc);
      passes(checks('check', 'feedback', path.join(root, 'feedback.json')), 'feedback');
      fs.rmSync(path.join(root, 'feedback.json'));
      version(root, 'feedback', 'main', 1, 'feedback.json', doc);
      listed(root, 'feedback', 1, 'av_fb1');
    }
    const lines = checks('feedback', 'points').lines;
    seen.push([workflow, round, lines]);
    if (workflow === 'implement-changes') {
      // Round 1 stops before the fix; round 2 builds each point that feedback points prints.
      for (const line of lines.filter((one) => one.startsWith('Fix first: '))) {
        const id = /^Fix first: (p[0-9]+):/.exec(line)[1];
        steps.push(ledgerRow(`fix:${id}`, 1, round === 1 ? { state: 'failed', commit: undefined }
          : { reply: { kind: 'fixed', reason: 'The reply starts with a header row.' } }));
      }
      ledgers += 1;
      version(root, 'build-ledger', 'main', ledgers, 'build-ledger.json',
        { steps, escalations: [] });
      listed(root, 'build-ledger', ledgers, `av_bl${ledgers}`);
    }
    if (workflow === 'review-changes') {
      const open = lines.some((line) => line.startsWith('Fix first: '));
      return { verdict: open ? 'changes-requested' : 'passed', push: [] };
    }
    return buildStub()(workflow);
  };
  const result = runStage(build, item, stand);
  assert.deepEqual([runsOf(result), result.end],
    [['triage-review 1', ...PLANNED.map((workflow) => `${workflow} 1`), ...ROUND(1),
      ...ROUND(2)], 'approved']);
  // The point is open until a done row fix:p1 builds it: the failed row of round 1 leaves it
  // open, so the review of round 1 requests changes, and round 2 builds it.
  assert.deepEqual(seen.map(([workflow, round, lines]) => [workflow, round, lines]), [
    ['triage-review', 1, [...FIX, 'Open points: 1 to fix; 0 groups of criterion changes.']],
    ...PLANNED.map((workflow) => [workflow, 1,
      [...FIX, 'Open points: 1 to fix; 0 groups of criterion changes.']]),
    ['implement-changes', 1, [...FIX, 'Open points: 1 to fix; 0 groups of criterion changes.']],
    ['review-changes', 1, [...FIX, 'Open points: 1 to fix; 0 groups of criterion changes.']],
    ['implement-changes', 2, [...FIX, 'Open points: 1 to fix; 0 groups of criterion changes.']],
    ['review-changes', 2, [NONE]]]);
  assert.deepEqual(steps.map((row) => [row.id, row.state]), [['fix:p1', 'failed'],
    ['fix:p1', 'done']]);
  // The run handled the note: feedback open prints no source, and the next entry into Build
  // runs no triage-review.
  assert.deepEqual(checks('feedback', 'open').lines.filter((line) => line.startsWith('{')), []);
  assert.ok(!runsOf(runStage(build, item, buildStub())).includes('triage-review 1'));
});

test('stage-runner: the rules that Build does not reach, and the keys that it cannot run', () => {
  const stage = (sequence, more = {}) => ({ name: 'S', sequence, gate: { kind: 'person' },
    ...more });
  const ring = { loop: { rounds: 2, body: [{ workflow: 'a' }, { workflow: 'b' }] } };
  const stub = (verdicts) => (workflow) => ({ verdict: verdicts[workflow] ?? null });
  // escalate in a loop escalates; no verdict outside a loop stops the run.
  const loopEscalates = runStage(stage([ring]), workItem(), stub({ a: 'escalate' }));
  assert.deepEqual([runsOf(loopEscalates), loopEscalates.cause], [['a 1'], 'escalate']);
  const stopped = runStage(stage([{ workflow: 'a' }]), workItem(), stub({}));
  assert.deepEqual([stopped.end, stopped.cause], ['escalated', 'run_stopped']);
  // A person's gate waits; a missing output of a stage with no loop fails its check.
  assert.equal(runStage(stage([{ workflow: 'a' }]), workItem(), stub({ a: 'passed' })).end,
    'at_gate');
  const unchecked = runStage(stage([{ workflow: 'a' }], {
    outputs: [{ type: 'spec', required: true }] }), workItem(), stub({ a: 'passed' }));
  assert.deepEqual([unchecked.cause, unchecked.gaps], ['check_failed', ['spec']]);
  // A loop whose every entry is passed over is passed over; {input: T} needs a non-empty file.
  const over = { loop: { rounds: 2, body: [{ workflow: 'a', when: { input: 'spec' } }] } };
  const passedOver = runStage(stage([over]), workItem({ spec: 0 }), stub({}));
  assert.deepEqual([runsOf(passedOver), passedOver.end], [[], 'at_gate']);
  assert.deepEqual(runsOf(runStage(stage([over]), workItem({ spec: 5 }), stub({ a: 'passed' }))),
    ['a 1']);
  // A missing required output starts the last loop that runs again, not a passed-over one.
  const report = { outputs: [{ type: 'build-report', required: true }] };
  const first = { loop: { rounds: 2, body: [{ workflow: 'a' }] } };
  const again = runStage(stage([first, over], report), workItem(), stub({ a: 'passed' }));
  assert.deepEqual([runsOf(again), again.cause], [['a 1', 'a 2'], 'round_limit']);
  // {input: T, changed: true} starts an entry with no passed run, and then only after a new
  // version of T.
  const onChange = stage([{ workflow: 'a', when: { input: 'spec', changed: true } },
    { workflow: 'b' }]);
  const specced = workItem({ spec: 1 });
  const passed = stub({ a: 'passed', b: 'passed' });
  assert.deepEqual(runsOf(runStage(onChange, specced, passed)), ['a', 'b']);
  assert.deepEqual(runsOf(runStage(onChange, specced, passed)), ['b']);
  store(specced, 'spec');
  assert.deepEqual(runsOf(runStage(onChange, specced, passed)), ['a', 'b']);
  assert.deepEqual(runsOf(runStage(onChange, workItem(), passed)), ['b']);
  // A required output counts when the stage made a version of it on the work item, also in
  // an earlier entry into the stage; a version of another stage does not count.
  const outputs = { outputs: [{ type: 'spec', required: true }] };
  for (const [from, end] of [['st_0000000001', 'at_gate'], [null, 'escalated']]) {
    const item = workItem();
    store(item, 'spec', 1, from);
    const result = runStage(stage([{ workflow: 'a' }], { id: 'st_0000000001', ...outputs }),
      item, stub({ a: 'passed' }));
    assert.equal(result.end, end, `a version made in ${from}`);
  }
  // A line that the process cannot place stops the read, with its line number.
  const yaml = fs.readFileSync(PROCESS, 'utf8');
  const at = yaml.split('\n').indexOf('      name: Verify');
  const shifted = yaml.replace('\n      name: Verify\n', '\n       name: Verify\n');
  assert.throws(() => stageOf('Build', shifted),
    new RegExp(`^Error: Indent line ${at + 1} of process\\.yaml as its block:  {7}name: Verify$`));
  // A key or a condition that the file does not run throws.
  assert.throws(() => runStage(stage([{ workflow: 'a', first_attempt: true }]), workItem(),
    stub({})), /^Error: Add first_attempt of the entry at 0 to scripts\/stage-runner\.cjs\.$/);
  assert.throws(() => runStage(stage([{ workflow: 'a', when: { feedback: 'old' } }]),
    workItem(), stub({})), /^Error: Add the condition \{"feedback":"old"\} to /);
  // An item with both when and unless throws, as the save of such a process fails in Qory
  // Apiary: a workflow entry, an entry of a loop, a loop, an input and an output.
  const both = { when: { feedback: 'new' }, unless: { track: 'fast-track' } };
  const each = { when: { input: 'spec' }, unless: { track: 'fast-track' } };
  for (const [what, made] of [
    ['a workflow entry', stage([{ workflow: 'a', ...both }])],
    ['an entry of a loop', stage([{ loop: { rounds: 1, body: [{ workflow: 'a', ...both }] } }])],
    ['a loop', stage([{ loop: { rounds: 1, body: [{ workflow: 'a' }] }, ...each }])],
    ['an input', stage([], { inputs: [{ type: 'spec', required: true, ...each }] })],
    ['an output', stage([], { outputs: [{ type: 'spec', required: true, ...each }] })]]) {
    assert.throws(() => runStage(made, workItem(), stub({ a: 'passed' })),
      /^Error: Give the item one condition, when or unless\.\nQory Apiary saves no process /,
      what);
  }
  // {feedback: new} is a condition of a workflow entry alone: on a loop, an input or an
  // output it throws, in when and in unless, as the save of such a process fails.
  const fresh = { feedback: 'new' };
  for (const key of ['when', 'unless']) {
    for (const [what, made] of [
      ['a loop', stage([{ loop: { rounds: 1, body: [{ workflow: 'a' }] }, [key]: fresh }])],
      ['an input', stage([], { inputs: [{ type: 'spec', required: true, [key]: fresh }] })],
      ['an output', stage([], { outputs: [{ type: 'spec', required: true, [key]: fresh }] })]]) {
      assert.throws(() => runStage(made, workItem(), stub({ a: 'passed' })),
        /^Error: Move \{feedback: new\} to a workflow entry\.\nQory Apiary saves no process /,
        `${what}, ${key}`);
    }
  }
  const entered = stage([{ workflow: 'a', unless: fresh }, { workflow: 'b' }]);
  assert.deepEqual(runsOf(runStage(entered, workItem(), stub({ a: 'passed', b: 'passed' }))),
    ['a', 'b']);
  assert.throws(() => stageOf('Deploy'), /^Error: Add the stage Deploy to process\.yaml\.$/);
  // Request changes at a gate with no return key runs the stage's first loop again, which the
  // stub does not run.
  assert.throws(() => requestChanges(stageOf('Build')),
    /^Error: Add Request changes at the gate of Build to scripts\/stage-runner\.cjs\.$/);
  // A return key to a stage that is not earlier is no return: the sequence goes on.
  const later = stage([{ workflow: 'a', return: { stage: 'st_k9kpv17xmy' } }],
    { id: stageOf('Build').id });
  assert.equal(runStage(later, workItem(), stub({ a: 'changes-requested' })).end, 'at_gate');
});

test('pull-request: every member that qory fills is marked, and no other member is', () => {
  const { properties } = schema.load('pull-request').schema;
  const marks = Object.fromEntries(Object.entries(properties)
    .filter(([, member]) => member['x-qory-fill']).map(([name, member]) =>
      [name, member['x-qory-fill']]));
  assert.deepEqual(marks, { commits: 'pushed-commits', head: 'pushed-head', base: 'pushed-base',
    branch: 'pushed-branch', base_branch: 'pushed-base-branch',
    earlier_commits: 'pushed-commits-left-out' });
});

// ---- build-plan ---------------------------------------------------------------------------

const planFile = (md) => ['build-plan.md', md];

test('build-plan: the plan passes check and push', () => {
  passes(push(fixture(), 'build-plan', planFile(PLAN)), 'build-plan');
  const result = check(fixture(), 'build-plan', planFile(PLAN));
  passes(result, 'build-plan');
  assert.match(result.lines.at(-1), /; 3 deliverables; 0 findings\.$/);
});

// planned returns a fixture with PLAN as build-plan version 1, and a ledger in which done, the
// ids of deliverables, are built.
function planned(done = []) {
  const root = fixture();
  version(root, 'build-plan', 'main', 1, 'build-plan.md', PLAN);
  listed(root, 'build-plan', 1, 'av_bp1');
  if (done.length) {
    version(root, 'build-ledger', 'main', 1, 'build-ledger.json',
      { steps: done.map((id) => ledgerRow(`deliverable:${id}`, 1)), escalations: [] });
    listed(root, 'build-ledger', 1, 'av_bl1');
  }
  return root;
}

// inputsOf returns the path of an inputs.json whose qory.workflow is workflow, with no
// qory.workflow for null, or with workflow as the whole file for a string.
function inputsOf(workflow) {
  const file = path.join(tmp, `inputs-${++folders}`, 'inputs.json');
  fs.mkdirSync(path.dirname(file));
  fs.writeFileSync(file, typeof workflow === 'string' && workflow.startsWith('{') ? workflow
    : JSON.stringify({ qory: workflow === null ? {} : { workflow } }));
  return file;
}

const CHANGER = { name: 'implement-changes', judges: false };

// planPush runs the push check of build-plan on md, as qory runs it for a session whose
// inputs.json has qory.workflow, that of implement-changes by default.
function planPush(root, md, workflow = CHANGER) {
  const folder = path.join(tmp, `files-${++folders}`);
  fs.mkdirSync(folder);
  write(folder, 'build-plan.md', md);
  return call({ cwd: pushStore(root, 'build-plan'), artifacts: [] },
    ['push', 'build-plan', '--inputs', inputsOf(workflow), path.join(folder, 'build-plan.md')]);
}

// planCheck runs check build-plan --inputs on md in the artifact folder root, as a session runs
// it.
function planCheck(root, md, workflow = CHANGER) {
  write(root, 'build-plan.md', md);
  return call({ cwd: tmp, artifacts: [root] }, ['check', 'build-plan', '--inputs',
    inputsOf(workflow), path.join(root, 'build-plan.md')]);
}

const D2 = '| d-2 | Send a corrected reply to each customer. | ' +
  `${CR4} | \`jobs/corrected-reply.ts\` | \`tests/corrected-reply.test.ts\` |`;
const D3 = `| d-3 | Add the closed day to the saved reply. | ${CR3} | \`replies/delayed-order.md\` | ` +
  'scenario-2 |';
const D4 = `| d-4 | Add the labels of the reply. | ${CR4} | \`jobs/labels.ts\` | n/a |`;
const KEEP_ROW = 'Keep the Id, Change, Criteria and Check of d-2, and each path of its Files.';
const KEEP_COMMANDS = /^Keep the section Commands of build-plan\.md as version 1 has it\.$/;
const WIDER = PLAN.replace(D2, D2.replace('`jobs/corrected-reply.ts`',
  '`jobs/corrected-reply.ts`, `jobs/labels.ts`')).replace(D3, `${D3}\n${D4}`);
const COMMANDS = PLAN.replace('| full | `npm test` |', '| full | `npm run test` |');

test('build-plan: a plan of implement-changes may add paths and rows, and keeps the rest',
  () => {
  const root = planned(['d-1']);
  assert.ok(PLAN.includes(D2) && PLAN.includes(D3) && COMMANDS !== PLAN);
  // A path in the Files of a row that is not built, and a row after the last.
  passes(planPush(root, WIDER), 'build-plan');
  fails(planPush(root, COMMANDS), KEEP_COMMANDS);
  fails(planPush(root, PLAN.replace('http://localhost:3000/', 'http://localhost:4000/')),
    /^Keep the line App address of build-plan\.md as version 1 has it\.$/);
  fails(planPush(root, PLAN.replace('Send a corrected reply', 'Send a new reply')),
    new RegExp(`^${KEEP_ROW}$`));
  fails(planPush(root, PLAN.replace('`jobs/corrected-reply.ts`', '`jobs/other.ts`')),
    new RegExp(`^${KEEP_ROW}$`));
  // A row that leaves, or that moves after a new row.
  fails(planPush(root, PLAN.replace(`${D2}\n`, '')), new RegExp(`^${KEEP_ROW}$`));
  fails(planPush(root, PLAN.replace(D2, `${D4}\n${D2}`)), new RegExp(`^${KEEP_ROW}$`));
  // A row that the ledger lists as built keeps each cell, also its Files.
  const builtWider = PLAN.replace('`replies/delayed-order.md`',
    '`replies/delayed-order.md`, `replies/labels.md`');
  fails(planPush(root, builtWider),
    /^Keep row d-1 as version 1 has it: the ledger lists it as built\.$/);
  passes(planPush(planned(), builtWider), 'build-plan');
  // A second push of the session is compared with the version that the first one stored.
  version(root, 'build-plan', 'main', 2, 'build-plan.md', WIDER);
  listed(root, 'build-plan', 2, 'av_bp2');
  passes(planPush(root, WIDER), 'build-plan');
  fails(planPush(root, PLAN), /^Keep the Id, Change, Criteria and Check of d-2, and each path/);
  // check build-plan --inputs in the session compares as the push check does.
  fails(planCheck(planned(), COMMANDS), KEEP_COMMANDS);
  passes(planCheck(planned(), WIDER), 'build-plan');
});

test('build-plan: only a plan of implement-changes keeps the version before it, of main', () => {
  const root = planned();
  passes(planPush(root, COMMANDS, { name: 'plan-the-build', judges: true }), 'build-plan');
  passes(planCheck(planned(), COMMANDS, { name: 'plan-the-build', judges: true }),
    'build-plan');
  // Without --inputs, outside a run, and in a session with no qory.workflow, nothing compares.
  passes(push(root, 'build-plan', planFile(COMMANDS)), 'build-plan');
  passes(planCheck(planned(), COMMANDS, null), 'build-plan');
  // Inputs of a session that cannot be read, or whose qory.workflow is no map, fail.
  const INPUTS_FIX = 'Give --inputs the inputs\\.json that qory wrote for the run\\.';
  fails(planCheck(planned(), PLAN, 'run'), new RegExp(`^${INPUTS_FIX} qory\\.workflow in ` +
    'inputs\\.json is a string, not a map\\.$'));
  fails(planCheck(planned(), PLAN, '{"qory":'), new RegExp(`^${INPUTS_FIX} .*is no valid JSON`));
  // The check gets no name: a plan pushed as another name is compared with main.
  version(root, 'build-plan', 'other', 1, 'build-plan.md', COMMANDS);
  indexed(root, (index) => index.artifacts.push({ type: 'build-plan', name: 'other',
    approved_version: null, newest_version: 1, versions: [{ id: 'av_other1', number: 1,
      writer: { kind: 'run', run_id: 'run_7c3k1' }, at: T, files: [] }] }));
  fails(planPush(root, COMMANDS), KEEP_COMMANDS);
  // After a withdrawal of main, the compare reads the version before it.
  listed(root, 'build-plan', 2, 'av_bp2', { withdrawn: true });
  fails(planPush(root, COMMANDS), KEEP_COMMANDS);
  // With no version of main that is no withdrawal, the plan is a first plan.
  const first = fixture();
  listed(first, 'build-plan', 1, 'av_bp1', { withdrawn: true });
  fails(planPush(first, PLAN), new RegExp('^Leave the first build plan to plan-the-build\\. ' +
    'implement-changes only adds to a build plan, and no version of the build plan exists\\.$'));
  fails(planPush(fixture(), PLAN), /^Leave the first build plan to plan-the-build\./);
});

test('build-plan: a row that differs from the row of its id in the newest version has a new id',
  () => {
  const PLANNER = { name: 'plan-the-build', judges: true };
  const line = (differ) => 'Give d-2 of build-plan.md a new id above d-3: it differs from ' +
    'version 1.\nBuild builds each id once, so it would not build the changed row. Its ' +
    `${differ}.`;
  const reply = PLAN.replace('Send a corrected reply', 'Send a new reply');
  const both = reply.replace('`jobs/corrected-reply.ts` |', '`jobs/new-reply.ts` |');
  for (const [md, differ] of [[reply, 'Change differs'], [both, 'Change and Files differ'],
    [PLAN.replace('`tests/corrected-reply.test.ts` |', '`tests/reply.test.ts` |'),
      'Check differs']]) {
    exactly(planPush(planned(), md, PLANNER), line(differ));
    exactly(planCheck(planned(), md, PLANNER), line(differ));
    exactly(push(planned(), 'build-plan', planFile(md)), line(differ));
  }
  // A new id, a row that keeps its cells, and space at the end of a cell pass.
  passes(planPush(planned(), reply.replace('| d-2 |', '| d-4 |'), PLANNER), 'build-plan');
  passes(planPush(planned(), PLAN.replace('| d-2 | Send', '| d-2 |  Send'), PLANNER),
    'build-plan');
  // With no version of the build plan, no row has an earlier form.
  passes(push(fixture(), 'build-plan', planFile(reply)), 'build-plan');
});

test('build-plan: a Change is one sentence with no id and no path', () => {
  const change = (text) => PLAN.replace('Change the hours in the saved reply.', text);
  const words = '\nA member reads the Change: say in words what changes, and write "new ' +
    'file" for a file that the change creates.';
  for (const [text, finding] of [
    ['Change the hours. State the day.', 'Write the Change of d-1 in build-plan.md as one ' +
      'sentence: it has 2.'],
    ['Change the hours for AC-1.', `Remove the id AC-1 from the Change of d-1 in build-plan.md.${
      words}`],
    ['Change the hours in `replies/delayed-order.md`.', 'Remove the path ' +
      `"replies/delayed-order.md" from the Change of d-1 in build-plan.md.${words}`],
    ['Change the hours in delayed-order.md.', 'Remove the path "delayed-order.md" from the ' +
      `Change of d-1 in build-plan.md.${words}`],
  ]) {
    exactly(push(fixture(), 'build-plan', planFile(change(text))), finding);
  }
  // An abbreviation ends no sentence, and a word that is no path of the plan is plain text.
  passes(push(fixture(), 'build-plan', planFile(change('Change the hours, e.g. the weekend ' +
    'hours, in the saved reply of replies.'))), 'build-plan');
  // A full stop in a text in double quotes, and etc. before a word that is not capitalized,
  // end no sentence; etc. before a capital letter does. A word with a / and no extension is
  // plain text.
  for (const text of ['Answer "Go." in the saved reply.', 'Change the hours, the days, etc. ' +
    'in the saved reply.', 'Change the hours in \u201cthe reply. Today.\u201d now.',
  'Change the hours and/or the days in the saved reply.']) {
    passes(push(fixture(), 'build-plan', planFile(change(text))), 'build-plan');
  }
  // So do a time of day, vs. and approx. before a word that is not capitalized, and a full
  // stop in a text in single quotes.
  for (const text of ['Show the hours from 8 a.m. to 8 p.m. in the saved reply.',
    'Show the weekend hours vs. the weekday hours in the saved reply.',
    'Show approx. two hours as the wait in the saved reply.',
    "Answer 'Go.' in the saved reply.", 'Answer \u2018Go. Now.\u2019 in the saved reply.']) {
    passes(push(fixture(), 'build-plan', planFile(change(text))), 'build-plan');
  }
  exactly(push(fixture(), 'build-plan', planFile(change('Change the hours, the days, etc. ' +
    'The reply follows.'))), 'Write the Change of d-1 in build-plan.md as one sentence: it has 2.');
  // An apostrophe opens no text in quotes, and a time of day before a capital letter ends
  // its sentence.
  for (const text of ["Change the member's reply. Keep the reply's hours.",
    "Change the members' reply. Keep the users' hours.",
    "Change the 'reply. Keep the member's hours.",
    'Show the hours until 8 p.m. The reply follows.']) {
    exactly(push(fixture(), 'build-plan', planFile(change(text))), 'Write the Change of d-1 in ' +
      'build-plan.md as one sentence: it has 2.');
  }
  // A path with a line number or 's after it, and a path with a / and an extension that no
  // Files cell has, are paths too.
  for (const [text, named] of [['Change the hours at delayed-order.md:4.', 'delayed-order.md'],
    ["Change delayed-order.md's hours.", 'delayed-order.md'],
    ['Change the hours as in `docs/hours.md`.', 'docs/hours.md']]) {
    exactly(push(fixture(), 'build-plan', planFile(change(text))), `Remove the path "${named}" ` +
      `from the Change of d-1 in build-plan.md.${words}`);
  }
  // A long path keeps the first line within 100 characters, with the whole path after it.
  const long = `docs/${'a'.repeat(40)}/hours.md`;
  const cut = push(fixture(), 'build-plan', planFile(change(`Change the hours as in ${long}.`)));
  assert.ok(cut.lines[0].length <= 100, cut.lines[0]);
  fails(cut, new RegExp(`The whole value is "${long}"\\.$`));
  // A row that keeps its id and its cells from the newest version gets no such finding, as a
  // change to it needs a new id; implement-changes may add a path to it.
  const kept = change('Change the hours for AC-1.');
  const root = planned();
  version(root, 'build-plan', 'main', 2, 'build-plan.md', kept);
  listed(root, 'build-plan', 2, 'av_bp2');
  passes(push(root, 'build-plan', planFile(kept)), 'build-plan');
  passes(planPush(root, kept.replace('`jobs/corrected-reply.ts` |',
    '`jobs/corrected-reply.ts`, `jobs/labels.ts` |')), 'build-plan');
  exactly(push(root, 'build-plan', planFile(kept.replace('| d-1 |', '| d-4 |'))),
    `Remove the id AC-1 from the Change of d-4 in build-plan.md.${words}`);
});

test('build-plan: the Summary has 1 to 3 sentences, with no count of the App address', () => {
  const summary = (text) => PLAN.replace('The new support hours go into the saved reply in ' +
    'three deliverables.', text);
  passes(push(fixture(), 'build-plan', planFile(summary('One. Two. Three.'))), 'build-plan');
  exactly(push(fixture(), 'build-plan', planFile(summary('One. Two. Three. Four.'))),
    'Write ## Summary of build-plan.md in 1 to 3 sentences: it has 4.\nThe line App address ' +
    'does not count.');
  exactly(push(fixture(), 'build-plan', planFile(summary(''))),
    'Write ## Summary of build-plan.md in 1 to 3 sentences: it has 0.\nThe line App address ' +
    'does not count.');
});

test('build-plan: its three sections in order', () => {
  const md = PLAN.replace('## Commands', '## Steps');
  fails(push(fixture(), 'build-plan', planFile(md)),
    /^Give build-plan.md the sections ## Summary, ## Deliverables, ## Commands, in this order\. It has .*## Steps\.$/);
});

test('build-plan: at most 7 deliverables, each with a different id d-<N>', () => {
  const rows = Array.from({ length: 8 }, (_, place) =>
    `| d-${place + 1} | Change part ${place + 1}. | ${ALL} | \`a.ts\` | \`tests/a.test.ts\` |`);
  const md = PLAN.replace(/\| d-1 .*\n\| d-2 .*\n\| d-3 .*\n/, `${rows.join('\n')}\n`);
  fails(push(fixture(), 'build-plan', planFile(md)),
    new RegExp('^Plan at most 7 separate changes, or ask a member whether to build all 8: ' +
      "the plan has 8, and no member's answer allows more than 7\\. "));
  fails(push(fixture(), 'build-plan', planFile(PLAN.replace('| d-2 |', '| d-1 |'))),
    /^Give each deliverable of build-plan.md a different id\. d-1 is there twice\.$/);
  fails(push(fixture(), 'build-plan', planFile(PLAN.replace('| d-2 |', '| 2 |'))),
    /^Write the id of deliverable 2 in build-plan.md as d-<N>\. The id is "2"\.$/);
});

test('build-plan: each criterion is one of the approved criteria, and each is in a row', () => {
  fails(push(fixture(), 'build-plan', planFile(PLAN.replace(CR3, 'AC-9, "A closed day"'))),
    /^Remove "AC-9" from d-3 of build-plan.md\. The acceptance criteria have no such criterion/);
  fails(push(fixture(), 'build-plan', planFile(PLAN.replace(`${D3}\n`, ''))),
    /^Add AC-3 to the Criteria of a deliverable of build-plan.md\. No row lists AC-3\.$/);
  // The id matches in any case.
  passes(push(fixture(), 'build-plan', planFile(PLAN.replace('AC-1, "', 'ac-1, "'))), 'build-plan');
});

// FORM is the fixed part of the finding of a Criteria cell with an id that has no text in
// quotes, from the form to the cell.
const FORM = 'as AC-<N>, "<first sentence>".\nPut "; " between two criteria. The cell has ';

// quoteLine is the line of a text in quotes beside the id of criterion in where, which differs
// from the words of the criterion.
const quoteLine = (id, where, words) => `Quote ${id} in ${where} as its first sentence.\n` +
  `The first sentence of ${id} is "${words}".`;

test('build-plan: each criterion of a deliverable is its id and its text in quotes', () => {
  const line = (name, cell) => `Quote each criterion in ${name} of build-plan.md ${FORM}"${cell}".`;
  for (const mode of [push, check]) {
    passes(mode(fixture(), 'build-plan', planFile(PLAN)), 'build-plan');
    // Ids alone, and one id with no text in quotes.
    exactly(mode(fixture(), 'build-plan', planFile(PLAN.replace(`${CR1}; ${CR2}`,
      'ac-1, ac-2'))), line('d-1', 'ac-1, ac-2'));
    exactly(mode(fixture(), 'build-plan', planFile(PLAN.replace(CR3, 'AC-3'))), line('d-3', 'AC-3'));
  }
  // A row with an id of another form is named by its place, and the first line stays within
  // 100 characters.
  const result = push(fixture(), 'build-plan', planFile(PLAN.replace('| d-2 |', '| 2 |')
    .replace(CR4, 'AC-4')));
  fails(result, /^Write the id of deliverable 2 in build-plan\.md as d-<N>\. The id is "2"\.$/);
  const named = line('deliverable 2', 'AC-4');
  fails(result, new RegExp(`^${named.replace(/\n/g, ' ').replace(/[.*+?^${}()|[\]\\]/g,
    '\\$&')}$`));
  assert.ok(named.split('\n')[0].length <= 100, named);
  // A long cell keeps the finding within 196 characters.
  const long = push(fixture(), 'build-plan', planFile(PLAN.replace(CR3, `AC-3 ${'x'.repeat(300)}`)));
  assert.equal(long.status, 1, long.out);
  for (const finding of long.lines) assert.ok(finding.length <= 196, finding);
  // A value that is no id keeps its case in the finding, and has no text in quotes.
  const tbd = push(fixture(), 'build-plan', planFile(PLAN.replace(CR4, 'to be decided')));
  fails(tbd, /^Remove "to be decided" from d-2 of build-plan\.md\. The acceptance criteria have no such /);
  fails(tbd, /^Quote each criterion in d-2 of build-plan\.md as AC-<N>, /);
});

test('build-plan: the text in quotes is the first sentence of the criterion', () => {
  for (const mode of [push, check]) {
    exactly(mode(fixture(), 'build-plan', planFile(PLAN.replace(CR2,
      'AC-2, "The reply states the hours"'))), quoteLine('AC-2', 'd-1 of build-plan.md', AC2));
  }
  // Backticks and runs of spaces do not count, and the id matches in any case.
  passes(push(fixture(), 'build-plan', planFile(PLAN.replace(CR2,
    `ac-2, "${AC2.replace('every day', '`every  day`')}"`))), 'build-plan');
  // One full stop, question mark or exclamation mark at the end counts as no difference, and
  // a second one does.
  for (const end of ['.', '?', '!']) {
    passes(push(fixture(), 'build-plan', planFile(PLAN.replace(CR2, `AC-2, "${AC2}${end}"`))),
      'build-plan');
  }
  exactly(push(fixture(), 'build-plan', planFile(PLAN.replace(CR2, `AC-2, "${AC2}.."`))),
    quoteLine('AC-2', 'd-1 of build-plan.md', AC2));
  // The words of a criterion are its first sentence as the check of the criteria counts
  // sentences: after e.g. the sentence goes on.
  const eg = 'The saved reply for delayed orders lists the hours, e.g. Monday to Friday';
  const folder = fixture();
  const ac1 = (words) => recriteria(folder, 1, (list) => {
    criterionOf(list, 'ac-1').text = words;
  });
  ac1(`${eg}. It shows them in the reply.`);
  passes(push(folder, 'build-plan', planFile(PLAN.replace(CR1, `AC-1, "${eg}"`))), 'build-plan');
  exactly(push(folder, 'build-plan', planFile(PLAN.replace(CR1,
    'AC-1, "The saved reply for delayed orders lists the hours, e.g"'))),
  quoteLine('AC-1', 'd-1 of build-plan.md', eg));
  // A quote after the full stop stays in the words.
  const closed = 'The saved reply for delayed orders says "Closed"';
  ac1('The saved reply for delayed orders says "Closed." It shows them in the reply.');
  passes(push(folder, 'build-plan', planFile(PLAN.replace(CR1, `AC-1, "${closed}"`))),
    'build-plan');
  // The first line stays within 100 characters, and the line of the words within 200. Words
  // that do not fit give the line to copy them, which never ends with cut words.
  const start = quoteLine('AC-12', 'deliverable 7 of build-plan.md', '');
  assert.ok(start.split('\n')[0].length <= 100, start);
  const sized = (size) => {
    const words = `The saved reply ${'a'.repeat(size - 'The saved reply '.length)}`;
    ac1(`${words}.`);
    return words;
  };
  // 31 characters before the words and 2 after them: 167 characters of words fit.
  const fits = sized(167);
  exactly(push(folder, 'build-plan', planFile(PLAN.replace(CR1, 'AC-1, "The hours"'))),
    quoteLine('AC-1', 'd-1 of build-plan.md', fits));
  assert.equal(quoteLine('AC-1', 'd-1 of build-plan.md', fits).split('\n')[1].length, 200);
  sized(168);
  exactly(push(folder, 'build-plan', planFile(PLAN.replace(CR1, 'AC-1, "The hours"'))),
    'Quote AC-1 in d-1 of build-plan.md as its first sentence.\nCopy the first sentence from ' +
    'AC-1 in the criteria.');
});

test('build-plan, verification and walkthrough: a quote inside the words stays in them', () => {
  for (const sentence of ['"Export" saves a CSV file', 'The "Export" button saves a CSV file',
    'The reply says "Open every day"']) {
    for (const end of ['', '.']) {
      const quoted = `AC-2, "${sentence}${end}"`;
      passes(push(withAc2(sentence), 'build-plan', planFile(PLAN.replace(CR2, quoted))),
        'build-plan');
      passes(push(withAc2(sentence), 'verification', verificationFile(evidence(`${quoted}: met.`))),
        'verification');
      passes(push(withAc2(sentence, withList), 'walkthrough', walkthroughFile(WALKTHROUGH.replace(
        CR2, quoted))), 'walkthrough');
    }
    // Text after the closing quote of a cell or a heading is a difference.
    const extra = `AC-2, "${sentence}" and more"`;
    exactly(push(withAc2(sentence), 'build-plan', planFile(PLAN.replace(CR2, extra))),
      quoteLine('AC-2', 'd-1 of build-plan.md', sentence));
    // In an evidence, a quote ends after the words: words that go on are a difference.
    exactly(push(withAc2(sentence), 'verification', verificationFile(evidence(`AC-2, ` +
      `"${sentence} and more": met.`))), quoteLine('AC-2', EVIDENCE, sentence));
    exactly(push(withAc2(sentence, withList), 'walkthrough', walkthroughFile(WALKTHROUGH.replace(
      CR2, extra))), quoteLine('AC-2', 'the Criterion of row 2 of ## Criteria of walkthrough.md',
      sentence));
  }
});

test('build-plan: a criterion planned as Tests has the path of its check', () => {
  for (const cell of ['scenario-2', 'n/a', 'none', '../corrected-reply.test.ts', 'tests/']) {
    const md = PLAN.replace('`tests/corrected-reply.test.ts` |', `${cell} |`);
    fails(push(fixture(), 'build-plan', planFile(md)),
      /^Give a deliverable of AC-4 in build-plan.md the path of its acceptance check in Check/);
  }
});

test('build-plan: a criterion planned as Demo has the id of its scenario', () => {
  for (const cell of ['`x.ts`', 'n/a', 'scenario-0', 'Read the new hours']) {
    const md = PLAN.replace('| scenario-1 |', `| ${cell} |`)
      .replace('| scenario-2 |', `| ${cell} |`);
    const result = push(fixture(), 'build-plan', planFile(md));
    for (const id of ['AC-1', 'AC-2', 'AC-3']) {
      fails(result, new RegExp(`^Give a deliverable of ${id} in build-plan.md the id of its ` +
        'scenario in Check\\. The criterion is planned as Demo\\. An example of a scenario id ' +
        'is scenario-1\\.$'));
    }
  }
});

test('build-plan: in the session, the scenario of a row shows each of its criteria', () => {
  // AC-3 is planned as "Demo: Read the closed day", which scenario-2 shows. The push store has
  // no demo scenarios, so only the session's check reads them.
  const line = (name, id) => `Set the Check of ${name} in build-plan.md to scenario-2, which ` +
    `shows AC-3.\n${id} does not show AC-3. Plan the criteria of two scenarios in two rows.`;
  const other = PLAN.replace('| scenario-2 |', '| scenario-1 |');
  exactly(check(fixture(), 'build-plan', planFile(other)), line('d-3', 'scenario-1'));
  passes(push(fixture(), 'build-plan', planFile(other)), 'build-plan');
  // A row with criteria of two scenarios.
  const joined = PLAN.replace(`${CR1}; ${CR2} |`, `${CR1}; ${CR2}; ${CR3} |`)
    .replace(`${D3}\n`, '');
  exactly(check(fixture(), 'build-plan', planFile(joined)), line('d-1', 'scenario-1'));
  // With no demo scenarios, the check finds nothing.
  const bare = fixture();
  fs.rmSync(path.join(bare, 'demo-scenarios'), { recursive: true });
  passes(check(bare, 'build-plan', planFile(other)), 'build-plan');
  // stored returns a fixture whose newest demo scenarios have from replaced by to.
  const stored = (from, to) => {
    const root = fixture();
    const file = path.join(root, 'demo-scenarios', 'main', 'v1', 'demo-scenarios.md');
    const md = fs.readFileSync(file, 'utf8');
    assert.notEqual(md.replace(from, to), md, String(from));
    fs.writeFileSync(file, md.replace(from, to));
    return root;
  };
  // The scenario of a criterion lists it on Shows:, whatever its title, or else has the title
  // that the criterion plans.
  exactly(check(stored('### scenario-2: Read the closed day', '### scenario-2: Read the day'),
    'build-plan', planFile(other)), line('d-3', 'scenario-1'));
  exactly(check(stored('Shows: ac-3', 'Shows: ac-9'), 'build-plan', planFile(other)),
    line('d-3', 'scenario-1'));
  // A removed scenario shows no criterion: the check of the scenarios has that finding.
  const removed = stored(/### scenario-2: Read the closed day[^]*$/,
    '### scenario-2: Read the closed day\n\nRemoved, because the reply has no closed day.\n');
  passes(check(removed, 'build-plan', planFile(other)), 'build-plan');
  // A criterion planned as Tests has no scenario, also when one lists it on Shows:.
  const tests = check(stored('Shows: ac-3', 'Shows: ac-3, ac-4'), 'build-plan',
    planFile(PLAN.replace(`${CR2} |`, `${CR2}; ${CR4} |`)));
  assert.equal(tests.status, 1, tests.out);
  assert.doesNotMatch(tests.out, /Set the Check of/);
  // A row that the newest build plan has with the same cells is not checked again.
  const kept = fixture();
  version(kept, 'build-plan', 'main', 1, 'build-plan.md', other);
  listed(kept, 'build-plan', 1, 'av_bp1');
  passes(check(kept, 'build-plan', planFile(other)), 'build-plan');
});

test('build-plan: each kind of command once, its source, and serve for a Demo criterion', () => {
  fails(push(fixture(), 'build-plan', planFile(PLAN.replace('| lint |', '| style |'))),
    /^Set the kind "style" in ## Commands of build-plan.md to one of the 6 kinds\. The kinds are targeted, lint, types, build, full, serve\.$/);
  fails(push(fixture(), 'build-plan', planFile(PLAN.replace('| lint |', '| full |'))),
    /^Give the kind full one row in ## Commands of build-plan.md\.$/);
  fails(push(fixture(), 'build-plan', planFile(`${PLAN}| serve | \`npm start\` | none | none | none | found: \`package.json:7\` |\n`)),
    /^Give the kind serve one row in ## Commands of build-plan.md\.$/);
  fails(push(fixture(), 'build-plan', planFile(PLAN.replace('found: `package.json:12`', 'package.json'))),
    /^Write the Source of full in build-plan.md in one of its four forms\. The forms are "repository: <file>", "module: <name>", "found: <file>:<line>" and "plan: d-<N>"\. The Source is "package.json"\.$/);
  fails(push(fixture(), 'build-plan', planFile(PLAN.replace(/\| serve .*\n/, ''))),
    /^Add the kind serve to ## Commands of build-plan.md\. A criterion is planned as Demo\.$/);
  fails(push(fixture(), 'build-plan', planFile(PLAN.replace('The storefront has no linter.', ''))),
    /^Write in Source why lint has no command in build-plan.md\.$/);
});

test('build-plan: a deliverable lists criteria of one kind of check', () => {
  // AC-1 to AC-3 are planned as Demo, with two titles, and AC-4 as Tests: a row with both
  // kinds has no one Check.
  exactly(push(fixture(), 'build-plan', planFile(PLAN.replace(`${CR2} |`, `${CR2}; ${CR4} |`))),
    'Split d-1 of build-plan.md into one deliverable per check of its criteria.\nIts Check ' +
    'has one value, and it plans AC-1 as Demo and AC-4 as Tests.');
  passes(push(fixture(), 'build-plan', planFile(PLAN)), 'build-plan');
});

test('build-plan: a plan with a serve row has the address of the app in its Summary', () => {
  const ADDRESS = 'App address: `http://localhost:3000/`';
  for (const value of ['`https://shop.example.com:8443/sign-in`', '`http://[::1]:3000/`']) {
    passes(push(fixture(), 'build-plan', planFile(PLAN.replace(ADDRESS, `App address: ${value}`))),
      'build-plan');
  }
  fails(push(fixture(), 'build-plan', planFile(PLAN.replace(`${ADDRESS}\n`, ''))),
    /^Add the line "App address: <url>" to ## Summary of build-plan.md\. The preflight opens the app there\. Write an http address in backticks: `http:\/\/localhost:3000\/`\.$/);
  for (const value of ['localhost:3000', 'ftp://localhost/', '/sign-in', 'http://local host/',
    '']) {
    fails(push(fixture(), 'build-plan', planFile(PLAN.replace(ADDRESS, `App address: ${value}`))),
      new RegExp('^Set the App address in ## Summary of build-plan.md to an http or https ' +
        `URL\\. The value is "${value.replace(/[./]/g, '\\$&')}"\\.$`));
  }
  // A host other than letters, digits, . and -, starting and ending with a letter or digit
  // and with no empty part between dots, or an IPv6 address in brackets, is none: the
  // preflight gives the host to the browser in a list where ; and , separate entries.
  for (const value of ['http://127.0.0.1;example.com:3000/', 'http://localhost,example.com:3000/',
    'http://*.example.com:3000/', 'http://local%3Bhost:3000/', 'http://.example.test:3000/',
    'http://example.test.:3000/', 'http://a..b:3000/']) {
    fails(push(fixture(), 'build-plan', planFile(PLAN.replace(ADDRESS, `App address: ${value}`))),
      new RegExp('^Set the App address host in ## Summary of build-plan.md to letters, digits, ' +
        '\\. and -\\. The host starts and ends with a letter or digit and has no \\.\\., or is ' +
        `an IPv6 address in brackets\\. The value is "${value.replace(/[.*/]/g, '\\$&')}"\\.$`));
  }
  // A line in a code block is no address, and a plan with no serve row needs none.
  fails(push(fixture(), 'build-plan', planFile(PLAN.replace(ADDRESS, `\`\`\`\n${ADDRESS}\n\`\`\``))),
    /^Add the line "App address: <url>" to ## Summary of build-plan.md\./);
  const noServe = push(fixture(), 'build-plan', planFile(PLAN.replace(`${ADDRESS}\n`, '')
    .replace(/\| serve .*\n/, '')));
  assert.ok(!noServe.lines.some((line) => /App address/.test(line)), noServe.out);
  // A serve row with the command none starts no app, so it needs no address either.
  const SERVE_NONE = '| serve | none | none | none | none | The job has no screen. |\n';
  const noCommand = push(fixture(), 'build-plan', planFile(PLAN.replace(`${ADDRESS}\n`, '')
    .replace(/\| serve .*\n/, SERVE_NONE)));
  assert.ok(!noCommand.lines.some((line) => /App address/.test(line)), noCommand.out);
  // An address with no serve row that has a command is a finding.
  for (const run of [push, check]) {
    exactly(run(fixture(), 'build-plan', planFile(PLAN.replace(/\| serve .*\n/, SERVE_NONE))),
      'Remove the line App address from ## Summary of build-plan.md.\nNo serve row of ## ' +
      'Commands has a command, so the preflight opens no app.');
  }
});

test('build-plan: a targeted command has no #, ; or &&', () => {
  // The run adds the paths of the test files to the command.
  for (const [command, has] of [['npm test -- # all', '#'], ['npm run build; npm test --', ';'],
    ['npm ci && npm test --', '&&'], ['a; b && c # d', '; && #']]) {
    exactly(push(fixture(), 'build-plan', planFile(PLAN.replace('| targeted | `npm test --` |',
      `| targeted | \`${command}\` |`))), 'Remove #, ; and && from the targeted command in ' +
      'build-plan.md.\nThe run adds the paths of the test files to the command, and the ' +
      `command has ${has}.`);
  }
  // Another kind gets no paths.
  passes(push(fixture(), 'build-plan', planFile(PLAN.replace('| full | `npm test` |',
    '| full | `npm ci && npm test` |'))), 'build-plan');
});

test('build-plan: a row for each of targeted, lint, types, build and full', () => {
  for (const kind of ['targeted', 'lint', 'types', 'build', 'full']) {
    const md = PLAN.replace(new RegExp(`\\| ${kind} \\|.*\\n`), '');
    // A full row has no line on none: it gets a command, never a none.
    const none = kind === 'full' ? '' : ' With no command, write none in Command and the ' +
      'reason in Source.';
    const result = push(fixture(), 'build-plan', planFile(md));
    fails(result,
      new RegExp(`^Add the kind ${kind} to ## Commands of build-plan\\.md\\.${none.replace(/\./g, '\\.')}$`));
    // fails reads each line apart, so check that no line of the finding for full says none.
    if (kind === 'full') {
      assert.ok(![...result.lines, ...result.findings].some((line) => /write none/.test(line)),
        result.out);
    }
  }
});

// ---- The cells of ## Commands ---------------------------------------------------------------

const TARGETED = '| targeted | `npm test --` | `**` | `reports/junit.xml` | junit | repository: `qory.yaml` |';
// targetedRows returns PLAN with rows in place of its targeted row.
const targetedRows = (...rows) => {
  assert.ok(PLAN.includes(TARGETED));
  return PLAN.replace(TARGETED, rows.join('\n'));
};
const unit = (tests) => `| targeted | \`npm test --\` | ${tests} | \`reports/junit.xml\` | junit | repository: \`qory.yaml\` |`;
const e2e = (tests, command = 'npm run e2e {path}') => `| targeted | \`${command}\` | ${tests} | \`reports/e2e.xml\` | junit | found: \`package.json:9\` |`;

// softwareLibrary returns the library of core with the three libraries of
// running-a-software-workflow that read the commands of a plan.
function softwareLibrary() {
  const { LIBRARY } = require(path.join(MODULES,
    'core/skills/running-a-workflow/lib/registry.cjs'));
  const lib = { ...LIBRARY };
  for (const name of ['check-commands', 'build', 'plan']) {
    Object.assign(lib, require(path.join(MODULES,
      'software-factory/skills/running-a-software-workflow/lib', `${name}.cjs`))(lib));
  }
  return lib;
}

// The files of the Files cells of PLAN, which the check of a session finds in its checkout.
const PLAN_FILES = ['replies/delayed-order.md', 'jobs/corrected-reply.ts'];

// checkoutOf returns a new checkout whose index has each file of names, and of PLAN_FILES
// unless plain is set.
function checkoutOf(names, plain = false) {
  const { execFileSync } = require('node:child_process');
  const folder = path.join(tmp, `plan-checkout-${++folders}`);
  fs.mkdirSync(folder);
  execFileSync('git', ['init', '-q'], { cwd: folder });
  const all = plain ? names : [...new Set([...names, ...PLAN_FILES])];
  for (const name of all) {
    fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
    fs.writeFileSync(path.join(folder, name), '{}\n');
  }
  if (all.length) execFileSync('git', ['add', '--', ...all], { cwd: folder });
  return folder;
}

// checkIn runs the check form of the build plan md in the checkout cwd.
function checkIn(cwd, md) {
  const root = fixture();
  write(root, 'build-plan.md', md);
  return call({ cwd, artifacts: [root] }, ['check', 'build-plan',
    path.join(root, 'build-plan.md')]);
}

test('build-plan: a targeted row per test tool, and no tracked file of two rows', () => {
  // Catches: the stop of one targeted row, which the lock, lock --verify, run locked and
  // changes no longer need: each check runs with the command of the row of its path. Two
  // rows with commands, a row with {path} and a row with {folder} pass the session's check
  // and the push.
  const two = targetedRows(unit('`**/*.test.ts`, `**/*.test.tsx`'),
    e2e('`e2e/**`', 'npm run e2e'));
  const held = targetedRows(e2e('`e2e/**`'));
  const folder = targetedRows(e2e('`e2e/**`', 'go test ./{folder}/...'));
  for (const run of [push, check]) {
    for (const md of [two, held, folder]) passes(run(fixture(), 'build-plan', planFile(md)),
      'build-plan');
  }
  // A second row with no command, and ${path} of a shell, are no finding.
  passes(push(fixture(), 'build-plan', planFile(targetedRows(
    '| targeted | none | none | none | none | The tool runs no folder. |',
    e2e('`e2e/**`', 'OUT=${path} npm run e2e')))), 'build-plan');
  // In a checkout, a tracked file that the Test files of both rows match is a finding too,
  // with the rows as the table numbers them.
  const shared = checkIn(checkoutOf(['src/a.test.ts', 'e2e/orders.test.ts']), two);
  fails(shared, new RegExp('^Change the Test files of the targeted rows in build-plan\\.md ' +
    'so that no file matches two rows\\.$'));
  fails(shared, /^ {2}e2e\/orders\.test\.ts matches the Test files of rows 1 and 2\.$/);
  // With no such file, and in a push check, which has no checkout, it is none.
  passes(checkIn(checkoutOf(['src/a.test.ts', 'e2e/orders.spec.ts']), two), 'build-plan');
  passes(push(fixture(), 'build-plan', planFile(two)), 'build-plan');
  // Another kind keeps one row.
  fails(push(fixture(), 'build-plan', planFile(PLAN.replace('| serve |',
    '| types | none | none | none | none | No types. |\n| serve |'))),
  /^Give the kind types one row in ## Commands of build-plan.md\.$/);
});

test('build-plan: a file of Files that does not exist needs "new file" in its Change', () => {
  // In the session's checkout, a file that is not there and a Change with no "new file" is a
  // finding; the words in the Change, a new folder and the Check path are none.
  const missing = checkIn(checkoutOf(['replies/delayed-order.md'], true), PLAN);
  exactly(missing, 'Write "new file" in the Change of d-2 of build-plan.md, or fix its Files.\n' +
    '"jobs/corrected-reply.ts" of its Files does not exist in the checkout, and the Change has ' +
    'no words "new file".');
  passes(checkIn(checkoutOf(['replies/delayed-order.md'], true), PLAN.replace(
    'to each customer.', 'to each customer, in a new file.')), 'build-plan');
  const wider = PLAN.replace('`jobs/corrected-reply.ts` |',
    '`jobs/corrected-reply.ts`, `tests/support/`, `tests/corrected-reply.test.ts` |');
  passes(checkIn(checkoutOf([]), wider), 'build-plan');
  // Two missing files of one row give one finding.
  fails(checkIn(checkoutOf([], true), PLAN.replace('`replies/delayed-order.md` |',
    '`replies/delayed-order.md`, `replies/labels.md` |')),
  /^ {2}"replies\/delayed-order\.md" and 1 other file of its Files do not exist in the checkout/);
  // A file that an earlier row creates needs no words in a later row. Each "new file" creates
  // one file of its row, so a second missing file, such as a typo, is a finding; "new files"
  // creates any number.
  const plain = checkoutOf(['replies/delayed-order.md'], true);
  const earlier = PLAN.replace(`Change the hours in the saved reply. | ${CR1}; ${CR2} | ` +
    '`replies/delayed-order.md` |', 'Change the hours in the saved reply, and add a new file. | ' +
    `${CR1}; ${CR2} | \`replies/delayed-order.md\`, \`jobs/corrected-reply.ts\` |`);
  assert.notEqual(earlier, PLAN);
  passes(checkIn(plain, earlier), 'build-plan');
  const typo = PLAN.replace('to each customer.', 'to each customer, in a new file.')
    .replace('`jobs/corrected-reply.ts` |', '`jobs/corrected-reply.ts`, `replies/delayed-ordr.md` |');
  exactly(checkIn(plain, typo), 'Write "new files" in the Change of d-2 of build-plan.md, or fix ' +
    'its Files.\n"jobs/corrected-reply.ts" and 1 other file of its Files do not exist in the ' +
    'checkout, and the Change has the words "new file" once.');
  passes(checkIn(plain, typo.replace('in a new file.', 'in new files.')), 'build-plan');
  // A file of a further repository counts by its path in that repository, and with further
  // repositories but no list of them, nothing is checked.
  const further = checkoutOf(['replies/delayed-order.md'], true);
  fs.mkdirSync(path.join(further, '.qory/repositories/acme/jobs/jobs'), { recursive: true });
  fs.writeFileSync(path.join(further, '.qory/repositories/acme/jobs/jobs/corrected-reply.ts'),
    '');
  const listed = (env) => {
    const root = fixture();
    write(root, 'build-plan.md', PLAN);
    return call({ cwd: further, artifacts: [root], env }, ['check', 'build-plan',
      path.join(root, 'build-plan.md')]);
  };
  passes(listed({ ...process.env, QORY_RUN_REPOSITORIES: 'acme/shop,acme/jobs' }), 'build-plan');
  passes(listed({ ...process.env, QORY_RUN_REPOSITORIES: '' }), 'build-plan');
  fails(listed({ ...process.env, QORY_RUN_REPOSITORIES: 'acme/shop,acme/other' }),
    /^Write "new file" in the Change of d-2 of build-plan\.md/);
  // A push check, and a check outside a checkout, read no working folder.
  passes(push(fixture(), 'build-plan', planFile(PLAN)), 'build-plan');
  passes(check(fixture(), 'build-plan', planFile(PLAN)), 'build-plan');
});

// The commands verb prints a targeted line for each module whose test files a checkout has
// apart. The planner copies each line into ## Commands with module: <name> as Source.
test('build-plan: the targeted lines of the vitest and playwright modules pass the check', () => {
  // A harness home with the modules vitest and playwright of this tree, as qory links them.
  const home = path.join(tmp, `module-home-${++folders}`);
  fs.mkdirSync(path.join(home, 'modules'), { recursive: true });
  for (const name of ['core', 'software-factory', 'vitest', 'playwright']) {
    fs.symlinkSync(folderOf(name), path.join(home, 'modules', name));
  }
  const plugin = path.join(home, 'modules', 'core');
  const asRow = (line) => {
    const [kind, command, tests, result, format, source] = line.split(' | ');
    return `| ${kind} | \`${command}\` | ${tests} | \`${result}\` | ${format} | ${source} |`;
  };
  const targeted = (cwd, name) => {
    const verb = call({ cwd, artifacts: [], plugin }, ['commands']);
    const line = verb.lines.find((one) => one.startsWith('targeted |') &&
      one.endsWith(`| module: ${name}`));
    assert.ok(line, `${name}: ${verb.out}`);
    return asRow(line);
  };
  const checked = (cwd, md) => {
    const root = fixture();
    write(root, 'build-plan.md', md);
    return call({ cwd, artifacts: [root], plugin }, ['check', 'build-plan',
      path.join(root, 'build-plan.md')]);
  };
  // Vitest and Playwright in one checkout: one row each.
  const both = checkoutOf(['pnpm-lock.yaml', 'tests/corrected-reply.test.ts',
    'e2e/orders.spec.ts']);
  passes(checked(both, targetedRows(targeted(both, 'vitest'), targeted(both, 'playwright'))),
    'build-plan');
  // Playwright alone: its row with {path}, and the check of d-2 a spec.
  const alone = checkoutOf(['pnpm-lock.yaml', 'e2e/corrected-reply.spec.ts']);
  passes(checked(alone, targetedRows(targeted(alone, 'playwright')).replace(
    '`tests/corrected-reply.test.ts`', '`e2e/corrected-reply.spec.ts`')), 'build-plan');
});

test('build-plan: the Test files of a row are globs in backticks, or none', () => {
  const line = (value) => 'Write the Test files of targeted in build-plan.md as globs in ' +
    `backticks, such as \`**/*.test.ts\`.\nThe cell is ${value}.`;
  // A glob follows the rule of tests in the schema of check-commands.json: one space, a
  // space at an end and 201 characters are no glob, and 51 globs are too many.
  const long = `\`${'a'.repeat(201)}\``;
  const many = Array.from({ length: 51 }, (_, at) => `\`t${at}/**\``).join(', ');
  for (const [cell, value] of [['none', 'none'], ['`none`', '`none`'], ['', 'empty'],
    ['**/*.test.ts', '**/*.test.ts'], ['`a` and `b`', '`a` and `b`'], ['` `', '` `'],
    ['`a/** `', '`a/** `']]) {
    exactly(push(fixture(), 'build-plan', planFile(targetedRows(unit(cell)))), line(value));
  }
  for (const cell of [long, many]) {
    fails(push(fixture(), 'build-plan', planFile(targetedRows(unit(cell)))),
      /^Write the Test files of targeted in build-plan\.md as globs in backticks, such as /);
  }
  passes(push(fixture(), 'build-plan', planFile(targetedRows(unit(`\`${'a'.repeat(200)}\``)))),
    'build-plan');
  for (const cell of ['`**/*.test.ts`', '`a/**`, `b/**`', '`a/**` `b/**`']) {
    passes(push(fixture(), 'build-plan', planFile(targetedRows(unit(cell)))), 'build-plan');
  }
  // full may have Test files, and has none in PLAN.
  const full = (cell) => PLAN.replace('| full | `npm test` | none |', `| full | \`npm test\` | ${cell} |`);
  assert.notEqual(full('x'), PLAN);
  passes(push(fixture(), 'build-plan', planFile(full('`**/*.test.ts`'))), 'build-plan');
  exactly(push(fixture(), 'build-plan', planFile(full('all of them'))),
    'Write the Test files of full in build-plan.md as globs in backticks, or as none.\n' +
    'An example of a glob is `**/*.test.ts`. The cell is all of them.');
  // Another kind has none, as the word, the word in backticks or an empty cell.
  for (const cell of ['', '`none`']) {
    passes(push(fixture(), 'build-plan', planFile(PLAN.replace(
      '| types | `npx tsc --noEmit` | none |', `| types | \`npx tsc --noEmit\` | ${cell} |`))),
    'build-plan');
  }
  exactly(push(fixture(), 'build-plan', planFile(PLAN.replace(
    '| types | `npx tsc --noEmit` | none |', '| types | `npx tsc --noEmit` | `src/**` |'))),
  'Write none in the Test files of types in build-plan.md: only targeted and full have ' +
    'test files.');
  // A row with no command has none in each cell.
  const off = (cells) => targetedRows(`| targeted | none | ${cells} | The repository has ` +
    'no runner. |');
  passes(push(fixture(), 'build-plan', planFile(off('none | none | none'))), 'build-plan');
  for (const cell of ['`**`', '**']) {
    exactly(push(fixture(), 'build-plan', planFile(off(`${cell} | none | none`))),
      'Write none in the Test files of targeted in build-plan.md: the row has no command.');
  }
  exactly(push(fixture(), 'build-plan', planFile(off('none | `x.xml` | junit'))),
    'Write none in the Result file of targeted in build-plan.md: the row has no command.');
  exactly(push(fixture(), 'build-plan', planFile(off('none | none | tap'))),
    'Write none in the Result format of targeted in build-plan.md: the row has no Result file.');
});

test('build-plan: the Result format of a row with a Result file has a reader', () => {
  const format = (value) => PLAN.replace('| `**` | `reports/junit.xml` | junit |',
    `| \`**\` | \`reports/junit.xml\` | ${value} |`);
  assert.notEqual(format('x'), PLAN);
  passes(push(fixture(), 'build-plan', planFile(format('`junit`'))), 'build-plan');
  for (const [value, named] of [['tap', 'tap'], ['none', 'none'], ['', 'an empty cell']]) {
    exactly(push(fixture(), 'build-plan', planFile(format(value))),
      'Set the Result format of targeted in build-plan.md to a format that the harness ' +
      `reads.\nThe formats are junit. The harness has no reader for ${named}.`);
  }
  // types has the cells of a row with no Result file.
  const cells = (result, value) => PLAN.replace(
    '| types | `npx tsc --noEmit` | none | none | none |',
    `| types | \`npx tsc --noEmit\` | none | ${result} | ${value} |`);
  assert.notEqual(cells('x', 'y'), PLAN);
  // A row with the Result file none has the Result format none, and no empty cell.
  for (const value of ['junit', '']) {
    exactly(push(fixture(), 'build-plan', planFile(cells('none', value))),
      'Write none in the Result format of types in build-plan.md: the row has no Result file.');
  }
  // An empty Result file is neither a path nor none, beside none and beside an empty cell.
  for (const value of ['none', '', 'junit']) {
    exactly(push(fixture(), 'build-plan', planFile(cells('', value))),
      'Write a path or none in the Result file of types in build-plan.md: the cell is empty.');
  }
});

test('build-plan: a targeted command has one placeholder at most, another kind none', () => {
  // One placeholder is no finding.
  for (const command of ['npm run e2e {path}', 'go test ./{folder}/...',
    'OUT=${path} npm run e2e {path}']) {
    passes(push(fixture(), 'build-plan', planFile(targetedRows(e2e('`e2e/**`', command)))),
      'build-plan');
  }
  passes(push(fixture(), 'build-plan', planFile(targetedRows(e2e('`e2e/**`',
    'OUT=$${folder} npm run e2e')))), 'build-plan');
  for (const [command, count] of [['npm run e2e {path} {path}', 2],
    ['npm run e2e {path} {folder} {path}', 3]]) {
    const result = push(fixture(), 'build-plan', planFile(targetedRows(e2e('`e2e/**`', command))));
    assert.equal(result.status, 1, result.out);
    assert.deepEqual(result.lines.slice(0, 2), ['Write {path} or {folder} at most once in the ' +
      'targeted command of build-plan.md.', `  The command has ${count} of them.`], result.out);
  }
  for (const [kind, row] of [['types', '| types | `npx tsc --noEmit` |'],
    ['full', '| full | `npm test` |'], ['serve', '| serve | `npm run dev` |']]) {
    const md = PLAN.replace(row, row.replace('` |', ' {path}` |'));
    assert.notEqual(md, PLAN);
    exactly(push(fixture(), 'build-plan', planFile(md)), `Remove {path} and {folder} from the ` +
      `${kind} command of build-plan.md: only targeted takes paths.`);
    // ${path} of a shell is no placeholder.
    passes(push(fixture(), 'build-plan', planFile(PLAN.replace(row,
      row.replace('` |', ' ${path}` |')))), 'build-plan');
  }
});

test('build-plan: a locked row and a table with four columns are findings', () => {
  exactly(push(fixture(), 'build-plan', planFile(PLAN.replace('| serve |',
    '| locked | `npm test -- tests/acceptance` | none | `reports/junit.xml` | junit | repository: `qory.yaml` |\n| serve |'))),
  'Remove the locked row from ## Commands of build-plan.md: the table has no kind locked.\n' +
    'The command of a locked check comes from a targeted row of the build plan.');
  const old = PLAN.replace(/(## Commands\n\n)[^]*$/, '$1| Kind | Command | Result file | Source |\n' +
    '|---|---|---|---|\n| targeted | `npm test --` | `reports/junit.xml` | repository: `qory.yaml` |\n');
  assert.notEqual(old, PLAN);
  const result = push(fixture(), 'build-plan', planFile(old));
  assert.equal(result.status, 1, result.out);
  assert.deepEqual(result.lines.slice(0, 2), ['Put a table with these 6 columns in ' +
    '## Commands of build-plan.md.', '  The columns are Kind, Command, Test files, Result ' +
    'file, Result format, Source.']);
});

test('the plan reader returns the rows of each kind, and rowsFor the rows of the paths', () => {
  const lib = softwareLibrary();
  const md = targetedRows(unit('`**/*.test.ts`, `**/*.test.tsx`'), e2e('`e2e/**`'),
    '| targeted | `go test ./{folder}/...` | `**/*_test.go` | `reports/go.xml` | junit | found: `go.mod:1` |');
  const commands = lib.commandsOf(md);
  assert.deepEqual(commands.targeted.map((row) => [row.row, row.command, row.tests,
    row.resultFile, row.format]), [
    [1, 'npm test --', ['**/*.test.ts', '**/*.test.tsx'], 'reports/junit.xml', 'junit'],
    [2, 'npm run e2e {path}', ['e2e/**'], 'reports/e2e.xml', 'junit'],
    [3, 'go test ./{folder}/...', ['**/*_test.go'], 'reports/go.xml', 'junit'],
  ]);
  assert.deepEqual(commands.full, [{ row: 4, command: 'npm test', tests: null,
    resultFile: 'reports/junit.xml', format: 'junit', source: 'found: `package.json:12`' }]);
  assert.equal(lib.oneRow(commands, 'types').command, 'npx tsc --noEmit');
  assert.equal(lib.oneRow(commands, 'locked'), undefined);
  // Catches: the stop of one targeted row, which no caller needs: oneRow returns the
  // first row with a command, also of two targeted rows or of a row with a placeholder.
  assert.equal(lib.oneRow(commands, 'targeted').row, 1);
  assert.equal(lib.oneRow(lib.commandsOf(targetedRows(e2e('`e2e/**`'))), 'targeted').command,
    'npm run e2e {path}');
  const reason = '| targeted | none | none | none | none | The tool runs no folder. |';
  // A row with a command after a row with none is the row, and ${path} of a shell is no
  // placeholder.
  const second = lib.oneRow(lib.commandsOf(targetedRows(reason,
    e2e('`e2e/**`', 'OUT=${path} npm run e2e'))), 'targeted');
  assert.deepEqual([second.row, second.command], [2, 'OUT=${path} npm run e2e']);
  // With no command in any row, the first row is the row.
  assert.deepEqual(lib.oneRow(lib.commandsOf(targetedRows(reason, reason)), 'targeted').row, 1);
  const plan = { version: 4, commands };
  const picked = (...paths) => lib.rowsFor(plan, paths.map((one) => ({ path: one })))
    .map((one) => [one.row.row, one.values]);
  // The rows come in the order of the table, each with its paths.
  assert.deepEqual(picked('e2e/orders.spec.ts', 'src/a.test.ts', 'e2e/cart.spec.ts'),
    [[1, ['src/a.test.ts']], [2, ['e2e/orders.spec.ts', 'e2e/cart.spec.ts']]]);
  // A {folder} row gets each folder once, and . for a file at the top.
  assert.deepEqual(picked('pkg/a/a_test.go', 'pkg/a/b_test.go', 'pkg/b/c_test.go', 'main_test.go'),
    [[3, ['pkg/a', 'pkg/b', '.']]]);
  assert.deepEqual(picked(), []);
  // The word with the placeholder repeats once per value, and goes with no value; with no
  // placeholder the values go at the end. ${path} of a shell is no placeholder.
  assert.equal(lib.fill('go test ./{folder}/... -run X', ['a', 'b']), 'go test ./a/... ./b/... -run X');
  assert.equal(lib.fill('go test ./{folder}/... -run X', []), 'go test -run X');
  assert.equal(lib.fill('npm run e2e {path}', []), 'npm run e2e');
  assert.equal(lib.fill('npm test --', ['a.test.ts', 'b.test.ts']), 'npm test -- a.test.ts b.test.ts');
  assert.equal(lib.fill('npm test --', []), 'npm test --');
  assert.equal(lib.fill('OUT=${path}  npm run e2e {path}', ['e2e/a.ts']), 'OUT=${path}  npm run e2e e2e/a.ts');
  assert.deepEqual(lib.valuesOf('go test ./{folder}/...', ['a/x_test.go', 'a/y_test.go', 'z_test.go']), ['a', '.']);
  // With no path, {folder} gets ., the top of the checkout, and {path} gets nothing. The
  // value . takes the / before {folder} out with it, so the word stays a valid path.
  assert.deepEqual(lib.valuesOf('go test ./{folder}/...', []), ['.']);
  assert.deepEqual(lib.valuesOf('npm run e2e {path}', []), []);
  assert.equal(lib.fill('go test ./{folder}/...', ['.', 'a']), 'go test ./... ./a/...');
  assert.equal(lib.fill('go test {folder}/...', ['.']), 'go test ./...');
  assert.equal(lib.fill('tool --dir={folder}', ['.']), 'tool --dir=.');
  assert.equal(lib.fill('tool src/{folder}/x', ['.']), 'tool src/x');
  // A row with the Command none and Test files matches as any row, with the command null.
  const idle = lib.rowsFor({ version: 4, commands: lib.commandsOf(targetedRows(
    '| targeted | none | `docs/**` | none | none | The tool runs no folder. |')) },
  [{ path: 'docs/a.md' }]);
  assert.deepEqual(idle.map((one) => [one.row.row, one.row.command, one.values]),
    [[1, null, ['docs/a.md']]]);
  assert.throws(() => picked('src/a.js'), { message: 'Give run targeted paths that the Test ' +
    'files of a targeted row match.\nsrc/a.js matches no targeted row of build-plan version 4.' });
  assert.throws(() => picked('e2e/a.test.ts'), { message: 'Change the Test files of the ' +
    'targeted rows in the build plan so that one matches each path.\ne2e/a.test.ts matches ' +
    'rows 1 and 2.' });
  // changesOf leaves out the untracked Result file of each row.
  const work = { top: '/work', changed: ['src/a.js', 'reports/junit.xml', 'reports/e2e.xml',
    'reports/go.xml', 'reports/other.xml'], untracked: new Set(['reports/junit.xml',
    'reports/e2e.xml', 'reports/go.xml', 'reports/other.xml']) };
  assert.deepEqual(lib.changesOf(work, plan), ['src/a.js', 'reports/other.xml']);
});

test('the schema of check-commands.json and the table read one placeholder rule', () => {
  const lib = softwareLibrary();
  const skill = path.join(MODULES, 'software-factory/skills/running-a-software-workflow');
  const schema = JSON.parse(fs.readFileSync(path.join(skill,
    'schemas/check-commands.schema.json'), 'utf8'));
  const rules = schema.items.allOf.filter((one) => one.then.properties &&
    one.then.properties.command);
  assert.equal(rules.length, 2);
  // Each pattern of the schema accepts a command exactly when the count of placeholders fits.
  const [once, never] = rules.map((one) => new RegExp(one.then.properties.command.pattern, 'u'));
  for (const command of ['tool', 'tool {path}', 'tool {folder} {path}', 'tool ${path}',
    'tool $${path} {folder}', 'tool {path}{path}']) {
    const count = lib.placeholders(command).length;
    assert.equal(once.test(command), count <= 1, command);
    assert.equal(never.test(command), count === 0, command);
  }
  assert.deepEqual(lib.placeholders('a {folder} ${path} {path}'), ['{folder}', '{path}']);
  // The kinds with Test files are the kinds of the schema.
  const kinds = schema.items.properties.kind.enum;
  const needs = schema.items.allOf.find((one) => (one.then.required || []).includes('tests'));
  assert.deepEqual(kinds.filter((kind) => lib.testsRule(kind) === 'needed'),
    [needs.if.properties.kind.const]);
  const bars = schema.items.allOf.find((one) => one.then.properties &&
    one.then.properties.tests);
  assert.deepEqual(kinds.filter((kind) => lib.testsRule(kind) !== 'none'),
    bars.if.properties.kind.not.enum);
});

test('build-plan: a Source of the form plan: d-<N> cites a step of the plan', () => {
  const rows = ['| full | `npm test` | none | `reports/junit.xml` | junit | found: `package.json:12` |',
    '| targeted | `npm test --` | `**` | `reports/junit.xml` | junit | repository: `qory.yaml` |'];
  const cite = (id, to = rows) => to.reduce((plan, row) => plan.replace(row,
    row.replace(/\| [^|]* \|$/, `| plan: ${id} |`)), PLAN);
  // The plan has the steps d-1 to d-3.
  for (const id of ['d-1', 'd-2', 'd-3']) {
    passes(push(fixture(), 'build-plan', planFile(cite(id))), 'build-plan');
  }
  passes(push(fixture(), 'build-plan', planFile(PLAN.replace(rows[0],
    rows[0].replace('found: `package.json:12`', 'plan: `d-1`')))), 'build-plan');
  fails(push(fixture(), 'build-plan', planFile(cite('d-4'))),
    /^Write a step d-4 in the plan, or cite another source for full\.$/);
  fails(push(fixture(), 'build-plan', planFile(cite('d-4'))),
    /^Write a step d-4 in the plan, or cite another source for targeted\.$/);
  // The form has a number of one or more digits, with no 0 first.
  for (const id of ['d-0', 'd-01', 'step 1']) {
    fails(push(fixture(), 'build-plan', planFile(cite(id, [rows[0]]))),
      /^Write the Source of full in build-plan\.md in one of its four forms\./);
  }
});

test('build-plan: a full row with no command returns the finding to add a step', () => {
  const finding = /^Write a command for full in ## Commands of build-plan\.md\. If the repository has no full test suite, add a step that creates one, and write its command in the row\.$/;
  const row = '| full | `npm test` | none | `reports/junit.xml` | junit | found: `package.json:12` |';
  assert.ok(PLAN.includes(row));
  for (const cell of ['none', '`none`', '']) {
    fails(push(fixture(), 'build-plan', planFile(PLAN.replace(row,
      `| full | ${cell} | none | none | none | The repository has no tests. |`))), finding);
  }
  // A full row with no Command and no Source gets the one finding, and no second one on its Source.
  const bare = push(fixture(), 'build-plan', planFile(PLAN.replace(row, '| full |  | none | none | none |  |')));
  fails(bare, finding);
  assert.equal(bare.findings.slice(0, -1).filter((line) => /full/.test(line)).length, 1,
    bare.out);
  // An empty Command cell fails also with a Source of a valid form.
  fails(push(fixture(), 'build-plan', planFile(PLAN.replace(row,
    '| full |  | none | `reports/junit.xml` | junit | found: `package.json:12` |'))), finding);
  // A plan with a command passes; lint and build keep none with a reason.
  passes(push(fixture(), 'build-plan', planFile(PLAN)), 'build-plan');
});

test('build-plan: the columns of both tables', () => {
  fails(push(fixture(), 'build-plan', planFile(PLAN.replace('| Files |', '| Paths |'))),
    /^Put a table with the columns Id, Change, Criteria, Files, Check in ## Deliverables/);
  fails(push(fixture(), 'build-plan', planFile(PLAN.replace('| Source |', '| From |'))),
    /^Put a table with these 6 columns in ## Commands of build-plan\.md\. The columns are Kind, Command, Test files, Result file, Result format, Source\.$/);
});

test('build-plan: one table in each section that the check reads', () => {
  // 7 deliverables in the first table, then a second table with d-8.
  const seven = Array.from({ length: 7 }, (_, place) =>
    `| d-${place + 1} | Change part ${place + 1}. | ${[`${CR1}; ${CR2}`, CR3][place] || CR4} | ` +
    `\`a.ts\` | ${['scenario-1', 'scenario-2'][place] || '`tests/a.test.ts`'} |`);
  const second = '\n| Id | Change | Criteria | Files | Check |\n|---|---|---|---|---|\n' +
    `| d-8 | Change part 8. | ${CR1} | \`b.ts\` | \`tests/b.test.ts\` |\n`;
  const deliverables = PLAN.replace(/\| d-1 .*\n\| d-2 .*\n\| d-3 .*\n/, `${seven.join('\n')}\n${second}`);
  passes(push(fixture(), 'build-plan', planFile(PLAN.replace(/\| d-1 .*\n\| d-2 .*\n\| d-3 .*\n/,
    `${seven.join('\n')}\n`))), 'build-plan');
  for (const mode of [push, check]) {
    exactly(mode(fixture(), 'build-plan', planFile(deliverables)),
      'Put the rows of ## Deliverables of build-plan.md in one table: it has 2 tables.');
  }
  // A second table in ## Commands with a second lint row.
  const commands = `${PLAN}\n| Kind | Command | Test files | Result file | Result format | Source |\n|---|---|---|---|---|---|\n` +
    '| lint | `npm run lint` | none | none | none | repository: `package.json` |\n';
  exactly(push(fixture(), 'build-plan', planFile(commands)),
    'Put the rows of ## Commands of build-plan.md in one table: it has 2 tables.');
  // A third table, with other columns, gets the line to remove it.
  for (const mode of [push, check]) {
    const result = mode(fixture(), 'build-plan', planFile(`${commands}\nText.\n\n| a |\n|---|\n`));
    assert.equal(result.status, 1, result.out);
    assert.deepEqual(result.lines.slice(0, -1), [
      'Remove the table with the columns "a" from ## Commands of build-plan.md.',
      '  The check reads only the table with the columns Kind, Command, Test files, Result ' +
        'file, Result format, Source.',
      'Put the rows of ## Commands of build-plan.md in one table: it has 2 tables.',
    ], result.out);
  }
});

test('build-plan: another table before the table that the check reads', () => {
  const note = '| Note |\n|---|\n| x |\n\n';
  const plan = PLAN.replace('| Id | Change |', `${note}| Id | Change |`);
  for (const mode of [push, check]) {
    exactly(mode(fixture(), 'build-plan', planFile(plan)), 'Remove the table with the columns ' +
      '"Note" from ## Deliverables of build-plan.md.\nThe check reads only the table with the ' +
      'columns Id, Change, Criteria, Files, Check.');
  }
});

// NO_SCENARIO is the finding of the check of the script of scenario-<n> when the demo scenarios
// that the check reads have no such scenario.
const NO_SCENARIO = (n) => `Write scenario-${n}.json for a scenario of the approved demo ` +
  `scenarios.\nscenario-${n} is not one of them, or it is removed.`;

// scenariosHash sets the sha256 that index.json lists for demo-scenarios.md of version number
// in root to the SHA-256 of that file, as the run API lists it, and returns it.
function scenariosHash(root, number) {
  const hash = crypto.createHash('sha256').update(fs.readFileSync(path.join(root,
    'demo-scenarios', 'main', `v${number}`, 'demo-scenarios.md'))).digest('hex');
  indexed(root, (index) => {
    index.artifacts.find((one) => one.type === 'demo-scenarios').versions
      .find((one) => one.number === number).files = [{ filename: 'demo-scenarios.md',
      content_type: 'text/markdown', size: 1024, sha256: hash }];
  });
  return hash;
}

// approveScenarios sets the approved version of the demo scenarios of root to the id.
function approveScenarios(root, id = 'av_demo1') {
  indexed(root, (index) => {
    index.artifacts.find((one) => one.type === 'demo-scenarios').approved_version = id;
  });
  return root;
}

test('build-plan, verification and demo-script read the approved version', () => {
  // Version 2 of the criteria, which a run stored, adds ac-5; index.json approves version 1 or
  // version 2.
  const criteria = criteriaDoc((list) => list.push({ id: 'ac-5',
    text: 'The corrected reply contains the order number.', check: 'Tests' }));
  const root = (approve) => {
    const folder = fixture();
    listed(folder, 'acceptance-criteria', 2, 'av_ac2');
    version(folder, 'acceptance-criteria', 'main', 2, 'acceptance-criteria.json', criteria);
    if (approve) {
      indexed(folder, (index) => {
        index.artifacts.find((one) => one.type === 'acceptance-criteria').approved_version =
          'av_ac2';
      });
    }
    return folder;
  };
  const add = 'Add AC-5 to the Criteria of a deliverable of build-plan.md.\nNo row lists AC-5.';
  const row = 'Add ac-5 to matrix or to not_verified of verification.json.\nIt is in neither.';
  for (const mode of [check, push]) {
    exactly(mode(root(true), 'build-plan', planFile(PLAN)), add);
    exactly(mode(root(true), 'verification', verificationFile(VERIFICATION)), row);
    // With version 1 approved, the push gets the run's version 2, so a check and a push
    // get the line to ask a member, and a check lists ac-5, which version 2 adds.
    exactly(mode(root(false), 'build-plan', planFile(PLAN)),
      askAbove('the build plan', 1, 2, true, true, 'ac-5'));
    exactly(mode(root(false), 'verification', verificationFile(VERIFICATION)),
      askAbove('the verification', 1, 2, true, true, 'ac-5'));
  }
  // Version 2 of the demo scenarios renames scenario-1; version 1 is approved.
  const scenarios = (approve) => {
    const folder = fixture();
    listed(folder, 'demo-scenarios', 2, 'av_demo2');
    version(folder, 'demo-scenarios', 'main', 2, 'demo-scenarios.md',
      fs.readFileSync(path.join(TESTDATA, 'demo-scenarios.md'), 'utf8')
        .replace('scenario-1: Read the new hours', 'scenario-1: Read the hours'));
    if (approve) {
      indexed(folder, (index) => {
        index.artifacts.find((one) => one.type === 'demo-scenarios').approved_version =
          'av_demo1';
      });
    }
    return folder;
  };
  const title = /^Set \/title of scenario-1.json to the title of scenario-1\. That title is "Read the hours"\./;
  // A check in a session reads the approved version 1, not the run's newer version 2, and
  // with no approved version it reads none. The push store has only version 2.
  passes(check(scenarios(true), 'demo-script', scriptFile(SCRIPT_DOC)), 'demo-script');
  exactly(check(scenarios(false), 'demo-script', scriptFile(SCRIPT_DOC)), NO_SCENARIO(1));
  fails(push(scenarios(true), 'demo-script', scriptFile(SCRIPT_DOC)), title);
  // The script has the hash of the approved version 1, as demo write records it: the push
  // passes, though version 2 renamed its scenario.
  const hashed = scenarios(true);
  passes(push(hashed, 'demo-script', scriptFile({ ...SCRIPT_DOC,
    source: { version: 1, sha256: scenariosHash(hashed, 1) } })), 'demo-script');
});

test('the push check of demo-script reads the newest scenarios, counted or not', () => {
  // Version 2 of the demo scenarios is approved. Version 3 is linked to a note about a scenario
  // alone, with no criteria version. The session writes each script from version 2, and the
  // push store has only version 3.
  const scenarios = fs.readFileSync(path.join(TESTDATA, 'demo-scenarios.md'), 'utf8')
    .replaceAll('Evidence: pictures', 'Evidence: film');
  const root = (third) => {
    const folder = fixture();
    listed(folder, 'demo-scenarios', 2, 'av_demo2');
    version(folder, 'demo-scenarios', 'main', 2, 'demo-scenarios.md', scenarios);
    listed(folder, 'demo-scenarios', 3, 'av_demo3', { decision: 'es_3', decision_at: LATER });
    version(folder, 'demo-scenarios', 'main', 3, 'demo-scenarios.md', third);
    indexed(folder, (index) => {
      index.artifacts.find((one) => one.type === 'demo-scenarios').approved_version = 'av_demo2';
    });
    return folder;
  };
  const second = { ...SCRIPT_DOC, scenario: 'scenario-2', title: 'Read the closed day',
    steps: [{ step: 1, title: 'Open the saved reply for delayed orders.',
      expected: 'The reply states that support is closed on 25 December.',
      actions: [{ do: 'click', target: 'text=Delayed order' }] }] };
  // Version 3 only adds a scenario: each script of version 2 passes.
  const added = () => root(`${scenarios}\n${scenarios.slice(scenarios.indexOf('### scenario-2:'))
    .replace('scenario-2: Read the closed day', 'scenario-3: Read the closed day again')}`);
  passes(push(added(), 'demo-script', scriptFile(SCRIPT_DOC)), 'demo-script');
  passes(push(added(), 'demo-script', scriptFile(second, 'scenario-2.json')), 'demo-script');
  // Version 3 changes scenario-1: the script of scenario-2 passes, and the script of
  // scenario-1, made from version 2, gets the finding of the changed title.
  const changed = () => root(scenarios.replace('scenario-1: Read the new hours',
    'scenario-1: Read the hours'));
  passes(push(changed(), 'demo-script', scriptFile(second, 'scenario-2.json')), 'demo-script');
  const title = new RegExp('^Set /title of scenario-1.json to the title of scenario-1\\. ' +
    'That title is "Read the hours"');
  fails(push(changed(), 'demo-script', scriptFile(SCRIPT_DOC)), title);
  // With the hash of version 2, as demo write records it, the script of scenario-1 passes.
  const hashed = changed();
  passes(push(hashed, 'demo-script', scriptFile({ ...SCRIPT_DOC,
    source: { version: 2, sha256: scenariosHash(hashed, 2) } })), 'demo-script');
});

test('the push check of demo-script takes a script with the hash of the approved scenarios', () => {
  // Version 2 of the demo scenarios is approved, and version 3, which a run stored, renames
  // scenario-1. The script of scenario-1 is the one of version 2.
  const scenarios = fs.readFileSync(path.join(TESTDATA, 'demo-scenarios.md'), 'utf8')
    .replaceAll('Evidence: pictures', 'Evidence: film');
  const root = (approve = 'av_demo2') => {
    const folder = fixture();
    listed(folder, 'demo-scenarios', 2, 'av_demo2');
    version(folder, 'demo-scenarios', 'main', 2, 'demo-scenarios.md', scenarios);
    listed(folder, 'demo-scenarios', 3, 'av_demo3');
    version(folder, 'demo-scenarios', 'main', 3, 'demo-scenarios.md',
      scenarios.replace('scenario-1: Read the new hours', 'scenario-1: Read the hours'));
    approveScenarios(folder, approve);
    return { folder, hashes: [2, 3].map((number) => scenariosHash(folder, number)) };
  };
  const pushed = (folder, source, change = {}) => push(folder, 'demo-script',
    scriptFile({ ...SCRIPT_DOC, source, ...change }));
  const title = new RegExp('^Set /title of scenario-1.json to the title of scenario-1\\. ' +
    'That title is "Read the hours"');
  // The hash is the one that index.json lists for the approved version: the push passes with
  // no compare of the title, whatever version number the script has.
  const store = root();
  const [second, third] = store.hashes;
  passes(pushed(store.folder, { version: 2, sha256: second }), 'demo-script');
  passes(pushed(store.folder, { version: 7, sha256: second }), 'demo-script');
  // The check has no file of the approved version, so it cannot tell that the version has no
  // scenario-9: such a script passes too.
  passes(push(store.folder, 'demo-script', scriptFile({ ...SCRIPT_DOC, scenario: 'scenario-9',
    source: { version: 2, sha256: second } }, 'scenario-9.json')), 'demo-script');
  // The file name is still compared with /scenario.
  fails(push(store.folder, 'demo-script', scriptFile({ ...SCRIPT_DOC,
    source: { version: 2, sha256: second } }, 'scenario-2.json')),
  /^Name the file scenario-1.json/);
  // The waits are still checked: they need no scenario.
  fails(pushed(store.folder, { version: 2, sha256: second }, { setup: [1, 2, 3].map(() => (
    { do: 'wait', text: 'Hours', timeout_ms: 60000 })) }), /^Shorten the setup waits in /);
  // No hash, the version number alone, the hash of no version and the hash of the newest
  // version: the script is compared with the newest version, as before.
  for (const source of [{ version: 1 }, { version: 2 }, { version: 2, sha256: 'f'.repeat(64) },
    { version: 3, sha256: third }, { version: 2, sha256: third }]) {
    fails(pushed(store.folder, source), title);
  }
  // A script of version 3, with or without the hash of version 3, passes that compare.
  for (const source of [{ version: 3 }, { version: 3, sha256: third }]) {
    passes(pushed(store.folder, source, { title: 'Read the hours' }), 'demo-script');
  }
  // The hash in index.json is no SHA-256, or the approved version lists no such file.
  const bad = root();
  indexed(bad.folder, (index) => {
    index.artifacts.find((one) => one.type === 'demo-scenarios').versions
      .find((one) => one.number === 2).files[0].sha256 = 'none';
  });
  fails(pushed(bad.folder, { version: 2, sha256: second }), title);
  // The newest version is the approved one: the hash changes nothing.
  const newest = root('av_demo3');
  fails(pushed(newest.folder, { version: 2, sha256: second }), title);
  fails(pushed(newest.folder, { version: 3, sha256: third }), title);
  // No version is approved.
  const none = root();
  indexed(none.folder, (index) => {
    index.artifacts.find((one) => one.type === 'demo-scenarios').approved_version = null;
  });
  fails(pushed(none.folder, { version: 2, sha256: second }), title);
  // A check in a session reads the approved version, with or without the hash.
  passes(check(root().folder, 'demo-script', scriptFile(SCRIPT_DOC)), 'demo-script');
  // A hash that is no SHA-256 in lower case breaks the schema.
  fails(pushed(store.folder, { version: 2, sha256: second.toUpperCase() }), /\/source\/sha256/);
  // A check in a session compares a script that has the hash with the approved version.
  fails(check(root().folder, 'demo-script', scriptFile({ ...SCRIPT_DOC, title: 'Read the hours',
    source: { version: 2, sha256: second } })), /^Set \/title of scenario-1.json/);
});

// THIRD is the script of scenario-3, the scenario that addedScenario adds.
const THIRD = { ...SCRIPT_DOC, scenario: 'scenario-3', title: 'Read the closed day again',
  steps: [{ step: 1, title: 'Open the saved reply for delayed orders.',
    expected: 'The reply states that support is closed on 25 December.',
    actions: [{ do: 'click', target: 'text=Delayed order' }] }] };

// addedScenario adds version 2 of the demo scenarios to root, which adds scenario-3 to the
// approved version 1, listed in index.json with fields.
function addedScenario(root, fields = {}) {
  const first = fs.readFileSync(path.join(TESTDATA, 'demo-scenarios.md'), 'utf8')
    .replaceAll('Evidence: pictures', 'Evidence: film');
  listed(root, 'demo-scenarios', 2, 'av_demo2', { at: LATEST, ...fields });
  version(root, 'demo-scenarios', 'main', 2, 'demo-scenarios.md',
    `${first}\n${first.slice(first.indexOf('### scenario-2:'))
      .replace('scenario-2: Read the closed day', 'scenario-3: Read the closed day again')}`);
  return approveScenarios(root);
}

// thirdScript runs the check of a session on the script of scenario-3 in root.
const thirdScript = (root) => check(root, 'demo-script', scriptFile(THIRD, 'scenario-3.json'));

const LINK = () => ({ decision: 'an_1', decision_at: LATEST });

test('demo-script: a scenarios version counts by the answer of a criteria version', () => {
  // Criteria version 2 is linked to the answer an_1, and its link passes. Scenarios version 2
  // has the same `decision`, so the check of a session reads it.
  passes(thirdScript(addedScenario(answerStore('an_1'), LINK())), 'demo-script');
  passes(thirdScript(addedScenario(answerStore('an_1', { locked2: true }), LINK())),
    'demo-script');
  // The scripts of the approved scenarios still pass beside it.
  passes(check(addedScenario(answerStore('an_1'), LINK()), 'demo-script',
    scriptFile(SCRIPT_DOC)), 'demo-script');
});

test('demo-script: a scenarios version that no person accepted gets no script', () => {
  // Build proposed the scenario before any person answered: version 2 has no link.
  exactly(thirdScript(addedScenario(fixture())), NO_SCENARIO(3));
  exactly(thirdScript(addedScenario(answerStore('an_1'))), NO_SCENARIO(3));
  // The approved version 1 is still read: its scenarios keep their scripts.
  passes(check(addedScenario(fixture()), 'demo-script', scriptFile(SCRIPT_DOC)), 'demo-script');
  // A link to a person's note that no criteria version has counts for nothing.
  exactly(thirdScript(addedScenario(answerStore('an_1'),
    { decision: 'es_3', decision_at: LATEST })), NO_SCENARIO(3));
  exactly(thirdScript(addedScenario(answerStore('an_1'),
    { decision: 'an_2', decision_at: LATEST })), NO_SCENARIO(3));
  // A link with no time of the note is no link.
  exactly(thirdScript(addedScenario(answerStore('an_1'), { decision: 'an_1' })),
    NO_SCENARIO(3));
  // The `decision` is of no kind of a person's note: the link of the criteria does not pass.
  exactly(thirdScript(addedScenario(answerStore('xx_1'),
    { decision: 'xx_1', decision_at: LATEST })), NO_SCENARIO(3));
  // The note is older than the lock before the criteria version.
  const older = answerStore('an_1');
  indexed(older, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-criteria').versions
      .find((one) => one.number === 2).decision_at = EARLIER;
  });
  exactly(thirdScript(addedScenario(older, { decision: 'an_1', decision_at: EARLIER })),
    NO_SCENARIO(3));
  // No question about the changed criterion has an answer.
  exactly(thirdScript(addedScenario(answerStore('an_1', { question: false }), LINK())),
    NO_SCENARIO(3));
  // A version that a person stored, and no gate approved, does not count.
  exactly(thirdScript(addedScenario(fixture(), { writer: PERSON })), NO_SCENARIO(3));
  // A gate approved the criteria version of the answer, and not the scenarios: a criteria
  // version at or below the approved one passes no link on.
  const gate = answerStore('an_1');
  indexed(gate, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-criteria').approved_version =
      'av_ac2';
  });
  exactly(thirdScript(addedScenario(gate, LINK())), NO_SCENARIO(3));
  // The criteria version of the answer is one of a cancelled run.
  const cancelled = answerStore('an_1');
  indexed(cancelled, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-criteria').versions
      .find((one) => one.number === 2).cancelled = true;
  });
  exactly(thirdScript(addedScenario(cancelled, LINK())), NO_SCENARIO(3));
});

test('demo-script: a check in a session that lacks a version exits 3 with the pull', () => {
  const pull = (result, line, cause) => {
    assert.equal(result.status, 3, result.out);
    assert.deepEqual(result.lines.slice(0, 2), [line, `  ${cause}`], result.out);
  };
  // The store lacks the lock before the criteria version, or the questions, which the
  // question rule reads: the link is not read, and the version does not count.
  const noLock = addedScenario(answerStore('an_1'), LINK());
  fs.rmSync(path.join(noLock, 'acceptance-lock'), { recursive: true });
  pull(thirdScript(noLock), 'Run `qory artifact pull acceptance-lock --version 1`, then ' +
    'check again.', 'Without it, the answer that demo-scenarios version 2 is linked to ' +
    'cannot be read.');
  const noQuestions = addedScenario(answerStore('an_1'), LINK());
  fs.rmSync(path.join(noQuestions, 'questions'), { recursive: true });
  pull(thirdScript(noQuestions), 'Run `qory artifact pull questions`, then check again.',
    'Without it, the answer that demo-scenarios version 2 is linked to cannot be read.');
  // The store lacks criteria version 2, whose file the question rule reads.
  const noCriteria = addedScenario(answerStore('an_1'), LINK());
  fs.rmSync(path.join(noCriteria, 'acceptance-criteria', 'main', 'v2'), { recursive: true });
  pull(thirdScript(noCriteria), 'Run `qory artifact pull acceptance-criteria --version 2`, ' +
    'then check again.', 'Without it, the answer that demo-scenarios version 2 is linked to ' +
    'cannot be read.');
  // The store lacks the approved version 1, and the newer version 2 does not count: the check
  // reads neither the newest version nor none.
  const noApproved = addedScenario(fixture());
  fs.rmSync(path.join(noApproved, 'demo-scenarios', 'main', 'v1'), { recursive: true });
  pull(check(noApproved, 'demo-script', scriptFile(SCRIPT_DOC)),
    'Run `qory artifact pull demo-scenarios --version 1`, then check again.',
    'The store lacks demo-scenarios version 1, the newest version that a person accepted.');
});

test('demo-script: a link counts whatever the question and the option of the answer', () => {
  // Two cases that the link reader of the criteria does not tell apart, kept as they are:
  // the question rule covers only a criterion that the version changes or removes, and the
  // option that the member picked is not read.
  const root = (answer, about) => {
    const folder = answerStore('an_1', { question: false });
    version(folder, 'acceptance-criteria', 'main', 2, 'acceptance-criteria.json',
      criteriaDoc((list) => list.push({ id: 'ac-5',
        text: 'The corrected reply contains the order number.', check: 'Tests' })));
    version(folder, 'questions', 'main', 1, 'questions.json', { questions: [{ id: 'q-1',
      question: 'Which change?', about, state: 'answered',
      answer: { option: answer, by: PERSON, at: LATEST } }] });
    listed(folder, 'questions', 1, 'av_q1', { at: LATEST });
    return addedScenario(folder, LINK());
  };
  // The answer is to a question about another criterion, and the version only adds one.
  passes(thirdScript(root('A', { type: 'acceptance-criteria', name: 'main', item: 'ac-1' })),
    'demo-script');
  // The answer picked the option that undoes the screen change.
  passes(thirdScript(root('Undo the screen change', { type: 'acceptance-criteria',
    name: 'main' })), 'demo-script');
});

// ---- build-report -------------------------------------------------------------------------

test('build-report: the sections of the standard track, or of the fast track', () => {
  passes(push(fixture(), 'build-report', ['build-report.md', REPORT_FULL]), 'build-report');
  passes(push(fixture(), 'build-report', ['build-report.md', REPORT_SHORT]), 'build-report');
  // A report of the fast track that went to a member: a title, no opening, and ## Escalation
  // with the text of the point, the line that the run sent no change and the reason. No line
  // lists what a member can pick: the buttons of the escalation are the steps.
  const TITLE = '# Build report: not a Fast track change';
  const WHY = '### Why the change is not for the Fast track';
  const ESCALATED = [`${TITLE}\n`, ...[CHECKS, 'Not run', 'Left out'].map(section),
    '## Escalation\n\nThe change touches billing, a sensitive area.\nThe run sent no change ' +
    `to the destination for review.\n\n${WHY}\n\n` +
    '- "src/billing/total.js" is in the sensitive area "billing".\n'].join('\n');
  const sent = (md) => check(fixture(), 'build-report', ['build-report.md', md]);
  passes(sent(ESCALATED), 'build-report');
  passes(push(fixture(), 'build-report', ['build-report.md', ESCALATED]), 'build-report');
  // Each finding starts with the fix, and names what the section lacks on its next line.
  const lacks = (md, cause) => {
    const result = sent(md);
    assert.equal(result.status, 1, result.out);
    assert.ok(result.out.includes('Run report-build --fast --escalate to write ' +
      `build-report.md again.\n  ${cause}\n`), result.out);
  };
  lacks(`${REPORT_SHORT}\n${section('Escalation')}`, `Its first line is not ${TITLE}`);
  lacks(ESCALATED.replace(TITLE, '# Build report: Fast track'),
    `Its first line is not ${TITLE}`);
  lacks(ESCALATED.replace('The run sent no change to the destination for review.\n', ''),
    '## Escalation has no line that starts with The run sent no change to the destination ' +
    'for review.');
  const noWhy = `## Escalation has no heading ${WHY} with a line under it.`;
  lacks(ESCALATED.replace(`${WHY}\n`, ''), noWhy);
  lacks(ESCALATED.replace('- "src/billing/total.js" is in the sensitive area "billing".\n', ''),
    noWhy);
  const swapped = REPORT_FULL.replace('## Steps', '## Counts x').replace('## Counts\n', '## Steps\n')
    .replace('## Counts x', '## Counts');
  fails(push(fixture(), 'build-report', ['build-report.md', swapped]),
    /^Give build-report.md the sections of the standard track or of the fast track, in order\. It has ## Summary, ## Counts/);
  fails(push(fixture(), 'build-report',
    ['build-report.md', `${REPORT_FULL}\n${section('Escalation')}`]), /It has .*## Escalation\.$/);
  // The fast track has its opening before the first heading, the standard track has none, and
  // the heading of the fast track's first section ends with any kind words.
  passes(push(fixture(), 'build-report', ['build-report.md',
    REPORT_SHORT.replace(CHECKS, 'Checks that the change is a text that the product shows')]),
  'build-report');
  fails(push(fixture(), 'build-report', ['build-report.md', `${OPENING}\n${REPORT_FULL}`]),
    /^Start build-report.md with its first ## heading: it has text before that heading\./);
  // Each section of the fast track is required, in its order, with the start of the heading.
  const wrong = /^Give build-report.md the sections of the standard track or of the fast track, in order\./;
  const form = (md) => push(fixture(), 'build-report', ['build-report.md', md]);
  fails(form(REPORT_SHORT.replace('## Not run\n\nNone.\n\n', '')), wrong);
  fails(form(REPORT_SHORT.replace(`## ${CHECKS}\n\nNone.\n\n`, '')), wrong);
  fails(form(REPORT_SHORT.replace('## Not run\n\nNone.\n\n## Left out\n\nNone.\n',
    '## Left out\n\nNone.\n\n## Not run\n\nNone.\n')), wrong);
  fails(form(REPORT_SHORT.replace(CHECKS, 'Checks that the change is')), wrong);
  fails(form(REPORT_SHORT.replace(CHECKS, 'Proofs')), wrong);
  fails(form(REPORT_SHORT.replace('## Not run', '## Criterion\n\nNone.\n\n## Not run')), wrong);
  fails(form(REPORT_SHORT.replace('## Not run', `## ${CHECKS}\n\nNone.\n\n## Not run`)), wrong);
  // Left out is a section of each track, and a body of `none` is valid.
  const without = (md) => md.replace('\n## Left out\n\nNone.\n', '');
  const noLeftOut = /^Give build-report.md the sections of the standard track/;
  const report = (md) => push(fixture(), 'build-report', ['build-report.md', md]);
  fails(report(without(REPORT_FULL)), noLeftOut);
  fails(report(without(REPORT_SHORT)), noLeftOut);
  fails(report(`${without(REPORT_SHORT)}\n${section('Escalation')}`), noLeftOut);
  passes(report(REPORT_FULL.replace('## Left out\n\nNone.', '## Left out\n\nnone')),
    'build-report');
});

// The full test suite runs after the agent session, and the platform shows its result at the
// gate, so a build report has no line on the suite.
test('a build report with no suite line passes its type check', () => {
  const summary = (md, ...sentences) =>
    md.replace('## Summary\n\nNone.\n', `## Summary\n\n${sentences.join(' ')}\n`);
  const full = summary(REPORT_FULL,
    'The review passed on commit abc1234, in review round 1 of at most 3.',
    'The submission has the link to the draft at the destination: ' +
      'https://docs.example.com/drafts/delayed-order.');
  for (const md of [full, REPORT_SHORT]) {
    assert.match(md, /^(## Summary|# Build report: Fast track)\n\n(The|Commit)/);
    assert.doesNotMatch(md, /suite/i);
    passes(push(fixture(), 'build-report', ['build-report.md', md]), 'build-report');
    passes(check(fixture(), 'build-report', ['build-report.md', md]), 'build-report');
  }
});

// ---- build-ledger -------------------------------------------------------------------------

const LEDGER = SAMPLES['build-ledger'].valid[0].doc;
const ledgerFile = (doc) => ['build-ledger.json', JSON.stringify(doc)];

test('build-ledger: both valid samples pass check and push', () => {
  for (const sample of SAMPLES['build-ledger'].valid) {
    passes(push(fixture(), 'build-ledger', ledgerFile(sample.doc)), 'build-ledger');
    passes(check(fixture(), 'build-ledger', ledgerFile(sample.doc)), 'build-ledger');
  }
});

// COMPACT is the first line of a ledger that is not one line of compact JSON, and the line
// break before its cause.
const COMPACT = 'Write build-ledger.json as one line of compact JSON, as JSON.stringify ' +
  'writes it.\n';

test('build-ledger: one line of compact JSON, as JSON.stringify writes it', () => {
  const line = JSON.stringify(LEDGER);
  const lines = JSON.stringify(LEDGER, null, 2).split('\n').length;
  // A pretty-printed ledger, and one with two newlines at its end.
  for (const mode of [push, check]) {
    exactly(mode(fixture(), 'build-ledger', ['build-ledger.json',
      JSON.stringify(LEDGER, null, 2)]), `${COMPACT}It has ${lines} lines.`);
    exactly(mode(fixture(), 'build-ledger', ['build-ledger.json', `${line}\n\n`]),
      `${COMPACT}It has 2 lines.`);
    // One newline at the end passes.
    passes(mode(fixture(), 'build-ledger', ['build-ledger.json', `${line}\n`]), 'build-ledger');
  }
  // One line with a space or an escape that JSON.stringify does not write.
  const at = line.indexOf('"escalations"');
  for (const [other, place] of [[`${line.slice(0, at)} ${line.slice(at)}`, at + 1],
    [line.replace('"plan"', '"\\u0070lan"'), line.indexOf('"plan"') + 2]]) {
    exactly(push(fixture(), 'build-ledger', ['build-ledger.json', other]),
      `${COMPACT}Character ${place} differs from that form.`);
  }
});

test('build-ledger: at most 100 rows', () => {
  const rows = (count) => ({ steps: Array.from({ length: count }, (_, place) =>
    ledgerRow(`fix:f${place + 1}`, 1)), escalations: [] });
  passes(push(fixture(), 'build-ledger', ledgerFile(rows(100))), 'build-ledger');
  for (const mode of [push, check]) {
    exactly(mode(fixture(), 'build-ledger', ledgerFile(rows(101))),
      'Cut /steps of build-ledger.json to at most 100 entries.\nIt has 101.');
  }
});

test('build-ledger: up to 1 MiB, not the 256 KB of a draft', () => {
  const big = { steps: Array.from({ length: 100 }, (_, place) =>
    ledgerRow(`deliverable:d-${place + 1}`, 1, { report: 'x'.repeat(3000) })), escalations: [] };
  const line = JSON.stringify(big);
  assert.ok(line.length > 256 * 1024);
  passes(push(fixture(), 'build-ledger', ['build-ledger.json', line]), 'build-ledger');
  const over = `${line.slice(0, -1)}${' '.repeat(1024 * 1024 - line.length + 1)}}`;
  fails(push(fixture(), 'build-ledger', ['build-ledger.json', over]),
    /^Cut build-ledger.json to at most 1024 KB\.$/);
});

test('build-ledger: each id in the form of its kind', () => {
  // An id of no kind fails the schema.
  for (const id of ['plan:x', 'deliverable:x-1', 'deliverable:d-1#2', 'deliverable:d-1000',
    'script:d-1', 'script:scenario-1#4', 'revert:1']) {
    const doc = clone(LEDGER);
    Object.assign(doc.steps[0], { id, kind: id.split(':')[0], script_sha256: H });
    fails(push(fixture(), 'build-ledger', ledgerFile(doc)),
      /^Write \/steps\/0\/id of build-ledger.json so that it matches its pattern\. The pattern is \^\(plan\|checks/);
  }
  // An id of another kind than the row's fails the check.
  for (const [id, kind] of [['checks', 'plan'], ['plan', 'checks'], ['deliverable:d-999', 'fix'],
    ['fix:f1', 'script'], ['script:scenario-1#3', 'small-change'], ['revert', 'small-change'],
    ['plan', 'revert']]) {
    const doc = clone(LEDGER);
    Object.assign(doc.steps[0], { id, kind, script_sha256: H });
    fails(push(fixture(), 'build-ledger', ledgerFile(doc)),
      new RegExp(`^Write the id of row 1 of build-ledger.json in the form of its kind ${kind}\\. ` +
        `The id is "${id}"\\. An example of the form is `));
  }
  // The step that reverts an attempt has the one id of its kind.
  const reverted = clone(LEDGER);
  Object.assign(reverted.steps[0], { id: 'revert', kind: 'revert' });
  passes(push(fixture(), 'build-ledger', ledgerFile(reverted)), 'build-ledger');
});

test('build-ledger: the passes of an id count 1, 2, 3, never twice', () => {
  const doc = clone(LEDGER);
  doc.steps[2].pass = 1;
  fails(push(fixture(), 'build-ledger', ledgerFile(doc)),
    /^Give row 3 of build-ledger.json the next pass of deliverable:d-1\. Pass 1 is there twice\.$/);
  doc.steps[2].pass = 3;
  fails(push(fixture(), 'build-ledger', ledgerFile(doc)),
    /^Set the pass of row 3 of build-ledger.json to 2\. Pass 2 is one more than the highest pass of deliverable:d-1\. The row has pass 3\.$/);
  doc.steps[2].pass = 2;
  doc.steps[0].pass = 2;
  fails(push(fixture(), 'build-ledger', ledgerFile(doc)), /^Set the pass of row 1 .* to 1\./);
});

test('build-ledger: a report of 8,192 bytes and a detail of 1,000 bytes as written', () => {
  const doc = clone(LEDGER);
  doc.steps[0].report = 'é'.repeat(4096);
  passes(push(fixture(), 'build-ledger', ledgerFile(doc)), 'build-ledger');
  doc.steps[0].report = 'é'.repeat(4097);
  fails(push(fixture(), 'build-ledger', ledgerFile(doc)),
    /^Cut the report of row 1 of build-ledger.json to 8192 bytes as written\. It has 8194\.$/);
  doc.steps[0].report = 'x';
  doc.escalations[0].detail = '"'.repeat(501);
  fails(push(fixture(), 'build-ledger', ledgerFile(doc)),
    /^Cut the detail of escalation 1 of build-ledger.json to 1000 bytes as written\. It has 1002\.$/);
});

test('build-ledger: the bytes of a report as written in the file, also as escapes', () => {
  // A report of 2,000 characters é written as \u00e9 has 12,000 bytes in the file, where
  // JSON.stringify writes 4,000: the file gets both findings.
  const doc = clone(LEDGER);
  doc.steps[0].report = 'é'.repeat(2000);
  const escaped = JSON.stringify(doc).replace(/é/g, '\\u00e9');
  for (const mode of [push, check]) {
    const result = mode(fixture(), 'build-ledger', ['build-ledger.json', escaped]);
    assert.equal(result.status, 1, result.out);
    assert.deepEqual(result.lines.slice(0, -1), [
      ...printed(`${COMPACT}Character ${JSON.stringify(doc).indexOf('é') + 1} differs from ` +
        'that form.'),
      ...printed('Cut the report of row 1 of build-ledger.json to 8192 bytes as written.\n' +
        'It has 12000.')]);
  }
  passes(push(fixture(), 'build-ledger', ledgerFile(doc)), 'build-ledger');
  // An escaped detail counts the same way.
  const detail = clone(LEDGER);
  detail.escalations[0].detail = 'é'.repeat(200);
  fails(push(fixture(), 'build-ledger', ['build-ledger.json',
    JSON.stringify(detail).replace(/é/g, '\\u00e9')]),
  /^Cut the detail of escalation 1 of build-ledger.json to 1000 bytes as written\. It has 1200\.$/);
});

test('build-ledger: a withdrawal and a new push drop no row of the version before it', () => {
  // Version 1 has the rows; version 2 withdraws the ledger.
  const root = () => {
    const folder = fixture();
    version(folder, 'build-ledger', 'main', 1, 'build-ledger.json', LEDGER);
    listed(folder, 'build-ledger', 1, 'av_bl1');
    listed(folder, 'build-ledger', 2, 'av_bl2', { withdrawn: true });
    return folder;
  };
  const removed = clone(LEDGER);
  removed.steps.pop();
  const line = new RegExp(`^Keep the ${LEDGER.steps.length} rows of build-ledger version 1 in ` +
    'build-ledger.json\\. It has');
  fails(push(root(), 'build-ledger', ledgerFile(removed)), line);
  fails(check(root(), 'build-ledger', ledgerFile(removed)), line);
  passes(push(root(), 'build-ledger', ledgerFile(LEDGER)), 'build-ledger');
  // qory mounts version 1, the version before the withdrawal, in a push store. A push store
  // that still lacks it exits 3 with the line for a member, and a check with the line to
  // pull that version.
  const lacking = () => {
    const folder = root();
    fs.rmSync(path.join(folder, 'build-ledger'), { recursive: true });
    return folder;
  };
  for (const doc of [removed, LEDGER]) {
    const result = push(lacking(), 'build-ledger', ledgerFile(doc));
    assert.equal(result.status, 3, result.out);
    assert.equal(result.lines[0], 'Report to a member: the push store lacks build-ledger ' +
      'version 1 from before the withdrawal.');
  }
  const checked = check(lacking(), 'build-ledger', ledgerFile(removed));
  assert.equal(checked.status, 3, checked.out);
  assert.equal(checked.lines[0], 'Run `qory artifact pull build-ledger --version 1`, then ' +
    'check again.');
});

test('build-ledger: a stored version of 10,000 levels exits 3 before the rows are compared', () => {
  const deep = `${'['.repeat(10000)}${']'.repeat(10000)}`;
  const stored = JSON.stringify(LEDGER).replace('"steps":[{', `"steps":[{"x":${deep},`);
  for (const mode of [push, check]) {
    const folder = fixture();
    version(folder, 'build-ledger', 'main', 1, 'build-ledger.json', stored);
    const result = mode(folder, 'build-ledger', ledgerFile(LEDGER));
    assert.equal(result.status, 3, result.out);
    assert.deepEqual(result.lines.slice(0, 2), ['Report to a member: build-ledger version 1 ' +
      'nests deeper than 64 levels.', '  The list at /steps/0/x/0/.../0/0/0/0/0/0 is 65 ' +
      'levels deep.']);
  }
});

test('build-ledger: each row of the newest version stays, but a running row may end', () => {
  const stored = clone(LEDGER);
  const root = () => {
    const folder = fixture();
    version(folder, 'build-ledger', 'main', 1, 'build-ledger.json', stored);
    return folder;
  };
  const ended = clone(stored);
  Object.assign(ended.steps[2], { state: 'done', commit: C2, ended_at: T, report: 'Done.',
    pushed: [{ type: 'build-plan', name: 'main', version: 2 }] });
  ended.steps[0].replays = 5;
  ended.steps.push(ledgerRow('checks', 1));
  passes(push(root(), 'build-ledger', ledgerFile(ended)), 'build-ledger');
  passes(check(root(), 'build-ledger', ledgerFile(ended)), 'build-ledger');
  const changed = clone(stored);
  changed.steps[0].inputs = 'f'.repeat(64);
  fails(push(root(), 'build-ledger', ledgerFile(changed)),
    /^Keep row 1 of build-ledger.json as build-ledger version 1 has it\. These members changed: inputs\.$/);
  const doneChanged = clone(stored);
  doneChanged.steps[0].commit = C2;
  fails(push(root(), 'build-ledger', ledgerFile(doneChanged)), /^Keep row 1 .* These members changed: commit\.$/);
  // A running row may change only the members that step end sets.
  assert.equal(stored.steps[2].state, 'running');
  for (const [member, value] of [['inputs', 'f'.repeat(64)], ['workflow', 'fix-a-finding'],
    ['base', C2], ['started_at', '2026-11-15T11:00:00Z']]) {
    const running = clone(stored);
    running.steps[2][member] = value;
    exactly(push(root(), 'build-ledger', ledgerFile(running)), 'Keep row 3 of build-ledger.json ' +
      `as build-ledger version 1 has it.\nThese members changed: ${member}.`);
  }
  const removed = clone(stored);
  removed.steps.pop();
  fails(push(root(), 'build-ledger', ledgerFile(removed)),
    /^Keep the 5 rows of build-ledger version 1 in build-ledger.json\. It has 4\.$/);
});

// ---- acceptance-lock ----------------------------------------------------------------------

const lockFile = (doc) => ['acceptance-lock.json', doc];

// REQUEST is the first line of the finding of a lock when no criterion's checks differ from
// those of the newest lock, and only a member's decision opens a new lock.
const REQUEST = 'Ask a member to write the change in a request for changes.';

// ASK starts the finding of a lock when the newest lock already locks the version, or when no
// person stored a criteria version after it: REQUEST, then a line with the step and the reason.
const ASK = `${REQUEST}\nThen lock that version`;

// NEWER is the first line of the finding when index.json lists a criteria version above
// target: the run asks a member a question about the newer criteria.
const NEWER_START = 'Ask a question about the newer criteria, changed after version ';
const NEWER = (target) => `${NEWER_START}${target}.`;

// askMounted is the finding of a push whose store has version newest in place of target, the
// approved version or, with approved false, a person's version: NEWER, the criteria that
// newest changes after target, and the reason. With byRun false, newest has a writer of a kind
// other than run, or none. changed is null when the store lacks what the ids are read from.
const askMounted = (target, newest, approved = true, byRun = true, changed = 'none') =>
  [NEWER(target), ...(changed === null ? [] : [`Changed: ${changed}.`]),
    `${byRun ? `The run stored version ${newest} after ` +
      `${approved ? `the approved version ${target}` : `version ${target}, which a member wrote`}`
      : `No member wrote the newer criteria version ${newest}`}.`].join('\n');

// askAbove is the finding of askMounted for the check of what, such as "the build plan": the
// finding is the same for each type.
const askAbove = (what, ...args) => askMounted(...args);

// newerLine is the finding of a newer criteria version above target with a reason of its
// link: NEWER, the criteria of changed, unless it is null, and the reason.
const newerLine = (target, changed, reason) => [NEWER(target),
  ...(changed === null ? [] : [`Changed: ${changed}.`]), reason].join('\n');

// keptCheck is the finding of a second lock whose check 1, of ac-4, differs from the check that
// acceptance-lock version lock has, while no cause of the run names ac-4: the run locks its
// checks again by itself, and keeps the check of a criterion that did not change.
const keptCheck = (lock) => `Restore check 1 of acceptance-lock.json as acceptance-lock ` +
  `version ${lock} has it.\nac-4 did not change, and no cause of the run names it, so its ` +
  'checks keep their sha256, path, and failed_with or not_run.';

// bothKept runs the check and the push of the lock doc on a new folder that make returns: the
// check refuses it with keptCheck of lock, and the push has no finding on the kept check.
// The push check does not hold kept checks: it cannot read the causes of the run, which are
// records of the session, so it lets a changed check of an unchanged criterion through
// (keptFiles of types/acceptance-lock.cjs). qory lets only a session of
// write-acceptance-checks push a lock (qory cmd/withheld.go:60-86), and there lock checks the
// draft first and needs its check review.
function bothKept(make, doc, lock) {
  exactly(check(make(), 'acceptance-lock', lockFile(doc)), keptCheck(lock));
  const pushed = push(make(), 'acceptance-lock', lockFile(doc));
  assert.ok(!pushed.out.includes('Restore check'), pushed.out);
}

// askAfter is the line of a lock when no person stored a criteria version after lock, and the
// new lock changes none of its checks: the session keeps the lock, and no member is asked.
const askAfter = (lock) => `Keep acceptance-lock version ${lock}: it locks these checks ` +
  'already.\nThe new lock changes no check, so push nothing more.';

// exactly asserts that result fails with line as its one finding: a line after \n in it is
// printed indented.
// The line of a newer criteria version in a push has no ids: the push store has only the
// newest criteria version, so the expected line of a push leaves out its line "Changed:".
function exactly(result, line) {
  assert.equal(result.status, 1, result.out);
  const verify = verifyLine(result.type, line);
  const wanted = result.pushed ? verify.replace(/\nChanged: [^\n]*/, '') : verify;
  assert.deepEqual(result.lines.slice(0, -1), printed(wanted), result.out);
}

// VERIFY_WORDS are the words of the types that the checks of Verify read.
const VERIFY_WORDS = { verification: 'the verification', walkthrough: 'the walkthrough' };

// BACK is the first line of the finding of a newer criteria version in the checks of Verify:
// the work item goes back to Build.
const BACK = 'Send the work item back to Build.';

// verifyLine returns line, the finding of a newer criteria version in Build, as the check of
// type has it: the checks of Verify send the work item back to Build, with the reason of the
// last line, and the pull of a criteria version that the question names is no line of theirs.
function verifyLine(type, line) {
  if (!VERIFY_WORDS[type]) return line;
  const lines = line.split('\n');
  if (line.startsWith(NEWER_START)) return `${BACK}\n${lines.at(-1)}`;
  if (line.startsWith('Run `qory artifact pull acceptance-criteria --version ')) {
    const reason = lines[1].replace(/^Then [^:]*: /, '');
    return `${BACK}\n${reason[0].toUpperCase()}${reason.slice(1)}`;
  }
  return line;
}

test('acceptance-lock: a lock of the approved criteria passes check and push', () => {
  passes(push(fixture(), 'acceptance-lock', lockFile(LOCK_DOC)), 'acceptance-lock');
  passes(check(fixture(), 'acceptance-lock', lockFile(LOCK_DOC)), 'acceptance-lock');
});

// UNAPPROVED is the one line of every lock when index.json has no approved criteria version.
const UNAPPROVED = 'Ask a member to approve the acceptance criteria, then lock the checks: no ' +
  'version is approved.';

// unapproved returns the folder of make with no approved criteria version in index.json.
function unapproved(make = fixture) {
  const folder = make();
  indexed(folder, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-criteria').approved_version = null;
  });
  return folder;
}

test('withdrawn criteria: the lock and the build plan say they are withdrawn', () => {
  // A run wrote criteria version 2 above the approval and withdrew the criteria in version 3.
  const withdrawn = () => {
    const folder = fixture();
    listed(folder, 'acceptance-criteria', 2, 'av_ac2');
    listed(folder, 'acceptance-criteria', 3, 'av_ac3', { withdrawn: true });
    return folder;
  };
  both(withdrawn, LOCK_DOC, (result) => exactly(result, 'Ask a member to approve the ' +
    'criteria again, then lock the checks: the approval is withdrawn.'));
  for (const mode of [push, check]) {
    exactly(mode(withdrawn(), 'build-plan', planFile(PLAN)), 'Write the build plan after a ' +
      'member approves the acceptance criteria again.\nThey are withdrawn.');
  }
});

test('build-plan: a refused link leaves the target at the approved version, and a counted link is the target', () => {
  // The lock is from LOCKED. Version 2 is linked to a note from LATEST, after the lock.
  const linkedTo = (decision) => criteriaVersion(locked(), 2,
    { at: LATER, decision, decision_at: LATEST });
  // A note of another kind is no target: the build plan check reads version 1, and asks a
  // member for the newer version.
  const result = check(linkedTo('xx_1'), 'build-plan', planFile(PLAN));
  assert.equal(result.status, 1, result.out);
  assert.equal(result.findings[0], 'Ask a question about the newer criteria, changed after ' +
    'version 1. Changed: none. Version 2 is linked to "xx_1", and no lock opens for a note of ' +
    'that kind.');
  // A free-text note after the lock is a target: the plan is checked against version 2.
  passes(check(linkedTo('gd_1'), 'build-plan', planFile(PLAN)), 'build-plan');
});

test('acceptance-lock: the criteria version is approved, and no newer than the approval', () => {
  both(unapproved, LOCK_DOC, (result) => exactly(result, UNAPPROVED));
  // A run's version 2 above the approval: the push gets only version 2, so a check and a
  // push get the line that starts with REQUEST.
  const doc = clone(LOCK_DOC);
  doc.criteria.version = 2;
  const run = () => criteriaVersion(fixture(), 2, { at: LATER });
  both(run, doc, (result) => exactly(result, askMounted(1, 2)));
});

// The times of the lock tests: the stored lock is from LOCKED, a version EARLIER or LATER.
const EARLIER = '2026-11-15T08:00:00Z';
const LOCKED = '2026-11-15T09:00:00Z';
const LATER = '2026-11-15T11:00:00Z';
const LATEST = '2026-11-15T12:00:00Z';

// locked returns a fixture with doc, LOCK_DOC by default, as acceptance-lock version 1, listed
// in index.json as stored at LOCKED.
function locked(doc = LOCK_DOC) {
  const folder = fixture();
  version(folder, 'acceptance-lock', 'main', 1, 'acceptance-lock.json', doc);
  listed(folder, 'acceptance-lock', 1, 'av_lock1', { at: LOCKED });
  return folder;
}

// criteriaVersion adds version number of the acceptance criteria, with the text of version 1,
// to root, listed in index.json with fields.
function criteriaVersion(root, number, fields) {
  listed(root, 'acceptance-criteria', number, `av_ac${number}`, fields);
  version(root, 'acceptance-criteria', 'main', number, 'acceptance-criteria.json', CRITERIA);
  return root;
}

// both runs the check and the push of the lock doc on a new folder that make returns, and
// passes them to expect.
function both(make, doc, expect) {
  expect(check(make(), 'acceptance-lock', lockFile(doc)));
  expect(push(make(), 'acceptance-lock', lockFile(doc)));
}

const PERSON = { kind: 'person', name: 'Sam Example' };

// WEAK is a second lock of criteria version 1, with another exit status than LOCK_DOC.
const WEAK = clone(LOCK_DOC);
WEAK.checks[0].failed_with = 2;

// LOCK_2 is a lock of criteria version 2.
const LOCK_2 = clone(LOCK_DOC);
LOCK_2.criteria.version = 2;

test('acceptance-lock: a criteria version that index.json does not list is a finding', () => {
  const doc = clone(LOCK_DOC);
  doc.criteria.version = 9;
  const unlisted = 'Set /criteria/version of acceptance-lock.json to 1.\nVersion 1 is the ' +
    'approved version of the acceptance criteria.\nindex.json does not list version 9.';
  both(fixture, doc, (result) => exactly(result, unlisted));
  const runs = () => criteriaVersion(criteriaVersion(fixture(), 2, { at: LATER }), 3,
    { at: LATER });
  both(runs, doc, (result) => exactly(result, askMounted(1, 3)));
});

test('acceptance-lock: a second lock of one criteria version keeps the unchanged checks', () => {
  bothKept(locked, WEAK, 1);
  // The same lock again is the stored lock, not a second one.
  both(locked, LOCK_DOC, (result) => passes(result, 'acceptance-lock'));
});

// PULL is the line of a lock that the store has and index.json does not list, or the reverse.
const PULL = 'Run `qory artifact pull`, then check the lock again.';

// pulls asserts that result exits 3 with PULL as its first line.
function pulls(result) {
  assert.equal(result.status, 3, result.out);
  assert.equal(result.lines[0], PULL, result.out);
}

// pullsLock asserts that result, the result of a check, exits 3 with the pull of lock `number`
// by its number as its first line, because a plain pull fetches one version. A push has PULL.
function pullsLock(result, number) {
  assert.equal(result.status, 3, result.out);
  assert.equal(result.lines[0], 'Run `qory artifact pull acceptance-lock --version ' +
    `${number}\`, then check the lock again.`, result.out);
}

// pullsEither asserts pulls, or pullsLock when the result is that of a check.
const pullsEither = (number) => (result) => {
  assert.equal(result.status, 3, result.out);
  assert.ok([PULL, 'Run `qory artifact pull acceptance-lock --version ' +
    `${number}\`, then check the lock again.`].includes(result.lines[0]), result.out);
};

test('acceptance-lock: a stored lock that index.json does not list exits 3', () => {
  // unlisted returns a fixture with LOCK_DOC as acceptance-lock version 1, which index.json
  // does not list, and with fields, criteria version 2.
  const unlisted = (fields) => () => {
    const folder = fields ? criteriaVersion(fixture(), 2, fields) : fixture();
    version(folder, 'acceptance-lock', 'main', 1, 'acceptance-lock.json', LOCK_DOC);
    return folder;
  };
  both(unlisted(), LOCK_DOC, pulls);
  both(unlisted(), WEAK, pulls);
  // A person's upload after every listed lock changes nothing.
  both(unlisted({ writer: PERSON, at: LATER }), LOCK_2, pulls);
  both(unlisted({ at: LATER }), LOCK_2, pulls);
  // A newer stored lock that index.json does not list, beside a listed one.
  const newer = () => {
    const folder = criteriaVersion(locked(), 2, { writer: PERSON, at: LATER });
    version(folder, 'acceptance-lock', 'main', 2, 'acceptance-lock.json', LOCK_2);
    return folder;
  };
  both(newer, LOCK_2, pulls);
  both(newer, WEAK, pulls);
});

test('acceptance-lock: a lock in index.json that the store does not have exits 3', () => {
  // A check reads every lock in index.json, and a push the newest one.
  const absent = (fields) => () => {
    const folder = fields ? criteriaVersion(fixture(), 2, fields) : fixture();
    listed(folder, 'acceptance-lock', 1, 'av_lock1', { at: LOCKED });
    return folder;
  };
  both(absent(), WEAK, pullsEither(1));
  both(absent(), LOCK_DOC, pullsEither(1));
  both(absent({ writer: PERSON, at: LATER }), LOCK_2, pullsEither(1));
  // A check exits 3 when an older lock is missing, and a push reads only the newest lock.
  const older = () => {
    const folder = criteriaVersion(locked(), 2, { writer: PERSON, at: LATER });
    version(folder, 'acceptance-lock', 'main', 2, 'acceptance-lock.json', LOCK_2);
    listed(folder, 'acceptance-lock', 2, 'av_lock2', { at: LATEST });
    fs.rmSync(path.join(folder, 'acceptance-lock', 'main', 'v1'), { recursive: true });
    return folder;
  };
  pullsLock(check(older(), 'acceptance-lock', lockFile(LOCK_2)), 1);
  passes(push(older(), 'acceptance-lock', lockFile(LOCK_2)), 'acceptance-lock');
});

test('acceptance-lock: while the lock is withdrawn, only the newest lock that counts has the line before the withdrawal', () => {
  // Lock 1 and lock 2 count, and version 3 is the withdrawal. Lock 2 is the version before
  // the withdrawal; lock 1 is only a lock that the store lacks.
  const make = (...gone) => () => {
    const folder = criteriaVersion(locked(), 2, { writer: PERSON, at: LATER });
    version(folder, 'acceptance-lock', 'main', 2, 'acceptance-lock.json', LOCK_2);
    listed(folder, 'acceptance-lock', 2, 'av_lock2', { at: LATEST });
    listed(folder, 'acceptance-lock', 3, 'av_lock3', { at: '2026-11-15T14:00:00Z',
      withdrawn: true });
    for (const number of gone) {
      fs.rmSync(path.join(folder, 'acceptance-lock', 'main', `v${number}`), { recursive: true });
    }
    return folder;
  };
  const before = check(make(2)(), 'acceptance-lock', lockFile(LOCK_2));
  assert.equal(before.status, 3, before.out);
  assert.deepEqual(before.lines.slice(0, 2), ['Run `qory artifact pull acceptance-lock ' +
    '--version 2`, then check again.', '  The store lacks acceptance-lock version 2, the ' +
    'version before the withdrawal.'], before.out);
  const older = check(make(1)(), 'acceptance-lock', lockFile(LOCK_2));
  assert.equal(older.status, 3, older.out);
  assert.equal(older.lines[0], 'Run `qory artifact pull acceptance-lock --version 1`, then ' +
    'check the lock again.', older.out);
  assert.ok(!older.out.includes('before the withdrawal'), older.out);
});

test('acceptance-lock: a lock of an older criteria version than a stored lock is a finding', () => {
  // Lock 1 locks criteria 1, a person stores criteria 2, and lock 2 locks criteria 2.
  const relocked = () => {
    const folder = criteriaVersion(locked(), 2, { writer: PERSON, at: LATER });
    version(folder, 'acceptance-lock', 'main', 2, 'acceptance-lock.json', LOCK_2);
    listed(folder, 'acceptance-lock', 2, 'av_lock2', { at: LATEST });
    return folder;
  };
  const older = 'Lock version 2 of the acceptance criteria.\nacceptance-lock version 2 locks ' +
    'version 2, and acceptance-lock.json has the older version 1.';
  both(relocked, WEAK, (result) => exactly(result, older));
  both(relocked, LOCK_DOC, (result) => exactly(result, older));
  both(relocked, LOCK_2, (result) => passes(result, 'acceptance-lock'));
});

test("acceptance-lock: the note of a run's criteria version counts as no decision", () => {
  const again = clone(WEAK);
  again.criteria.decision = 'gd_01';
  const noted = () => {
    const folder = locked();
    indexed(folder, (index) => {
      index.artifacts.find((one) => one.type === 'acceptance-criteria').versions[0].note =
        'Changed on the request of gd_01.';
    });
    return folder;
  };
  bothKept(noted, again, 1);
  const doc = clone(LOCK_2);
  doc.criteria.decision = 'gd_02';
  const run = () => criteriaVersion(locked(), 2, { note: 'gd_02', at: LATER });
  both(run, doc, (result) => exactly(result, askMounted(1, 2)));
});

test("acceptance-lock: a person's upload of the criteria counts when it is newer than the lock", () => {
  both(() => criteriaVersion(locked(), 2, { writer: PERSON, at: LATER }), LOCK_2,
    (result) => passes(result, 'acceptance-lock'));
  // With no lock before, any upload counts.
  both(() => criteriaVersion(fixture(), 2, { writer: PERSON, at: EARLIER }), LOCK_2,
    (result) => passes(result, 'acceptance-lock'));
  both(() => criteriaVersion(fixture(), 2, { writer: PERSON, at: null }), LOCK_2,
    (result) => passes(result, 'acceptance-lock'));
  // A person's version 2 older than lock 1 opens no new lock: only a newer upload does.
  const stale = (result) => exactly(result, askAfter(1));
  both(() => criteriaVersion(locked(), 2, { writer: PERSON, at: EARLIER }), LOCK_2,
    stale);
  // An upload with no `at` that parses as a time is newer than no lock.
  for (const at of [null, 'soon', 1e15]) {
    both(() => criteriaVersion(locked(), 2, { writer: PERSON, at }), LOCK_2,
      stale);
  }
  // A lock with no `at` that parses as a time is newer than every upload.
  const unknown = () => {
    const folder = fixture();
    version(folder, 'acceptance-lock', 'main', 1, 'acceptance-lock.json', LOCK_DOC);
    listed(folder, 'acceptance-lock', 1, 'av_lock1', { at: 'yesterday' });
    return criteriaVersion(folder, 2, { writer: PERSON, at: LATER });
  };
  both(unknown, LOCK_2, stale);
  // A run's version counts as no upload.
  const run = () => criteriaVersion(locked(), 2, { at: LATER });
  both(run, LOCK_2, (result) => exactly(result, askMounted(1, 2)));
  // The stored lock of version 2 checks again against the lock before it, and a second lock
  // of version 2 needs a newer upload.
  const relocked = () => {
    const folder = criteriaVersion(locked(), 2, { writer: PERSON, at: LATER });
    version(folder, 'acceptance-lock', 'main', 2, 'acceptance-lock.json', LOCK_2);
    listed(folder, 'acceptance-lock', 2, 'av_lock2', { at: LATEST });
    return folder;
  };
  both(relocked, LOCK_2, (result) => passes(result, 'acceptance-lock'));
  const again = clone(LOCK_2);
  again.checks[0].failed_with = 2;
  bothKept(relocked, again, 2);
});

test('acceptance-lock: a decision with no decision_at opens nothing', () => {
  const doc = clone(LOCK_2);
  doc.criteria.decision = 'gd_02';
  // A decision that equals the lock's, newer than the lock or with no lock before.
  for (const make of [locked, fixture]) {
    const decided = () => criteriaVersion(make(), 2, { decision: 'gd_02', at: LATER });
    both(decided, doc, (result) => exactly(result, askMounted(1, 2)));
  }
  // A decision on the approved version opens no second lock.
  const decided = () => {
    const folder = locked();
    indexed(folder, (index) => {
      const criteria = index.artifacts.find((one) => one.type === 'acceptance-criteria');
      Object.assign(criteria.versions[0], { decision: 'gd_01', at: LATER });
    });
    return folder;
  };
  const again = clone(WEAK);
  again.criteria.decision = 'gd_01';
  bothKept(decided, again, 1);
  // A decision beside a person's upload adds nothing to the upload's time.
  both(() => criteriaVersion(locked(), 2, { writer: PERSON, decision: 'gd_02', at: EARLIER }),
    doc, (result) => exactly(result, askAfter(1)));
});

test('acceptance-lock: a reworded criterion counts as changed, by the branch of its version', () => {
  // REWORDED is the criteria with ac-4 in new words, and LOCK_R a lock of them as version 2,
  // with the locked check of ac-4 and the hash of the new words.
  const REWORDED = criteriaDoc((list) => {
    criterionOf(list, 'ac-4').text = 'Each customer who got the old hours gets a corrected reply.';
  });
  const withR = (root, fields) => {
    listed(root, 'acceptance-criteria', 2, 'av_ac2', fields);
    version(root, 'acceptance-criteria', 'main', 2, 'acceptance-criteria.json', REWORDED);
    return root;
  };
  const LOCK_R = clone(LOCK_2);
  LOCK_R.criteria.sha256 = hashesOf(REWORDED);
  LOCK_R.checks[0].criterion_sha256 = hashesOf(REWORDED)['ac-4'];
  // The version does not count: a person's upload from before the lock. The question about
  // the newer criteria comes first, with ac-4 changed, also when the check is the locked one.
  const stale = () => withR(locked(), { writer: PERSON, at: EARLIER });
  const asked = askMounted(1, 2, true, false, 'ac-4');
  both(stale, LOCK_R, (result) => {
    assert.equal(result.status, 1, result.out);
    assert.equal(result.lines[0], NEWER(1), result.out);
  });
  exactly(check(stale(), 'acceptance-lock', lockFile(LOCK_R)), asked);
  // With the same words, no question: the lock stays (Keep). With the same words and another
  // check, the line to lock version 1 again, where the kept check holds.
  const same = () => criteriaVersion(locked(), 2, { writer: PERSON, at: EARLIER });
  both(same, LOCK_2, (result) => exactly(result, askAfter(1)));
  const other = clone(LOCK_2);
  other.checks[0].sha256 = 'b'.repeat(64);
  both(same, other, (result) => exactly(result, 'Set /criteria/version of acceptance-lock.json ' +
    'to 1, then lock again.\nacceptance-lock version 1 locks version 1, whose criteria are the ' +
    'same, and version 2 opens no new lock.'));
  both(same, lockOf(other, 1), (result) => exactly(result, 'Restore the checks of ' +
    'acceptance-lock version 1, then lock again.\nVersion 1 opens no new lock, so the lock ' +
    'keeps what acceptance-lock version 1 locks.'));
  // The version counts: a person's upload after the lock opens the check of ac-4. The lock
  // passes with the locked check, which the reviewer found still tests the new words, and
  // with a new check.
  const fresh = () => withR(locked(), { writer: PERSON, at: LATER });
  both(fresh, LOCK_R, (result) => passes(result, 'acceptance-lock'));
  const rewritten = clone(LOCK_R);
  rewritten.checks[0].sha256 = 'b'.repeat(64);
  both(fresh, rewritten, (result) => passes(result, 'acceptance-lock'));
});

test('acceptance-lock: a lock of the approved version beside a newer run version', () => {
  // Version 1 is approved, and a run stored version 2: the push store has only version 2, so
  // a check and a push of a lock of either version get the same one line.
  const run = () => criteriaVersion(fixture(), 2, { at: LATER });
  both(run, LOCK_DOC, (result) => exactly(result, askMounted(1, 2)));
  both(run, LOCK_2, (result) => exactly(result, askMounted(1, 2)));
});

// The times after LATEST of the tests of a run's criteria version after lock 2.
const LATEST_RUN = '2026-11-15T13:00:00Z';
const LATEST_PERSON = '2026-11-15T14:00:00Z';

// twoLocks returns a fixture in which criteria version 1 is approved, lock 1 locks it, a person
// stores version 2, and lock 2 locks version 2.
function twoLocks() {
  const folder = criteriaVersion(locked(), 2, { writer: PERSON, at: LATER });
  version(folder, 'acceptance-lock', 'main', 2, 'acceptance-lock.json', LOCK_2);
  listed(folder, 'acceptance-lock', 2, 'av_lock2', { at: LATEST });
  return folder;
}

// follow runs the lock doc in mode on a new folder of make, then the lock with the criteria
// version in the fix of the finding, until the lock passes or gets a line that starts with
// REQUEST or is UNAPPROVED. It returns each finding in order and the end: pass, ask or
// unapproved.
function follow(make, mode, doc) {
  const seen = [];
  let current = clone(doc);
  for (let step = 0; step < 4; step += 1) {
    const result = (mode === 'push' ? push : check)(make(), 'acceptance-lock',
      lockFile(current));
    if (result.status === 0) return { seen, end: 'pass' };
    assert.equal(result.status, 1, result.out);
    assert.equal(result.findings.length, 2, result.out);
    const line = result.findings[0];
    seen.push(line);
    if (line.startsWith(REQUEST) || line.startsWith('Ask a question about ')) {
      return { seen, end: 'ask' };
    }
    // A check that differs from the check of the newest lock, for a criterion that did not
    // change, is refused whatever the version.
    if (line.startsWith('Restore check 1 ')) return { seen, end: 'restore' };
    if (line === UNAPPROVED) return { seen, end: 'unapproved' };
    const to = /^(?:Set \/criteria\/version of acceptance-lock\.json to |Lock version )([0-9]+)[ ,.]/
      .exec(line);
    assert.ok(to, line);
    current = clone(current);
    current.criteria.version = Number(to[1]);
  }
  return assert.fail(`no end after 4 findings: ${seen.join(' | ')}`);
}

// lockOf returns the lock of criteria version with the checks of doc.
function lockOf(doc, number) {
  const one = clone(doc);
  one.criteria.version = number;
  return one;
}

test('acceptance-lock: each finding leads to a pass or a member within 2 steps', () => {
  // The stores: lock 1 locks version 1, a person stores version 2, lock 2 locks version 2,
  // and a run stores version 3; the same with no lock; and the first with a person's
  // version 4 after the run's version 3.
  const stores = {
    'two locks, then a run': () => criteriaVersion(twoLocks(), 3, { at: LATEST_RUN }),
    'no lock': () => criteriaVersion(criteriaVersion(fixture(), 2, { writer: PERSON, at: LATER }),
      3, { at: LATEST_RUN }),
    'two locks, a run, then a person': () => criteriaVersion(criteriaVersion(twoLocks(), 3,
      { at: LATEST_RUN }), 4, { writer: PERSON, at: LATEST_PERSON }),
  };
  for (const [name, make] of Object.entries(stores)) {
    for (const mode of ['check', 'push']) {
      for (const checks of [LOCK_DOC, WEAK]) {
        for (const number of [1, 2, 3, 4]) {
          if (number === 4 && !name.endsWith('a person')) continue;
          const { seen, end } = follow(make, mode, lockOf(checks, number));
          const label = `${name}, ${mode}, version ${number}: ${seen.join(' | ')}`;
          assert.ok(seen.length <= 2, label);
          // With a person's version 4, every lock reaches a lock of version 4, which passes,
          // unless its check differs from the check of lock 2 for a criterion that is the same.
          // The push lets that check through (bothKept).
          if (name.endsWith('a person')) {
            assert.equal(end, checks === WEAK && mode === 'check' ? 'restore' : 'pass', label);
          }
        }
      }
    }
  }

  // The loop of the last round: a lock of each version on the first store. The push gets
  // only the run's version 3, so a check and a push of any lock get one line, which asks a
  // question about the newer criteria. Lock 2 pushed again, also pretty-printed, gets the same
  // line.
  const runAfter = stores['two locks, then a run'];
  const counts = askMounted(2, 3, false);
  for (const doc of [LOCK_2, LOCK_DOC, lockOf(LOCK_DOC, 3), lockOf(WEAK, 2),
    JSON.stringify(LOCK_2, null, 2)]) {
    both(runAfter, doc, (result) => exactly(result, counts));
  }

  // With no lock, a check and a push of each version get that line.
  for (const number of [1, 2, 3]) {
    both(stores['no lock'], lockOf(LOCK_DOC, number), (result) => exactly(result, counts));
  }

  // With a person's version 4, lock 2 pushed again gets the finding to set version 4, in a
  // check as in a push, and a lock of 4 passes.
  const personAfter = stores['two locks, a run, then a person'];
  both(personAfter, LOCK_2, (result) => exactly(result, 'Set /criteria/version of ' +
    'acceptance-lock.json to 4, the newest criteria version.\nA push check reads only the ' +
    'newest version, and acceptance-lock.json has version 2.'));
  both(personAfter, lockOf(LOCK_DOC, 4), (result) => passes(result, 'acceptance-lock'));
  // The check of ac-4 did not change in version 4, so lock 4 cannot weaken it.
  bothKept(personAfter, lockOf(WEAK, 4), 2);
});

test('acceptance-lock: no probe gets a new lock through', () => {
  // A lock in index.json that the store does not have.
  const absent = fixture();
  listed(absent, 'acceptance-lock', 1, 'av_lock1', { at: LOCKED });
  pullsLock(check(absent, 'acceptance-lock', lockFile(WEAK)), 1);
  // A lock of version 1 after lock 2 of version 2.
  const older = 'Lock version 2 of the acceptance criteria.\nacceptance-lock version 2 locks ' +
    'version 2, and acceptance-lock.json has the older version 1.';
  both(twoLocks, WEAK, (result) => exactly(result, older));
  exactly(check(twoLocks(), 'acceptance-lock', lockFile(LOCK_DOC)), older);
  // A decision, a writer that is not a person's, or a note opens nothing.
  const decided = lockOf(LOCK_DOC, 2);
  decided.criteria.decision = 'gd_02';
  const garbled = () => {
    const folder = fixture();
    version(folder, 'acceptance-lock', 'main', 1, 'acceptance-lock.json', LOCK_DOC);
    listed(folder, 'acceptance-lock', 1, 'av_lock1', { at: 'garbage' });
    return criteriaVersion(folder, 2, { decision: 'gd_02', at: LATER });
  };
  const lockDecided = () => {
    const folder = criteriaVersion(locked(), 2, { decision: 'gd_02', at: LATER });
    indexed(folder, (index) => {
      index.artifacts.find((one) => one.type === 'acceptance-lock').versions[0].decision =
        'gd_02';
    });
    return folder;
  };
  // Version 2 of a writer of a kind other than run is a version that no person stored.
  const probes = [
    [garbled, decided, true],
    [() => criteriaVersion(locked(), 2, { decision: 'gd_02', at: 1e15 }), decided, true],
    [lockDecided, decided, true],
    [() => criteriaVersion(locked(), 2, { writer: 'person', at: LATER }), LOCK_2, false],
    [() => criteriaVersion(locked(), 2, { writer: { kind: 'Person' }, at: LATER }), LOCK_2,
      false],
    [() => criteriaVersion(locked(), 2, { writer: [{ kind: 'person' }], at: LATER }), LOCK_2,
      false],
    [() => criteriaVersion(locked(), 2, { note: 'writer kind person', at: LATER }), LOCK_2,
      true],
  ];
  for (const [make, doc, byRun] of probes) {
    both(make, doc, (result) => exactly(result, askMounted(1, 2, true, byRun)));
  }
  // Lock 2 pushed again, with other line ends or white space, is lock 2 and no new lock.
  for (const doc of [LOCK_2, text(LOCK_2).replace(/\n/g, '\r\n'),
    JSON.stringify(LOCK_2, null, 2)]) {
    passes(push(twoLocks(), 'acceptance-lock', lockFile(doc)), 'acceptance-lock');
  }
  // A person's upload at the time of the lock is not newer than the lock.
  both(() => criteriaVersion(locked(), 2, { writer: PERSON, at: LOCKED }), LOCK_2,
    (result) => exactly(result, askAfter(1)));
  // With no approval, a person's version 2 opens no lock: every lock gets UNAPPROVED.
  const uploaded = () => unapproved(() => criteriaVersion(fixture(), 2,
    { writer: PERSON, at: LATER }));
  both(uploaded, LOCK_2, (result) => exactly(result, UNAPPROVED));
  both(uploaded, LOCK_DOC, (result) => exactly(result, UNAPPROVED));
});

test("acceptance-lock: with no approval, a person's upload opens no lock", () => {
  // No approval, then a person's upload of version 2, then a lock of each version: with no
  // lock before, after lock 1, and after lock 1 and a run's version 3. Each lock gets
  // UNAPPROVED and no other line.
  const stores = [
    () => unapproved(() => criteriaVersion(fixture(), 2, { writer: PERSON, at: LATER })),
    () => unapproved(() => criteriaVersion(locked(), 2, { writer: PERSON, at: LATER })),
    () => unapproved(() => criteriaVersion(criteriaVersion(locked(), 2,
      { writer: PERSON, at: LATER }), 3, { at: LATEST })),
  ];
  for (const make of stores) {
    for (const doc of [LOCK_DOC, WEAK, LOCK_2, lockOf(LOCK_DOC, 3), lockOf(LOCK_DOC, 9)]) {
      both(make, doc, (result) => exactly(result, UNAPPROVED));
    }
  }
  // follow ends at UNAPPROVED after one finding, so no chain of findings loops.
  for (const mode of ['check', 'push']) {
    for (const number of [1, 2, 3, 9]) {
      assert.deepEqual(follow(stores[1], mode, lockOf(LOCK_DOC, number)),
        { seen: [UNAPPROVED], end: 'unapproved' });
    }
  }
});

test('acceptance-lock: each finding has at most 196 characters for any criteria version', () => {
  // A run stored criteria versions 2 to 11, a person version 12, and the lock has criteria
  // version 1.7976931348623157e308, the largest JavaScript number. A line shows that version
  // as "over 999999".
  const twelve = () => {
    let folder = fixture();
    for (let number = 2; number <= 12; number += 1) {
      folder = criteriaVersion(folder, number, number === 12 ? { writer: PERSON, at: LATER }
        : { at: LATER });
    }
    return folder;
  };
  const doc = lockOf(LOCK_DOC, 1.7976931348623157e308);
  const set = 'Set /criteria/version of acceptance-lock.json to 12.\nVersion 12 is the newest ' +
    'criteria version that a person stored.\nindex.json does not list version over 999999.';
  both(twelve, doc, (result) => exactly(result, set));
  // Lock 1 has the same criteria version, which opens no lock, so a second lock of that version
  // whose check of ac-4 differs gets the line to restore the checks of lock 1.
  const stored = () => {
    const folder = twelve();
    version(folder, 'acceptance-lock', 'main', 1, 'acceptance-lock.json', doc);
    listed(folder, 'acceptance-lock', 1, 'av_lock1', { at: LATEST });
    return folder;
  };
  const second = 'Restore the checks of acceptance-lock version 1, then lock again.\nVersion ' +
    'over 999999 opens no new lock, so the lock keeps what acceptance-lock version 1 locks.';
  both(stored, lockOf(WEAK, doc.criteria.version), (result) => exactly(result, second));
  for (const line of [...set.split('\n'), ...second.split('\n')]) {
    assert.ok([...line].length <= 196, `${[...line].length}: ${line}`);
  }
});

// big returns a fixture whose index.json lists criteria versions 100 to top, by default the
// highest of folders, but 500, stored by a run at T, with approved the approved version,
// persons a map of version to the `at` of a person's upload, folders the versions with a
// folder, and locks the pairs of the criteria version and the `at` of acceptance-lock versions
// 998 and 999.
function big({ approved = null, persons = {}, folders = [], locks = [],
  top = Math.max(...folders) }) {
  const folder = fixture();
  indexed(folder, (index) => {
    const artifact = index.artifacts.find((one) => one.type === 'acceptance-criteria');
    artifact.versions = [];
    for (let number = top; number >= 100; number -= 1) {
      if (number === 500) continue;
      const person = Object.hasOwn(persons, number);
      artifact.versions.push({ id: `av_ac${number}`, number,
        writer: person ? PERSON : { kind: 'run', run_id: 'run_7c3k1' },
        stage_id: artifact.stage_id, note: null, at: person ? persons[number] : T, files: [],
        approvals: [] });
    }
    artifact.newest_version = top;
    artifact.approved_version = approved === null ? null : `av_ac${approved}`;
  });
  for (const number of folders) {
    version(folder, 'acceptance-criteria', 'main', number, 'acceptance-criteria.json', CRITERIA);
  }
  locks.forEach(([criteria, at], place) => {
    version(folder, 'acceptance-lock', 'main', 998 + place, 'acceptance-lock.json',
      lockOf(LOCK_DOC, criteria));
    listed(folder, 'acceptance-lock', 998 + place, `av_lock${998 + place}`, { at });
  });
  return folder;
}

test('acceptance-lock: each finding has at most 196 characters at three-digit versions', () => {
  const twoPersons = { 997: EARLIER, 998: LATEST_PERSON };
  const cases = [
    // Lock 999 locks a person's version 998, and a run stored version 999.
    [() => big({ approved: 996, persons: { 998: LATER }, folders: [996, 998, 999],
      locks: [[996, LOCKED], [998, LATEST]] }), [997, 999, 500, 998]],
    [() => big({ approved: 996, persons: { 998: LATER }, folders: [996, 999],
      locks: [[996, LOCKED], [998, LATEST]] }), [998]],
    // With no folder of version 998, the newest version in index.json.
    [() => big({ approved: 996, persons: { 998: LATER }, folders: [996], top: 998,
      locks: [[996, LOCKED], [998, LATEST]] }), [998]],
    // The same with version 998 as the newest folder.
    [() => big({ approved: 996, persons: { 998: LATER }, folders: [996, 998],
      locks: [[996, LOCKED], [998, LATEST]] }), [997, 999, 500, 998]],
    // Lock 999 locks the approved version 997, with and without a run's version 999 after it.
    [() => big({ approved: 997, folders: [997, 999], locks: [[996, LOCKED], [997, LATEST]] }),
      [997, 999, 500]],
    [() => big({ approved: 997, folders: [997], locks: [[996, LOCKED], [997, LATEST]] }),
      [999, 500, 996]],
    // A person's version 997 before lock 999, and version 998 after it.
    [() => big({ approved: 996, persons: twoPersons, folders: [996, 997, 998],
      locks: [[996, LOCKED], [996, LATEST]] }), [997, 996]],
    // A person's version 998 before lock 999 only.
    [() => big({ approved: 996, persons: { 998: EARLIER }, folders: [998],
      locks: [[996, LOCKED], [996, LATEST]] }), [998]],
    // No approval and no person's version.
    [() => big({ folders: [999], locks: [[996, LOCKED], [996, LATEST]] }), [999, 500]],
  ];
  const lines = new Set();
  for (const [make, numbers] of cases) {
    for (const number of numbers) {
      for (const doc of [lockOf(LOCK_DOC, number), lockOf(WEAK, number)]) {
        for (const result of [check(make(), 'acceptance-lock', lockFile(doc)),
          push(make(), 'acceptance-lock', lockFile(doc))]) {
          for (const line of result.lines.slice(0, -1)) lines.add(line);
        }
      }
    }
  }
  for (const line of lines) {
    assert.ok([...line].length <= 196, `${[...line].length}: ${line}`);
    assert.ok(!line.endsWith('...'), line);
  }
  // Each line of acceptance-lock.cjs but the line of no criteria, which has no number.
  for (const start of ['Lock version 998 ', 'Set /criteria/version of acceptance-lock.json to 998.',
    'Set /criteria/version of acceptance-lock.json to 997.',
    '  Version 997 is the approved version of the acceptance criteria.',
    'Set /criteria/version of acceptance-lock.json to 998, the newest criteria version.',
    '  A push check reads only the newest version, ',
    '  Version 998 is the newest criteria version that a person stored.',
    '  acceptance-lock.json has the older version 997.',
    'Ask a member to approve the acceptance criteria, ',
    'Ask a question about the newer criteria, changed after version 99',
    '  The run stored version ', 'Restore check 1 of acceptance-lock.json as acceptance-lock ' +
    'version 999 has it.', '  ac-4 did not change, and no cause of the run names it, ',
    'Keep acceptance-lock version 999: ', 'Pull version 998 ']) {
    assert.ok([...lines].some((line) => line.startsWith(start)), start);
  }
  for (const end of [' after version 998, which a member wrote.',
    ' after the approved version 997.']) {
    assert.ok([...lines].some((line) => line.endsWith(end)), end);
  }
});

// below is the line of a lock of version below the target, the approved version 997 or a
// person's version 998.
const below = (version, person = false) => 'Set /criteria/version of acceptance-lock.json to ' +
  `${person ? '998.\nVersion 998 is the newest criteria version that a person stored.'
    : '997.\nVersion 997 is the approved version of the acceptance criteria.'}\n` +
  `acceptance-lock.json has the older version ${version}.`;

test('acceptance-lock: with no lock, only a lock of the target passes', () => {
  // Version 997 is approved and no lock exists. A lock of the run's version 996, or of the
  // person's version 995 that the approval replaces, gets the finding to set version 997.
  const approved = () => big({ approved: 997, persons: { 995: EARLIER }, folders: [995, 996, 997] });
  for (const number of [996, 995]) {
    both(approved, lockOf(LOCK_DOC, number), (result) => exactly(result, below(number)));
  }
  both(approved, lockOf(LOCK_DOC, 997), (result) => passes(result, 'acceptance-lock'));
  // A person's version 998 after the approval is the target: a lock of 997 is below it.
  const person = () => big({ approved: 997, persons: { 995: EARLIER, 998: LATER },
    folders: [995, 996, 997, 998] });
  for (const number of [995, 996, 997]) {
    both(person, lockOf(LOCK_DOC, number), (result) => exactly(result, below(number, true)));
  }
  both(person, lockOf(LOCK_DOC, 998), (result) => passes(result, 'acceptance-lock'));
  // A run's version 999 after the approval: the push gets only version 999, so a check and a
  // push of every lock get the line that starts with REQUEST.
  const run = () => big({ approved: 997, persons: { 995: EARLIER }, folders: [995, 996, 997, 999] });
  for (const number of [995, 996, 997, 999]) {
    both(run, lockOf(LOCK_DOC, number), (result) => exactly(result, askMounted(997, 999)));
  }
});

test('acceptance-lock: a check and a push of a lock get the same lines', () => {
  const stores = [
    () => big({ approved: 997, persons: { 995: EARLIER }, folders: [995, 996, 997] }),
    () => big({ approved: 997, persons: { 995: EARLIER }, folders: [995, 996, 997, 999] }),
    () => big({ approved: 997, persons: { 998: LATER }, folders: [995, 996, 997, 998] }),
    () => big({ approved: 996, persons: { 998: LATER }, folders: [996, 997, 998],
      locks: [[996, LOCKED], [998, LATEST]] }),
    () => big({ approved: 996, persons: { 997: EARLIER, 998: LATEST_PERSON },
      folders: [996, 997, 998], locks: [[996, LOCKED], [996, LATEST]] }),
    () => big({ approved: 997, folders: [996, 997, 999], locks: [[996, LOCKED], [997, LATEST]] }),
    () => big({ folders: [997], locks: [[996, LOCKED], [996, LATEST]] }),
  ];
  let passed = 0;
  for (const make of stores) {
    for (const number of [500, 995, 996, 997, 998, 999]) {
      for (const doc of [lockOf(LOCK_DOC, number), lockOf(WEAK, number)]) {
        const checked = check(make(), 'acceptance-lock', lockFile(doc));
        const pushed = push(make(), 'acceptance-lock', lockFile(doc));
        const label = `${number}: ${checked.out} | ${pushed.out}`;
        // A check lists the criteria of a newer version, which a push store cannot read, and
        // the findings on a kept check, which a push lets through (bothKept).
        const kept = (line) => /^Restore check \d+ of /.test(line) ||
          /^ +ac-\d+ did not change, and no cause of the run names it/.test(line);
        const lines = checked.lines.slice(0, -1).filter((line) => !/^ +Changed: /.test(line) &&
          !kept(line));
        assert.equal(lines.length ? checked.status : 0, pushed.status, label);
        assert.deepEqual(lines, pushed.lines.slice(0, -1), label);
        if (checked.status === 0) passed += 1;
      }
    }
  }
  assert.ok(passed >= 4, `${passed} locks pass`);
});

test('acceptance-lock: each check is of a criterion planned as Tests', () => {
  const doc = clone(LOCK_DOC);
  doc.checks[0].criterion = 'ac-1';
  fails(push(fixture(), 'acceptance-lock', lockFile(doc)),
    /^Set the criterion of check 1 of acceptance-lock.json to a criterion planned as Tests\. Criteria version 1 does not plan ac-1 as Tests\.$/);
});

test('acceptance-lock: the Tests criteria of the criteria version of the lock', () => {
  // Version 1 is approved; a person's version 2 adds ac-5 as Tests and plans ac-4 as a Demo.
  const criteria = criteriaDoc((list) => {
    criterionOf(list, 'ac-4').check = 'Demo: Read the new hours';
    list.push({ id: 'ac-5', text: 'The corrected reply contains the order number.',
      check: 'Tests' });
  });
  const root = () => {
    const folder = fixture();
    listed(folder, 'acceptance-criteria', 2, 'av_ac2', { writer: PERSON, at: LATER });
    version(folder, 'acceptance-criteria', 'main', 2, 'acceptance-criteria.json', criteria);
    return folder;
  };
  const doc = clone(LOCK_DOC);
  doc.criteria.version = 2;
  doc.checks[0].criterion = 'ac-5';
  doc.checks[0].criterion_sha256 = crypto.createHash('sha256').update(JSON.stringify(
    [criterionOf(criteria.criteria, 'ac-5').text, criterionOf(criteria.criteria, 'ac-5').check]))
    .digest('hex');
  doc.criteria.sha256 = hashesOf(criteria);
  both(root, doc, (result) => passes(result, 'acceptance-lock'));
  doc.checks[0].criterion = 'ac-4';
  both(root, doc, (result) => fails(result,
    /^Set the criterion of check 1 of acceptance-lock.json to a criterion planned as Tests\. Criteria version 2 does not plan ac-4 as Tests\.$/));
  // A lock of version 1, where ac-4 is planned as Tests, is below the person's version 2.
  both(root, LOCK_DOC, (result) => exactly(result, 'Set /criteria/version of ' +
    'acceptance-lock.json to 2.\nVersion 2 is the newest criteria version that a person ' +
    'stored.\nacceptance-lock.json has the older version 1.'));
  // A store with no folder of the version is a finding, and no other version is read.
  const missing = () => {
    const folder = root();
    fs.rmSync(path.join(folder, 'acceptance-criteria', 'main', 'v2'), { recursive: true });
    return folder;
  };
  doc.checks[0].criterion = 'ac-5';
  fails(check(missing(), 'acceptance-lock', lockFile(doc)),
    new RegExp('^Pull version 2 of the acceptance criteria, then check again\\. The artifact ' +
      'folder has no acceptance-criteria/main/v2/acceptance-criteria\\.json\\.$'));
  const none = () => {
    const folder = missing();
    fs.rmSync(path.join(folder, 'acceptance-criteria'), { recursive: true });
    return folder;
  };
  fails(push(none(), 'acceptance-lock', lockFile(doc)),
    /^Store the acceptance criteria before you push acceptance-lock.json\. The push check found no version of them\.$/);
});

test('acceptance-lock: no index.json exits 3', () => {
  const root = fixture();
  fs.rmSync(path.join(root, 'index.json'));
  assert.equal(push(root, 'acceptance-lock', lockFile(LOCK_DOC)).status, 3);
});

// ---- demo-script --------------------------------------------------------------------------

const scriptFile = (doc, name = 'scenario-1.json') => [name, doc];

test('demo-script: the valid sample and the script of scenario-1 pass check and push', () => {
  passes(push(fixture(), 'demo-script', scriptFile(SCRIPT_DOC)), 'demo-script');
  passes(check(approveScenarios(fixture()), 'demo-script', scriptFile(SCRIPT_DOC)),
    'demo-script');
});

test('demo-script: one file named after its scenario', () => {
  fails(push(fixture(), 'demo-script', scriptFile(SCRIPT_DOC, 'scenario-2.json')),
    /^Name the file scenario-1.json, after its scenario: it is scenario-2.json\.$/);
  fails(push(fixture(), 'demo-script', scriptFile(SCRIPT_DOC, 'script.json')),
    /^Remove script.json from the files\.$/);
  const root = fixture();
  fails(push(root, 'demo-script', scriptFile(SCRIPT_DOC), ['scenario-2.json', SCRIPT_DOC]),
    /^Give the demo-script version one file, scenario-<N>.json: it has 2\.$/);
});

test('demo-script: a scenario of the approved demo scenarios, with its title', () => {
  const doc = clone(SCRIPT_DOC);
  doc.scenario = 'scenario-7';
  fails(push(fixture(), 'demo-script', scriptFile(doc, 'scenario-7.json')),
    /^Write scenario-7.json for a scenario of the approved demo scenarios\. scenario-7 is not one of them, or it is removed\.$/);
  const titled = clone(SCRIPT_DOC);
  titled.title = 'Read the hours';
  fails(push(fixture(), 'demo-script', scriptFile(titled)),
    /^Set \/title of scenario-1.json to the title of scenario-1\. That title is "Read the new hours"\. \/title is "Read the hours"\.$/);
});

test('demo-script: the steps of the scenario, in order, with its texts', () => {
  const missing = clone(SCRIPT_DOC);
  missing.steps.pop();
  fails(push(fixture(), 'demo-script', scriptFile(missing)),
    /^Give scenario-1.json the 2 steps of scenario-1, in order: it has 1\.$/);
  const swapped = clone(SCRIPT_DOC);
  swapped.steps.reverse();
  const result = push(fixture(), 'demo-script', scriptFile(swapped));
  fails(result, /^Number step 1 of scenario-1.json 1: the steps go in the order of the scenario, and it is 2\.$/);
  fails(result, /^Set the title of step 1 of scenario-1.json to the Action of the scenario\. The Action is "Open the saved reply/);
  const expected = clone(SCRIPT_DOC);
  expected.steps[1].expected = 'The hours apply every day.';
  fails(push(fixture(), 'demo-script', scriptFile(expected)),
    /^Set the expected of step 2 of scenario-1.json to What the viewer sees of the scenario\. What the viewer sees is "/);
});

// ---- demo-evidence ------------------------------------------------------------------------

// withScript returns a fixture with version 1 of the demo script of scenario-1.
function withScript(doc = SCRIPT_DOC) {
  const root = fixture();
  version(root, 'demo-script', 'scenario-1', 1, 'scenario-1.json', doc);
  return root;
}

test('demo-evidence: a passed film passes check and push', () => {
  passes(push(withScript(), 'demo-evidence', ['scenario-1.json', EVIDENCE_DOC]), 'demo-evidence');
  passes(check(withScript(), 'demo-evidence', ['scenario-1.json', EVIDENCE_DOC]), 'demo-evidence');
});

test('demo-evidence: a scenario with a demo script', () => {
  fails(push(fixture(), 'demo-evidence', ['scenario-1.json', EVIDENCE_DOC]),
    /^Push the demo script of scenario-1 before its evidence\. The artifacts have no demo-script version named scenario-1\.$/);
});

test('demo-evidence: the step titles of the script', () => {
  const doc = clone(EVIDENCE_DOC);
  doc.steps[1].title = 'Read the hours.';
  fails(push(withScript(), 'demo-evidence', ['scenario-1.json', doc]),
    /^Set the title of step 2 of scenario-1.json to that of the demo script\. That title is "Read the sentence after the hours\."\.$/);
  const extra = clone(EVIDENCE_DOC);
  extra.steps.push({ ...extra.steps[1], step: 3 });
  fails(push(withScript(), 'demo-evidence', ['scenario-1.json', extra]),
    /^Set the title of step 3 of scenario-1.json to that of the demo script\. The script has no such step\.$/);
});

test('demo-evidence: one step per step of the script', () => {
  const line = (count) => 'Give scenario-1.json 2 steps, one per step of the demo script.\nA ' +
    `step that the run did not reach has the verdict not-reached. scenario-1.json has ${count}.`;
  const fewer = clone(EVIDENCE_DOC);
  fewer.steps.pop();
  for (const mode of [push, check]) {
    exactly(mode(withScript(), 'demo-evidence', ['scenario-1.json', fewer]), line(1));
  }
  const more = clone(EVIDENCE_DOC);
  more.steps.push({ ...more.steps[1], step: 3 });
  const result = push(withScript(), 'demo-evidence', ['scenario-1.json', more]);
  fails(result, new RegExp(`^${line(3).replace(/[.]/g, '\\.').replace('\n', ' ')}$`));
  fails(result, /^Set the title of step 3 of scenario-1.json to that of the demo script\. /);
  // A step that the run did not reach keeps its row.
  const unreached = clone(EVIDENCE_DOC);
  Object.assign(unreached, { verdict: 'failed', class: 'product' });
  Object.assign(unreached.steps[1], { verdict: 'not-reached', frames: [] });
  passes(push(withScript(), 'demo-evidence', ['scenario-1.json', unreached]), 'demo-evidence');
});

test('demo-evidence: media and script of the same name, media of the stored evidence', () => {
  const doc = clone(EVIDENCE_DOC);
  doc.media.name = 'scenario-2';
  fails(push(withScript(), 'demo-evidence', ['scenario-1.json', doc]),
    /^Set \/media of scenario-1.json to a demo-video version named scenario-1\. It is demo-video scenario-2\.$/);
  const pictures = clone(EVIDENCE_DOC);
  pictures.evidence = 'pictures';
  fails(push(withScript(), 'demo-evidence', ['scenario-1.json', pictures]),
    /^Set \/media of scenario-1.json to a screenshot version named scenario-1/);
  const script = clone(EVIDENCE_DOC);
  script.script.name = 'scenario-3';
  fails(push(withScript(), 'demo-evidence', ['scenario-1.json', script]),
    /^Set \/script of scenario-1.json to a demo-script version named scenario-1/);
  const named = clone(EVIDENCE_DOC);
  fails(push(withScript(), 'demo-evidence', ['scenario-2.json', named]),
    /^Name the file scenario-1.json, after its scenario: it is scenario-2.json\.$/);
});

// ---- demo-video ---------------------------------------------------------------------------

// A film larger than a draft's 256 KB: the check reads no byte of it.
const FILM = Buffer.alloc(300 * 1024, 1);

test('demo-video: the film and its WebVTT file pass check and push', () => {
  passes(push(withScript(), 'demo-video', ['scenario-1.mp4', FILM], ['scenario-1.vtt', VTT]),
    'demo-video');
  passes(check(withScript(), 'demo-video', ['scenario-1.mp4', FILM], ['scenario-1.vtt', VTT]),
    'demo-video');
});

test('demo-video: the two files of one scenario', () => {
  fails(push(withScript(), 'demo-video', ['scenario-1.mp4', FILM]),
    /^Add scenario-1.vtt to the files: a demo-video version has the film and its WebVTT file\.$/);
  fails(push(withScript(), 'demo-video', ['scenario-1.vtt', VTT]), /^Add scenario-1.mp4 to the files/);
  fails(push(withScript(), 'demo-video', ['scenario-1.mp4', FILM], ['scenario-1.vtt', VTT],
    ['scenario-1.webm', FILM]), /^Remove scenario-1.webm from the files/);
  fails(push(withScript(), 'demo-video', ['scenario-1.mp4', FILM], ['scenario-2.vtt', VTT]),
    /^Give the demo-video version the files of one scenario\. It has those of scenario-1, scenario-2\.$/);
});

test('demo-video: one cue per step, with its title, from 00:00:00.000', () => {
  const film = (vtt) => push(withScript(), 'demo-video', ['scenario-1.mp4', FILM],
    ['scenario-1.vtt', vtt]);
  fails(film(VTT.replace(/\n2\n[^]*$/, '\n')),
    /^Give scenario-1.vtt one cue per step of the demo script, 2 cues: it has 1\.$/);
  fails(film(VTT.replace('Read the sentence after the hours.', 'Read on.')),
    /^Set the text of cue 2 of scenario-1.vtt to the title of step 2 of the demo script\. That title is "/);
  fails(film(VTT.replace('00:00:00.000 -->', '00:00:01.000 -->')),
    /^Start the first cue of scenario-1.vtt at 00:00:00.000, the start of step 1\. It starts at "00:00:01.000"\.$/);
  fails(film(VTT.replace('WEBVTT', 'VTT')), /^Start scenario-1.vtt with the line WEBVTT\.$/);
  passes(film(VTT.replace('WEBVTT', 'WEBVTT\n\nNOTE Two steps.')), 'demo-video');
  fails(push(fixture(), 'demo-video', ['scenario-1.mp4', FILM], ['scenario-1.vtt', VTT]),
    /^Push the demo script of scenario-1 before its film/);
});

// ---- screenshot ---------------------------------------------------------------------------

const PNG = Buffer.from('89504e470d0a1a0a', 'hex');
const PICTURES_SCRIPT = { ...SCRIPT_DOC, evidence: 'pictures' };

test('screenshot: one picture per step of a pictures scenario passes check and push', () => {
  const files = [['scenario-1-step-1.png', PNG], ['scenario-1-step-2.png', PNG]];
  passes(push(withScript(PICTURES_SCRIPT), 'screenshot', ...files), 'screenshot');
  passes(check(withScript(PICTURES_SCRIPT), 'screenshot', ...files), 'screenshot');
});

test('screenshot: the picture count of the script\'s steps', () => {
  fails(push(withScript(PICTURES_SCRIPT), 'screenshot', ['scenario-1-step-1.png', PNG]),
    /^Give the screenshot version of scenario-1 one picture per step of its demo script\. That is 2 pictures\. The version has 1\.$/);
  const result = push(withScript(PICTURES_SCRIPT), 'screenshot', ['scenario-1-step-1.png', PNG],
    ['scenario-1-step-3.png', PNG]);
  fails(result, /^Add scenario-1-step-2.png, the picture of step 2\.$/);
  fails(push(withScript(PICTURES_SCRIPT), 'screenshot', ['scenario-1-step-1.png', PNG],
    ['scenario-2-step-2.png', PNG]), /^Give the screenshot version the pictures of one scenario/);
  fails(push(withScript(PICTURES_SCRIPT), 'screenshot', ['scenario-1-step-1.jpg', PNG]),
    /^Remove scenario-1-step-1.jpg from the files/);
});

test('screenshot: no pictures of a scenario whose script has the evidence film', () => {
  fails(push(withScript(), 'screenshot', ['scenario-1-step-1.png', PNG],
    ['scenario-1-step-2.png', PNG]),
  /^Remove the pictures of scenario-1\. Its demo script has the evidence film, which never becomes pictures\.$/);
  fails(push(fixture(), 'screenshot', ['scenario-1-step-1.png', PNG]),
    /^Push the demo script of scenario-1 before its pictures/);
});

// ---- verification -------------------------------------------------------------------------

const verificationFile = (doc) => ['verification.json', doc];

// AC3 is the first sentence of ac-3, with no full stop.
const AC3 = 'The reply states that support is closed on 25 December';

// withoutAc3 returns a fixture of make in which a person stored version 2 of the criteria,
// which removes ac-3, and index.json approves it.
function withoutAc3(make = fixture) {
  const folder = make();
  listed(folder, 'acceptance-criteria', 2, 'av_ac2', { writer: PERSON, at: LATER });
  version(folder, 'acceptance-criteria', 'main', 2, 'acceptance-criteria.json',
    criteriaDoc((list) => {
      criterionOf(list, 'ac-3').removed = { reason: 'The shop never closes.' };
    }));
  indexed(folder, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-criteria').approved_version =
      'av_ac2';
  });
  return folder;
}

test('verification: the matrix of the approved criteria passes check and push', () => {
  passes(push(fixture(), 'verification', verificationFile(VERIFICATION)), 'verification');
  passes(check(fixture(), 'verification', verificationFile(VERIFICATION)), 'verification');
  // Each criterion in matrix, one of them not met, and a full id of 64 digits.
  const all = verified((doc) => {
    doc.target_version = H;
    doc.matrix.splice(2, 0, { criterion: 'ac-3', state: 'not_met',
      evidence: 'The demo of scenario-2 failed, so the criterion is not shown.' });
    doc.not_verified = [];
  });
  for (const mode of [push, check]) {
    passes(mode(fixture(), 'verification', verificationFile(all)), 'verification');
  }
});

test('verification: the members and values of its schema', () => {
  const schemaLine = (change, line) => {
    for (const mode of [push, check]) {
      exactly(mode(fixture(), 'verification', verificationFile(verified(change))), line);
    }
  };
  for (const member of ['target_version', 'criteria_version', 'matrix', 'not_verified',
    'failed_scenarios', 'model_families']) {
    schemaLine((doc) => { delete doc[member]; }, `Add the member ${member} to verification.json.`);
  }
  schemaLine((doc) => { doc.matrix[0].state = 'Met'; }, 'Set /matrix/0/state of ' +
    'verification.json to a value that the schema lists.\nThe schema lists met, not_met. It is ' +
    '"Met".');
  schemaLine((doc) => { doc.model_families.push('claude'); }, 'Give /model_families of ' +
    'verification.json each entry once.\n"claude" is there twice.');
  schemaLine((doc) => { doc.model_families = []; }, 'Give /model_families of ' +
    'verification.json at least 1 entry.\nIt has 0.');
  schemaLine((doc) => { doc.not_verified[0].reason = ''; }, 'Write /not_verified/0/reason of ' +
    'verification.json as text of at least 1 character.\nIt has 0.');
  // A list of model families nested 10,000 levels deep is refused before uniqueItems compares
  // its entries, with no stack overflow.
  const deep = Buffer.from(JSON.stringify(verified(() => {}), null, 2).replace(
    '"model_families": [', `"model_families": [${'['.repeat(10000)}${']'.repeat(10000)}, `));
  for (const mode of [push, check]) {
    exactly(mode(fixture(), 'verification', ['verification.json', deep]), 'Cut the nesting of ' +
      'verification.json to 64 levels.\nThe list at /model_famili.../0/0/0/0/0/0 is 65 levels ' +
      'deep.');
  }
  // A criterion is its id: ac- and a number with no leading zero, in lower case.
  for (const id of ['AC-1', 'ac-01', 'AC-1, "The saved reply"']) {
    fails(push(fixture(), 'verification', verificationFile(verified((doc) => {
      doc.matrix[0].criterion = id;
    }))), /^Write \/matrix\/0\/criterion of verification\.json so that it matches its pattern\./);
  }
});

test('verification: each live criterion once, in matrix or in not_verified', () => {
  const twice = 'Keep ac-1 once in matrix or in not_verified of verification.json.\n';
  const cases = [
    [(doc) => doc.not_verified.push({ criterion: 'ac-1', reason: 'The film has no sound.' }),
      `${twice}It is in matrix and in not_verified.`],
    [(doc) => doc.matrix.push({ criterion: 'ac-1', state: 'not_met', evidence: 'Step 1 failed.' }),
      `${twice}It is 2 times in matrix.`],
    [(doc) => doc.not_verified.push({ criterion: 'ac-3', reason: 'The app did not start.' }),
      'Keep ac-3 once in matrix or in not_verified of verification.json.\nIt is 2 times in ' +
      'not_verified.'],
    [(doc) => doc.matrix.splice(1, 1),
      'Add ac-2 to matrix or to not_verified of verification.json.\nIt is in neither.'],
    [(doc) => { doc.matrix[1].criterion = 'ac-9'; }, 'Remove ac-9 from matrix of ' +
      'verification.json.\nThe acceptance criteria have no such criterion that is not removed.',
    'Add ac-2 to matrix or to not_verified of verification.json.\nIt is in neither.'],
    [(doc) => doc.not_verified.push({ criterion: 'ac-9', reason: 'No such criterion.' }),
      'Remove ac-9 from not_verified of verification.json.\nThe acceptance criteria have no ' +
      'such criterion that is not removed.'],
  ];
  for (const mode of [push, check]) {
    for (const [change, ...lines] of cases) {
      const result = mode(fixture(), 'verification', verificationFile(verified(change)));
      assert.equal(result.status, 1, result.out);
      assert.deepEqual(result.lines.slice(0, -1), lines.flatMap(printed), result.out);
    }
    // Version 2 of the criteria removes ac-3: the verification has no line of it.
    passes(mode(withoutAc3(), 'verification', verificationFile(verified((doc) => {
      doc.not_verified = [];
    }))), 'verification');
    exactly(mode(withoutAc3(), 'verification', verificationFile(VERIFICATION)), 'Remove ac-3 ' +
      'from not_verified of verification.json.\nThe acceptance criteria have no such ' +
      'criterion that is not removed.');
  }
});

test('verification: target_version is the full id of the verified commit', () => {
  const loaded = schema.load('verification');
  for (const value of ['main', 'a1b2c3d', C2.toUpperCase(), `${C2}0`]) {
    const doc = verified((one) => { one.target_version = value; });
    // The schema accepts each value: its grammar fits a version of any target.
    assert.deepEqual(schema.errors(loaded, doc, 'verification.json'), [], value);
    for (const mode of [push, check]) {
      exactly(mode(fixture(), 'verification', verificationFile(doc)), 'Set target_version of ' +
        `verification.json to the verified commit's full id.\nIt is "${value}", and a full id ` +
        'is 40 or 64 lower-case hexadecimal digits.');
    }
  }
});

test('verification: criteria_version is the version of the criteria that the run reads', () => {
  // With no launch snapshot, the check reads the target of the criteria, here version 1.
  const doc = verified((one) => { one.criteria_version = 2; });
  exactly(check(fixture(), 'verification', verificationFile(doc)), 'Run matrix again, or set ' +
    'criteria_version of verification.json to 1.\nIt is 2, and the run reads version 1 of the ' +
    'acceptance criteria.');
  // A person stored version 2, the target, and the file states the older version 1. The file
  // is text, so that atNewest keeps its version.
  const older = JSON.stringify(verified((one) => { one.not_verified = []; }));
  exactly(check(withoutAc3(), 'verification', verificationFile(older)), 'Run matrix again, or ' +
    'set criteria_version of verification.json to 2.\nIt is 1, and the run reads version 2 of ' +
    'the acceptance criteria.');
  // A push compares no criteria_version: its container has no launch snapshot, and the check
  // before the push compared it.
  passes(push(fixture(), 'verification', verificationFile(doc)), 'verification');
  passes(push(withoutAc3(), 'verification', verificationFile(older)), 'verification');
});

// evidence returns VERIFICATION with text after the demo form as the evidence of ac-2, whose
// check is a demo, and reason with text as the reason of ac-3; EVIDENCE and REASON are their
// places in the findings.
const evidence = (text) => verified((doc) => {
  doc.matrix[1].evidence = `Demo video: scenario-1. ${text}`;
});
const reason = (text) => verified((doc) => { doc.not_verified[0].reason = text; });
const EVIDENCE = '/matrix/1/evidence of verification.json';
const REASON = '/not_verified/0/reason of verification.json';

test('verification: a criterion quoted in an evidence or a reason', () => {
  for (const mode of [push, check]) {
    exactly(mode(fixture(), 'verification', verificationFile(evidence('AC-2, "The hours" is ' +
      'not met: the film shows weekdays only.'))), quoteLine('AC-2', EVIDENCE, AC2));
    exactly(mode(fixture(), 'verification', verificationFile(reason('AC-3, "The closed day" ' +
      'has no film: the setup failed.'))), quoteLine('AC-3', REASON, AC3));
  }
  // A quote as the criteria have it passes in any line, also wrapped, with a full stop at the
  // end, or in prose; the check reads no other part of the text.
  for (const doc of [
    evidence(`${CR2}: the film shows it.`),
    evidence(`The film shows the hours, so ac-2, "${AC2}." is met.`),
    evidence('AC-2 is met.'),
    reason(`AC-3, "${AC3.replace(' is closed', '\n  is closed')}" has no film.`),
    reason(`AC-3, "${AC3}." has no film.`),
    // Markdown around the id and its quote, a link, and 's after the quote.
    evidence(`**${CR2}**: met, see "the film".`),
    evidence(`[${CR2}](https://example.com/film)'s state is met.`),
    evidence(`_${CR2}_: met.`),
    // An id that the criteria do not have, and an id inside a longer word.
    evidence('AC-9, "A criterion that the criteria do not have": met.'),
    evidence('xac-2, "The hours" and foo-AC-2, "The hours" are no ids.'),
  ]) {
    passes(push(fixture(), 'verification', verificationFile(doc)), 'verification');
  }
  const wrong = (doc, line) => exactly(push(fixture(), 'verification', verificationFile(doc)),
    line);
  const hours = quoteLine('AC-2', EVIDENCE, AC2);
  // Markdown around a wrong quote, in bold or italics, does not hide it.
  wrong(evidence('**AC-2, "The hours"**: met.'), hours);
  wrong(evidence('_AC-2, "The hours"_: met.'), hours);
  // A wrapped wrong quote, and one line for two wrong quotes of one criterion.
  wrong(reason('AC-3, "The closed\n  day" has no film.'), quoteLine('AC-3', REASON, AC3));
  wrong(evidence('AC-2, "The hours": met, as AC-2, "The hours" was.'), hours);
  // A quote that starts with the words and goes on is wrong.
  wrong(evidence(`AC-2, "${AC2} and more": met.`), hours);
  // A quote inside the first sentence stays in the words, at its start, in its middle and at
  // its end, also with a full stop after it.
  for (const sentence of ['"Export" saves a CSV file', 'The "Export" button saves a CSV file',
    'The reply says "Open every day"']) {
    const folder = withAc2(sentence);
    for (const end of ['', '.']) {
      passes(push(folder, 'verification', verificationFile(evidence(`AC-2, "${sentence}${end}": ` +
        'met.'))), 'verification');
    }
    exactly(push(folder, 'verification', verificationFile(evidence('AC-2, "The "Export": met.'))),
      quoteLine('AC-2', EVIDENCE, sentence));
  }
});

// withAc2 returns a fixture whose approved criteria give ac-2 the one sentence sentence, and
// with make, a fixture of another kind, such as inVerify.
function withAc2(sentence, make = fixture) {
  const folder = make();
  recriteria(folder, 1, (list) => { criterionOf(list, 'ac-2').text = `${sentence}.`; });
  return folder;
}

test('verification: the evidence of a met demo criterion names its scenario', () => {
  const demo = (text, state = 'met') => verified((doc) => {
    Object.assign(doc.matrix[1], { state, evidence: text });
  });
  for (const mode of [push, check]) {
    for (const ok of ['Pictures: scenario-2', 'Demo video: scenario-12', 'Pictures: scenario-2.',
      'Demo video: scenario-1, step 2 passed.']) {
      passes(mode(fixture(), 'verification', verificationFile(demo(ok))), 'verification');
    }
    // A form that Qory Apiary does not link: other words, no id, a scenario number past 99, and
    // an id that goes on.
    for (const bad of ['Pictures of scenario 2', 'Demo: scenario-2', 'Film: demo-video scenario-2',
      'Pictures: scenario 2', 'Pictures: scenario-100', 'Demo video: scenario-2x',
      'The film shows it.']) {
      exactly(mode(fixture(), 'verification', verificationFile(demo(bad))),
        'Write the evidence of ac-2 as "Demo video: scenario-N" or "Pictures: scenario-N".\n' +
        `${EVIDENCE} is "${bad}".`);
    }
    // A criterion that a demo failed to prove has plain evidence, and a Tests criterion any.
    passes(mode(fixture(), 'verification', verificationFile(demo('The film shows weekdays only.',
      'not_met'))), 'verification');
    passes(mode(fixture(), 'verification', verificationFile(verified((doc) => {
      doc.matrix[2].evidence = 'Pictures of scenario 2';
    }))), 'verification');
  }
});

// recorded writes the record of matrix at the place that check verification reads, for the
// criteria of VERIFICATION: ac-1, ac-2 and ac-4 as in record, ac-3 not verified.
function recorded(folder, change = () => {}) {
  const record = { commit: C2, lock: 1, matrix: [{ criterion: 'ac-1', state: 'met' },
    { criterion: 'ac-2', state: 'met' }, { criterion: 'ac-4', state: 'met' }],
  not_verified: ['ac-3'] };
  change(record);
  fs.mkdirSync(path.join(folder, '.reports'), { recursive: true });
  write(folder, '.reports/matrix-record.json', record);
  return folder;
}

test('verification: in a check, no state is above the record of matrix', () => {
  const file = verificationFile(VERIFICATION);
  passes(check(recorded(fixture()), 'verification', file), 'verification');
  // A state below the record passes: met becomes not met, and not met becomes not verified.
  passes(check(recorded(fixture()), 'verification', verificationFile(verified((doc) => {
    doc.matrix[2].state = 'not_met';
    doc.not_verified.push({ criterion: 'ac-1', reason: 'The film did not record.' });
    doc.matrix.splice(0, 1);
  }))), 'verification');
  // Met above not met, and a row above not verified, are refused.
  exactly(check(recorded(fixture(), (record) => { record.matrix[2].state = 'not_met'; }),
    'verification', file),
  'Set the state of ac-4 in verification.json to not_met, or run matrix again.\n' +
  'The record of matrix has ac-4 as not_met.');
  exactly(check(recorded(fixture(), (record) => {
    record.matrix.pop();
    record.not_verified.push('ac-4');
  }), 'verification', file),
  'Put ac-4 in not_verified of verification.json, or run matrix again.\n' +
  'The record of matrix has no result for ac-4.');
  // A criterion that the record lacks counts as not verified.
  exactly(check(recorded(fixture(), (record) => { record.matrix.pop(); }), 'verification', file),
    'Put ac-4 in not_verified of verification.json, or run matrix again.\n' +
    'The record of matrix has no result for ac-4.');
  // A failed scenario of the record stays in failed_scenarios: one that the file lacks is a
  // finding, and one that the file has passes.
  const failing = (record) => { record.failed_scenarios = ['scenario-2']; };
  exactly(check(recorded(fixture(), failing), 'verification', file),
    'Put "scenario-2" back in failed_scenarios of verification.json, or run matrix again.\n' +
    'The record of matrix has "scenario-2" as a failed scenario.');
  passes(check(recorded(fixture(), failing), 'verification', verificationFile(verified((doc) => {
    doc.failed_scenarios = [{ scenario: 'scenario-2', cause: 'The demo failed in step 2.' }];
  }))), 'verification');
  // A record of another commit gives no ceiling.
  exactly(check(recorded(fixture(), (record) => { record.commit = C1; }), 'verification', file),
    'Run matrix again, or set target_version of verification.json to the commit of its record.' +
    `\nThe record of matrix is of "${C1}".`);
  // A push has no record to read.
  passes(push(recorded(fixture(), (record) => { record.matrix[2].state = 'not_met'; }),
    'verification', file), 'verification');
  passes(push(fixture(), 'verification', file), 'verification');
});

test('verification: a check with no record of matrix, or an unreadable one, is a finding', () => {
  const file = verificationFile(VERIFICATION);
  exactly(checkBare(fixture(), 'verification', file),
    'Run matrix --version <N> to write .reports/matrix-record.json.\n' +
    '.reports/matrix-record.json does not exist. A state in verification.json needs the record ' +
    'of matrix.');
  const unreadable = (text) => {
    const folder = fixture();
    fs.mkdirSync(path.join(folder, '.reports'), { recursive: true });
    write(folder, '.reports/matrix-record.json', text);
    return checkBare(folder, 'verification', file);
  };
  for (const text of ['not json', '[]', '{"commit": 5, "matrix": []}',
    JSON.stringify({ commit: C2 }), '']) {
    exactly(unreadable(text),
      'Run matrix --version <N> to write .reports/matrix-record.json.\n' +
      '.reports/matrix-record.json is not a record that matrix writes. A state in ' +
      'verification.json needs the record of matrix.');
  }
});

// ---- walkthrough ----------------------------------------------------------------------------

const walkthroughFile = (md) => ['walkthrough.md', md];

// inVerify returns a fixture with VERIFICATION as verification version 1.
function inVerify() {
  const folder = fixture();
  version(folder, 'verification', 'main', 1, 'verification.json', VERIFICATION);
  return withList(() => {}, folder);
}

// withList returns folder, by default a new fixture with VERIFICATION, with the record of the
// verb files, CHANGED_FILES after change, a function of a copy of it. A fixture of
// inVerify has the record of CHANGED_FILES, the list of the commit that VERIFICATION has.
function withList(change = () => {}, folder = null) {
  const root = folder || inVerify();
  const doc = clone(CHANGED_FILES);
  change(doc);
  fs.mkdirSync(path.join(root, '.reports'), { recursive: true });
  write(root, '.reports/changed-files.json', doc);
  return root;
}

const doneWith = (change) => walkthroughFile(change(WALKTHROUGH));

// fileOf returns a record entry for a changed file.
const fileOf = (name, extra = {}) => ({ path: name, status: 'M', old_path: null,
  similarity: null, generated: false, binary: false, added: 1, deleted: 0, ...extra });

// The sample walkthrough, with its record, its criterion and its verified commit.
const EXAMPLE = fs.readFileSync(path.join(__dirname, 'testdata', 'walkthrough-sample.md'), 'utf8');
const EXAMPLE_COMMIT = `4e1c9b0${'0'.repeat(33)}`;
function exampleFolder() {
  const folder = fixture();
  recriteria(folder, 1, (list) => {
    list.splice(1);
    list[0].text = 'A member downloads a CSV of their invoices.';
  });
  version(folder, 'verification', 'main', 1, 'verification.json', verified((doc) => {
    doc.target_version = EXAMPLE_COMMIT;
    doc.matrix = [{ criterion: 'ac-1', state: 'met', evidence: 'Demo video: scenario-1' }];
    doc.not_verified = [];
  }));
  fs.mkdirSync(path.join(folder, '.reports'), { recursive: true });
  write(folder, '.reports/changed-files.json', { base: C1, head: EXAMPLE_COMMIT,
    changed_lines: 212,
    files: [...['lib/invoices/export.ex', 'test/invoices/export_test.exs']
      .map((name) => fileOf(name, { status: 'A' })),
    ...['lib/web/invoice_controller.ex', 'lib/web/invoices_page.ex', 'priv/gettext/default.pot']
      .map((name) => fileOf(name))] });
  return folder;
}

test('walkthrough: the worked sample passes check and push', () => {
  for (const mode of [check, push]) {
    passes(mode(exampleFolder(), 'walkthrough', walkthroughFile(EXAMPLE)), 'walkthrough');
  }
});

test('walkthrough: the walkthrough passes check and push', () => {
  passes(push(withList(), 'walkthrough', walkthroughFile(WALKTHROUGH)), 'walkthrough');
  passes(check(withList(), 'walkthrough', walkthroughFile(WALKTHROUGH)), 'walkthrough');
  // A full commit in the header is a commit that starts the verified commit too.
  passes(check(withList(), 'walkthrough', doneWith((md) => md.replace(
    `Commit ${C2.slice(0, 7)}`, `Commit ${C2}`))), 'walkthrough');
});

test('walkthrough: in a run, ## Criteria is of the version that matrix judges', () => {
  // Catches: check walkthrough reading the target of the criteria while matrix judges the
  // verification against the version that the lock that qory ran locks.
  const root = withList();
  // The launch snapshot: the approved criteria version 1, and lock 1, which qory ran.
  const start = path.join(tmp, `start-${++folders}`);
  fs.cpSync(root, start, { recursive: true });
  const lock = `${JSON.stringify({ criteria: { version: 1 }, checks: [] })}\n`;
  fs.mkdirSync(path.join(start, 'acceptance-lock', 'main', 'v1'), { recursive: true });
  write(start, 'acceptance-lock/main/v1/acceptance-lock.json', lock);
  const steps = path.join(tmp, `steps-${++folders}`);
  fs.mkdirSync(steps);
  write(steps, 'source.json', { artifact: 'acceptance-lock', version: 1,
    file: 'acceptance-lock.json',
    sha256: crypto.createHash('sha256').update(lock).digest('hex') });
  // A person stored version 2 after the launch, which adds ac-5: the target of the criteria.
  listed(root, 'acceptance-criteria', 2, 'av_ac2', { writer: PERSON, at: LATER });
  version(root, 'acceptance-criteria', 'main', 2, 'acceptance-criteria.json', criteriaDoc(
    (list) => list.push({ id: 'ac-5', text: 'The reply has a footer.', check: 'Tests' })));
  write(root, 'walkthrough.md', WALKTHROUGH);
  const file = path.join(root, 'walkthrough.md');
  // Outside a run, the check reads the target, version 2, so ac-5 lacks a row.
  const outside = call({ cwd: tmp, artifacts: [root] }, ['check', 'walkthrough', file]);
  assert.equal(outside.status, 1, outside.out);
  assert.match(outside.out, /^Add the row AC-5 to ## Criteria of walkthrough\.md\./);
  // In the run, it reads version 1, as matrix does.
  const home = path.join(tmp, `home-${++folders}`);
  fs.mkdirSync(path.join(home, 'modules'), { recursive: true });
  for (const name of ['core', 'software-factory']) {
    fs.symlinkSync(path.join(MODULES, name), path.join(home, 'modules', name));
  }
  fs.writeFileSync(path.join(home, 'inputs.json'), JSON.stringify({ qory: { run_id: 'run_1',
    harness_extensions: {}, start_commits: [], start_artifacts: start,
    step_results: steps } }));
  passes(call({ cwd: tmp, artifacts: [root], plugin: path.join(home, 'modules', 'core') },
    ['check', 'walkthrough', file]), 'walkthrough');
});

// personVersion2 adds to root version 2 of the acceptance criteria, which a person stored
// after the approved version 1 and which adds ac-5: the target of the criteria. It returns
// root.
function personVersion2(root) {
  listed(root, 'acceptance-criteria', 2, 'av_ac2', { writer: PERSON, at: LATER });
  version(root, 'acceptance-criteria', 'main', 2, 'acceptance-criteria.json', criteriaDoc(
    (list) => list.push({ id: 'ac-5', text: 'The reply has a footer.', check: 'Tests' })));
  return root;
}

// judged lists verification version number of root in its index.json, stored by an earlier
// run, with VERIFICATION at the criteria version criteria as its file. It returns root.
function judged(root, number, criteria) {
  listed(root, 'verification', number, `av_ver${number}`);
  version(root, 'verification', 'main', number, 'verification.json',
    verified((doc) => { doc.criteria_version = criteria; }));
  return root;
}

// runHome returns the plugin folder of a new harness home whose inputs.json has qory, the
// members of a run besides run_id.
function runHome(qory = {}) {
  const home = path.join(tmp, `home-${++folders}`);
  fs.mkdirSync(path.join(home, 'modules'), { recursive: true });
  for (const name of ['core', 'software-factory']) {
    fs.symlinkSync(path.join(MODULES, name), path.join(home, 'modules', name));
  }
  fs.writeFileSync(path.join(home, 'inputs.json'), JSON.stringify({ qory: { run_id: 'run_1',
    harness_extensions: {}, start_commits: [], ...qory } }));
  return path.join(home, 'modules', 'core');
}

// unread returns the members of qory for a launch snapshot that launchCriteria cannot read:
// a folder with no index.json, and step results with no source.json.
function unread() {
  const empty = path.join(tmp, `empty-${++folders}`);
  fs.mkdirSync(empty);
  return { start_artifacts: empty, step_results: empty };
}

// offline runs end --offline of the run run_this1 on files, [name, value] pairs written to
// the top of a new copy of the artifact folder, with the .reports folder of root. The store
// has index.json of root with only the artifacts of acceptance-criteria and verification, and
// each version of them. It returns the result with drafts, the lines of each finding joined.
function offline(root, files, deps = {}) {
  const artifacts = path.join(tmp, `copy-${++folders}`);
  const store = path.join(tmp, `store-${++folders}`);
  const out = path.join(tmp, `out-${++folders}`);
  for (const dir of [artifacts, store, out]) fs.mkdirSync(dir);
  fs.cpSync(path.join(root, '.reports'), path.join(artifacts, '.reports'), { recursive: true });
  for (const [name, value] of files) write(artifacts, name, value);
  const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
  const types = ['acceptance-criteria', 'verification'];
  index.artifacts = index.artifacts.filter((one) => types.includes(one.type));
  write(store, 'index.json', index);
  for (const type of types) {
    fs.cpSync(path.join(root, type), path.join(store, type), { recursive: true });
  }
  write(tmp, `verdict-${folders}.json`, { verdict: 'passed' });
  return call({ cwd: tmp, env: { HOME: '/tmp' }, home: '/tmp', ...deps }, ['end', '--offline',
    '--artifacts', artifacts, '--store', store, '--verdict',
    path.join(tmp, `verdict-${folders}.json`), '--out', out, '--run', 'run_this1']);
}

// hasLine reports whether a line or a finding of result matches pattern.
const hasLine = (result, pattern) => [...result.lines, ...result.findings]
  .some((line) => pattern.test(line));

test('walkthrough: a push and end --offline check ## Criteria only for the version that ' +
  'the newest verification judged', () => {
  // Catches: a push or an end check that asks for the rows of a version that a person stored
  // after matrix judged, so that Verify cannot push its walkthrough.
  const AC5 = /^Add the row AC-5 to ## Criteria of walkthrough\.md\./;
  const older = personVersion2(judged(withList(), 1, 1));
  passes(push(older, 'walkthrough', walkthroughFile(WALKTHROUGH)), 'walkthrough');
  const ended = offline(older, [walkthroughFile(WALKTHROUGH)]);
  assert.equal(ended.status, 0, ended.out);
  // The newest verification judged version 2, so both ask for the row of ac-5.
  const same = judged(personVersion2(judged(withList(), 1, 1)), 2, 2);
  fails(push(same, 'walkthrough', walkthroughFile(WALKTHROUGH)), AC5);
  const asked = offline(same, [walkthroughFile(WALKTHROUGH)]);
  assert.ok(hasLine(asked, AC5), asked.out);
});

test('verification: end --offline compares no criteria_version', () => {
  // The store has version 2, which a person stored after matrix judged version 1.
  // Catches: an end check after the session that refuses the verification of the run.
  const root = recorded(personVersion2(withList()));
  const doc = verified();
  const SET = /set criteria_version of verification\.json/;
  const ended = offline(root, [verificationFile(doc)]);
  assert.ok(!hasLine(ended, SET), ended.out);
  assert.equal(ended.status, 0, ended.out);
  // It checks the rows when the file has the version of the store: ac-5 has no row.
  const second = offline(root, [verificationFile({ ...doc, criteria_version: 2 })]);
  assert.equal(second.status, 1, second.out);
  assert.ok(hasLine(second, /^Add ac-5 to matrix or to not_verified of verification\.json\./),
    second.out);
  // The check in the session compares it.
  fails(checkBare(root, 'verification', verificationFile(doc)), SET);
});

test('verification and walkthrough: a push and end --offline read no launch snapshot', () => {
  // Their containers have none. The harness home here has one that launchCriteria cannot
  // read, so a read of it stops the check with exit 3.
  // Catches: a push or an end check that reads qory.start_artifacts of a home that has it.
  const plugin = runHome(unread());
  const plain = runHome();
  for (const [type, file] of [['verification', verificationFile(VERIFICATION)],
    ['walkthrough', walkthroughFile(WALKTHROUGH)]]) {
    // For the verification, no index.json lists the one of the fixture, so its draft is a
    // changed one, which end --offline checks. The walkthrough needs a stored verification.
    const root = type === 'verification' ? recorded(withList()) : judged(withList(), 1, 1);
    const store = pushStore(root, type);
    const folder = path.join(tmp, `files-${++folders}`);
    fs.mkdirSync(folder);
    write(folder, file[0], file[1]);
    passes(call({ cwd: store, artifacts: [], plugin }, ['push', type,
      path.join(folder, file[0])]), type);
    const ended = offline(root, [file], { plugin });
    const without = offline(root, [file], { plugin: plain });
    assert.deepEqual(ended.lines, without.lines, ended.out);
    assert.equal(ended.status, 0, ended.out);
    // end --offline checked the draft: one with a finding fails.
    const broken = type === 'verification'
      ? verificationFile({ ...VERIFICATION, target_version: 'main' })
      : walkthroughFile(WALKTHROUGH.replace('## Criteria', '## Rows'));
    assert.equal(offline(root, [broken], { plugin }).status, 1, type);
    // The check in the session reads it.
    write(root, file[0], file[1]);
    const checked = call({ cwd: tmp, artifacts: [root], plugin },
      ['check', type, path.join(root, file[0])]);
    assert.equal(checked.status, 3, checked.out);
    assert.equal(checked.lines[0], 'Report to a member: the step results lack source.json, ' +
      'the lock that qory ran.');
  }
});

test('walkthrough: the title and one header line with the start of the verified commit', () => {
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace(
    '# Walkthrough: New support hours\n', ''))),
  /^Start walkthrough.md with "# Walkthrough: <title>"\. It starts with "Commit a1b2c3d/);
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace('# Walkthrough:', '# Review:'))),
    /^Start walkthrough.md with "# Walkthrough: <title>"\./);
  const line = /^Start the second line of walkthrough.md with "Commit <7 or more hex digits>"\./;
  for (const header of ['Commit a1b2c3 · 4 files', 'Commit A1B2C3D', '4 files · 41 lines', 'Commit']) {
    fails(check(withList(), 'walkthrough', doneWith((md) => md.replace(
      /Commit a1b2c3d[^\n]*/, header))), line);
  }
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace(
    '\n## What', '\nA third line.\n\n## What'))),
  /^Put only the title and one header line before the first ## heading of walkthrough\.md\./);
  // A commit that does not start the verified commit, and one that is longer than it.
  for (const commit of ['b1b2c3d', `${C2}0`]) {
    for (const mode of [check, push]) {
      fails(mode(withList(), 'walkthrough', doneWith((md) => md.replace(
        `Commit ${C2.slice(0, 7)}`, `Commit ${commit}`))),
      /^Set the commit of the header of walkthrough\.md to a1b2c3d4e5f6\.$/);
    }
  }
});

test('walkthrough: the five sections in their order, with the order rule in the heading', () => {
  const pattern = /^Give walkthrough\.md its 5 sections, in their order\./;
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace('## Risk on merge',
    '## Risks'))), pattern);
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace('## Not checked\n\nNothing.\n',
    ''))), pattern);
  fails(check(withList(), 'walkthrough', doneWith((md) => `${md}\n## More\n\nText.\n`)), pattern);
  const [head, ...rest] = WALKTHROUGH.split('\n## ');
  fails(check(withList(), 'walkthrough', walkthroughFile(
    [head, rest[1], rest[0], ...rest.slice(2)].join('\n## '))), pattern);
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace(
    '## Changes, in build order: reply, then job', '## Changes'))),
  /^Write the order rule in the heading of ## Changes of walkthrough\.md\./);
});

test('walkthrough: ## What and why has at most 120 words, and its claims have sources', () => {
  const words = (count) => Array.from({ length: count }, () => 'word').join(' ');
  const base = WALKTHROUGH.replace(/## What and why\n[^]*?\n\n## Changes/, (all) => all);
  const own = (count) => doneWith((md) => md.replace(/- Not chosen: [^\n]*\n/,
    `- Not chosen: ${words(count)}.\n`));
  // The rest of the section has 49 words, so 70 more fill it to 120 and 71 go over.
  const rest = base.match(/## What and why\n([^]*?)\n\n## Changes/)[1]
    .replace(/- Not chosen: [^\n]*\n/, '').trim().split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w))
    .length;
  const room = 120 - rest - 2;
  passes(check(withList(), 'walkthrough', own(room - 1)), 'walkthrough');
  passes(check(withList(), 'walkthrough', own(room)), 'walkthrough');
  fails(check(withList(), 'walkthrough', own(room + 1)),
    /^Cut ## What and why of walkthrough\.md to 120 words: it has 121\.$/);
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace(/## What and why\n[^]*?\n\n## Changes/,
    '## What and why\n\n## Changes'))), /^Write ## What and why of walkthrough\.md:/);
  // "Not chosen" needs no source, the other claims do.
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace(' `jobs/corrected-reply.ts:24`',
    ''))), /^End the Shortcoming claim of ## What and why of walkthrough\.md with its source\./);
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace(' (matrix row AC-1)', ''))),
    /^End the Problem claim of ## What and why/);
  for (const source of ['`a.ts:12-18`.', '(matrix row AC-3)']) {
    passes(check(withList(), 'walkthrough', doneWith((md) => md.replace(
      ' `jobs/corrected-reply.ts:24`', ` ${source}`))), 'walkthrough');
  }
});

test('walkthrough: ## What and why has one bullet each for Problem, Approach, Not chosen, Shortcoming', () => {
  const without = (label) => doneWith((md) => md.replace(new RegExp(`- ${label}: [^\\n]*\\n`), ''));
  for (const label of ['Problem', 'Approach', 'Not chosen', 'Shortcoming']) {
    fails(check(withList(), 'walkthrough', without(label)), new RegExp(
      `^Add the bullet "- ${label}:" to ## What and why of walkthrough\\.md\\. The section has no such bullet\\.$`));
  }
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace('- Not chosen:',
    '- Approach: again `jobs/corrected-reply.ts:10`\n- Not chosen:'))),
  /^Give ## What and why of walkthrough\.md one "- Approach:" bullet\. The section has 2\.$/);
  // Another bullet, a bullet with no label text, and a line that is no bullet are never checked
  // for a source, so each is a finding.
  for (const line of ['- Also: more', '- Problem:', 'More text.']) {
    fails(check(withList(), 'walkthrough', doneWith((md) => md.replace('- Not chosen:',
      `${line}\n- Not chosen:`))), /^Write each line of ## What and why of walkthrough\.md as a labelled bullet\./);
  }
  // "Not chosen" needs no source, and may say that no other way was considered.
  passes(check(withList(), 'walkthrough', doneWith((md) => md.replace(/- Not chosen: [^\n]*\n/,
    '- Not chosen: none.\n'))), 'walkthrough');
});

test('walkthrough: a long claim takes time in proportion to its length', () => {
  for (const word of ['a', 'a:1', '`a', '(matrix row ac-1 ']) {
    const long = `- Problem: ${word.repeat(Math.ceil(250000 / word.length))} x`;
    const started = process.hrtime.bigint();
    fails(check(withList(), 'walkthrough', doneWith((md) => md.replace(
      /- Problem: [^\n]*/, long))), /^(?:End the Problem claim|Cut ## What and why)/);
    assert.ok(process.hrtime.bigint() - started < 2000000000n, `${word}: over 2 s`);
  }
});

// groupsOf returns WALKTHROUGH with ## Changes of count numbered groups, each with one file
// that CHANGED_FILES lists, and a record with those files.
function manyGroups(count) {
  const names = Array.from({ length: count }, (_, at) => `src/part-${at + 1}.ts`);
  const body = names.map((name, at) => `### ${at + 1}. Part ${at + 1}\n- \`${name}\` (changed): part ${at + 1}.\n`)
    .join('\n');
  const folder = withList((doc) => {
    doc.files = names.map((name) => fileOf(name));
    doc.changed_lines = 50;
  });
  const row = (id) => `| ${id} | 1 | matrix row ${id.slice(0, 4)} |`;
  void row;
  return { folder, md: WALKTHROUGH.replace(/## Changes, in [^]*?\n## Criteria/,
    `## Changes, in the order of the parts\n\n${body}\n## Criteria`) };
}

test('walkthrough: at most 7 groups, each a numbered heading, then Other changes', () => {
  const seven = manyGroups(7);
  passes(check(seven.folder, 'walkthrough', walkthroughFile(seven.md)), 'walkthrough');
  const eight = manyGroups(8);
  fails(check(eight.folder, 'walkthrough', walkthroughFile(eight.md)),
    /^Cut ## Changes of walkthrough\.md to 7 groups: it has 8\.$/);
  const heading = /^Write the groups of ## Changes of walkthrough\.md as "### <N>\. <name>", then "### Other changes"\./;
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace('### 2. Corrected',
    '### 3. Corrected'))), heading);
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace('### 2. Corrected',
    '### Corrected'))), heading);
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace(
    '### Other changes\n- `package-lock.json` (changed): generated.\n',
    '### Other changes\n- `package-lock.json` (changed): generated.\n\n### 3. Late\n'))), heading);
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace('### 1. Saved reply',
    'Text before the groups.\n\n### 1. Saved reply'))),
  /^Put each file of ## Changes of walkthrough\.md under a ### group heading\./);
});

test('walkthrough: a purpose of at most 2 sentences, and one line per file', () => {
  const purpose = (text) => doneWith((md) => md.replace('The reply lists the new hours and the closed day.',
    text));
  passes(check(withList(), 'walkthrough', purpose('One. Two.')), 'walkthrough');
  fails(check(withList(), 'walkthrough', purpose('One. Two. Three.')),
    /^Cut the purpose of ### 1\. Saved reply to 2 sentences: it has 3\.$/);
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace(
    '`replies/delayed-order.md:3`', '`replies/delayed-order.md:3`\n  The second line of the file.'))),
  /^Put each file of ### 1\. Saved reply of walkthrough\.md on one line\./);
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace(
    '- `tests/corrected-reply.test.ts` (new): 4 cases.',
    '- `tests/corrected-reply.test.ts` (new): 4 cases.\n- 4 test cases.'))),
  /^Start each file line of ### 2\. Corrected reply job with its path in backticks\./);
});

test('walkthrough: each changed file is in one group, and no other file is', () => {
  for (const mode of [check, push]) {
    fails(mode(withList(), 'walkthrough', doneWith((md) => md.replace(
      '- `tests/corrected-reply.test.ts` (new): 4 cases.\n', ''))),
    /^Add "tests\/corrected-reply\.test\.ts" to a group of ## Changes of walkthrough\.md\.$/);
    fails(mode(withList(), 'walkthrough', doneWith((md) => md.replace(
      '- `tests/corrected-reply.test.ts` (new): 4 cases.\n',
      '- `tests/corrected-reply.test.ts` (new): 4 cases.\n- `jobs/corrected-reply.ts` (new): again.\n'))),
    /^List "jobs\/corrected-reply\.ts" in one group of walkthrough\.md\. It is in 2 groups\.$|^List "jobs\/corrected-reply\.ts" in one group of walkthrough\.md\./);
    fails(mode(withList(), 'walkthrough', doneWith((md) => md.replace(
      '- `tests/corrected-reply.test.ts` (new): 4 cases.\n',
      '- `tests/corrected-reply.test.ts` (new): 4 cases.\n- `src/extra.ts` (new): extra.\n'))),
    /^Remove "src\/extra\.ts" from ## Changes of walkthrough\.md\.$/);
  }
  // A binary file and a deleted file are files of the change too.
  const more = withList((doc) => {
    doc.files.push(fileOf('logo.png', { status: 'A', binary: true }),
      fileOf('old/file.ts', { status: 'D', added: 0, deleted: 9 }));
    doc.changed_lines += 9;
  });
  passes(check(more, 'walkthrough', doneWith((md) => md.replace('### Other changes',
    '### Other changes\n- `logo.png` (new): a logo.\n- `old/file.ts` (deleted): gone.'))), 'walkthrough');
  fails(check(more, 'walkthrough', walkthroughFile(WALKTHROUGH)),
    /^Add "logo\.png" to a group of ## Changes of walkthrough\.md\.$/);
});

test('walkthrough: the word in parentheses of a file line fits the change', () => {
  const line = '- `replies/delayed-order.md` (changed):';
  const word = (text) => doneWith((md) => md.replace(line, line.replace('(changed)', text)));
  for (const mode of [check, push]) {
    fails(mode(withList(), 'walkthrough', word('(new)')),
      /^Write \(changed\) after "replies\/delayed-order\.md" in walkthrough\.md\. The line has \(new\), and \.reports\/changed-files\.json lists the file as changed\.$/);
    fails(mode(withList(), 'walkthrough', word('(added)')),
      /^Write new, changed, deleted or moved after "replies\/delayed-order\.md" in walkthrough\.md\. The text in parentheses is \(added\)\.$/);
  }
  passes(check(withList(), 'walkthrough', word('(Changed)')), 'walkthrough');
  // A line with no word in parentheses has the finding too, and spaces before the parentheses
  // do not hide the word.
  const bare = doneWith((md) => md.replace(line, '- `replies/delayed-order.md`:'));
  for (const mode of [check, push]) {
    fails(mode(withList(), 'walkthrough', bare),
      /^Write new, changed, deleted or moved after "replies\/delayed-order\.md" in walkthrough\.md\. The line has no word in parentheses after the path\.$/);
  }
  const spaced = (text) => doneWith((md) => md.replace(line,
    `- \`replies/delayed-order.md\`  ${text}:`));
  fails(check(withList(), 'walkthrough', spaced('(new)')),
    /^Write \(changed\) after "replies\/delayed-order\.md" in walkthrough\.md\./);
  passes(check(withList(), 'walkthrough', spaced('(changed)')), 'walkthrough');
  // Only one of the four words stands in the parentheses, whatever follows them.
  for (const text of ['(new file)', '(changed, moved)', '()']) {
    fails(check(withList(), 'walkthrough', word(text)),
      /^Write new, changed, deleted or moved after "replies\/delayed-order\.md" in walkthrough\.md\./);
  }
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace(
    '`replies/delayed-order.md` (changed): the hours and the closed day.', '`replies/delayed-order.md` (new).'))),
  /^Write \(changed\) after "replies\/delayed-order\.md" in walkthrough\.md\./);
  passes(check(withList(), 'walkthrough', doneWith((md) => md.replace(
    '`replies/delayed-order.md` (changed): the hours and the closed day.', '`replies/delayed-order.md` (changed).'))),
  'walkthrough');
  // A long path is cut, so that the first line keeps to 100 characters.
  const long = `src/${'deep/'.repeat(14)}reply.md`;
  const far = withList((doc) => { doc.files[0].path = long; });
  const at = (text) => doneWith((md) => md.replace(line, line.replace('(changed)', text))
    .replaceAll('replies/delayed-order.md', long));
  fails(check(far, 'walkthrough', at('(new)')), /^Write \(changed\) after "src\/deep\/.*\.\.\..*reply\.md" in /);
  fails(check(far, 'walkthrough', at('(added)')),
    /^Write new, changed, deleted or moved after "src\/deep\/.*\.\.\..*reply\.md" in /);
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace(
    '- `jobs/corrected-reply.ts` (new):', '- `jobs/corrected-reply.ts` (changed):'))),
  /^Write \(new\) after "jobs\/corrected-reply\.ts" in walkthrough\.md\. The line has \(changed\), and \.reports\/changed-files\.json lists the file as new\.$/);
  // A deleted file is deleted, and a moved file with a change is moved or changed.
  const more = (similarity) => withList((doc) => {
    doc.files.push(fileOf('old/file.ts', { status: 'D', added: 0, deleted: 9 }),
      fileOf('new/place.ts', { status: 'R', old_path: 'old/place.ts', similarity }));
  });
  const lines = (gone, moved) => doneWith((md) => md.replace('### Other changes',
    `### Other changes\n- \`old/file.ts\` (${gone}): gone.\n- \`new/place.ts\` (${moved}): moved.`));
  for (const moved of ['moved', 'changed']) {
    passes(check(more(97), 'walkthrough', lines('deleted', moved)), 'walkthrough');
  }
  passes(check(more(100), 'walkthrough', lines('deleted', 'moved')), 'walkthrough');
  fails(check(more(100), 'walkthrough', lines('deleted', 'changed')),
    /^Write \(moved\) after "new\/place\.ts" in walkthrough\.md\. The line has \(changed\), and \.reports\/changed-files\.json lists the file as moved with no change\.$/);
  fails(check(more(97), 'walkthrough', lines('changed', 'moved')),
    /^Write \(deleted\) after "old\/file\.ts" in walkthrough\.md\. The line has \(changed\), and \.reports\/changed-files\.json lists the file as deleted\.$/);
  // With no list of changed files, a push checks the four words only.
  const none = inVerify();
  fs.rmSync(path.join(none, '.reports', 'changed-files.json'));
  passes(push(none, 'walkthrough', word('(new)')), 'walkthrough');
  fails(push(none, 'walkthrough', word('(added)')), /^Write new, changed, deleted or moved after "replies\/delayed-order\.md" in /);
});

test('walkthrough: a source at the end of a file line is a path:line or a matrix row', () => {
  const end = '`replies/delayed-order.md:3`';
  const ending = (text) => doneWith((md) => md.replace(end, text));
  for (const text of ['`replies/delayed-order.md:L3`', '`replies/delayed-order.md:0`',
    '`replies/delayed-order.md:3-`', '(`replies/delayed-order.md:L3`).', '(matrix row 2)',
    'matrix row AC']) {
    for (const mode of [check, push]) {
      fails(mode(withList(), 'walkthrough', ending(text)),
        /^End the line of "replies\/delayed-order\.md" in walkthrough\.md with a path:line or a matrix row\. The line is /);
    }
  }
  for (const text of ['`replies/delayed-order.md:3-4`', '`replies/delayed-order.md:3`.',
    '(matrix row AC-1)', 'matrix row AC-1.', '(matrix row AC-1).',
    '(`replies/delayed-order.md:3`).']) {
    passes(check(withList(), 'walkthrough', ending(text)), 'walkthrough');
  }
  // A line with no source, or one that ends with a code span with no colon, has no finding:
  // whether it needs a source is the reviewer's.
  passes(check(withList(), 'walkthrough', ending('')), 'walkthrough');
  for (const text of ['`HOURS`', 'returns `:ok`.', 'moves it to `Billing::Export`',
    'links `https://help.example.com/hours`', 'adds a matrix row', 'sorts matrix row cells',
    'sets `app.config:timeout`', 'sets `app.config:timeout`.', 'sets `app.config:LOG_LEVEL`',
    'sets `settings.py:LOGGING`.', 'calls `a.b:Load`']) {
    passes(check(withList(), 'walkthrough', ending(text)), 'walkthrough');
  }
});

test('walkthrough: a moved or generated file is under Other changes', () => {
  const moved = (similarity) => withList((doc) => {
    doc.files.push(fileOf('new/place.ts', { status: 'R', old_path: 'old/place.ts', similarity }));
  });
  const under = (where) => doneWith((md) => md.replace(
    where === 'group' ? '- `tests/corrected-reply.test.ts` (new): 4 cases.'
      : '- `package-lock.json` (changed): generated.',
    `${where === 'group' ? '- `tests/corrected-reply.test.ts` (new): 4 cases.' : '- `package-lock.json` (changed): generated.'}\n- \`new/place.ts\` (moved): moved.`));
  fails(check(moved(100), 'walkthrough', under('group')),
    /^Put "new\/place\.ts" under ### Other changes of walkthrough\.md\. It is moved with no change\.$/);
  passes(check(moved(100), 'walkthrough', under('other')), 'walkthrough');
  // A rename with a change counts as any file.
  passes(check(moved(97), 'walkthrough', under('group')), 'walkthrough');
  // A generated file is not under a group.
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace(
    '### Other changes\n- `package-lock.json` (changed): generated.\n', '').replace(
    '- `tests/corrected-reply.test.ts` (new): 4 cases.',
    '- `tests/corrected-reply.test.ts` (new): 4 cases.\n- `package-lock.json` (changed): lock.'))),
  /^Put "package-lock\.json" under ### Other changes of walkthrough\.md\. It is generated\.$/);
});

test('walkthrough: a change under 30 changed lines has one group besides Other changes', () => {
  const lines = (count) => withList((doc) => { doc.changed_lines = count; });
  fails(check(lines(29), 'walkthrough', walkthroughFile(WALKTHROUGH)),
    /^Give walkthrough\.md one group besides Other changes: the change has 29 changed lines\. The walkthrough has 2 groups\.$/);
  passes(check(lines(30), 'walkthrough', walkthroughFile(WALKTHROUGH)), 'walkthrough');
  const one = withList((doc) => {
    doc.files = [fileOf('replies/delayed-order.md')];
    doc.changed_lines = 5;
  });
  passes(check(one, 'walkthrough', doneWith((md) => md.replace(/### 2\. [^]*?## Criteria/,
    '## Criteria').replace(/\| 2 \|/, '| 1 |'))), 'walkthrough');
});

test('walkthrough: the list of changed files is of the verified commit', () => {
  // A check with no list is a finding, and a push, which qory mounts no list for, reads none.
  const none = inVerify();
  fs.rmSync(path.join(none, '.reports', 'changed-files.json'));
  fails(check(none, 'walkthrough', walkthroughFile(WALKTHROUGH)),
    /^Run files to write \.reports\/changed-files\.json, then check walkthrough\.md again\./);
  passes(push(none, 'walkthrough', walkthroughFile(WALKTHROUGH)), 'walkthrough');
  const stale = withList((doc) => { doc.head = C1; });
  for (const mode of [check, push]) {
    fails(mode(stale, 'walkthrough', walkthroughFile(WALKTHROUGH)),
      /^Run files again, then check walkthrough\.md again\. \.reports\/changed-files\.json is of 5d6e7f8a9b0c/ );
  }
  for (const doc of [[], { head: C2 }, { head: C2, files: [], changed_lines: '3' },
    { head: C2, files: [3], changed_lines: 3 }]) {
    const folder = inVerify();
    fs.mkdirSync(path.join(folder, '.reports'), { recursive: true });
    write(folder, '.reports/changed-files.json', doc);
    fails(check(folder, 'walkthrough', walkthroughFile(WALKTHROUGH)),
      /^Run files again, then check walkthrough\.md again\./);
  }
});

const DIAGRAM = '```mermaid\nsequenceDiagram\n  Job->>Reply: send\n```\n';

test('walkthrough: at most 2 Mermaid diagrams, each in a numbered group, drawn by Qory Apiary', () => {
  const into = (count, where = '### 1. Saved reply\n') => doneWith((md) => md.replace(where,
    `${where}\n${DIAGRAM.repeat(count)}\n`));
  passes(check(withList(), 'walkthrough', into(1)), 'walkthrough');
  passes(check(withList(), 'walkthrough', into(2)), 'walkthrough');
  fails(check(withList(), 'walkthrough', into(3)),
    /^Cut walkthrough\.md to 2 Mermaid diagrams: it has 3\.$/);
  fails(check(withList(), 'walkthrough', into(1, '### Other changes\n')),
    /^Put the Mermaid diagram in a numbered group of walkthrough\.md\./);
  fails(check(withList(), 'walkthrough', into(1, '## Not checked\n')),
    /^Put the Mermaid diagram in a group of ## Changes\. It is in ## Not checked of walkthrough\.md\.$/);
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace('### 1. Saved reply\n',
    '### 1. Saved reply\n\n```mermaid\nsankey-beta\n```\n\n'))),
  /^Make the Mermaid diagram of ### 1\. Saved reply one that Qory Apiary draws\./);
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace('### 1. Saved reply\n',
    '### 1. Saved reply\n\n```js\nx();\n```\n\n'))),
  /^Remove the code block from ### 1\. Saved reply of walkthrough\.md\./);
});

test('walkthrough: the check compares the commit of the header, and not its counts', () => {
  const header = (line) => doneWith((md) => md.replace(/^Commit [^\n]*$/m, line));
  const short = C2.slice(0, 7);
  for (const line of [`Commit ${short}`, `Commit ${short} · 999 files · 0 lines`,
    `Commit ${short} · 4 files · 41 lines`]) {
    passes(check(withList(), 'walkthrough', header(line)), 'walkthrough');
  }
  fails(check(withList(), 'walkthrough', header(`Commit ${'0'.repeat(7)} · 4 files · 41 lines`)),
    /^Set the commit of the header of walkthrough\.md to /);
});

test('walkthrough: a code block that is no diagram does not count toward the 2 diagrams', () => {
  const block = '```js\nx();\n```\n';
  const only = (md, where) => md.replace(where, `${where}\n${DIAGRAM.repeat(2)}\n${block}\n`);
  for (const where of ['### 1. Saved reply\n', '### 2. Corrected reply job\n']) {
    const got = check(withList(), 'walkthrough', doneWith((md) => only(md, where)));
    fails(got, /^Remove the code block from ### [12]\. /);
    assert.ok(!got.findings.some((line) => /^Cut walkthrough\.md to 2 Mermaid/.test(line)),
      got.out);
  }
  // Outside ## Changes the block is removed, and counts as no diagram there either.
  const got = check(withList(), 'walkthrough', doneWith((md) => only(md, '### 1. Saved reply\n')
    .replace('## Risk on merge\n', `## Risk on merge\n\n${block}\n`)));
  fails(got, /^Remove the code block from ## Risk on merge of walkthrough\.md\./);
  assert.ok(!got.findings.some((line) => /^Cut walkthrough\.md to 2 Mermaid/.test(line)), got.out);
});

test('walkthrough: the table has a row for each live criterion, and states no state', () => {
  const row = (id) => new RegExp(`\\| ${id}, [^\\n]*\\n`);
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace(row('AC-2'), ''))),
    /^Add the row AC-2 to ## Criteria of walkthrough\.md\. No row has AC-2\.$/);
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace('## Risk on merge',
    '## Risk on merge').replace('| 2 | matrix row AC-4 |', '| 2 | matrix row AC-4 |\n| AC-9, "A criterion that is gone" | 1 | matrix row AC-9 |'))),
  /^Remove the row AC-9 from ## Criteria of walkthrough\.md\./);
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace(
    '| 2 | matrix row AC-4 |', '| 2 | matrix row AC-4 |\n' + `| ${CR4} | 2 | matrix row AC-4 |`))),
  /^Give AC-4 one row in ## Criteria of walkthrough\.md\.$/);
  // A state or any other text in the Evidence cell, and a state outside the table.
  for (const cell of ['met', 'matrix row AC-1, met', 'Demo video: scenario-1', 'matrix row AC-2']) {
    fails(check(withList(), 'walkthrough', doneWith((md) => md.replace(
      `${CR1} | 1 | matrix row AC-1`, `${CR1} | 1 | ${cell}`))),
    /^Write the Evidence of AC-1 in walkthrough\.md as "matrix row AC-1"\./);
  }
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace('\n| Criterion |',
    '\nAC-1 is met.\n\n| Criterion |'))),
  /^Keep only the table in ## Criteria of walkthrough\.md\. The section has the text "AC-1 is met\."\.$/);
  // The Criterion cell quotes the first sentence, as in the build plan.
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace(CR2, 'AC-2, "The hours"'))),
    new RegExp(`^${quoteLine('AC-2', 'the Criterion of row 2 of ## Criteria of walkthrough.md', AC2)
      .replace('\n', ' ').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace(CR1, 'AC-1'))),
    /^Write the Criterion of row 1 of ## Criteria of walkthrough\.md as AC-<N>, "<first sentence>"\./);
  // Each row names the groups that serve its criterion.
  for (const cell of ['3', '1, 5', 'none', '']) {
    fails(check(withList(), 'walkthrough', doneWith((md) => md.replace(
      `${CR1} | 1 |`, `${CR1} | ${cell} |`))),
    /^Write the Changes of AC-1 in walkthrough\.md as the numbers of its groups\./);
  }
  passes(check(withList(), 'walkthrough', doneWith((md) => md.replace(
    `${CR1} | 1 |`, `${CR1} | 1, 2 |`))), 'walkthrough');
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace(/\| Criterion[^]*?\n\n## Risk/,
    '## Risk'))), /^Put a table with the columns Criterion, Changes, Evidence in ## Criteria of walkthrough\.md\.$/);
});

test('walkthrough: ## Risk on merge has Undo and Affects, and ## Not checked has text or Nothing.', () => {
  const risk = /^Write ## Risk on merge of walkthrough\.md as "- Undo: <text>" and "- Affects: <text>"\./;
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace('- Undo:', '- Revert:'))), risk);
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace(/- Affects:[^\n]*\n/, ''))), risk);
  fails(check(withList(), 'walkthrough', doneWith((md) => md.replace(
    '- Undo: reverting the merge is enough; no stored data changes.', '- Undo:'))), risk);
  const notChecked = /^Write ## Not checked of walkthrough\.md as "Nothing\." or as bullets\./;
  for (const body of ['', 'Nothing', 'Nothing. And more.', 'The hours were not read.']) {
    fails(check(withList(), 'walkthrough', doneWith((md) => md.replace('Nothing.', body))), notChecked);
  }
  passes(check(withList(), 'walkthrough', doneWith((md) => md.replace('Nothing.',
    '- The job was not run: no mail server.\n- The closed day was not read.'))), 'walkthrough');
});

test('walkthrough: the commit of the verification is its target_version', () => {
  const root = withList();
  passes(check(root, 'walkthrough', walkthroughFile(WALKTHROUGH)), 'walkthrough');
  // A walkthrough of another commit than the verified one.
  const other = withList();
  version(other, 'verification', 'main', 1, 'verification.json', verified((doc) => {
    doc.target_version = C1;
  }));
  fails(check(other, 'walkthrough', walkthroughFile(WALKTHROUGH)),
    /^Set the commit of the header of walkthrough\.md to 5d6e7f8a9b0c\./);
  // A newer verification version is the verified one.
  const newer = withList((doc) => { doc.head = C1; });
  version(newer, 'verification', 'main', 2, 'verification.json', verified((doc) => {
    doc.target_version = C1;
  }));
  listed(newer, 'verification', 2, 'av_ver2');
  passes(push(newer, 'walkthrough', doneWith((md) => md.replace(`Commit ${C2.slice(0, 7)}`,
    `Commit ${C1.slice(0, 7)}`))), 'walkthrough');
  fails(push(newer, 'walkthrough', walkthroughFile(WALKTHROUGH)),
    /^Set the commit of the header of walkthrough\.md to 5d6e7f8a9b0c\./);
});

test('walkthrough: a verification with no full verified commit is a finding', () => {
  const line = 'Set target_version of verification.json to the verified commit\'s full id.\n' +
    'Then push verification.json and walkthrough.md again.';
  // A target_version that is no full commit id, none, and a file that is no JSON object.
  for (const verification of [verified((doc) => { doc.target_version = 'main'; }),
    verified((doc) => { doc.target_version = 'a1b2c3d'; }),
    verified((doc) => { delete doc.target_version; }), 'Commit: a1b2c3d', [C2]]) {
    const stored = () => {
      const folder = fixture();
      version(folder, 'verification', 'main', 1, 'verification.json', verification);
      return folder;
    };
    for (const mode of [check, push]) {
      exactly(mode(stored(), 'walkthrough', walkthroughFile(WALKTHROUGH)), line);
    }
    // In a check, the draft verification.json at the top of the folder is the verification.
    const top = inVerify();
    write(top, 'verification.json', verification);
    exactly(check(top, 'walkthrough', walkthroughFile(WALKTHROUGH)), line);
  }
});

test('walkthrough: a push with no verification version is a finding', () => {
  const line = 'Push the verification before the walkthrough.\nThe artifacts have no ' +
    'verification version.';
  exactly(check(fixture(), 'walkthrough', walkthroughFile(WALKTHROUGH)), line);
  exactly(push(fixture(), 'walkthrough', walkthroughFile(WALKTHROUGH)), line);
});

// ---- The criteria version that the checks read -------------------------------------------

// READERS has, for each type but the lock that reads the criteria, its file and its words.
const READERS = [
  ['build-plan', planFile(PLAN), 'the build plan'],
  ['verification', verificationFile(VERIFICATION), 'the verification'],
  ['walkthrough', walkthroughFile(WALKTHROUGH), 'the walkthrough'],
];

test("build-plan, verification, walkthrough and acceptance-lock: a run's version above the target", () => {
  // Version 1 is approved, and a run stored version 2: the push gets only version 2.
  const run = () => criteriaVersion(inVerify(), 2, { at: LATER });
  for (const mode of [check, push]) {
    for (const [type, file, what] of READERS) exactly(mode(run(), type, file), askAbove(what, 1, 2));
    exactly(mode(run(), 'acceptance-lock', lockFile(LOCK_DOC)), askMounted(1, 2));
  }
  // Without a run's version above it, a check and a push read a person's version 2.
  const person = () => criteriaVersion(inVerify(), 2, { writer: PERSON, at: LATER });
  for (const mode of [check, push]) {
    for (const [type, file] of READERS) passes(mode(person(), type, file), type);
    passes(mode(person(), 'acceptance-lock', lockFile(LOCK_2)), 'acceptance-lock');
  }
});

// answerStore returns a fixture in which lock 1 locks version 1, the run's version 2 changes
// ac-4 and is linked to `decision`, and, with question, a member answered a question about
// item, ac-4 by default, after lock 1, with the pick option and the note note. The option A
// has a proposal, and B has none. With item null, the question is about the criteria with no
// item, and its context names version 1. With locked2, lock 2 locks version 2, as the lock
// check passed it.
function answerStore(decision, { locked2 = false, question = true, option = 'A',
  item = 'ac-4', note } = {}) {
  const folder = inVerify();
  const second = criteriaDoc((list) => { criterionOf(list, 'ac-4').text += ' Within a day.'; });
  version(folder, 'acceptance-lock', 'main', 1, 'acceptance-lock.json', LOCK_DOC);
  listed(folder, 'acceptance-lock', 1, 'av_lock1', { at: LOCKED });
  version(folder, 'acceptance-criteria', 'main', 2, 'acceptance-criteria.json', second);
  listed(folder, 'acceptance-criteria', 2, 'av_ac2',
    { at: LATER, decision, decision_at: LATEST });
  if (question) {
    const about = { type: 'acceptance-criteria', name: 'main', ...(item ? { item } : {}) };
    version(folder, 'questions', 'main', 1, 'questions.json', { questions: [{ id: 'q-1',
      question: 'Which change?', about, state: 'answered',
      context: '**Why:** AC-4, "The reply", changed after the approved version 1.',
      options: [{ title: 'A', explanation: 'The reply.', proposal: 'The reply within a day.' },
        { title: 'B', explanation: 'The reply as it is.' }],
      answer: { option, ...(note === undefined ? {} : { note }), by: PERSON, at: LATEST } }] });
    listed(folder, 'questions', 1, 'av_q1', { at: LATEST });
  }
  if (locked2) {
    const lock = lockOf(LOCK_DOC, 2);
    lock.criteria.sha256 = hashesOf(second);
    version(folder, 'acceptance-lock', 'main', 2, 'acceptance-lock.json', lock);
    listed(folder, 'acceptance-lock', 2, 'av_lock2', { at: '2026-11-15T13:00:00Z' });
  }
  return folder;
}

test('build-plan, verification, walkthrough: an answer opens the version before lock 2', () => {
  for (const mode of [check, push]) {
    for (const [type, file] of READERS) {
      // The question rule passes, so the target is version 2 with no lock of it, and with the
      // lock that the lock check passed. A push store has the newest lock only.
      passes(mode(answerStore('an_1'), type, file), type);
      passes(mode(answerStore('an_1', { locked2: true }), type, file), type);
      // A free-text note counts as before.
      passes(mode(answerStore('gd_1'), type, file), type);
    }
  }
});

test('build-plan, verification, walkthrough: the lock that locks the answer opens that version alone', () => {
  const why = 'Version 2 changes ac-4, and no answer after acceptance-lock version 1 changes, ' +
    'withdraws or keeps ac-4.';
  // Version 2 is older than lock 2, so the question rule compares it with lock 1.
  const absent = 'Version 2 is linked to an answer, and acceptance-lock version 1 is not in ' +
    'the store, so the check cannot bind it to a criterion.';
  const bare = () => answerStore('an_1', { locked2: true, question: false });
  // Version 3 is linked to the same answer, and no answer about ac-3 counts after
  // lock 2 (a push store has lock 2 only).
  const third = () => {
    const folder = bare();
    const text = criteriaDoc((list) => {
      criterionOf(list, 'ac-4').text += ' Within a day.';
      criterionOf(list, 'ac-3').text += ' Daily.';
    });
    version(folder, 'acceptance-criteria', 'main', 3, 'acceptance-criteria.json', text);
    listed(folder, 'acceptance-criteria', 3, 'av_ac3',
      { at: '2026-11-15T14:00:00Z', decision: 'an_1', decision_at: '2026-11-15T14:00:00Z' });
    return folder;
  };
  // A withdrawal of the lock is version 3: lock 2 no longer opens version 2.
  const withdrawn = () => {
    const folder = bare();
    listed(folder, 'acceptance-lock', 3, 'av_lock3',
      { at: '2026-11-15T14:00:00Z', withdrawn: true });
    return folder;
  };
  for (const mode of [check, push]) {
    for (const [type, file, what] of READERS) {
      passes(mode(bare(), type, file), type);
      // A push store lacks lock 1, which the question rule compares: it fails closed.
      exactly(mode(withdrawn(), type, file), newerLine(1, 'ac-4', mode === push ? absent : why));
      const found = mode(third(), type, file);
      assert.equal(found.status, 1, found.out);
      assert.match(found.out, /Version 3 changes ac-3, and no answer after acceptance-lock version 2 changes, withdraws or keeps ac-3/);
    }
  }
});

test('build-plan, verification, walkthrough: a check names the lock before the version to pull', () => {
  // Lock 2 locks version 2, the lock is withdrawn (version 3), and lock 1, the lock before
  // version 2, is not in the store: lock 2 is the newest lock, and not the one to pull.
  const make = () => {
    const folder = answerStore('an_1', { locked2: true });
    listed(folder, 'acceptance-lock', 3, 'av_lock3',
      { at: '2026-11-15T14:00:00Z', withdrawn: true });
    fs.rmSync(path.join(folder, 'acceptance-lock', 'main', 'v1'), { recursive: true });
    return folder;
  };
  const why = 'Version 2 is linked to an answer, and acceptance-lock version 1 is not in ' +
    'the store, so the check cannot bind it to a criterion.';
  for (const [type, file, what] of READERS) {
    exactly(check(make(), type, file),
      `Run \`qory artifact pull acceptance-lock --version 1\`, then check again.\n` +
      `Then push ${what} again: ${why}`);
    // A push store has the newest lock only, so the rule cannot compare the answer with lock
    // 1: the push fails closed, as lib/build.cjs states, and the target is version 1.
    exactly(push(make(), type, file), newerLine(1, null, why));
    // With the lock pulled, the question rule passes and the target is version 2.
    const pulled = make();
    version(pulled, 'acceptance-lock', 'main', 1, 'acceptance-lock.json', LOCK_DOC);
    passes(check(pulled, type, file), type);
  }
});

test('build-plan, verification, walkthrough: a version with no time that parses has a reason', () => {
  // Version 2 has no time that parses, so no lock is before it and the question rule has
  // nothing to compare: the version never counts, and the reason is never empty.
  const make = () => {
    const folder = answerStore('an_1', { question: false });
    indexed(folder, (index) => {
      const entry = index.artifacts.find((one) => one.type === 'acceptance-criteria')
        .versions.find((one) => one.number === 2);
      entry.at = 'garbage';
    });
    return folder;
  };
  for (const mode of [check, push]) {
    for (const [type, file, what] of READERS) {
      exactly(mode(make(), type, file), newerLine(1, 'ac-4', 'The run stored version 2 after ' +
        'the approved version 1.'));
    }
  }
});

test('build-plan, verification, walkthrough: a note from before the lock gets no pull line', () => {
  // Lock 1 is not in the store, and version 2 is linked to a note from before lock 1: the
  // reason is the time of the note, which no pull fixes, so the first line asks a member.
  const make = () => {
    const folder = answerStore('an_1');
    indexed(folder, (index) => {
      index.artifacts.find((one) => one.type === 'acceptance-criteria').versions
        .find((one) => one.number === 2).decision_at = '2026-11-15T08:00:00Z';
    });
    fs.rmSync(path.join(folder, 'acceptance-lock', 'main', 'v1'), { recursive: true });
    return folder;
  };
  for (const mode of [check, push]) {
    for (const [type, file, what] of READERS) {
      exactly(mode(make(), type, file), newerLine(1, 'ac-4', 'Version 2 is linked to a note ' +
        'from 2026-11-15T08:00:00Z, and acceptance-lock version 1 is from 2026-11-15T09:00:00Z.'));
    }
  }
});

test('build-plan, verification, walkthrough: a push fails closed where a check that pulled the lock passes', () => {
  // Lock 1 locks version 1, a person stores version 2, a run stores version 3 linked to an
  // answer after version 2, and lock 2 locks version 2. The rule compares version 3 with lock
  // 1, which the push store (lock 2 only) lacks.
  const make = () => {
    const folder = inVerify();
    const second = criteriaDoc((list) => { criterionOf(list, 'ac-3').text += ' Daily.'; });
    const third = criteriaDoc((list) => {
      criterionOf(list, 'ac-3').text += ' Daily.';
      criterionOf(list, 'ac-4').text += ' Within a day.';
    });
    version(folder, 'acceptance-lock', 'main', 1, 'acceptance-lock.json', LOCK_DOC);
    listed(folder, 'acceptance-lock', 1, 'av_lock1', { at: LOCKED });
    version(folder, 'acceptance-criteria', 'main', 2, 'acceptance-criteria.json', second);
    listed(folder, 'acceptance-criteria', 2, 'av_ac2', { writer: PERSON,
      at: '2026-11-15T10:00:00Z' });
    version(folder, 'acceptance-criteria', 'main', 3, 'acceptance-criteria.json', third);
    listed(folder, 'acceptance-criteria', 3, 'av_ac3', { at: LATER, decision: 'an_1',
      decision_at: LATER });
    const lock = lockOf(LOCK_DOC, 2);
    lock.criteria.sha256 = hashesOf(second);
    version(folder, 'acceptance-lock', 'main', 2, 'acceptance-lock.json', lock);
    listed(folder, 'acceptance-lock', 2, 'av_lock2', { at: LATEST });
    const answers = ['ac-3', 'ac-4'].map((item) => ({ id: `q-${item}`, question: 'Which?',
      about: { type: 'acceptance-criteria', name: 'main', item }, state: 'answered',
      options: [{ title: 'A', explanation: 'The change.', proposal: 'The changed criterion.' }],
      answer: { option: 'A', by: PERSON, at: '2026-11-15T11:30:00Z' } }));
    version(folder, 'questions', 'main', 1, 'questions.json', { questions: answers });
    listed(folder, 'questions', 1, 'av_q1', { at: LATEST });
    return folder;
  };
  for (const [type, file, what] of READERS) {
    passes(check(make(), type, file), type);
    exactly(push(make(), type, file), newerLine(2, null, 'Version 3 is linked to an answer, ' +
      'and acceptance-lock version 1 is not in the store, so the check cannot bind it to a ' +
      'criterion.'));
  }
});

test('build-plan, verification, walkthrough: an answer with no question is refused', () => {
  const why = 'Version 2 changes ac-4, and no answer after acceptance-lock version 1 changes, ' +
    'withdraws or keeps ac-4.';
  for (const mode of [check, push]) {
    for (const [type, file] of READERS) {
      exactly(mode(answerStore('an_1', { question: false }), type, file),
        newerLine(1, 'ac-4', why));
    }
  }
});

test('build-plan, verification, walkthrough: an answer counts when its pick changes, withdraws or keeps the criterion', () => {
  const why = 'Version 2 changes ac-4, and no answer after acceptance-lock version 1 changes, ' +
    'withdraws or keeps ac-4.';
  for (const mode of [check, push]) {
    for (const [type, file] of READERS) {
      // A pick that changes or withdraws ac-4, an option with a proposal, and an answer with
      // the member's own note, with or without an option.
      for (const answer of [{ option: 'Change AC-4, "The reply"' },
        { option: 'Withdraw AC-4, "The reply"' }, { option: 'A' },
        { option: undefined, note: 'Within a day.' }, { option: 'B', note: 'Within a day.' }]) {
        passes(mode(answerStore('an_1', answer), type, file), type);
      }
      // "Make it met another way" asks for a fix and keeps ac-4 as approved, also with a note,
      // and a pick of another title with no proposal and no note changes nothing.
      for (const answer of [{ option: 'Make it met another way' },
        { option: 'Make it met another way', note: 'Change the send job.' }, { option: 'B' },
        { option: 'Keep the locked check, and let the build go on with it' }]) {
        exactly(mode(answerStore('an_1', answer), type, file), newerLine(1, 'ac-4', why));
      }
      // An answer about the criteria with no item counts for none of the criteria of a
      // version that the member did not see: version 2 has neither the criteria of the version
      // before the answer nor those of version 1.
      for (const option of ['Use the newer criteria', 'Keep the approved criteria',
        'Undo the screen change']) {
        exactly(mode(answerStore('an_1', { option, item: null }), type, file),
          newerLine(1, 'ac-4', why));
      }
    }
  }
});

// The time of a version that the push of triage-review stores after the answer.
const AFTER = '2026-11-15T12:30:00Z';

// newerFolder returns a fixture in which lock 1 locks version 1, the versions of list follow
// version 1, each { doc, fields }, and a member answered the question about newer criteria at
// LATEST with option. The context of the question names AC-4 and the approved version named.
function newerFolder(option, named, list) {
  const folder = inVerify();
  version(folder, 'acceptance-lock', 'main', 1, 'acceptance-lock.json', LOCK_DOC);
  listed(folder, 'acceptance-lock', 1, 'av_lock1', { at: LOCKED });
  list.forEach(({ doc, fields }, place) => {
    version(folder, 'acceptance-criteria', 'main', place + 2, 'acceptance-criteria.json', doc);
    listed(folder, 'acceptance-criteria', place + 2, `av_ac${place + 2}`, fields);
  });
  version(folder, 'questions', 'main', 1, 'questions.json', { questions: [{ id: 'q-1',
    question: 'Build with the newer acceptance criteria?',
    about: { type: 'acceptance-criteria', name: 'main' }, state: 'answered',
    context: `**Why:** AC-4, "The reply", changed after the approved version ${named}.`,
    options: [{ title: 'Use the newer criteria', explanation: 'The build follows the changes.' },
      { title: 'Keep the approved criteria', explanation: 'The changes are dropped.' }],
    answer: { option, by: PERSON, at: LATEST } }] });
  listed(folder, 'questions', 1, 'av_q1', { at: LATEST });
  return folder;
}

test('an answer on newer criteria counts only for the version that links it, with the criteria it named', () => {
  const newer = criteriaDoc((list) => { criterionOf(list, 'ac-4').text += ' Within a day.'; });
  const more = criteriaDoc((list) => {
    criterionOf(list, 'ac-4').text += ' Within a day.';
    criterionOf(list, 'ac-3').text += ' Daily.';
  });
  const other = criteriaDoc((list) => { criterionOf(list, 'ac-1').text += ' Daily.'; });
  // A run's version 2 is newer than the approved version 1, and version 3, which the push of
  // triage-review stores, links the answer.
  const third = (option, doc, decisionAt = LATEST) => newerFolder(option, 1, [
    { doc: newer, fields: { at: LATER } },
    { doc, fields: { at: AFTER, decision: 'an_1', decision_at: decisionAt } }]);
  const use = (doc, at) => third('Use the newer criteria', doc, at);
  const keep = (doc, at) => third('Keep the approved criteria', doc, at);
  const refused = (changed, open) => `Version 3 changes ${changed}, and no answer after ` +
    `acceptance-lock version 1 changes, withdraws or keeps ${open}.`;
  for (const [type, file] of READERS) {
    for (const mode of [check, push]) {
      // Use: version 3 has the criteria of version 2, which the question was about. Keep:
      // version 3 has those of version 1, which it named.
      passes(mode(use(newer), type, file), type);
      passes(mode(keep(CRITERIA), type, file), type);
      // A version that another answer links gets nothing from it.
      exactly(mode(use(newer, '2026-11-15T12:10:00Z'), type, file),
        newerLine(1, 'ac-4', refused('ac-4', 'ac-4')));
      // Keep with the newer criteria, or with a change of another criterion.
      exactly(mode(keep(newer), type, file), newerLine(1, 'ac-4', refused('ac-4', 'ac-4')));
      exactly(mode(keep(other), type, file), newerLine(1, 'ac-1', refused('ac-1', 'ac-1')));
    }
    // Use with one more change: a check compares version 3 with version 2. A push store has
    // version 3 only, so the push counts the criteria that the context names, AC-4.
    exactly(check(use(more), type, file), newerLine(1, 'ac-3, ac-4',
      refused('ac-3, ac-4', 'ac-3')));
    exactly(push(use(more), type, file), newerLine(1, 'ac-3, ac-4', refused('ac-3', 'ac-3')));
  }
  // The lock opens for the version: no question comes.
  const useLock = lockOf(LOCK_DOC, 3);
  useLock.criteria.sha256 = hashesOf(newer);
  useLock.checks[0].criterion_sha256 = useLock.criteria.sha256['ac-4'];
  for (const mode of [check, push]) {
    passes(mode(use(newer), 'acceptance-lock', lockFile(useLock)), 'acceptance-lock');
    passes(mode(keep(CRITERIA), 'acceptance-lock', lockFile(lockOf(LOCK_DOC, 3))),
      'acceptance-lock');
  }
});

test('build-plan: a check records the question on newer criteria, and the checks of Verify none', () => {
  const make = () => criteriaVersion(inVerify(), 2, { at: LATER });
  const record = (root, key) => path.join(root, '.reports', 'questions', '0', `${key}.json`);
  const root = make();
  exactly(check(root, 'build-plan', planFile(PLAN)), askMounted(1, 2));
  assert.deepEqual(JSON.parse(fs.readFileSync(record(root, 'build-plan'), 'utf8')),
    [{ kind: 'newer', version: 1, items: [] }]);
  // A check that asks for none removes the record.
  passes(check(inVerify(), 'build-plan', planFile(PLAN)), 'build-plan');
  const again = inVerify();
  fs.mkdirSync(path.dirname(record(again, 'build-plan')), { recursive: true });
  fs.writeFileSync(record(again, 'build-plan'), '[{"kind":"newer"}]');
  passes(check(again, 'build-plan', planFile(PLAN)), 'build-plan');
  assert.equal(fs.existsSync(record(again, 'build-plan')), false);
  // Verify sends the work item back to Build, and records nothing.
  for (const [type, file] of READERS.slice(1)) {
    const folder = make();
    exactly(check(folder, type, file), askMounted(1, 2));
    assert.equal(fs.existsSync(path.join(folder, '.reports', 'questions')), false);
  }
});

test('build-plan, verification, walkthrough: a check lists the changed criteria from the lock of a target that the folder lacks', () => {
  // Lock 1 locks the approved version 1, whose folder the store lacks, and a run's version 2
  // changes ac-3 and removes ac-4: the check reads the criteria of version 1 from the hashes
  // that lock 1 records. With no lock, it pulls version 1.
  const make = (lock) => {
    const folder = lock ? locked() : inVerify();
    const second = criteriaDoc((list) => {
      criterionOf(list, 'ac-3').text += ' Daily.';
      list.splice(list.indexOf(criterionOf(list, 'ac-4')), 1);
    });
    listed(folder, 'acceptance-criteria', 2, 'av_ac2', { at: LATER });
    version(folder, 'acceptance-criteria', 'main', 2, 'acceptance-criteria.json', second);
    fs.rmSync(path.join(folder, 'acceptance-criteria', 'main', 'v1'), { recursive: true });
    return folder;
  };
  const why = 'The run stored version 2 after the approved version 1.';
  for (const [type, file, what] of READERS) {
    exactly(check(make(true), type, file), newerLine(1, 'ac-3, ac-4', why));
    exactly(check(make(false), type, file), 'Run `qory artifact pull acceptance-criteria ' +
      `--version 1\`, then check again.\nThen push ${what} again: the run stored version 2 ` +
      'after the approved version 1.');
  }
});

test('build-plan, verification, walkthrough: a lock or questions missing from the store', () => {
  const lockWhy = 'Version 2 is linked to an answer, and acceptance-lock version 1 is not in ' +
    'the store, so the check cannot bind it to a criterion.';
  const questionsWhy = 'Version 2 changes ac-4, and the store lacks the questions, so ' +
    'which questions have an answer is unknown.';
  const without = (type) => () => {
    const folder = answerStore('an_1');
    fs.rmSync(path.join(folder, type), { recursive: true });
    return folder;
  };
  for (const [type, file, what] of READERS) {
    // The newest lock before version 2 is lock 1, which a push store lacks: a push reports
    // it, and a check gets the pull as its first line.
    exactly(push(without('acceptance-lock/main/v1')(), type, file),
      newerLine(1, null, lockWhy));
    exactly(check(without('acceptance-lock/main/v1')(), type, file),
      'Run `qory artifact pull acceptance-lock --version 1`, then check again.\n' +
      `Then push ${what} again: ${lockWhy}`);
    // index.json lists questions and the folder is not in the store: the finding lists what
    // the store lacks, and does not report that no question has an answer.
    exactly(push(without('questions')(), type, file),
      newerLine(1, null, questionsWhy));
    exactly(check(without('questions')(), type, file),
      'Run `qory artifact pull questions`, then check again.\n' +
      `Then push ${what} again: ${questionsWhy}`);
  }
});

// third returns a fixture in which version 1 of the criteria is approved, a person stored
// version 2, and index.json lists a run's version 3. With mounted, the store has version 3, as
// the push gets it; else it has no folder of version 3, as an artifact folder may lack it.
const third = (mounted) => () => {
  const folder = criteriaVersion(inVerify(), 2, { writer: PERSON, at: LATER });
  listed(folder, 'acceptance-criteria', 3, 'av_ac3', { at: LATEST });
  if (mounted) {
    version(folder, 'acceptance-criteria', 'main', 3, 'acceptance-criteria.json', CRITERIA);
  }
  return folder;
};

// pullThird is the line of a check whose folder lacks version 3: the pull of that version,
// whose criteria the question lists, then the step and the reason.
const pullThird = (step) => 'Run `qory artifact pull acceptance-criteria --version 3`, then ' +
  `check again.\nThen ${step}: the run stored version 3 after version 2, which a member wrote.`;

test("acceptance-lock: a lock of a person's version 2 below a run's version 3 not in the folder", () => {
  // The check reads index.json, not the folders, so it gets the line of the push, with the
  // pull of version 3 first: the question lists the criteria that version 3 changes.
  exactly(check(third(false)(), 'acceptance-lock', lockFile(LOCK_2)),
    pullThird('lock that version'));
  exactly(push(third(true)(), 'acceptance-lock', lockFile(LOCK_2)), askMounted(2, 3, false));
});

test("build-plan, verification and walkthrough: a run's version 3 listed but not in the folder", () => {
  for (const [type, file, what] of READERS) {
    exactly(check(third(false)(), type, file), pullThird(`push ${what} again`));
    exactly(push(third(true)(), type, file), askAbove(what, 2, 3, false));
  }
});

// unapprovedLine is the one line of the check of what, such as "the build plan", when
// index.json has no approved criteria version.
const unapprovedLine = (what) => `Write ${what} after a person approves the acceptance criteria.`;

test('build-plan, verification and walkthrough: no criteria version in index.json', () => {
  // index.json lists no criteria, with and without version 1 in the artifact folder: no
  // version is approved.
  const none = (keep) => () => {
    const folder = inVerify();
    if (!keep) fs.rmSync(path.join(folder, 'acceptance-criteria'), { recursive: true });
    indexed(folder, (index) => {
      index.artifacts = index.artifacts.filter((one) => one.type !== 'acceptance-criteria');
    });
    return folder;
  };
  for (const keep of [false, true]) {
    for (const mode of [check, push]) {
      for (const [type, file, what] of READERS) {
        exactly(mode(none(keep)(), type, file), unapprovedLine(what));
      }
      exactly(mode(none(keep)(), 'acceptance-lock', lockFile(LOCK_DOC)), UNAPPROVED);
    }
  }
  // A check whose artifact folder has no file of the approved version gets the line to pull it.
  const unpulled = () => {
    const folder = inVerify();
    fs.rmSync(path.join(folder, 'acceptance-criteria'), { recursive: true });
    return folder;
  };
  for (const [type, file, what] of READERS) {
    exactly(check(unpulled(), type, file), 'Pull version 1 of the acceptance criteria, then ' +
      'check again.\nThe artifact folder has no ' +
      'acceptance-criteria/main/v1/acceptance-criteria.json.');
    exactly(push(unpulled(), type, file), `Store the acceptance criteria before you push ${what}.` +
      '\nThe push check found no version of them.');
  }
});

test('build-plan, verification and walkthrough: no approved criteria version', () => {
  // With no approval there is no target, also when a person stored version 1 and a run
  // stored version 2: no version is read in place of the target.
  const stores = [
    () => unapproved(inVerify),
    () => {
      const folder = unapproved(inVerify);
      indexed(folder, (index) => {
        index.artifacts.find((one) => one.type === 'acceptance-criteria').versions[0].writer =
          PERSON;
      });
      return criteriaVersion(folder, 2, { at: LATER });
    },
    () => criteriaVersion(unapproved(inVerify), 2, { writer: PERSON, at: LATER }),
  ];
  for (const make of stores) {
    for (const mode of [check, push]) {
      for (const [type, file, what] of READERS) {
        exactly(mode(make(), type, file), unapprovedLine(what));
      }
      exactly(mode(make(), 'acceptance-lock', lockFile(LOCK_DOC)), UNAPPROVED);
    }
  }
});

test('build-plan, verification and walkthrough: no index.json exits 3', () => {
  const bare = () => {
    const folder = inVerify();
    fs.rmSync(path.join(folder, 'index.json'));
    return folder;
  };
  for (const mode of [check, push]) {
    for (const [type, file, what] of READERS) {
      const result = mode(bare(), type, file);
      assert.equal(result.status, 3, result.out);
      assert.equal(result.lines[0], `Run \`qory artifact pull\`, then check ${what} again.`,
        result.out);
    }
  }
});

test('build-plan, verification, walkthrough and acceptance-lock: one criteria number twice', () => {
  // Version 1 is approved, and index.json lists version 2 of a run and version 2 of a person.
  const twice = () => {
    const folder = criteriaVersion(inVerify(), 2, { at: LATER });
    listed(folder, 'acceptance-criteria', 2, 'av_ac2b', { writer: PERSON, at: LATEST });
    return folder;
  };
  const lines = [...READERS.map(([type, file, what]) => [type, file, what]),
    ['acceptance-lock', lockFile(LOCK_2), 'the lock']];
  for (const mode of [check, push]) {
    for (const [type, file, what] of lines) {
      const result = mode(twice(), type, file);
      assert.equal(result.status, 3, result.out);
      assert.equal(result.lines[0], `Run \`qory artifact pull\`, then check ${what} again.`,
        result.out);
    }
  }
});

test('acceptance-lock: the line to pull and the line for no approval come before the schema', () => {
  // NO_CHECKS fails the schema: with an approval, its one finding is the missing member.
  const NO_CHECKS = clone(LOCK_DOC);
  delete NO_CHECKS.checks;
  both(fixture, NO_CHECKS,
    (result) => exactly(result, 'Add the member checks to acceptance-lock.json.'));
  // Two criteria versions of number 2 in index.json exit 3 with the line to pull.
  const twice = () => {
    const folder = criteriaVersion(fixture(), 2, { at: LATER });
    listed(folder, 'acceptance-criteria', 2, 'av_ac2b', { writer: PERSON, at: LATEST });
    return folder;
  };
  both(twice, NO_CHECKS, pulls);
  // With no approved criteria version, UNAPPROVED is the one finding.
  both(unapproved, NO_CHECKS, (result) => exactly(result, UNAPPROVED));
  // A stored lock that index.json does not list exits 3 with the line to pull, also with no
  // approved criteria version.
  const unlisted = () => {
    const folder = unapproved();
    version(folder, 'acceptance-lock', 'main', 1, 'acceptance-lock.json', LOCK_DOC);
    return folder;
  };
  both(unlisted, NO_CHECKS, pulls);
  both(unlisted, LOCK_DOC, pulls);
});

test('build-plan, verification, walkthrough and acceptance-lock: the line for a member first', () => {
  // Version 1 is approved, and a run stored version 2. Each file has a fault of its format
  // that depends on the criteria, and the check gives only the line for a member.
  const run = () => criteriaVersion(inVerify(), 2, { at: LATER });
  const faults = [
    ['build-plan', planFile(PLAN.replace('## Commands', '## Command list')), 'the build plan'],
    ['build-plan', planFile(PLAN.replace(/\| d-2 .*\n/, '')), 'the build plan'],
    ['verification', verificationFile(verified((doc) => doc.matrix.splice(1, 1))),
      'the verification'],
    ['verification', verificationFile(verified((doc) => { doc.target_version = 'main'; })),
      'the verification'],
    ['verification', verificationFile(verified((doc) => { delete doc.matrix; })),
      'the verification'],
    ['walkthrough', walkthroughFile(WALKTHROUGH.replace(/\| AC-2, [^\n]*\n/, '')),
      'the walkthrough'],
    ['walkthrough', walkthroughFile(WALKTHROUGH.replace('## Risk on merge', '## Risks')),
      'the walkthrough'],
  ];
  const wrongCheck = clone(LOCK_DOC);
  wrongCheck.checks[0].criterion = 'ac-1';
  for (const mode of [check, push]) {
    for (const [type, file, what] of faults) exactly(mode(run(), type, file), askAbove(what, 1, 2));
    exactly(mode(run(), 'acceptance-lock', lockFile(wrongCheck)), askMounted(1, 2));
  }
});

test('build-plan, verification, walkthrough and acceptance-lock: a version above the target of no run', () => {
  // Version 1 is approved, and version 2 has a writer of kind bot, or none.
  const makers = [
    () => criteriaVersion(inVerify(), 2, { writer: { kind: 'bot' }, at: LATER }),
    () => criteriaVersion(inVerify(), 2, { writer: undefined, at: LATER }),
  ];
  for (const make of makers) {
    for (const mode of [check, push]) {
      for (const [type, file, what] of READERS) {
        exactly(mode(make(), type, file), askAbove(what, 1, 2, true, false));
      }
      exactly(mode(make(), 'acceptance-lock', lockFile(LOCK_DOC)), askMounted(1, 2, true, false));
    }
  }
});

test('every finding line of the types of Build and Verify but a quote has at most 196 characters', () => {
  const LONG = 'a long value '.repeat(40).trim();
  const lines = new Set();
  // run adds the finding lines of the check and of the push of files on new folders of make.
  const run = (make, type, ...files) => {
    for (const mode of [check, push]) {
      for (const line of mode(make(), type, ...files).lines.slice(0, -1)) lines.add(line);
    }
  };
  // stretched returns value with each text set to LONG, each number to 1e300 and a member
  // named LONG in each object, so that every schema rule with a value fails.
  const stretched = (value) => {
    if (typeof value === 'string') return LONG;
    if (typeof value === 'number') return 1e300;
    if (Array.isArray(value)) return value.map(stretched);
    if (value && typeof value === 'object') {
      return { ...Object.fromEntries(Object.entries(value).map(([key, one]) =>
        [key, stretched(one)])), [LONG]: LONG };
    }
    return value;
  };
  // replaced returns value with each text, number, true and false set to leaf, and a member
  // named key in each object, set to leaf. JSON.stringify writes a control character as an
  // escape of 6 characters, such as \u0002, so a finding cuts a value after that.
  const replaced = (value, leaf, key) => {
    if (Array.isArray(value)) return value.map((one) => replaced(one, leaf, key));
    if (value && typeof value === 'object') {
      return { ...Object.fromEntries(Object.entries(value).map(([name, one]) =>
        [name, replaced(one, leaf, key)])), [key]: leaf };
    }
    return value === null ? value : leaf;
  };
  const CONTROL = '\u0002'.repeat(50);
  const KEY = '\u0001'.repeat(60);
  const LIST = Array.from({ length: 80 }, (_, place) => place);
  for (const type of JSON_TYPES) {
    const name = type.startsWith('demo-') ? 'scenario-1.json' : `${type}.json`;
    for (const sample of [...samplesOf(type).valid, ...samplesOf(type).invalid]) {
      run(withScript, type, [name, stretched(sample.doc)]);
      run(withScript, type, [name, sample.doc]);
      // Control characters, lists and objects in place of each value.
      for (const leaf of [CONTROL, LIST, { [KEY]: LIST }]) {
        run(withScript, type, [name, replaced(sample.doc, leaf, KEY)]);
      }
    }
  }
  // The same, one value of a valid version each.
  const evidenceList = clone(EVIDENCE_DOC);
  evidenceList.planned = LIST;
  run(withScript, 'demo-evidence', ['scenario-1.json', evidenceList]);
  const lockControl = clone(LOCK_DOC);
  lockControl.checks[0].criterion = CONTROL;
  run(withScript, 'acceptance-lock', lockFile(lockControl));
  const ledgerKey = clone(LEDGER);
  ledgerKey.steps[0][KEY] = 'x';
  run(withScript, 'build-ledger', ledgerFile(ledgerKey));
  // Values within the schema that a check compares with another document.
  const titled = clone(SCRIPT_DOC);
  titled.title = LONG;
  titled.steps.forEach((step) => Object.assign(step, { title: LONG, expected: LONG }));
  run(fixture, 'demo-script', ['scenario-1.json', titled]);
  const evidence = clone(EVIDENCE_DOC);
  evidence.steps.forEach((step) => Object.assign(step, { title: LONG }));
  run(() => withScript(titled), 'demo-evidence', ['scenario-1.json', evidence]);
  run(withScript, 'demo-evidence', ['scenario-1.json', evidence]);
  run(() => withScript(titled), 'demo-video', ['scenario-1.mp4', FILM],
    ['scenario-1.vtt', VTT.replace(STEPS[0][0], LONG).replace('00:00:00.000 -->', `${LONG} -->`)]);
  run(() => withScript(titled), 'demo-video', ['scenario-1.mp4', FILM],
    ['scenario-1.vtt', VTT.replace('00:00:00.000 -->', '00:00:00.000000000000000000000001 -->')]);
  run(withScript, 'demo-video', [`${'x'.repeat(200)}.vtt`, VTT]);
  run(withScript, 'screenshot', [`${'x'.repeat(200)}.png`, PNG]);
  run(withScript, 'screenshot', ['scenario-1-step-1.png', PNG], [`scenario-1-step-${'9'.repeat(200)}.png`, PNG]);
  // The Markdown types, with a long heading, cell, claim and paragraph.
  const heading = (md, title) => md.replace(`## ${title}`, `## ${LONG}`);
  for (const md of [heading(PLAN, 'Commands'), heading(PLAN, 'Summary'),
    PLAN.replace('| d-2 |', `| ${LONG} |`).replace(CR4, `AC-4, "${LONG}"; ${LONG}`),
    PLAN.replace('| lint |', `| ${LONG} |`).replace('found: `package.json:12`', LONG),
    PLAN.replace('| Files |', `| ${LONG} |`),
    PLAN.replace('| Id | Change |', `| ${LONG} | ${LONG} |\n|---|---|\n\n| Id | Change |`)]) {
    run(fixture, 'build-plan', ['build-plan.md', md]);
  }
  for (const md of [heading(REPORT_FULL, 'Steps'), `${REPORT_FULL}\n## ${LONG}\n`]) {
    run(fixture, 'build-report', ['build-report.md', md]);
  }
  // A verification with a long target_version, evidence and reason, and long quotes.
  for (const doc of [verified((one) => { one.target_version = 'x'.repeat(255); }),
    verified((one) => {
      one.matrix[1].evidence = `AC-2, "${LONG}": ${LONG}`;
      one.matrix.push({ criterion: 'ac-9999', state: 'met', evidence: LONG });
      one.not_verified.push({ criterion: 'ac-1', reason: `AC-1, "${LONG}" ${LONG}` });
    })]) {
    run(fixture, 'verification', verificationFile(doc));
  }
  for (const md of [heading(WALKTHROUGH, 'Risk on merge'), heading(WALKTHROUGH, 'What and why'),
    WALKTHROUGH.replace('### 1. Saved reply', `### 1. ${LONG}\n\n${LONG}\n\n- ${LONG}\n\n### 2. Saved reply`),
    WALKTHROUGH.replace(CR2, `AC-99, "${LONG}"`).replace('| 1 | matrix row AC-3', `| ${LONG} | ${LONG}`),
    WALKTHROUGH.replace(`Commit ${C2.slice(0, 7)}`, `Commit ${'f'.repeat(64)}`)]) {
    run(inVerify, 'walkthrough', ['walkthrough.md', md]);
    run(fixture, 'walkthrough', ['walkthrough.md', md]);
  }
  // Criteria versions over 999999: a person's version with and without its folder, and a run's
  // version above it.
  const huge = (stored, above) => () => {
    const folder = inVerify();
    listed(folder, 'acceptance-criteria', 1e20, 'av_ac_huge', { writer: PERSON, at: LATER });
    if (stored) {
      version(folder, 'acceptance-criteria', 'main', 1e20, 'acceptance-criteria.json', CRITERIA);
    }
    if (above) {
      listed(folder, 'acceptance-criteria', 1e20 + 32768, 'av_ac_above',
        { at: LATEST, ...(above === 'bot' ? { writer: { kind: 'bot' } } : {}) });
    }
    return folder;
  };
  for (const [type, file] of READERS) {
    for (const make of [huge(false, false), huge(true, true), huge(true, 'bot')]) {
      run(make, type, file);
    }
  }
  run(huge(true, 'bot'), 'acceptance-lock', lockFile(LOCK_DOC));
  assert.ok(lines.size >= 60, `${lines.size} lines`);
  const long = [...lines].filter((line) => [...line].length > 196);
  assert.deepEqual(long.map((line) => `${[...line].length}: ${line.slice(0, 120)}`), []);
});

// ---- The registry and the end of a session ------------------------------------------------

test('the types of Build and Verify are in the registry, with the usage', () => {
  const result = call({ cwd: tmp, artifacts: [tmp] }, []);
  assert.equal(result.status, 2);
  for (const type of [...JSON_TYPES, ...DOCUMENT_TYPES, 'demo-video', 'screenshot', 'walkthrough']) {
    assert.match(result.err, new RegExp(`[ ,]${type}[,]`), type);
  }
});

test('end takes no file of a scenario at the top of the folder as a draft', () => {
  const root = withScript();
  write(root, 'scenario-1.json', { not: 'a script' });
  write(root, 'scenario-1.vtt', 'not a cue file');
  write(root, 'scenario-1-step-1.png', PNG);
  const { endDrafts } = require(path.join(MODULES, 'core/skills/running-a-workflow/lib/end.cjs'));
  const { loadRegistry } = require(path.join(MODULES,
    'core/skills/running-a-workflow/lib/registry.cjs'));
  const types = loadRegistry(path.join(MODULES, 'core')).types
    .filter((def) => ['demo-script', 'demo-evidence', 'demo-video', 'screenshot'].includes(def.type));
  assert.equal(types.length, 4);
  assert.deepEqual(endDrafts(root, '/nowhere', types), []);
});

// ---- the rule of the characters of a string -----------------------------------------------
// A string refuses each Cc, U+2028, U+2029, and each Cf but U+200C and U+200D (the joiners of
// emoji). A text keeps tab, line feed and carriage return. The lists in the schemas are those
// of Unicode 17.0; Node generates the expected set here, so a Node with other tables fails.
const UNICODE = '17.0';
const REFUSED = { line: new Uint8Array(0x110000), text: new Uint8Array(0x110000) };
for (let cp = 0; cp <= 0x10ffff; cp += 1) {
  const char = String.fromCodePoint(cp);
  const refused = /\p{Cc}/u.test(char) || cp === 0x2028 || cp === 0x2029
    || (/\p{Cf}/u.test(char) && cp !== 0x200c && cp !== 0x200d);
  REFUSED.line[cp] = refused ? 1 : 0;
  REFUSED.text[cp] = refused && cp !== 9 && cp !== 10 && cp !== 13 ? 1 : 0;
}
const isRefused = (cp, text) => REFUSED[text ? 'text' : 'line'][cp] === 1;
// patternsOf returns the patterns of the line and text rules with their place: primitives,
// demo-script and demo-evidence (file and process.yaml) and extensions.schema.json.
function patternsOf() {
  const found = [];
  const entries = artifactEntries();
  const primitives = JSON.parse(fs.readFileSync(path.join(SKILL, 'schemas/primitives.schema.json'),
    'utf8'));
  found.push(['primitives $defs line', primitives.$defs.line.pattern, false],
    ['primitives $defs text', primitives.$defs.text.pattern, true]);
  for (const type of ['demo-script', 'demo-evidence']) {
    const file = JSON.parse(fs.readFileSync(path.join(SKILL, 'schemas', `${type}.schema.json`),
      'utf8'));
    const yaml = entries.find((entry) => entry.name === type).json_schema;
    for (const [from, doc] of [['schemas', file], ['process.yaml', yaml]]) {
      found.push([`${type} ${from} $defs line`, doc.$defs.line.pattern, false]);
    }
  }
  const area = JSON.parse(fs.readFileSync(path.join(SKILL, 'extensions.schema.json'), 'utf8'))
    .properties.add_sensitive_areas.items.properties;
  found.push(['extensions name', area.name.pattern, false],
    ['extensions patterns', area.patterns.items.pattern, false]);
  return found;
}

test('the character lists of the schemas are the one rule, for each code point', () => {
  const found = patternsOf();
  // The primitives have a line and a text, demo-script and demo-evidence a line, each twice.
  assert.equal(found.length, 2 + 2 + 2 + 2);
  for (const [place, pattern, text] of found) {
    const regexp = new RegExp(pattern, 'u');
    const wrong = [];
    for (let cp = 0; cp <= 0x10ffff && wrong.length < 5; cp += 1) {
      if (cp >= 0xd800 && cp <= 0xdfff) continue;
      if (regexp.test(`a${String.fromCodePoint(cp)}b`) === isRefused(cp, text)) {
        wrong.push(`U+${cp.toString(16).toUpperCase().padStart(4, '0')}`);
      }
    }
    assert.deepEqual(wrong, [], `${place}: the list differs from Node's Unicode ` +
      `${process.versions.unicode} at these code points; it was made for Unicode ${UNICODE}`);
    assert.equal(regexp.test('a\u{1F468}\u200d\u{1F469}b'), true, `${place}: an emoji`);
  }
});

test('the extensions pattern in repository-settings.cjs is the pattern of the schema', () => {
  const source = fs.readFileSync(path.join(SKILL, 'lib/repository-settings.cjs'), 'utf8');
  const one = vm.runInNewContext(/const ONE_LINE =([^;]*);/.exec(source)[1]);
  const area = JSON.parse(fs.readFileSync(path.join(SKILL, 'extensions.schema.json'), 'utf8'))
    .properties.add_sensitive_areas.items.properties;
  assert.equal(one, area.name.pattern);
  assert.equal(one, area.patterns.items.pattern);
});

test('pull-request: no member has a tag character or U+200B, and each keeps emoji joiners', () => {
  const members = {
    title: (d, v) => { d.title = v; },
    text: (d, v) => { d.text = v; },
    step: (d, v) => { d.steps = [{ commit: C1, step: v }]; },
    collection: (d, v) => { d.target.collection = v; },
    path: (d, v) => { d.target.address = { system: 'x.org', path: v }; },
    branch: (d, v) => { d.branch = v; },
    base_branch: (d, v) => { d.base_branch = v; },
  };
  const errors = (set, value) => pullRequestErrors((d) => set(d, value));
  for (const [member, set] of Object.entries(members)) {
    assert.deepEqual(errors(set, 'ab'), [], member);
    assert.deepEqual(errors(set, 'a\u{1F468}\u200d\u{1F469}b'), [], `${member}: emoji`);
    for (const bad of ['a\u{E0041}b', 'a\u200bb', 'a\u00adb', 'a\u0600b', 'a\u2028b', 'a\u0085b']) {
      assert.notDeepEqual(errors(set, bad), [], `${member}: ${JSON.stringify(bad)}`);
    }
    const lines = member !== 'text';
    for (const bad of ['a\tb', 'a\nb', 'a\rb']) {
      assert.equal(errors(set, bad).length > 0, lines, `${member}: ${JSON.stringify(bad)}`);
    }
  }
  // A text keeps tab, line feed and carriage return and refuses any other control character.
  assert.deepEqual(errors(members.text, 'a\tb\r\nc'), []);
  assert.notDeepEqual(errors(members.text, 'a\u001bb'), []);
});

test('pull-request: a title of spaces and joiners alone is refused', () => {
  const title = (value) => pullRequestErrors((d) => { d.title = value; });
  for (const bad of ['\u200c', '\u200d', ' \u200c \u200d', '\u200d　 ']) {
    assert.notDeepEqual(title(bad), [], JSON.stringify(bad));
  }
  assert.deepEqual(title('\u200da'), []);
});

test('demo-script and demo-evidence: a title and an expected result have one line, no tag', () => {
  for (const [type, doc] of [['demo-script', SCRIPT_DOC], ['demo-evidence', EVIDENCE_DOC]]) {
    const errors = (set, value) => {
      const copy = clone(doc);
      set(copy, value);
      return schema.errors(schema.load(type), copy, 'scenario-1.json');
    };
    for (const [member, set] of Object.entries({
      title: (d, v) => { d.title = v; },
      'step title': (d, v) => { d.steps[0].title = v; },
      expected: (d, v) => { d.steps[0].expected = v; },
    })) {
      assert.deepEqual(errors(set, 'ab \u{1F468}\u200d\u{1F469}'), [], `${type} ${member}`);
      for (const bad of ['a\u{E0041}b', 'a\u200bb', 'a\tb', 'a\nb', 'a\rb', 'a\u001bb']) {
        assert.notDeepEqual(errors(set, bad), [], `${type} ${member}: ${JSON.stringify(bad)}`);
      }
    }
  }
});

test('process.yaml writes a character above U+FFFF as \\UXXXXXXXX, no surrogate pair', () => {
  const yaml = fs.readFileSync(PROCESS, 'utf8');
  assert.equal(/\\u[dD][89abAB][0-9a-fA-F]{2}/.test(yaml), false);
  assert.match(yaml, /\\U000e0041|\\U000e0020-\\U000e007f/);
});

test('the decoder of the json_schema blocks reads YAML escapes as a YAML reader does', () => {
  assert.equal(decodeSchema('"a\\U000e0041b"'), '"a\\udb40\\udc41b"');
  assert.equal(JSON.parse(decodeSchema('"\\U0001F468"')), '\u{1F468}');
  // An escaped backslash before U is a backslash and a letter, not an escape.
  assert.equal(JSON.parse(decodeSchema('"\\\\U000e0041"')), '\\U000e0041');
  assert.equal(JSON.parse(decodeSchema('"\\"\\U000e0041"')), '"\u{e0041}');
  for (const bad of ['\\U000e0041', '"\\x41"', '"\\e"', '"\\U0000e041"', '"\\U000e00"', '"a" \\n',
    '"\\U00110000"']) {
    assert.throws(() => decodeSchema(bad), bad);
  }
  // Each block of process.yaml decodes, so each of its escapes is in a double-quoted string.
  const blocks = artifactEntries().filter((entry) => entry.json_schema);
  assert.equal(blocks.length, CUSTOM_JSON_TYPES.length);
});

test('pull-request: a refused character in a finding has its code point and the rule', () => {
  const found = (change) => pullRequestErrors(change).map((one) => one.split('\n'));
  const line = 'One line of text: no control character, no U+2028 or U+2029, and no Cf ' +
    'character but U+200C and U+200D (emoji joiners).';
  const [text] = found((d) => { d.text = 'a\r\nb\nc\u0001d'; });
  assert.equal(text[0], 'Remove U+0001 from line 3 of /text of pull-request.json.');
  assert.match(text[1], /^Markdown\. Of the control characters it has only tab, line feed and /);
  const [title] = found((d) => { d.title = 'a\u0600'; });
  assert.deepEqual(title, ['Remove U+0600 from /title of pull-request.json.', line]);
  const [step] = found((d) => { d.steps = [{ commit: C1, step: 'x\u{E0041}' }]; });
  assert.deepEqual(step, ['Remove U+E0041 from /steps/0/step of pull-request.json.', line]);
  const [lineBreak] = found((d) => { d.text = 'a\nb\u2028'; });
  assert.equal(lineBreak[0], 'Remove U+2028 from line 2 of /text of pull-request.json.');
  // A title of spaces and joiners has no character to remove: the rule is the cause.
  assert.deepEqual(found((d) => { d.title = ' \u200d'; }), [[
    'Write /title of pull-request.json so that it matches its pattern.',
    'A title has a character other than spaces and joiners (U+200C, U+200D). ' +
      'It is " \\u200d".']]);
});

test('open.url of demo-script and path of acceptance-lock refuse the one rule too', () => {
  const script = (url) => {
    const doc = clone(SCRIPT_DOC);
    doc.setup[0].url = url;
    return schema.errors(schema.load('demo-script'), doc, 'scenario-1.json');
  };
  const lock = (file) => {
    const doc = clone(LOCK_DOC);
    doc.checks[0].path = file;
    return schema.errors(schema.load('acceptance-lock'), doc, 'acceptance-lock.json');
  };
  // A tab, CR or LF fails the \S pattern and the line rule: one finding, with the code point.
  const open = (url) => schema.errors(schema.load('demo-script'), { do: 'open', url },
    'scenario-1.json', 'open');
  for (const [bad, code] of [['\t', '0009'], ['\r', '000D'], ['\n', '000A']]) {
    assert.equal(open(`/a${bad}b`).length, 1, code);
    assert.match(open(`/a${bad}b`)[0], new RegExp(`^Remove U\\+${code} from `), code);
    assert.equal(lock(`tests/a${bad}b.test.ts`).length, 1, code);
    assert.match(lock(`tests/a${bad}b.test.ts`)[0], new RegExp(`^Remove U\\+${code} from `));
  }
  // A space is no refused character: the pattern finding stays.
  assert.match(open('/a b')[0], /^Write \/url of scenario-1\.json so that it matches its pattern/);
  assert.deepEqual(script('/sign-in?a=\u{1F468}\u200d\u{1F469}'), []);
  assert.deepEqual(lock('tests/a\u{1F468}\u200d\u{1F469}.test.ts'), []);
  for (const bad of ['\u202e', '\u{E0041}', '\u200b', '\u0600', '\u0001']) {
    assert.notDeepEqual(script(`/sign${bad}-in`), [], `url ${JSON.stringify(bad)}`);
    assert.notDeepEqual(lock(`tests/a${bad}.test.ts`), [], `path ${JSON.stringify(bad)}`);
  }
});

test('pull-request: the primitives are $refs to the primitives file, twice', () => {
  const ID = 'https://qory.dev/contracts/harness/v1/primitives.schema.json';
  const entry = artifactEntries().find((one) => one.name === 'pull-request');
  assert.deepEqual(entry.deliver, '{send: after_gate}');
  const file = JSON.parse(fs.readFileSync(path.join(SKILL, 'schemas/pull-request.schema.json'),
    'utf8'));
  for (const doc of [file, entry.json_schema]) {
    for (const name of ['line', 'title', 'text', 'reference']) {
      const ref = { $ref: `${ID}#/$defs/${name}` };
      // text is the body of the draft: it has the marker rule beside its $ref.
      if (name === 'text') ref.not = { pattern: '(^|\\n)<!-- qory:(start|end) -->' };
      assert.deepEqual(doc.$defs[name], ref, name);
    }
    assert.deepEqual(doc.properties.target, { title: 'Target', $ref: '#/$defs/reference' });
    assert.deepEqual(doc.properties.draft, { title: 'Draft', type: 'boolean', const: true });
  }
  const primitives = JSON.parse(fs.readFileSync(path.join(SKILL, 'schemas/primitives.schema.json'),
    'utf8'));
  assert.equal(primitives.$id, ID);
  // The checks of the module resolve the address from that file, and read no network.
  const loaded = schema.load('pull-request');
  assert.equal(loaded.schema.$defs.title.type, 'string');
  assert.equal(loaded.schema.$defs.reference.properties.collection.maxLength, 200);
  assert.equal(JSON.stringify(loaded.schema).includes('qory.dev'), false);
});

test('pull-request: draft is true, and a draft of false is refused', () => {
  assert.deepEqual(pullRequestErrors((d) => { d.draft = true; }), []);
  const refused = pullRequestErrors((d) => { d.draft = false; });
  assert.deepEqual(refused, ['Set /draft of pull-request.json to true.\nIt is false.']);
  fails(push(fixture(), 'pull-request', [PR_FILE, { ...clone(PULL_REQUEST), draft: false }]),
    /^Set \/draft of pull-request\.json to true\./);
});

test('the schema loader writes out a $ref to the $id of another file of its folder', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inline-'));
  const ID = 'https://example.org/schemas/words.schema.json';
  fs.writeFileSync(path.join(dir, 'words.schema.json'), JSON.stringify({ $id: ID, $defs: {
    word: { type: 'string', pattern: '^[a-z]+$' },
    pair: { type: 'array', items: { $ref: '#/$defs/word' }, minItems: 2, maxItems: 2 } } }));
  fs.writeFileSync(path.join(dir, 'doc.schema.json'), JSON.stringify({ type: 'object',
    properties: { one: { $ref: `${ID}#/$defs/word` }, two: { $ref: `${ID}#/$defs/pair` },
      three: { type: 'string', maxLength: 3, $ref: `${ID}#/$defs/word` },
      four: { $ref: '#/$defs/local' } },
    $defs: { local: { type: 'integer' } } }));
  const loaded = core.load(dir, 'doc');
  assert.deepEqual(loaded.schema.properties.one, { type: 'string', pattern: '^[a-z]+$' });
  assert.deepEqual(loaded.schema.properties.two.items, { type: 'string', pattern: '^[a-z]+$' });
  assert.deepEqual(loaded.schema.properties.three, { type: 'string', maxLength: 3,
    allOf: [{ type: 'string', pattern: '^[a-z]+$' }] });
  assert.deepEqual(loaded.schema.properties.four, { $ref: '#/$defs/local' });
  const found = (value) => core.errors(loaded, value, 'doc.json');
  assert.deepEqual(found({ one: 'a', two: ['b', 'c'], three: 'abc', four: 1 }), []);
  assert.notDeepEqual(found({ one: 'A' }), []);
  assert.notDeepEqual(found({ two: ['b', 'C'] }), []);
  assert.notDeepEqual(found({ three: 'abcd' }), []);
  // An address that no file of the folder has, or a definition that the file lacks, is a fix.
  for (const ref of ['https://example.org/other.json#/$defs/word', `${ID}#/$defs/none`]) {
    fs.writeFileSync(path.join(dir, 'bad.schema.json'), JSON.stringify({ $ref: ref }));
    assert.throws(() => core.load(dir, 'bad'),
      /^Error: Fix bad\.schema\.json\.\n\$ref .* matches no /);
  }
  // A $ref splits at the first #: a second # is part of the pointer, which no definition has.
  fs.writeFileSync(path.join(dir, 'bad.schema.json'),
    JSON.stringify({ $ref: `${ID}#/$defs/word#/x` }));
  assert.throws(() => core.load(dir, 'bad'),
    /^Error: Fix bad\.schema\.json\.\n\$ref .* matches no /);
  // Two files with one $id, and a file that is not JSON or has null, are fixes that name it.
  const use = (name, text) => fs.writeFileSync(path.join(dir, name), text);
  use('bad.schema.json', JSON.stringify({ $ref: `${ID}#/$defs/word` }));
  use('copy.schema.json', JSON.stringify({ $id: ID, $defs: {} }));
  assert.throws(() => core.load(dir, 'bad'),
    /^Error: Fix \w+\.schema\.json\.\nIt has the \$id \S+, which \w+\.schema\.json has too\.$/);
  fs.rmSync(path.join(dir, 'copy.schema.json'));
  use('broken.schema.json', '{ not json');
  assert.throws(() => core.load(dir, 'bad'),
    /^Error: Fix broken\.schema\.json\.\nThe file is not JSON: /);
  use('broken.schema.json', 'null');
  assert.throws(() => core.load(dir, 'bad'),
    /^Error: Fix broken\.schema\.json\.\nThe file has null, and a schema is an object\.$/);
  fs.rmSync(path.join(dir, 'broken.schema.json'));
  // A definition that refers to itself without end names the file that has the $ref.
  use('loop.schema.json', JSON.stringify({ $id: 'https://example.org/loop.schema.json',
    $defs: { a: { $ref: '#/$defs/b' }, b: { $ref: '#/$defs/a' } } }));
  use('bad.schema.json', JSON.stringify({ $ref: 'https://example.org/loop.schema.json#/$defs/a' }));
  assert.throws(() => core.load(dir, 'bad'),
    /^Error: Fix loop\.schema\.json\.\n\$ref #\/\$defs\/[ab] refers to itself without end\.$/);
});

// No schema file and no json_schema block decodes to a control character but tab, LF or CR:
// Apiary's reader refuses one, so each range is a regex escape (\x00-\x1f) that JavaScript
// with the u flag, PCRE and Go RE2 read.
test('no schema decodes to a control character, but tab, line feed and carriage return', () => {
  const CONTROL = /[\p{Cc}]/u;
  const hold = (node) => {
    if (typeof node === 'string') {
      return [...node].filter((c) => CONTROL.test(c) && !'\t\n\r'.includes(c));
    }
    if (node === null || typeof node !== 'object') return [];
    return Object.entries(node).flatMap(([key, value]) => [...hold(key), ...hold(value)]);
  };
  const files = [...fs.readdirSync(path.join(SKILL, 'schemas')).map((name) => `schemas/${name}`),
    'extensions.schema.json'].filter((name) => name.endsWith('.json'));
  assert.equal(files.length, 13, files.join(' '));
  for (const name of files) {
    const doc = JSON.parse(fs.readFileSync(path.join(SKILL, name), 'utf8'));
    assert.deepEqual(hold(doc), [], name);
  }
  for (const entry of artifactEntries()) {
    assert.deepEqual(hold(entry.json_schema || {}), [], `process.yaml ${entry.name}`);
  }
});

test('schema: a oneOf of forms that each require one member names the members', () => {
  // Catches: a finding that counts forms where the forms are a choice of one member.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'one-of-'));
  fs.writeFileSync(path.join(dir, 'pick.schema.json'), JSON.stringify({ type: 'object',
    oneOf: [{ required: ['a'] }, { required: ['b'] }, { required: ['c'] }] }));
  fs.writeFileSync(path.join(dir, 'pair.schema.json'), JSON.stringify({ type: 'object',
    oneOf: [{ required: ['a'] }, { required: ['b'], type: 'object' }] }));
  const pick = core.load(dir, 'pick');
  assert.deepEqual(core.errors(pick, { a: 1 }, 'pick.json'), []);
  assert.deepEqual(core.errors(pick, {}, 'pick.json'),
    ['Set exactly one of a, b, and c in pick.json.\nIt has none of them.']);
  assert.deepEqual(core.errors(pick, { a: 1, c: 2 }, 'pick.json'),
    ['Set exactly one of a, b, and c in pick.json.\nIt has 2 of them.']);
  // A form with another keyword is no choice of one member: the finding counts the forms.
  assert.deepEqual(core.errors(core.load(dir, 'pair'), {}, 'pair.json'),
    ['Write pair.json in exactly one of its 2 forms.\nIt fits 0.']);
});

// The texts that a member reads about Build: the template's description and the descriptions
// of Build and Release, as the review of the texts approved them.
test('process.yaml describes Build and its approval as approved', () => {
  const yaml = fs.readFileSync(PROCESS, 'utf8');
  const template = yaml.split('\ndescription: |-\n')[1].split('\ntype: ')[0]
    .split('\n').map((line) => line.replace(/^ {2}/, '')).join('\n');
  const approval = 'with no member after a clean review, or with the member who accepts an ' +
    'escalation';
  assert.deepEqual([template, stageOf('Build').description, stageOf('Release').description], [
    'Each ticket comes from a work source, such as an issue tracker. Agents take the ticket ' +
      'through the stages. A member approves the result of each stage before the next stage ' +
      'starts, except Build, whose approval Qory Apiary records ' + approval +
      '. Changes go to your repositories through the destination you connect.\n\n' +
      'You connect: where work comes from, where changes go, and a model.',
    'Agents plan the change and write acceptance checks that fail on the code as it is. Then ' +
      'they change the code and review it. Before ' +
      'each review, the full test suite runs. The stage ends with a build report. When the ' +
      'review is clean, or a member accepts an escalation, Qory Apiary sends the change for ' +
      'review to the destination you connect. On the Fast track, one session makes the ' +
      'change and one short review reads it.',
    'Build sends the change to each repository for review. A member reviews it there and ' +
      'merges it. The stage ends when the destination has the change for each repository.',
  ]);
  // The maintainers' doc of the process and the CHANGELOG say the same of Build's approval as
  // the template, and send the change after that approval, as Build's description has it.
  for (const file of ['modules/software-factory/docs/process.md', 'CHANGELOG.md']) {
    const text = fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replace(/\s+/g, ' ');
    assert.ok(text.includes(`records the stage's approval ${approval}`), file);
    assert.match(text, /sends the pull request (to the destination )?after that approval/, file);
  }
});

// ---- The limit on a change of the criteria in a locked stage ------------------------------

// A stage object of the work item, as qory writes it to stage.json for the push check: the six
// members of the run API before criteria_locked, and criteria_locked unless locked is undefined.
const STAGE = (locked) => ({ id: 'st_6ns22c4pav', name: 'Build', slug: 'build', round: 2,
  rounds: 3, state: 'running', ...(locked === undefined ? {} : { criteria_locked: locked }) });

// A note of the work item with the ticks of ids, or with no member criteria for null.
const NOTE = (id, ids, kind = 'request_changes') => ({ id, kind, stage_id: 'st_6ns22c4pav',
  by: { name: 'Sam Example' }, note: 'Change the reply.',
  ...(ids === null ? {} : { criteria: ids }), artifact_version_id: null,
  at: '2026-10-19T09:00:00Z' });

// reworded returns the criteria of doc, or of the testdata, with the text of each id of ids
// changed.
const reworded = (ids, doc = criteriaDoc()) => {
  const out = clone(doc);
  for (const id of ids) {
    const one = criterionOf(out.criteria, id);
    one.text = one.text.replace(/\.$/, ' in every reply.');
  }
  return out;
};

// workflowInputs writes an inputs.json whose workflow has name, or none for null, and returns its
// path, for --inputs of a check.
function workflowInputs(name) {
  const file = path.join(tmp, `inputs-${++folders}.json`);
  write(tmp, path.basename(file), { qory: name === null ? {} : { workflow: { name } } });
  return file;
}

// pushCriteria runs the push check of doc on the push store of root, with notes.json and
// stage.json in the store unless they are undefined; stage may also be the text of the file.
// workflow is the name of the workflow in the inputs of the push, or undefined for a push
// with no --inputs.
function pushCriteria(root, doc, { notes, stage, workflow } = {}) {
  const store = pushStore(root, 'acceptance-criteria');
  if (notes !== undefined) write(store, 'notes.json', notes);
  if (stage !== undefined) write(store, 'stage.json', stage);
  const folder = path.join(tmp, `files-${++folders}`);
  fs.mkdirSync(folder);
  write(folder, 'acceptance-criteria.json', doc);
  return call({ cwd: store, artifacts: [] },
    ['push', 'acceptance-criteria',
      ...(workflow === undefined ? [] : ['--inputs', workflowInputs(workflow)]),
      path.join(folder, 'acceptance-criteria.json')]);
}

// stored stores doc in root as criteria version number, which a run linked to the note id.
function stored(root, number, doc, id) {
  version(root, 'acceptance-criteria', 'main', number, 'acceptance-criteria.json', doc);
  listed(root, 'acceptance-criteria', number, `av_ac${number}`,
    { decision: id, decision_at: '2026-10-19T09:00:00Z', at: `2026-10-19T1${number}:00:00Z` });
}

const LOCKED_STAGE = STAGE(true);

// accepted asserts that the push check of the criteria passed with no finding: the line of
// the check is its one line.
function accepted(result) {
  assert.equal(result.status, 0, result.out);
  assert.equal(result.lines.length, 1, result.out);
  assert.match(result.lines[0], /^Checked acceptance-criteria \(/);
}
const UNTICKED = (ids) => new RegExp(`^Leave ${ids} as version \\d+ has (it|them), or ask a ` +
  'question about each: a member\'s answer lets the run change it\\. In this stage a run may ' +
  'change only');

// AGAIN is the start of a finding of a push that could not read what the limit reads.
const AGAIN = 'Push again; if it fails again, tell the person who runs Qory\\. ';

test('a locked stage lets a push change only the criteria that a note ticks', () => {
  const root = fixture();
  accepted(pushCriteria(root, reworded(['ac-3']), { notes: [NOTE('gd_a', ['ac-3'])],
    stage: LOCKED_STAGE }));
  const wider = pushCriteria(root, reworded(['ac-2', 'ac-3']),
    { notes: [NOTE('gd_a', ['ac-3'])], stage: LOCKED_STAGE });
  fails(wider, UNTICKED('ac-2'));
  assert.doesNotMatch(wider.out, /Leave ac-2 and ac-3/);
  // A removed criterion is a change too.
  const removed = criteriaDoc((list) => {
    criterionOf(list, 'ac-4').removed = { reason: 'Dropped.' };
  });
  fails(pushCriteria(root, removed, { notes: [NOTE('gd_a', ['ac-3'])], stage: LOCKED_STAGE }),
    UNTICKED('ac-4'));
});

test('a note with no criteria, with [], or of another kind opens no criterion', () => {
  const root = fixture();
  for (const notes of [[NOTE('gd_a', null)], [NOTE('gd_a', [])], [NOTE('rc_a', null, 'answer')],
    [NOTE('an_a', ['ac-3'], 'answer')], [NOTE(null, ['ac-3'], 'check')],
    [NOTE('gd_a', 'ac-3')], [NOTE('gd_a', ['AC-3', 3])], []]) {
    fails(pushCriteria(root, reworded(['ac-3']), { notes, stage: LOCKED_STAGE }), UNTICKED('ac-3'));
  }
});

test('the ticks of several notes add up', () => {
  const root = fixture();
  accepted(pushCriteria(root, reworded(['ac-1', 'ac-3']),
    { notes: [NOTE('gd_a', ['ac-1']), NOTE('es_b', ['ac-3'], 'escalation')],
      stage: LOCKED_STAGE }));
  fails(pushCriteria(root, reworded(['ac-1', 'ac-2', 'ac-3', 'ac-4']),
    { notes: [], stage: LOCKED_STAGE }),
    UNTICKED('ac-1, ac-2 and 2 more'));
  // The whole list has a line of its own.
  assert.match(pushCriteria(root, reworded(['ac-1', 'ac-2', 'ac-3', 'ac-4']),
    { notes: [], stage: LOCKED_STAGE }).out,
  /^ {2}This version changes ac-1, ac-2, ac-3 and ac-4\.$/m);
});

// ADDED is the start of the finding of a version that adds criteria with no opening.
const ADDED = (ids) => new RegExp(`^Take out ${ids}, or ask a question about (it|each): a ` +
  'member\'s answer adds it\\. In this stage a run adds one criterion for each point of ' +
  `the feedback that adds one.* This version adds ${ids}\\.`);

// withAdded returns doc with one new criterion for each id of ids at its end.
const withAdded = (ids, doc = criteriaDoc()) => {
  const out = clone(doc);
  for (const id of ids) {
    out.criteria.push({ id, text: `The reply lists the hours of line ${id}.`, check: 'Tests' });
  }
  return out;
};

// storeFeedback stores a feedback with one source, the note gd_a, and points as version 1 of
// the feedback of root.
function storeFeedback(root, points) {
  version(root, 'feedback', 'main', 1, 'feedback.json', {
    sources: [{ kind: 'note', id: 'gd_a', at: '2026-10-19T09:00:00Z', by: 'Sam Example',
      text: 'Add the hours of the phone line.' }],
    points: points.map((point, at) => ({ id: `p${at + 1}`, source: 'gd_a',
      quote: 'Add the hours of the phone line.', sort: 'criterion-change',
      output: 'acceptance-criteria', change: 'Add the hours of the phone line.', ...point })) });
  if (!JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8')).artifacts
    .some((one) => one.type === 'feedback')) listed(root, 'feedback', 1, 'av_f1');
}

test('an added criterion needs an opening of its own, also beside a record or a tick', () => {
  const root = fixture();
  approvedAt(root, '2026-10-18T10:00:00Z');
  const open = { notes: [], stage: LOCKED_STAGE };
  // With no feedback, no run adds a criterion, whatever its workflow.
  fails(pushCriteria(root, withAdded(['ac-5']), open), ADDED('ac-5'));
  fails(pushCriteria(root, withAdded(['ac-5']), BY_PLAN), ADDED('ac-5'));
  const told = pushCriteria(root, withAdded(['ac-5', 'ac-6']), open).lines;
  assert.match(told.map((line) => line.trim()).join(' '), ADDED('ac-5 and ac-6'));
  assert.ok(told.every((line) => line.length <= 200), told.join('\n'));
  // The record of a reword of ac-4 opens ac-4, and no criterion that rides on its push:
  // neither a new one, nor the removal or the reword of another.
  storeRecord(root, RECORD('2026-10-18T12:00:00Z'));
  accepted(pushCriteria(root, reworded(['ac-4']), BY_PLAN));
  const rides = pushCriteria(root, withAdded(['ac-5'], reworded(['ac-4'])), BY_PLAN);
  fails(rides, ADDED('ac-5'));
  assert.doesNotMatch(rides.out, /Leave ac-/);
  const gone = reworded(['ac-4']);
  criterionOf(gone.criteria, 'ac-3').removed = { reason: 'Dropped.' };
  const removal = pushCriteria(root, gone, BY_PLAN);
  fails(removal, UNTICKED('ac-3'));
  assert.match(removal.out, /^ {2}This version changes ac-3\.$/m);
  // A record about the new criterion opens nothing either.
  storeRecord(root, { questions: RECORD('2026-10-18T12:00:00Z').questions
    .map((one) => ({ ...one, about: { ...one.about, item: 'ac-5' } })) });
  fails(pushCriteria(root, withAdded(['ac-5']), BY_PLAN), ADDED('ac-5'));
  // A tick opens its criterion, and no new one beside it.
  const ticked = { notes: [NOTE('gd_a', ['ac-1'])], stage: LOCKED_STAGE };
  accepted(pushCriteria(root, reworded(['ac-1']), ticked));
  const both = pushCriteria(root, withAdded(['ac-5'], reworded(['ac-1', 'ac-2'])), ticked);
  fails(both, ADDED('ac-5'));
  fails(both, UNTICKED('ac-2'));
  // A check in a run finds the same.
  const show = { stage: LOCKED_STAGE, notes: [] };
  fails(checkCriteria(root, withAdded(['ac-5']), show, 'plan-the-build'), ADDED('ac-5'));
  // Where the criteria are not locked, such as in Shape, and with no version to compare
  // with, a run adds criteria as before.
  accepted(pushCriteria(root, withAdded(['ac-5']), { notes: [], stage: STAGE(false) }));
  accepted(pushCriteria(root, withAdded(['ac-5']), { notes: [] }));
  // A version that a person stored is the one to compare with: its new criterion is no
  // addition of the run.
  version(root, 'acceptance-criteria', 'main', 2, 'acceptance-criteria.json',
    withAdded(['ac-5']));
  listed(root, 'acceptance-criteria', 2, 'av_ac2', { at: '2026-10-19T08:00:00Z' });
  indexed(root, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-criteria').versions[0].writer =
      { kind: 'person', name: 'Sam Example' };
  });
  accepted(pushCriteria(root, withAdded(['ac-5']), open));
  fails(pushCriteria(root, withAdded(['ac-5', 'ac-6']), open), ADDED('ac-6'));
});

test('a point of the feedback that adds a criterion opens one new criterion', () => {
  const root = fixture();
  approvedAt(root, '2026-10-18T10:00:00Z');
  const open = { notes: [NOTE('gd_a', [])], stage: LOCKED_STAGE };
  storeFeedback(root, [{}]);
  accepted(pushCriteria(root, withAdded(['ac-5']), open));
  // One point adds one criterion: the second new one has no opening.
  fails(pushCriteria(root, withAdded(['ac-5', 'ac-6']), open), ADDED('ac-6'));
  storeFeedback(root, [{}, {}]);
  accepted(pushCriteria(root, withAdded(['ac-5', 'ac-6']), open));
  // A point on a criterion that the version has, a point of another sort and a point on
  // the demo scenarios add none.
  for (const point of [{ item: 'ac-4' }, { sort: 'outside' }, { sort: 'question' },
    { output: 'demo-scenarios' }]) {
    storeFeedback(root, [point]);
    fails(pushCriteria(root, withAdded(['ac-5']), open), ADDED('ac-5'));
  }
  // A group that waits for an answer adds none, nor one that a version ended.
  storeFeedback(root, [{}]);
  storeRecord(root, { questions: [{ id: 'q7', question: 'Which hours does the line have?',
    about: { type: 'feedback', name: 'main', item: 'p1' },
    options: [{ title: 'Day', explanation: 'Open by day.' },
      { title: 'Night', explanation: 'Open by night.' }],
    state: 'open', asked: { run: 3, at: '2026-10-19T09:30:00Z' } }] });
  fails(pushCriteria(root, withAdded(['ac-5']), open), ADDED('ac-5'));
  storeRecord(root, { questions: [] });
  accepted(pushCriteria(root, withAdded(['ac-5']), open));
  stored(root, 2, withAdded(['ac-5']), 'gd_a');
  fails(pushCriteria(root, withAdded(['ac-5', 'ac-6']), open), ADDED('ac-6'));
});

test('a removed criterion never comes back, with a record, a tick or a point', () => {
  const root = fixture();
  approvedAt(root, '2026-10-18T10:00:00Z');
  const without = criteriaDoc((list) => {
    criterionOf(list, 'ac-4').removed = { reason: 'Dropped.' };
  });
  stored(root, 2, without, 'gd_0');
  storeRecord(root, RECORD('2026-10-19T13:00:00Z'));
  storeFeedback(root, [{ item: 'ac-4' }]);
  const back = pushCriteria(root, criteriaDoc(), { notes: [NOTE('gd_a', ['ac-4'])],
    stage: LOCKED_STAGE, workflow: 'plan-the-build' });
  fails(back, ADDED('ac-4'));
  fails(back, /^Keep ac-4 removed in acceptance-criteria\.json\./);
});

test('two pushes in one round are each checked against the version before', () => {
  const root = fixture();
  const notes = [NOTE('gd_a', ['ac-1']), NOTE('gd_b', ['ac-3'])];
  const first = reworded(['ac-1']);
  accepted(pushCriteria(root, first, { notes, stage: LOCKED_STAGE }));
  stored(root, 2, first, 'gd_a');
  accepted(pushCriteria(root, reworded(['ac-3'], first), { notes, stage: LOCKED_STAGE }));
  fails(pushCriteria(root, reworded(['ac-2', 'ac-3'], first), { notes, stage: LOCKED_STAGE }),
    UNTICKED('ac-2'));
});

test('a second round passes only with its own ticks', () => {
  const root = fixture();
  const first = reworded(['ac-1']);
  stored(root, 2, first, 'gd_a');
  // Round 1 ended with a result, so its note has [] now.
  const notes = [NOTE('gd_a', []), NOTE('gd_c', ['ac-3'])];
  accepted(pushCriteria(root, reworded(['ac-3'], first), { notes, stage: LOCKED_STAGE }));
  const again = reworded(['ac-3'], first);
  criterionOf(again.criteria, 'ac-1').text = 'The saved reply lists the support hours.';
  fails(pushCriteria(root, again, { notes, stage: LOCKED_STAGE }), UNTICKED('ac-1'));
  accepted(pushCriteria(root, again, { notes: [NOTE('gd_a', []), NOTE('gd_c', ['ac-1', 'ac-3'])],
    stage: LOCKED_STAGE }));
});

test('an answer after the approval opens the criterion of its question', () => {
  const root = fixture();
  indexed(root, (index) => {
    const entry = index.artifacts.find((one) => one.type === 'acceptance-criteria').versions[0];
    entry.approvals = [{ by: { name: 'Sam Example' }, stage_id: 'st_p9w5cvh311',
      at: '2026-10-18T10:00:00Z' }];
  });
  const questions = (at) => ({ questions: [{ id: 'q9', question: 'Which hours apply?',
    about: { type: 'acceptance-criteria', name: 'main', item: 'ac-2' },
    options: [{ title: 'Every day', explanation: 'The hours apply every day.',
      proposal: 'The reply states that the hours apply every day.' }],
    state: 'answered', asked: { run: 3, at: '2026-10-18T11:00:00Z' },
    answer: { option: 'Every day', by: { name: 'Sam Example' }, at } }] });
  version(root, 'questions', 'main', 1, 'questions.json', questions('2026-10-18T12:00:00Z'));
  listed(root, 'questions', 1, 'av_q1');
  accepted(pushCriteria(root, reworded(['ac-2']), { notes: [], stage: LOCKED_STAGE }));
  version(root, 'questions', 'main', 1, 'questions.json', questions('2026-10-18T09:00:00Z'));
  fails(pushCriteria(root, reworded(['ac-2']), { notes: [], stage: LOCKED_STAGE }),
    UNTICKED('ac-2'));
  // Only an answered question opens its criterion: one that is withdrawn or open again, with
  // the answer still in it, opens nothing.
  for (const state of ['withdrawn', 'open']) {
    const kept = questions('2026-10-18T12:00:00Z');
    kept.questions[0].state = state;
    version(root, 'questions', 'main', 1, 'questions.json', kept);
    fails(pushCriteria(root, reworded(['ac-2']), { notes: [], stage: LOCKED_STAGE }),
      UNTICKED('ac-2'));
  }
  // A store that lacks the questions that index.json lists cannot tell the answers.
  fs.rmSync(path.join(root, 'questions'), { recursive: true });
  fails(pushCriteria(root, reworded(['ac-2']), { notes: [], stage: LOCKED_STAGE }),
    new RegExp(`^${AGAIN}The check could not read the questions`));
});

// RECORD returns the questions with one record of a change of ac-4, decided at the time at
// by run 3, of the kind changed, with the members of more.
const RECORD_WHAT = 'AC-4 now says "every day", not "on weekdays".';
const RECORD = (at, changed = 'criterion', more = {}) => ({ questions: [{ id: 'q9',
  question: 'What changed for AC-4, "The reply lists the opening hours"?',
  about: { type: 'acceptance-criteria', name: 'main', item: 'ac-4' },
  options: [{ title: RECORD_WHAT, explanation: 'The service is open every day.' },
    { title: 'Undo this change', explanation: 'Sends this back to be redone.' }],
  state: 'decided', asked: { run: 3, at },
  decision: { option: RECORD_WHAT, reason: 'The service is open every day.', changed, run: 3,
    at }, ...more }] });

// storeRecord stores questions as version 1 of the questions of root.
function storeRecord(root, questions) {
  version(root, 'questions', 'main', 1, 'questions.json', questions);
  if (!JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8')).artifacts
    .some((one) => one.type === 'questions')) listed(root, 'questions', 1, 'av_q1');
}

// approvedAt gives the approved criteria version of root one approval of a person at the time.
function approvedAt(root, at) {
  indexed(root, (index) => {
    const entry = index.artifacts.find((one) => one.type === 'acceptance-criteria').versions[0];
    entry.approvals = [{ by: { name: 'Sam Example' }, stage_id: 'st_p9w5cvh311', at }];
  });
}

const BY_PLAN = { notes: [], stage: LOCKED_STAGE, workflow: 'plan-the-build' };

test('a record of a changed criterion after the approval opens that criterion', () => {
  const root = fixture();
  approvedAt(root, '2026-10-18T10:00:00Z');
  storeRecord(root, RECORD('2026-10-18T12:00:00Z'));
  accepted(pushCriteria(root, reworded(['ac-4']), BY_PLAN));
  // The record opens its criterion alone.
  fails(pushCriteria(root, reworded(['ac-3', 'ac-4']), BY_PLAN), UNTICKED('ac-3'));
  // A record before the approval, or of another kind, opens nothing.
  storeRecord(root, RECORD('2026-10-18T09:00:00Z'));
  fails(pushCriteria(root, reworded(['ac-4']), BY_PLAN), UNTICKED('ac-4'));
  storeRecord(root, RECORD('2026-10-18T12:00:00Z', 'check'));
  fails(pushCriteria(root, reworded(['ac-4']), BY_PLAN), UNTICKED('ac-4'));
  // A withdrawn record, and one that a member answered with its second option, open nothing.
  storeRecord(root, RECORD('2026-10-18T12:00:00Z', 'criterion', { state: 'withdrawn' }));
  fails(pushCriteria(root, reworded(['ac-4']), BY_PLAN), UNTICKED('ac-4'));
  const answered = (option) => RECORD('2026-10-18T12:00:00Z', 'criterion', {
    state: 'answered', answer: { option, by: { name: 'Sam Example' }, at: '2026-10-18T13:00:00Z' },
  });
  storeRecord(root, answered('Undo this change'));
  fails(pushCriteria(root, reworded(['ac-4']), BY_PLAN), UNTICKED('ac-4'));
  // A member who picked the change keeps it open.
  storeRecord(root, answered(RECORD_WHAT));
  accepted(pushCriteria(root, reworded(['ac-4']), BY_PLAN));
});

test('a record opens a criterion only for plan-the-build, and never its removal', () => {
  const root = fixture();
  approvedAt(root, '2026-10-18T10:00:00Z');
  storeRecord(root, RECORD('2026-10-18T12:00:00Z'));
  const limit = (workflow, doc = reworded(['ac-4'])) => pushCriteria(root, doc,
    { notes: [], stage: LOCKED_STAGE, workflow });
  accepted(limit('plan-the-build'));
  // Another workflow, inputs that name none, and a push with no inputs fail closed.
  for (const workflow of ['write-acceptance-checks', 'implement-changes', 'triage-review',
    'shape-a-ticket', null, undefined]) {
    fails(limit(workflow), UNTICKED('ac-4'));
  }
  const told = limit('triage-review').lines;
  assert.ok(told.includes('  plan-the-build may also change the words of a criterion, once ' +
    'the questions have the record of that change, but never a criterion whose change a ' +
    'member undid.'), told.join('\n'));
  assert.ok(told.includes('  For a criterion that a demo checks, the questions also need the ' +
    'record of the change of its demo scenario, and its check stays as it is.'));
  assert.ok(told.every((line) => line.length <= 200), told.join('\n'));
  // Inputs that cannot be read, or whose workflow is no map, open nothing either.
  const store = pushStore(root, 'acceptance-criteria');
  write(store, 'notes.json', []);
  write(store, 'stage.json', LOCKED_STAGE);
  write(store, 'acceptance-criteria.json', reworded(['ac-4']));
  for (const bytes of ['{ not json', '{"qory":{"workflow":"plan-the-build"}}',
    '{"qory":{"workflow":{"name":["plan-the-build"]}}}']) {
    fs.writeFileSync(path.join(store, 'in.json'), bytes);
    fails(call({ cwd: store, artifacts: [] }, ['push', 'acceptance-criteria', '--inputs',
      path.join(store, 'in.json'), path.join(store, 'acceptance-criteria.json')]),
    UNTICKED('ac-4'));
  }
  // Only a member withdraws a criterion: the record opens no removal of it.
  const removed = criteriaDoc((list) => {
    criterionOf(list, 'ac-4').removed = { reason: 'Dropped.' };
  });
  fails(limit('plan-the-build', removed), UNTICKED('ac-4'));
  // A criterion that a demo checks, before or after the change, stays closed with the record
  // of its change alone: no run changed the demo scenario with it.
  const demo = (id) => ({ questions: RECORD('2026-10-18T12:00:00Z').questions
    .map((one) => ({ ...one, about: { ...one.about, item: id } })) });
  storeRecord(root, demo('ac-2'));
  fails(limit('plan-the-build', reworded(['ac-2'])), UNTICKED('ac-2'));
  storeRecord(root, RECORD('2026-10-18T12:00:00Z'));
  const shown = criteriaDoc((list) => { criterionOf(list, 'ac-4').check = 'Demo: Read it'; });
  fails(limit('plan-the-build', shown), UNTICKED('ac-4'));
  storeRecord(root, demo('ac-2'));
  const tested = criteriaDoc((list) => { criterionOf(list, 'ac-2').check = 'Tests'; });
  fails(limit('plan-the-build', tested), UNTICKED('ac-2'));
  storeRecord(root, RECORD('2026-10-18T12:00:00Z'));
  // A check in a run reads the same inputs.
  const show = { stage: LOCKED_STAGE, notes: [] };
  accepted(checkCriteria(root, reworded(['ac-4']), show, 'plan-the-build'));
  fails(checkCriteria(root, reworded(['ac-4']), show, 'implement-changes'), UNTICKED('ac-4'));
  fails(checkCriteria(root, reworded(['ac-4']), show), UNTICKED('ac-4'));
  // A tick still opens the removal, also for plan-the-build.
  accepted(pushCriteria(root, removed, { notes: [NOTE('gd_a', ['ac-4'])], stage: LOCKED_STAGE,
    workflow: 'plan-the-build' }));
});

test('a version that a record links is the approved one, and later records count from it', () => {
  const root = fixture();
  approvedAt(root, '2026-10-18T10:00:00Z');
  // Run 3 recorded the change of ac-4 and pushed version 2, which Qory Apiary serves as the
  // approved version: it has no approval and no decision.
  const second = reworded(['ac-4']);
  version(root, 'acceptance-criteria', 'main', 2, 'acceptance-criteria.json', second);
  listed(root, 'acceptance-criteria', 2, 'av_ac2', { at: '2026-10-18T12:30:00Z' });
  indexed(root, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-criteria').approved_version = 'av_ac2';
  });
  const again = (doc = second) => {
    const out = clone(doc);
    criterionOf(out.criteria, 'ac-4').text = 'The reply lists the hours of every day.';
    return out;
  };
  // The record of version 2 is older than it, so it opens no further change.
  storeRecord(root, RECORD('2026-10-18T12:00:00Z'));
  fails(pushCriteria(root, again(), BY_PLAN), UNTICKED('ac-4'));
  storeRecord(root, RECORD('2026-10-18T12:29:59Z'));
  fails(pushCriteria(root, again(), BY_PLAN), UNTICKED('ac-4'));
  // A record after version 2 opens the criterion again, also one with the time of version 2,
  // to the second: a run takes the time of a record as the largest `at` of index.json.
  for (const at of ['2026-10-18T14:00:00Z', '2026-10-18T12:30:00Z']) {
    storeRecord(root, RECORD(at));
    accepted(pushCriteria(root, again(), BY_PLAN));
  }
  // A linked version with a time that does not parse counts no record.
  indexed(root, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-criteria').versions[0].at = 'soon';
  });
  fails(pushCriteria(root, again(), BY_PLAN), UNTICKED('ac-4'));
});

// SCENE returns the record of a change of the demo scenario scenario-1 that run 3 decided at
// the time at, with the members of more.
const SCENE_WHAT = 'The demo now reads the hours of every day.';
const SCENE = (at, more = {}) => ({ id: 'q10', question: 'What changed in the demo "Read it"?',
  about: { type: 'demo-scenarios', name: 'main', item: 'scenario-1' },
  options: [{ title: SCENE_WHAT, explanation: 'The criterion it shows changed.' },
    { title: 'Undo this change', explanation: 'Sends this back to be redone.' }],
  state: 'decided', asked: { run: 3, at },
  decision: { option: SCENE_WHAT, reason: 'The criterion it shows changed.', changed: 'demo',
    run: 3, at }, ...more });

test('a record opens a criterion that a demo checks only with the record of its demo', () => {
  // Catches: a reworded criterion whose demo scenario still shows the earlier words, and a
  // run that changes what proves a criterion: its check.
  const root = fixture();
  approvedAt(root, '2026-10-18T10:00:00Z');
  const at = '2026-10-18T12:00:00Z';
  const onDemo = { ...RECORD(at).questions[0],
    about: { type: 'acceptance-criteria', name: 'main', item: 'ac-2' } };
  const both = (scene) => storeRecord(root, { questions: [onDemo, ...(scene ? [scene] : [])] });
  const limit = (doc = reworded(['ac-2']), workflow = 'plan-the-build') =>
    pushCriteria(root, doc, { notes: [], stage: LOCKED_STAGE, workflow });
  both(SCENE(at));
  accepted(limit());
  accepted(checkCriteria(root, reworded(['ac-2']), { stage: LOCKED_STAGE, notes: [] },
    'plan-the-build'));
  // The two records open the criterion of the first alone, and for plan-the-build alone.
  fails(limit(reworded(['ac-2', 'ac-3'])), UNTICKED('ac-3'));
  fails(limit(reworded(['ac-2']), 'triage-review'), UNTICKED('ac-2'));
  // The check of the criterion stays: another demo, tests in its place, and a demo in place
  // of tests are no change of words.
  const other = reworded(['ac-2']);
  criterionOf(other.criteria, 'ac-2').check = 'Demo: Another title';
  fails(limit(other), UNTICKED('ac-2'));
  const tested = reworded(['ac-2']);
  criterionOf(tested.criteria, 'ac-2').check = 'Tests';
  fails(limit(tested), UNTICKED('ac-2'));
  both(SCENE(at));
  storeRecord(root, { questions: [RECORD(at).questions[0], SCENE(at)] });
  const filmed = reworded(['ac-4']);
  criterionOf(filmed.criteria, 'ac-4').check = 'Demo: Read the new hours';
  fails(limit(filmed), UNTICKED('ac-4'));
  // The record of the demo counts as the first does: not before the approval, not withdrawn,
  // not undone, only of a kind of the demo scenarios, and only about them.
  for (const scene of [null, SCENE('2026-10-18T09:00:00Z'), SCENE(at, { state: 'withdrawn' }),
    SCENE(at, { state: 'answered', answer: { option: 'Undo this change',
      by: { name: 'Sam Example' }, at: '2026-10-18T13:00:00Z' } }),
    { ...SCENE(at), decision: { ...SCENE(at).decision, changed: 'check' } },
    { ...SCENE(at), about: { type: 'acceptance-criteria', name: 'main', item: 'ac-3' } }]) {
    both(scene);
    fails(limit(), UNTICKED('ac-2'));
  }
  // The record of the demo is tied to the criterion: it is about the scenario of the check
  // of that criterion, and the run of the record of the criterion decided it.
  for (const scene of [
    { ...SCENE(at), about: { type: 'demo-scenarios', name: 'main', item: 'scenario-2' } },
    { ...SCENE(at), about: { type: 'demo-scenarios', name: 'main' } },
    { ...SCENE(at), decision: { ...SCENE(at).decision, run: 4 } }]) {
    both(scene);
    fails(limit(), UNTICKED('ac-2'));
  }
  // So the record of the demo of one criterion opens no other criterion that a demo checks.
  const third = { ...onDemo, id: 'q11',
    about: { type: 'acceptance-criteria', name: 'main', item: 'ac-3' } };
  storeRecord(root, { questions: [onDemo, third, SCENE(at)] });
  accepted(limit());
  fails(limit(reworded(['ac-3'])), UNTICKED('ac-3'));
  fails(limit(reworded(['ac-2', 'ac-3'])), UNTICKED('ac-3'));
  // With no demo scenarios to read, or a removed scenario, no record of a demo ties.
  both(SCENE(at));
  const scenes = path.join(root, 'demo-scenarios', 'main', 'v1', 'demo-scenarios.md');
  const text = fs.readFileSync(scenes, 'utf8');
  fs.writeFileSync(scenes, text.replace('### scenario-1: Read the new hours',
    '### scenario-1: Read the hours'));
  fails(limit(), UNTICKED('ac-2'));
  const from = text.indexOf('### scenario-1');
  fs.writeFileSync(scenes, `${text.slice(0, from)}### scenario-1: Read the new hours\n\n` +
    `Removed, because the reply is gone.\n\n${text.slice(text.indexOf('### scenario-2'))}`);
  fails(limit(), UNTICKED('ac-2'));
  fs.writeFileSync(scenes, text);
  accepted(limit());
  // A member who picked the change of the demo keeps the criterion open.
  both(SCENE(at, { state: 'answered', answer: { option: SCENE_WHAT,
    by: { name: 'Sam Example' }, at: '2026-10-18T13:00:00Z' } }));
  accepted(limit());
});

// byComment stores a feedback whose points are fix points of the acceptance criteria.
const byComment = (root, points) => storeFeedback(root,
  points.map((point) => ({ sort: 'fix', ...point })));

// recordsOf returns the questions of a record of a change of each id of ids, decided at.
const recordsOf = (at, ids) => ({ questions: ids.map((id, place) => ({
  ...RECORD(at).questions[0], id: `q${place + 9}`,
  about: { type: 'acceptance-criteria', name: 'main', item: id } })) });

test('a fix point that adds a criterion opens the criterion of its item for plan-the-build',
  () => {
    const root = fixture();
    approvedAt(root, '2026-10-18T10:00:00Z');
    const limit = (doc, workflow = 'plan-the-build') => pushCriteria(root, doc,
      { notes: [], stage: LOCKED_STAGE, workflow });
    byComment(root, [{ item: 'ac-5', criterion: 'add' }]);
    accepted(limit(withAdded(['ac-5'])));
    accepted(checkCriteria(root, withAdded(['ac-5']), { stage: LOCKED_STAGE, notes: [] },
      'plan-the-build'));
    // Only plan-the-build adds it, and only the criterion of the item, once.
    for (const workflow of ['triage-review', 'implement-changes', null]) {
      fails(limit(withAdded(['ac-5']), workflow), ADDED('ac-5'));
    }
    fails(limit(withAdded(['ac-6'])), ADDED('ac-6'));
    fails(limit(withAdded(['ac-5', 'ac-6'])), ADDED('ac-6'));
    const told = limit(withAdded(['ac-6'])).lines;
    assert.ok(told.includes('  plan-the-build also adds the criterion of the item of a fix ' +
      'point that adds one, with Tests as its check.'), told.join('\n'));
    // A demo checks no criterion that a point adds.
    const shown = withAdded(['ac-5']);
    criterionOf(shown.criteria, 'ac-5').check = 'Demo: Read the hours';
    fails(limit(shown), ADDED('ac-5'));
    // A fix point with no `criterion`, one that removes, a point of another sort and one of
    // the demo scenarios add none.
    for (const point of [{ item: 'ac-5' }, { item: 'ac-5', criterion: 'remove' },
      { item: 'ac-5', criterion: 'add', sort: 'outside' },
      { item: 'ac-5', criterion: 'add', sort: 'question' },
      { item: 'ac-5', criterion: 'add', output: 'demo-scenarios' }]) {
      byComment(root, [point]);
      fails(limit(withAdded(['ac-5'])), ADDED('ac-5'));
    }
    // Once a version has the criterion, the point adds no other, and the record of the new
    // criterion, which follows that version, opens no change of its words: a second does.
    byComment(root, [{ item: 'ac-5', criterion: 'add' }]);
    stored(root, 2, withAdded(['ac-5']));
    fails(limit(withAdded(['ac-5', 'ac-6'])), ADDED('ac-6'));
    const other = withAdded(['ac-5']);
    criterionOf(other.criteria, 'ac-5').text = 'The reply lists the hours of the phone line.';
    storeRecord(root, recordsOf('2026-10-19T13:00:00Z', ['ac-5']));
    fails(limit(other), UNTICKED('ac-5'));
    storeRecord(root, recordsOf('2026-10-19T13:00:00Z', ['ac-5', 'ac-5']));
    accepted(limit(other));
  });

test('a record removes a criterion only with a fix point of a comment that removes it', () => {
  const root = fixture();
  approvedAt(root, '2026-10-18T10:00:00Z');
  const without = (ids) => criteriaDoc((list) => {
    for (const id of ids) criterionOf(list, id).removed = { reason: 'Dropped.' };
  });
  const limit = (doc, workflow = 'plan-the-build') => pushCriteria(root, doc,
    { notes: [], stage: LOCKED_STAGE, workflow });
  // The comment is of 2026-10-19T09:00:00Z, and the record is later.
  byComment(root, [{ item: 'ac-4', criterion: 'remove' }]);
  storeRecord(root, recordsOf('2026-10-19T13:00:00Z', ['ac-4']));
  accepted(limit(without(['ac-4'])));
  const told = limit(without(['ac-3'])).lines;
  assert.ok(told.includes('  plan-the-build removes a criterion only with that record and a ' +
    'fix point of a person\'s comment that removes it.'), told.join('\n'));
  assert.ok(told.every((line) => line.length <= 200), told.join('\n'));
  // Another workflow, another criterion and a second criterion stay closed.
  fails(limit(without(['ac-4']), 'triage-review'), UNTICKED('ac-4'));
  fails(limit(without(['ac-3'])), UNTICKED('ac-3'));
  fails(limit(without(['ac-3', 'ac-4'])), UNTICKED('ac-3'));
  // With no record, a record that is not later than the comment, or one that a member
  // undid, the removal stays closed.
  storeRecord(root, { questions: [] });
  fails(limit(without(['ac-4'])), UNTICKED('ac-4'));
  storeRecord(root, recordsOf('2026-10-19T09:00:00Z', ['ac-4']));
  fails(limit(without(['ac-4'])), UNTICKED('ac-4'));
  storeRecord(root, { questions: recordsOf('2026-10-19T13:00:00Z', ['ac-4']).questions
    .map((one) => ({ ...one, state: 'answered',
      answer: { option: 'Undo this change', at: '2026-10-19T14:00:00Z' } })) });
  fails(limit(without(['ac-4'])), UNTICKED('ac-4'));
  // A point with no `criterion`, one that adds, and a point of another sort remove none.
  storeRecord(root, recordsOf('2026-10-19T13:00:00Z', ['ac-4']));
  for (const point of [{ item: 'ac-4' }, { item: 'ac-4', criterion: 'add' },
    { item: 'ac-4', criterion: 'remove', sort: 'outside' }, { item: 'ac-3',
      criterion: 'remove' }]) {
    byComment(root, [point]);
    fails(limit(without(['ac-4'])), UNTICKED('ac-4'));
  }
  // A criterion that a demo checks stays with a member.
  byComment(root, [{ item: 'ac-2', criterion: 'remove' }]);
  storeRecord(root, recordsOf('2026-10-19T13:00:00Z', ['ac-2']));
  fails(limit(without(['ac-2'])), UNTICKED('ac-2'));
});

test('a criterion whose change a member undid stays closed to every later record', () => {
  // Catches: a planner that rewords by record a criterion again after a person undid that.
  const root = undoRoot();
  version(root, 'acceptance-criteria', 'main', 3, 'acceptance-criteria.json', criteriaDoc());
  listed(root, 'acceptance-criteria', 3, 'av_ac3', { at: '2026-10-18T13:30:00Z',
    decision: 'an_1', decision_at: '2026-10-18T13:00:00Z' });
  indexed(root, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-criteria').approved_version = 'av_ac3';
  });
  const first = JSON.parse(fs.readFileSync(path.join(root, 'questions', 'main', 'v2',
    'questions.json'), 'utf8')).questions[0];
  const again = (item, more = {}) => ({ ...RECORD('2026-10-18T15:00:00Z').questions[0],
    id: 'q11', about: { type: 'acceptance-criteria', name: 'main', item }, ...more });
  const store = (...questions) => version(root, 'questions', 'main', 2, 'questions.json',
    { questions });
  // A new record of run 3, decided after the restoring version, opens nothing for ac-4.
  store(first, again('ac-4'));
  fails(pushCriteria(root, reworded(['ac-4']), BY_PLAN), UNTICKED('ac-4'));
  fails(checkCriteria(root, reworded(['ac-4']), { stage: LOCKED_STAGE, notes: [] },
    'plan-the-build'), UNTICKED('ac-4'));
  // Also after a later approval of the restoring version: the undo closes it for good.
  indexed(root, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-criteria').versions
      .find((one) => one.number === 3).approvals = [{ by: { name: 'Sam Example' },
      stage_id: 'st_p9w5cvh311', at: '2026-10-18T14:00:00Z' }];
  });
  fails(pushCriteria(root, reworded(['ac-4']), BY_PLAN), UNTICKED('ac-4'));
  // It closes that criterion alone, and only while the undone record is not withdrawn or
  // the member kept the change.
  store(first, again('ac-2'), SCENE('2026-10-18T15:00:00Z'));
  accepted(pushCriteria(root, reworded(['ac-2']), BY_PLAN));
  store({ ...first, state: 'withdrawn' }, again('ac-4'));
  accepted(pushCriteria(root, reworded(['ac-4']), BY_PLAN));
  store({ ...first, answer: { ...first.answer, option: RECORD_WHAT } }, again('ac-4'));
  accepted(pushCriteria(root, reworded(['ac-4']), BY_PLAN));
  // A member's tick or answer still opens it: only a record does not.
  store(first, again('ac-4'));
  accepted(pushCriteria(root, reworded(['ac-4']), { notes: [NOTE('gd_a', ['ac-4'])],
    stage: LOCKED_STAGE, workflow: 'plan-the-build' }));
});

// undoRoot returns a folder in which a person approved criteria version 1, run 3 recorded its
// change of ac-4 in questions version 1 and wrote criteria version 2 with it, which Qory
// Apiary serves as approved, and a member picked the second option of the record in questions
// version 2. changed is the kind of the record, answer replaces members of its answer, and
// more those of the question of version 2.
const RUN_3 = { writer: { kind: 'run', run_id: 'run_3r5t1' } };
function undoRoot({ changed = 'criterion', answer = {}, more = {} } = {}) {
  const root = fixture();
  approvedAt(root, '2026-10-18T10:00:00Z');
  const record = RECORD('2026-10-18T12:00:00Z', changed);
  version(root, 'questions', 'main', 1, 'questions.json', record);
  listed(root, 'questions', 1, 'av_q1', { at: '2026-10-18T12:00:10Z', ...RUN_3 });
  version(root, 'acceptance-criteria', 'main', 2, 'acceptance-criteria.json',
    reworded(['ac-4']));
  listed(root, 'acceptance-criteria', 2, 'av_ac2', { at: '2026-10-18T12:30:00Z', ...RUN_3 });
  indexed(root, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-criteria').approved_version = 'av_ac2';
  });
  version(root, 'questions', 'main', 2, 'questions.json', { questions: [{
    ...record.questions[0], state: 'answered', answer: { option: 'Undo this change',
      by: { name: 'Sam Example' }, at: '2026-10-18T13:00:00Z', ...answer }, ...more }] });
  listed(root, 'questions', 2, 'av_q2', { at: '2026-10-18T13:00:00Z',
    writer: { kind: 'person', name: 'Sam Example' } });
  return root;
}

// BY_TRIAGE is a push of triage-review in a stage that locks the criteria, and IN_TRIAGE what
// `work-item show` prints for its check in a run.
const BY_TRIAGE = { notes: [], stage: LOCKED_STAGE, workflow: 'triage-review' };
const IN_TRIAGE = { stage: LOCKED_STAGE, notes: [] };
// otherWords returns the testdata criteria with other words for ac-4 than version 1 or 2 has.
const otherWords = () => criteriaDoc((list) => {
  criterionOf(list, 'ac-4').text = 'Each customer receives a corrected reply within one day.';
});

test('the undo of a recorded change opens its criterion, and only to the approved words', () => {
  const root = undoRoot();
  // The push and the check of the approved words pass, for the workflow that sorts the pick.
  accepted(pushCriteria(root, criteriaDoc(), BY_TRIAGE));
  accepted(checkCriteria(root, criteriaDoc(), IN_TRIAGE, 'triage-review'));
  // The pick opens the criterion of its record alone.
  const also = criteriaDoc((list) => {
    criterionOf(list, 'ac-3').text = 'The reply states that support is closed on 1 January.';
  });
  fails(pushCriteria(root, also, BY_TRIAGE), UNTICKED('ac-3'));
  fails(checkCriteria(root, also, IN_TRIAGE, 'triage-review'), UNTICKED('ac-3'));
  // Other words are no undo: the check in a run, whose store has version 1, refuses them.
  fails(checkCriteria(root, otherWords(), IN_TRIAGE, 'triage-review'), UNTICKED('ac-4'));
  // A push store has the newest criteria only, so the push cannot compare the words.
  accepted(pushCriteria(root, otherWords(), BY_TRIAGE));
  // A removal is no undo, in a push or a check.
  const removed = criteriaDoc((list) => {
    criterionOf(list, 'ac-4').removed = { reason: 'Undone.' };
  });
  fails(pushCriteria(root, removed, BY_TRIAGE), UNTICKED('ac-4'));
  fails(checkCriteria(root, removed, IN_TRIAGE, 'triage-review'), UNTICKED('ac-4'));
});

// madeRoot returns the store of undoRoot in which version 2, of the run of the record, has
// doc, and the record and its undo are about item.
function madeRoot(item, doc, { answer = {}, run = RUN_3 } = {}) {
  const root = undoRoot({ answer });
  for (const number of [1, 2]) {
    const file = path.join(root, 'questions', 'main', `v${number}`, 'questions.json');
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    data.questions[0].about.item = item;
    version(root, 'questions', 'main', number, 'questions.json', data);
  }
  version(root, 'acceptance-criteria', 'main', 2, 'acceptance-criteria.json', doc);
  indexed(root, (index) => {
    Object.assign(index.artifacts.find((one) => one.type === 'acceptance-criteria').versions
      .find((one) => one.number === 2), run);
  });
  return root;
}
const AC5 = { id: 'ac-5', text: 'The reply lists the hours of the phone line.', check: 'Tests' };
// withAc5 returns the testdata criteria with ac-5 at the end, removed when removed is set.
const withAc5 = (removed = false, text = AC5.text) => criteriaDoc((list) => {
  list.push({ ...AC5, text, ...(removed ? { removed: { reason: 'Undone.' } } : {}) });
});
const noAc4 = () => criteriaDoc((list) => {
  criterionOf(list, 'ac-4').removed = { reason: 'Dropped.' };
});
// STAYS_REMOVED is the first line of the check of the ids for a removed criterion that is
// live again.
const STAYS_REMOVED = /^Keep ac-4 removed in acceptance-criteria\.json\./;

test('the undo of the record of an added criterion opens its removal, and no other', () => {
  // Catches: a person who undoes an addition, and a limit that keeps the criterion.
  const root = madeRoot('ac-5', withAc5());
  byComment(root, [{ item: 'ac-5', criterion: 'add' }]);
  accepted(pushCriteria(root, withAc5(true), BY_TRIAGE));
  accepted(checkCriteria(root, withAc5(true), IN_TRIAGE, 'triage-review'));
  // Other words for it, and the removal of another criterion, stay closed.
  fails(checkCriteria(root, withAc5(false, 'The reply lists the hours of each phone line.'),
    IN_TRIAGE, 'triage-review'), UNTICKED('ac-5'));
  const both = criteriaDoc((list) => {
    list.push({ ...AC5, removed: { reason: 'Undone.' } });
    criterionOf(list, 'ac-4').removed = { reason: 'Undone.' };
  });
  fails(pushCriteria(root, both, BY_TRIAGE), UNTICKED('ac-4'));
  fails(checkCriteria(root, both, IN_TRIAGE, 'triage-review'), UNTICKED('ac-4'));
  // A push store cannot tell that the run added the criterion: with no point of a comment
  // that adds it, the removal stays closed there. The check in a run reads the versions.
  byComment(root, [{ item: 'ac-5', criterion: 'remove' }]);
  fails(pushCriteria(root, withAc5(true), BY_TRIAGE), UNTICKED('ac-5'));
  accepted(checkCriteria(root, withAc5(true), IN_TRIAGE, 'triage-review'));
  // A criterion that another run added is none of the record's run: the check refuses.
  const other = madeRoot('ac-5', withAc5(), { run: { writer: { kind: 'run', run_id: 'run_9' } } });
  byComment(other, [{ item: 'ac-5', criterion: 'add' }]);
  fails(checkCriteria(other, withAc5(true), IN_TRIAGE, 'triage-review'), UNTICKED('ac-5'));
  // A kept change and a pick that is older than the version open nothing.
  for (const answer of [{ option: RECORD_WHAT }, { at: '2026-10-18T12:20:00Z' }]) {
    const closed = madeRoot('ac-5', withAc5(), { answer });
    byComment(closed, [{ item: 'ac-5', criterion: 'add' }]);
    fails(pushCriteria(closed, withAc5(true), BY_TRIAGE), UNTICKED('ac-5'));
    fails(checkCriteria(closed, withAc5(true), IN_TRIAGE, 'triage-review'), UNTICKED('ac-5'));
  }
});

test('the undo of the record of a removal brings the criterion back, with its words', () => {
  // Catches: a removed criterion that no undo brings back, and one that any run brings back.
  const root = madeRoot('ac-4', noAc4());
  byComment(root, [{ item: 'ac-4', criterion: 'remove' }]);
  accepted(pushCriteria(root, criteriaDoc(), BY_TRIAGE));
  accepted(checkCriteria(root, criteriaDoc(), IN_TRIAGE, 'triage-review'));
  // An unlocked stage has no limit, and the check of the ids reads the same undo.
  accepted(pushCriteria(root, criteriaDoc()));
  // Other words are no undo: the check in a run refuses them, by the ids and by the limit.
  const words = checkCriteria(root, otherWords(), IN_TRIAGE, 'triage-review');
  fails(words, STAYS_REMOVED);
  fails(words, /^Take out ac-4, or ask a question about it/);
  // With it, another criterion stays closed.
  fails(pushCriteria(root, reworded(['ac-3']), BY_TRIAGE), UNTICKED('ac-3'));
  // A push store cannot tell that the run removed the criterion: with no point of a
  // comment that removes it, the id stays removed there. The check in a run reads the
  // versions.
  byComment(root, [{ item: 'ac-4', criterion: 'add' }]);
  fails(pushCriteria(root, criteriaDoc(), BY_TRIAGE), STAYS_REMOVED);
  fails(pushCriteria(root, criteriaDoc()), STAYS_REMOVED);
  accepted(checkCriteria(root, criteriaDoc(), IN_TRIAGE, 'triage-review'));
  // A kept change, also with a note beside it, and a pick that is older than the version
  // bring nothing back: only the undo does.
  for (const more of [{ answer: { option: RECORD_WHAT } },
    { answer: { option: RECORD_WHAT, note: 'Bring it back.' } },
    { answer: { at: '2026-10-18T12:20:00Z' } }]) {
    const closed = madeRoot('ac-4', noAc4(), more);
    byComment(closed, [{ item: 'ac-4', criterion: 'remove' }]);
    fails(pushCriteria(closed, criteriaDoc(), BY_TRIAGE), STAYS_REMOVED);
    fails(checkCriteria(closed, criteriaDoc(), IN_TRIAGE, 'triage-review'), STAYS_REMOVED);
    fails(pushCriteria(closed, criteriaDoc()), STAYS_REMOVED);
  }
  // Once the version that brings it back is stored, linked to the answer, no record opens
  // the criterion again: not its removal, and not a change of its words.
  version(root, 'acceptance-criteria', 'main', 3, 'acceptance-criteria.json', criteriaDoc());
  listed(root, 'acceptance-criteria', 3, 'av_ac3', { at: '2026-10-18T13:30:00Z',
    decision: 'an_1', decision_at: '2026-10-18T13:00:00Z' });
  indexed(root, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-criteria').approved_version = 'av_ac3';
  });
  byComment(root, [{ item: 'ac-4', criterion: 'remove' }]);
  for (const doc of [noAc4(), reworded(['ac-4'])]) {
    fails(pushCriteria(root, doc, BY_PLAN), UNTICKED('ac-4'));
    fails(pushCriteria(root, doc, BY_TRIAGE), UNTICKED('ac-4'));
  }
});

test('the record of a removal opens the removal alone, and no change of the words', () => {
  // Catches: a planner that rewords a criterion with the record that removes it.
  const root = fixture();
  approvedAt(root, '2026-10-18T10:00:00Z');
  // The comment is of 2026-10-19T09:00:00Z, and the record is later.
  byComment(root, [{ item: 'ac-4', criterion: 'remove' }]);
  storeRecord(root, recordsOf('2026-10-19T13:00:00Z', ['ac-4']));
  accepted(pushCriteria(root, noAc4(), BY_PLAN));
  fails(pushCriteria(root, reworded(['ac-4']), BY_PLAN), UNTICKED('ac-4'));
  // A record that is not later than the comment is of an earlier change of the words.
  storeRecord(root, recordsOf('2026-10-19T08:00:00Z', ['ac-4']));
  accepted(pushCriteria(root, reworded(['ac-4']), BY_PLAN));
  fails(pushCriteria(root, noAc4(), BY_PLAN), UNTICKED('ac-4'));
});

test('a kept change, a withdrawn record, another kind and an old pick open nothing', () => {
  const closed = (root) => {
    fails(pushCriteria(root, criteriaDoc(), BY_TRIAGE), UNTICKED('ac-4'));
    fails(checkCriteria(root, criteriaDoc(), IN_TRIAGE, 'triage-review'), UNTICKED('ac-4'));
  };
  // The first option keeps the change. For plan-the-build the record itself would open the
  // criterion, so the push is one of triage-review.
  closed(undoRoot({ answer: { option: RECORD_WHAT } }));
  // A note is the member's feedback, whatever option it sits beside: with a note beside the
  // first option, the answer opens the criterion as any answer with a note does (1220, ruled).
  const noted = undoRoot({ answer: { option: RECORD_WHAT, note: 'Say "on working days".' } });
  accepted(pushCriteria(noted, otherWords(), BY_TRIAGE));
  accepted(checkCriteria(noted, otherWords(), IN_TRIAGE, 'triage-review'));
  fails(pushCriteria(noted, reworded(['ac-3']), BY_TRIAGE), UNTICKED('ac-3'));
  closed(undoRoot({ more: { state: 'withdrawn' } }));
  // A record of a kind with no opens in the data changes no criteria.
  closed(undoRoot({ changed: 'check' }));
  // A pick that is older than the version that the record links.
  closed(undoRoot({ answer: { at: '2026-10-18T12:20:00Z' } }));
  // A pick that is older than a later approval of that version.
  const approved = undoRoot();
  indexed(approved, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-criteria').versions
      .find((one) => one.number === 2).approvals = [{ by: { name: 'Sam Example' },
      stage_id: 'st_p9w5cvh311', at: '2026-10-18T14:00:00Z' }];
  });
  closed(approved);
  // The run of the record wrote no criteria version: it met the criterion in code.
  const inCode = undoRoot();
  indexed(inCode, (index) => {
    const entry = index.artifacts.find((one) => one.type === 'acceptance-criteria');
    entry.versions = entry.versions.filter((one) => one.number === 1);
    entry.approved_version = 'av_ac1';
    entry.newest_version = 1;
  });
  fs.rmSync(path.join(inCode, 'acceptance-criteria', 'main', 'v2'), { recursive: true });
  fails(pushCriteria(inCode, reworded(['ac-4']), BY_TRIAGE), UNTICKED('ac-4'));
  fails(checkCriteria(inCode, reworded(['ac-4']), IN_TRIAGE, 'triage-review'), UNTICKED('ac-4'));
  // After a version that a member's note linked, later than the record and older than the
  // pick, the check still refuses: its store shows that the run wrote no criteria. A push
  // store does not show it, so the push passes there.
  version(inCode, 'acceptance-criteria', 'main', 2, 'acceptance-criteria.json', criteriaDoc());
  listed(inCode, 'acceptance-criteria', 2, 'av_ac2', { at: '2026-10-18T12:40:00Z',
    decision: 'gd_a', decision_at: '2026-10-18T12:35:00Z' });
  indexed(inCode, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-criteria').approved_version = 'av_ac2';
  });
  fails(checkCriteria(inCode, reworded(['ac-4']), IN_TRIAGE, 'triage-review'), UNTICKED('ac-4'));
  accepted(pushCriteria(inCode, reworded(['ac-4']), BY_TRIAGE));
});

test('after the restoring version, the same pick opens no second change', () => {
  const root = undoRoot();
  // The run of triage-review stored version 3 with the approved words, linked to the answer:
  // Qory Apiary serves it as the approved version.
  version(root, 'acceptance-criteria', 'main', 3, 'acceptance-criteria.json', criteriaDoc());
  listed(root, 'acceptance-criteria', 3, 'av_ac3', { at: '2026-10-18T13:30:00Z',
    decision: 'an_1', decision_at: '2026-10-18T13:00:00Z' });
  indexed(root, (index) => {
    index.artifacts.find((one) => one.type === 'acceptance-criteria').approved_version = 'av_ac3';
  });
  for (const doc of [reworded(['ac-4']), otherWords()]) {
    fails(pushCriteria(root, doc, BY_TRIAGE), UNTICKED('ac-4'));
    fails(checkCriteria(root, doc, IN_TRIAGE, 'triage-review'), UNTICKED('ac-4'));
    fails(pushCriteria(root, doc, BY_PLAN), UNTICKED('ac-4'));
  }
});

test('an answer on newer criteria lets a push keep or use them in a locked stage', () => {
  const root = fixture();
  indexed(root, (index) => {
    const entry = index.artifacts.find((one) => one.type === 'acceptance-criteria').versions[0];
    entry.approvals = [{ by: { name: 'Sam Example' }, stage_id: 'st_p9w5cvh311',
      at: '2026-10-18T10:00:00Z' }];
  });
  const newer = reworded(['ac-2']);
  stored(root, 2, newer, 'gd_a');
  listed(root, 'questions', 1, 'av_q1');
  const answer = (option, about = { type: 'acceptance-criteria', name: 'main' }) => {
    version(root, 'questions', 'main', 1, 'questions.json', { questions: [{ id: 'q9',
      question: 'Build with the newer acceptance criteria?', about,
      context: `**Why:** AC-2, "${AC2}", changed after the approved version 1.`, options: [],
      state: 'answered', asked: { run: 3, at: '2026-10-18T11:00:00Z' },
      answer: { option, by: { name: 'Sam Example' }, at: '2026-10-19T12:00:00Z' } }] });
  };
  const limit = (doc) => pushCriteria(root, doc, { notes: [], stage: LOCKED_STAGE });
  // Keep the approved criteria: the push of the bytes of version 1 changes ac-2 back, which
  // the question names. The push store lacks version 1, so the names count.
  answer('Keep the approved criteria');
  accepted(limit(criteriaDoc()));
  fails(limit(reworded(['ac-3'])), UNTICKED('ac-3'));
  // Use the newer criteria: the push of version 2 again changes nothing, and any change is
  // no pick of the member.
  answer('Use the newer criteria');
  accepted(limit(newer));
  fails(limit(criteriaDoc()), UNTICKED('ac-2'));
  // "Make it met another way" opens no criterion, on the criteria or on ac-2.
  answer('Make it met another way');
  fails(limit(criteriaDoc()), UNTICKED('ac-2'));
  answer('Make it met another way', { type: 'acceptance-criteria', name: 'main', item: 'ac-2' });
  fails(limit(criteriaDoc()), UNTICKED('ac-2'));
});

// sameAsToday asserts that the push check of doc on root with stage gives what it gives with no
// stage.json, byte for byte.
function sameAsToday(root, doc, stage) {
  const before = pushCriteria(root, doc);
  accepted(before);
  const after = pushCriteria(root, doc, { notes: [], stage });
  assert.deepEqual([after.status, after.out, after.err], [before.status, before.out, before.err]);
}

test('with no stage.json, or with criteria_locked false, the push works as before', () => {
  const root = fixture();
  const doc = reworded(['ac-2', 'ac-3']);
  sameAsToday(root, doc, STAGE(false));
  // Notes alone change nothing.
  assert.equal(pushCriteria(root, doc, { notes: [NOTE('gd_a', [])] }).out,
    pushCriteria(root, doc).out);
});

test('a stage of six members with no criteria_locked refuses the push', () => {
  const stage = STAGE();
  assert.equal(Object.keys(stage).length, 6);
  fails(pushCriteria(fixture(), reworded(['ac-2', 'ac-3']), { notes: [], stage }),
    new RegExp(`^${AGAIN}Qory Apiary did not say whether this stage's criteria may change, so ` +
      'the check cannot tell whether a run may change the acceptance criteria\\.$'));
});

test('a stage.json that cannot be read refuses the push, and so do notes that cannot', () => {
  const root = fixture();
  const doc = reworded(['ac-3']);
  for (const stage of ['{', '[]', '"locked"', 'null', STAGE('true'), STAGE(null), STAGE(1)]) {
    fails(pushCriteria(root, doc, { notes: [NOTE('gd_a', ['ac-3'])], stage }),
      new RegExp(`^${AGAIN}Qory Apiary (sent this stage's details in a form the check cannot ` +
        'read|did not say whether this stage\'s criteria may change), so'));
  }
  fails(pushCriteria(root, doc, { stage: LOCKED_STAGE }),
    new RegExp(`^${AGAIN}The check could not read the notes on the work item, so it cannot`));
});

// checkCriteria runs the check of doc, a draft at the top of root, as a session does. With show,
// the check runs inside the wall of a run, and `qory work-item show` prints show, or exits 1
// when show is null; started lists each call of qory. workflow is the name of the workflow
// in the inputs of the check, or undefined for a check with no --inputs.
function checkCriteria(root, doc, show, workflow) {
  write(root, 'acceptance-criteria.json', doc);
  const started = [];
  const spawn = (program, args) => {
    started.push(args.join(' '));
    return show === null ? { status: 1, stdout: '', stderr: 'No run.\n' }
      : { status: 0, stdout: JSON.stringify(show), stderr: '' };
  };
  const result = call({ cwd: tmp, artifacts: [root], spawn,
    walled: () => show !== undefined }, ['check', 'acceptance-criteria',
    ...(workflow === undefined ? [] : ['--inputs', workflowInputs(workflow)]),
    path.join(root, 'acceptance-criteria.json')]);
  return { ...result, started };
}

test('a check in a run reads the stage and the notes, and names the criteria to leave', () => {
  const root = fixture();
  const show = { stage: LOCKED_STAGE, notes: [NOTE('gd_a', ['ac-3'])] };
  const passed = checkCriteria(root, reworded(['ac-3']), show);
  accepted(passed);
  assert.deepEqual(passed.started, ['work-item show']);
  const refused = checkCriteria(root, reworded(['ac-2', 'ac-3']), show);
  fails(refused, /^Leave ac-2 as version 1 has it, or ask a question about each: a member's /);
  // A stage whose criteria are not locked lets the check pass.
  accepted(checkCriteria(root, reworded(['ac-2', 'ac-3']), { stage: STAGE(false), notes: [] }));
});

test('a check in a run fails when work-item show fails, and outside a run reads nothing', () => {
  const root = fixture();
  fails(checkCriteria(root, reworded(['ac-3']), null),
    new RegExp('^Check again; if it fails again, tell the person who runs Qory\\. The work ' +
      'item could not be fetched from Qory Apiary, so the check cannot tell'));
  fails(checkCriteria(root, reworded(['ac-3']), { stage: STAGE(), notes: [] }),
    /^Check again; if it fails again, tell the person who runs Qory\. Qory Apiary did not say /);
  const outside = checkCriteria(root, reworded(['ac-2', 'ac-3']));
  accepted(outside);
  assert.deepEqual(outside.started, []);
});

test('a check in a run of unchanged criteria calls no qory, and false works as before', () => {
  const root = fixture();
  const unchanged = checkCriteria(root, criteriaDoc(), null);
  accepted(unchanged);
  assert.deepEqual(unchanged.started, []);
  const doc = reworded(['ac-2', 'ac-3']);
  const today = checkCriteria(root, doc);
  const off = checkCriteria(root, doc, { stage: STAGE(false), notes: [] });
  assert.deepEqual([off.status, off.out, off.err], [today.status, today.out, today.err]);
  assert.deepEqual(off.started, ['work-item show']);
});
