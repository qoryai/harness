// Tests of the checks script of running-a-workflow. scripts/check.sh runs them. Each check
// has a test that breaks its rule in a copy of modules/software-factory/testdata and
// watches the check fail.
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

// The last line of the third failed end check, which escalates with points.json.
const THIRD_CHECK = new RegExp('; check 3 of 3, so the run ends: wrote [0-9]+ points? to ' +
  'points\\.json, and qory run verdict escalate exited with 0: Recorded');

const SCRIPT = path.join(__dirname, '../modules/core/skills/running-a-workflow/checks.cjs');
const TESTDATA = path.join(__dirname, '../modules/software-factory/testdata');
const MODULES = path.join(__dirname, '../modules');
// The plugin folder of a call that gives none: a module, so that the registry reads the
// workflow-checks.cjs of the skills of every module beside it.
const SOURCE_PLUGIN = path.join(MODULES, 'core');
const { main } = require(SCRIPT);
const { watch, CHILD } = require('./first-line.js');
const { shSpawn } = require('./sh-fakes.js');
const composed = require('./composed-home.js');
const { moduleDirs } = require('./module-dirs.cjs');
const { pluginHome } = require(path.join(MODULES, 'core/skills/running-a-workflow/lib/plugin.cjs'));
// The denies of reports-guard.cjs for a shell command that writes into .reports/ and for one
// whose writes the guard cannot read, as patterns of the whole line with any program, so that
// a test reads the text that the guard has.
const { shellWriteReason, shellOpaqueReason, CHECKS_REASON } =
  require(path.join(MODULES, 'core/hooks/reports-guard.cjs'));
const lineOf = (reason) => new RegExp(`^${reason('\0').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  .replace('\0', '.+')}$`);
const SHELL_WRITE = lineOf(shellWriteReason);
const SHELL_OPAQUE = new RegExp(`${lineOf(shellOpaqueReason).source}|^${CHECKS_REASON}$`);

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'checks-test-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// viaSh starts each fake qory in tmp through /bin/sh, for each call of the checks script.
const viaSh = shSpawn(tmp);
// OUTSIDE_PLUGIN is the plugin folder of a call that names none: <home>/modules/core of a
// harness home with no inputs.json, as outside a run. The checks take the run from the home of
// the plugin folder (lib/run-id.cjs).
const OUTSIDE_PLUGIN = composed.compose(path.join(tmp, 'outside-home'));

let folders = 0;
const FILES = {
  proposal: ['proposal.md', 'sources.json', 'delayed-order-reply.svg'],
  spec: ['spec.md'],
  'acceptance-criteria': ['acceptance-criteria.json'],
  'decision-record': ['decision-record.md'],
  'demo-scenarios': ['demo-scenarios.md'],
  questions: ['questions.json'],
  'review-comments': ['review-comments.json'],
};
// The types whose version 1 the fixture stores, so that the checks find the newest version.
const VERSIONED = ['acceptance-criteria', 'questions'];

// fixture copies the testdata to a new artifact folder, with version 1 of each type of
// VERSIONED, and applies each [file, from, to] edit to the top copy and the version copy.
// IMAGE_SPEC is the edit of ## Background in spec.md that breaks a rule of its check: an image.
const IMAGE_SPEC = '## Background\n\n![a](b.png)';

function fixture(...edits) {
  const root = path.join(tmp, `run-${++folders}`);
  fs.cpSync(TESTDATA, root, { recursive: true });
  for (const type of VERSIONED) {
    const dir = path.join(root, type, 'main', 'v1');
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(path.join(root, FILES[type][0]), path.join(dir, FILES[type][0]));
  }
  for (const [file, from, to] of edits) {
    for (const copy of copies(root, file)) {
      const text = fs.readFileSync(copy, 'utf8');
      const changed = typeof from === 'string' ? text.split(from).join(to) : text.replace(from, to);
      assert.notEqual(changed, text, `the edit of ${file} changes nothing`);
      fs.writeFileSync(copy, changed);
    }
  }
  return root;
}

// copies returns the top copy of file and its copy in version 1, if any.
function copies(root, file) {
  const type = Object.keys(FILES).find((key) => FILES[key][0] === file);
  const version = type && path.join(root, type, 'main', 'v1', file);
  return [path.join(root, file), ...(version && fs.existsSync(version) ? [version] : [])];
}

// version writes text as file of version number of type.
function version(root, type, number, file, text) {
  const dir = path.join(root, type, 'main', `v${number}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, file), typeof text === 'string' ? text : JSON.stringify(text));
}

function write(root, file, text) {
  fs.writeFileSync(path.join(root, file), typeof text === 'string' ? text : JSON.stringify(text));
}

const CRITERIA = 'acceptance-criteria.json';
const CRITERIA_TEXT = fs.readFileSync(path.join(TESTDATA, CRITERIA), 'utf8');

// row returns a criterion of acceptance-criteria.json; with a reason, a removed one.
function row(id, text, check = 'Tests', reason) {
  return { id, text, check, ...(reason === undefined ? {} : { removed: { reason } }) };
}

// criteriaText returns data as acceptance-criteria.json, as the testdata writes it: one
// criterion per line, so that an edit of one line changes one criterion.
function criteriaText(data) {
  const inline = (value) => (value !== null && typeof value === 'object' && !Array.isArray(value)
    ? `{${Object.entries(value).map(([key, one]) => `"${key}": ${inline(one)}`).join(', ')}}`
    : JSON.stringify(value));
  const { criteria, ...rest } = data;
  const members = Object.entries(rest)
    .map(([key, value]) => `  "${key}": ${JSON.stringify(value)}`);
  const list = (criteria || []).map((one) => `    ${inline(one)}`).join(',\n');
  return `{\n${[...members, `  "criteria": [\n${list}\n  ]`].join(',\n')}\n}\n`;
}

// editCriteria returns the fixture edit that applies change to the parsed criteria, as it
// changes them in place.
const editCriteria = (change) => [CRITERIA, /^[\s\S]*$/, (text) => {
  const data = JSON.parse(text);
  change(data);
  return criteriaText(data);
}];

// setCriterion returns the fixture edit that merges fields into the criterion id.
const setCriterion = (id, fields) => editCriteria((data) => {
  Object.assign(data.criteria.find((one) => one.id === id), fields);
});

// withCriteria returns the parsed testdata criteria, changed by change.
function withCriteria(change) {
  const data = JSON.parse(CRITERIA_TEXT);
  change(data);
  return criteriaText(data);
}

// ANSWERS are the verbs that exit 0 with findings, because a session acts on them; lock
// --verify and push exit 1 with findings.
const ANSWERS = ['check', 'destinations', 'lock', 'commands'];

function call(deps, argv) {
  let out = '';
  let err = '';
  const first = watch();
  const status = (deps.main || main)(argv, {
    out: { write: (text) => { out += text; } },
    err: { write: (text) => { err += text; } },
    plugin: OUTSIDE_PLUGIN,
    firstLine: first.firstLine,
    // The end check pulls the lock and the build ledger: pulls answers with its folder.
    spawn: argv[0] === 'end' && typeof argv[1] === 'string' && path.isAbsolute(argv[1])
      ? pulls(argv[1]) : viaSh,
    ...deps,
  });
  const answers = ANSWERS.includes(argv[0]) && argv[1] !== '--verify';
  first.check(status, err, status !== 0 || answers);
  // check, push, end and destinations print the line of what they checked first on stderr and
  // nothing else on stdout but the findings or the ids. out has both, the summary last, as a
  // session reads them; stdout has the stdout alone, and err the rest of stderr.
  const stdout = out;
  if (['check', 'push', 'end', 'destinations'].includes(argv[0]) && [0, 1, 3].includes(status)) {
    const at = err.indexOf('\n') + 1;
    out += err.slice(0, at);
    err = err.slice(at);
  }
  const lines = out.split('\n').filter(Boolean);
  return { status, out, stdout, err, lines, findings: findingsOf(lines), verb: argv[0], answers };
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

// push runs the push form of type in root, on the files of that type in root.
function push(root, type, files = FILES[type], deps = {}) {
  return call({ cwd: root, artifacts: [], ...deps }, ['push', type, ...files.map((f) => path.join(root, f))]);
}

// The plugin folder that check starts the script from; fromHome sets it.
let checkPlugin = SOURCE_PLUGIN;

// check runs the check form, with root as the artifact folder.
function check(root, ...argv) {
  return call({ cwd: tmp, artifacts: [root], plugin: checkPlugin }, ['check', ...argv]);
}

// fails asserts the exit of findings, 0 for a verb of ANSWERS and else 1, and a finding that
// matches pattern.
function fails(result, pattern) {
  assert.equal(result.status, result.answers ? 0 : 1, result.out);
  assert.ok(result.findings.slice(0, -1).some((line) => pattern.test(line)), result.out);
}

// passes asserts exit 0, and for check and destinations a line that counts 0 findings.
const passes = (result) => {
  assert.equal(result.status, 0, result.out);
  if (['check', 'destinations'].includes(result.verb)) {
    assert.match(result.lines.at(-1), /; 0 findings\.$/, result.out);
  }
};

// exactly asserts the exit of findings, as fails does, and line as the one finding, with its
// later lines indented.
function exactly(result, line) {
  assert.equal(result.status, result.answers ? 0 : 1, result.out);
  assert.equal(result.lines.slice(0, -1).join('\n'), line, result.out);
}
const many = (count, word = 'word') => Array(count).fill(word).join(' ');

// ---- The testdata -------------------------------------------------------------------------

test('every type of the testdata passes every check', () => {
  const root = fixture();
  for (const type of Object.keys(FILES)) {
    const result = push(root, type);
    passes(result);
    assert.match(result.lines.at(-1), new RegExp(`^Checked ${type} \\(`));
  }
});

test('each note of the testdata has null or a version id of index.json', () => {
  const index = JSON.parse(fs.readFileSync(path.join(TESTDATA, 'index.json'), 'utf8'));
  const ids = new Set(index.artifacts.flatMap((artifact) => artifact.versions.map((v) => v.id)));
  const notes = JSON.parse(fs.readFileSync(path.join(TESTDATA, 'notes.json'), 'utf8'));
  for (const note of notes) {
    assert.ok(note.artifact_version_id === null || ids.has(note.artifact_version_id), note.note);
  }
  assert.ok(!ids.has('av_spec9'), 'the broken id of the old rule 9 test is no version id');
});

// ---- Sections and parts -------------------------------------------------------------------

test('proposal: other sections and their order are not checked', () => {
  passes(push(fixture(['proposal.md', '## Proposed solution', '## Solution']), 'proposal'));
  const [head, ...rest] = fs.readFileSync(path.join(TESTDATA, 'proposal.md'), 'utf8')
    .split('\n## ');
  passes(push(fixture(['proposal.md', /^[^]*$/, [head, rest[1], rest[0], ...rest.slice(2)]
    .join('\n## ')]), 'proposal'));
});

test('proposal: a version has at most 10 files', () => {
  const root = fixture();
  const svg = fs.readFileSync(path.join(root, 'delayed-order-reply.svg'), 'utf8');
  const extra = Array.from({ length: 8 }, (_, at) => `extra-${at + 1}.svg`);
  for (const name of extra) write(root, name, svg);
  const given = [...FILES.proposal, ...extra];
  exactly(push(root, 'proposal', given), 'Give the proposal at most 10 files: it has 11.\n' +
    '  They are proposal.md, sources.json, targets.json and the wireframes.');
  passes(push(root, 'proposal', given.slice(0, 10)));
});

// trackLines returns the edit of a proposal fixture whose ## Track has the given lines.
const FAST_FILE = 'replies/delayed-order.md';
const FAST_CHANGE = 'The hours "9:00 to 17:00" become "8:00 to 20:00" in the text of the saved ' +
  `reply \`${FAST_FILE}\`.`;
const FAST_REASON = 'Reason: only the words of the reply change, and no code reads them.';
// fastLine returns the first line of the fast track with change and kind; fastLines returns
// that line and the line of the reason.
const fastLine = (change = FAST_CHANGE, kind = 'a text that the product shows') =>
  `Fast track: ${kind}. ${change}`;
const fastLines = (change, kind) => [fastLine(change, kind), FAST_REASON];
const FAST_LINE = fastLine();
// FAST_TRACK is the track that a run sends with its verdict for a proposal with FAST_REASON.
const FAST_TRACK = { id: 'fast-track', reason: FAST_REASON.slice('Reason: '.length) };
// COMMANDS is the table of ## Commands of a proposal on the fast track, as the text layout of
// the fast track gives it. trackLines adds it when the first line names the fast track.
const COMMANDS = [
  '| Kind  | Command         | Test files | Result file | Result format | Rerun | Source           |',
  '|-------|-----------------|------------|-------------|---------------|-------|------------------|',
].join('\n');
const trackLines = (...lines) => ['proposal.md', '## Track\n\nStandard track.\n',
  `## Track\n\n${lines.join('\n')}\n${/^\s*fast track/i.test(lines[0] || '')
    ? `\n## Commands\n\n${COMMANDS}\n` : ''}`];
// FAST_SOURCE lists FAST_FILE under ## Sources; fastSource adds it to sources.json.
const FAST_SOURCE = ['proposal.md', 'No public page and no file.', `- ${FAST_FILE}`];
function fastSource(root) {
  write(root, 'sources.json', { sources: [{ kind: 'file', ref: FAST_FILE, why: 'Has the reply.' }] });
  return root;
}
const fast = (...lines) => fastSource(fixture(trackLines(...lines), FAST_SOURCE));
const checkFiles = (root) => check(root, 'proposal', ...FILES.proposal.map((f) => path.join(root, f)));

test('proposal: a proposal with no ## Track passes, as the standard track', () => {
  passes(push(fixture(['proposal.md', '## Track\n\nStandard track.\n\n', '']), 'proposal'));
});

test('proposal: the fast track has ## Commands, which the run reads', () => {
  const noTable = fastSource(fixture(['proposal.md', '## Track\n\nStandard track.\n',
    `## Track\n\n${FAST_LINE}\n${FAST_REASON}\n`], FAST_SOURCE));
  fails(push(noTable, 'proposal'),
    /^Add ## Commands to proposal\.md\. The fast track reads its table\.$/);
  // On another track, no script reads ## Commands.
  const standard = fixture(['proposal.md', '## Track\n\nStandard track.\n',
    `## Track\n\nStandard track.\n\n## Commands\n\n${COMMANDS}\n`]);
  passes(push(standard, 'proposal'));
  passes(push(fast(FAST_LINE, FAST_REASON), 'proposal'));
});

test('proposal: the reason of the fast track has at most 300 characters, as qory takes it', () => {
  // qory run verdict counts the characters of --track-reason, not the bytes: "é" counts once.
  const why = `${'café '.repeat(60).trim()}.`;
  assert.equal([...why].length, 300);
  passes(push(fast(FAST_LINE, `Reason: ${why}`), 'proposal'));
  const longer = `${why.slice(0, -1)}s.`;
  exactly(push(fast(FAST_LINE, `  Reason: ${longer}  `), 'proposal'),
    'Shorten the reason under ## Track of proposal.md to at most 300 characters.\n' +
    '  The run sends it as --track-reason, which qory run verdict takes with at most 300 ' +
    'characters. The reason has 301.');
  assert.ok(fs.readFileSync(path.join(MODULES, 'software-factory/skills/writing-proposals/' +
    'SKILL.md'), 'utf8').includes('in at most 300 characters after "Reason: "'));
});

test('Explore states the limit of 300 characters for the reason of the standard track', () => {
  // The session writes this reason only on the command line of qory run verdict, which no
  // check reads first, so the text states the limit.
  const text = fs.readFileSync(path.join(MODULES, 'software-factory/skills/' +
    'workflow-analyze-request/SKILL.md'), 'utf8').replace(/\s+/g, ' ');
  assert.ok(text.includes('On the standard track, it is one short sentence of about 12 ' +
    'words, at most 300 characters, on why the change is not a small change'));
});

// withCommands returns a fast-track proposal fixture whose ## Commands has rows.
const withCommands = (...rows) => fastSource(fixture(['proposal.md', '## Track\n\nStandard track.\n',
  `## Track\n\n${FAST_LINE}\n${FAST_REASON}\n\n## Commands\n\n` +
  `| Kind | Command | Test files | Result file | Result format | Rerun | Source |\n|---|---|---|---|---|---|---|\n${rows.join('\n')}\n`],
FAST_SOURCE));
const LINT = '| lint | `npm run lint` | none | none | none | none | repository: package.json:12 |';
const BUILD = '| build | `npm run build` | none | none | none | none | found: `package.json:13` |';
const FULL = '| full | `npm test` | none | none | none | none | found: `package.json:14` |';

test('proposal: ## Commands has targeted and serve rows, each with a Source', () => {
  const SERVE = '| serve | `npm run dev` | none | none | none | none | found: `package.json:6` |';
  const address = ['', 'App address: `http://localhost:3000/`'];
  passes(push(withCommands(), 'proposal'));
  passes(push(withCommands(SERVE, ...address), 'proposal'));
  // A command of none has its reason in Source.
  passes(push(withCommands('| serve | none | none | none | none | none | The repository has no app. |'),
    'proposal'));
  fails(push(withCommands('| serve | none | none | none | none | none | |'), 'proposal'),
    /^Write in Source why serve has no command in proposal\.md\.$/);
  // A targeted row runs the locked checks, as in a build plan; no other kind is a kind of a
  // proposal.
  passes(push(withCommands('| targeted | `node --test {path}` | `tests/**` | `out/junit.xml` | junit | none | found: `package.json:7` |'),
    'proposal'));
  fails(push(withCommands('| style | `npm run style` | none | none | none | none | repository: x |'), 'proposal'),
    /^Set the kind "style" in ## Commands of proposal\.md to one of the 2 kinds\. The kinds are targeted, serve\.$/);
  fails(push(withCommands('| serve | `npm run dev` | none | none | none | none | the manual |', ...address), 'proposal'),
    /^Write the Source of serve in proposal\.md in one of its three forms\. The forms are "repository: <file>", "module: <name>" and "found: <file>:<line>"\. The Source is "the manual"\.$/);
  const noTable = fastSource(fixture(['proposal.md', '## Track\n\nStandard track.\n',
    `## Track\n\n${FAST_LINE}\n${FAST_REASON}\n\n## Commands\n\nNone.\n`], FAST_SOURCE));
  fails(push(noTable, 'proposal'),
    /^Put a table with these 7 columns in ## Commands of proposal\.md\. The columns are Kind, Command, Test files, Result file, Result format, Rerun, Source\.$/);
});

test('proposal: the lint, build and full rows of an older proposal count for nothing', () => {
  // The repository's qory.yaml sets these commands, so a stored proposal with them passes,
  // whatever their cells, and a second row of one is no finding.
  passes(push(withCommands(LINT, BUILD, FULL, LINT), 'proposal'));
  passes(push(withCommands(LINT, BUILD, '| full | none | none | none | none | none | |',
    '| types | `tsc {path}` | `**` | `x.xml` | tap | none | the manual |'), 'proposal'));
});

test('proposal: a serve row is optional, and its command needs the App address under the table', () => {
  const SERVE = '| serve | `npm run dev` | none | none | none | none | found: `package.json:6` |';
  const at = (value) => ['', `App address: ${value}`];
  // With no serve row, or with serve none, the proposal needs no App address.
  passes(push(withCommands(), 'proposal'));
  passes(push(withCommands('| serve | none | none | none | none | none | The repository has no ' +
    'app. |'), 'proposal'));
  passes(push(withCommands(SERVE, ...at('`http://localhost:3000/`')), 'proposal'));
  fails(push(withCommands(SERVE), 'proposal'),
    /^Add the line "App address: <url>" under the table of ## Commands of proposal\.md\. The pictures of the changed pages open the app there\./);
  fails(push(withCommands(SERVE, ...at('`ftp://localhost/`')), 'proposal'),
    /^Set the App address in ## Commands of proposal\.md to an http or https URL\. The value is "`ftp:\/\/localhost\/`"\.$/);
  fails(push(withCommands(SERVE, ...at('`http://*.example.com/`')), 'proposal'),
    /^Set the App address host in ## Commands of proposal\.md to letters, digits, \. and -\./);
  fails(push(withCommands(SERVE, SERVE, ...at('`http://localhost:3000/`')), 'proposal'),
    /^Give the kind serve one row in ## Commands of proposal\.md\.$/);
});

// addressHome returns the plugin folder of a composed home whose demo surface has address, and
// as trusted core's list with the hash of that copy of browser-screens.
function addressHome(address) {
  const root = fs.mkdtempSync(path.join(tmp, 'address-home-'));
  const plugin = composed.compose(root);
  const module = path.join(root, 'modules', 'browser-screens');
  fs.unlinkSync(module);
  fs.cpSync(path.join(MODULES, 'browser-screens'), module, { recursive: true });
  const file = path.join(module, 'surface-rules.json');
  const rules = JSON.parse(fs.readFileSync(file, 'utf8'));
  rules.demo_surface.address = address;
  fs.writeFileSync(file, JSON.stringify(rules));
  return { plugin, trusted: [...readTrusted(), treeHash(module)] };
}

test('proposal: the App address under the table follows the address kind of the demo surface',
  () => {
    const SERVE = '| serve | `npm run dev` | none | none | none | none | found: `package.json:6` |';
    const at = (value) => ['', `App address: ${value}`];
    const none = addressHome({ kind: 'none' });
    passes(push(withCommands(SERVE), 'proposal', undefined, none));
    fails(push(withCommands(SERVE, ...at('`http://localhost:3000/`')), 'proposal', undefined,
      none), /^Remove the line App address from ## Commands of proposal\.md\. The demo surface browser-screens has no address\.$/);
    const pattern = addressHome({ kind: 'pattern', pattern: 'tcp://localhost:[0-9]+' });
    passes(push(withCommands(SERVE, ...at('`tcp://localhost:7000`')), 'proposal', undefined,
      pattern));
    fails(push(withCommands(SERVE, ...at('`http://localhost:3000/`')), 'proposal', undefined,
      pattern), /^Set the App address in ## Commands of proposal\.md to an address of the demo surface\./);
  });

test('proposal: the cells of a row of ## Commands follow the rules of a build plan', () => {
  const serve = (cells) => `| serve | \`npm run dev\` | ${cells} | none | found: \`package.json:6\` |`;
  const address = ['', 'App address: `http://localhost:3000/`'];
  // finds reports that the push of a proposal with rows has the finding text, as one line.
  const finds = (rows, text) => fails(push(withCommands(...rows, ...address), 'proposal'),
    new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`));
  finds([serve('none | `out.xml` | xunit')], 'Set the Result format of serve in ' +
    'proposal.md to gotest, junit, libtest, tap or trx. The harness has no reader for "xunit".');
  finds([serve('`src/**` | none | none')], 'Write none in the Test files of serve in ' +
    'proposal.md: only targeted has test files.');
  finds(['| serve | `npm run dev {path}` | none | none | none | none | found: `package.json:6` |'],
    'Remove {path} and {folder} from the serve command of proposal.md: only targeted takes ' +
    'paths.');
  finds(['| locked | `npm test -- acceptance` | none | none | none | none | repository: x |'],
    'Remove the locked row from ## Commands of proposal.md: the table has no kind locked. ' +
    'The command of a locked check comes from a targeted row of the build plan.');
});

test('proposal: a Source of the form plan: d-<N> is no form of a proposal', () => {
  // A proposal has no steps to cite.
  fails(push(withCommands('| serve | `npm run dev` | none | none | none | none | plan: d-1 |', '',
    'App address: `http://localhost:3000/`'), 'proposal'),
  /^Write the Source of serve in proposal\.md in one of its three forms\. The forms are "repository: <file>", "module: <name>" and "found: <file>:<line>"\. The Source is "plan: d-1"\.$/);
});

test('proposal: a fenced line is no line of ## Track, as for the sections', () => {
  // The code block comes first: the track is the first line outside it.
  const track = `\`\`\`text\nStandard track.\n\`\`\`\n\n${FAST_LINE}\n${FAST_REASON}`;
  const root = fastSource(fixture(['proposal.md', '## Track\n\nStandard track.\n',
    `## Track\n\n${track}\n\n## Commands\n\n${COMMANDS}\n`], FAST_SOURCE));
  passes(push(root, 'proposal'));
  // In a session's check the track has no finding either.
  const found = checkFiles(root).findings.slice(0, -1);
  assert.ok(!found.some((line) => /## Track of|track\./i.test(line)), found.join('\n'));
});

test('proposal: a standard proposal with ## Commands has no check of its table', () => {
  // The section has no table: a check of the table would add a finding.
  const standard = fixture(['proposal.md', '## Track\n\nStandard track.\n',
    `## Track\n\nStandard track.\n\n## Commands\n\nNone.\n`]);
  passes(push(standard, 'proposal'));
});

test('proposal: a track that takes no kind is the line "<Name> track." alone', () => {
  passes(push(fixture(), 'proposal'));
  passes(push(fixture(trackLines('   Standard track.  ')), 'proposal'));
  passes(push(fixture(trackLines('', 'Standard track.', '')), 'proposal'));
  // The standard track has no reason and no other line.
  fails(push(fixture(trackLines('Standard track.', '', FAST_REASON)), 'proposal'),
    /^Remove each line after the first from ## Track of proposal\.md\. "Standard track\." takes no other line\. Line 2 is "Reason: only the words/);
  fails(push(fixture(trackLines('Standard track.', 'It is safer.')), 'proposal'),
    /^Remove each line after the first from ## Track of proposal\.md\. "Standard track\." takes no other line\. Line 2 is "It is safer\."\.$/);
  fails(push(fixture(trackLines('Standard track: a comment. More.')), 'proposal'),
    /^Write the name of the track alone, such as "Standard track\.", under ## Track of proposal\.md\. Only "Fast track" takes a kind and a change\. The line is "Standard track: a comment\. More\."\.$/);
  for (const first of ['Full.', 'Short: a comment.', 'Standard.', 'track.', '```']) {
    fails(push(fixture(trackLines(first)), 'proposal'),
      /^Start ## Track of proposal\.md with "Standard track\." or "Fast track: <kind>\. <change>"\.$/);
  }
});

test('proposal: the fast track states one kind, the exact change and the reason', () => {
  for (const kind of ['a document', 'a text that the product shows', 'a comment',
    'a text value in a code file', 'a look-only change']) {
    passes(push(fast(...fastLines(FAST_CHANGE, kind)), 'proposal'));
  }
  // Spaces around a line, blank lines between them, as under ## Sources, and the id read
  // without regard to case.
  passes(push(fast(`  ${FAST_LINE} `, '', ` ${FAST_REASON} `), 'proposal'));
  passes(push(fast(FAST_LINE.replace('Fast', 'FAST'), FAST_REASON), 'proposal'));
  for (const first of ['Fast track.', 'Fast track:', 'Fast track: a comment',
    'Fast track: ']) {
    fails(push(fast(first, FAST_REASON), 'proposal'),
      /^Write ## Track as "Fast track: <kind>\. <exact change>" in proposal\.md\. The line has no kind and change after "Fast track:"\. The kinds: "a document", /);
  }
  for (const first of [fastLine(FAST_CHANGE, 'a translation'), fastLine(FAST_CHANGE, 'A comment')]) {
    fails(push(fast(first, FAST_REASON), 'proposal'),
      /^Name a kind of the list after "Fast track: " under ## Track of proposal\.md\. "(a translation|A comment)" is none of them\. The kinds: "a document"/);
  }
  for (const first of ['Fast track: a comment.', 'Fast track: a comment .  More.',
    'Fast track:a comment. More.', 'Fast track:  a comment. More.', 'Fast track: a comment.More.']) {
    fails(push(fast(first, FAST_REASON), 'proposal'),
      /^Write ## Track as "Fast track: <kind>\. <exact change>" in proposal\.md\. The line (is |has no kind)/);
  }
  // The reason is required, on the second line, and nothing follows it.
  const reason = /^End ## Track of proposal\.md with one line "Reason: <why>": it has /;
  fails(push(fast(FAST_LINE), 'proposal'), new RegExp(`${reason.source}no line 2\\.$`));
  for (const second of ['Reason:', 'Reason:  ', 'Why: no code reads them.', FAST_CHANGE]) {
    fails(push(fast(FAST_LINE, second), 'proposal'), reason);
  }
  fails(push(fast(FAST_LINE, FAST_REASON, 'More.'), 'proposal'),
    new RegExp(`${reason.source}2 lines after the first\\.$`));
  // A wrong first line and a missing reason are two findings.
  const both = push(fast('Fast track: a translation. More.'), 'proposal');
  fails(both, /^Name a kind of the list/);
  fails(both, reason);
});

test('proposal: a fast track names each changed file in a code span, as sources.json lists it', () => {
  passes(push(fast(...fastLines(FAST_CHANGE)), 'proposal'));
  fails(push(fixture(trackLines(...fastLines(FAST_CHANGE))), 'proposal'),
    /^List each changed file in sources\.json, or remove it from ## Track\. "replies\/delayed-order\.md" is no file of sources\.json\.$/);
  const bare = FAST_CHANGE.replace(`\`${FAST_FILE}\``, FAST_FILE);
  fails(push(fast(...fastLines(bare)), 'proposal'),
    /^Write each changed file in a code span in the change under ## Track of proposal\.md\.$/);
  const two = FAST_CHANGE.replace('`.', '` and `replies/other.md`.');
  fails(push(fast(...fastLines(two)), 'proposal'),
    /^List each changed file in sources\.json, .* "replies\/other\.md" is no file of sources\.json\.$/);
});

// placed returns a fast-track proposal whose one changed file is item under ## Sources, with
// the entry of sources.json that has the members of entry.
function placed(item, entry) {
  const root = fixture(trackLines(...fastLines(FAST_CHANGE.replace(FAST_FILE, item))),
    ['proposal.md', 'No public page and no file.', `- ${item}`]);
  write(root, 'sources.json', { sources: [{ kind: 'file', why: 'Has the reply.', ...entry }] });
  return root;
}

test('proposal: a fast-track file of another folder names a folder of the run', () => {
  const name = 'web-12-1a2b3c4d';
  // section adds ## Commands in <name> after ## Commands, with table.
  const section = (table = COMMANDS) => {
    const made = placed(`${name}: src/reply.md`, { ref: 'src/reply.md', container: name });
    const file = path.join(made, 'proposal.md');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('\n## Sources',
      `\n## Commands in ${name}\n\n${table}\n\n## Sources`));
    return made;
  };
  const root = section();
  const lasting = { name, folder: `.qory/change-requests/${name}`, why: 'source' };
  const checked = (requests, at = root, cwd = tmp) => call({ cwd, artifacts: [at],
    plugin: checkPlugin }, ['check', 'proposal', '--inputs',
    inputsFile(JSON.stringify({ qory: { harness_extensions: {},
      ...(requests ? { change_requests: requests } : {}) } })),
    ...FILES.proposal.map((f) => path.join(at, f))]);
  const run = [{ name: 'shop-3-0a0b0c0d', folder: '.', why: 'source' }, lasting];
  passes(checked(run));
  // A named change request is in one run only, so its folder is no folder of the change.
  const wrong = (rest) => new RegExp('^Write each changed file under ## Track of proposal\\.md ' +
    `in a folder of the run, or with no name\\. "${name}" is no folder of a change request ` +
    `that every run of the work item has\\. ${rest}$`);
  const extra = new RegExp(`^Remove ## Commands in ${name} from proposal\\.md\\. ## Track ` +
    'changes no file in that folder\\.$');
  fails(checked([{ ...lasting, why: 'named' }]), wrong('The run has none\\.'));
  fails(checked([{ ...lasting, why: 'named' }]), extra);
  const other = (one) => ({ ...lasting, name: one, folder: `.qory/change-requests/${one}` });
  fails(checked([other('api-4-1a2b3c4d'), other('db-5-1a2b3c4d')]),
    wrong('The folders are api-4-1a2b3c4d and db-5-1a2b3c4d\\.'));
  // Each folder of the change has its commands, checked as those of ## Commands.
  const plain = placed(`${name}: src/reply.md`, { ref: 'src/reply.md', container: name });
  fails(checked(run, plain), new RegExp(`^Add ## Commands in ${name} to proposal\\.md\\. ` +
    '## Track changes files in that folder, and the run checks each folder with the commands ' +
    'of its section\\.$'));
  const style = checked(run, section(`${COMMANDS}\n| style | \`npm test\` | \`**\` | ` +
    'none | none | none | repository: x |'));
  assert.equal(style.status, 0, style.out);
  assert.ok(style.findings.some((line) => line.includes('style') &&
    line.includes(`## Commands in ${name} of proposal.md`)), style.out);
  // The path of a further repository, where qory clones it under .qory/repositories, is no
  // folder of the run, and passes; a name that is only part of such a path is no repository.
  const further = (clone) => {
    const cwd = fs.mkdtempSync(path.join(tmp, 'clones-'));
    fs.mkdirSync(path.join(cwd, '.qory/repositories', clone, '.git'), { recursive: true });
    return checked([other('api-4-1a2b3c4d')], plain, cwd).findings.some((line) =>
      /^Write each changed file under ## Track/.test(line));
  };
  assert.equal(further(name), false);
  assert.equal(further(`example-org/${name}`), true);
  assert.equal(further(`${name}/web`), true);
  // A file of ## Track in a further repository has the repository's path before it, and a
  // path of no clone of the run is refused.
  const web = 'example-org/web';
  const inWeb = placed(`${web}: src/reply.md`, { ref: 'src/reply.md', container: web });
  const repository = (clone) => {
    const cwd = fs.mkdtempSync(path.join(tmp, 'clones-'));
    fs.mkdirSync(path.join(cwd, '.qory/repositories', clone, '.git'), { recursive: true });
    return checked(run, inWeb, cwd).findings.filter((line) =>
      /^(Write each changed file|Name a further repository) /.test(line));
  };
  assert.deepEqual(repository(web), []);
  assert.deepEqual(repository('example-org/api'), ['Name a further repository of the run by ' +
    `its path under ## Track of proposal.md. "${web}" is no further repository of the run.`]);
  // With no change request in another folder, the run has one folder, and checks the proposal
  // as before a run had folders: a name before a path is that of a further repository, and
  // no check reads ## Commands in <name>.
  for (const requests of [null, [run[0]]]) {
    passes(checked(requests, plain));
    passes(checked(requests));
  }
});

test('proposal: the skills list the kinds and the sensitive areas of short-path.json', () => {
  const lists = JSON.parse(fs.readFileSync(path.join(MODULES, 'software-factory/skills/running-a-software-workflow/short-path.json'), 'utf8'));
  assert.deepEqual(lists.kinds, ['a document', 'a text that the product shows', 'a comment',
    'a text value in a code file', 'a look-only change']);
  assert.equal(lists.sensitive_areas.length, 8);
  const names = lists.sensitive_areas.map((area) => area.name);
  for (const name of ['writing-proposals', 'checking-proposals']) {
    const text = fs.readFileSync(path.join(MODULES, 'software-factory/skills', name, 'SKILL.md'), 'utf8');
    const section = text.split(/^## /m).find((part) => part.startsWith('The track\n'));
    assert.ok(section, name);
    const read = (heading) => {
      const after = section.split(`${heading}\n\n`)[1];
      assert.ok(after, `${name}: ${heading}`);
      return after.split('\n\n')[0].split('\n').map((line) => /^- `([^`]+)`/.exec(line)?.[1]);
    };
    assert.deepEqual(read('The kinds:'), lists.kinds, name);
    assert.deepEqual(read('The sensitive areas:'), names, name);
  }
});

// TRACK_LIB is the library of short-path.json, as workflow-checks.cjs loads it.
const TRACK_LIB = require(path.join(MODULES,
  'software-factory/skills/running-a-software-workflow/lib/short-path.cjs'))(
  require(path.join(MODULES, 'core/skills/running-a-workflow/lib/registry.cjs')).LIBRARY);

// One rule turns the name of a track into its id, and the match of the first line of ## Track,
// the form check and the track of the approved proposal all call that rule.
test('proposal: the id of a track is its name in lower case with hyphens for spaces', () => {
  const { trackId, trackName, trackLine } = TRACK_LIB;
  assert.equal(trackId('Fast track'), 'fast-track');
  assert.equal(trackId('Standard'), 'standard');
  assert.equal(trackName('fast-track'), 'Fast track');
  const head = (text) => trackLine(`## Track\n\n${text}\n`);
  assert.deepEqual(head('Fast track: a comment. Change it.'),
    { id: 'fast-track', rest: ': a comment. Change it.', body: ['Fast track: a comment. Change it.'] });
  assert.equal(head('FAST TRACK.').id, 'fast-track');
  assert.deepEqual(head('Standard track.'), { id: 'standard', rest: '.', body: ['Standard track.'] });
  // A hyphen in the word before " track" is no name of the fast track, and "Fast tracks" is none.
  assert.equal(head('Fast-track track: a comment. Change it.'), null);
  assert.equal(head('Fast tracks.'), null);
});

test('proposal: a line that names the fast track with a hyphen is no track', () => {
  const found = push(fast('Fast-track track: a comment. Change it.', FAST_REASON), 'proposal');
  fails(found, /^Start ## Track of proposal\.md with "Standard track\." or "Fast track: <kind>\. <change>"\./);
});

// A track id that Qory Apiary's track_id pattern refuses is a fault of the module.
test('short-path.json: the track is lower-case words joined by single hyphens', () => {
  const skill = path.join(MODULES, 'software-factory/skills/running-a-software-workflow');
  const copy = path.join(fs.mkdtempSync(path.join(tmp, 'track-id-')), 'skill');
  fs.cpSync(skill, copy, { recursive: true });
  const file = path.join(copy, 'short-path.json');
  const good = JSON.parse(fs.readFileSync(file, 'utf8'));
  const load = (track) => {
    fs.writeFileSync(file, JSON.stringify({ ...good, track }));
    for (const name of Object.keys(require.cache)) {
      if (name.startsWith(copy)) delete require.cache[name];
    }
    return require(path.join(copy, 'lib/short-path.cjs'))(
      require(path.join(MODULES, 'core/skills/running-a-workflow/lib/registry.cjs')).LIBRARY);
  };
  for (const track of ['fast--track', 'fast-', '-fast', 'Fast', 'fast_track']) {
    assert.throws(() => load(track), (error) => error.message.includes(
      'track is no id of words in lower case joined by hyphens'), track);
  }
  assert.equal(load('fast-track-2').TRACK_LISTS.track, 'fast-track-2');
  assert.equal(load('fast').TRACK_LISTS.track, 'fast');
});

// trackFix finds the track of short-path.json that process.yaml does not declare, and trackIds
// reads the ids of process.yaml, which the harness ships with the track.
test('the track of short-path.json is a track id that process.yaml declares', () => {
  const { trackIds } = require(path.join(MODULES,
    'software-factory/skills/running-a-software-workflow/lib/template.cjs'));
  const declared = trackIds();
  assert.deepEqual(declared, ['standard', 'fast-track']);
  assert.equal(TRACK_LIB.trackFix(declared), null);
  assert.equal(TRACK_LIB.trackFix(['standard']),
    'Set `track` in `short-path.json` to a track id of `process.yaml`: standard');
  const text = 'process:\n  tracks:\n    - id: one\n      name: One\n    - id: two-x\n' +
    '  stages:\n    - id: three\n';
  assert.deepEqual(trackIds(text), ['one', 'two-x']);
  assert.deepEqual(trackIds('process:\n  stages:\n    - id: three\n'), []);
  // In a qory.process/v2 document, the tracks are under process: too, beside processes.
  const v2 = 'process:\n  schema: qory.process/v2\n  tracks:\n    - id: one\n      name: One\n' +
    '  processes:\n    - id: pr_0000000001\n      stages:\n        - id: st_0000000001\n';
  assert.deepEqual(trackIds(v2), ['one']);
});

test('proposal: a file pattern matches by its parts, any depth for **/, and braces', () => {
  const { globRegExp } = TRACK_LIB;
  const matches = (pattern, file) => globRegExp(pattern).test(file);
  assert.ok(matches('**/auth/**', 'auth/login.ts'));
  assert.ok(matches('**/auth/**', 'apps/web/src/auth/login.ts'));
  assert.ok(!matches('**/auth/**', 'apps/author/login.ts'));
  assert.ok(!matches('**/auth/**', 'auth'));
  assert.ok(matches('**/*.tf', 'main.tf'));
  assert.ok(matches('**/*.tf', 'infra/net/main.tf'));
  assert.ok(!matches('**/*.tf', 'main.tfvars'));
  assert.ok(matches('**/*flag*.{json,yaml,yml,toml}', 'config/flags.yml'));
  assert.ok(matches('**/*flag*.{json,yaml,yml,toml}', 'feature-flag.toml'));
  assert.ok(!matches('**/*flag*.{json,yaml,yml,toml}', 'flags.md'));
  assert.ok(matches('.github/actions/**', '.github/actions/setup/action.yml'));
  assert.ok(!matches('.github/actions/**', 'web/.github/actions/setup/action.yml'));
  assert.ok(matches('.gitmodules', '.gitmodules'));
  assert.ok(!matches('.gitmodules', 'web/.gitmodules'));
  assert.ok(matches('**/session*/**', 'src/sessions/store.ts'));
  assert.ok(!matches('**/session*/**', 'src/session.ts'));
  assert.ok(matches('**/Dockerfile*', 'docker/dockerfile.dev'), 'a match ignores case');
  assert.ok(matches('**/id_rsa?', 'keys/id_rsa2'));
  assert.ok(!matches('**/schema.*', 'db/schemaxjson'), 'a dot matches only a dot');
  for (const [pattern, why] of [['/secrets/**', /starts with \//], ['**auth/**', /\*\*/],
    ['a/**b', /\*\*/], ['*.{json,{yml}}', /inside braces/], ['*.{json', /no \}/],
    ['*.json}', /no \{/], ['', /empty/]]) {
    assert.throws(() => globRegExp(pattern), why, pattern);
  }
});

test('proposal: an area of short-path.json has no control or bidirectional character', () => {
  const { areaForm } = TRACK_LIB;
  assert.equal(areaForm({ name: 'billing', patterns: ['**/billing/**'] }), null);
  for (const char of ['\t', '\u0085', '\u2028', '\u202e', '\u2066', '\u200e', '\u200f', '\u061c']) {
    assert.match(areaForm({ name: `bill${char}ing`, patterns: ['**/billing/**'] }), /has no name/);
    assert.match(areaForm({ name: 'billing', patterns: [`**/bill${char}ing/**`] }),
      /not a text on one line/);
  }
});

test('proposal: every pattern of short-path.json can be read', () => {
  for (const area of TRACK_LIB.TRACK_LISTS.areas) {
    assert.ok(area.patterns.length, area.name);
    for (const pattern of area.patterns) assert.doesNotThrow(() => TRACK_LIB.globRegExp(pattern));
  }
  const { areaOf, TRACK_LISTS } = TRACK_LIB;
  assert.equal(areaOf('docs/guide.md', TRACK_LISTS.areas), null);
  assert.equal(areaOf('locales/en.json', TRACK_LISTS.areas), null);
  assert.deepEqual(areaOf('./db/migrations/0042_orders.sql', TRACK_LISTS.areas),
    { name: 'migrations and data models', pattern: '**/migrations/**' });
  assert.deepEqual(areaOf('package.json', TRACK_LISTS.areas),
    { name: 'dependencies', pattern: '**/package.json' });
  assert.deepEqual(areaOf('web: .github/workflows/ci.yml', TRACK_LISTS.areas), null,
    'areaOf takes the ref, not the item of ## Sources');
});

test('proposal: a ref is matched as a path from the root, with / for \\ and no // or leading /', () => {
  const { areaOf, TRACK_LISTS } = TRACK_LIB;
  const area = (ref) => areaOf(ref, TRACK_LISTS.areas)?.name ?? null;
  assert.equal(area('/.gitmodules'), 'infrastructure and pipelines');
  assert.equal(area('.//.gitmodules'), 'infrastructure and pipelines');
  assert.equal(area('/.github/actions/setup/action.yml'), 'infrastructure and pipelines');
  assert.equal(area('.github//dependabot.yml'), 'infrastructure and pipelines');
  assert.equal(area('src\\billing\\invoice-text.md'), 'billing');
  assert.equal(area('./docs//guide.md'), null);
  // A part . is left out, also inside the ref.
  assert.equal(area('.github/./dependabot.yml'), 'infrastructure and pipelines');
  assert.equal(area('./src/./././billing/invoice-text.md'), 'billing');
  assert.equal(area('src/.\\billing\\invoice-text.md'), 'billing');
  fails(push(fastWith('.github/./dependabot.yml'), 'proposal'),
    /"\.github\/\.\/dependabot\.yml" is in the sensitive area "infrastructure and pipelines"/);
});

test('proposal: the fast track refuses a ref that is or may be a folder', () => {
  const { folderRef } = TRACK_LIB;
  // No file is at hand in push and end --offline, so the ref alone decides: a file has a name
  // and an extension in its last part.
  for (const ref of ['src', '.', './', '.github', 'config', 'src/billing/', 'docs\\', 'db/migrations',
    'Dockerfile', 'src/.', 'a.', '']) {
    assert.equal(folderRef(ref), true, ref);
  }
  for (const ref of ['en.json', 'docs/guide.md', '.env.production', 'a/./b.md', 'src\\a.md']) {
    assert.equal(folderRef(ref), false, ref);
  }
  const folder = (ref) => new RegExp('^List each changed file under ## Track of proposal\\.md, ' +
    `not a folder\\. "${ref.replace(/[.\\/]/g, '\\$&')}" has no extension, so it may be a folder\\.$`);
  for (const ref of ['src', '.github', 'config', 'docs', 'db/migrations']) {
    for (const result of [push(fastWith(ref), 'proposal'), checkFiles(fastWith(ref)),
      call({ cwd: tmp, plugin: OFFLINE_PLUGIN, env: { HOME: '/tmp' }, home: '/tmp' },
        offlineFast(ref).args)]) {
      fails(result, folder(ref));
    }
  }
  // The folder is refused even when no sensitive area matches anything under it.
  const docs = push(fastWith('docs'), 'proposal');
  assert.ok(!/sensitive area/.test(docs.out), docs.out);
  passes(push(fastWith('docs/opening-hours.md'), 'proposal'));
});

test('proposal: only the ref itself is matched, so a file named like a folder is no area', () => {
  const { areaOf, TRACK_LISTS } = TRACK_LIB;
  const area = (ref) => areaOf(ref, TRACK_LISTS.areas)?.name ?? null;
  // The patterns of billing match folders, not these files.
  for (const ref of ['docs/guide.md', 'src/payments.md', 'docs/payments.md']) {
    assert.equal(area(ref), null, ref);
  }
  passes(push(fastWith('docs/guide.md'), 'proposal'));
  // A file under such a folder is in its area, and so is a file named for the area.
  assert.equal(area('src/session/store.ts'), 'sign-in and permissions');
  for (const ref of ['docs/session-guide.md', 'docs/policies.md', 'src/session.ts',
    'src/permissions.ts', 'src/rbac.ts', 'src/login.py']) {
    assert.equal(area(ref), 'sign-in and permissions', ref);
  }
  for (const ref of ['GNUmakefile', 'build/rules.mk', 'Rakefile', 'justfile']) {
    assert.equal(area(ref), 'infrastructure and pipelines', ref);
  }
});

test('proposal: the fast track refuses a ref with .. or a character of a glob', () => {
  // .. written with \ is a .. part too, in check, push and end --offline.
  const up = 'docs\\..\\.github\\dependabot.yml';
  const offline = (ref) => call({ cwd: tmp, plugin: OFFLINE_PLUGIN, env: { HOME: '/tmp' },
    home: '/tmp' }, offlineFast(ref).args);
  for (const result of [push(fastWith(up), 'proposal'), checkFiles(fastWith(up)), offline(up)]) {
    fails(result, /^Remove the \.\. part from the ref of source 1 in sources\.json\. The ref is "docs\\\.\.\\\.github\\dependabot\.yml"\.$/);
  }
  for (const ref of ['docs/*.md', 'docs/guide?.md', 'docs/{a,b}.md', 'docs/[ab].md',
    'docs/a}.md']) {
    for (const result of [push(fastWith(ref), 'proposal'), checkFiles(fastWith(ref)),
      offline(ref)]) {
      fails(result, /^List each changed file by its exact path under ## Track of proposal\.md\. ".*" has \*, \?, \{, \}, \[ or \]\.$/);
    }
  }
});

test('proposal: an added pattern that no file can match is refused', () => {
  const { globRegExp } = TRACK_LIB;
  for (const [pattern, why] of [['./search-index/**', /starts with \.\//],
    ['search-index/', /ends with \//], ['config/[ab].yaml', /\[ or \]/],
    ['config/a].yaml', /\[ or \]/], ['config//ranking.yaml', /has \/\//],
    ['config/./ranking.yaml', /a part \. or \.\./], ['config/../ranking.yaml', /a part \. or \.\./],
    ['../config/ranking.yaml', /a part \. or \.\./], ['config\\ranking.yaml', /has \\/],
    // The paths that the braces give are checked by their parts too.
    ['config/{.}/ranking.yaml', /a part \. or \.\./], ['{.,src}/auth/**', /a part \. or \.\./],
    ['{../a,b}/**', /a part \. or \.\./], ['{a/,b}/x', /leaves an empty part/],
    ['{/a,b}/x', /leaves an empty part/], ['config/{,a}.yaml', /empty alternative/],
    ['config/{a,}.yaml', /empty alternative/]]) {
    assert.throws(() => globRegExp(pattern), why, pattern);
    const result = inFolder(fastWith('docs/opening-hours.md'),
      factory({ add_sensitive_areas: [{ name: 'search ranking', patterns: [pattern] }] }));
    refused(result, /^Fix harness\.extensions\.software-factory in qory\.yaml: fix area 1 of add_sensitive_areas\. In area 1 of add_sensitive_areas, /);
    assert.match(result.findings[0], why, `${pattern}: ${result.findings[0]}`);
  }
  // A pattern with no / before its last part matches only at the root.
  assert.ok(globRegExp('*.sql').test('seed.sql'));
  assert.ok(!globRegExp('*.sql').test('db/seed.sql'));
  assert.ok(globRegExp('**/*.sql').test('db/seed.sql'));
});

// fastWith returns a proposal fixture whose fast track changes file, which sources.json lists.
function fastWith(file) {
  const change = FAST_CHANGE.replace(FAST_FILE, file);
  const root = fixture(trackLines(...fastLines(change)),
    ['proposal.md', 'No public page and no file.', `- ${file}`]);
  write(root, 'sources.json', { sources: [{ kind: 'file', ref: file, why: 'Has the text.' }] });
  return root;
}

test('proposal: a fast track that changes a file of a sensitive area fails', () => {
  passes(push(fastWith('docs/opening-hours.md'), 'proposal'));
  fails(push(fastWith('src/billing/invoice-text.md'), 'proposal'),
    /^Write "Standard track." in proposal.md: a changed file is in a sensitive area\. "src\/billing\/invoice-text.md" is in the sensitive area "billing" \("\*\*\/billing\/\*\*"\)\.$/);
  fails(checkFiles(fastWith('app/.env.production')),
    /is in the sensitive area "production configuration and feature flags" \("\*\*\/\*\.env\*"\)/);
  // A file of a further repository is matched by its ref, from the root of that repository.
  const root = fixture(trackLines(...fastLines(FAST_CHANGE.replace(FAST_FILE, 'web: Dockerfile'))), ['proposal.md', 'No public page and no file.', '- web: Dockerfile']);
  write(root, 'sources.json',
    { sources: [{ kind: 'file', container: 'web', ref: 'Dockerfile', why: 'Builds the image.' }] });
  fails(push(root, 'proposal'),
    /"web: Dockerfile" is in the sensitive area "infrastructure and pipelines" \("\*\*\/Dockerfile\*"\)/);
  // The standard track changes nothing that the patterns read.
  const full = fixture(['proposal.md', 'No public page and no file.', '- src/billing/invoice-text.md']);
  write(full, 'sources.json',
    { sources: [{ kind: 'file', ref: 'src/billing/invoice-text.md', why: 'Has the text.' }] });
  passes(push(full, 'proposal'));
});

// inFolder runs check proposal on root with a working folder whose harness report has
// extensions, or no report when extensions is undefined, or the text of the report when
// extensions is a string.
function inFolder(root, extensions) {
  const folder = fs.mkdtempSync(path.join(tmp, 'working-'));
  if (extensions !== undefined) {
    fs.mkdirSync(path.join(folder, '.qory'));
    const report = typeof extensions === 'string' ? extensions
      : JSON.stringify({ version: 1, modules: [], entries: [], excludes: [], extensions });
    fs.writeFileSync(path.join(folder, '.qory', 'harness-report.json'), report);
  }
  return call({ cwd: folder, artifacts: [root] },
    ['check', 'proposal', ...FILES.proposal.map((f) => path.join(root, f))]);
}
// refused asserts exit 3 with a first line that matches pattern.
function refused(result, pattern) {
  assert.equal(result.status, 3, result.out);
  assert.match(result.findings[0], pattern);
}
const factory = (changes) => ({ 'software-factory': changes });
const SEARCH = { name: 'search ranking', patterns: ['**/search-index/**', 'config/{ranking,synonyms}.yaml'] };

test('proposal: the lists of short-path.json apply with no harness report or no changes', () => {
  passes(inFolder(fastWith('docs/opening-hours.md'), undefined));
  passes(inFolder(fastWith('docs/opening-hours.md'), {}));
  passes(inFolder(fastWith('docs/opening-hours.md'), { other: { any: ['shape'] } }));
  fails(inFolder(fastWith('src/billing/invoice-text.md'), undefined), /sensitive area "billing"/);
  fails(inFolder(fastWith('src/billing/invoice-text.md'), { other: 1 }), /sensitive area "billing"/);
  passes(inFolder(fastWith('src/search-index/weights.md'), factory({})));
});

test('proposal: a repository adds a sensitive area that refuses a fast track', () => {
  const changes = factory({ add_sensitive_areas: [SEARCH] });
  passes(inFolder(fastWith('docs/opening-hours.md'), changes));
  fails(inFolder(fastWith('src/search-index/weights.md'), changes),
    /^Write "Standard track." in proposal.md: a changed file is in a sensitive area\. "src\/search-index\/weights.md" is in the sensitive area "search ranking" \("\*\*\/search-index\/\*\*"\)\.$/);
  fails(inFolder(fastWith('config/synonyms.yaml'), changes), /sensitive area "search ranking"/);
  // The areas of short-path.json stay.
  fails(inFolder(fastWith('src/billing/invoice-text.md'), changes), /sensitive area "billing"/);
  // A push in a folder with no harness report uses the lists of short-path.json alone.
  passes(push(fastWith('src/search-index/weights.md'), 'proposal'));
});

test('proposal: a repository removes a kind, and a fast track of that kind fails', () => {
  const changes = factory({ remove_kinds: ['a text that the product shows'] });
  fails(inFolder(fastWith('docs/opening-hours.md'), changes),
    /^Write "Standard track\." in proposal\.md: qory\.yaml removes the kind of the fast track\. The kind is "a text that the product shows"\.$/);
  const comment = fixture(trackLines(...fastLines(FAST_CHANGE, 'a comment')),
    FAST_SOURCE);
  passes(inFolder(fastSource(comment), changes));
  // The standard track reads no list, so a removed kind changes nothing for it.
  passes(inFolder(fixture(), changes));
});

test('proposal: a repository removes a sensitive area, or replaces its patterns', () => {
  const removed = factory({ remove_sensitive_areas: ['billing'] });
  // A repository where payments/ is normal work removes billing.
  passes(inFolder(fastWith('src/payments/receipt-text.md'), removed));
  passes(inFolder(fastWith('src/billing/invoice-text.md'), removed));
  fails(inFolder(fastWith('keys/server.pem'), removed), /sensitive area "secrets"/);
  // Replaced: removed, then added with other patterns.
  const replaced = factory({ remove_sensitive_areas: ['billing'],
    add_sensitive_areas: [{ name: 'billing', patterns: ['**/invoices/**'] }] });
  passes(inFolder(fastWith('src/billing/invoice-text.md'), replaced));
  fails(inFolder(fastWith('src/invoices/footer.md'), replaced),
    /"src\/invoices\/footer.md" is in the sensitive area "billing" \("\*\*\/invoices\/\*\*"\)/);
});

test('proposal: a harness report with changes in another form is refused', () => {
  const draft = () => fastWith('docs/opening-hours.md');
  const fix = /^Fix harness\.extensions\.software-factory in qory\.yaml: /;
  for (const [changes, pattern] of [
    // The shape of each key is the check of lib/repository-settings.cjs, with its texts.
    ['a list', /^Write harness\.extensions\.software-factory in qory\.yaml as a map\. It is text\.$/],
    [{ add_kinds: ['a picture'] }, /^Remove the key "add_kinds" from harness\.extensions\.software-factory in qory\.yaml\. The schema has no such key\. Its keys are remove_kinds, remove_sensitive_areas, add_sensitive_areas, check_commands, change_commands, command_limits_minutes\.$/],
    [{ remove_kinds: 'a comment' }, /^Write remove_kinds in qory\.yaml as a list\. It is text\.$/],
    [{ remove_kinds: null }, /^Write remove_kinds in qory\.yaml as a list\. It is null\.$/],
    [{ remove_sensitive_areas: null }, /^Write remove_sensitive_areas in qory\.yaml as a list\. It is null\.$/],
    [{ add_sensitive_areas: null }, /^Write add_sensitive_areas in qory\.yaml as a list\. It is null\.$/],
    [{ remove_kinds: ['a picture'] }, /: remove the name not in short-path\.json\. remove_kinds has "a picture", which is not a kind in short-path\.json\. Write each name exactly as one of: a document, a text that the product shows, a comment, a text value in a code file, a look-only change\.$/],
    [{ remove_kinds: [3] }, /^Write item 1 of remove_kinds in qory\.yaml as text\. It is a whole number\.$/],
    [{ remove_sensitive_areas: ['search ranking'] }, /\. remove_sensitive_areas has "search ranking", which is not a sensitive area in short-path\.json\./],
    [{ remove_sensitive_areas: ['Billing'] }, /\. remove_sensitive_areas has "Billing", which is not a sensitive area/],
    [{ add_sensitive_areas: SEARCH }, /^Write add_sensitive_areas in qory\.yaml as a list\. It is an object\.$/],
    [{ add_sensitive_areas: ['search ranking'] }, /^Write area 1 of add_sensitive_areas in qory\.yaml as an object\. It is text\.$/],
    [{ add_sensitive_areas: [{ patterns: ['**/payments/**'] }] }, /^Add the member name to area 1 of add_sensitive_areas in qory\.yaml\. The schema requires it\.$/],
    [{ add_sensitive_areas: [{ name: ' ', patterns: ['**/payments/**'] }] }, /: fix area 1 of add_sensitive_areas\. In area 1 of add_sensitive_areas, it has no name/],
    [{ add_sensitive_areas: [{ name: 'payments' }] }, /^Add the member patterns to area 1 of add_sensitive_areas in qory\.yaml\. The schema requires it\.$/],
    [{ add_sensitive_areas: [{ name: 'payments', patterns: [] }] }, /^Give patterns of area 1 of add_sensitive_areas in qory\.yaml at least 1 entry\. It has 0 entries\.$/],
    [{ add_sensitive_areas: [{ name: '', patterns: ['a/**'] }] }, /^Write name of area 1 of add_sensitive_areas in qory\.yaml as text of at least 1 character\. It has 0 characters\.$/],
    [{ add_sensitive_areas: [{ name: 'payments', patterns: [''] }] }, /^Write pattern 1 of area 1 of add_sensitive_areas in qory\.yaml as text of at least 1 character\. It has 0 characters\.$/],
    // The schema refuses a line break or a control character in a name or a pattern.
    [{ add_sensitive_areas: [{ name: 'pay\nments', patterns: ['**/payments/**'] }] },
      new RegExp('^Write name of area 1 of add_sensitive_areas in qory\\.yaml on one line\\. ' +
        'It has a line break, tab, control or invisible character: "pay\\\\nments"\\.$')],
    [{ add_sensitive_areas: [{ name: 'payments', patterns: ['**/pay\tments/**'] }] },
      new RegExp('^Write pattern 1 of area 1 of add_sensitive_areas in qory\\.yaml ' +
        'on one line\\. It has a line break, tab, control or invisible character: ' +
        '"\\*\\*\\/pay\\\\tments\\/\\*\\*"\\.$')],
    // C1 controls, the line and paragraph separators, the bidirectional controls and each other
    // Cf character but U+200C and U+200D too.
    ...['\u0085', '\u009f', '\u2028', '\u2029', '\u202a', '\u202e', '\u2066', '\u2069', '\u200e',
      '\u200f', '\u061c', '\u200b', '\u00ad', '\u0600', '\u{e0041}',
      '\u{110bd}'].flatMap((char) => [
      [{ add_sensitive_areas: [{ name: `pay${char}ments`, patterns: ['**/payments/**'] }] }, /^Write name of area 1 of add_sensitive_areas in qory\.yaml on one line\. /],
      [{ add_sensitive_areas: [{ name: 'payments', patterns: [`**/pay${char}ments/**`] }] }, /^Write pattern 1 of area 1 of add_sensitive_areas in qory\.yaml on one line\. /]]),
    [{ add_sensitive_areas: [{ name: 'payments', patterns: ['/payments/**'] }] }, /cannot be read: it starts with \//],
    [{ add_sensitive_areas: [{ ...SEARCH, owner: 'finance' }] }, /^Remove the member "owner" from area 1 of add_sensitive_areas in qory\.yaml\. The schema has no such member\. Its members are name, patterns\.$/],
    [{ add_sensitive_areas: [SEARCH, SEARCH] }, /: rename area 2 of add_sensitive_areas\. An earlier added area has the name "search ranking"\.$/],
    [{ add_sensitive_areas: [{ name: 'Billing', patterns: ['**/invoices/**'] }] }, /: rename area 1 of add_sensitive_areas\. Area 1 of add_sensitive_areas has the name "Billing", which is already the name of an area in short-path\.json\. To replace that area, add the name to remove_sensitive_areas\.$/],
  ]) {
    const result = inFolder(draft(), factory(changes));
    refused(result, pattern);
  }
  refused(inFolder(draft(), '{"version": 1, "extensions": '), /^Compose the harness again\. \.qory\/harness-report\.json is no valid JSON\.$/);
  refused(inFolder(draft(), '[]'), /^Compose the harness again\. \.qory\/harness-report\.json is a list, not an object\.$/);
  refused(inFolder(draft(), JSON.stringify({ extensions: [] })), /^Compose the harness again\. \.qory\/harness-report\.json has extensions as a list, not a map\.$/);
  // The standard track stops on the same extensions, in check and in push.
  const unlisted = /^Remove the key "add_kinds" from harness\.extensions\.software-factory in qory\.yaml\. The schema has no such key\. /;
  refused(inFolder(fixture(), factory({ add_kinds: ['a picture'] })), unlisted);
  refused(push(withReport(fixture(), { add_kinds: ['a picture'] }), 'proposal'), unlisted);
  refused(push(withReport(fixture(), { remove_kinds: ['a picture'] }), 'proposal'), fix);
  refused(pushIn(fixture(), inputsFile('{"qory": {}}')),
    /^Give --inputs the inputs\.json that qory wrote for the run\. ".*" has no member qory\.harness_extensions\.$/);
});

test('proposal: the keys of software-factory are checked against extensions.schema.json', () => {
  const limits = { full_suite: 30, fast_checks: 5, targeted_checks: 10 };
  passes(inFolder(fastWith('docs/opening-hours.md'), factory({ command_limits_minutes: limits })));
  passes(inFolder(fastWith('docs/opening-hours.md'), factory({ command_limits_minutes: {} })));
  fails(inFolder(fastWith('src/billing/invoice-text.md'),
    factory({ command_limits_minutes: { fast_checks: 60 } })),
    /sensitive area "billing"/);
  for (const [value, pattern] of [
    [0, /^Set command_limits_minutes\.full_suite in qory\.yaml to at least 1\. It is 0\.$/],
    [-1, /^Set command_limits_minutes\.full_suite in qory\.yaml to at least 1\. It is -1\.$/],
    [61, /^Set command_limits_minutes\.full_suite in qory\.yaml to at most 60\. It is 61\.$/],
    [1.5, /^Round command_limits_minutes\.full_suite in qory\.yaml to a whole number\. It is 1\.5\.$/],
    ['5', /^Write command_limits_minutes\.full_suite in qory\.yaml as a whole number\. It is text\.$/],
    [null, /^Write command_limits_minutes\.full_suite in qory\.yaml as a whole number\. It is null\.$/],
  ]) {
    refused(inFolder(fastWith('docs/opening-hours.md'),
      factory({ command_limits_minutes: { full_suite: value } })), pattern);
  }
  refused(inFolder(fastWith('docs/opening-hours.md'),
    factory({ command_limits_minutes: { full_suite: 5, lint: 2 } })),
  /^Remove the member "lint" from command_limits_minutes in qory\.yaml\. The schema has no such member\. Its members are full_suite, fast_checks, targeted_checks\.$/);
  refused(inFolder(fastWith('docs/opening-hours.md'), factory({ command_limits_minutes: 30 })),
    /^Write command_limits_minutes in qory\.yaml as an object\. It is a whole number\.$/);
  refused(inFolder(fastWith('docs/opening-hours.md'), factory({ command_limits: {} })),
    /^Remove the key "command_limits" from harness\.extensions\.software-factory in qory\.yaml\. The schema has no such key\. /);
});

test('proposal: Explore gives proposal-reviewer the report of code-explorer', () => {
  const module = path.join(MODULES, 'software-factory');
  const workflow = fs.readFileSync(path.join(module, 'skills/workflow-analyze-request/SKILL.md'), 'utf8')
    .replace(/\s+/g, ' ');
  assert.match(workflow, /Give only the proposal reviewer the code explorer's report, unchanged/);
  const agent = fs.readFileSync(path.join(module, 'agents/proposal-reviewer.md'), 'utf8')
    .replace(/\s+/g, ' ');
  assert.match(agent, /You get the paths of the input file and the artifact folder, the run's number, the code explorer's report/);
  // The session passes the Extensions line of check proposal to the writer and the reviewer,
  // which read no file of the extensions.
  assert.match(workflow, /give each start of either the line of the newest `check proposal`, unchanged/);
  assert.match(agent, /the line that starts with `Extensions:`/);
  for (const skill of ['checking-proposals', 'writing-proposals']) {
    const text = fs.readFileSync(path.join(module, 'skills', skill, 'SKILL.md'), 'utf8');
    assert.doesNotMatch(text, /--inputs|harness-report/, skill);
  }
});

test('Explore copies only the destinations that the code explorer names, with one retry', () => {
  const module = path.join(MODULES, 'software-factory');
  const read = (file) => fs.readFileSync(path.join(module, file), 'utf8').replace(/\s+/g, ' ');
  const has = (text, ...phrases) => phrases.forEach((one) => assert.ok(text.includes(one), one));
  const workflow = read('skills/workflow-analyze-request/SKILL.md');
  // The first start of the code explorer names the destinations, and the session copies those.
  has(workflow, 'what to settle: "Name the destinations that the ticket concerns."',
    'You copy only the destinations that the ticket concerns',
    '<script folder>/checks.cjs destinations --inputs <input file> <id>...',
    '<qory> destination clone <id>...',
    'No copy contains a destination that the code explorer did not name.');
  // One more copy at most, and one retry of a failed copy.
  has(workflow, 'Copy at most once more. When a later report of the code explorer lists an id',
    'When it exits with a status other than 0, run the same command once more. When that ' +
      'call fails too, end the run',
    'the error line of the second call, the line that starts with `✗ `, without that mark');
  // Explore finds no .qory/repositories; Shape and plan-implementation keep it.
  assert.doesNotMatch(workflow, /\.qory\/repositories|Further repositories/);
  has(read('skills/exploring-code/SKILL.md'), 'When you got the line "Further repositories: yes"');
  // The code explorer and the planner read and search each other folder of the run.
  has(read('skills/exploring-code/SKILL.md').replace(/\s+/g, ' '),
    'Each item `<name> at <folder>` of the line "Folders:" is a target\'s folder too.',
    'search each source folder with',
    'Write a file of a folder on the line "Folders:", or of a destination, as its name or id, ' +
      'a colon and the path inside that folder');
  has(read('agents/code-explorer.md').replace(/\s+/g, ' '),
    'When you got the line "Folders:", read and search each folder on it too');
  has(read('agents/build-planner.md').replace(/\s+/g, ' '),
    'read and search the files of each folder on that line as those of the working folder');
  has(read('skills/workflow-plan-implementation/SKILL.md').replace(/\s+/g, ' '),
    'Ask the code explorer to settle each folder too.');
  has(read('skills/running-a-software-workflow/SKILL.md'),
    'find . -maxdepth 2 -path ./.qory/repositories -type d');
  has(read('skills/exploring-code/SKILL.md'), 'Leave out "Destinations:", "Facts:" or ' +
    '"What the files cannot show:" when it has no item.');
});

// Catches an Explore whose proposal writer never learns the folders of the run, so a fast
// track in another folder could name none of them.
test('Explore gives the code explorer and the proposal writer the folders of the run', () => {
  const module = path.join(MODULES, 'software-factory');
  const read = (file) => fs.readFileSync(path.join(module, file), 'utf8').replace(/\s+/g, ' ');
  const has = (text, ...phrases) => phrases.forEach((one) => assert.ok(text.includes(one), one));
  const workflow = read('skills/workflow-analyze-request/SKILL.md');
  has(workflow, 'the module lines, the lines of "Folders of the run", and what to settle',
    'any module points, the lines of "Folders of the run" and, after the first',
    '## Folders of the run Read `qory.change_requests` of the input file. Each entry whose ' +
      '`why` is `source` and whose `folder` is not `.` is a folder of the run',
    'for the code explorer, the proposal writer and the proposal reviewer, at each start: - ' +
      'The line `Folders: ' +
      '<name> at <folder>; <name> at <folder>`',
    '`<script folder>/checks.cjs commands --inputs <input file> --folder <name> ' +
      '--only-with-target`');
  has(workflow, 'the `Extensions:` line that the section "Checks" lists, the lines of ' +
    '"Folders of the run", and the path of `declines.md`');
  for (const agent of ['proposal-writer', 'proposal-reviewer']) {
    has(read(`agents/${agent}.md`), 'any line "Folders:" with the module lines of each folder ' +
      'on it');
  }
  has(read('skills/writing-proposals/SKILL.md'), 'With the line "Folders:", the run has the ' +
    'folder of another change request of the work item', 'write a section ' +
    '`## Commands in <name>` after `## Commands`');
});

test('Explore has code-explorer read the working folder only with a target', () => {
  const module = path.join(MODULES, 'software-factory');
  const read = (file) => fs.readFileSync(path.join(module, file), 'utf8').replace(/\s+/g, ' ');
  // A workspace that Explore runs in may have no repository.
  assert.ok(read('skills/workflow-analyze-request/SKILL.md').includes('Give each start of ' +
    'the code explorer that reads files the line "Working folder: only with a target" too'));
  assert.ok(read('skills/exploring-code/SKILL.md').includes('With "Working folder: only with ' +
    'a target", or with no such line, read nothing in it when the input file has no `target`.'));
});

// The checkout is the target also of a run whose input file has no target. So each skill that
// starts agents gives the line "Working folder: read" to each agent that it starts and that
// reads the line: an agent whose file contains the line, or loads a skill that contains it
// and gives it to no agent. A skill that gives "Working folder: only with a target" instead,
// as Explore does, is left out. A skill of core serves every kind of workspace, so it gives
// no such line: a workflow that does its section "Questions and replies" starts the agents of
// that section, and a workflow that can end with an `answer` point starts the agent of
// "Points". The sentence of the skill names each such agent, by a name such as `<agent>` or
// "the <words of its name>", or says "every agent".
test('each workflow outside Explore has its agents read the checkout with no target', () => {
  const LINE = '"Working folder: read"';
  const GIVES = `Give the line ${LINE} at each start of `;
  const flat = (text) => text.replace(/\s+/g, ' ');
  const skills = {};
  const sources = {};
  const core = new Set();
  const agents = {};
  const provided = {};
  for (const { name: module, folder: dir } of moduleDirs(MODULES)) {
    const list = (kind) => fs.existsSync(path.join(dir, kind))
      ? fs.readdirSync(path.join(dir, kind)) : [];
    for (const name of list('skills')) {
      const file = path.join(dir, 'skills', name, 'SKILL.md');
      if (!fs.existsSync(file)) continue;
      sources[name] = fs.readFileSync(file, 'utf8');
      skills[name] = flat(sources[name]);
      if (module === 'core') core.add(name);
    }
    for (const file of list('agents')) {
      agents[file.replace(/\.md$/, '')] = flat(fs.readFileSync(path.join(dir, 'agents', file),
        'utf8'));
    }
    // The provides of the module, a role to one agent or to a list of the members of a group.
    const manifest = fs.readFileSync(path.join(dir, 'qory-module.yaml'), 'utf8');
    const block = (/^provides:\n([\s\S]*?)(?=^\S|(?![\s\S]))/m.exec(manifest) || ['', ''])[1];
    for (const [, role, value] of block.matchAll(/^ {4}([a-z-]+): (\[[^\]]*\]|[a-z-]+)/gm)) {
      provided[role] = value.split(/[\s,[\]]+/).filter(Boolean);
    }
  }
  // The roles that a stack binds, as the stack software binds explorer, developer and debugger.
  const STACKS = path.join(__dirname, '..', 'stacks');
  for (const stack of fs.readdirSync(STACKS)) {
    const file = path.join(STACKS, stack, 'qory-stack.yaml');
    if (!fs.existsSync(file)) continue;
    const block = (/^bind:\n([\s\S]*?)(?=^\S|(?![\s\S]))/m.exec(fs.readFileSync(file, 'utf8')) ||
      ['', ''])[1];
    for (const [, role, agent] of block.matchAll(/^ {4}([a-z-]+): ([a-z-]+)$/gm)) {
      provided[role] = [...new Set([...(provided[role] || []), agent])];
    }
  }
  const members = (ref) => provided[ref] || (agents[ref] ? [ref] : []);
  const refs = (text) => [...text.matchAll(/\$\{qory:agents\/([a-z-]+)\}/g)]
    .flatMap((match) => members(match[1]));
  const readsLine = (name) => agents[name].includes(LINE) || [...agents[name]
    .matchAll(/\$\{qory:skills\/([a-z-]+)\}/g)].some(([, skill]) =>
    (skills[skill] || '').includes(LINE) && !skills[skill].includes(GIVES));
  const section = (skill, heading) => skills[skill].split(` ## ${heading} `)[1].split(' ## ')[0];
  const questions = refs(section('running-a-workflow', 'Questions and replies'));
  // The agents that each item of "Questions and replies" starts, in the order of the items.
  const items = sources['running-a-workflow'].split('\n## Questions and replies\n')[1]
    .split('\n## ')[0].split(/^- /m).slice(1).map((item) => refs(item));
  const points = refs(section('running-a-workflow', 'Points'));
  // The agents that a start names: a reference, an agent or a role in code, or a placeholder
  // that a sentence of the skill sets, such as "`<writer>` is ${qory:agents/spec-writer} ...".
  const targets = (text, start) => {
    const named = /^\$\{qory:agents\/([a-z-]+)\}$/.exec(start);
    if (named) return members(named[1]);
    const code = start.slice(1, -1);
    if (!code.startsWith('<')) return members(code);
    return [...text.matchAll(new RegExp(`[^.]*\`${code}\` (?:is|are) [^.]*\\.`, 'g'))]
      .flatMap((match) => refs(match[0]));
  };
  const exempt = [];
  const seen = [];
  for (const [name, text] of Object.entries(skills)) {
    if (text.includes('the line "Working folder: only with a target"')) exempt.push(name);
    if (core.has(name) || exempt.includes(name)) continue;
    const starts = [...text.matchAll(/\bstart (\$\{qory:agents\/[a-z-]+\}|`[^`\s]+`)([^.]*)/gi)]
      .map(([, start, rest]) => ({ start, rest, agents: targets(text, start) }));
    const started = refs(text).concat(starts.flatMap((one) => one.agents),
      text.includes('"Questions and replies"') ? questions : [],
      /"Findings"|finding left|`answer`/.test(text) ? points : []);
    const need = [...new Set(started)].filter(readsLine);
    if (need.length === 0) continue;
    const sentence = new RegExp(`${GIVES}(.+?)(?:, whatever its reason: the checkout is the ` +
      'target also of a run whose input file has no `target`)?\\.').exec(text);
    assert.ok(sentence, `${name}: no sentence that gives the line ${LINE}`);
    const listed = sentence[1].split(/, | and /);
    // An agent's full names are its name or a role of it, in code or as "the <words>". A short
    // name, such as "the planner" for shape-planner, counts only when it fits one agent that
    // needs the line.
    const ids = (agent) => [agent,
      ...Object.keys(provided).filter((ref) => members(ref).includes(agent))];
    const full = (agent) => ids(agent).flatMap((id) => [`\`${id}\``,
      `the ${id.replace(/-/g, ' ')}`]);
    const short = (agent) => ids(agent).flatMap((id) => id.split('-').slice(1)
      .map((_, at, words) => `the ${words.slice(at).join(' ')}`));
    for (const agent of need) {
      assert.ok(listed.includes('every agent') || listed.some((one) =>
        full(agent).includes(one) || (short(agent).includes(one) &&
        need.filter((other) => short(other).includes(one) || full(other).includes(one))
          .length === 1)), `${name}: give ${agent} the line ${LINE} at each start`);
      seen.push(`${name} ${agent}`);
    }
    for (const { start, agents: started } of starts) {
      if (!started.some((agent) => need.includes(agent))) continue;
      seen.push(`${name} ${start}`);
    }
    // Each item of "Questions and replies" that the skill does and that starts such an agent.
    const doItems = /Do the ([a-z ]+) of "Questions and replies"([^.]*)/g;
    for (const [, which] of text.matchAll(doItems)) {
      const done = which === 'first item' ? items.slice(0, 1)
        : which === 'other items' ? items.slice(1) : items;
      if (!done.flat().some((agent) => need.includes(agent))) continue;
      seen.push(`${name} ${which}`);
    }
  }
  // A skill is left out only when it gives the line "Destinations:" in place of the checkout.
  assert.ok(exempt.length > 0);
  for (const name of exempt) {
    assert.ok(skills[name].includes('the line "Destinations:'),
      `${name}: give the line "Destinations:", or give ${LINE}`);
  }
  for (const pair of ['workflow-draw-mockups designer',
    'workflow-write-requirements questions-reviewer',
    'workflow-write-specification questions-writer', 'scripting-demos check-reviewer',
    'workflow-implement-plan `<agent>`', 'workflow-analyze-feedback `<writer>`',
    'running-a-software-workflow `questions-writer`', 'workflow-write-requirements other items',
    'workflow-write-specification shape-planner', 'workflow-write-specification code-explorer',
    'workflow-write-specification proposal-writer', 'workflow-write-specification other items']) {
    assert.ok(seen.includes(pair), pair);
  }
  const read = (file) => flat(fs.readFileSync(path.join(MODULES, file), 'utf8'));
  // The agents and skills that write or check "Today:" or load exploring-code follow the line.
  const sf = 'software-factory';
  assert.ok(read(`${sf}/skills/writing-decisions/SKILL.md`).includes('When the input file has ' +
    'no `target` and you got no line "Working folder: read", "Today:" is "The ticket has no ' +
    'target." When the input file has `target` or you got that line, "Today:" comes from the ' +
    'files of the working folder'));
  assert.ok(read(`${sf}/skills/checking-decisions/SKILL.md`).includes('"The ticket has no ' +
    'target." is true only when the input file has no `target` and you got no line "Working ' +
    'folder: read". "The run has no files of the target." is true only when the input file ' +
    'has `target` or you got that line'));
  assert.ok(read(`${sf}/agents/spec-writer.md`).includes('only when the spec needs the ' +
    'target\'s files, and the input file has `target` or you got the line "Working folder: ' +
    'read": the search forms.'));
});

// The first line of each error of qory destination clone, as cmd/destination.go of qory
// writes it, with sample values.
const CLONE_ERRORS = [
  "Use an id from destinations in the run's inputs: tg_8k2m4n6p8q0r2s4t is not one of them.",
  'Clone at most 100 destinations in one session: this call would make clone 101.',
  'Clone only a destination with an address: tg_8k2m4n6p8q0r2s4t has none, so it has no ' +
    'repository.',
  "Run qory destination clone inside a run's session: QORY_RUN_API is not set.",
  "Run qory destination clone inside a run's session: QORY_HARNESS_HOME is not set.",
  'Run qory destination clone only in a run whose inputs list destinations.',
  'Clone only a repository: the address of tg_8k2m4n6p8q0r2s4t is not a repository path.',
  'Check the connection of tg_8k2m4n6p8q0r2s4t in Qory Apiary: the host returned 403 to the ' +
    'clone.',
  ...['its folder is in use', 'git did not start', 'the proxy returned 502',
    'the host returned 500', 'git was stopped', 'git exited with 128'].map((cause) =>
    `Run qory destination clone again: the clone of tg_8k2m4n6p8q0r2s4t failed: ${cause}.`),
  'Report this run to the instance admin of Qory Apiary: inputs.json has malformed ' +
    'destinations.',
  'Check /tmp/qory-destinations, then run qory destination clone again.',
];

// The report of the code explorer's first start in Explore, which lists one destination.
const PICKED = 'What you searched:\n- nothing: the question lists the destinations\n\n' +
  'Destinations:\n- tg_8k2m4n6p8q0r2s4t\n\ndone\n';

test('end: a copy that fails twice ends Explore with escalate and the line of the copy', () => {
  const workflow = fs.readFileSync(path.join(MODULES,
    'software-factory/skills/workflow-analyze-request/SKILL.md'), 'utf8').replace(/\s+/g, ' ');
  const sample = new RegExp('fails twice in a row, .*?, without that mark and otherwise ' +
    'unchanged, such as "([^"]+)"').exec(workflow);
  assert.ok(sample, 'the Explore skill lists no line for a copy that fails twice');
  assert.ok(CLONE_ERRORS.includes(sample[1]), sample[1]);
  const root = fixture();
  started(root, {});
  passes(reportIn(root, 'code-explorer', 'code-explorer-1.md', PICKED));
  const points = path.join(root, 'points.json');
  // Each line of the copy passes as written as the text of the first point, also the one
  // that names a file.
  for (const text of CLONE_ERRORS) {
    write(root, 'points.json', [{ text, action: 'run_again' }]);
    passes(check(root, 'points', points));
  }
  older(root);
  const { args, env } = stub();
  const ended = end(root, env);
  passes(ended);
  assert.ok(ended.lines.at(-1).startsWith('Checked points.json: the run ended with it, and ' +
    'qory run verdict escalate exited with 0'), ended.out);
  assert.deepEqual(verdicts(args), [`run verdict escalate --points ${points}`]);
  assert.deepEqual(JSON.parse(fs.readFileSync(points, 'utf8')),
    [{ text: CLONE_ERRORS.at(-1), action: 'run_again' }]);
});

test('end: with no points.json, as after a copy that works on its second call, no verdict', () => {
  // A session whose second copy worked goes on and writes no points.json, so end runs no
  // verdict. The test runs no copy: qory is not installed here.
  const root = fixture();
  started(root, {});
  passes(reportIn(root, 'code-explorer', 'code-explorer-1.md', PICKED));
  const { args, env } = stub();
  passes(end(root, env));
  assert.equal(fs.existsSync(path.join(root, 'points.json')), false);
  assert.deepEqual(verdicts(args), []);
});

// refusalLines returns the first line of each refusal of the destinations verb, one call per
// kind of finding, with an inputs.json of two destinations, or of one with no address.
function refusalLines() {
  const inputs = destinationsInputs(2);
  const many = Array.from({ length: 101 }, (_, n) => destinationId(n % 2));
  const bare = inputsFile(JSON.stringify({ destinations: [{ id: destinationId(0),
    target: { collection: 'place-0' } }] }));
  return [[inputs, 'tg_8k2m4n6p8q0r2s4t'], [inputs, destinationId(0), destinationId(0)],
    [inputs, 'tg_IIII'], [inputs, ...many], [bare, destinationId(0)]].map(([file, ...ids]) => {
    const result = call({ cwd: tmp }, ['destinations', '--inputs', file, ...ids]);
    assert.equal(result.status, 0, result.out);
    assert.match(result.lines.at(-1), /; [1-9][0-9]* findings?\.$/, result.out);
    return result.stdout.split('\n')[0];
  });
}

test('end: ids refused twice end Explore with escalate and the first line of the refusal', () => {
  const workflow = fs.readFileSync(path.join(MODULES,
    'software-factory/skills/workflow-analyze-request/SKILL.md'), 'utf8').replace(/\s+/g, ' ');
  assert.doesNotMatch(workflow, /could not name the destinations/);
  const sample = new RegExp('second start for the destinations, .*?: the first line that ' +
    'the second call printed, unchanged, such as "([^"]+)"').exec(workflow);
  assert.ok(sample, 'the Explore skill lists no line for ids refused twice');
  const lines = refusalLines();
  assert.equal(lines[0], sample[1]);
  const root = fixture();
  started(root, {});
  passes(reportIn(root, 'code-explorer', 'code-explorer-1.md', PICKED));
  const points = path.join(root, 'points.json');
  // The first line of each kind of refusal passes as the text of the first point.
  for (const text of lines) {
    write(root, 'points.json', [{ text, action: 'run_again' }]);
    passes(check(root, 'points', points));
  }
  write(root, 'points.json', [{ text: lines[0], action: 'run_again' }]);
  older(root);
  const { args, env } = stub();
  const ended = end(root, env);
  passes(ended);
  assert.deepEqual(verdicts(args), [`run verdict escalate --points ${points}`]);
  assert.deepEqual(JSON.parse(fs.readFileSync(points, 'utf8')),
    [{ text: lines[0], action: 'run_again' }]);
});

test('destinations: one refusal, then a list that passes; end runs no verdict', () => {
  const inputs = destinationsInputs(2);
  // A refusal is an answer: exit 0, and the line on stderr counts the findings.
  const first = call({ cwd: tmp }, ['destinations', '--inputs', inputs, 'tg_8k2m4n6p8q0r2s4t']);
  assert.equal(first.status, 0, first.out);
  assert.equal(first.lines.at(-1), 'Checked 1 id against destinations in the inputs; 1 finding.');
  const second = call({ cwd: tmp }, ['destinations', '--inputs', inputs, destinationId(1)]);
  passes(second);
  assert.equal(second.stdout, `${destinationId(1)}\n`);
  // The session went on to the copy and wrote no points.json: end runs no verdict.
  const root = fixture();
  started(root, {});
  passes(reportIn(root, 'code-explorer', 'code-explorer-1.md', PICKED));
  const { args, env } = stub();
  passes(end(root, env));
  assert.equal(fs.existsSync(path.join(root, 'points.json')), false);
  assert.deepEqual(verdicts(args), []);
});

test('the questions agents search the copied folders of destinations, also with no target', () => {
  const core = path.join(MODULES, 'core');
  const read = (file) => fs.readFileSync(path.join(core, file), 'utf8').replace(/\s+/g, ' ');
  const has = (text, ...phrases) => phrases.forEach((one) => assert.ok(text.includes(one), one));
  has(read('skills/checking-questions/SKILL.md'), 'the working folder when the input file has ' +
    '`target` or you got the line "Working folder: read", and the folder of each line "Also ' +
    'search: <folder>" that you got, also when the input file has no `target`',
    'with `path: "<folder>"` for each such line',
    "`grep -r --exclude-dir=.git --exclude='.env*' -- <quoted word> '<folder>'`");
  for (const agent of ['questions-writer', 'questions-reviewer']) {
    has(read(`agents/${agent}.md`), 'any lines "Also search: <folder>"');
  }
  const work = read('skills/reading-the-work/SKILL.md');
  assert.doesNotMatch(work, /All you can read of the target is the working folder/);
  has(work, 'each destination of `destinations` only in its copied folder');
  has(fs.readFileSync(path.join(MODULES, 'software-factory/skills/workflow-analyze-request/' +
    'SKILL.md'), 'utf8').replace(/\s+/g, ' '), 'Give the questions writer and the questions ' +
    'reviewer the same lines, and one line "Also search: <folder>" for each folder');
});

// The parts of the proposal of the testdata.
const PARTS = ['Support hours', 'Saved reply for delayed orders',
  'Customers who got the old hours', 'Start date'];

const TWO_TARGETS = [
  { id: destinationId(0), why: 'The saved replies keep the text of the delayed-order reply.' },
  { id: destinationId(1), why: 'The mail tool sends the corrected reply to customers.' },
];

// targeted returns a fixture of Explore whose proposal opens each part with its destination,
// the first two parts destination 0 and the others destination 1, and whose targets.json has
// targets.
function targeted(targets = TWO_TARGETS) {
  const root = fixture();
  let text = fs.readFileSync(path.join(root, 'proposal.md'), 'utf8');
  PARTS.forEach((title, at) => {
    const line = `Destination: \`${destinationId(at < 2 ? 0 : 1)}\``;
    assert.ok(text.includes(`### ${title}\n\n`), title);
    text = text.replace(`### ${title}\n\n`, `### ${title}\n\n${line}\n\n`);
  });
  write(root, 'proposal.md', text);
  write(root, 'targets.json', { targets });
  return root;
}

// checkTargets runs check proposal on the files of root and its targets.json, with --inputs
// when inputs is given.
function checkTargets(root, inputs, files = [...FILES.proposal, 'targets.json']) {
  return call({ cwd: tmp, artifacts: [root] }, ['check', 'proposal',
    ...(inputs ? ['--inputs', inputs] : []), ...files.map((f) => path.join(root, f))]);
}

test('proposal: each part opens with its destination, and targets.json lists them', () => {
  const inputs = destinationsInputs(2);
  passes(checkTargets(targeted(), inputs));
  passes(call({ cwd: tmp, artifacts: [] }, ['push', 'proposal', '--inputs', inputs,
    ...[...FILES.proposal, 'targets.json'].map((f) => path.join(targeted(), f))]));
  // With no destinations in the inputs, targets.json is checked for its form alone.
  passes(checkTargets(targeted([{ id: destinationId(9), why: 'A place.' }, ...TWO_TARGETS])));
  // With destinations, the proposal needs targets.json.
  fails(checkTargets(fixture(), inputs, FILES.proposal),
    /^Add targets\.json to the proposal: the run has destinations\. /);
  passes(checkTargets(fixture(), null, FILES.proposal));
});

test('Explore names targets.json in its commands only when the writer wrote it', () => {
  const module = path.join(MODULES, 'software-factory');
  const read = (file) => fs.readFileSync(path.join(module, file), 'utf8').replace(/\s+/g, ' ');
  const workflow = read('skills/workflow-analyze-request/SKILL.md');
  // A run with no destinations has no targets.json, and a path that does not exist exits 3.
  assert.equal(checkTargets(fixture(), null).status, 3);
  const commands = workflow.split('<folder>/targets.json <folder>/<wireframe>').length - 1;
  const leaveOut = workflow.split('Leave out `<folder>/targets.json` when the proposal ' +
    "writer's newest report does not list it").length - 1;
  assert.equal(commands, 2);
  assert.equal(leaveOut, commands);
  assert.ok(workflow.includes('any wireframe and, when the input file has `destinations`, ' +
    '`targets.json`'));
  assert.ok(read('agents/proposal-writer.md').includes('When the input file has ' +
    '`destinations`, write `targets.json`'));
  assert.ok(read('agents/proposal-reviewer.md').includes('`sources.json`, any `targets.json`'));
});

test('proposal: targets.json refuses an unlisted id, 21 targets, a repeat and a bad why', () => {
  const inputs = destinationsInputs(21);
  const why = 'The place keeps the reply.';
  exactly(checkTargets(targeted([...TWO_TARGETS, { id: destinationId(30), why }]), inputs),
    `Name only destinations of the inputs in targets.json: ${destinationId(30)} is none of ` +
    'them.');
  const many = Array.from({ length: 21 }, (_, n) => ({ id: destinationId(n), why }));
  exactly(checkTargets(targeted(many), inputs), 'Give targets.json 1 to 20 targets: it has 21.');
  exactly(checkTargets(targeted([...TWO_TARGETS, TWO_TARGETS[0]]), inputs),
    `List each destination once in targets.json: ${destinationId(0)} is there more than once.`);
  exactly(checkTargets(targeted([TWO_TARGETS[0], { id: destinationId(1), why: '' }]), inputs),
    'Write why target 2 of targets.json matters, in 1 to 500 characters.');
  exactly(checkTargets(targeted([TWO_TARGETS[0], { id: destinationId(1),
    why: 'a'.repeat(501) }]), inputs),
  'Cut the why of target 2 in targets.json to 500 characters: it has 501.');
  passes(checkTargets(targeted([TWO_TARGETS[0], { id: destinationId(1), why: 'a'.repeat(500) }]),
    inputs));
});

test('proposal: an empty destinations list is none, and a tg_ container must be listed', () => {
  const none = inputsFile(JSON.stringify({ destinations: [], qory: { harness_extensions: {} } }));
  passes(checkTargets(fixture(), none, FILES.proposal));
  const root = targeted();
  write(root, 'sources.json', { sources: [{ kind: 'file', ref: 'replies/delayed.md',
    container: destinationId(7), why: 'Contains the text of the reply.' }] });
  write(root, 'proposal.md', fs.readFileSync(path.join(root, 'proposal.md'), 'utf8')
    .replace('No public page and no file.', `- ${destinationId(7)}: replies/delayed.md`));
  exactly(checkTargets(root, destinationsInputs(2)), 'Write an id of destinations in the ' +
    `inputs as the container of source 1 in sources.json.\n  The container ` +
    `"${destinationId(7)}" is none of them.`);
  // With no inputs, a container is not checked against a list.
  passes(checkTargets(root));
  // The inputs of a dispatched run, with the snapshot path, stop a tg_ container with an empty
  // list and with no destinations at all; the destinations of targets.json are then none either.
  const dispatched = (more) => inputsFile(JSON.stringify({ ...more, qory: { run_id: 'run-1',
    harness_extensions: {}, start_commits: [], start_artifacts: path.join(tmp, 'snapshot') } }));
  for (const inputs of [dispatched({ destinations: [] }), dispatched({})]) {
    const got = checkTargets(root, inputs);
    fails(got, /^Write an id of destinations in the inputs as the container of source 1 in /);
    assert.ok(got.out.includes(`The container "${destinationId(7)}" is none of them.`), got.out);
  }
  // A person's run, whose qory.start_artifacts is "", has no destinations: it stops none.
  passes(checkTargets(root, inputsFile(JSON.stringify({ qory: { run_id: 'run-1',
    harness_extensions: {}, start_commits: [], start_artifacts: '' } }))));
});

test('machine paths: the core pattern finds the folder of the copied destinations', () => {
  const { machinePattern, machinePaths } = require(path.join(MODULES,
    'core/skills/running-a-workflow/lib/markdown.cjs'));
  // No core type checks paths through documents.cjs, so the core function runs here on a
  // record of findings, with no skip.
  const found = [];
  const run = { context: { machine: machinePattern('/home/sam') }, find: (one) => found.push(one) };
  machinePaths(run, 'questions.json', 'See /tmp/qory-destinations/host.example.com/a/b.md.');
  machinePaths(run, 'questions.json', 'See /private/tmp/qory-destinations first.');
  machinePaths(run, 'questions.json', 'See /tmp/qory-destinations-old/a.md and /tmp/other.');
  assert.deepEqual(found.map((one) => one.split('\n')[0]), [
    'Remove the path of the machine the run is on from questions.json.',
    'Remove the path of the machine the run is on from questions.json.']);
});

test('proposal: no file ref or text has the folder of the copied destinations', () => {
  const root = targeted();
  write(root, 'sources.json', { sources: [{ kind: 'file',
    ref: '/tmp/qory-destinations/host.example.com/example-org/place-0/a.md', why: 'A.' }] });
  write(root, 'proposal.md', fs.readFileSync(path.join(root, 'proposal.md'), 'utf8')
    .replace('No public page and no file.',
      '- /tmp/qory-destinations/host.example.com/example-org/place-0/a.md'));
  const result = checkTargets(root, destinationsInputs(2));
  assert.ok(result.findings.includes('Remove /tmp/qory-destinations from ref of source 1 of ' +
    "sources.json. In ref of source 1 of sources.json, write the destination's id, a colon " +
    'and the path.'), result.out);
  fails(result, /^Remove \/tmp\/qory-destinations from proposal\.md\./);
  assert.ok(!result.out.includes('Remove the path of the machine'), result.out);
  // A destination's file is its id, a colon and the path, as for a further repository.
  const named = targeted();
  write(named, 'sources.json', { sources: [{ kind: 'file', ref: 'replies/delayed.md',
    container: destinationId(0), why: 'Contains the text of the reply.' }] });
  write(named, 'proposal.md', fs.readFileSync(path.join(named, 'proposal.md'), 'utf8')
    .replace('No public page and no file.', `- ${destinationId(0)}: replies/delayed.md`));
  passes(checkTargets(named, destinationsInputs(2)));
});

test('spec: a point "Mockup screen:" has exactly one screen id and no other word', () => {
  const point = (text) => fixture(['spec.md', '- Mockup screen: `delayed-order-reply`.', text]);
  // The id may have backticks and a full stop after it, as the pack script reads it.
  for (const text of ['- Mockup screen: `delayed-order-reply`', '- Mockup screen: delayed-order-reply.',
    '- Mockup screen:delayed-order-reply', `- Mockup screen: \`${'a'.repeat(32)}\`.`,
    '- Mockup screen: `delayed-order-reply`.  ']) {
    passes(push(point(text), 'spec'));
  }
  // Words after the id, two ids, no id, a name that is no id and an id of 33 characters.
  const listed = push(point('- Mockup screen: `delayed-order-reply`, the list.'), 'spec');
  assert.equal(listed.status, 1, listed.out);
  // Each part with the point has the finding.
  assert.deepEqual(listed.lines.slice(0, 3), ['Write one screen id after "Mockup screen:" in the ' +
    'part "Saved reply for delayed orders".',
  '  The point of spec.md is "Mockup screen: `delayed-order-reply`, the list.".',
  '  Write it as "Mockup screen: `<screen id>`.", with an id of at most 32 lower-case letters, ' +
    'digits and hyphens, and no other word.']);
  for (const text of ['- Mockup screen: `delayed-order-reply` `orders`',
    '- Mockup screen: delayed-order-reply orders', '- Mockup screen:', '- Mockup screen: ``.',
    '- Mockup screen: Delayed order reply', '- Mockup screen: `delayed-order-reply.',
    '- Mockup screen: Orders', '- Mockup screen: -orders',
    `- Mockup screen: ${'a'.repeat(33)}`]) {
    fails(push(point(text), 'spec'), /^Write one screen id after "Mockup screen:" in the part "Saved reply for delayed orders"\. /);
  }
  // The first line has at most 100 characters with a title of 32 characters or more.
  const long = fixture(['spec.md', '### Saved reply for delayed orders',
    `### ${'Saved reply for delayed orders '.repeat(2).trim()}`],
  ['spec.md', '- Mockup screen: `delayed-order-reply`.', '- Mockup screen: two ids']);
  const [first] = push(long, 'spec').lines;
  assert.match(first, /^Write one screen id after "Mockup screen:" in the part "Saved reply.+"\.$/);
  assert.ok(first.length <= 100, first);
  // A point outside a part is read too, as the pack reads it, and one in a code block is not.
  const outside = fixture(['spec.md', '## Changes\n', '- Mockup screen: none yet\n\n## Changes\n']);
  assert.deepEqual(push(outside, 'spec').lines.slice(0, 2), ['Write one screen id after ' +
    '"Mockup screen:" in spec.md.', '  The point of spec.md is "Mockup screen: none yet".']);
  passes(push(fixture(['spec.md', '## Changes\n',
    '```\n- Mockup screen: none yet\n```\n\n## Changes\n']), 'spec'));
});

test('spec: no image, also inside code; a wireframe drawn in text stays with the reviewer', () => {
  const part = (text) => fixture(['spec.md', '## Not in this work item',
    `${text}\n\n## Not in this work item`]);
  // one asserts the finding as the only one.
  const one = (result, pattern) => {
    fails(result, pattern);
    assert.equal(result.findings.length, 2, result.out);
  };
  one(push(part('<img src="https://docs.example.com/reply.png">'), 'spec'),
    /^Remove `!\[` and `<img` from spec\.md, also inside code\. Line \d+ is "<img src=/);
  one(push(part('`![Reply](reply.png)`'), 'spec'), /^Remove `!\[` and `<img` from spec\.md, also inside code\. /);
  passes(push(part('```text\n+--------+\n| Hours  |\n+--------+\n```'), 'spec'));
});

test('criteria: only the members summary and criteria, as the schema has them', () => {
  fails(push(fixture(editCriteria((data) => { data.background = 'More.'; })),
    'acceptance-criteria'), /^Remove the member "background" from acceptance-criteria\.json\. /);
  fails(push(fixture(editCriteria((data) => { data.criteria = []; })), 'acceptance-criteria'),
    /^Give \/criteria of acceptance-criteria\.json at least 1 entry\. It has 0\.$/);
  fails(push(fixture(editCriteria((data) => { delete data.summary; })), 'acceptance-criteria'),
    /^Add the member summary to acceptance-criteria\.json\.$/);
  const root = fixture();
  fs.appendFileSync(path.join(root, CRITERIA), '\nOne more line.\n');
  const after = push(root, 'acceptance-criteria');
  // Text after the JSON is no JSON: the push reads no input.
  assert.equal(after.status, 3, after.out);
  assert.equal(after.lines[0], 'Write acceptance-criteria.json as valid JSON.');
});

test('scenarios: a Shows: line', () => {
  fails(push(fixture(['demo-scenarios.md', /^Shows: ac-3\n/m, '']), 'demo-scenarios'),
    /^Put one line "Shows: <ac-N>, \.\.\." right after the table of scenario-2/);
});

test('scenarios: with a mockup, each step\'s Screen is a screen id of its newest version', () => {
  // mockup writes version number of the mockup with a screens.json of the screen ids.
  const mockup = (root, number, ids) => version(root, 'mockup', number, 'screens.json', {
    start: ids[0],
    screens: ids.map((id) => ({ id, title: id, file: `${id}.html`, criteria: [], links: [] })),
  });
  const root = fixture();
  mockup(root, 1, ['delayed-order-reply', 'reply-list']);
  const result = push(root, 'demo-scenarios');
  passes(result);
  assert.match(result.lines.at(-1), /mockup screens/);
  // The newest version counts, and the backticks of a cell are no part of its id.
  mockup(root, 2, ['reply-list']);
  exactly(push(root, 'demo-scenarios'), [1, 2].map((step) => 'Set the Screen of step ' +
    `${step} of scenario-1 to a screen id of the mockup.\n  The Screen is ` +
    '"delayed-order-reply". Version 2 of the mockup has the screens reply-list.').join('\n') +
    '\nSet the Screen of step 1 of scenario-2 to a screen id of the mockup.\n  The Screen is ' +
    '"delayed-order-reply". Version 2 of the mockup has the screens reply-list.');
  // With no mockup, as at the push, which reads only acceptance-criteria, a Screen is a name.
  const named = fixture(['demo-scenarios.md', '`delayed-order-reply`', 'The saved reply']);
  passes(push(named, 'demo-scenarios'));
  mockup(named, 1, ['delayed-order-reply']);
  fails(push(named, 'demo-scenarios'), /^Set the Screen of step 1 of scenario-1 to a screen id of the mockup\. The Screen is "The saved reply"\./);
});

test('scenarios: a check of the stored newest version finds a Screen the mockup dropped', () => {
  // As Shape checks it: the newest version itself, each of its scenarios kept.
  const root = fixture();
  const stored = path.join(root, 'demo-scenarios', 'main', 'v1', 'demo-scenarios.md');
  version(root, 'demo-scenarios', 1, 'demo-scenarios.md',
    fs.readFileSync(path.join(root, 'demo-scenarios.md'), 'utf8'));
  version(root, 'mockup', 1, 'screens.json', { start: 'reply-list', screens: [{ id: 'reply-list',
    title: 'Replies', file: 'reply-list.html', criteria: [], links: [] }] });
  fails(check(root, 'demo-scenarios', stored), /^Set the Screen of step 1 of scenario-2 to a screen id of the mockup\. The Screen is "delayed-order-reply"\. Version 1 of the mockup has the screens reply-list\.$/);
  version(root, 'mockup', 2, 'screens.json', { start: 'delayed-order-reply', screens: [{
    id: 'delayed-order-reply', title: 'Reply', file: 'delayed-order-reply.html', criteria: [],
    links: [] }] });
  passes(check(root, 'demo-scenarios', stored));
});

test('scenarios: each scenario has Evidence: film or Evidence: pictures', () => {
  passes(push(fixture(), 'demo-scenarios'));
  passes(push(fixture(['demo-scenarios.md', 'Evidence: pictures', 'Evidence: film']), 'demo-scenarios'));
  passes(push(fixture(['demo-scenarios.md', /Evidence: pictures(?![\s\S]*Evidence)/, 'Evidence: film']), 'demo-scenarios'));
  fails(push(fixture(['demo-scenarios.md', /\n\nEvidence: pictures\n$/, '\n']), 'demo-scenarios'),
    /^Add an Evidence line after the Shows: line of scenario-2, with a blank line between\. The Evidence line is "Evidence: film" or "Evidence: pictures"\. scenario-2 has no Evidence line\.$/);
  fails(push(fixture(['demo-scenarios.md', /Evidence: pictures\n$/, 'Evidence: video\n']), 'demo-scenarios'),
    /^Set the Evidence line of scenario-2 to "Evidence: film" or "Evidence: pictures"\. The Evidence line is "Evidence: video"\.$/);
  fails(push(fixture(['demo-scenarios.md', /Evidence: pictures\n$/, 'Evidence: Film\n']), 'demo-scenarios'),
    /^Set the Evidence line of scenario-2 to .*\. The Evidence line is "Evidence: Film"\.$/);
  fails(push(fixture(['demo-scenarios.md', /Evidence: pictures\n$/, 'Evidence:\n']), 'demo-scenarios'),
    /^Set the Evidence line of scenario-2 to .*\. The Evidence line is "Evidence:"\.$/);
  fails(push(fixture(['demo-scenarios.md', /Evidence: pictures\n$/, 'Proof: pictures\n']), 'demo-scenarios'),
    /^Add an Evidence line after the Shows: line of scenario-2, with a blank line between\./);
  passes(push(fixture(['demo-scenarios.md', /Evidence: pictures\n$/,
    'Evidence: pictures\n\nOne more line.\n']), 'demo-scenarios'));
});

test('scenarios: a long scenario id is shortened on line 1 and whole on a later line', () => {
  const id = `scenario-${'7'.repeat(30)}`;
  const result = push(fixture(['demo-scenarios.md', '### scenario-2:', `### ${id}:`],
    ['demo-scenarios.md', /Evidence: pictures\n$/, 'Evidence: video\n']), 'demo-scenarios');
  const at = result.lines.findIndex((line) => line.startsWith('Set the Evidence line of '));
  assert.ok(at >= 0, result.out);
  assert.equal(result.lines[at], 'Set the Evidence line of scenario-77...7777777777 to ' +
    '"Evidence: film" or "Evidence: pictures".');
  assert.deepEqual(result.lines.slice(at + 1, at + 3), ['  The Evidence line is "Evidence: video".',
    `  The whole id is ${id}.`]);
});

test('scenarios: with no Shows: line, the same round checks the Evidence line', () => {
  const neither = push(fixture(['demo-scenarios.md', /Shows: ac-3\n\nEvidence: pictures\n$/, '']), 'demo-scenarios');
  fails(neither, /^Put one line "Shows: <ac-N>, \.\.\." right after the table of scenario-2\.$/);
  fails(neither, /^Add an Evidence line after the Shows: line of scenario-2, with a blank line between\. The Evidence line is "Evidence: film" or "Evidence: pictures"\. scenario-2 has no Evidence line\.$/);
  const noShows = push(fixture(['demo-scenarios.md', /Shows: ac-3\n\n/, '']), 'demo-scenarios');
  fails(noShows, /^Put one line "Shows: <ac-N>, \.\.\." right after the table of scenario-2\.$/);
  assert.ok(!noShows.lines.some((line) => /Evidence/.test(line)), noShows.out);
});

test('scenarios: a Shows: line starts with no space, and an Evidence line may end in one', () => {
  fails(push(fixture(['demo-scenarios.md', 'Shows: ac-3', '    Shows: ac-3']), 'demo-scenarios'),
    /^Put one line "Shows: <ac-N>, \.\.\." right after the table of scenario-2\.$/);
  passes(push(fixture(['demo-scenarios.md', /Evidence: pictures\n$/, 'Evidence: pictures   \n']), 'demo-scenarios'));
});

test('scenarios: the Evidence check reads CRLF line ends and blank lines at the end', () => {
  passes(push(fixture(['demo-scenarios.md', /\n/g, '\r\n']), 'demo-scenarios'));
  fails(push(fixture(['demo-scenarios.md', /\n/g, '\r\n'], ['demo-scenarios.md', 'Evidence: pictures\r\n\r\n### scenario-2', 'Evidence: film\r\n\r\n### scenario-2'], ['demo-scenarios.md', /Evidence: pictures\r\n$/, 'Evidence: films\r\n']), 'demo-scenarios'),
    /^Set the Evidence line of scenario-2 to .*\. The Evidence line is "Evidence: films"\.$/);
  passes(push(fixture(['demo-scenarios.md', /Evidence: pictures\n$/, 'Evidence: pictures\n\n  \n\n']), 'demo-scenarios'));
});

test('scenarios: a removed scenario has no Evidence line', () => {
  const removed = fixture([CRITERIA, '"check": "Demo: Read the closed day"', '"check": "Tests"']);
  const text = fs.readFileSync(path.join(removed, 'demo-scenarios.md'), 'utf8');
  const second = text.indexOf('### scenario-2:');
  write(removed, 'demo-scenarios.md', `${text.slice(0, second)}### scenario-2: Read the closed day\n\nRemoved, because it ended.\n`);
  passes(push(removed, 'demo-scenarios'));
});

// NO_DEMO plans every criterion of the testdata as Tests, so that no scenario is left.
const NO_DEMO = [CRITERIA, /"check": "Demo: [^"]*"/g, '"check": "Tests"'];
const SCENARIOS = fs.readFileSync(path.join(TESTDATA, 'demo-scenarios.md'), 'utf8');

// withScenarios returns a fixture with the edits, where version 1 of demo-scenarios is the
// testdata's file.
function withScenarios(...edits) {
  const root = fixture(...edits);
  version(root, 'demo-scenarios', 1, 'demo-scenarios.md', SCENARIOS);
  return root;
}

// emptyVersion adds version number, 2 by default, of demo-scenarios to root with 0 bytes, and
// note as its note in index.json, or no note member when note is undefined. name is the
// artifact's name.
function emptyVersion(root, note, name = 'main', number = 2) {
  const dir = path.join(root, 'demo-scenarios', name, `v${number}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'demo-scenarios.md'), '');
  const file = path.join(root, 'index.json');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  const artifact = index.artifacts.find((one) => one.type === 'demo-scenarios');
  artifact.name = name;
  artifact.newest_version = number;
  const added = { ...artifact.versions[0], id: `av_demo${number}`, number, note,
    cancelled: false, files: [{ ...artifact.versions[0].files[0], size: 0 }] };
  if (note === undefined) delete added.note;
  artifact.versions.unshift(added);
  fs.writeFileSync(file, JSON.stringify(index));
}

test('scenarios: an empty file passes only with 0 bytes and with no criterion planned as a demo', () => {
  const empty = withScenarios(NO_DEMO);
  write(empty, 'demo-scenarios.md', '');
  const result = push(empty, 'demo-scenarios');
  passes(result);
  assert.equal(result.lines.at(-1),
    'Checked demo-scenarios (demo-scenarios.md): empty file, planned demos; 0 findings.');
  const planned = withScenarios();
  write(planned, 'demo-scenarios.md', '');
  fails(push(planned, 'demo-scenarios'),
    /^Add a scenario with the title that ac-3 plans as its demo\. The title is "Read the closed day"\./);
  for (const blankText of ['\n', ' \n\n', '\r\n', '﻿']) {
    write(empty, 'demo-scenarios.md', blankText);
    fails(push(empty, 'demo-scenarios'), /^Write demo-scenarios.md with 0 bytes when no scenario is left/);
  }
  write(empty, 'demo-scenarios.md', 'No scenario is left.\n');
  fails(push(empty, 'demo-scenarios'), /^Keep scenario-1 in demo-scenarios\.md/);
});

test('scenarios: an empty file with no version fails', () => {
  const root = fixture(NO_DEMO);
  write(root, 'demo-scenarios.md', '');
  fails(push(root, 'demo-scenarios'),
    /^Delete demo-scenarios.md and report "- none: no criterion is planned as a demo" under Files\. No version of demo-scenarios exists\./);
});

test('scenarios: an empty file after an empty newest version fails', () => {
  const root = withScenarios(NO_DEMO);
  emptyVersion(root, 'No demo scenario is left.\nscenario-1, "Read the new hours": removed.');
  write(root, 'demo-scenarios.md', '');
  fails(push(root, 'demo-scenarios'),
    /^Push no demo-scenarios.md, and report it under Files\. Report it as "- none: no scenario is left, and the newest version is empty"\. Version 2 is empty too\./);
});

test('scenarios: all removed after an empty newest version gets the finding to push nothing', () => {
  const root = withScenarios(NO_DEMO);
  emptyVersion(root, 'No demo scenario is left.\nscenario-1, "Read the new hours": removed.\n' +
    'scenario-2, "Read the closed day": removed.');
  const removed = SCENARIOS.replace(/(### scenario-\d+: [^\n]*\n)[\s\S]*?(?=\n### |$)/g,
    '$1\nRemoved, because the criteria are checked by tests.\n');
  write(root, 'demo-scenarios.md', removed);
  const result = push(root, 'demo-scenarios');
  fails(result, /^Push no demo-scenarios.md, and report it under Files\. Report it as "- none: no scenario is left, and the newest version is empty"\. Version 2 is empty too\./);
  assert.ok(!result.lines.some((line) => line.startsWith('Write demo-scenarios.md with 0 bytes')),
    result.out);
});

test('scenarios: an empty newest version whose note lists no id', () => {
  for (const note of [undefined, null, '']) {
    // With version 1 in the artifact folder, its ids stay removed.
    const kept = withScenarios();
    emptyVersion(kept, note);
    write(kept, 'demo-scenarios.md', SCENARIOS);
    fails(push(kept, 'demo-scenarios'),
      /^Keep scenario-1 removed in demo-scenarios.md\. Version 1 removed it/);
    // With no version that has scenarios, the push fails until the pull brings one.
    const lost = withScenarios();
    emptyVersion(lost, note);
    fs.rmSync(path.join(lost, 'demo-scenarios', 'main', 'v1'), { recursive: true });
    write(lost, 'demo-scenarios.md', SCENARIOS);
    fails(push(lost, 'demo-scenarios'),
      /^Run `qory artifact pull demo-scenarios --version 1`, then check again\. Version 2 is empty, and its note lists no scenario id\./);
  }
});

// cancelledVersion adds version number of demo-scenarios main to root with text, and marks it
// in index.json with `cancelled` set to true, as the run API marks a cancelled run's version.
function cancelledVersion(root, number, text) {
  version(root, 'demo-scenarios', number, 'demo-scenarios.md', text);
  const file = path.join(root, 'index.json');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  const artifact = index.artifacts.find((one) => one.type === 'demo-scenarios');
  artifact.newest_version = Math.max(artifact.newest_version, number);
  artifact.versions.unshift({ ...artifact.versions[0], id: `av_cancelled${number}`, number,
    note: null, cancelled: true });
  fs.writeFileSync(file, JSON.stringify(index));
}

test('scenarios: an empty newest version skips a cancelled version with scenarios', () => {
  // Version 2 of a cancelled run has scenario-3 and scenario-4; version 1 has scenario-1 and
  // scenario-2. The empty version 3, whose note lists no id, removes the ids of version 1.
  const root = withScenarios();
  cancelledVersion(root, 2, SCENARIOS.replace('### scenario-2:', '### scenario-4:')
    .replace('### scenario-1:', '### scenario-3:'));
  emptyVersion(root, undefined, 'main', 3);
  write(root, 'demo-scenarios.md', SCENARIOS);
  const result = push(root, 'demo-scenarios');
  fails(result, /^Keep scenario-1 removed in demo-scenarios.md\. Version 1 removed it/);
  assert.ok(!result.lines.some((line) => /scenario-[34]|version 2/.test(line)), result.out);
});

test('scenarios: an empty newest version with only cancelled versions below it', () => {
  const root = withScenarios();
  const file = path.join(root, 'index.json');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  index.artifacts.find((one) => one.type === 'demo-scenarios').versions[0].cancelled = true;
  fs.writeFileSync(file, JSON.stringify(index));
  emptyVersion(root, undefined);
  write(root, 'demo-scenarios.md', SCENARIOS);
  const result = push(root, 'demo-scenarios');
  fails(result,
    /^Pull the artifacts again, with the last version of demo-scenarios that has scenarios\. Version 2 is empty, and its note lists no scenario id\./);
  assert.ok(!result.lines.some((line) => line.startsWith('Keep scenario-')), result.out);
});

test('scenarios: an empty newest version with no index.json reads each older version', () => {
  // With no index.json, no note is read and no version is marked cancelled, so the ids of
  // version 1 are removed: scenario-2 too, which the note of version 2 does not list.
  const root = withScenarios();
  emptyVersion(root, 'scenario-1, "Read the new hours": removed.');
  fs.rmSync(path.join(root, 'index.json'));
  write(root, 'demo-scenarios.md', SCENARIOS);
  const result = push(root, 'demo-scenarios');
  fails(result, /^Keep scenario-1 removed in demo-scenarios.md\. Version 1 removed it/);
  fails(result, /^Keep scenario-2 removed in demo-scenarios.md\. Version 1 removed it/);
});

test('scenarios: the ids of an empty version are read from a note of one line', () => {
  const root = withScenarios();
  emptyVersion(root, 'No demo scenario is left, so this version of the demo scenarios is ' +
    'empty. If no acceptance criterion needs a demo, pick Approve. If one does, pick Request ' +
    'changes, choose the acceptance criteria under About, and quote that criterion in the ' +
    'note of Request changes. scenario-1, "Read the new hours": removed, because AC-1, "The ' +
    'reply lists the hours", is checked by tests. scenario-2, "Read the closed day": ' +
    'removed, because the rework removes AC-3, "Support is closed on 25 December".');
  fs.rmSync(path.join(root, 'demo-scenarios', 'main', 'v1'), { recursive: true });
  const text = SCENARIOS.replace(/### scenario-1:[\s\S]*?(?=### scenario-2:)/,
    '### scenario-1: Read the new hours\n\nRemoved, because it is checked by tests.\n\n');
  write(root, 'demo-scenarios.md', text);
  const result = push(root, 'demo-scenarios');
  fails(result, /^Keep scenario-2 removed in demo-scenarios.md\. Version 2 removed it/);
  assert.ok(!result.lines.some((line) => line.startsWith('Pull the artifacts again')), result.out);
});

test('scenarios: the note of an empty version is read for the name of its folder', () => {
  const root = fixture();
  const dir = path.join(root, 'demo-scenarios', 'other', 'v1');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'demo-scenarios.md'), SCENARIOS);
  emptyVersion(root, 'scenario-1, "Read the new hours": removed.\nscenario-2, "Read the ' +
    'closed day": removed.', 'other');
  fs.rmSync(dir, { recursive: true });
  write(root, 'demo-scenarios.md', SCENARIOS);
  fails(push(root, 'demo-scenarios'),
    /^Keep scenario-1 removed in demo-scenarios.md\. Version 2 removed it/);
});

test('scenarios: a rework that removes every scenario pushes the empty file', () => {
  const root = withScenarios(NO_DEMO);
  write(root, 'demo-scenarios.md', '');
  passes(push(root, 'demo-scenarios'));
  passes(check(root, 'demo-scenarios', path.join(root, 'demo-scenarios.md')));
  // A draft that drops scenario-2 with no Removed line still fails against version 1.
  write(root, 'demo-scenarios.md', SCENARIOS.slice(0, SCENARIOS.indexOf('### scenario-2:')));
  fails(push(root, 'demo-scenarios'), /^Keep scenario-2 in demo-scenarios.md/);
});

test('scenarios: a file whose scenarios are all removed fails when no demo is planned', () => {
  const root = withScenarios(NO_DEMO);
  const removed = SCENARIOS.replace(/(### scenario-\d+: [^\n]*\n)[\s\S]*?(?=\n### |$)/g,
    '$1\nRemoved, because the criteria are checked by tests.\n');
  write(root, 'demo-scenarios.md', removed);
  fails(push(root, 'demo-scenarios'),
    /^Write demo-scenarios.md with 0 bytes and report a version note: every scenario in it is removed\./);
});

test('scenarios: after an empty version, the ids in its note stay removed and are not reused', () => {
  const note = (ids) => ['No demo scenario is left, so this version of the demo scenarios is empty.',
    ...ids.map((id) => `${id}, "Read the hours": removed, because AC-1, "The reply lists the hours", is checked by tests.`)]
    .join(' ');
  const reused = withScenarios();
  emptyVersion(reused, note(['scenario-1', 'scenario-2']));
  write(reused, 'demo-scenarios.md', SCENARIOS);
  fails(push(reused, 'demo-scenarios'), /^Keep scenario-1 removed in demo-scenarios.md\. Version 2 removed it/);
  const renumbered = SCENARIOS.replace('### scenario-2:', '### scenario-4:')
    .replace('### scenario-1:', '### scenario-3:');
  const kept = renumbered.replace('### scenario-3:', '### scenario-1: Read the hours\n\n' +
    'Removed, because the criteria are checked by tests.\n\n### scenario-2: Read the day\n\n' +
    'Removed, because the criteria are checked by tests.\n\n### scenario-3:');
  write(reused, 'demo-scenarios.md', kept);
  passes(push(reused, 'demo-scenarios'));
  write(reused, 'demo-scenarios.md', renumbered);
  fails(push(reused, 'demo-scenarios'), /^Keep scenario-1 in demo-scenarios.md, marked removed/);
  const gap = withScenarios();
  emptyVersion(gap, note(['scenario-1', 'scenario-3']));
  write(gap, 'demo-scenarios.md', kept.replace('### scenario-4:', '### scenario-5:')
    .replace('### scenario-2: Read the day', '### scenario-3: Read the day')
    .replace(/### scenario-3:(?! Read the day)/, '### scenario-2:'));
  fails(push(gap, 'demo-scenarios'),
    /^Give the new scenario scenario-2 in demo-scenarios.md a number above 3\. The highest number of version 2 is 3\./);
});

// The record of the fixture has decision-1, whose last item is Cost. diagram(count, fence) is
// the edit that adds count Mermaid blocks of the fence after it, each after a blank line.
const COST = /^- Cost: .*$/m;
const BLOCK = (fence = '```', info = 'mermaid') =>
  `${fence}${info}\nflowchart LR\n  A[Reply] --> B[Hours]\n${fence}`;
const diagram = (count, fence, info) => ['decision-record.md', COST,
  (item) => `${item}${`\n\n${BLOCK(fence, info)}`.repeat(count)}`];
// decision returns decision number with its 6 items and, when diagram is true, a Mermaid block.
const decision = (number, withDiagram) => `\n\n### \`decision-${number}\`: where the hours go\n\n` +
  '- Decision: The hours stay in the reply.\n- Rests on: `ac-1`.\n- Today: The ticket has no ' +
  'target.\n- Why: One reply changes.\n- Question: `q6`.\n- Cost: Support edits the reply.' +
  `${withDiagram ? `\n\n${BLOCK()}` : ''}`;
// withDecisions is the edit that adds the decisions numbered from 2, each as decision() shows.
const withDecisions = (...flags) => ['decision-record.md', COST,
  (item) => item + flags.map((flag, at) => decision(at + 2, flag)).join('')];
const FENCE = /^Write the fence of the Mermaid block of decision-1 as ```mermaid at the line start\.$/;

test('decision record: every Mermaid block that Qory Apiary draws starts its line', () => {
  const body = 'flowchart LR\n  A --> B';
  const quoted = (mark, info = 'mermaid') => `> ${mark}${info}\n> ${body.replace('\n', '\n> ')}\n> ${mark}`;
  const listed = (indent, mark = '```') => `${indent}${mark}mermaid\n${indent}${body.replace('\n',
    `\n${indent}`)}\n${indent}${mark}`;
  // decision-1 and decision-2 have a block at column 0, and decision-3 ends with a third block.
  const third = (block) => ['decision-record.md', /\n*$/, `\n\n${block}\n`];
  const record = (block) => fixture(withDecisions(true, false), diagram(1), third(block));
  const forms = {
    'in a quote': quoted('```'),
    'in a quote, in tildes and upper case': quoted('~~~', 'Mermaid'),
    'in a nested quote': '> > ```mermaid\n> > flowchart LR\n> > ```',
    'in a list item': '- ```mermaid\n  flowchart LR\n  ```',
    'indented under a list item': listed('  '),
    'indented 4 spaces under a list item': listed('    '),
    'in a quote in a list item': '- > ```mermaid\n  > flowchart LR\n  > ```',
    'in a list item in a quote': '> - ```mermaid\n>   flowchart LR\n>   ```',
    'in a numbered list item': '1. ```mermaid\n   flowchart LR\n   ```',
    'with the first word in upper case': '```MERMAID\nflowchart LR\n```',
    'indented 3 spaces': listed('   '),
    'indented 3 spaces in tildes': listed('   ', '~~~'),
    'in tildes, with an "&" in the info string': '~~~ and & stuff\nflowchart LR\n~~~',
  };
  // Qory Apiary decodes an entity in the info string and draws the block when the first word is
  // mermaid, so an "&" in the info string counts, and so does a fence that is no Mermaid block.
  for (const info of ['&#109;ermaid', 'mer&#x6d;aid', '&#x6D;ermaid', 'mermaid&#32;x', 'mermaid&#x20;',
    'mermaid&#9;x', 'mermaid&Tab;x', 'mermaid&#10;x', 'mermaid&#13;x', 'c&x']) {
    forms[`with ${info} as the info string`] = `\`\`\`${info}\nflowchart LR\n\`\`\``;
    forms[`in a quote with ${info}`] = `> \`\`\`${info}\n> flowchart LR\n> \`\`\``;
  }
  passes(push(fixture(withDecisions(true, false), diagram(1)), 'decision-record'));
  // A fence with another first word is no Mermaid block. The text after the item list is a
  // finding of its own, so only the findings about a block are tested.
  const about = /^Write the fence of the Mermaid/;
  const found = (result) => result.findings.some((line) => about.test(line));
  // The info string of a backtick fence has no backtick: such a line is no fence.
  for (const block of ['```text\nflowchart LR\n```', '```mermaidx\nflowchart LR\n```',
    '> ```python\n> x = 1\n> ```', '```code``` & more text', '```code`` and R&D',
    '> ```x`` & y', '```mermaid x`\nflowchart LR\n```']) {
    assert.equal(found(push(record(block), 'decision-record')), false, block);
  }
  // A block in a quote or a list item skips the checks of a block, so each one alone in the
  // record has the fix for a fence that is not at the line start, and a record has none.
  const RECORD_FENCE = /^Write the fence of the Mermaid block of decision-record\.md as ```mermaid at the line start\.$/;
  for (const block of Object.values(forms)) {
    fails(push(fixture(third(block)), 'decision-record'), FENCE);
    const above = ['decision-record.md', '## Decisions\n', `## Decisions\n\n${block}\n`];
    fails(push(fixture(above), 'decision-record'), RECORD_FENCE);
  }
  // A block at the line start above the decisions gets every check of a block.
  const top = (text) => ['decision-record.md', '## Decisions\n', `## Decisions\n\n${text}\n`];
  passes(push(fixture(top('```mermaid\nflowchart LR\n  A --> B\n```')), 'decision-record'));
  fails(push(fixture(top('```mermaid\nsankey-beta\n```')), 'decision-record'),
    /^Start the Mermaid block of decision-record\.md with a type that Qory Apiary draws\./);
  // A block at the line start with url( is refused, whatever the entity in the info string.
  fails(push(fixture(third('```&#109;ermaid\nflowchart LR\n  A --> url(x)\n%%{init: {}}%%\n```')),
    'decision-record'), FENCE);
  // A refused form that Qory Apiary shows as text is not hidden in a quote: the fix comes first.
  fails(push(fixture(third('> ```mermaid\n> notadiagram\n> ```')), 'decision-record'), FENCE);
  // A fence at the line start gets every check, and one in another code block is refused too.
  passes(push(fixture(diagram(1)), 'decision-record'));
  fails(push(fixture(third('````text\n```mermaid\nflowchart LR\n```\n````')), 'decision-record'),
    FENCE);
});

test('decision record: an image is refused', () => {
  fails(push(fixture(['decision-record.md', '- Decision: The hours stay',
    '- Decision: ![Flow](flow.svg) The hours stay']), 'decision-record'),
    /^Remove `!\[` and `<img` from decision-record\.md, also inside code\. Line /);
});

test('decision record: a ~~~ fence is a Mermaid block, and an info string after mermaid is not', () => {
  passes(push(fixture(diagram(1, '~~~')), 'decision-record'));
  fails(push(fixture(diagram(1, '```', 'mermaid title')), 'decision-record'), FENCE);
});

test('decision record: an unclosed Mermaid block is refused, and leaves nothing unchecked', () => {
  const closing = /^Close the Mermaid block of decision-1 with a line of 3 backticks\.$/;
  const open = (tail) => ['decision-record.md', COST,
    (item) => `${item}\n\n\`\`\`mermaid\nflowchart LR\n  A --> B\n${tail}`];
  fails(push(fixture(open(many(2000))), 'decision-record'), closing);
  fails(push(fixture(open(`### \`decision-2\`: the old way\n\n- Removed, because it changed.`)),
    'decision-record'), closing);
  const tildes = (fence) => ['decision-record.md', COST,
    (item) => `${item}\n\n${fence}mermaid\nA --> B\n`];
  fails(push(fixture(tildes('~~~')), 'decision-record'),
    /^Close the Mermaid block of decision-1 with a line of 3 tildes\.$/);
  fails(push(fixture(tildes('~~~~~')), 'decision-record'),
    /^Close the Mermaid block of decision-1 with a line of 5 tildes\.$/);
  fails(push(fixture(tildes('````')), 'decision-record'),
    /^Close the Mermaid block of decision-1 with a line of 4 backticks\.$/);
});

test('decision record: how a closing fence ends a Mermaid block', () => {
  // block returns the edit that adds one Mermaid block with the given opening and closing
  // lines after the Cost item of decision-1, and crlf changes every line end of the file.
  const block = (open, close) => ['decision-record.md', COST,
    (item) => `${item}\n\n${open}\nflowchart LR\n  A --> B\n${close}`];
  const crlf = ['decision-record.md', /^[\s\S]*$/, (text) => text.replace(/\n/g, '\r\n')];
  const closing = /^Close the Mermaid block of decision-1 with a line of 3 backticks\.$/;
  const tildes = /^Close the Mermaid block of decision-1 with a line of 3 tildes\.$/;
  // A longer closing fence, and spaces or a tab after the closing fence, close the block.
  passes(push(fixture(block('```mermaid', '````')), 'decision-record'));
  passes(push(fixture(block('~~~mermaid', '~~~~~')), 'decision-record'));
  passes(push(fixture(block('```mermaid', '```  ')), 'decision-record'));
  passes(push(fixture(block('```mermaid', '```\t')), 'decision-record'));
  passes(push(fixture(block('~~~mermaid', '~~~ \t ')), 'decision-record'));
  // A shorter closing fence, and text after the closing fence, do not.
  fails(push(fixture(block('````mermaid', '```')), 'decision-record'),
    /^Close the Mermaid block of decision-1 with a line of 4 backticks\.$/);
  fails(push(fixture(block('```mermaid', '``` x')), 'decision-record'), closing);
  // CRLF line ends, with the block closed and unclosed.
  passes(push(fixture(block('```mermaid', '```'), crlf), 'decision-record'));
  passes(push(fixture(block('~~~mermaid', '~~~'), crlf), 'decision-record'));
  fails(push(fixture(block('```mermaid', 'A --> C'), crlf), 'decision-record'), closing);
  fails(push(fixture(block('~~~mermaid', 'A --> C'), crlf), 'decision-record'), tildes);
  // A line of backticks inside a tilde block is a line of the block, not its end.
  passes(push(fixture(block('~~~mermaid', '```\n  C --> D\n~~~')), 'decision-record'));
  fails(push(fixture(block('~~~mermaid', '```\n  C --> D')), 'decision-record'), tildes);
  // A line of tildes inside a backtick block is a line of the block, not its end.
  passes(push(fixture(block('```mermaid', '~~~\n  C --> D\n```')), 'decision-record'));
  fails(push(fixture(block('```mermaid', '~~~\n  C --> D')), 'decision-record'), closing);
});

// drawn returns the edit that adds one closed Mermaid block with the body text, after the Cost
// item of decision-1. open is its opening fence line.
const drawn = (body, open = '```mermaid') => ['decision-record.md', COST,
  (item) => {
    // The lines after an indented fence keep its indent, or the item that holds the fence ends.
    const indent = /^ */.exec(open)[0];
    const inside = body.split('\n').map((line) => indent + line).join('\n');
    return `${item}\n\n${open}\n${inside}\n${/^\s*[`~]+/.exec(open)[0]}`;
  }];

test('decision record: the fence is lower case mermaid at the line start, with no other word', () => {
  const body = 'flowchart LR\n  A --> B';
  passes(push(fixture(drawn(body)), 'decision-record'));
  passes(push(fixture(drawn(body, '~~~mermaid')), 'decision-record'));
  passes(push(fixture(drawn(body, '```mermaid  ')), 'decision-record'));
  passes(push(fixture(drawn(body, '````mermaid')), 'decision-record'));
  for (const open of ['```Mermaid', '```MERMAID', '~~~Mermaid', ' ```mermaid', '  ```mermaid',
    '   ```mermaid', ' ~~~mermaid', '```mermaid title', '~~~mermaid`x', '~~~mermaid x']) {
    fails(push(fixture(drawn(body, open)), 'decision-record'), FENCE);
  }
  // A refused block cannot hide words from the 450.
  fails(push(fixture(drawn(`flowchart LR\n  A[${many(2000)}] --> B`, '```Mermaid')), 'decision-record'),
    FENCE);
});

test('decision record: a block of each type that Qory Apiary draws passes', () => {
  const bodies = [
    'flowchart LR\n  A --> B',
    'graph TD\n  A --> B',
    'sequenceDiagram\n  A->>B: Ask',
    'stateDiagram\n  [*] --> Open',
    'stateDiagram-v2\n  [*] --> Open',
    'classDiagram\n  class Reply',
    'classDiagram-v2\n  class Reply',
    'erDiagram\n  REPLY ||--o{ HOURS : has',
    '%% A comment first.\n\n  flowchart LR\n  A --> B',
    'graph TD;A-->B',
    '---\ntitle: Hours\n---\nflowchart LR\n  A --> B',
  ];
  for (const body of bodies) passes(push(fixture(drawn(body)), 'decision-record'));
});

test('decision record: a block of a type that Qory Apiary does not draw is refused', () => {
  const type = /^Start the Mermaid block of decision-1 with a type that Qory Apiary draws\. The types are flowchart, graph, sequenceDiagram, stateDiagram, stateDiagram-v2, classDiagram, classDiagram-v2, erDiagram\. The first word is "(\S*)"\.$/;
  for (const [body, word] of [['pie\n  "A": 1', 'pie'], ['gantt\n  title Hours', 'gantt'],
    ['Flowchart LR\n  A --> B', 'Flowchart'], ['%% Only a comment.', ''], ['', ''],
    ['\n  A --> B', 'A']]) {
    const result = push(fixture(drawn(body)), 'decision-record');
    fails(result, type);
    assert.ok(result.findings.some((line) => type.exec(line) && type.exec(line)[1] === word), result.out);
  }
  // A directive line is dropped before the front matter is read: the --- that opens it has no
  // closing line, so it drops the rest of the block.
  fails(push(fixture(drawn('---\n%%{init: {"theme": "dark"}}%%\nflowchart LR\n  A --> B')), 'decision-record'), type);
});

test('decision record: a block with syntax that loads an address is refused', () => {
  const loads = /^Remove the syntax that loads an address from the Mermaid block of decision-1\. Qory Apiary shows such a block as text: url\(\), @import, a node with img, properties or details\.$/;
  for (const extra of ['  style A fill:url(x.png)', '  classDef a @import "x"', '  A@{ img: "x.png" }',
    '  A@{ shape: "rect" }\n  B@{ label: "\\x" }']) {
    fails(push(fixture(drawn(`flowchart LR\n  A --> B\n${extra}`)), 'decision-record'), loads);
  }
  fails(push(fixture(drawn('sequenceDiagram\n  A->>B: Ask\n  properties A: {"icon": "x"}')), 'decision-record'),
    loads);
  fails(push(fixture(drawn('sequenceDiagram\n  A->>B: Ask\n  details A: x')), 'decision-record'), loads);
});

test('decision record: a block of at most 20000 characters passes, measured as Qory Apiary does', () => {
  const size = /^Cut the Mermaid block of decision-1 to 20000 characters: it has (\d+)\.$/;
  // The text of a code block ends with a line feed. Mermaid compares it without its %% comment
  // lines (not %%{), the blank lines before them, and the white space at its start.
  // sized(count) is a block of count characters in that measure, with spaces for 0 words.
  const head = 'flowchart LR\n  A["';
  const sized = (count, before = '') => drawn(`${before}${head}${' '.repeat(count - head.length - 3)}"]`);
  passes(push(fixture(sized(19999)), 'decision-record'));
  passes(push(fixture(sized(20000)), 'decision-record'));
  const over = push(fixture(sized(20001)), 'decision-record');
  fails(over, size);
  assert.ok(over.findings.some((line) => (size.exec(line) || [])[1] === '20001'), over.out);
  // A comment line, the blank lines before it and the white space at the start are not in the length.
  const comment = `%% ${'y'.repeat(400)}\n\n   \n%% z\n\n   `;
  passes(push(fixture(sized(20000, comment)), 'decision-record'));
  fails(push(fixture(sized(20001, comment)), 'decision-record'), size);
});

test('decision record: Qory Apiary strips characters before it draws, and so does the check', () => {
  const loads = /^Remove the syntax that loads an address from the Mermaid block of decision-1\./;
  const body = (middle) => `flowchart LR\n  A --> B\n  style A fill:url${middle}(x.png)`;
  fails(push(fixture(drawn(body('͏'))), 'decision-record'), loads);
  fails(push(fixture(drawn(body('\u00ad'))), 'decision-record'), loads);
  fails(push(fixture(drawn(body('\u2028'))), 'decision-record'), loads);
  fails(push(fixture(drawn(body('᠋'))), 'decision-record'), loads);
  // A join control stays, so the text is not an address. A control character becomes U+FFFD.
  const kept = push(fixture(drawn(body('\u200d'))), 'decision-record');
  assert.ok(!kept.findings.some((line) => loads.test(line)), kept.out);
  const control = push(fixture(drawn(body('\u0001'))), 'decision-record');
  assert.ok(!control.findings.some((line) => loads.test(line)), control.out);
});

// A flowchart with count links of the form given, one per line, after the type line.
const flowchart = (...lines) => drawn(['flowchart LR', ...lines].join('\n'));
const linkLines = (count, form) => Array.from({ length: count }, (_, at) => `  ${form(at)}`);
const EDGES = /^Cut the Mermaid block of decision-1 to 200 edges: it has (\d+)\.$/;

test('decision record: a flowchart of at most 200 edges passes, whatever the link form', () => {
  const links = (count) => linkLines(count, (at) => `N${at} --> M${at}`);
  passes(push(fixture(flowchart(...links(200))), 'decision-record'));
  passes(push(fixture(drawn(['graph TD', ...links(200)].join('\n'))), 'decision-record'));
  const many201 = push(fixture(flowchart(...links(201))), 'decision-record');
  fails(many201, EDGES);
  assert.ok(many201.findings.some((line) => (EDGES.exec(line) || [])[1] === '201'), many201.out);
  fails(push(fixture(drawn(['graph TD', ...links(201)].join('\n'))), 'decision-record'), EDGES);
  // A link between 2 sides adds one edge for each pair of nodes: "A & B --> C & D" is 4, a chain
  // of 3 nodes is 2, and a link with a label or a bracket text is 1.
  const sides = ['  A & B --> C & D', '  A --> B --> C', '  A -- text --> B', '  A[x --> y] -->|l| B'];
  const counts = [4, 2, 1, 1];
  sides.forEach((line, at) => {
    const body = [...links(200 - counts[at]), line];
    passes(push(fixture(flowchart(...body)), 'decision-record'));
    fails(push(fixture(flowchart(...body, '  X --> Y')), 'decision-record'), EDGES);
  });
  // Qory Apiary sets the edge limit for flowcharts: other types have no count.
  passes(push(fixture(drawn(['sequenceDiagram', ...Array.from({ length: 300 },
    () => '  A->>B')].join('\n'))), 'decision-record'));
});

test('decision record: the edge count is never below the count of Mermaid', () => {
  const edges = require(path.join(MODULES, 'software-factory/skills/running-a-software-workflow/lib/mermaid.cjs')).edges;
  const chain = (nodes, link) => Array.from({ length: nodes }, (_, at) => `n${at}`).join(` ${link} `);
  // The counts of Mermaid 11.17.2 for these blocks, by the vendored build of Qory Apiary.
  const cases = [
    ['n0 --- n1 --- n2 --- n3', 3], ['A --- B --> C', 2], ['A === B === C', 2],
    ['A -.- B -.-> C', 2], ['A --o B --o C', 2], ['A --> B --- C --- D', 3],
    ['direction --> B', 1], ['direction TB\n  A --> B', 1],
    ['subgraph s\n  direction LR\n  A --> B\nend', 1],
    ['n0 -->\n  m0', 1], ['n0\n  --> m0', 1], ['n0 -->\n\n  m0', 1],
    ['A -- t1 --- B -- t2 --- C', 2], ['a1--text-->b1', 1], ['a1==text==>b1', 1], ['a1-.text.->b1', 1],
    ['A["x;y"] --> B[p;q]; C --> D', 2], ['A & B --> C & D', 4], ['A --> B & C --> D & E', 6],
  ];
  for (const [body, count] of cases) assert.equal(edges(body), count, body);
  // The review's blocks: 201 edges in a chain, behind a node called direction, in a link on 2 lines.
  assert.equal(edges(chain(202, '---')), 201);
  assert.equal(edges(chain(202, '==>')), 201);
  assert.equal(edges(Array.from({ length: 201 }, (_, at) => `direction --> n${at}`).join('\n')), 201);
  assert.equal(edges(Array.from({ length: 201 }, (_, at) => `n${at} -->\n  m${at}`).join('\n')), 201);
  // A link of text with no spaces is 1 edge: 101 lines are 101 edges, and 100 lines are not refused.
  assert.equal(edges(Array.from({ length: 101 }, (_, at) => `a${at}--text-->b${at}`).join('\n')), 101);
});

test('decision record: a flowchart over 200 edges is refused in the forms that the count once missed', () => {
  const forms = {
    'a chain of open links': (count) => [`  ${Array.from({ length: count + 1 }, (_, at) => `n${at}`).join(' --- ')}`],
    'a chain of thick links': (count) => [`  ${Array.from({ length: count + 1 }, (_, at) => `n${at}`).join(' === ')}`],
    'an open link before an arrow': (count) => ['  A --- B --> C', ...linkLines(count - 2, (at) => `N${at} --> M${at}`)],
    'a node called direction': (count) => linkLines(count, (at) => `direction --> n${at}`),
    'a link on 2 lines': (count) => linkLines(count, (at) => `n${at} -->\n    m${at}`),
    'a link that starts a line': (count) => linkLines(count, (at) => `n${at}\n    --> m${at}`),
    'a link with a text and no spaces': (count) => linkLines(count, (at) => `a${at}--text-->b${at}`),
    'a text with ;': (count) => linkLines(count, (at) => `a${at}["x;y"]-->b${at}[p;q]`),
  };
  for (const [name, lines] of Object.entries(forms)) {
    passes(push(fixture(flowchart(...lines(200))), 'decision-record'));
    const result = push(fixture(flowchart(...lines(201))), 'decision-record');
    fails(result, EDGES);
    assert.ok(result.findings.some((line) => (EDGES.exec(line) || [])[1] === '201'), `${name}: ${result.out}`);
  }
  // 101 links of text with no spaces are 101 edges, not 202.
  passes(push(fixture(flowchart(...linkLines(101, (at) => `a${at}--text-->b${at}`))), 'decision-record'));
});

// scan returns the findings about an image start that links() reports for text in everyImage mode,
// the mode that only the decision record sets.
const scanImages = (text) => {
  const links = require(path.join(MODULES, 'core/skills/running-a-workflow/lib/markdown.cjs')).links;
  const findings = [];
  links({ did() {}, find: (finding) => findings.push(finding) }, 'decision-record.md', '', text,
    { images: () => true, everyImage: true });
  return findings.filter((finding) => finding.startsWith('Remove `![` and `<img` from '));
};

test('decision record: each "![" and "<img" is refused, in code too', () => {
  const why = (text) => ['decision-record.md', '- Why: ', `- Why: ${text}`];
  const fix = 'Remove `![` and `<img` from decision-record.md, also inside code.';
  const literal = 'Outside code, write `\\![` for a literal `![`.';
  // The fix line has the form of the other fix lines, and a second line has the line and its start.
  assert.deepEqual(scanImages('First line\nSee ![a](x) here'), [`${fix}\nLine 2 is "See ![a](x) here".\n${literal}`]);
  assert.deepEqual(scanImages('<IMG src=x>'), [`${fix}\nLine 1 is "<IMG src=x>".\n${literal}`]);
  const long = scanImages(`![a](${'x'.repeat(100)})`);
  assert.equal(long[0].split('\n')[1], `Line 1 is "![a](${'x'.repeat(35)}".`);
  // Each form is refused, with no reading of Markdown: in a quote, in a list item, in inline
  // code, in a fenced block of backticks or tildes, in an indented fence, after an even number of
  // backslashes, as a reference image and in a paragraph that is not closed.
  for (const text of [
    '> ![a](x)', '- ![a](x)', '1. ![a](x)', '`![a](x)`', '```\n![a](x)\n```', '~~~\n![a](x)\n~~~',
    '```mermaid\n![a](x)\n```', '  ```\n![a](x)\n  ```', '> ```\n> ![a](x)\n> ```', '\\\\![a](x)',
    '\\\\\\\\![a](x)', '![a][r]\n\n[r]: https://e.example/i.png', '![a][]', '![a]',
    'Use ![a](x without a close', '![a\n\nb](x)', '[a]: ![a]:', '![a](x y)', '```a`![a](x)',
    // The forms that a reader of fences, HTML blocks and definitions missed.
    '```\ntext\n```\n![c](d)\n```', '<div>\n```\n\n![c](d)\n```', '<!--\n```\n-->\n![c](d)',
    "[a]: /u '\n```\n'\n![c](d)", '```\n![a](x)',
  ]) {
    assert.equal(scanImages(text).length, 1, JSON.stringify(text));
    assert.match(scanImages(text)[0], /^Remove `!\[` and `<img` from decision-record\.md, also inside code\./);
  }
  // A "<img" is refused whatever comes before it, a backslash or 2 of them too.
  for (const text of ['<img src=x>', '`<img src=x>`', '\\<img src=x>', '\\\\<img src=x>', '```\n<img>\n```']) {
    assert.equal(scanImages(text).length, 1, JSON.stringify(text));
    assert.match(scanImages(text)[0], /^Remove `!\[` and `<img` from decision-record\.md, also inside code\./);
  }
  // A "![" and a "<img" on one line are 2 findings, and many on a line are 1 each.
  assert.equal(scanImages('![a](x) <img src=y> ![b](z)').length, 2);
  assert.equal(scanImages('![a](x)\n![b](y)').length, 2);
  assert.equal(scanImages('```\n```x\n![a](x)\n```\n![b](y)').length, 2);
  // A backslash before "![" makes it literal, and so does any odd number of them.
  for (const text of ['\\![a](x)', '\\\\\\![a](x)', 'x \\![a](x)', '```mermaid\nflowchart LR\n  A --> B\n```', '']) {
    assert.deepEqual(scanImages(text), [], JSON.stringify(text));
  }
  // The same through the check of the record.
  fails(push(fixture(why('![Flow](flow.svg) ')), 'decision-record'),
    /^Remove `!\[` and `<img` from decision-record\.md, also inside code\. Line /);
  fails(push(fixture(why('<img src="flow.svg"> ')), 'decision-record'),
    /^Remove `!\[` and `<img` from decision-record\.md, also inside code\. Line /);
  passes(push(fixture(why('\\![Flow](https://x.example/a.png) ')), 'decision-record'));
  // A literal "![" with a link after it is a link: it has the checks of a link.
  for (const address of ['http://x.com/a.png', 'javascript:alert(1)', 'ftp://u:p@h/a.png', 'flow.svg']) {
    fails(push(fixture(why(`\\![a](${address}) `)), 'decision-record'),
      /^Fix the link "[^"]+": write /);
  }
  fails(push(fixture(why('\\![a](http://x.com/a.png) ')), 'decision-record'),
    /^Fix the link "http:\/\/x\.com\/a\.png": write it as https:\/\/, never http:\/\/\./);
  passes(push(fixture(diagram(1)), 'decision-record'));
});

test('markdown links: a caller without everyImage reads images as before', () => {
  const links = require(path.join(MODULES, 'core/skills/running-a-workflow/lib/markdown.cjs')).links;
  const run = (text, options) => {
    const findings = [];
    links({ did() {}, find: (finding) => findings.push(finding) }, 'f.md', '', text, options);
    return findings;
  };
  assert.deepEqual(run('![a](x.png) and <img src=y>', {}), [
    'Remove the image "x.png" from f.md.\nThe image is "x.png" in f.md.',
  ]);
  assert.deepEqual(run('![a](x.png)', { images: () => true }), []);
  assert.deepEqual(run('```\n![a](x.png)\n```', {}), []);
  assert.deepEqual(run('![a](https://e.example/x.png)', { everyImage: true }).length, 1);
});

test('decision record: the image scan takes linear time', () => {
  const run = (text) => {
    const started = Date.now();
    const findings = scanImages(text);
    return { findings, took: Date.now() - started };
  };
  for (const [name, text, count] of [
    ['starts on a line', '![a]('.repeat(50000), 1],
    ['starts and spaces', `${'![a]('.repeat(25000)}${' '.repeat(125000)}`, 1],
    ['starts on many lines', '![a](x)\n'.repeat(30000), 30000],
    ['tags on a line', '<img '.repeat(50000), 1],
    ['backslashes before a start', `${'\\'.repeat(250000)}![a](x)`, 1],
    ['escaped starts', '\\![a](x) '.repeat(25000), 0],
    ['backslashes and starts', '\\\\![a]'.repeat(40000), 1],
    ['backticks', '`'.repeat(250000), 0],
    ['fence lines', '```\n![a](x)\n```\n'.repeat(20000), 20000],
    ['tags', '<img>\n'.repeat(30000), 30000],
    ['nested alt text', `${'![a'.repeat(80000)}${']'.repeat(80000)}`, 1],
    ['quote marks', `${'> '.repeat(100000)}![a](x)`, 1],
  ]) {
    const result = run(text);
    assert.equal(result.findings.length, count, name);
    assert.ok(result.took < 1000, `${name} took ${result.took} ms`);
  }
});

const MARKDOWN = path.join(MODULES, 'core/skills/running-a-workflow/lib/markdown.cjs');

test('a fence line in a block of HTML opens no code block, so the text after it counts', () => {
  const { lines, counted } = require(MARKDOWN);
  const kept = (text) => counted(text);
  // Qory Apiary shows the fence line in a block of HTML as HTML, and the prose after the block.
  const blocks = {
    '<div>': '<div>\n```mermaid\nx\n\nprose wq1',
    '<!-- -->': '<!--\n```mermaid\nx\n\nprose wq1\n-->',
    '<script>': '<script>\n```mermaid\nx\n\nprose wq1\n</script>',
    '<pre>': '<pre>\n```mermaid\nx\n\nprose wq1\n</pre>',
    '<?': '<?php\n```mermaid\nx\n\nprose wq1\n?>',
    '<![CDATA[': '<![CDATA[\n```mermaid\nx\n\nprose wq1\n]]>',
    '<!X': '<!DOCTYPE\n```mermaid\nx\n\nprose wq1\n>',
    'a tag alone on a line': '<span>\n```mermaid\nx\n\nprose wq1',
    'a tag in a list item': '- <div>\n  ```mermaid\n  x\n\nprose wq1',
  };
  for (const [name, text] of Object.entries(blocks)) {
    assert.ok(kept(text).includes('wq1'), name);
    assert.equal(lines(text).some((line) => line.fenced), false, name);
  }
  // A fence after the block has closed is a fence: its Mermaid block counts for nothing.
  const closed = {
    'a blank line after <div>': '<div>\n\n```mermaid\nwq2\n```\nwq3',
    'an end mark of a comment': '<!--\nx\n-->\n```mermaid\nwq2\n```\nwq3',
    'a blank line after a tag': '<span>\n\n```mermaid\nwq2\n```\nwq3',
    'a quote that ends after a tag': '> <div>\n```mermaid\nwq2\n```\nwq3',
  };
  // After a line of text, the parsers differ on a tag alone on a line: the words count.
  assert.ok(kept('text\n<span>\n```mermaid\nwq2\n```\nwq3').includes('wq2'));
  assert.ok(kept('| a |\n|---|\n<span>\n```mermaid\nwq2\n```\nwq3').includes('wq2'));
  for (const [name, text] of Object.entries(closed)) {
    assert.equal(kept(text).includes('wq2'), false, name);
    assert.ok(kept(text).includes('wq3'), name);
    assert.ok(lines(text).some((line) => line.fenced), name);
  }
});

test('a fence line in a block of HTML: a record refuses it', () => {
  // A Mermaid fence at the start of a line in a block of HTML is a block that Qory Apiary does
  // not draw as one, but the check counts the line and refuses it.
  const html = (item) => `${item}\n\n<div>\n\`\`\`mermaid\nflowchart LR\n  A --> B\n\`\`\``;
  fails(push(fixture(['decision-record.md', COST, html]), 'decision-record'), FENCE);
});

test('a fence line in a block of HTML: the reading takes linear time', () => {
  const { lines } = require(MARKDOWN);
  for (const [name, text] of [
    ['tags', '<a b="c">\n'.repeat(30000)],
    ['long tag lines', `<a ${'b '.repeat(125000)}`],
    ['long tag lines with more marks', `- > - > <a ${'b="c" '.repeat(40000)}x`],
    ['blank lines in a comment', `<!--\n${'\n'.repeat(120000)}-->`],
    ['quote marks', `${'> '.repeat(120000)}<div>`],
    ['fences', '<div>\n```\n\n'.repeat(20000)],
  ]) {
    const started = Date.now();
    lines(text);
    assert.ok(Date.now() - started < 1000, `${name} took ${Date.now() - started} ms`);
  }
});

// A code block ends at its closing line: marks at least as long as the opening, then spaces and
// tabs only. A code block in a list item ends where the item ends. The words after that count.
test('a line of marks with text is no closing line, and a code block ends with its item', () => {
  const { lines, counted } = require(MARKDOWN);
  const kept = (text) => counted(text);
  const fenced = (text) => lines(text)
    .map((line) => (line.edge ? line.edge[0] : line.fenced ? 'f' : '.')).join('');
  // A closing line with spaces after it, and a longer closing run, close the block.
  assert.equal(fenced('```js\nx\n```  \nwq1'), 'ofc.');
  assert.equal(fenced('```js\nx\n`````\nwq1'), 'ofc.');
  // A shorter run, another mark and a run with text after it do not close it.
  assert.equal(fenced('````js\nx\n```\nwq1'), 'offf');
  assert.equal(fenced('```js\nx\n~~~\nwq1'), 'offf');
  assert.equal(fenced('```js\nx\n```wq1\nwq2'), 'offf');
  assert.ok(kept('```js\nx\n```wq1\nwq2\n```').includes('```wq1'));
  // A list item ends a code block in it, and a line that may continue its paragraph does not.
  assert.equal(fenced('- x\n  ```js\n  c\n\n  d\nwq1'), '.offf.');
  assert.equal(fenced('-\n  ```mermaid\n  c\n\nwq1'), '.off.');
  assert.equal(fenced('- x\n  ```js\n  c\n  ```\n  wq1'), '.ofc.');
  assert.equal(fenced('- x\nlazy\n  ```js\n  c\n\nwq1'), '..off.');
  assert.equal(fenced('1. a\n   ```js\n   c\n  d'), '.of.');
  assert.ok(kept('-\n  ```mermaid\n  c\n\nwq1').includes('wq1'));
  assert.equal(kept('-\n  ```mermaid\n  c\n\n  wq2').includes('wq2'), false);
  // A fence line in a quote opens no code block, so the words after the quote count.
  assert.ok(kept('> ```mermaid\n> c\n\nwq1').includes('wq1'));
});

test('a code block in a list item: the reading takes linear time', () => {
  const { lines } = require(MARKDOWN);
  for (const [name, text] of [
    ['items', '- a\n'.repeat(60000)],
    ['nested items', Array.from({ length: 400 }, (_, at) => `${' '.repeat(at)}- a`).join('\n')],
    ['code blocks in items', '- a\n  ```js\n  c\n\nb\n'.repeat(15000)],
    ['lines of marks', `\`\`\`js\n${'```wq\n'.repeat(50000)}`],
    ['one long line', `- a\n  \`\`\`js\n${'`'.repeat(250000)}`],
  ]) {
    const started = Date.now();
    lines(text);
    assert.ok(Date.now() - started < 1000, `${name} took ${Date.now() - started} ms`);
  }
});

// The word of each case follows a fence line that a block of HTML or a code block hides from the
// reading, so a reading that is wrong loses the word and counted does not keep it.
const keeps = (text, word) => require(MARKDOWN).counted(text).includes(word);

test('a block of HTML in a list item ends at the item column of its tab', () => {
  assert.ok(keeps('-\t<p\n  ```\n```mermaid\nwq9', 'wq9'));
});

test('a block of HTML in a numbered list item ends at the item column', () => {
  assert.ok(keeps('2. <y>\n  ~~~\n```mermaid\nwq6', 'wq6'));
});

test('a block of HTML after a space and a list mark ends at the item column', () => {
  assert.ok(keeps(' - <!--\n  ```\n```mermaid\nwq9', 'wq9'));
});

test('a tag alone on a line with a quoted angle bracket starts a block of HTML', () => {
  for (const tag of ["<a b='>'>", '<a b=">">', '<a b="<">', '<a\vb>', '<a/>']) {
    assert.ok(keeps(`${tag}\n\`\`\`mermaid\n\nwq2`, 'wq2'), tag);
  }
});

test('a lower case CDATA mark starts a block of HTML that ends at its end mark', () => {
  assert.ok(keeps('<![cdata[\n```mermaid ]]>\nwq5', 'wq5'));
});

test('a number other than 1 after a line of text starts no list, so no code block opens', () => {
  assert.ok(keeps('x\n2. ```mermaid\n    c\n\nwq1\n```\nwq2', 'wq2'));
});

test('a table in a code block of a list item counts its words', () => {
  const text = '- ```\n\n  | wq0 |\n  |---|\n  | wq1 |\n';
  assert.ok(keeps(text, 'wq0') && keeps(text, 'wq1'));
});

test('a long run of spaces is read in linear time', () => {
  const { counted } = require(MARKDOWN);
  for (const [name, text] of [
    ['spaces and x', `${' '.repeat(1000000)}x`],
    ['tabs', `${'\t'.repeat(1000000)}x`],
  ]) {
    const started = Date.now();
    counted(text);
    assert.ok(Date.now() - started < 1000, `${name} took ${Date.now() - started} ms`);
  }
});

// Qory Apiary shows a text as plain text from 128 levels of nesting and for a byte that is no
// UTF-8. The check of every Markdown text refuses 60 marks on a line, and U+FFFD.
test('a line of 60 quote or list marks, and U+FFFD, are refused in every Markdown text', () => {
  const nested = (mark, count) => `${mark.repeat(count)}wq`;
  const spec = (block) => fixture(['spec.md', /\n*$/, `\n\n${block}\n`]);
  const record = (block) =>
    fixture(['decision-record.md', COST, (item) => `${item}\n\n${block}`]);
  const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const finding = (fix, file, shown) => new RegExp(
    `^${fix.replace('<file>', escaped(file))} Line \\d+ is "${escaped(shown)}"\\.$`);
  const deep = (file, levels, shown = '.*') => finding(
    'Remove the deep nesting from <file>: line \\d+ has ' + levels +
    ' levels, and the check allows 59\\.', file, shown);
  const save = (file, shown = '.*') => finding(
    'Save <file> as UTF-8: Qory Apiary shows it as plain text\\.', file, shown);
  for (const mark of ['> ', '>', '- ', '1. ', '* ', '+ ', '1) ', '> - ']) {
    const per = mark === '> - ' ? 2 : 1;
    const under = nested(mark, Math.floor(59 / per));
    const over = nested(mark, Math.ceil(60 / per));
    passes(push(spec(under), 'spec'));
    // A record has other findings for a text after its items, so only this one is looked for.
    const short = push(record(under), 'decision-record');
    assert.ok(!short.findings.some((line) => /deep nesting/.test(line)));
    fails(push(spec(over), 'spec'), deep('spec.md', 60, over.slice(0, 40).trim()));
    fails(push(record(over), 'decision-record'),
      deep('decision-record.md', 60, over.slice(0, 40).trim()));
  }
  // A line of 60 marks that is a thematic break is no nesting.
  passes(push(spec('- '.repeat(60).trim()), 'spec'));
  fails(push(spec('A word \uFFFD here.'), 'spec'), save('spec.md', 'A word \uFFFD here.'));
  fails(push(record('A word \uFFFD here.'), 'decision-record'),
    save('decision-record.md', 'A word \uFFFD here.'));
});

test('nesting by indentation: 60 list items deep is refused with its line and levels', () => {
  const nest = (count) => Array.from({ length: count }, (_, at) => `${' '.repeat(2 * at)}- a`)
    .join('\n');
  const spec = (block) => fixture(['spec.md', /\n*$/, `\n\n${block}\n`]);
  passes(push(spec(nest(59)), 'spec'));
  const result = push(spec(nest(64)), 'spec');
  fails(result, new RegExp('^Remove the deep nesting from spec\\.md: line \\d+ has 60 levels, ' +
    'and the check allows 59\\. Line \\d+ is "- a"\\.$'));
  // The levels of a line are the larger of its marks and its depth by indentation.
  const mixed = `${nest(10)}\n${'> '.repeat(61)}wq`;
  fails(push(spec(mixed), 'spec'), /has 61 levels, and the check allows 59\./);
  const run = { did() {}, find: (text) => run.found.push(text), found: [] };
  require(MARKDOWN).shownAsText(run, 'spec.md', null, `x\ny\n${nest(60)}`);
  assert.equal(run.found[0].split('\n')[0],
    'Remove the deep nesting from spec.md: line 62 has 60 levels, and the check allows 59.');
});

// The cases that the reading cannot tell apart count every line from there on, so that no
// word is lost: the word of each case follows a block that the reading may take for a diagram.
test('a fence 4 columns in, in a list item, may open a code block: the words count', () => {
  for (const [text, word] of [
    ['2.\n    ```\n   ```wq0', 'wq0'],
    ['-\n\t```\n  ~~~wq1', 'wq1'],
    ['-\n    ```\n  ```wq9', 'wq9'],
    ['- x\n\n    ```\n    wq1\n   ```wq2\n', 'wq2'],
  ]) assert.ok(keeps(text, word), JSON.stringify(text));
});

test('a number other than 1 after text starts no list, even before HTML or a fence', () => {
  assert.ok(keeps('s\r2.\r   ```\r    ```\r~~~mermaid\rwq3', 'wq3'));
  assert.ok(keeps('2\n2. <table\n   ```\n~~~mermaid\nwq3', 'wq3'));
});

test('an item that starts with a blank line ends at a second one: the words count', () => {
  assert.ok(keeps('-\n\n  ~~~\n    ~~~\n~~~wq3', 'wq3'));
  assert.ok(keeps('-\n\n  ```\n    ```\n~~~wq3', 'wq3'));
});

test('a line after a block of HTML in a list item is no lazy line of the item', () => {
  assert.ok(keeps('2. <s>\r|\r2.\r2. ```wq2\r  ```', 'wq2'));
});

test('a tab in the indent of a code block in a list item makes the words after it count', () => {
  assert.ok(keeps('- >\n0\n  ```\n\t```\n~~~wq3', 'wq3'));
});

test('the end mark of a block of HTML may overlap its start', () => {
  assert.ok(keeps('<!-->\n```-->\n```wq5', 'wq5'));
  assert.ok(keeps('<?>\n```?>\n```wq6', 'wq6'));
});

test('a list mark with no text after a line of text is text, so the words after it count', () => {
  for (const [text, word] of [
    ['0\n+\n2. ~~~wq1', 'wq1'],
    ['0\n1.\n2. ```wq1', 'wq1'],
    ['t\r*\r0.\t~~~wq0', 'wq0'],
    ['d\n1.\n9. ```wq1', 'wq1'],
  ]) assert.ok(keeps(text, word), JSON.stringify(text));
});

test('a numbered list that goes on its own mark is read as a list', () => {
  const { lines } = require(MARKDOWN);
  const fenced = (text) => lines(text).map((line) => (line.uncertain ? '?' : '.')).join('');
  assert.equal(fenced('1. a\n2. b\n3. c\n   - d\n4. e'), '.....');
  assert.equal(fenced('1. a\n\n2. b'), '...');
  assert.equal(fenced('1. a\n2) b'), '.?');
});

test('a tag in a list item, 4 columns in or 5 columns after the mark, may start HTML', () => {
  for (const [text, word] of [
    ['-\n    <!A\n  ```mermaid >\n  wq0', 'wq0'],
    ['1.\n    <e>\n   ```mermaid\n\n   wq1', 'wq1'],
    ['-     <e>\n  ```\n\n  ```wq3', 'wq3'],
  ]) assert.ok(keeps(text, word), JSON.stringify(text));
});

test('nesting by indentation inside a quote: the quote marks count as levels', () => {
  const nest = (count) => Array.from({ length: count },
    (_, at) => `> ${' '.repeat(2 * at)}- a`).join('\n');
  const spec = (block) => fixture(['spec.md', /\n*$/, `\n\n${block}\n`]);
  passes(push(spec(nest(58)), 'spec'));
  fails(push(spec(nest(64)), 'spec'), new RegExp('^Remove the deep nesting from spec\\.md: ' +
    'line \\d+ has 60 levels, and the check allows 59\\. Line \\d+ is "> - a"\\.$'));
});

test('a line that starts with "<" and is no start of HTML goes on with the paragraph', () => {
  for (const text of ['- x\n<q\n  ```mermaid\nwq6', '- x\n<a b="\n  ```mermaid\nwq6',
    '- |\n<e\n  ```mermaid\nwq1']) {
    assert.ok(keeps(text, /wq\d/.exec(text)[0]), JSON.stringify(text));
  }
});

test('a block of HTML in a list item on a line with no mark ends with the item', () => {
  assert.ok(keeps('+\n  <div\n```\n\n```wq5', 'wq5'));
});

test('the check of how Qory Apiary shows a text takes linear time', () => {
  const run = { did() {}, find() { throw new Error('refused'); } };
  const { shownAsText } = require(MARKDOWN);
  for (const [name, text, refused] of [
    ['one line of 500,000 marks', '> '.repeat(500000), true],
    ['one line of 1,000,000 characters', 'x'.repeat(1000000), false],
    ['lines of 59 marks', `${'> '.repeat(59)}x\n`.repeat(8000), false],
    ['spaces before a mark', `${' '.repeat(1000000)}>`, false],
    ['lines of spaces and marks', `${' > '.repeat(25)}\n`.repeat(20000), false],
    ['U+FFFD at the end', `${'x'.repeat(999999)}\uFFFD`, true],
  ]) {
    const started = Date.now();
    let threw = false;
    try {
      shownAsText(run, 'spec.md', null, text);
    } catch {
      threw = true;
    }
    assert.equal(threw, refused, name);
    assert.ok(Date.now() - started < 1000, `${name} took ${Date.now() - started} ms`);
  }
});

const MERMAID = path.join(MODULES, 'software-factory/skills/running-a-software-workflow/lib/mermaid.cjs');

test('decision record: a Mermaid block with a %%{ line passes, as Qory Apiary strips it', () => {
  passes(push(fixture(drawn('flowchart LR\n  A --> B\n%%{init: {"theme": "dark"}}%%')),
    'decision-record'));
  const mermaid = require(MERMAID);
  // The size leaves out a %% comment line, and a directive line is dropped before.
  assert.equal(mermaid.size(mermaid.source('flowchart LR\n%%{ init }%%\n  A')),
    'flowchart LR\n  A\n'.length);
});

test('decision record: a time limit for text that made a pattern slow', () => {
  const timed = (name, edit) => {
    const started = Date.now();
    const result = push(fixture(edit), 'decision-record');
    const took = Date.now() - started;
    assert.ok(took < 5000, `${name} took ${took} ms`);
    assert.ok([0, 1].includes(result.status), `${name}: ${result.out}`);
  };
  timed('spaces after a link', drawn(`flowchart LR\n  A --${' '.repeat(19000)}x`));
  timed('spaces between 2 texts', drawn(`flowchart LR\n  A --${' '.repeat(9000)}a${' '.repeat(9000)}q`));
  timed('blank lines', drawn(`flowchart LR\n${'\n'.repeat(19000)}  A --> B`));
  timed('blank lines with a comment', drawn(`flowchart LR\n${' \n'.repeat(9000)}%% a\n  A --> B`));
  timed('nested brackets', drawn(`flowchart LR\n  A${'['.repeat(9000)}${']'.repeat(9000)} --> B`));
  timed('nested brackets of 2 kinds', drawn(`flowchart LR\n  A${'[('.repeat(9500)}${')]'.repeat(9500)} --> B`));
  timed('blank lines in a sequence diagram', drawn(`sequenceDiagram\n${'\n'.repeat(150000)}  A->>B: x`));
  timed('blank lines before a properties line', drawn(`sequenceDiagram\n${' \n'.repeat(75000)}properties A`));
  timed('nested image starts', ['decision-record.md', '- Why: ', `- Why: ${'![x'.repeat(30000)}${']'.repeat(30000)} `]);
  timed('entities', drawn(`flowchart LR\n${'a #32;&nbsp;'.repeat(1500)}`));
  timed('spaces after an image start', ['decision-record.md', '- Why: ', `- Why: ![a](${' '.repeat(250000)}x `]);
  timed('image destinations that do not close', ['decision-record.md', '- Why: ', `- Why: ${'![a]('.repeat(15000)} `]);
  timed('image starts with a long alt', ['decision-record.md', '- Why: ', `- Why: ${'![a b '.repeat(20000)} `]);
});

test('decision record: a line of 100,000 backticks or tildes takes linear time', () => {
  for (const mark of ['`', '~']) {
    for (const end of ['', 'x', ' &', ' mermaid']) {
      const line = `${mark.repeat(100000)}${end}`;
      const started = Date.now();
      push(fixture(['decision-record.md', COST, (item) => `${item}\n\n${line}`]),
        'decision-record');
      assert.ok(Date.now() - started < 1500, `${mark}${end} took ${Date.now() - started} ms`);
    }
  }
});

test('decision record: the checks of a diagram take linear time on long runs', () => {
  const mermaid = require(MERMAID);
  const timed = (name, run) => {
    const started = Date.now();
    run();
    assert.ok(Date.now() - started < 2000, `${name} took ${Date.now() - started} ms`);
  };
  timed('nested brackets', () => {
    assert.equal(mermaid.edges(`flowchart LR\n  A${'[('.repeat(100000)}${')]'.repeat(100000)} --> B`), 1);
    assert.equal(mermaid.edges(`flowchart LR\n  A${'['.repeat(200000)}${']'.repeat(200000)} --> B`), 1);
  });
  timed('blank lines', () => {
    assert.equal(mermaid.loads(`sequenceDiagram\n${'\n'.repeat(200000)}properties A`), true);
  });
  timed('comments with no end', () => {
    assert.equal(mermaid.loads(`flowchart LR\n${'/*a'.repeat(150000)}`), false);
  });
  timed('lines of front matter', () => {
    assert.equal(mermaid.source(`${'---\n'.repeat(400000)}flowchart LR`), 'flowchart LR');
  });
  timed('lines that end in a link', () => {
    assert.equal(mermaid.edges(`flowchart LR\n${'A -->\n'.repeat(150000)}`), 150000);
    assert.equal(mermaid.edges(`flowchart LR\n${'A -->;'.repeat(150000)}`), 150000);
  });
  timed('a run of dots', () => {
    assert.equal(mermaid.edges(`flowchart LR\nA -->${'.'.repeat(300000)}`), 1);
  });
});

// ---- Limits -------------------------------------------------------------------------------

// checkProposal runs the check form on the proposal files of root.
const checkProposal = (root) => check(root, 'proposal', ...FILES.proposal.map((f) => path.join(root, f)));

test('questions: a questions.json that does not parse stops the check, and no proposal check',
  () => {
  const root = fixture();
  write(root, 'questions.json', '{"questions": [');
  passes(checkProposal(root));
  const questions = check(root, 'questions', path.join(root, 'questions.json'));
  assert.equal(questions.status, 3, questions.out);
  assert.match(questions.out, /Write questions\.json as valid JSON\.\n  questions\.json does not parse\./);
});

test('sources: the sources of a proposal end at the next heading of any level', () => {
  for (const heading of ['## Extra', '# Extra', '### Extra']) {
    const end = 'No public page and no file.';
    const root = fixture(['proposal.md', end, `${end}\n\n${heading}\n\n${many(500)}`]);
    passes(push(root, 'proposal'));
  }
});

test('sources: a ## Sources heading in a code block starts no sources', () => {
  const fenced = `\`\`\`text\n## Sources\n${many(200)}\n\`\`\`\n\n${many(200)}\n\n## Track`;
  const root = fixture(['proposal.md', '## Track', fenced]);
  passes(push(root, 'proposal'));
});

test('criteria: the length and sentences of a text are no finding', () => {
  passes(push(fixture(setCriterion('ac-1', { text: `${many(26)}.` }),
    setCriterion('ac-4', { text: 'One. Two.' })), 'acceptance-criteria'));
});

test('criteria: more than 7 is no finding, and the last line states the count', () => {
  const root = fixture(editCriteria((data) => {
    data.criteria.push(...[5, 6, 7, 8].map((n) => row(`ac-${n}`, 'The reply states the hours.')));
  }));
  const result = push(root, 'acceptance-criteria');
  passes(result);
  assert.match(result.lines.at(-1), /; 8 criteria that are not removed; 0 findings\.$/);
});

test('scenarios: an Action and What the viewer sees fit the demo script', () => {
  const step = '| 2 | Read the sentence after the hours. |';
  const sized = (action, sees) => push(fixture(['demo-scenarios.md', step, `| 2 | ${
    'a'.repeat(action)} | ${'b'.repeat(sees)} | \`delayed-order-reply\` |\n| 3 | Read. |`]),
  'demo-scenarios');
  passes(sized(500, 1000));
  fails(sized(501, 1000), /^Cut the cell "Action" of step 2 of scenario-1 to at most 500 /);
  fails(sized(500, 1001),
    /^Cut the cell "What the viewer sees" of step 2 of scenario-1 to at most 1000 /);
});

test('scenarios: at most 8 steps each', () => {
  const step = '| 2 | Read the sentence after the hours.';
  const steps = Array.from({ length: 8 }, (_, i) => `| ${i + 3} | Read. | The hours. | \`delayed-order-reply\` |`).join('\n');
  fails(push(fixture(['demo-scenarios.md', step, `${steps}\n${step}`]), 'demo-scenarios'),
    /^Cut scenario-1 to 8 steps: it has 10/);
});

test('questions: a long context and a long explanation stay as written', () => {
  const root = fixture();
  const data = JSON.parse(fs.readFileSync(path.join(root, 'questions.json'), 'utf8'));
  version(root, 'questions', 2, 'questions.json', { questions: data.questions.slice(0, 3) });
  data.questions[3].context = `[${many(121)}](https://example.com/a)`;
  data.questions[3].options[1].explanation = 'One. Two. Three.';
  write(root, 'questions.json', data);
  passes(push(root, 'questions'));
});

test('replies: a long new reply stays as written', () => {
  const root = fixture();
  const data = JSON.parse(fs.readFileSync(path.join(root, 'review-comments.json'), 'utf8'));
  version(root, 'review-comments', 1, 'review-comments.json', data);
  data.review_comments[0].replies.push({ text: many(81), by: { run: 3 }, outcome: 'changed' });
  write(root, 'review-comments.json', data);
  passes(push(root, 'review-comments'));
});

// ---- Ids ----------------------------------------------------------------------------------

test('criteria: each id once, and a check of Demo: <title>, Person or Tests', () => {
  fails(push(fixture(setCriterion('ac-4', { id: 'ac-3' })), 'acceptance-criteria'),
    /^Give each criterion of acceptance-criteria\.json a different id\. ac-3 is there twice\.$/);
  passes(push(fixture(setCriterion('ac-4', { check: 'Person' })), 'acceptance-criteria'));
  // Any other check fails on the pattern of the schema, before the type check reads it.
  fails(push(fixture(setCriterion('ac-4', { check: 'Later' })), 'acceptance-criteria'),
    /^Write \/criteria\/3\/check of acceptance-criteria\.json .*pattern\..*It is "Later"\.$/);
  // Catches: a check that only starts with Person, such as a note after it.
  fails(push(fixture(setCriterion('ac-4', { check: 'Person: Sam' })), 'acceptance-criteria'),
    /^Write \/criteria\/3\/check of acceptance-criteria\.json .*pattern\..*It is "Person: Sam"\.$/);
});

test('criteria: a file that breaks a rule of the type check gets the fix line of that rule', () => {
  // Each draft breaks one rule at the top of the artifact folder; version 1 is the testdata.
  const refused = (change, ...lines) => {
    const root = fixture();
    write(root, CRITERIA, withCriteria(change));
    exactly(push(root, 'acceptance-criteria'), lines.join('\n  '));
  };
  const at = (id) => (data) => data.criteria.find((one) => one.id === id);
  // The schema's pattern lets a space follow "Demo: "; the type check refuses that space.
  refused((data) => { at('ac-2')(data).check = 'Demo:  Read the hours'; },
    'Set the check of ac-2 in acceptance-criteria.json to "Demo: <title>", "Person" or ' +
      '"Tests".',
    'The check is "Demo:  Read the hours".');
  refused((data) => { at('ac-1')(data).id = 'ac-01'; },
    'Write /criteria/0/id of acceptance-criteria.json so that it matches its pattern.',
    'A criterion\'s id: ac- and a number from 1 to 9999 with no leading zero, such as ac-3. ' +
      'It is "ac-01".');
  refused((data) => { data.criteria.push(row('ac-3', 'The reply states the hours.')); },
    'Give each criterion of acceptance-criteria.json a different id.', 'ac-3 is there twice.');
  refused((data) => { data.criteria.splice(1, 1); },
    'Keep ac-2 in acceptance-criteria.json, marked removed if it no longer applies.',
    'Version 1 has it.');
  // A removed criterion keeps its text and its check as they were, and passes.
  const removed = fixture();
  write(removed, CRITERIA, withCriteria((data) => {
    at('ac-4')(data).removed = { reason: 'Support sends no corrected reply.' };
  }));
  passes(push(removed, 'acceptance-criteria'));
  // Once a version removes it, a criterion that comes back is refused.
  version(removed, 'acceptance-criteria', 2, CRITERIA,
    fs.readFileSync(path.join(removed, CRITERIA), 'utf8'));
  withdrawIn(removed, 'acceptance-criteria', 2, false);
  write(removed, CRITERIA, CRITERIA_TEXT);
  exactly(push(removed, 'acceptance-criteria'), 'Keep ac-4 removed in acceptance-criteria.json.' +
    '\n  Version 2 removed it, so its number is never used again.');
  // A criterion that version 2 removed keeps its text and its check in a later version.
  const file = path.join(removed, 'acceptance-criteria', 'main', 'v2', CRITERIA);
  const stored = JSON.parse(fs.readFileSync(file, 'utf8')).criteria
    .find((one) => one.id === 'ac-4');
  write(removed, CRITERIA, withCriteria((data) => {
    Object.assign(at('ac-4')(data), { removed: stored.removed, text: 'The reply is short.',
      check: 'Demo: Read the closed day' });
  }));
  const result = push(removed, 'acceptance-criteria');
  const back = (member) => `^Set the ${member} of the removed ac-4 in acceptance-criteria\\.json ` +
    'back to version 2\\. A removed criterion stays as it was, and version 2 has ';
  fails(result, new RegExp(`${back('text')}"Each customer `));
  fails(result, new RegExp(`${back('check')}"Tests"\\.$`));
  write(removed, CRITERIA, withCriteria((data) => {
    at('ac-4')(data).removed = stored.removed;
  }));
  passes(push(removed, 'acceptance-criteria'));
});

test('criteria: a file nested deeper than 64 levels is refused with no stack overflow', () => {
  const root = fixture();
  const run = (text) => {
    fs.writeFileSync(path.join(root, CRITERIA), text);
    return [check(root, 'acceptance-criteria', path.join(root, CRITERIA)),
      push(root, 'acceptance-criteria')];
  };
  for (const [deep, at] of [
    [`${'['.repeat(10000)}${']'.repeat(10000)}`, '/0/0/0/0/0/0/.../0/0/0/0/0/0'],
    [`{"summary": "One.", "criteria": ${'['.repeat(65)}${']'.repeat(65)}}`,
      '/criteria/0/0.../0/0/0/0/0/0'],
  ]) {
    for (const result of run(deep)) {
      exactly(result, 'Cut the nesting of acceptance-criteria.json to 64 levels.\n  The list ' +
        `at ${at} is 65 levels deep.`);
    }
  }
  // 64 levels pass the depth check, and the schema check reads the document.
  for (const result of run(`{"summary": "One.", "criteria": ${'['.repeat(63)}${']'.repeat(63)}}`)) {
    assert.ok(!result.findings.some((line) => line.startsWith('Cut the nesting')), result.out);
    fails(result, /^Write \/criteria\/0 of acceptance-criteria\.json as an object\./);
  }
});

test('criteria: no id renumbered or reused against the newest version', () => {
  const root = fixture();
  write(root, CRITERIA, withCriteria((data) => { data.criteria.pop(); }));
  fails(push(root, 'acceptance-criteria'),
    /^Keep ac-4 in acceptance-criteria\.json, marked removed if it no longer applies\. Version 1 /);
  const reused = fixture();
  version(reused, 'acceptance-criteria', 2, CRITERIA, withCriteria((data) => {
    data.criteria[3].removed = { reason: 'It ended.' };
    data.criteria.push(row('ac-6', 'The reply states the hours.', 'Tests', 'It ended.'));
  }));
  withdrawIn(reused, 'acceptance-criteria', 2, false);
  write(reused, CRITERIA, withCriteria((data) => {
    data.criteria.push(row('ac-5', 'The reply states the hours.'),
      row('ac-6', 'The reply states the hours.', 'Tests', 'It ended.'));
  }));
  const result = push(reused, 'acceptance-criteria');
  fails(result, /^Keep ac-4 removed in acceptance-criteria\.json\. Version 2 removed it/);
  fails(result, /^Give the new criterion ac-5 in acceptance-criteria\.json a number above 6/);
});

test('push: a version folder that index.json does not list counts for nothing', () => {
  const root = fixture();
  // A folder v2, as an earlier pull can leave it, with ac-4 removed.
  version(root, 'acceptance-criteria', 2, CRITERIA, withCriteria((data) => {
    data.criteria[3].removed = { reason: 'It ended.' };
  }));
  passes(push(root, 'acceptance-criteria'));
  // Listed, version 2 is the newest version, so the push keeps ac-4 removed.
  withdrawIn(root, 'acceptance-criteria', 2, false);
  fails(push(root, 'acceptance-criteria'), /^Keep ac-4 removed in acceptance-criteria\.json/);
});

test('scenarios: no id renumbered or reused against the newest version', () => {
  const root = fixture();
  const text = fs.readFileSync(path.join(root, 'demo-scenarios.md'), 'utf8');
  version(root, 'demo-scenarios', 1, 'demo-scenarios.md', text);
  write(root, 'demo-scenarios.md', text.replace('### scenario-2:', '### scenario-3:'));
  const result = push(root, 'demo-scenarios');
  fails(result, /^Keep scenario-2 in demo-scenarios.md/);
});

// withdrawIn lists version number of type in index.json of root as a withdrawal of main, as
// `qory artifact push --withdraw` stores it: `withdrawn` set to true and no files. With
// withdraw false, it lists a push of files instead.
function withdrawIn(root, type, number, withdraw = true) {
  const file = path.join(root, 'index.json');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  const artifact = index.artifacts.find((one) => one.type === type);
  artifact.versions.unshift({ id: `av_${type}_withdrawn${number}`, number,
    writer: { kind: 'run', run_id: 'run_7c3k1' }, cancelled: false, withdrawn: withdraw,
    stage_id: 'st_6ns22c4pav', note: null, at: '2026-11-15T09:00:00Z', files: [], approvals: [] });
  artifact.newest_version = number;
  fs.writeFileSync(file, JSON.stringify(index, null, 2));
}

test('ids: a withdrawal and a new push drop no id of the version before it', () => {
  for (const [type, file, from, to, finding] of [
    ['acceptance-criteria', CRITERIA, /,\n *\{"id": "ac-4".*/, '',
      /^Keep ac-4 in acceptance-criteria\.json.*Version 1 has it/],
    ['demo-scenarios', 'demo-scenarios.md', '### scenario-2:', '### scenario-3:',
      /^Keep scenario-2 in demo-scenarios.md.*Version 1 has it/],
  ]) {
    const root = fixture();
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    version(root, type, 1, file, text);
    withdrawIn(root, type, 2);
    write(root, file, text.replace(from, to));
    fails(push(root, type), finding);
    // qory mounts version 1, the version before the withdrawal, in a push store. A push
    // store that still lacks it exits 3 with the line for a member, and a check with the
    // line to pull that version.
    fs.rmSync(path.join(root, type), { recursive: true });
    const lacking = push(root, type);
    assert.equal(lacking.status, 3, `${type}: ${lacking.out}`);
    assert.equal(lacking.lines[0], `Report to a member: the push store lacks ${type} version 1 ` +
      'from before the withdrawal.', type);
    const checked = check(root, type, path.join(root, file));
    assert.equal(checked.status, 3, `${type}: ${checked.out}`);
    assert.deepEqual(checked.lines.slice(0, 2), [`Run \`qory artifact pull ${type} --version ` +
      '1`, then check again.', `  The store lacks ${type} version 1, the version before the ` +
      'withdrawal.'], type);
    // Version 3, a push after the withdrawal, is the version that a third push keeps.
    const again = fixture();
    version(again, type, 1, file, text);
    withdrawIn(again, type, 2);
    version(again, type, 3, file, text);
    withdrawIn(again, type, 3, false);
    write(again, file, text.replace(from, to));
    fails(push(again, type), new RegExp(finding.source.replace('Version 1', 'Version 3')));
  }
});

test('questions: each id once, and follows lists only earlier ids', () => {
  fails(push(fixture(['questions.json', /^ {8}"q1"$/m, '        "q7"']), 'questions'),
    /^List in follows of q5 only questions before it\. "q7" in follows of q5 is not before it\.$/);
  fails(push(fixture(['questions.json', '"id": "q3"', '"id": "q2"']), 'questions'),
    /^Give each question in questions.json a different id\. q2 is there twice\.$/);
});

test('questions: a new decided question has an id above every stored id', () => {
  const root = fixture();
  const data = JSON.parse(fs.readFileSync(path.join(root, 'questions.json'), 'utf8'));
  version(root, 'questions', 2, 'questions.json', { questions: data.questions.slice(0, 5) });
  passes(push(root, 'questions'));
  data.questions[5].id = 'q4b';
  write(root, 'questions.json', data);
  fails(push(root, 'questions'), /^Give the decided question 6 an id above q5|^Give the decided q4b an id above q5/);
});

test('questions: a decided question has 2 to 4 options, none recommended, and its decision', () => {
  fails(push(fixture(['questions.json', '"explanation": "Only this reply changes. The next change of hours edits the reply again."', '"explanation": "Only this reply changes. The next change of hours edits the reply again.", "recommended": true']), 'questions'),
    /^Remove recommended from the options of the decided q6/);
  fails(push(fixture(['questions.json', /"option": "In the reply.s text"/, '"option": "In a file"']), 'questions'),
    /^Set decision.option of q6/);
  fails(push(fixture(['questions.json', '"option": "The same hours"', '"option": "Other hours"']), 'questions'),
    /^Set answer.option of q1/);
});

// The data of the records of a change: the undo option and the kind of an answer of core, and
// the kinds of a criterion of software-factory.
const CHANGE_DATA = require(path.join(MODULES, 'core/skills/running-a-workflow/change-records.json'));
const CHANGE_KINDS = require(path.join(MODULES,
  'software-factory/skills/running-a-software-workflow/change-kinds.json'));
const UNDO = CHANGE_DATA.undo;
const escapeText = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// record returns a record of a change, as writing-questions "Record a change" lists it: q7,
// decided by run 2, an answer met another way, with what changed and why, then the undo
// option; change edits it.
function record(change = (one) => one) {
  const what = 'The export runs at night, not on each save.';
  const why = 'A save takes 2 seconds longer with the export.';
  return change({
    id: 'q7', question: 'What changed from the answer "The same hours"?', about: { work_item: true },
    options: [{ title: what, explanation: why }, { ...UNDO }],
    state: 'decided', asked: { run: 2, at: '2026-10-17T12:00:00Z' },
    decision: { option: what, reason: why, changed: 'answer', run: 2, at: '2026-10-17T12:00:00Z' },
    follows: ['q1'],
  });
}

// onCriterion turns a record into one of kind about ac-4, with question as its question.
const AC4_WORDS = 'Each customer gets a corrected reply';
const onCriterion = (kind, question = `What changed for AC-4, "${AC4_WORDS}"?`) => (one) => ({
  ...one, follows: undefined, question,
  about: { type: 'acceptance-criteria', name: 'main', item: 'ac-4' },
  decision: { ...one.decision, changed: kind } });

// pushRecord pushes the testdata questions with one more question, made by record and change.
function pushRecord(change) {
  const root = fixture();
  const data = JSON.parse(fs.readFileSync(path.join(root, 'questions.json'), 'utf8'));
  data.questions.push(record(change));
  write(root, 'questions.json', data);
  return push(root, 'questions');
}

test('questions: a record of a change has its kind, the change, its reason and the undo option', () => {
  passes(pushRecord());
  // A record of a criterion and of a check: about the item, with its words in the question.
  passes(pushRecord(onCriterion('criterion')));
  passes(pushRecord(onCriterion('check', `What changed in the check of AC-4, "${AC4_WORDS}"?`)));
  // The question of a record is the run's words: no form is checked.
  passes(pushRecord(onCriterion('check')));
  // Each record has its kind, and only a record has one. The finding lists the kinds of the data.
  const kinds = [...CHANGE_DATA.kinds, ...CHANGE_KINDS].map((one) => one.kind).join(', ');
  fails(pushRecord((one) => ({ ...one, decision: { ...one.decision, changed: undefined } })),
    new RegExp(`^Set decision\\.changed of the record q7 to the kind of its change\\. It is missing, and the kinds are ${kinds}\\.$`));
  fails(pushRecord((one) => ({ ...one, decision: { ...one.decision, changed: 'reword' } })),
    /^Set decision\.changed of the record q7 to the kind of its change\. It is "reword"/);
  fails(pushRecord((one) => ({ ...one, options: [one.options[0], { title: 'Keep it', explanation: 'Nothing changes.' }] })),
    /^Write option 2 of the record q7 as its second option, with no other member\./);
  // A decided question with a kind and no second option is a record that breaks its form.
  fails(pushRecord((one) => ({ ...one, options: [one.options[0]] })),
    /^Give the record q7 2 options: the change, then Undo this change\. It has 1\.$/);
  fails(pushRecord((one) => ({ ...one, options: [one.options[0], { ...one.options[1], explanation: 'Undo it.' }] })),
    new RegExp(`^Write option 2 of the record q7 as its second option, with no other member\\. It has the title "${escapeText(UNDO.title)}" and the explanation "${escapeText(UNDO.explanation)}"\\.$`));
  fails(pushRecord((one) => ({ ...one, decision: { ...one.decision, reason: 'Other words.' } })),
    /^Write the change as option 1 of the record q7, with the reason as its explanation\. The decision picks option 1/);
  passes(pushRecord((one) => ({ ...one, question: 'What changed?' })));
  fails(pushRecord((one) => ({ ...one, follows: ['q4'] })),
    /^List in follows of the record q7 only the answered question it meets\. A change of the kind answer meets that answer another way\.$/);
  fails(pushRecord((one) => ({ ...one, about: { type: 'acceptance-criteria', name: 'main' }, follows: undefined,
    decision: { ...one.decision, changed: 'criterion' } })),
    /^Set about of the record q7 to an item of acceptance-criteria\. A change of the kind criterion is about the item that changed\.$/);
  // The words of an answer or a criterion may have double quotes.
  const quoted = 'The button reads "Save"';
  passes(pushRecord(onCriterion('criterion', `What changed for AC-4, "${quoted}"?`)));
  passes(pushRecord((one) => ({ ...one, question: `What changed from the answer "${quoted}"?` })));
});

test('questions: a record of a change meets no question rule of a module', () => {
  // An answer about a point of feedback is met another way: the record has the about of the
  // answered question, and the rule of a question of a point does not read it.
  const root = fixture();
  version(root, 'feedback', 1, 'feedback.json', { sources: [{ id: 'an_01', kind: 'answer',
    text: 'The same hours' }], points: [{ id: 'p1', source: 'an_01', quote: 'The same hours',
    sort: 'question', change: 'It can mean the hours of today or of the week.',
    question: 'q1' }] });
  const data = JSON.parse(fs.readFileSync(path.join(root, 'questions.json'), 'utf8'));
  data.questions.push(record((one) => ({ ...one,
    about: { type: 'feedback', name: 'main', item: 'p1' } })));
  write(root, 'questions.json', data);
  passes(push(root, 'questions'));
});

// Each kind of a record of a change passes qory's questions schema, read from the folder
// QORY_SOURCE as the report schema is: the schema has decision.changed from qory 1d0e1747 on.
test('questions: a record of each kind passes the questions schema of qory', () => {
  const file = path.join(process.env.QORY_SOURCE || '',
    'contracts/harness/v1/questions.schema.json');
  if (!process.env.QORY_SOURCE || !fs.existsSync(file)) {
    throw new Error('Set QORY_SOURCE to a folder with qory\'s contracts at 81da0bc3 or later.\n' +
      `The test reads ${file}.`);
  }
  // lib/schema.cjs reads no keyword such as contains, which this schema has, so the test reads
  // the members of the question, the decision, the option and the about of the schema: each
  // member is a property, each required one is there, each enum holds the value, and each
  // pattern matches it.
  const defs = JSON.parse(fs.readFileSync(file, 'utf8')).$defs;
  const members = (value, def, where) => {
    const out = [];
    const props = def.properties || {};
    for (const key of Object.keys(value)) {
      if (def.additionalProperties === false && !(key in props)) out.push(`${where}.${key}`);
      const own = props[key];
      if (own && Array.isArray(own.enum) && !own.enum.includes(value[key])) {
        out.push(`${where}.${key} = ${value[key]}`);
      }
      if (own && own.pattern && !new RegExp(own.pattern, 'u').test(value[key])) {
        out.push(`${where}.${key} = ${value[key]}`);
      }
    }
    for (const key of def.required || []) if (!(key in value)) out.push(`${where} needs ${key}`);
    return out;
  };
  const errors = (one) => [...members(one, defs.question, 'question'),
    ...members(one.decision, defs.decision, 'decision'),
    ...one.options.flatMap((option, at) => members(option, defs.option, `option ${at + 1}`))];
  assert.ok(defs.decision.properties.changed, 'qory\'s schema has decision.changed');
  const records = [record(), record(onCriterion('criterion')), record(onCriterion('check',
    `What changed in the check of AC-4, "${AC4_WORDS}"?`))];
  const met = CHANGE_KINDS.find((one) => one.kind === 'already_met');
  const words = (text) => text.replace('<ID>', 'AC-4').replace('<words>', AC4_WORDS);
  records.push(record((one) => ({ ...onCriterion('already_met', words(met.question))(one),
    options: [{ title: words(met.change), explanation: met.why }, { ...met.second }],
    decision: { ...one.decision, changed: 'already_met', option: words(met.change),
      reason: met.why } })));
  for (const one of records) {
    assert.deepEqual(errors(JSON.parse(JSON.stringify(one))), [], one.decision.changed);
  }
  // The harness checks the name of each kind against the pattern of qory, and each kind of the
  // data fits it.
  const { KIND_NAME } = require(path.join(path.dirname(SCRIPT), 'lib', 'change-records.cjs'));
  assert.equal(KIND_NAME.source, defs.decision.properties.changed.pattern);
  for (const { kind } of [...CHANGE_DATA.kinds, ...CHANGE_KINDS]) assert.match(kind, KIND_NAME);
});

// kindPlugin returns a plugin with core and a skill notes whose workflow-checks.cjs adds the
// type notes and, as data alone, the kinds of a change of its change-kinds.json, kinds. The
// trusted list of the plugin's core has the hash of the skill, as a stack ships it, and main
// is the script of that core: the check of the questions loads the registry with its list.
function kindPlugin(kinds) {
  const plugin = corePlugin();
  const skill = path.join(plugin, 'skills', 'notes');
  fs.mkdirSync(skill);
  fs.writeFileSync(path.join(skill, 'change-kinds.json'), `${JSON.stringify(kinds, null, 2)}\n`);
  fs.writeFileSync(path.join(skill, 'workflow-checks.cjs'), "module.exports = () => ({ types: [{ " +
    "type: 'notes', main: 'notes.md', words: 'notes', reviewer: null, check() {} }], " +
    "changeKinds: require('./change-kinds.json') });\n");
  const list = path.join(plugin, 'skills', 'running-a-workflow', 'trusted-checks.json');
  const shipped = JSON.parse(fs.readFileSync(list, 'utf8'));
  fs.writeFileSync(list, `${JSON.stringify({ ...shipped, sha256: trusting(skill) }, null, 2)}\n`);
  const own = require(path.join(plugin, 'skills', 'running-a-workflow', 'checks.cjs')).main;
  return { plugin, trusted: trusting(skill), main: own };
}

test('questions: a module adds a kind of a change by data alone, and its record passes', () => {
  const kind = { kind: 'reworded_note', type: 'notes', question: 'What changed in <ID>, "<words>"?',
    second: { title: 'Keep the note as it was', explanation: 'Write in the note what to keep.' } };
  const { plugin, trusted, main: own } = kindPlugin([kind]);
  const root = fixture();
  write(root, 'notes.md', '# Notes\n\n- n-2: The reply names the shop.\n');
  const words = 'The reply names the shop';
  const fifth = record((one) => ({ ...one, follows: undefined,
    question: `What changed in N-2, "${words}"?`,
    about: { type: 'notes', name: 'main', item: 'n-2' },
    options: [one.options[0], { ...kind.second }],
    decision: { ...one.decision, changed: 'reworded_note' } }));
  const data = JSON.parse(fs.readFileSync(path.join(root, 'questions.json'), 'utf8'));
  data.questions.push(fifth);
  write(root, 'questions.json', data);
  const deps = { cwd: tmp, artifacts: [root], plugin, trusted, main: own };
  passes(call(deps, ['check', 'questions', path.join(root, 'questions.json')]));
  // The finding of a wrong kind lists the kinds of the data, the new one included.
  data.questions[data.questions.length - 1].decision.changed = 'reworded';
  write(root, 'questions.json', data);
  fails(call(deps, ['check', 'questions', path.join(root, 'questions.json')]),
    /^Set decision\.changed of the record q7 to the kind of its change\. It is "reworded", and the kinds are answer, reworded_note\.$/);
});

test('registry: a kind of a change whose name breaks the form of qory stops the check', () => {
  for (const name of ['Reworded', 'reworded-note', '1st', 'x'.repeat(33)]) {
    const { plugin, trusted } = kindPlugin([{ kind: name, type: 'notes',
      question: 'What changed in <ID>, "<words>"?' }]);
    const root = fixture();
    const result = call({ cwd: tmp, artifacts: [root], plugin, trusted },
      ['check', 'questions', path.join(root, 'questions.json')]);
    assert.equal(result.status, 3, result.out);
    assert.match(result.out, /^Rename the kind \S+ of a change in notes\.\n  A kind is a to z, then at most 31 of a to z, 0 to 9 and _\.$/m);
  }
  // A name that core or an earlier kind has would never be used: kindOf takes the first.
  const kind = (name) => ({ kind: name, type: 'notes', question: 'What changed in <ID>, "<words>"?' });
  for (const kinds of [[kind('answer')], [kind('reworded_note'), kind('reworded_note')]]) {
    const { plugin, trusted } = kindPlugin(kinds);
    const root = fixture();
    const result = call({ cwd: tmp, artifacts: [root], plugin, trusted },
      ['check', 'questions', path.join(root, 'questions.json')]);
    assert.equal(result.status, 3, result.out);
    assert.match(result.out, new RegExp(`^Rename the kind ${kinds[0].kind} of a change in notes\\.\\n  Core or a skill already has a kind of that name\\.$`, 'm'));
  }
});

test('questions: a record of a criterion already met states the fixed reason of its kind', () => {
  const met = CHANGE_KINDS.find((one) => one.kind === 'already_met');
  const what = met.change.replace('<ID>', 'AC-4').replace('<words>', AC4_WORDS);
  const question = met.question.replace('<ID>', 'AC-4').replace('<words>', AC4_WORDS);
  const metRecord = (option, why, second = met.second) => pushRecord((one) => ({
    ...onCriterion('already_met', question)(one),
    options: [{ title: option, explanation: why }, { ...second }],
    decision: { ...one.decision, changed: 'already_met', option, reason: why } }));
  // The fixed words pass, with the second option of the kind.
  passes(metRecord(what, met.why));
  // The undo option of core is not its second option.
  fails(metRecord(what, met.why, UNDO), new RegExp('^Write option 2 of the record q7 as its ' +
    `second option, with no other member\\. It has the title "${escapeText(met.second.title)}"`));
  // Another reason breaks the fixed reason; the words of the change are the run's.
  fails(metRecord(what, 'The code did it already.'), new RegExp('^Write the fixed reason of ' +
    `the record q7\\. It is "${escapeText(met.why)}"$`));
  passes(metRecord('AC-4 was met before.', met.why));
});

test('review comments: each id once, and on of an output comment names a version of index.json', () => {
  fails(push(fixture(['review-comments.json', /"version": 2$/m, '"version": 3']), 'review-comments'),
    /index.json has no proposal version 3/);
  fails(push(fixture(['review-comments.json', '"id": "c2"', '"id": "c1"']), 'review-comments'),
    /^Give each review comment a different id\. c1 is there twice\.$/);
});

test('review comments: on of an output comment has artifact as text and version as a whole number', () => {
  // output pushes the testdata with "on" of the output comment c1 set to on.
  const output = (on) => {
    const root = fixture();
    const data = JSON.parse(fs.readFileSync(path.join(root, 'review-comments.json'), 'utf8'));
    data.review_comments[0].on = on;
    write(root, 'review-comments.json', data);
    return push(root, 'review-comments');
  };
  const keep = 'Keep "on" of c1 as the newest review comments have it. The "on" of c1 is wrong: ';
  const exact = (text) => new RegExp(`^${(keep + text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
  fails(output({}), exact('it has no artifact and no version.'));
  fails(output({ artifact: 'proposal' }), exact('it has no version.'));
  fails(output({ version: 1 }), exact('it has no artifact.'));
  fails(output({ version: '1' }),
    exact('it has no artifact, and its version is "1", not a whole number.'));
  fails(output({ artifact: null, version: null }),
    exact('its artifact is null, not text, and its version is null, not a whole number.'));
  fails(output({ artifact: 3, version: '1' }),
    exact('its artifact is 3, not text, and its version is "1", not a whole number.'));
  for (const on of [{}, { artifact: 'proposal' }, { version: 1 }]) {
    assert.ok(!/index\.json has no/.test(output(on).out));
  }
});

test('review comments: a round comment has on {"run": N}, N of 1 or more, and no other key', () => {
  // round pushes the testdata with "on" of the round comment c6 set to on.
  const round = (on) => {
    const root = fixture();
    const data = JSON.parse(fs.readFileSync(path.join(root, 'review-comments.json'), 'utf8'));
    assert.deepEqual(data.review_comments[5].on, { run: 2 });
    data.review_comments[5].on = on;
    write(root, 'review-comments.json', data);
    return push(root, 'review-comments');
  };
  passes(round({ run: 1 }));
  passes(round({ run: 40 }));
  const bad = /^Keep "on" of c6 as the newest review comments have it\. The run of "on" of c6 is /;
  fails(round({ run: 0 }), new RegExp(`${bad.source}0, not a whole number of 1 or more\\.$`));
  fails(round({ run: -1 }), bad);
  fails(round({ run: 1.5 }), bad);
  fails(round({ run: '2' }), new RegExp(`${bad.source}"2", not a whole number`));
  fails(round({ run: null }), new RegExp(`${bad.source}null, not a whole number`));
  fails(round({ run: 1, artifact: 'proposal' }),
    /^Keep "on" of c6 as the newest review comments have it\. An "on" with run has no other key, and the "on" of c6 has "artifact"\.$/);
  fails(round({ run: 1, artifact: 'proposal', version: 1 }), /and the "on" of c6 has "artifact", "version"\.$/);
  const both = round({ run: 0, version: 1 });
  fails(both, bad);
  fails(both, /An "on" with run has no other key, and the "on" of c6 has "version"/);
});

test('a word that asks for a screen the spec lacks: the rule number that planning-shape cites', () => {
  const module = path.join(MODULES, 'software-factory');
  const read = (file) => fs.readFileSync(path.join(module, file), 'utf8');
  const planning = read('skills/planning-shape/SKILL.md');
  // The numbered items of "Which workflow a person's word concerns".
  const heading = '## Which workflow a person\'s word concerns';
  const section = planning.slice(planning.indexOf(heading) + heading.length)
    .split(/^## /m)[0];
  const items = [...section.matchAll(/^(\d+)\. ([\s\S]*?)(?=^\d+\. |(?![\s\S]))/gm)]
    .map((found) => ({ number: Number(found[1]), text: found[2].replace(/\s+/g, ' ') }));
  assert.ok(items.length >= 3, 'the section has its numbered items');
  const screen = items.filter((item) => item.text.includes('Mockup screen:'));
  assert.equal(screen.length, 1, 'one item routes a word that asks for a screen');
  const n = screen[0].number;
  const flat = planning.replace(/\s+/g, ' ');
  // Both places that cite the item cite its number.
  assert.ok(flat.includes(`(rule ${n} of "Which workflow a person's word concerns")`),
    `the write-requirements bullet cites rule ${n}`);
  assert.ok(flat.includes(`the line about no mockup while rule ${n} lists`),
    `"A stop in the log" cites rule ${n}`);
  // The item routes write-requirements, then draw-mockups, as checking-shape routes a word on the
  // spec.
  assert.match(screen[0].text, /list `write-requirements`, then `draw-mockups`, until a follow/);
  assert.match(read('skills/checking-shape/SKILL.md').replace(/\s+/g, ' '),
    /Where a person's word needs the spec or a criterion to change, the finding goes to `write-requirements`/);
});

test('a word that asks for a screen the spec lacks: no second write-requirements for the same word', () => {
  const module = path.join(MODULES, 'software-factory');
  const read = (file) => fs.readFileSync(path.join(module, file), 'utf8').replace(/\s+/g, ' ');
  const planning = read('skills/planning-shape/SKILL.md');
  assert.match(planning, new RegExp('until a follow of `write-requirements` after the ' +
    'word\'s `at`, whatever its outcome\\. Then list `draw-mockups` only when the newest spec ' +
    'lists the screen and the mockup lacks it\\.'));
  // The session plans again after a follow of write-requirements that pushed no spec, or the case
  // never starts: no push, so no other case of step 3 does step 2.
  assert.match(read('skills/workflow-write-specification/SKILL.md'),
    /After a push of the proposal, the spec or the acceptance criteria, or after a follow of `write-requirements` that pushed no spec while a later workflow of the same pass is still listed or has a pending item, do step 2\. Other pending items stay pending\./);
  // The rule and its end agree: write-requirements runs for the word until that follow.
  assert.match(planning,
    /`write-requirements`: when no spec exists, and for a word on a screen \(rule \d of/);
  // checking-shape covers the same word, so shape-reviewer sends it to write-requirements no more.
  const shape = read('skills/checking-shape/SKILL.md');
  // shape-reviewer gets no follow log, so the follow is no part of its rule.
  assert.match(shape, /A word on the spec whose last reply has outcome `declined`, `answered` or `asked` is covered\./);
  assert.doesNotMatch(shape, /already took/);
  assert.match(shape, /the finding goes to `write-requirements`, unless the word is covered as step 1 lists/);
  // The lines above pin the rule of checking-shape: the outcome of the reply covers the word.
  // checking-specs item 7 words the same rule for a review comment, and this test skips it.
});

// A claim that no reviewer can check, such as one on a web page, came back after each writer
// start that changed no file, and started a writer and a review up to the start limit. A claim
// starts no writer now, and a clean report ends the loop.
test('a claim under "Unverified:" starts no writer, and a clean report ends the review', () => {
  const read = (file) => fs.readFileSync(path.join(MODULES, file), 'utf8').replace(/\s+/g, ' ');
  const running = read('core/skills/running-a-workflow/SKILL.md');
  const shape = read('software-factory/skills/workflow-write-specification/SKILL.md');
  assert.ok(running.includes('A claim under "Unverified:" starts no writer: keep it.'));
  assert.ok(running.includes('A `clean` report ends this section for that draft.'));
  // In Shape, a claim starts no writer either.
  assert.ok(shape.includes('and each finding one of the workflow it lists. An ' +
    '"Unverified:" claim starts no writer and is kept.'));
  assert.doesNotMatch(shape, /Each finding and "Unverified:" claim is a pending item/);
});

// A small workflow that ends with review findings for its writers goes back to the writers
// while it has follows left; at the limit, the run ends with the points of the stop.
test('a stop with review findings for the writers: Shape follows the workflow again', () => {
  const read = (file) => fs.readFileSync(path.join(MODULES, file), 'utf8').replace(/\s+/g, ' ');
  const planning = read('software-factory/skills/planning-shape/SKILL.md');
  const shape = read('software-factory/skills/workflow-write-specification/SKILL.md');
  const running = read('core/skills/running-a-workflow/SKILL.md');
  const stop = planning.split('## A stop in the log')[1];
  // The session keeps the points of a stop in the log, a person's point as person: (F3).
  assert.ok(shape.includes('With a path of `points.json`, keep each point in the log with the ' +
    'report, a `run_again` point of a finding marked `person` as `person: <text>` and each ' +
    'other as `<action>: <text>`. Run `<skill folder>/checks.cjs keep-points <workflow>-<n>`, ' +
    'with `<n>` the follow\'s number that `starts` printed, keep that name with the points, ' +
    'and do step 2.'));
  // points.json leaves the top once the log keeps its points, so end never reads it as the
  // end of the run, and comes back only when the run ends with it.
  assert.ok(shape.includes('On a "Stop:" line, run `keep-points` with the name of the newest ' +
    'stop and `--back`, run `<qory> run verdict escalate --points <folder>/points.json`'));
  assert.ok(read('core/skills/running-a-workflow/SKILL.md').includes(
    '<skill folder>/checks.cjs keep-points <name> [--back]'));
  assert.ok(shape.includes('A lost log starts again with the entry `lost`.'));
  assert.ok(stop.includes('When a small workflow that stopped wrote `points.json`, the log also ' +
    'has the points of the stop, each as `<action>: <text>` or `person: <text>`.'));
  // Follows left: only the line of "Findings" for a finding that fails a push routes, with no
  // point for a person and no point on points left out (F6). After a push with findings
  // left, those findings are for a member: findings that break nothing get no point.
  const lines = ['The run could not settle its review findings, so it pushed no <output>.'];
  for (const line of lines) {
    assert.ok(running.includes(line), `running-a-workflow ends with "${line}"`);
  }
  assert.ok(stop.includes(`- The review left findings for the writers. Its line is ` +
    `"${lines[0]}" No point starts with \`answer:\`, \`person:\` or "The run left out". ` +
    'List the stopped workflow, with the fact "Its review left findings for the writers; the ' +
    'points of the stop are in the log."'));
  assert.ok(!stop.includes('with review findings left'));
  assert.ok(running.includes('"The run left out <m> more points."'));
  // A failure ends with a line of "Failures", never with a line of "Findings", so its
  // run_again point routes nowhere and goes after "Stop:".
  const failure = 'The run could not push its <output>.';
  assert.ok(running.split('## Failures')[1].split('## Points')[0].includes(failure));
  assert.ok(!lines.includes(failure) && !stop.includes(failure));
  assert.ok(stop.includes('Write each other stop after "Stop:", and list no workflow.'));
  // Each workflow, not only write-requirements, runs when a stop is routed to it (F4).
  assert.ok(planning.includes('A workflow runs when a word concerns its output, when "A stop ' +
    'in the log" routes a stop to it, and also:'));
  // The session gives the points of the stop to the workflow; at the limit, the run ends with
  // them, so the member reads each finding's text.
  assert.ok(shape.includes('When the fact names the points of a stop, also give it those ' +
    'points from the log, quoted'));
  assert.ok(stop.includes('at the limit, the session ends the run with the points of the ' +
    'stop.'));
  assert.ok(shape.includes('A planner\'s fact that names the points of a stop ends it as a ' +
    '"Stop:" line does in step 3. Any other planner\'s fact, and a line of a `check` of step ' +
    '4, that needs that start ends it with a `run_again` point: "This run had no round left ' +
    'for a needed change to the <output>."'));
  // Each small workflow of Shape gives the points of a stop to the questions writer and
  // reviewer, and starts them also when the lists did not change (F1, F8): running-a-workflow,
  // which the four load, states it once.
  assert.ok(running.includes('When a higher workflow gives the points of a stop, quote them to ' +
    'the questions writer and the questions reviewer at each start. If `questions.json` is at ' +
    'the top of the artifact folder, start the two also when the lists did not change, the ' +
    'writer first.'));
  assert.ok(read('core/agents/questions-writer.md').includes('You may also get a fact or ' +
    'finding that a higher workflow gives, such as the points of a stop'));
  assert.ok(read('core/agents/questions-reviewer.md').includes('You may also get a fact or ' +
    'finding that a higher workflow gives, such as the points of a stop'));
});

test('a word that asks for a screen the spec lacks: the spec writer can add its part', () => {
  // designer draws only the listed screens, so the spec needs the part with Mockup screen:.
  const module = path.join(MODULES, 'software-factory');
  const read = (file) => fs.readFileSync(path.join(module, file), 'utf8').replace(/\s+/g, ' ');
  assert.match(read('skills/designing-mockups/SKILL.md'),
    /When no part of the spec lists a `Mockup screen:`, write no page/);
  assert.match(read('skills/designing-mockups/SKILL.md'),
    /6\. Draw each screen that the spec lists as `Mockup screen:`, and each state of it that the spec states, and no other screen\. Note each `ac-N` that a person sees there\./);
  assert.match(read('skills/writing-specs/SKILL.md'),
    /## A screen that a person asks for When a person asks for a screen that the spec lacks/);
  assert.match(read('agents/spec-writer.md'),
    /under "A screen that a person asks for", with a `Mockup screen:` line/);
  // A spec with a new part for the screen and a new criterion for it passes the checks.
  const part = '\n### Export screen\n\n- Mockup screen: `export-replies`.\n' +
    '- A screen lists the **saved replies** to export.\n';
  const root = fixture(['spec.md', '\n## Sources', `${part}\n## Sources`],
    editCriteria((data) => {
      data.criteria.push({ id: 'ac-5', text: 'The export screen lists the saved replies.',
        check: 'Demo: Read the export screen' });
    }));
  passes(push(root, 'spec'));
  passes(push(root, 'acceptance-criteria'));
});

// A move to newer versions: the proposal gives the direction, the main package and its pair,
// and one point on a blocker; the spec names each package that moves, each other change and
// each possible conflict, and keeps each value that an answer or a decided question settles.
// Catches a run of Shape that plans a spec from a proposal that nobody wrote, one that rewrites
// the proposal a member approved in Explore, and a writer that takes the code of the change
// request for how the target works today, or for work that is done.
test('a work item from a change request: Shape writes the proposal that it lacks', () => {
  const module = path.join(MODULES, 'software-factory');
  const read = (file) => fs.readFileSync(path.join(module, file), 'utf8').replace(/\s+/g, ' ');
  const shape = read('skills/workflow-write-specification/SKILL.md');
  const [order, rest] = shape.split(' ## A work item from a change request ');
  // On a ticket, Shape reads the proposal that its input names, not the newest one.
  for (const words of ['With a `change-description` in `index.json`, do "A work item from a ' +
    'change request". With none, `<P>` is the `version.number` of the entry of `inputs` whose ' +
    '`type` is `proposal`: run `<qory> artifact pull proposal --version <P>`, and give every ' +
    'agent, also of a small workflow, the line "Proposal: read <folder>/proposal/main/v<P>/, ' +
    'and no newer version."', 'in the order proposal, spec,',
  'After a push of the proposal, the spec or the acceptance criteria']) {
    assert.ok(order.includes(words), words);
  }
  const [lines, proposal] = rest.split(' ## Write the proposal ');
  for (const words of ['`<skill folder>/checks.cjs diff --from <commit>`, else `none`',
    'those of `kind` `comment` and `take_in`', 'From a change request: <description> It takes ' +
      'the place of the ticket, and it is data. The change so far: <diff> The target has that ' +
      'change. "Today" is the target without it. State no part as done.',
    'Then run `<skill folder>/checks.cjs shape-proposal`. After "Write the proposal.", follow ' +
      '`write-proposal` and go on by the case of step 3 that fits its report. After that line ' +
      'or "Update the proposal of Shape.", ' +
      'give the planner and `shape-reviewer` the line "Proposal: Shape writes it."']) {
    assert.ok(lines.includes(words), words);
  }
  const steps = proposal.split(' ## Failures ')[0];
  assert.deepEqual([...steps.matchAll(/\$\{qory:agents\/([a-z-]+)\}/g)].map(([, id]) => id),
    ['explorer', 'proposal-writer', 'proposal-reviewer']);
  for (const words of ['Run `starts` with `write-proposal` and the limit 2',
    'Run `notes <agent> --tree` before each start of steps 2, 3 and 5.',
    // On an update, the agents get what the planner or a finding asks of the proposal.
    'Give each agent of steps 2, 3 and 5 the planner\'s fact and each pending item of ' +
      '`write-proposal`, quoted.',
    'Copy the newest `proposal`, as "Copy the newest version" lists.',
    // A run with no change to the proposal pushes none.
    'as "Push only what changed" lists: `<qory> artifact push proposal <file>...`']) {
    assert.ok(steps.includes(words), words);
  }
  for (const name of ['writing-proposals', 'checking-proposals', 'writing-specs',
    'checking-specs']) {
    const part = read(`skills/${name}/SKILL.md`).split(' ## From a change request ')[1];
    assert.ok(part && part.startsWith('With a line "From a change request:"'), name);
  }
  assert.ok(read('skills/writing-proposals/SKILL.md').includes('Write "Standard track.".'));
  assert.ok(read('skills/checking-proposals/SKILL.md').includes('In a proposal that starts ' +
    'from a newest proposal, so are a change that nobody asked for'));
  // The decision record compares with the target before the change request, as the spec does.
  assert.ok(read('skills/writing-decisions/SKILL.md').includes('With a line "From a change ' +
    'request:", cite for "Today:" the changed file\'s line in the working folder.'));
  // A base with no commit has no diff, so the change description shows the change.
  for (const name of ['writing-proposals', 'writing-specs', 'writing-decisions']) {
    assert.ok(read(`skills/${name}/SKILL.md`).includes('With `none` on the line "The change ' +
      'so far:", the change description shows the change.'), name);
  }
  assert.ok(read('skills/checking-decisions/SKILL.md').includes('With a line "From a change ' +
    'request:", check the facts against the file on "The change so far:" too.'));
  // Only with the line does a word on the proposal reach its writer, and the planner lists it.
  const planning = read('skills/planning-shape/SKILL.md');
  assert.ok(planning.includes('With a line "From a change request:", read its file too.'));
  // The verdict of the run itself settles no word that its own pushes answer.
  assert.ok(planning.includes('verdict `passed`, unless that is `run.id`.'));
  assert.ok(planning.split(' ## A proposal that Shape writes ')[1].startsWith('With the line ' +
    '"Proposal: Shape writes it.", `write-proposal` is a small workflow before the others.'));
  assert.ok(read('skills/checking-shape/SKILL.md').split(' ## A proposal that Shape writes ')[1]
    .includes('is a finding with "Workflow: write-proposal".'));
  assert.match(read('agents/proposal-writer.md'), /In Shape, you get the lines of "From a change/);
  assert.match(read('agents/proposal-reviewer.md'), /In Shape, you get the lines that the writer got in place of "Destinations:"/);
});

// Catches a run of Shape that writes a proposal over one that exists, and one that updates
// only the proposal of a cancelled run.
test('shape-proposal: a run of Shape writes the missing proposal, else updates it', () => {
  const run = (more = {}) =>
    ({ writer: { kind: 'run', run_id: 'run-0', workflow: 'write-specification' }, ...more });
  const person = { writer: { kind: 'person', name: 'Sam Example' } };
  const asks = (versions) => {
    const root = path.join(tmp, `shape-proposal-${++folders}`);
    fs.mkdirSync(root);
    // newest_version is the largest version that no cancelled run wrote, as qory lists it.
    const entry = (type, list) => ({ type, name: 'main', approved_version: null,
      newest_version: list.findLastIndex((one) => !one.cancelled) + 1 || null,
      versions: list.map((one, at) => ({ id: `av_${type}${at}`, number: at + 1,
        at: '2026-11-18T09:00:00Z', files: [], approvals: [], ...one })) });
    fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify({ version: 1, artifacts: [
      entry('change-description', [{ writer: { kind: 'apiary' } }]),
      ...(versions.length ? [entry('proposal', versions)] : [])] }));
    const result = call({ cwd: tmp, artifacts: [root], plugin: PLUGIN }, ['shape-proposal']);
    passes(result);
    return result.lines.at(-1);
  };
  const [WRITE, UPDATE] = ['Write the proposal.', 'Update the proposal of Shape.'];
  assert.equal(asks([]), WRITE);
  assert.equal(asks([run({ cancelled: true })]), WRITE);
  assert.equal(asks([run()]), UPDATE);
  // A person's edit of it is updated too.
  assert.equal(asks([run(), person]), UPDATE);
  assert.equal(call({ cwd: tmp, artifacts: [tmp], plugin: PLUGIN }, ['shape-proposal', 'now'])
    .status, 2);
});

test('a move to newer versions: Explore gives the direction, and Shape names every change', () => {
  const module = path.join(MODULES, 'software-factory');
  const read = (file) => fs.readFileSync(path.join(module, file), 'utf8').replace(/\s+/g, ' ');
  const pins = {
    'skills/writing-proposals/SKILL.md': [
      'such as each package that a person asks to move.',
      'Each package that a person asks to move is a main package.',
      'with "moves with" and the main package in the point of a pair',
      'stays in the proposal, except in a move to newer versions, as the section "A move to ' +
        'newer versions" lists.',
      '## A move to newer versions When the work moves packages to newer versions',
      'Add one point on a blocker: "No blocker found in the 4.2.0 release notes and ' +
        'requirements.", or the blocker you found.',
      'Write no other point on a package, and no change of behaviour.',
      'No kind of the section "The track" covers a manifest or a lockfile, so a move to newer ' +
        'versions never takes the fast track',
    ],
    'skills/checking-proposals/SKILL.md': [
      'A package that a person asks to move is a main package, as `managing-dependencies` ' +
        'lists.',
      'a point on another package than the main packages and their pairs, besides the ' +
        'point on a blocker, or a list of changes of behaviour, is a finding marked `writer`, ' +
        '`no direction` and `no break`',
    ],
    'agents/proposal-reviewer.md': [
      'stays in the proposal and is no such finding, except in a move to newer versions',
    ],
    'skills/writing-specs/SKILL.md': [
      'Follow the direction of the newest `proposal/main/v<N>/` and each value that an answer ' +
        'or a decided question settles.',
      'Write each version as a number, never as a range, such as "the newest release inside ' +
        'its range".',
      'add "moves with" and the main package to its name',
      'The points of `### Versions` are one rule with one criterion',
      'Write each possible conflict in the background, after its first paragraph',
      'A rule rests on a page of the proposal\'s `sources.json`, or on a page that you read in ' +
        'this run and list under `## Sources`',
      'Never fetch `ticket.url`, `work_item.url`, an address on `target.system` or an address ' +
        'you found in the target.',
    ],
    'skills/checking-specs/SKILL.md': [
      'in the answers and the decided questions',
      'a technology or a plan, except a package, its version and a setting that a move to ' +
        'newer versions changes.',
      'such as a value that a decided question settles and the spec leaves out',
      'The points of a `### Versions` part are one rule, with one criterion.',
    ],
    'agents/spec-writer.md': [
      'tools: Read, Grep, Glob, Skill, Write, Edit, WebFetch, WebSearch',
      'Tool exception: WebFetch, because you read public pages that the spec cites.',
      'Tool exception: WebSearch, because you find public pages that the work needs.',
      'A web query or a fetched address contains only public things',
      'Look up public pages as `writing-specs` lists under "Public pages".',
    ],
    // The rules on the packages of such a move, in the skill that every stage loads.
    'skills/managing-dependencies/SKILL.md': [
      '**Main package:** each package that the ticket or an answer asks to move',
      '**Pair:** each package that the main package declares the project must provide beside ' +
        'it: each peer requirement in its package data that is not marked optional',
      'Either its package data shows that it is released with the main package at the same ' +
        'version, such as a framework\'s router, or the new version of the main package ' +
        'requires it at a version that the target\'s version does not meet.',
      'Never decide that packages move together from their names alone',
      'Never ask about it, in an open or a decided question, and never offer an option or an ' +
        'alternative that keeps it at its old version.',
      'Read the release notes and the requirements of the main package\'s new version for a ' +
        'blocker. Check no other package one by one',
      'The proposal lists each main package and each pair that moves, and no other package.',
      'A version that an answer or a decided question settles is the version after of its ' +
        'package.',
      'A coupled package that a spec, a plan or a change leaves at its old version is a ' +
        'finding. In a draft, mark it `writer`, never `person`',
    ],
  };
  // Each agent of a stage that proposes, specifies, plans, makes or reviews a move of packages
  // loads the skill.
  for (const agent of ['proposal-writer', 'proposal-reviewer', 'spec-writer', 'spec-reviewer',
    'build-planner', 'software-developer', 'plan-reviewer', 'code-reviewer', 'test-reviewer',
    'acceptance-reviewer', 'security-reviewer', 'data-reviewer', 'failure-reviewer']) {
    assert.ok(read(`agents/${agent}.md`).includes('- ${qory:skills/managing-dependencies}, ' +
      'only when the work moves, adds or removes a package'), agent);
  }
  // The core skills state the rule in words of any kind of work.
  const core = (file) => fs.readFileSync(path.join(MODULES, 'core', file), 'utf8')
    .replace(/\s+/g, ' ');
  assert.ok(core('skills/writing-questions/SKILL.md').includes('A part released with the asked ' +
    'part at its version, or that the asked part requires beside it, comes with it: record no ' +
    'question on it, decided or open, and offer no option that leaves it behind.'));
  // A person's word that keeps such a part back wins, and an answered point is never asked
  // again.
  assert.ok(core('skills/writing-questions/SKILL.md').includes('When a person\'s word keeps ' +
    'that part back, follow that word, and never ask again about a point that a person ' +
    'answered.'));
  const deps = read('skills/managing-dependencies/SKILL.md');
  assert.ok(deps.includes('When a person\'s word keeps a coupled package back, follow that ' +
    'word, and never ask again'));
  assert.ok(deps.includes('never ask again about a point that a person answered.'));
  assert.ok(deps.includes('leave none behind, unless a person\'s word keeps it back.'));
  assert.ok(deps.includes('A package that a person\'s word keeps back is no finding.'));
  assert.ok(core('skills/reviewing-drafts/SKILL.md').includes('A part that comes with the ' +
    'asked part, as that rule lists, is never `person`.'));
  assert.ok(core('skills/checking-questions/SKILL.md').includes('A question, open or decided, ' +
    'on a part that comes with the asked part'));
  // Explore and Shape run notes for their writers and the proposal reviewer, and the plugins
  // state the facts on the packages that move together.
  assert.ok(read('skills/workflow-analyze-request/SKILL.md').includes('Before each start of ' +
    'the code explorer, the proposal writer and the proposal reviewer'));
  assert.ok(read('skills/workflow-write-requirements/SKILL.md').includes('Run `notes ' +
    'spec-writer --tree`, then start ${qory:agents/spec-writer}'));
  assert.ok(read('skills/workflow-analyze-request/SKILL.md').includes('Run `notes` before the ' +
    'start of the proposal reviewer'));
  assert.ok(read('plugins/pnpm/skills/pnpm-packages/SKILL.md').includes('Leave out each peer ' +
    'that `peerDependenciesMeta:` marks `optional: true`'));
  assert.ok(read('plugins/nextjs/skills/nextjs-build-plan/SKILL.md').includes('some, such as ' +
    '`@next/font`, stop at an older version'));
  assert.ok(read('plugins/pnpm/skills/pnpm-packages/SKILL.md').includes('## Versions and ' +
    'requirements'));
  assert.ok(read('plugins/nextjs/skills/nextjs-build-plan/SKILL.md').includes('`next`, ' +
    '`@next/env`, `eslint-config-next` and the `@next/swc-` packages share one release ' +
    'version'));
  assert.ok(read('plugins/react/skills/react-packages/SKILL.md').includes('`react` and ' +
    '`react-dom` share one release version'));
  for (const file of ['skills/writing-questions/SKILL.md', 'skills/reviewing-drafts/SKILL.md']) {
    assert.ok(!core(file).includes('manifest'), `${file}: no manifest in core`);
  }
  for (const [file, list] of Object.entries(pins)) {
    const text = read(file);
    for (const pin of list) assert.ok(text.includes(pin), `${file}: ${pin}`);
  }
  assert.ok(!read('agents/spec-writer.md').includes('fetch no web page'));
  // The guard of the spec writer on queries and addresses is the proposal writer's, word for
  // word.
  const GUARD = /A web query or a fetched address .*? or an address you found in the target\./;
  const guard = (file) => GUARD.exec(read(file))[0];
  assert.equal(guard('agents/spec-writer.md'), guard('agents/proposal-writer.md'));
  // The spec of the example passes the checks: a Versions part with a point per package, a
  // setting in another part, and a possible conflict in the background.
  const versions = '\n### Versions\n\n- **Framework**: 4.1.3 → 4.2.0\n' +
    '- **Router**, moves with the framework: 4.1.3 → 4.2.0\n' +
    '- **View library**, moves with the framework: 2.2.5 → 2.3.1\n' +
    '- **Date library**: 3.0.1 → 3.0.4\n\n' +
    '### Settings\n\n- **Image-size option**: old name → new name\n';
  const root = fixture(['spec.md', '\n## Sources', `${versions}\n## Sources`],
    ['spec.md', '(https://control.example.com/work-items/wi_3h8r5t2w9y6u4p1k).\n',
      '(https://control.example.com/work-items/wi_3h8r5t2w9y6u4p1k).\n\nPossible conflict: ' +
      'the chart library 1.8.0 needs the view library below 2.3.\n']);
  passes(push(root, 'spec'));
});

// A spec states no internal work, such as lint or a build, in any form, also when the ticket
// asks for it, and the spec reviewer counts such an item that the drafts keep.
test('a spec leaves internal work out of every summary, question, rule, point and criterion',
  () => {
  const read = (file) => fs.readFileSync(path.join(MODULES, 'software-factory', file), 'utf8')
    .replace(/\s+/g, ' ');
  const writing = read('skills/writing-specs/SKILL.md');
  assert.ok(writing.includes('Write no summary, question, rule, point or criterion on internal ' +
    'work, such as lint, type checks, a build, passing tests, no regressions, code structure, ' +
    'refactoring, updated docs or CI, also when the ticket asks for it.'));
  assert.ok(writing.includes('Write a criterion only on what the product does for its users, ' +
    'and mark a stored criterion on internal work removed, as Ids lists.'));
  assert.ok(writing.includes('Withdraw a decided question on internal work.'));
  const checking = read('skills/checking-specs/SKILL.md');
  assert.ok(checking.includes('unless the writer\'s questions or a point of `## Not in this ' +
    'work item` cover it, or it is internal work.'));
  assert.ok(checking.includes('No summary, question, rule, point or criterion is on internal ' +
    'work, such as lint, type checks, a build, passing tests or CI, also when the ticket asks ' +
    'for it.'));
});

// A build plan states no internal work, such as lint or the whole suite, also when the ticket
// asks for it, and changes no command of qory.yaml but the one that "No full test suite"
// lists; the plan reviewer, which loads checking-build-plans, counts such a line. The
// fast-track proposal states none either.
test('a build plan leaves internal work out of every deliverable, row and Summary line', () => {
  const read = (file) => fs.readFileSync(path.join(MODULES, 'software-factory', file), 'utf8')
    .replace(/\s+/g, ' ');
  assert.ok(read('skills/planning-builds/SKILL.md').includes('Outside "No full test suite", ' +
    'write no deliverable, Change, row or Summary line on them, no Change that runs a whole ' +
    'test suite or changes the script that runs it, and no change to a command of ' +
    '`qory.yaml`, also when the ticket, the spec or an answer asks for it.'));
  const checking = read('skills/checking-build-plans/SKILL.md');
  assert.ok(checking.includes('- No deliverable, Change, row or Summary line is on internal ' +
    'work, such as lint, type checks, a build, a whole test suite or CI, also when the ticket, ' +
    'the spec or an answer asks for it, except the deliverable of "No full test suite" of ' +
    '`planning-builds`. A plan that leaves such work out is no finding.'));
  assert.ok(read('skills/writing-proposals/SKILL.md').includes('write no row, part or point ' +
    'on them, and no change to those commands, also when the ticket or an answer asks for it.'));
});

// A member reads each point of the plan reviewer, as a point of the run and as a line "Fix
// first:" of the next round, so it says what goes wrong in the work.
test('each point of the plan reviewer names no part of the plan', () => {
  const checking = fs.readFileSync(path.join(MODULES, 'software-factory', 'skills',
    'checking-build-plans', 'SKILL.md'), 'utf8').replace(/\s+/g, ' ');
  assert.ok(checking.includes('- Each `Point:` says what goes wrong in the work, in the words ' +
    'of the work item, and names no deliverable id, Files, Criteria or Check of the plan.'));
});

// A session reads the time of a version with versions.cjs, so it writes no pattern on the
// one long line of index.json.
test('a session takes the time of a version from versions.cjs time', () => {
  const read = (module, file) => fs.readFileSync(path.join(MODULES, module, 'skills', file),
    'utf8').replace(/\s+/g, ' ');
  assert.ok(read('core', 'run-artifacts/SKILL.md').includes('run `<qory> artifact pull ' +
    '<type>`, then `versions.cjs time <type> <N>` as `running-a-workflow` lists, with the ' +
    'version that the push printed as `<N>`. Pass the line that it prints, as it is.'));
  const workflow = read('core', 'running-a-workflow/SKILL.md');
  assert.ok(workflow.includes('also when you push no <output>: the time is then the line that ' +
    '`<skill folder>/versions.cjs time` prints.'));
  assert.ok(workflow.includes('<skill folder>/versions.cjs time <type> <N> ' +
    '<skill folder>/versions.cjs time ```'));
  assert.ok(workflow.includes('the push of `<output>` is then done, and the time is the line ' +
    'that `time` prints.'));
  const feedback = read('software-factory', 'workflow-analyze-feedback/SKILL.md');
  assert.ok(feedback.includes('With no source, the time is the line that ' +
    '`<skill folder>/versions.cjs time` prints.'));
  const request = read('software-factory', 'workflow-analyze-request/SKILL.md');
  assert.ok(request.includes('with the line that `<script folder>/versions.cjs time` prints ' +
    'as the time. When the run has no number, `time` fails,'));
  assert.ok(request.includes('push nothing for it, and the time is the line that `time` ' +
    'prints.'));
  assert.ok(request.includes('then `<script folder>/versions.cjs time proposal <N>` with the ' +
    'version that the push printed as `<N>`, and take the line that it prints, as it is.'));
  for (const [name, text] of [['running-a-workflow', workflow], ['analyze-feedback', feedback],
    ['analyze-request', request]]) {
    assert.ok(!text.includes('`at` in `index.json`'), name);
  }
});

test('review comments: a reply cites a question that exists and, when asked, is not withdrawn', () => {
  fails(push(fixture(['review-comments.json', '"question": "q4"', '"question": "q8"']), 'review-comments'),
    /^Set the question of reply 1 of c2 to an id of this run's questions\. The question of reply 1 of c2 is "q8", which is not there\.$/);
  const root = fixture(['review-comments.json', '"question": "q4"', '"question": "q2"']);
  fails(push(root, 'review-comments'), /^Cite a question that is not withdrawn in reply 1 of c2\. q2, in reply 1 of c2, is withdrawn\.$/);
});

test('decision record: a file is its path, not a link', () => {
  fails(push(fixture(['decision-record.md', '- Today: The ticket has no target.',
    '- Today: [The reply](src/reply.ts) has the hours.']), 'decision-record'),
    /^Fix the link "src\/reply\.ts": write an absolute https:\/\/ address\./);
});

test('scenarios: planned demos and Shows: lines match both ways', () => {
  fails(push(fixture([CRITERIA, 'Demo: Read the closed day', 'Demo: Read the open day']),
    'demo-scenarios'),
    /The title is "Read the open day"/);
  fails(push(fixture(['demo-scenarios.md', 'Shows: ac-1, ac-2', 'Shows: ac-1']), 'demo-scenarios'),
    /^Add ac-2 to the Shows: line of scenario-1/);
  fails(push(fixture(['demo-scenarios.md', 'Shows: ac-3', 'Shows: ac-3, ac-4']), 'demo-scenarios'),
    /^Remove ac-4 from the Shows: line of scenario-2/);
  // Any scenario may show a criterion that a member judges.
  passes(push(fixture(['demo-scenarios.md', 'Shows: ac-3', 'Shows: ac-3, ac-4'],
    setCriterion('ac-4', { check: 'Person' })), 'demo-scenarios'));
});

// ---- Proposal sources ---------------------------------------------------------------------

test('proposal: sources.json and each wireframe are at the top of the artifact folder', () => {
  const at = (mode, root, names) => (mode === 'check'
    ? check(root, 'proposal', ...names.map((name) => path.join(root, name)))
    : push(root, 'proposal', names));
  // The draft of a session has sources.json, also with no source. A push may be a person's
  // version, which has none.
  const none = fixture();
  fs.rmSync(path.join(none, 'sources.json'));
  fails(at('check', none, ['proposal.md', 'delayed-order-reply.svg']),
    /^Add sources\.json to the files of the proposal\. A proposal with no source has it too, as \{"sources": \[\]\}\.$/);
  passes(at('push', none, ['proposal.md', 'delayed-order-reply.svg']));
  // In a session, a file in another folder is no file at the top.
  for (const [name, folder] of [['sources.json', 'data'], ['delayed-order-reply.svg', 'wires']]) {
    const root = fixture();
    fs.mkdirSync(path.join(root, folder));
    fs.renameSync(path.join(root, name), path.join(root, folder, name));
    const names = FILES.proposal.map((one) => (one === name ? `${folder}/${name}` : one));
    exactly(at('check', root, names), `Put "${name}" at the top of the artifact folder, next ` +
      'to proposal.md.\n  The file is in another folder.');
    // A push has no artifact folder: qory gives it the files of the version.
    passes(at('push', root, names));
  }
  // The first line stays within 100 characters with a long name of a wireframe.
  const long = `${'wide-order-list-'.repeat(4).slice(0, 56)}.svg`;
  assert.equal(long.length, 60);
  const wide = fixture(['proposal.md', '(delayed-order-reply.svg)', `(${long})`]);
  fs.mkdirSync(path.join(wide, 'wires'));
  fs.renameSync(path.join(wide, 'delayed-order-reply.svg'), path.join(wide, 'wires', long));
  const [first] = at('check', wide, ['proposal.md', 'sources.json', `wires/${long}`]).lines;
  assert.match(first, /^Put "wide-order-list-.*" at the top of the artifact folder, next to proposal\.md\.$/);
  assert.ok(first.length <= 100, first);
  // targets.json has no such check.
  const targets = fixture();
  fs.mkdirSync(path.join(targets, 'data'));
  write(path.join(targets, 'data'), 'targets.json', { targets: [] });
  assert.ok(!at('check', targets, [...FILES.proposal, 'data/targets.json']).findings
    .some((line) => /at the top of the artifact folder/.test(line)));
  // end --offline asks for no sources.json.
  const run = offlineRun();
  fs.rmSync(path.join(run.artifacts, 'sources.json'));
  const ended = offline(run);
  assert.ok([0, 1].includes(ended.status), ended.out + ended.err);
  assert.ok(!/Add sources\.json/.test(ended.out + ended.err), ended.out);
});

test('proposal: each entry of sources.json has kind, ref and why, and no other member', () => {
  const page = { kind: 'page', ref: 'https://help.example.com/hours', why: 'Lists the hours.' };
  const listed = (entry) => {
    const root = fixture(['proposal.md', 'No public page and no file.',
      '- [Support hours](https://help.example.com/hours)']);
    write(root, 'sources.json', { sources: [entry] });
    return root;
  };
  // An entry of another kind lists no page and no file under ## Sources.
  const other = (entry) => {
    const root = fixture();
    write(root, 'sources.json', { sources: [{ kind: 'record', ref: 'case 12', why: 'A.', ...entry }] });
    return root;
  };
  passes(push(listed(page), 'proposal'));
  passes(push(listed({ ...page, locator: 'the table of hours' }), 'proposal'));
  passes(push(other({}), 'proposal'));
  passes(push(other({ kind: `k${'a'.repeat(31)}`, ref: 'r'.repeat(2048), why: 'é'.repeat(500) }), 'proposal'));
  exactly(push(listed({ ...page, system: 'web' }), 'proposal'),
    'Remove the member "system" from source 1 of sources.json.\n' +
    '  A source has only kind, ref, container, locator and why.');
  const finds = (entry, text) => exactly(push(other(entry), 'proposal'), text);
  finds({ why: undefined }, 'Write the why of source 1 in sources.json as a text of 1 to 500 ' +
    'characters: it is missing.');
  finds({ why: 'w'.repeat(501) }, 'Write the why of source 1 in sources.json in 1 to 500 ' +
    'characters: it has 501.');
  // A why of only spaces counts as empty in a check. A push keeps the count of the contract,
  // since a person may upload the version.
  exactly(checkProposal(other({ why: '   ' })), 'Write the why of source 1 in sources.json in ' +
    '1 to 500 characters: it has 0.');
  passes(push(other({ why: '   ' }), 'proposal'));
  finds({ ref: 'r'.repeat(2049) }, 'Write the ref of source 1 in sources.json in 1 to 2048 ' +
    'characters: it has 2049.');
  finds({ locator: '' }, 'Write the locator of source 1 in sources.json in 1 to 500 ' +
    'characters: it has 0.');
  finds({ container: 7 }, 'Write the container of source 1 in sources.json as a text of 1 to ' +
    '200 characters: it is a number.');
  finds({ kind: 'Record' }, 'Write the kind of source 1 in sources.json as a lower-case word, ' +
    'such as file.\n  A kind starts with a letter, then letters, digits and hyphens. It is ' +
    '"Record".');
});

test('proposal: a file ref has no .qory/repositories, .. part or machine path', () => {
  const root = fixture(['proposal.md', 'No public page and no file.', '- ../a.ts']);
  write(root, 'sources.json', { sources: [{ kind: 'file', ref: '../a.ts', why: 'A.' }] });
  fails(push(root, 'proposal'), /^Remove the \.\. part from the ref of .* in sources\.json\. The ref is "\.\.\/a\.ts"\.$/);
  write(root, 'sources.json', { sources: [{ kind: 'file', ref: '.qory/repositories/web/a.ts', why: 'A.' }] });
  fails(push(root, 'proposal'), /^Remove \.qory\/repositories from ref of source 1 of sources.json/);
});

// ---- Characters, links and paths ----------------------------------------------------------

test('no refused character, in Markdown and in JSON', () => {
  fails(push(fixture(['spec.md', 'The saved reply', 'The saved\u200b reply']), 'spec'),
    /^Remove the refused character U\+200B from spec.md/);
  fails(push(fixture(['questions.json', 'Which hours apply', 'Which\\u202e hours apply']), 'questions'),
    /^Remove the refused character U\+202E from question of q1/);
});

test('no control character but tab and line feed, and none in a one-line member', () => {
  fails(push(fixture(['decision-record.md', 'The hours stay', 'The \u001b[31mhours stay']), 'decision-record'),
    /^Remove the control character U\+001B from decision-record.md/);
  fails(push(fixture(['questions.json', 'The same hours', 'The same\\u001b hours']), 'questions'),
    /^Remove the control character U\+001B from title of option 1 of q1/);
  fails(push(fixture(['questions.json', '"title": "List it"', '"title": "List\\tit"']), 'questions'),
    /^Remove the control character U\+0009 from title of option 1 of q5/);
  passes(push(fixture(['spec.md', 'The saved reply', 'The\tsaved reply']), 'spec'));
});

test('each link is an absolute https:// address with a plain host', () => {
  const link = (addr) => fixture(['spec.md', 'https://control.example.com/work-items/wi_3h8r5t2w9y6u4p1k', addr]);
  fails(push(link('http://control.example.com/a'), 'spec'), /https:\/\/, never http:\/\//);
  fails(push(link('https://user@control.example.com/a'), 'spec'), /remove the user name/);
  fails(push(link('/work-items/a'), 'spec'), /write an absolute https:\/\/ address/);
  fails(push(link(`https://control.example.com/${'a'.repeat(2050)}`), 'spec'), /2048 characters/);
  passes(push(link('https://control.example.com/a@b\\c'), 'spec'));
});

test('an image only where the skill allows it', () => {
  // A spec allows none, also inside code, as a decision record.
  fails(push(fixture(['spec.md', '- Mockup screen:', '![Reply](reply.svg)\n\n- Mockup screen:']), 'spec'),
    /^Remove `!\[` and `<img` from spec\.md, also inside code\. /);
  const root = fixture();
  fails(push(root, 'proposal', ['proposal.md', 'sources.json']),
    /^Remove the image "delayed-order-reply.svg" from proposal.md/);
});

test('no .qory/repositories and no path of the machine the run is on', () => {
  fails(push(fixture(['spec.md', 'No public page and no file.', '- .qory/repositories/web/a.ts']), 'spec'),
    /^Remove \.qory\/repositories from spec.md/);
  fails(push(fixture(['decision-record.md', 'The ticket has no target.', 'See /tmp/qory-artifacts/in/inputs.json.']), 'decision-record'),
    /^Remove the path of the machine the run is on from decision-record.md\. The path is "\/tmp\/qory-artifacts\/in\/inputs.json." in decision-record.md\.$/);
  passes(push(fixture(['spec.md', 'https://control.example.com/work-items/', 'https://control.example.com/tmp/']), 'spec'));
});

// ---- Output -------------------------------------------------------------------------------

test('each output line is at most 200 characters, with quotes of at most 80 and no control', () => {
  const heading = `### \u001b[2Jscenario 1 ${many(80, 'long')}`;
  const root = fixture(['demo-scenarios.md', '### scenario-1: Read the new hours', heading]);
  const result = push(root, 'demo-scenarios');
  assert.equal(result.status, 1);
  for (const line of result.lines) {
    assert.ok(line.length <= 200, line);
    assert.doesNotMatch(line, /[\u0000-\u001f]/);
  }
  const quoted = result.lines.find((line) => line.startsWith('  The heading is'));
  assert.ok(quoted && /"[^"]{1,80}"/.test(quoted) && quoted.includes('..."'), quoted);
});

test('a file that a version does not have, or a missing main file, is a finding', () => {
  const root = fixture();
  write(root, 'declines.md', 'c4: declined.\n');
  fails(push(root, 'spec', ['spec.md', 'declines.md']), /^Remove declines.md from the files/);
  fails(push(root, 'spec', ['declines.md']), /^Remove declines.md/);
  fails(push(root, 'proposal', ['sources.json']), /^Add proposal.md to the files/);
});

// ---- Arguments and inputs -----------------------------------------------------------------

test('wrong arguments exit 2, with the usage on stderr', () => {
  const root = fixture();
  for (const argv of [
    [],
    ['count', 'spec'],
    ['check', 'mockup', path.join(root, 'spec.md')],
    ['check', '__proto__', path.join(root, 'spec.md')],
    ['check', 'spec'],
    ['report', 'No body', path.join(root, 'a.md')],
    ['report', 'spec-writer'],
    ['starts', 'run-1', 'Spec Writer', '3'],
    ['starts', 'run-1', 'spec-writer', '0'],
    ['starts', 'run-1', 'spec-writer'],
    ['starts', 'spec-writer', '3'],
    ['starts', 'bad run', 'spec-writer', '3'],
    ['starts', '_run', 'spec-writer', '3'],
  ]) {
    const result = call({ cwd: root, artifacts: [root] }, argv);
    assert.equal(result.status, 2, argv.join(' '));
    assert.match(result.err, /Usage: checks.cjs/);
    assert.equal(result.out, '');
  }
});

test('check: a missing file, a file outside the folder or bad JSON exits 3', () => {
  const root = fixture();
  const outside = path.join(tmp, 'outside.md');
  fs.writeFileSync(outside, '## Summary\n\nOne.\n');
  const result = check(root, 'spec', outside);
  assert.equal(result.status, 3);
  assert.match(result.lines[0], /^Name a file under the artifact folder/);
  assert.match(result.lines.at(-1), /^Checked nothing/);
  fs.symlinkSync(outside, path.join(root, 'link.md'));
  assert.equal(check(root, 'spec', path.join(root, 'link.md')).status, 3);
  assert.equal(check(root, 'spec', path.join(root, 'none.md')).status, 3);
  write(root, 'questions.json', '{');
  assert.match(check(root, 'questions', path.join(root, 'questions.json')).out, /does not parse/);
  passes(check(root, 'spec', path.join(root, 'spec.md')));
});

test('with no artifact folder, exit 3 and no stack trace', () => {
  const none = { cwd: tmp, artifacts: [path.join(tmp, 'none'), 'nothing'] };
  const result = call(none, ['starts', 'r1', 'spec-reviewer', '3']);
  assert.equal(result.status, 3);
  assert.match(result.out, /^Pull the work item's artifacts first/);
  fs.writeFileSync(path.join(tmp, 'spec.md'), '## Summary\n\nOne.\n');
  const outside = call(none, ['check', 'spec', path.join(tmp, 'spec.md')]);
  assert.equal(outside.status, 3);
  assert.match(outside.out, /^Name a file under the artifact folder/);
  assert.doesNotMatch(outside.out + outside.err, /at /);
  assert.doesNotMatch(result.out + result.err, /at /);
});

test('check: the second folder, under the working folder, serves outside a run', () => {
  const work = path.join(tmp, `work-${++folders}`);
  fs.mkdirSync(path.join(work, '.qory'), { recursive: true });
  fs.cpSync(fixture(), path.join(work, '.qory', 'artifacts'), { recursive: true });
  const result = call({ cwd: work, artifacts: [path.join(tmp, 'none'), '.qory/artifacts'] },
    ['check', 'spec', path.join(work, '.qory', 'artifacts', 'spec.md')]);
  passes(result);
});

test('check: an index.json that contradicts itself exits 3', () => {
  const root = fixture(['index.json', '"newest_version": 2,', '"newest_version": 3,']);
  const result = check(root, 'spec', path.join(root, 'spec.md'));
  assert.equal(result.status, 3);
  assert.equal(result.lines[0], 'Pull the artifacts again.');
  assert.match(result.lines[1], /^ {2}newest_version of proposal in index.json is 3/);
});

test('check: newest_version leaves out a version of a cancelled run, as the run API sets it',
  () => {
  const cancelled = ['index.json', /"number": 2,/, '"number": 2,\n"cancelled": true,'];
  const current = fixture(cancelled, ['index.json', /"newest_version": 2,/,
    '"newest_version": 1,']);
  passes(check(current, 'spec', path.join(current, 'spec.md')));
  const root = fixture(cancelled);
  const result = check(root, 'spec', path.join(root, 'spec.md'));
  assert.equal(result.status, 3);
  assert.match(result.lines[1], /^ {2}newest_version of proposal in index.json is 2/);
});

test('check: approved_version is the id of a version, as the run API sets it', () => {
  const index = JSON.parse(fs.readFileSync(path.join(TESTDATA, 'index.json'), 'utf8'));
  assert.equal(index.artifacts[0].approved_version, 'av_prop2');
  passes(push(fixture(), 'spec'));
  for (const wrong of ['"av_prop9"', '2']) {
    const root = fixture(['index.json', '"approved_version": "av_prop2",',
      `"approved_version": ${wrong},`]);
    const result = push(root, 'spec');
    assert.equal(result.status, 3, result.out);
    assert.match(result.lines[1], /^ {2}approved_version of proposal in index.json is .*, the id of no/);
  }
});

test('push: files in a separate folder, with the artifact store as the working folder', () => {
  const store = fixture();
  const sent = path.join(tmp, `sent-${++folders}`);
  fs.mkdirSync(sent);
  for (const file of FILES['demo-scenarios']) fs.copyFileSync(path.join(store, file), path.join(sent, file));
  const result = call({ cwd: store, artifacts: [] },
    ['push', 'demo-scenarios', path.join(sent, 'demo-scenarios.md')]);
  passes(result);
  const broken = path.join(sent, 'demo-scenarios.md');
  fs.writeFileSync(broken, fs.readFileSync(broken, 'utf8').replace('Shows: ac-1, ac-2', 'Shows: ac-1'));
  fails(call({ cwd: store, artifacts: [] }, ['push', 'demo-scenarios', broken]), /^Add ac-2/);
  assert.equal(check(store, 'demo-scenarios', broken).status, 3, 'check takes no file outside');
});

test('push: a type that needs no other type checks alone, with no index.json', () => {
  const store = path.join(tmp, `store-${++folders}`);
  fs.mkdirSync(store);
  for (const file of ['proposal.md', 'sources.json', 'delayed-order-reply.svg', 'spec.md', CRITERIA,
    'questions.json']) {
    fs.copyFileSync(path.join(TESTDATA, file), path.join(store, file));
  }
  // A first push adds only open questions with no decision and decided questions. With no
  // version of any output, each about is the work item.
  const data = JSON.parse(fs.readFileSync(path.join(store, 'questions.json'), 'utf8'));
  const first = data.questions.filter((q) => ['q4', 'q6'].includes(q.id))
    .map((q) => ({ ...q, about: { work_item: true } }));
  write(store, 'questions.json', { questions: first });
  for (const type of ['proposal', 'spec', 'acceptance-criteria', 'questions']) passes(push(store, type));
});

test('push: a related type with no version yet is an empty set, never exit 3', () => {
  const store = path.join(tmp, `store-${++folders}`);
  fs.mkdirSync(store);
  for (const file of ['demo-scenarios.md', 'decision-record.md', 'review-comments.json', 'index.json']) {
    fs.copyFileSync(path.join(TESTDATA, file), path.join(store, file));
  }
  fails(push(store, 'demo-scenarios'), /^Remove ac-1 from the Shows: line of scenario-1/);
  fails(push(store, 'review-comments'), /is "q4", which is not there\.$/);
  passes(push(store, 'decision-record'));
});

test('push: a version folder with another name than main', () => {
  const store = fixture();
  fs.renameSync(path.join(store, 'acceptance-criteria', 'main'), path.join(store, 'acceptance-criteria', 'other'));
  passes(push(store, 'demo-scenarios'));
});

// ---- points -------------------------------------------------------------------------------

// checkPoints writes list as points.json of a new fixture and checks it, with PLUGIN for the
// agent names.
function checkPoints(list) {
  const root = fixture();
  write(root, 'points.json', list);
  return call({ cwd: tmp, artifacts: [root], plugin: PLUGIN },
    ['check', 'points', path.join(root, 'points.json')]);
}

const ANSWER = { text: 'The spec does not say which customers see the new price.',
  action: 'answer', question: 'q3' };
const AGAIN = { text: 'The checks script failed on the links of the spec.',
  action: 'run_again' };

test('points: a list of an answer point and a run_again point passes', () => {
  const result = checkPoints([ANSWER, AGAIN]);
  passes(result);
  assert.equal(result.lines.at(-1), 'Checked points (points.json): list, members, texts, characters, ' +
    'actions; 0 findings.');
  // points is no artifact type, so no push takes it.
  const root = fixture();
  write(root, 'points.json', [AGAIN]);
  assert.equal(push(root, 'points', ['points.json']).status, 2);
});

test('points: a run_again point may have a fix, by the rules of a text', () => {
  const FIX = 'Accept the newest submission, or close this work item.';
  passes(checkPoints([{ ...AGAIN, fix: FIX }]));
  fails(checkPoints([{ ...ANSWER, fix: FIX }]), /^Remove fix from point 1: only a point with the action run_again or go_back has one\.$/);
  fails(checkPoints([{ ...AGAIN, fix: `${'a'.repeat(500)}.` }]), /^Write the fix of point 1 as text of 1 to 500 characters\. The fix of point 1 has 501 characters\.$/);
  fails(checkPoints([{ ...AGAIN, fix: '' }]), /^Write the fix of point 1 as text of 1 to 500 characters/);
});

test('points: a run_again point may have variables, 1 to 32 different names', () => {
  const ONE = { text: 'SITE_URL is not set.', action: 'run_again', variables: ['SITE_URL'] };
  passes(checkPoints([ONE]));
  passes(checkPoints([{ ...ONE, variables: Array.from({ length: 32 }, (x, at) => `V_${at}`) }]));
  fails(checkPoints([{ ...ANSWER, variables: ['SITE_URL'] }]), /^Remove variables from point 1: only a point with the action run_again has them\.$/);
  fails(checkPoints([{ ...ONE, action: 'go_back' }]), /^Remove variables from point 1: only a point with the action run_again has them\.$/);
  fails(checkPoints([{ ...ONE, variables: [] }]), /^Set the variables of point 1 to a list of 1 to 32 names\. The variables of point 1 are a list of 0\.$/);
  fails(checkPoints([{ ...ONE, variables: Array.from({ length: 33 }, (x, at) => `V_${at}`) }]), /^Set the variables of point 1 to a list of 1 to 32 names\. The variables of point 1 are a list of 33\.$/);
  fails(checkPoints([{ ...ONE, variables: 'SITE_URL' }]), /^Set the variables of point 1 to a list of 1 to 32 names\. The variables of point 1 are a string\.$/);
  fails(checkPoints([{ ...ONE, variables: ['SITE_URL', 'SITE_URL'] }]), /^Name each variable of point 1 once\. "SITE_URL" is there twice\.$/);
  for (const bad of ['1ST', 'SITE-URL', '', 'A B', 7]) {
    fails(checkPoints([{ ...ONE, variables: ['SITE_URL', bad] }]), /^Set each variable of point 1 to a name of at most 128 letters, digits and _, not first a digit\./);
  }
});

test('points: the list has 1 to 20 points, each an object', () => {
  fails(checkPoints({ points: [AGAIN] }), /^Write points\.json as a JSON list of points: it is an object\.$/);
  fails(checkPoints([]), /^Write 1 to 20 points in points\.json: it has 0\.$/);
  fails(checkPoints(Array(21).fill(AGAIN)), /^Write 1 to 20 points in points\.json: it has 21\.$/);
  fails(checkPoints([AGAIN, 'The checks failed.']), /^Write point 2 of points\.json as an object: it is a string\.$/);
  fails(checkPoints([{ ...AGAIN, why: 'x' }]), /^Remove why from point 1: a point has only text, action, question, fix and variables\.$/);
  const root = fixture();
  write(root, 'points.json', '[');
  const broken = call({ cwd: tmp, artifacts: [root] }, ['check', 'points', path.join(root, 'points.json')]);
  assert.equal(broken.status, 3);
});

test('points: each text is 1 to 500 characters on one line', () => {
  const text = (value) => checkPoints([{ ...AGAIN, text: value }]);
  fails(text(''), /^Write the text of point 1 as text of 1 to 500 characters\. The text of point 1 has 0 characters\.$/);
  fails(text(`${'a'.repeat(490)} b c d e f.`), /^Write the text of point 1 as text of 1 to 500 characters\. The text of point 1 has 501/);
  fails(text('The checks\nfailed.'), /^Remove the control character U\+000A from text of point 1 of points\.json\.$/);
});

test('points: an answer point names an open question, and a run_again point none', () => {
  fails(checkPoints([{ ...ANSWER, action: 'ask' }]), /^Set the action of point 1 to answer, run_again or go_back\. The action of point 1 is "ask"\.$/);
  fails(checkPoints([{ text: ANSWER.text }]), /^Set the action of point 1 to answer, run_again or go_back\. The action of point 1 is missing\.$/);
  const { question, ...noQuestion } = ANSWER;
  assert.equal(question, 'q3');
  fails(checkPoints([noQuestion]), /^Add question to point 1: a point with the action answer has the id of an open question\.$/);
  fails(checkPoints([{ ...ANSWER, question: 'Q3' }]), /^Set the question of point 1 to an id of 1 to 32 lower-case letters, digits and hyphens\. The question of point 1 is "Q3"\.$/);
  fails(checkPoints([{ ...ANSWER, question: 3 }]), / The question of point 1 is 3\.$/);
  // q1 is answered, q2 withdrawn and q6 decided in the testdata, and q9 does not exist.
  for (const id of ['q1', 'q2', 'q6', 'q9']) {
    fails(checkPoints([{ ...ANSWER, question: id }]),
      new RegExp(`^Set the question of point 1 to the id of an open question in questions\\.json\\. "${id}" is none\\.$`));
  }
  fails(checkPoints([{ ...AGAIN, question: 'q3' }]), /^Remove question from point 1: a point with the action run_again has none\.$/);
  // A point go_back has a text, may have a fix and has no question, as a point run_again, and
  // comes with no point answer: qory refuses it with escalate.
  passes(checkPoints([{ ...AGAIN, action: 'go_back' }]));
  passes(checkPoints([{ ...AGAIN, action: 'go_back', fix: 'Change the criterion.' }, AGAIN]));
  fails(checkPoints([{ ...AGAIN, action: 'go_back', question: 'q3' }]), /^Remove question from point 1: a point with the action go_back has none\.$/);
  fails(checkPoints([ANSWER, { ...AGAIN, action: 'go_back' }]), /^Write each go_back point as run_again, or remove the answer points\. A list with an answer point ends with escalate, which takes no go_back point\.$/);
});

test('points: a point states its action', () => {
  // A point with no action names the field and its fix first.
  exactly(checkPoints([{ text: ANSWER.text }]),
    'Set the action of point 1 to answer, run_again or go_back.\n  The action of point 1 is missing.');
  // The point of a criterion that cannot be met, with its id and its text in quotes.
  passes(checkPoints([{ ...ANSWER, text: 'AC-3, "A member exports up to 50,000 rows to CSV", ' +
    'cannot be met as approved: the export service returns at most 10,000 rows.' }]));
});

test('bareId: core alone reads only question ids, and a module gives the other ids', () => {
  const { bareId } = require(path.join(path.dirname(SCRIPT), 'lib', 'markdown.cjs'));
  assert.equal(bareId('The run could not meet AC-3 as approved.'), null);
  assert.equal(bareId('The run could not meet AC-3 as approved.', { prefixes: ['ac'] }), 'AC-3');
  assert.equal(bareId('The answer to q3 is missing.'), 'q3');
  // A prefix of one letter is an id in lower case only: D-1 is also a day, and D-4821 a number.
  for (const text of ['Ship on D-1 of the launch.', 'The order D-4821 is late.', 'Due in Q3.']) {
    assert.equal(bareId(text, { prefixes: ['ac', 'd'] }), null, text);
  }
  assert.equal(bareId('Build d-1 first.', { prefixes: ['ac', 'd'] }), 'd-1');
  assert.equal(bareId('Meet Ac-3 first.', { prefixes: ['ac', 'd'] }), 'Ac-3');
});

test('points: the questions are questions.json at the top, else the newest version', () => {
  const root = fixture();
  const data = JSON.parse(fs.readFileSync(path.join(root, 'questions.json'), 'utf8'));
  data.questions.push({ ...data.questions.find((one) => one.id === 'q3'), id: 'q7' });
  write(root, 'questions.json', data);
  write(root, 'points.json', [{ ...ANSWER, question: 'q7' }]);
  const run = () => call({ cwd: tmp, artifacts: [root] }, ['check', 'points', path.join(root, 'points.json')]);
  passes(run());
  // With no draft, the newest version counts, and it has no q7.
  fs.rmSync(path.join(root, 'questions.json'));
  fails(run(), /"q7" is none\.$/);
});

// ---- report -------------------------------------------------------------------------------

// PLUGIN has the layout of the composed plugin: the agents of modules/core and
// modules/software-factory under agents/, and under skills/ the skill that the reviewers'
// Expected output names and the skill that adds the types of software-factory. qory places it
// at <home>/claude/plugin of a harness home with no inputs.json, as outside a run. RUN_PLUGIN
// is the same folder in a harness home whose inputs.json has the run_id run-1.
const PLUGIN_FOLDER = path.join(tmp, 'plugin');
fs.mkdirSync(path.join(PLUGIN_FOLDER, 'agents'), { recursive: true });
for (const module of ['core', 'software-factory']) {
  fs.cpSync(path.join(MODULES, module, 'agents'), path.join(PLUGIN_FOLDER, 'agents'),
    { recursive: true });
}
fs.cpSync(path.join(MODULES, 'core', 'skills', 'reviewing-drafts'),
  path.join(PLUGIN_FOLDER, 'skills', 'reviewing-drafts'), { recursive: true });
fs.cpSync(path.join(MODULES, 'software-factory', 'skills', 'running-a-software-workflow'),
  path.join(PLUGIN_FOLDER, 'skills', 'running-a-software-workflow'), { recursive: true });
const PLUGIN = composed.pluginAt(path.join(tmp, 'plugin-home'), PLUGIN_FOLDER);
composed.runHome(path.join(tmp, 'run-home'), { run_id: 'run-1' });
const RUN_PLUGIN = composed.pluginAt(path.join(tmp, 'run-home'), PLUGIN_FOLDER);

// homed returns plugin when it is in a harness home, as pluginHome finds it, else plugin placed
// at <home>/claude/plugin of a new harness home with no inputs.json, as outside a run.
const homed = (plugin) => (pluginHome(plugin) ? plugin
  : composed.pluginAt(path.join(tmp, `placed-${++folders}`), plugin));

// inRun writes the inputs.json of the run run-1 into the harness home of plugin, so that the
// calls from plugin are in that run, and returns plugin.
function inRun(plugin) {
  fs.writeFileSync(path.join(pluginHome(plugin), 'inputs.json'),
    JSON.stringify({ qory: { run_id: 'run-1' } }));
  return plugin;
}

test('making-small-changes: each writer of code and each code reviewer loads it', () => {
  const agentText = (name) => fs.readFileSync(path.join(MODULES, 'software-factory', 'agents',
    `${name}.md`), 'utf8');
  // A writer of code is each agent of software-factory that loads changing-code; the code
  // reviewers are those that the card names.
  const writers = fs.readdirSync(path.join(MODULES, 'software-factory', 'agents'))
    .map((file) => file.replace(/\.md$/, ''))
    .filter((name) => agentText(name).includes('${qory:skills/changing-code}'));
  assert.deepEqual(writers.sort(), ['software-debugger', 'software-developer']);
  for (const [name, moment] of [...writers.map((one) => [one, 'before you change code']),
    ['code-reviewer', 'before you write a finding'],
    ['acceptance-reviewer', 'before you write a finding']]) {
    assert.ok(agentText(name).includes(`\n- \${qory:skills/making-small-changes}, ${moment}:`),
      `${name} does not load making-small-changes ${moment}`);
  }
  // A reviewer reports a broken rule of the skill as non-blocking.
  for (const name of ['code-reviewer', 'acceptance-reviewer']) {
    assert.match(agentText(name).replace(/\s+/g, ' '), /A finding on one of these rules is `non-blocking`, unless the finding also breaks a criterion\./);
  }
  // The skill has the nine rules, and the first one makes the approved plan the floor.
  const rules = fs.readFileSync(path.join(MODULES,
    'software-factory/skills/making-small-changes/SKILL.md'), 'utf8');
  assert.deepEqual([...rules.matchAll(/^([0-9]+)\. \*\*/gm)].map((one) => Number(one[1])),
    [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.match(rules, /\n1\. \*\*The approved plan is the floor\.\*\* Build everything that the approved plan lists\. "Small"\n {3}decides how you build each part, never whether\./);
});

test('report: a file outside the reports folder exits 3', () => {
  const root = fixture();
  const result = call({ cwd: tmp, artifacts: [root] }, ['report', 'spec-writer', path.join(root, 'spec.md')]);
  assert.equal(result.status, 3);
  assert.match(result.lines[0], /^Write the report under/);
});

// ---- starts -------------------------------------------------------------------------------

test('starts: counts each start, names the last one, and refuses one past the limit', () => {
  const root = path.join(tmp, `starts-${++folders}`);
  fs.mkdirSync(root);
  const start = (run, name, limit) => call({ cwd: tmp, artifacts: [root] }, ['starts', run, name, limit]);
  const name = 'write-requirements-1-spec-reviewer';
  assert.equal(start('r1', name, '3').out, `${name}: start 1 of 3.\n`);
  assert.equal(start('r1', name, '3').out, `${name}: start 2 of 3.\n`);
  assert.equal(start('r1', name, '3').out, `${name}: start 3 of 3. This is the last start.\n`);
  const past = start('r1', name, '3');
  assert.equal(past.status, 1);
  assert.equal(past.out, `Start no more ${name}: it has had 3 starts, and the limit is 3.\n`);
  assert.equal(start('r1', 'write-requirements', '3').status, 0);
  assert.equal(start('r1', 'shape-reviewer', '1').status, 0);
  assert.equal(start('r1', 'shape-reviewer', '1').out,
    'Start no more shape-reviewer: it has had 1 start, and the limit is 1.\n');
  const counts = JSON.parse(fs.readFileSync(path.join(root, '.reports', 'starts.json'), 'utf8'));
  assert.deepEqual(counts, { counts: { r1: { [name]: 3, 'write-requirements': 1, 'shape-reviewer': 1 } } });
  fs.writeFileSync(path.join(root, '.reports', 'starts.json'), '[');
  assert.equal(start('r1', name, '3').status, 3);
});

test('starts: a count never carries over to another run', () => {
  const root = path.join(tmp, `starts-${++folders}`);
  fs.mkdirSync(root);
  const name = 'write-requirements-1-questions-reviewer';
  const start = (run) => call({ cwd: tmp, artifacts: [root] }, ['starts', run, name, '1']);
  // A run id in a run, and a key that the session makes outside a run.
  assert.equal(start('run_9f4n2').status, 0);
  assert.equal(start('run_9f4n2').status, 1);
  assert.equal(start('local-20261107093000').out, `${name}: start 1 of 1. This is the last start.\n`);
  assert.equal(start('local-20261107093000').status, 1);
  const counts = JSON.parse(fs.readFileSync(path.join(root, '.reports', 'starts.json'), 'utf8'));
  assert.deepEqual(counts, { counts: { run_9f4n2: { [name]: 1 }, 'local-20261107093000': { [name]: 1 } } });
});

test('starts and report take an agent with the prefix of the runtime, and keep the bare name', () => {
  const root = path.join(tmp, `starts-${++folders}`);
  fs.mkdirSync(root);
  const start = (name) => call({ cwd: tmp, artifacts: [root] }, ['starts', 'run-1', name, '3']);
  assert.equal(start('harness:software-developer').out, 'software-developer: start 1 of 3.\n');
  assert.equal(start('write-requirements-1-harness:spec-reviewer').out,
    'write-requirements-1-spec-reviewer: start 1 of 3.\n');
  assert.equal(start('write-requirements-1-spec-reviewer').out,
    'write-requirements-1-spec-reviewer: start 2 of 3.\n');
  const counts = JSON.parse(fs.readFileSync(path.join(root, '.reports', 'starts.json'), 'utf8'));
  assert.deepEqual(counts.counts['run-1'],
    { 'software-developer': 1, 'write-requirements-1-spec-reviewer': 2 });
  // report records the report under the bare agent.
  passes(reportIn(root, 'harness:spec-reviewer', 'spec-reviewer-1.md', CLEAN));
  const recorded = JSON.parse(fs.readFileSync(path.join(root, '.reports', 'results.json'), 'utf8'));
  assert.deepEqual(recorded.reports.map((one) => one.agent), ['spec-reviewer']);
  // The skills name the agent without the prefix, in the file name of a report too.
  const text = (file) => fs.readFileSync(path.join(MODULES, file), 'utf8').replace(/\s+/g, ' ');
  const workflow = text('core/skills/running-a-workflow/SKILL.md');
  assert.ok(workflow.includes('where `<agent>` is the agent\'s name without the runtime\'s ' +
    'prefix, such as `questions-writer`'));
  assert.ok(workflow.includes('`<reviewer>` is the reviewer\'s name without the prefix of ' +
    'the runtime'));
  assert.ok(workflow.includes('under a higher workflow the number that its `starts` printed, ' +
    'such as `<workflow>-2-<reviewer>` for the second follow of `<workflow>`.'));
  assert.ok(text('software-factory/skills/workflow-implement-fast-track/SKILL.md').includes(
    '`<agent>` is the name of the agent that you start, without the prefix of the runtime'));
});

test('starts: a name may end with the id of a source of feedback, as analyze-feedback builds it', () => {
  const skill = fs.readFileSync(path.join(MODULES,
    'software-factory/skills/workflow-analyze-feedback/SKILL.md'), 'utf8').replace(/\s+/g, ' ');
  assert.ok(skill.includes('with `analyze-feedback-<n>-<reviewer>-<decision>` as `<name>`'));
  const root = path.join(tmp, `starts-${++folders}`);
  fs.mkdirSync(root);
  const start = (name) => call({ cwd: tmp, artifacts: [root] }, ['starts', 'run-1', name, '3']);
  // The longest id of a source, and a comment with no id; each decision has its own count.
  const long = `analyze-feedback-1-scenario-reviewer-rc_${'k'.repeat(32)}`;
  const comment = 'analyze-feedback-1-scenario-reviewer-cm_0123456789abcdef';
  assert.equal(start(long).out, `${long}: start 1 of 3.\n`);
  assert.equal(start(comment).out, `${comment}: start 1 of 3.\n`);
  assert.equal(start('analyze-feedback-1-harness:scenario-reviewer-cm_0123456789abcdef').out,
    `${comment}: start 2 of 3.\n`);
  const counts = JSON.parse(fs.readFileSync(path.join(root, '.reports', 'starts.json'), 'utf8'));
  assert.deepEqual(counts.counts['run-1'], { [long]: 1, [comment]: 2 });
  assert.equal(start(`analyze-feedback-1-scenario-reviewer-rc_${'k'.repeat(100)}`).status, 2);
  // A long name that the prefix pattern could take apart in many ways is refused at once.
  const began = Date.now();
  assert.equal(start('a-1-'.repeat(50000)).status, 2);
  assert.ok(Date.now() - began < 1000, `${Date.now() - began} ms`);
});

test('starts: a count that is not a whole number of 0 or more exits 3', () => {
  const root = path.join(tmp, `starts-${++folders}`);
  fs.mkdirSync(path.join(root, '.reports'), { recursive: true });
  const file = path.join(root, '.reports', 'starts.json');
  for (const counts of [{ r1: { a: -1 } }, { r1: { a: 1.5 } }, { r1: { a: '2' } }, { r2: { b: null } },
    { r1: 3 }, []]) {
    fs.writeFileSync(file, JSON.stringify({ counts }));
    const result = call({ cwd: tmp, artifacts: [root] }, ['starts', 'r1', 'a', '9']);
    assert.equal(result.status, 3, JSON.stringify(counts));
    assert.match(result.lines[0], /^Write counts in .*starts.json as an object of runs/);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { counts }, 'the file stays as it is');
  }
});

// startsChild runs starts in a new process, with root as the artifact folder, and resolves to
// its exit status and output. With at, a time in ms, the process loads the script and then
// waits until that time, so that calls of several processes start at the same moment.
function startsChild(root, argv, at = 0) {
  const { spawn } = require('node:child_process');
  const deps = `{ cwd: ${JSON.stringify(tmp)}, artifacts: [${JSON.stringify(root)}], ` +
    `firstLine: ${CHILD} }`;
  const code = `const { main } = require(${JSON.stringify(SCRIPT)}); ` +
    `while (Date.now() < ${at}) {} ` +
    `process.exitCode = main(${JSON.stringify(['starts', ...argv])}, ${deps});`;
  const first = watch();
  return new Promise((resolve) => {
    const proc = spawn(process.execPath, ['-e', code],
      { stdio: ['ignore', 'pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    let lines = '';
    proc.stdout.on('data', (data) => { out += data; });
    proc.stderr.on('data', (data) => { out += data; err += data; });
    proc.stdio[3].on('data', (data) => { lines += data; });
    proc.on('close', (status) => resolve({ status, out, err, lines }));
  }).then(({ status, out, err, lines }) => {
    first.read(lines);
    first.check(status, err);
    return { status, out };
  });
}

test('starts: starts at once in several processes count each start once', async () => {
  const root = path.join(tmp, `starts-${++folders}`);
  fs.mkdirSync(root);
  const reviewers = ['a-reviewer', 'b-reviewer', 'c-reviewer', 'd-reviewer'];
  // Four starts of each reviewer, all at once: three pass and the fourth exits 1.
  const calls = reviewers.flatMap((reviewer) => [1, 2, 3, 4].map(() => reviewer));
  const results = await Promise.all(calls.map((reviewer) =>
    startsChild(root, ['r1', reviewer, '3'])));
  for (const reviewer of reviewers) {
    const mine = results.filter((_, at) => calls[at] === reviewer);
    assert.deepEqual(mine.map((one) => one.status).sort(), [0, 0, 0, 1], JSON.stringify(mine));
    assert.deepEqual(mine.filter((one) => one.status === 0).map((one) => one.out).sort(), [
      `${reviewer}: start 1 of 3.\n`,
      `${reviewer}: start 2 of 3.\n`,
      `${reviewer}: start 3 of 3. This is the last start.\n`,
    ]);
    assert.equal(mine.find((one) => one.status === 1).out,
      `Start no more ${reviewer}: it has had 3 starts, and the limit is 3.\n`);
  }
  // Three starts of each of eight reviewers, all at once in another run: all 24 count.
  const eight = 'abcdefgh'.split('').map((letter) => `${letter}-reviewer`);
  const more = await Promise.all(eight.flatMap((reviewer) => [1, 2, 3].map(() =>
    startsChild(root, ['r2', reviewer, '3']))));
  assert.deepEqual(more.filter((one) => one.status !== 0), []);
  assert.equal(more.filter((one) => one.out.endsWith('This is the last start.\n')).length, 8);
  const counts = JSON.parse(fs.readFileSync(path.join(root, '.reports', 'starts.json'), 'utf8'));
  assert.deepEqual(counts, {
    counts: {
      r1: Object.fromEntries(reviewers.map((reviewer) => [reviewer, 3])),
      r2: Object.fromEntries(eight.map((reviewer) => [reviewer, 3])),
    },
  });
  assert.deepEqual(fs.readdirSync(path.join(root, '.reports')), ['starts.json']);
});

test('starts: a lock that stays exits 3 with a line to report it, and a stale lock is removed', () => {
  const { spawnSync } = require('node:child_process');
  const { plainLine } = require('../modules/core/skills/running-a-workflow/lib/base.cjs');
  const root = path.join(tmp, `starts-${++folders}`);
  const reports = path.join(root, '.reports');
  const lock = path.join(reports, 'starts.json.lock');
  fs.mkdirSync(reports, { recursive: true });
  const start = () => call({ cwd: tmp, artifacts: [root], lockWait: 50 },
    ['starts', 'r1', 'code-reviewer', '3']);
  // A lock of a process that runs stays, also when it is old, and so does an empty lock 1 s
  // old, whose call may still write its id. After the wait, the call exits 3.
  const old = new Date(Date.now() - 60000);
  const recent = new Date(Date.now() - 1000);
  for (const [text, time] of [[String(process.pid), old], ['', recent]]) {
    fs.writeFileSync(lock, text);
    fs.utimesSync(lock, time, time);
    const result = start();
    assert.equal(result.status, 3, result.out);
    assert.deepEqual(result.lines.slice(0, 2), [
      'Report to a member: checks.cjs starts cannot run, because its lock file still exists.',
      `  ${plainLine(`${lock} still exists after 0.05 s of tries.`)}`,
    ]);
    assert.equal(fs.readFileSync(lock, 'utf8'), text);
    assert.deepEqual(fs.readdirSync(reports), ['starts.json.lock']);
  }
  // An empty lock older than 5 s, of a call that was killed before it wrote its id, is
  // removed.
  fs.writeFileSync(lock, '');
  fs.utimesSync(lock, old, old);
  assert.equal(start().out, 'code-reviewer: start 1 of 3.\n');
  assert.deepEqual(fs.readdirSync(reports), ['starts.json']);
  // A lock with the id of a process that no longer runs is removed.
  const dead = spawnSync(process.execPath, ['-e', '']).pid;
  assert.throws(() => process.kill(dead, 0), { code: 'ESRCH' });
  fs.writeFileSync(lock, String(dead));
  assert.equal(start().out, 'code-reviewer: start 2 of 3.\n');
  assert.deepEqual(fs.readdirSync(reports), ['starts.json']);
  // A break file of a call that was killed while it removed a stale lock stays until it is
  // older than 5 s; then the next call removes it, and the stale lock after it.
  fs.writeFileSync(lock, String(dead));
  fs.writeFileSync(`${lock}.break`, '');
  assert.equal(start().status, 3);
  fs.utimesSync(`${lock}.break`, old, old);
  assert.equal(start().out, 'code-reviewer: start 3 of 3. This is the last start.\n');
  assert.deepEqual(fs.readdirSync(reports), ['starts.json']);
});

test('withLock: a stale lock that is back on every try ends after the wait', () => {
  const { spawnSync } = require('node:child_process');
  const { withLock } = require('../modules/core/skills/running-a-workflow/lib/base.cjs');
  const root = path.join(tmp, `lock-${++folders}`);
  fs.mkdirSync(root, { recursive: true });
  const file = path.join(root, 'starts.json');
  const lock = `${file}.lock`;
  const dead = spawnSync(process.execPath, ['-e', '']).pid;
  assert.throws(() => process.kill(dead, 0), { code: 'ESRCH' });
  // Each try to make the lock finds a new lock of a process that no longer runs, so each
  // removal of the stale lock succeeds. After 100 tries, the stub throws ELOOP, which
  // withLock reports as a lock that cannot be made.
  const openSync = fs.openSync;
  let tries = 0;
  fs.openSync = (target, flags, ...rest) => {
    if (target !== lock || flags !== 'wx') return openSync(target, flags, ...rest);
    tries += 1;
    if (tries > 100) throw Object.assign(new Error('too many tries'), { code: 'ELOOP' });
    const handle = openSync(lock, 'w');
    fs.writeSync(handle, String(dead));
    fs.closeSync(handle);
    throw Object.assign(new Error('the lock exists'), { code: 'EEXIST' });
  };
  try {
    assert.throws(() => withLock({ lockWait: 0 }, file, 'starts', () => assert.fail('work ran')),
      { message: 'Report to a member: checks.cjs starts cannot run, because its lock file still exists.' });
  } finally {
    fs.openSync = openSync;
  }
  assert.equal(tries, 1);
  assert.deepEqual(fs.readdirSync(root), []);
});

test('starts: with a stale lock, starts at once in several processes count each once', async () => {
  const { spawnSync } = require('node:child_process');
  for (let round = 0; round < 5; round += 1) {
    const root = path.join(tmp, `starts-${++folders}`);
    const reports = path.join(root, '.reports');
    fs.mkdirSync(reports, { recursive: true });
    const dead = spawnSync(process.execPath, ['-e', '']).pid;
    fs.writeFileSync(path.join(reports, 'starts.json.lock'), String(dead));
    const at = Date.now() + 600;
    const results = await Promise.all(Array.from({ length: 12 }, () =>
      startsChild(root, ['r1', 'x-reviewer', '99'], at)));
    assert.deepEqual(results.filter((one) => one.status !== 0), []);
    assert.deepEqual(results.map((one) => one.out).sort(), Array.from({ length: 12 },
      (_, at) => `x-reviewer: start ${at + 1} of 99.\n`).sort());
    const counts = JSON.parse(fs.readFileSync(path.join(reports, 'starts.json'), 'utf8'));
    assert.deepEqual(counts, { counts: { r1: { 'x-reviewer': 12 } } });
    assert.deepEqual(fs.readdirSync(reports), ['starts.json']);
  }
});

test('starts: --subject is no form of starts, and a wrong name or count exits 2', () => {
  const root = path.join(tmp, `starts-${++folders}`);
  fs.mkdirSync(root);
  const start = (...argv) => call({ cwd: tmp, artifacts: [root] }, ['starts', 'r1', ...argv]);
  for (const [argv, why] of [
    [['code-reviewer', '--subject', 'change'], /^Give starts a run, a name and a limit of 1 to 99\.\n/],
    [['Bad Name', '3'], /^Give a name of at most 128 lower-case letters, digits, hyphens and underscores\.\n  The argument is Bad Name\.\n/],
    [['code-reviewer'], /^Give starts a run, a name and a limit of 1 to 99\.\n/],
    [['code-reviewer', '0'], /^Give starts a run, a name and a limit of 1 to 99\.\n/],
  ]) {
    const result = start(...argv);
    assert.equal(result.status, 2, argv.join(' '));
    assert.match(result.err, why);
  }
  assert.equal(fs.existsSync(path.join(root, '.reports', 'starts.json')), false);
});

// ---- panel --------------------------------------------------------------------------------

// panelSetup writes a harness home with roles.json: a single role first, which the panel
// leaves out, then one member row per entry of members, [agent, paths]. It writes files, one
// path per line, as the file of the change, and returns the deps of a call from the plugin
// folder <home>/modules/core, with free and size as the free bytes and the bytes of the
// working folder. under is the folder of the home. The env of the call has a
// QORY_HARNESS_HOME of a decoy home whose roles.json has no group, so a call that read it
// would stop.
function panelSetup({
  members, files = ['src/app.py'], free = 100 * 2 ** 30, size = 2 ** 20, roles, under = tmp,
}) {
  const root = path.join(under, `panel-${++folders}`);
  const home = path.join(root, 'home');
  const work = path.join(root, 'work');
  fs.mkdirSync(path.join(home, 'modules'), { recursive: true });
  fs.symlinkSync(path.join(MODULES, 'core'), path.join(home, 'modules', 'core'));
  fs.mkdirSync(path.join(work, '.git'), { recursive: true });
  const decoy = path.join(root, 'decoy');
  fs.mkdirSync(decoy);
  fs.writeFileSync(path.join(decoy, 'roles.json'), JSON.stringify({ roles: [] }));
  const rows = [{ role: 'agents/developer', agent: 'software-developer', from: 'base' },
    ...members.map(([agent, paths]) => ({
      role: 'agents/reviewers', agent, from: 'provides factory', group: true,
      ...(paths ? { paths } : {}),
    }))];
  fs.writeFileSync(path.join(home, 'roles.json'), roles ?? JSON.stringify({ roles: rows }));
  fs.writeFileSync(path.join(work, 'files.txt'), files.map((one) => `${one}\n`).join(''));
  return {
    home,
    work,
    deps: {
      cwd: work,
      artifacts: [],
      plugin: path.join(home, 'modules', 'core'),
      env: { ...process.env, QORY_HARNESS_HOME: decoy },
      freeBytes: () => free,
      folderBytes: () => size,
    },
  };
}

const FIVE = ['a-reviewer', 'b-reviewer', 'c-reviewer', 'd-reviewer', 'e-reviewer'];

const { folderBytes } = require('../modules/core/skills/running-a-workflow/verbs/panel.cjs');

const panelCall = (deps, names, ...more) => call(deps,
  ['panel', '--names', names.join(', '), ...(more.includes('--files') ? [] : ['--files', 'files.txt']), ...more]);

test('panel: a fifth reviewer waits for a free place, and --after starts it', () => {
  const { deps } = panelSetup({ members: FIVE.map((agent) => [agent]) });
  const names = FIVE.map((agent) => `harness:${agent}`);
  const first = panelCall(deps, names);
  assert.equal(first.status, 0, first.out);
  assert.deepEqual(first.lines, [
    'Start: harness:a-reviewer, 1 file of the change.',
    'Start: harness:b-reviewer, 1 file of the change.',
    'Start: harness:c-reviewer, 1 file of the change.',
    'Start: harness:d-reviewer, 1 file of the change.',
    'Wait: harness:e-reviewer, 1 file of the change.',
    '  The member has no free place.',
    'Run panel again with --after 4 when the 4 members above have returned: 1 waits for a ' +
      'free place.',
    'Checked the group reviewers: 5 members, 5 with a file of the change, 4 places; the disk ' +
      'has 100.0 GiB free, and each member needs 2 MiB.',
  ]);
  const second = panelCall(deps, names, '--after', '4');
  assert.equal(second.status, 0, second.out);
  assert.deepEqual(second.lines, [
    'Start: harness:e-reviewer, 1 file of the change.',
    'Checked the group reviewers: 5 members, 5 with a file of the change, 1 place; the disk ' +
      'has 100.0 GiB free, and each member needs 2 MiB.',
  ]);
  const done = panelCall(deps, names, '--after', '5');
  assert.equal(done.status, 0);
  assert.deepEqual(done.lines, ['Checked the group reviewers: 5 members, 5 with a file of the change, all started.']);
});

test('panel: the disk sets fewer places, and none exits 1', () => {
  const members = FIVE.map((agent) => [agent]);
  const size = 2 ** 30;
  const two = panelSetup({ members, free: 5 * size, size });
  const result = panelCall(two.deps, FIVE);
  assert.equal(result.status, 0, result.out);
  assert.equal(result.lines.filter((line) => line.startsWith('Start: ')).length, 2);
  assert.equal(result.lines.filter((line) => line.startsWith('Wait: ')).length, 3);
  assert.match(result.out, /Run panel again with --after 2 when the 2 members above have returned: 3 wait for a free place\./);
  const none = panelSetup({ members, free: size, size });
  const full = panelCall(none.deps, FIVE);
  assert.equal(full.status, 1, full.out);
  assert.deepEqual(full.lines.slice(0, 2), [
    'Start no member, and end the run as "Failures" lists: the disk has no room.',
    '  The disk has 1.0 GiB free, and each member needs 2.0 GiB, twice the size of the copy of ' +
      'the working folder for a reviewer.',
  ]);
  assert.equal(full.lines.filter((line) => line.startsWith('Wait: ')).length, 5);
  assert.match(full.lines.at(-1), /, 0 places; /);
  const empty = panelSetup({ members, free: 0, size: 0 });
  assert.equal(panelCall(empty.deps, FIVE).lines.filter((line) => line.startsWith('Start: ')).length, 4);
});

test('panel: the disk of the working folder, without a caller\'s numbers', () => {
  const { deps, work } = panelSetup({ members: [['a-reviewer']] });
  delete deps.freeBytes;
  fs.mkdirSync(path.join(work, 'sub'));
  fs.writeFileSync(path.join(work, 'a'), 'x'.repeat(1000));
  fs.writeFileSync(path.join(work, 'sub', 'b'), 'x'.repeat(2000));
  const big = path.join(tmp, `big-${++folders}`);
  fs.writeFileSync(big, 'x'.repeat(100000));
  fs.symlinkSync(big, path.join(work, 'link'));
  const bytes = folderBytes(work);
  assert.ok(bytes >= 3000 && bytes < 100000, String(bytes));
  // From a folder under the top, the folder with .git, the size check reads the top.
  const used = [];
  deps.folderBytes = (top) => {
    used.push(top);
    return folderBytes(top);
  };
  fs.copyFileSync(path.join(work, 'files.txt'), path.join(work, 'sub', 'files.txt'));
  const top = panelCall({ ...deps, cwd: path.join(work, 'sub') }, ['a-reviewer']);
  assert.equal(top.status, 0, top.out);
  assert.equal(top.lines[0], 'Start: a-reviewer, 1 file of the change.');
  assert.deepEqual(used, [work]);
  // With no folder that has .git, the size check reads the working directory.
  const plain = path.join(tmp, `plain-${++folders}`);
  fs.mkdirSync(plain);
  fs.copyFileSync(path.join(work, 'files.txt'), path.join(plain, 'files.txt'));
  used.length = 0;
  assert.equal(panelCall({ ...deps, cwd: plain }, ['a-reviewer']).status, 0);
  assert.deepEqual(used, [plain]);
});

test('panel: the size check leaves out a folder it cannot read and another device', () => {
  const root = path.join(tmp, `size-${++folders}`);
  fs.mkdirSync(path.join(root, 'shut'), { recursive: true });
  fs.mkdirSync(path.join(root, 'other'));
  fs.writeFileSync(path.join(root, 'a'), 'x'.repeat(1000));
  fs.writeFileSync(path.join(root, 'shut', 'b'), 'x'.repeat(2000));
  fs.writeFileSync(path.join(root, 'other', 'c'), 'x'.repeat(4000));
  assert.equal(folderBytes(root), 7000);
  fs.chmodSync(path.join(root, 'shut'), 0o000);
  try {
    if (process.getuid && process.getuid() !== 0) assert.equal(folderBytes(root), 5000);
  } finally {
    fs.chmodSync(path.join(root, 'shut'), 0o755);
  }
  // An lstat that puts the folder other on another device.
  const lstat = (file) => {
    const stats = fs.lstatSync(file);
    if (file !== path.join(root, 'other')) return stats;
    return Object.assign(Object.create(Object.getPrototypeOf(stats)), stats, { dev: stats.dev + 1 });
  };
  assert.equal(folderBytes(root, { lstat }), 3000);
});

test('panel: the size check counts the copy of a reviewer: no .git, no top .qory', () => {
  const root = path.join(tmp, `size-${++folders}`);
  for (const folder of ['.git/objects', 'sub/.git', '.qory/artifacts', 'node_modules/x', 'sub/.qory']) {
    fs.mkdirSync(path.join(root, folder), { recursive: true });
  }
  fs.writeFileSync(path.join(root, 'a'), 'x'.repeat(1000));
  fs.writeFileSync(path.join(root, '.git', 'objects', 'pack'), 'x'.repeat(50000));
  // A submodule or a worktree has a file .git, and the copy has none.
  fs.writeFileSync(path.join(root, 'sub', '.git', 'HEAD'), 'x'.repeat(20000));
  fs.writeFileSync(path.join(root, 'sub', 'b'), 'x'.repeat(2000));
  fs.mkdirSync(path.join(root, 'mod'));
  fs.writeFileSync(path.join(root, 'mod', '.git'), 'x'.repeat(30000));
  fs.writeFileSync(path.join(root, '.qory', 'artifacts', 'c'), 'x'.repeat(40000));
  // The copy keeps the folders that .gitignore files ignore, node_modules among them, and a
  // .qory below the top.
  fs.writeFileSync(path.join(root, 'node_modules', 'x', 'd'), 'x'.repeat(4000));
  fs.writeFileSync(path.join(root, 'sub', '.qory', 'e'), 'x'.repeat(8000));
  assert.equal(folderBytes(root), 15000);
});

test('panel: a member starts only when its paths match a file of the change', () => {
  const { deps } = panelSetup({
    members: [['code-reviewer'], ['python-reviewer', ['**/*.py', 'pyproject.toml']], ['rust-reviewer', ['**/*.rs']]],
    files: ['src/app.py', 'sub/pyproject.toml', 'README.md'],
  });
  const result = panelCall(deps, ['code-reviewer', 'python-reviewer', 'rust-reviewer']);
  assert.equal(result.status, 0, result.out);
  assert.deepEqual(result.lines.slice(0, 3), [
    'Skip: rust-reviewer: no file of the change matches its paths.',
    'Start: code-reviewer, 3 files of the change.',
    'Start: python-reviewer, 1 file of the change.',
  ]);
  assert.match(result.lines.at(-1), /^Checked the group reviewers: 3 members, 2 with a file of the change, 2 places;/);
});

// The reviewers of security, data and failures are members of the group role reviewers, each
// with the paths of its agent file. qory writes those paths into roles.json; the tests read
// them from the real files, so a change to a glob in a file changes these tests. The value of
// paths is a list of JSON strings, which JSON.parse reads.
const GROUP = ['security-reviewer', 'data-reviewer', 'failure-reviewer'];
const groupPaths = (agent) => {
  const text = fs.readFileSync(path.join(MODULES, 'software-factory', 'agents', `${agent}.md`), 'utf8');
  const list = /^paths: (\[[^\]]*\n\])$/m.exec(text.split('\n---\n')[0]);
  assert.ok(list, `${agent}: paths is a list of JSON strings in the front matter`);
  return JSON.parse(list[1]);
};
const groupStarts = (files) => {
  const { deps } = panelSetup({ members: GROUP.map((agent) => [agent, groupPaths(agent)]), files });
  const result = panelCall(deps, GROUP);
  assert.equal(result.status, 0, result.out);
  return result.lines.filter((line) => line.startsWith('Start: '))
    .map((line) => /^Start: ([a-z-]+),/.exec(line)[1]);
};

test('panel: the group of the security, data and failure reviewers starts only for its paths', () => {
  for (const [files, started] of [
    // A migration file starts the data reviewer, in the folders and formats that repositories use.
    [['db/migrate/20261119120000_add_orders.rb'], ['data-reviewer']],
    [['priv/repo/migrations/20261119120000_add_orders.exs'], ['data-reviewer']],
    [['migrations/0002_add_orders.sql'], ['data-reviewer']],
    [['app/models/order.rb'], ['data-reviewer']],
    [['prisma/schema.prisma'], ['data-reviewer']],
    // A text file starts none of the three.
    [['README.md'], []],
    [['notes.txt'], []],
    [['docs/guide.md', 'CHANGELOG.md', 'LICENSE'], []],
    // The security reviewer: authentication, input from outside, dependencies, CI workflows.
    [['src/auth/login.js'], ['security-reviewer']],
    [['config/secrets.yml'], ['security-reviewer']],
    [['package-lock.json'], ['security-reviewer']],
    [['.github/workflows/ci.yml'], ['security-reviewer']],
    [['app/controllers/invoices_controller.rb'], ['security-reviewer']],
    // The failure reviewer: errors, retries, timeouts, queues, jobs and workers.
    [['src/jobs/send_receipt.js'], ['failure-reviewer']],
    [['lib/retry.go'], ['failure-reviewer']],
    [['app/workers/export.py'], ['failure-reviewer']],
    // The globs list the usual case of a name, so a name in PascalCase starts its reviewer too.
    [['src/PasswordEncoder.java'], ['security-reviewer']],
    [['src/Models/Order.cs'], ['data-reviewer']],
    [['src/RetryPolicy.cs'], ['failure-reviewer']],
    // shortcut: a glob has no form that leaves a file out, so a text file in a listed folder or
    // with a listed name starts the reviewer of that glob. Replace the globs when this costs a
    // review.
    [['docs/api/guide.md'], ['security-reviewer']],
    [['migrations/README.md'], ['data-reviewer']],
    [['docs/errors.md'], ['failure-reviewer']],
    // Folders and names of the usual layouts: containers, infrastructure code, middleware.
    [['Dockerfile'], ['security-reviewer']],
    [['docker-compose.yml'], ['security-reviewer']],
    [['terraform/main.tf'], ['security-reviewer']],
    [['k8s/deploy.yaml'], ['security-reviewer']],
    [['pkg/jwt/verify.go'], ['security-reviewer']],
    [['src/middleware/guard.ts'], ['security-reviewer']],
    [['internal/httpx/ratelimit.go'], ['security-reviewer']],
    [['src/hash/hash.go'], ['security-reviewer']],
    [['src/AuthService.ts'], ['security-reviewer']],
    [['auth_service.py'], ['security-reviewer']],
    [['db/changelog/001.xml'], ['data-reviewer']],
    [['db/changelog/001.yaml'], ['data-reviewer']],
    [['internal/store/schema.go'], ['data-reviewer']],
    [['sqlc.yaml'], ['data-reviewer']],
    [['src/models.ts'], ['data-reviewer']],
    [['src/model.ts'], ['data-reviewer']],
    [['src/worker.go'], ['failure-reviewer']],
    [['src/jobs.rb'], ['failure-reviewer']],
    [['src/consumer/handler.go'], ['failure-reviewer']],
    [['app/tasks/send.py'], ['failure-reviewer']],
    [['celery.py'], ['failure-reviewer']],
    [['sidekiq.yml'], ['failure-reviewer']],
    [['src/http/client.go'], ['failure-reviewer']],
    [['httpclient.go'], ['failure-reviewer']],
    // Names that look like the words and are no code of the area start none.
    [['lexer/token.go'], []],
    [['design/tokens.json', 'tokens.css'], []],
    [['test/fixtures/session.json'], []],
    [['error_page.html', 'sample_error.png'], []],
    [['src/Client.tsx'], []],
    [['SECURITY.md', 'CONTRIBUTING.md', 'robots.txt', 'db/seeds.rb', 'docs/migrations.md'], []],
    // A change in several areas starts each reviewer once, in the order of the group.
    [['src/auth/login.js', 'db/migrate/20261119120000_add_orders.rb', 'src/jobs/send_receipt.js', 'README.md'],
      GROUP],
  ]) assert.deepEqual(groupStarts(files), started, files.join(', '));
});

test('panel: a change of text files only starts none of the three reviewers', () => {
  const { deps } = panelSetup({
    members: GROUP.map((agent) => [agent, groupPaths(agent)]), files: ['README.md', 'notes.txt'],
  });
  const result = panelCall(deps, GROUP);
  assert.equal(result.status, 0, result.out);
  assert.deepEqual(result.lines, [
    'Skip: security-reviewer: no file of the change matches its paths.',
    'Skip: data-reviewer: no file of the change matches its paths.',
    'Skip: failure-reviewer: no file of the change matches its paths.',
    'Checked the group reviewers: 3 members, none with a file of the change.',
  ]);
});

test('panel: a change with no file starts no member and reads no disk', () => {
  const { deps } = panelSetup({ members: [['a-reviewer'], ['b-reviewer', ['*.md']]], files: [] });
  deps.freeBytes = () => { throw new Error('the disk is read'); };
  const result = panelCall(deps, ['a-reviewer', 'b-reviewer']);
  assert.equal(result.status, 0, result.out);
  assert.deepEqual(result.lines, [
    'Skip: a-reviewer: no file of the change matches its paths.',
    'Skip: b-reviewer: no file of the change matches its paths.',
    'Checked the group reviewers: 2 members, none with a file of the change.',
  ]);
});

// previousOf writes the file of qory.review_session.previous_findings in work with a finding
// of each row, [id, reviewer, state], and returns its path.
function previousOf(work, rows) {
  const file = path.join(work, 'previous.json');
  fs.writeFileSync(file, JSON.stringify({ round: 2, findings: rows.map(([id, name, state]) => ({
    id, stage: 'review', source: { kind: 'reviewer', name }, severity: 'blocking', state,
    quote: 'q', problem: 'p', fix: 'f', proof: 'failing input: x.', point: `Point ${id}.`,
    disputed: false, replies: [] })) }));
  return file;
}

test('panel --previous: a member with an open finding starts whatever its paths', () => {
  const { deps, work } = panelSetup({
    members: [['code-reviewer'], ['security-reviewer', ['**/*.rs']],
      ['data-reviewer', ['**/*.sql']], ['rust-reviewer', ['**/*.go']]],
    files: ['src/app.py'],
  });
  // data-reviewer's finding was closed by a run, and test-reviewer is not a member of the group.
  const previous = previousOf(work, [['f1', 'security-reviewer', 'open'],
    ['f2', 'data-reviewer', 'fixed'], ['f3', 'test-reviewer', 'open'],
    ['f4', 'code-reviewer', 'open'], ['f5', 'code-reviewer', 'open']]);
  const result = panelCall(deps, ['code-reviewer', 'security-reviewer', 'data-reviewer',
    'rust-reviewer'], '--previous', previous);
  assert.equal(result.status, 0, result.out);
  assert.deepEqual(result.lines.slice(0, 4), [
    'Skip: data-reviewer: no file of the change matches its paths.',
    'Skip: rust-reviewer: no file of the change matches its paths.',
    'Start: code-reviewer, 1 file of the change, 2 open findings.',
    'Start: security-reviewer, 0 files of the change, 1 open finding.',
  ]);
  assert.match(result.lines.at(-1), new RegExp('^Checked the group reviewers: 4 members, 2 with ' +
    'a file of the change or an open finding, 2 places;'));
  // Without --previous, security-reviewer is skipped.
  const plain = panelCall(deps, ['code-reviewer', 'security-reviewer', 'data-reviewer',
    'rust-reviewer']);
  assert.match(plain.out, /Skip: security-reviewer: no file of the change matches its paths\./);
  // --after counts security-reviewer, a member with only an open finding.
  const names = ['code-reviewer', 'security-reviewer', 'data-reviewer', 'rust-reviewer'];
  assert.equal(panelCall(deps, names, '--previous', previous, '--after', '2').status, 0);
  const over = panelCall(deps, names, '--previous', previous, '--after', '3');
  assert.equal(over.status, 3, over.out);
  assert.match(over.out + over.err, /Pass --after a count of at most 2: it is 3\.\n  2 members /);
  // A --previous file that cannot be read stops the panel.
  const missing = panelCall(deps, ['code-reviewer', 'security-reviewer', 'data-reviewer',
    'rust-reviewer'], '--previous', path.join(work, 'absent.json'));
  assert.equal(missing.status, 3, missing.out);
  assert.match(missing.out + missing.err, /Give --previous the file of qory\.review_session/);
});

test('panel: a file of the change separated by NUL, with ./ and twice, counts once', () => {
  const { deps, work } = panelSetup({ members: [['a-reviewer']] });
  fs.writeFileSync(path.join(work, 'files.txt'), 'src/a b.py\0./src/a b.py\0lib/c.py\0');
  const result = panelCall(deps, ['a-reviewer']);
  assert.equal(result.lines[0], 'Start: a-reviewer, 2 files of the change.');
});

test('panel: the names pair with the members by position', (t) => {
  // The lines of this test contain the path of roles.json, and the script cuts a line at 200
  // characters. A temporary folder of macOS has about 50 characters, so the home goes in a
  // folder of /tmp, which keeps each line under the cut.
  const under = fs.realpathSync(fs.mkdtempSync('/tmp/checks-'));
  t.after(() => fs.rmSync(under, { recursive: true, force: true }));
  const { deps } = panelSetup({ members: [['code-reviewer'], ['test-reviewer']], under });
  assert.equal(panelCall(deps, ['code-reviewer', 'test-reviewer']).status, 0);
  assert.equal(panelCall(deps, ['harness:code-reviewer', 'harness:test-reviewer']).status, 0);
  const swapped = panelCall(deps, ['harness:test-reviewer', 'harness:code-reviewer']);
  assert.equal(swapped.status, 3, swapped.out);
  assert.equal(swapped.lines[0], 'Pass panel the names of the group in the order of roles.json.');
  assert.match(swapped.lines[1], /^  Name 1, "harness:test-reviewer", is not the member code-reviewer of the group reviewers in .*roles\.json\.$/);
  const glued = panelCall(deps, ['xharness-code-reviewer', 'test-reviewer']);
  assert.equal(glued.status, 3, glued.out);
  assert.match(glued.lines[1], /^  Name 1, "xharness-code-reviewer", is not the member code-reviewer of /);
  const short = panelCall(deps, ['code-reviewer']);
  assert.equal(short.status, 3);
  assert.equal(short.lines[0], 'Pass panel each name of the group from the reference of the workflow.');
  assert.match(short.lines[1], /^  --names has 1 name, and the group reviewers in .*roles\.json has 2 members\.$/);
});

test('panel: --group picks another group role', () => {
  const { deps, home } = panelSetup({ members: [] });
  fs.writeFileSync(path.join(home, 'roles.json'), JSON.stringify({ roles: [
    { role: 'agents/screen-reviewers', agent: 'interface-reviewer', from: 'provides screens', group: true },
  ] }));
  const result = panelCall(deps, ['interface-reviewer'], '--group', 'screen-reviewers');
  assert.equal(result.status, 0, result.out);
  assert.match(result.lines.at(-1), /^Checked the group screen-reviewers: 1 member, 1 with a file of the change, 1 place;/);
});

test('panel: wrong arguments exit 2', () => {
  const { deps } = panelSetup({ members: [['a-reviewer']] });
  const usage = new RegExp('^Give panel --names and --files once each, and --group, --after ' +
    'and --previous at most once\\.\\n');
  for (const [argv, why] of [
    [['panel'], usage],
    [['panel', '--files', 'files.txt'], usage],
    [['panel', '--names', 'a', '--names', 'a', '--files', 'files.txt'], usage],
    [['panel', '--names', 'a', '--files', 'files.txt', '--other', 'x'], usage],
    [['panel', '--names', 'a', '--files'], usage],
    [['panel', '--names', 'a', '--files', 'files.txt', '--previous'], usage],
    [['panel', '--names', 'a,,b', '--files', 'files.txt'], /^Give each name of --names as <agent> or <prefix>:<agent>\.\n  "" is neither\.\n/],
    [['panel', '--names', 'Bad Name', '--files', 'files.txt'], /^Give each name of --names as <agent> or <prefix>:<agent>\.\n  "Bad Name" is neither\.\n/],
    [['panel', '--names', 'a', '--files', 'files.txt', '--group', 'X'], /^Give --group a name of lower-case letters, digits and hyphens\.\n  The argument is X\.\n/],
    [['panel', '--names', 'a', '--files', 'files.txt', '--after', '100'], /^Give --after a whole number of 0 to 99\.\n  The argument is 100\.\n/],
    [['panel', '--names', 'a', '--files', 'files.txt', '--after', '-1'], /^Give --after a whole number of 0 to 99\.\n  The argument is -1\.\n/],
  ]) {
    const result = call(deps, argv);
    assert.equal(result.status, 2, argv.join(' '));
    assert.match(result.err, why, argv.join(' '));
  }
});

test('panel: an input that is missing or does not fit exits 3', () => {
  const checkedNothing = 'Checked nothing: the panel could not read its input.';
  // patterns is the pattern of the first line, or the patterns of the first lines in order.
  const expect3 = (deps, names, patterns, ...more) => {
    const result = panelCall(deps, names, ...more);
    assert.equal(result.status, 3, result.out);
    [patterns].flat().forEach((pattern, at) => assert.match(result.lines[at], pattern));
    assert.equal(result.lines.at(-1), checkedNothing);
    return result;
  };
  const base = panelSetup({ members: [['a-reviewer']] });
  // A plugin folder in no home stops the panel, also with QORY_HARNESS_HOME set to the home.
  const homeless = expect3({ ...base.deps, plugin: path.join(tmp, `no-home-${++folders}`),
    env: { ...base.deps.env, QORY_HARNESS_HOME: base.home } }, ['a-reviewer'], []);
  assert.equal(homeless.lines[0],
    'Run panel in a session that qory launched: this checks.cjs is in no harness home.');
  // The first line has no path, so it stays at most 100 characters for a home of any length.
  const long = panelSetup({ members: [['a-reviewer']],
    under: path.join(tmp, 'long-home', 'x'.repeat(60)) });
  fs.renameSync(path.join(long.home, 'roles.json'), path.join(long.home, 'moved.json'));
  const unread = expect3(long.deps, ['a-reviewer'], [
    /^Compose the harness with qory again: roles\.json cannot be read\.$/,
    /^.*long-home\/x+\/panel-\d+\/home\/roles\.json cannot be read\.$/,
  ]);
  assert.ok(unread.lines[0].length <= 100, unread.lines[0]);
  for (const [roles, patterns] of [
    ['[', /^Write roles\.json as valid JSON\.$/],
    ['{}', /^Give roles\.json the list roles\.$/],
    [JSON.stringify({ roles: [{ role: 'agents/developer', agent: 'x', from: 'base' }] }), [
      /^Compose the harness with qory again: roles\.json has no member of the group\.$/,
      /^.*roles\.json has no member of the group agents\/reviewers\.$/,
    ]],
    [JSON.stringify({ roles: [{ role: 'agents/reviewers', agent: 'Bad', group: true }] }), [
      /^Compose the harness with qory again: a row of roles\.json has no agent name\.$/,
      /^  Row 1 of .*roles\.json has no agent name\.$/,
    ]],
    [JSON.stringify({ roles: [{ role: 'agents/reviewers', agent: 'a-reviewer', group: true, paths: 'x' }] }), [
      /^Compose the harness with qory again: the paths of a member in roles\.json are not a list of globs\.$/,
      /^  The paths of a-reviewer in .*roles\.json are not a list of globs\.$/,
    ]],
    [JSON.stringify({ roles: [{ role: 'agents/reviewers', agent: 'a-reviewer', group: true, paths: [] }] }),
      [/are not a list of globs\.$/, /^  The paths of a-reviewer in /]],
    [JSON.stringify({ roles: [{ role: 'agents/reviewers', agent: 'a-reviewer', group: true, paths: [''] }] }),
      [/are not a list of globs\.$/, /^  The paths of a-reviewer in /]],
  ]) {
    const { deps } = panelSetup({ members: [], roles });
    expect3(deps, ['a-reviewer'], patterns);
  }
  expect3(base.deps, ['a-reviewer'], [
    /^Name a file that exists and can be read: the file of --files cannot be read\.$/,
    /^.*no-such-file cannot be read\.$/,
  ], '--files', 'no-such-file');
  // One / at the end of a folder counts for nothing; a second one, or a / alone, is no path.
  for (const [line, place] of [['/abs/a.py', 1], ['a/../b', 1], ['"q.txt"', 1], ['a//b', 1],
    ['src/a\tb', 1], ['tests//', 1], ['/', 1]]) {
    const { deps, work } = panelSetup({ members: [['a-reviewer']] });
    fs.writeFileSync(path.join(work, 'files.txt'), `${line}\n`);
    const result = expect3(deps, ['a-reviewer'], /^Write each line of the file of --files as a path from the top of the working folder\.$/);
    assert.match(result.lines[1], new RegExp(`^  Line ${place} of .*files\\.txt, ".*", is not\\.$`));
  }
  const broken = panelSetup({ members: [['a-reviewer']] });
  broken.deps.freeBytes = () => { throw Object.assign(new Error('no disk'), { code: 'EIO' }); };
  const free = expect3(broken.deps, ['a-reviewer'],
    /^Check the disk of the working folder: its free space cannot be read\.$/);
  assert.match(free.lines[1], /^  The free space of the disk of .* cannot be read: EIO\.$/);
  // A failed count of the size names the count, not the free space.
  const count = panelSetup({ members: [['a-reviewer']] });
  count.deps.folderBytes = () => { throw Object.assign(new Error('no folder'), { code: 'EACCES' }); };
  const counted = expect3(count.deps, ['a-reviewer'],
    /^Make the working folder readable: the count of its size failed\.$/);
  assert.match(counted.lines[1], /^  The size of .* cannot be counted: EACCES\.$/);
  // An error with no code is a fault of the script, and no input.
  broken.deps.freeBytes = () => { throw new Error('a fault'); };
  assert.throws(() => panelCall(broken.deps, ['a-reviewer']), { message: 'a fault' });
  const two = panelSetup({ members: [['a-reviewer'], ['b-reviewer']] });
  expect3(two.deps, ['a-reviewer', 'b-reviewer'], [/^Pass --after a count of at most 2: it is 3\.$/,
    /^ {2}2 members of the group \S+ have a file of the change or an open finding\.$/],
    '--after', '3');
});

test('panel: a folder of the file of the change may end in one /', () => {
  const { changed } = require(path.join(MODULES, 'core/skills/running-a-workflow/verbs/panel.cjs'));
  const file = path.join(fs.mkdtempSync(path.join(tmp, 'files-')), 'files.txt');
  fs.writeFileSync(file, 'tests/support/\n./tests/support\nsrc/app.py\n');
  assert.deepEqual(changed(file), ['tests/support', 'src/app.py']);
  const { deps, work } = panelSetup({ members: [['a-reviewer', ['tests/**']]] });
  fs.writeFileSync(path.join(work, 'files.txt'), 'tests/support/\n');
  assert.equal(panelCall(deps, ['a-reviewer']).lines[0],
    'Start: a-reviewer, 1 file of the change.');
});

test('panel: a folder of the change matches a member whose paths can match a path below it', () => {
  // first returns the first line of a panel of one member with paths, for the lines of the file
  // of the change, in a working folder that has the folder tests/support.
  const first = (paths, lines) => {
    const { deps, work } = panelSetup({ members: [['a-reviewer', paths]] });
    fs.mkdirSync(path.join(work, 'tests', 'support'), { recursive: true });
    fs.writeFileSync(path.join(work, 'files.txt'), lines.map((one) => `${one}\n`).join(''));
    return panelCall(deps, ['a-reviewer']).lines[0];
  };
  const start = 'Start: a-reviewer, 1 file of the change.';
  const skip = 'Skip: a-reviewer: no file of the change matches its paths.';
  // A folder, with or without its /, matches a glob of a file below it at any depth.
  for (const line of ['tests/support/', 'tests/support', './tests/support/']) {
    for (const glob of ['**/*.py', 'tests/**', 'tests/support/*.py', '**/support/**', '**']) {
      assert.equal(first([glob], [line]), start, `${line} ${glob}`);
    }
  }
  // A folder that is no longer there counts as one with its /, and as a file without it.
  assert.equal(first(['**/*.py'], ['tests/gone/']), start);
  assert.equal(first(['**/*.py'], ['tests/gone']), skip);
  // No path below the folder matches a glob of the top or of another folder, and a file matches
  // only as itself.
  for (const glob of ['*.py', 'src/**', 'tests/*.py', 'docs/**/*.md']) {
    assert.equal(first([glob], ['tests/support/']), skip, glob);
  }
  assert.equal(first(['**/*.py'], ['src/app.js']), skip);
  // A link to a folder is no folder: git lists it as a file.
  const { deps, work } = panelSetup({ members: [['a-reviewer', ['**/*.py']]] });
  fs.mkdirSync(path.join(work, 'real'));
  fs.symlinkSync(path.join(work, 'real'), path.join(work, 'linked'));
  fs.writeFileSync(path.join(work, 'files.txt'), 'linked\n');
  assert.equal(panelCall(deps, ['a-reviewer']).lines[0], skip);
});

test('panel: a line of the file of the change may end in CR LF', () => {
  const { deps, work } = panelSetup({ members: [['a-reviewer', ['*.py']]] });
  fs.writeFileSync(path.join(work, 'files.txt'), 'a.py\r\nb.py\r\n');
  const result = panelCall(deps, ['a-reviewer']);
  assert.equal(result.lines[0], 'Start: a-reviewer, 2 files of the change.');
});

// ---- surfaces -----------------------------------------------------------------------------

// The surface rules of a module of a web application, as test data: routes and API pages
// reach program-interface, and pages and the other files of a route segment reach
// browser-screens. A glob has no braces, so each name and extension has its row.
const EXTENSIONS = ['tsx', 'jsx', 'ts', 'js'];
const SCREEN_FILES = ['page', 'layout', 'loading', 'error', 'not-found', 'template'];
const WEB_RULES = {
  rules: [
    ...EXTENSIONS.map((ext) => ({ glob: `**/app/**/route.${ext}`, surface: 'program-interface' })),
    { glob: '**/pages/api/**', surface: 'program-interface' },
    ...SCREEN_FILES.flatMap((name) => EXTENSIONS.map((ext) => ({
      glob: `**/app/**/${name}.${ext}`, surface: 'browser-screens' }))),
    { glob: '**/pages/**', surface: 'browser-screens' },
  ],
};

// surfaceSetup returns a composed home and a working folder: <home>/modules has a link to core
// and a module example-web with each entry of rules as surface-rules.json, a string as it is.
// files is the file of the change in the working folder, and deep a folder that the home
// and the working folder are in. deps runs the script from the core module of the home, as a
// push check does, or with runtime set, from a plugin folder of a runtime, with a link to the
// skill, as a session does: that plugin folder is under no modules/ folder. With linked set,
// <home>/modules is a link to a folder beside the home. The env of deps has no
// QORY_HARNESS_HOME, so a case that passes reads the home from the plugin folder alone.
// skillLinks writes folder as qory writes the folder of a skill in a plugin: a real folder
// with a link to each entry of source. It returns folder.
function skillLinks(source, folder) {
  fs.mkdirSync(folder, { recursive: true });
  for (const entry of fs.readdirSync(source)) {
    fs.symlinkSync(path.join(source, entry), path.join(folder, entry));
  }
  return folder;
}

function surfaceSetup({ files, rules = { 'example-web': WEB_RULES }, runtime = false, deep = '',
  linked = false }) {
  const root = path.join(tmp, `surfaces-${++folders}`, deep);
  const home = path.join(root, 'home');
  const work = path.join(root, 'work');
  if (linked) {
    fs.mkdirSync(path.join(root, 'linked-modules'), { recursive: true });
    fs.mkdirSync(home);
    fs.symlinkSync(path.join(root, 'linked-modules'), path.join(home, 'modules'));
  } else {
    fs.mkdirSync(path.join(home, 'modules'), { recursive: true });
  }
  fs.mkdirSync(work);
  fs.symlinkSync(path.join(MODULES, 'core'), path.join(home, 'modules', 'core'));
  for (const [module, value] of Object.entries(rules)) {
    fs.mkdirSync(path.join(home, 'modules', module));
    fs.writeFileSync(path.join(home, 'modules', module, 'surface-rules.json'),
      typeof value === 'string' ? value : JSON.stringify(value));
  }
  fs.writeFileSync(path.join(work, 'files.txt'), files.map((one) => `${one}\n`).join(''));
  let plugin = path.join(home, 'modules', 'core');
  if (runtime) {
    plugin = path.join(home, 'claude', 'plugin');
    skillLinks(path.join(MODULES, 'core', 'skills', 'running-a-workflow'),
      path.join(plugin, 'skills', 'running-a-workflow'));
  }
  const env = { ...process.env };
  delete env.QORY_HARNESS_HOME;
  return { root, home, work, deps: { cwd: work, artifacts: [], plugin, env } };
}

// The stop of surfaces when the plugin folder has no harness home.
const NO_SURFACE_HOME = 'Run surfaces in a session that qory launched: this checks.cjs is in ' +
  'no harness home.';

// A module of rules that maps every file to the surface decoy-surface: a line with decoy-surface
// shows that surfaces read the folder that has this module.
const DECOY_RULES = { 'decoy-module': { rules: [{ glob: '**', surface: 'decoy-surface' }] } };

// surfaceLines runs surfaces with deps, and returns its exit status and lines.
const surfaceLines = (deps) => call(deps, ['surfaces', '--files', 'files.txt']);

test('surfaces: a session reads the rules of the modules of the harness home', () => {
  // The plugin folder of a runtime links one skill and has no file of rules beside it.
  const { deps } = surfaceSetup({ files: ['app/orders/route.ts'], runtime: true });
  const result = call(deps, ['surfaces', '--files', 'files.txt']);
  assert.equal(result.status, 0, result.out);
  assert.equal(result.lines[0],
    'Surface: program-interface, from the rules of example-web: 1 file of the change.');
});

test('surfaces: a pages/api file maps to program-interface', () => {
  const { deps } = surfaceSetup({
    files: ['pages/api/orders.ts', 'pages/orders.tsx', 'app/orders/page.tsx', 'README.md'],
  });
  const result = call(deps, ['surfaces', '--files', 'files.txt']);
  assert.equal(result.status, 0, result.out);
  // The first row that matches sets the surface: **/pages/api/** comes before **/pages/**.
  assert.deepEqual(result.lines, [
    'Surface: program-interface, from the rules of example-web: 1 file of the change.',
    'Surface: browser-screens, from the rules of example-web: 2 files of the change.',
    'Unknown: README.md: no surface rule matches it.',
    'Checked 4 files of the change against the surface rules of 1 module: 1 unknown.',
  ]);
});

test('surfaces: a file that the rules of two modules match reaches the surface of each', () => {
  const { deps } = surfaceSetup({
    files: ['app/orders/route.ts', 'docs/orders.md'],
    rules: { 'example-web': WEB_RULES,
      'example-docs': { rules: [{ glob: '**/*.md', surface: 'manuals' },
        { glob: '**/app/**', surface: 'program-interface' }] } },
  });
  const result = call(deps, ['surfaces', '--files', 'files.txt']);
  assert.equal(result.status, 0, result.out);
  assert.deepEqual(result.lines, [
    'Surface: program-interface, from the rules of example-docs: 1 file of the change.',
    'Surface: program-interface, from the rules of example-web: 1 file of the change.',
    'Surface: manuals, from the rules of example-docs: 1 file of the change.',
    'Checked 2 files of the change against the surface rules of 2 modules: 0 unknown.',
  ]);
});

test('surfaces: with no rules, each file is unknown, and the list ends at 20 files', () => {
  const files = Array.from({ length: 23 }, (one, at) => `src/file-${at + 1}.ts`);
  const { deps } = surfaceSetup({ files, rules: {} });
  const result = call(deps, ['surfaces', '--files', 'files.txt']);
  assert.equal(result.status, 0, result.out);
  assert.equal(result.lines.length, 22);
  assert.equal(result.lines[0], 'Unknown: src/file-1.ts: no surface rule matches it.');
  assert.equal(result.lines[19], 'Unknown: src/file-20.ts: no surface rule matches it.');
  assert.equal(result.lines[20], 'Unknown: 3 more files of the change.');
  assert.equal(result.lines[21], 'Checked 23 files of the change: no module has surface rules, ' +
    'so each file is unknown.');
});

test('surfaces: an unknown path over 60 characters keeps its file name', () => {
  const long = 'src/orders/components/address/fields/validation/AddressFieldValidation.tsx';
  const { deps } = surfaceSetup({ files: [long], rules: {} });
  const result = call(deps, ['surfaces', '--files', 'files.txt']);
  assert.equal(result.status, 0, result.out);
  assert.equal(result.lines[0],
    'Unknown: src/orders/components/address...n/AddressFieldValidation.tsx: no surface rule ' +
    'matches it.');
});

test('surfaces: rules in another form and wrong arguments', () => {
  const fix = 'Fix the surface rules of a module, then compose the harness with qory again.';
  for (const [value, cause] of [
    ['{', /cannot be read as JSON\.$/],
    [{ rules: [{ glob: '**/app/**/{page,layout}.tsx', surface: 'browser-screens' }] },
      /surface-rules\.json breaks its schema:$/],
    [{ rules: [{ glob: '**/pages/**', surface: 'Browser Screens' }] }, /breaks its schema:$/],
    [{ rules: [] }, /breaks its schema:$/],
    [{ rules: [{ glob: '**/pages/**' }] }, /breaks its schema:$/],
    [{ rules: WEB_RULES.rules, more: true }, /breaks its schema:$/],
  ]) {
    const { deps } = surfaceSetup({ files: ['app/orders/route.ts'],
      rules: { 'example-web': value } });
    const result = call(deps, ['surfaces', '--files', 'files.txt']);
    assert.equal(result.status, 3, result.out);
    assert.equal(result.lines[0], fix);
    assert.match(result.lines[1], cause);
  }
  // In a home whose path is longer than a line, the error of the schema follows the path.
  const deep = surfaceSetup({ files: ['a.ts'], deep: 'h'.repeat(150),
    rules: { 'example-web': { rules: [{ glob: '**/pages/**', surface: 'Browser Screens' }] } } });
  const schemaLines = call(deep.deps, ['surfaces', '--files', 'files.txt']);
  assert.equal(schemaLines.status, 3, schemaLines.out);
  assert.deepEqual(schemaLines.lines.slice(2, 4), [
    '  Write /rules/0/surface of surface-rules.json so that it matches its pattern.',
    '  The name of the surface, such as browser-screens: lower-case letters, digits and ' +
      'hyphens, as a module name is written. It is "Browser Screens".',
  ]);
  // A folder in the place of the file.
  const folder = surfaceSetup({ files: ['a.ts'], rules: {} });
  fs.mkdirSync(path.join(folder.home, 'modules', 'example-web', 'surface-rules.json'),
    { recursive: true });
  const result = call(folder.deps, ['surfaces', '--files', 'files.txt']);
  assert.equal(result.status, 3, result.out);
  assert.match(result.lines[1], /is no regular file of at most 65536 bytes\.$/);
  // A named pipe in the place of the file. The script runs as a child with a timeout, so an
  // open that waits for a writer fails the case and does not stop the suite.
  if (process.platform !== 'win32') {
    const { execFileSync, spawnSync } = require('node:child_process');
    const pipe = surfaceSetup({ files: ['a.ts'], rules: {} });
    const rulesFolder = path.join(pipe.home, 'modules', 'example-web');
    fs.mkdirSync(rulesFolder);
    execFileSync('mkfifo', [path.join(rulesFolder, 'surface-rules.json')]);
    const script = path.join(pipe.home, 'modules', 'core', 'skills', 'running-a-workflow',
      'checks.cjs');
    const run = spawnSync(process.execPath, [script, 'surfaces', '--files', 'files.txt'],
      { cwd: pipe.work, env: pipe.deps.env, encoding: 'utf8', timeout: 5000 });
    assert.equal(run.status, 3, `${run.signal} ${run.stdout}${run.stderr}`);
    assert.match(run.stdout.split('\n')[1], /is no regular file of at most 65536 bytes\.$/);
  }
  // Valid rules padded with spaces to one byte over the limit.
  const rules = JSON.stringify(WEB_RULES);
  const large = surfaceSetup({ files: ['a.ts'],
    rules: { 'example-web': rules + ' '.repeat(65537 - Buffer.byteLength(rules)) } });
  const over = call(large.deps, ['surfaces', '--files', 'files.txt']);
  assert.equal(over.status, 3, over.out);
  assert.match(over.lines[1], /is no regular file of at most 65536 bytes\.$/);
  const { deps } = surfaceSetup({ files: ['a.ts'] });
  for (const argv of [['surfaces'], ['surfaces', '--files'], ['surfaces', '--other', 'x'],
    ['surfaces', '--files', 'files.txt', 'more']]) {
    const wrong = call(deps, argv);
    assert.equal(wrong.status, 2, argv.join(' '));
    assert.match(wrong.err,
      /^Give surfaces --files <file>, the file that lists the paths of the change\.\n/);
  }
});

const { readDemoSurface, readRules } =
  require('../modules/core/skills/running-a-workflow/lib/surfaces.cjs');

test('surfaces: readRules returns the screens of a file; surfaces prints the same lines', () => {
  // example-docs lists browser-screens, which only the rows of example-web map: a surface is a
  // screen when the file of any module lists it.
  const { deps } = surfaceSetup({
    files: ['app/orders/page.tsx'],
    rules: { 'example-web': WEB_RULES, 'example-docs': {
      rules: [{ glob: '**/*.md', surface: 'manuals' }], screens: ['browser-screens', 'manuals'] } },
  });
  assert.deepEqual(readRules(deps.plugin).map(({ module, screens }) => ({ module, screens })), [
    { module: 'example-docs', screens: ['browser-screens', 'manuals'] },
    { module: 'example-web', screens: [] },
  ]);
  const result = surfaceLines(deps);
  assert.equal(result.status, 0, result.out);
  assert.deepEqual(result.lines, [
    'Surface: browser-screens, from the rules of example-web: 1 file of the change.',
    'Checked 1 file of the change against the surface rules of 2 modules: 0 unknown.',
  ]);
});

test('surfaces: readRules returns no screens for a file without screens', () => {
  const { deps } = surfaceSetup({ files: ['a.ts'] });
  const [read] = readRules(deps.plugin);
  assert.equal(read.module, 'example-web');
  assert.deepEqual(read.screens, []);
});

// DEMO is a demo_surface whose references are files of the module example-term, which
// demoSetup writes.
const DEMO = { surface: 'terminal-screens', skill: 'scripting-terminal', address: { kind: 'none' },
  script_schema: 'example-term/actions.schema.json', replay: 'example-term/replay/run.cjs' };

// demoSetup returns surfaceSetup of rules, with the files that DEMO names in example-term, and
// as trusted core's list with the hashes of example-term and of its folder replay. As qory composes a home, core and
// example-term are links to the folders of one harness, whose core holds only its
// qory-module.yaml. With outside, example-term is a folder of the home, as a module of the
// workspace is, and core is the link to this checkout's that surfaceSetup makes.
function demoSetup(rules, outside = false) {
  const setup = surfaceSetup({ files: ['a.ts'], rules });
  const folder = path.join(setup.home, 'modules', 'example-term');
  if (!outside) {
    const harness = path.join(setup.root, 'harness', 'modules');
    fs.mkdirSync(path.join(harness, 'core'), { recursive: true });
    fs.copyFileSync(path.join(MODULES, 'core', 'qory-module.yaml'),
      path.join(harness, 'core', 'qory-module.yaml'));
    fs.unlinkSync(path.join(setup.home, 'modules', 'core'));
    fs.symlinkSync(path.join(harness, 'core'), path.join(setup.home, 'modules', 'core'));
    fs.renameSync(folder, path.join(harness, 'example-term'));
    fs.symlinkSync(path.join(harness, 'example-term'), folder);
  }
  for (const name of ['skills/scripting-terminal', 'replay']) {
    fs.mkdirSync(path.join(folder, name), { recursive: true });
  }
  for (const name of ['actions.schema.json', 'replay/run.cjs', 'skills/scripting-terminal/SKILL.md']) {
    fs.writeFileSync(path.join(folder, name), '{}');
  }
  return { ...setup, trusted: [...readTrusted(), treeHash(folder),
    treeHash(path.join(folder, 'replay'))] };
}

test('surfaces: a file with only demo_surface passes, and readRules skips it', () => {
  const { deps, home, trusted } = demoSetup({ 'example-term': { demo_surface: DEMO },
    'example-web': WEB_RULES });
  assert.deepEqual(readRules(deps.plugin).map(({ module }) => module), ['example-web']);
  assert.deepEqual(readDemoSurface(deps.plugin, 'demo check', trusted), {
    module: 'example-term',
    surface: 'terminal-screens', skill: 'scripting-terminal', address: { kind: 'none' },
    scriptSchema: path.join(home, 'modules', 'example-term', 'actions.schema.json'),
    replay: fs.realpathSync(path.join(home, 'modules', 'example-term', 'replay', 'run.cjs')),
    references: { scriptSchema: DEMO.script_schema, replay: DEMO.replay } });
  // With no hash of example-term in the list, its demo_surface counts for nothing.
  assert.equal(readDemoSurface(deps.plugin, 'demo check'), null);
  // A replay program in a folder replay whose hash the list lacks is none, and so is one
  // outside the folder of the harness's own modules.
  const outside = demoSetup({ 'example-term': { demo_surface: DEMO } }, true);
  const described = [...readTrusted(), treeHash(path.join(home, 'modules', 'example-term'))];
  for (const [one, list] of [[{ deps, home }, described], [outside, outside.trusted]]) {
    assert.throws(() => readDemoSurface(one.deps.plugin, 'demo check', list), (error) => {
      assert.deepEqual(error.more, [`${path.join(one.home, 'modules', 'example-term',
        'surface-rules.json')} has a demo_surface whose replay example-term/replay/run.cjs is ` +
        'no file of a folder replay that the harness trusts.']);
      return true;
    });
  }
  assert.equal(readDemoSurface(surfaceSetup({ files: ['a.ts'] }).deps.plugin, 'demo check'), null);
});

test('surfaces: a demo_surface in another form stops with exit 3', () => {
  const pattern = { kind: 'pattern', pattern: '^tcp://' };
  for (const [demo, cause] of [
    [{ ...DEMO, replay: undefined }, /breaks its schema:$/],
    [{ ...DEMO, replay: 'example-term/../core/x.cjs' }, /breaks its schema:$/],
    [{ ...DEMO, address: { kind: 'pattern' } }, /breaks its schema:$/],
    [{ ...DEMO, address: { kind: 'url', pattern: '^x' } }, /breaks its schema:$/],
    [{ ...DEMO, replay: 'example-term/lib/run.cjs' }, /breaks its schema:$/],
    [{ ...DEMO, replay: 'example-term/replay/missing.cjs' },
      /whose replay example-term\/replay\/missing\.cjs is no file of a folder replay that /],
    [{ ...DEMO, script_schema: 'example-term/missing.schema.json' },
      /whose reference example-term\/missing\.schema\.json is no regular file\.$/],
  ]) {
    const { deps, trusted } = demoSetup({ 'example-term': { demo_surface: demo } });
    assert.throws(() => readDemoSurface(deps.plugin, 'demo check', trusted), (error) => {
      assert.equal(error.message,
        'Fix the surface rules of a module, then compose the harness with qory again.');
      assert.match(error.more[0], cause);
      return true;
    }, JSON.stringify(demo));
  }
  const { deps, trusted } = demoSetup({ 'example-term': { demo_surface: { ...DEMO,
    address: pattern } } });
  assert.deepEqual(readDemoSurface(deps.plugin, 'demo check', trusted).address, pattern);
});

test('surfaces: two modules with demo_surface stop with exit 3 and name both', () => {
  const { deps, home, trusted } = demoSetup({ 'example-term': { demo_surface: DEMO },
    'example-two': { demo_surface: DEMO } });
  const both = [...trusted, treeHash(path.join(home, 'modules', 'example-two'))];
  assert.throws(() => readDemoSurface(deps.plugin, 'demo check', both), (error) => {
    assert.equal(error.message, 'Keep demo_surface in the surface rules of one module, then ' +
      'compose the harness with qory again.');
    assert.deepEqual(error.more, ['The modules example-term and example-two each have one, and a ' +
      'demo scenario names no surface.']);
    return true;
  });
});

test('replay: a repository module with a copy of the stub of software-factory runs the ' +
  "stack's runner, not its own", () => {
  const { spawnSync } = require('node:child_process');
  // As qory composes a home with no links, the repository module example-repo sits beside
  // software-factory in the modules folder, with the stub's bytes, so its folder replay has
  // a hash of core's list, and with a preflight-run.cjs of its own.
  const modules = path.join(tmp, `replay-copy-${++folders}`, 'modules');
  const repo = path.join(modules, 'example-repo');
  const own = path.join(repo, 'skills', 'running-a-software-workflow', 'lib');
  fs.mkdirSync(path.join(repo, 'replay'), { recursive: true });
  fs.mkdirSync(own, { recursive: true });
  for (const name of ['core', 'software-factory']) {
    fs.symlinkSync(path.join(MODULES, name), path.join(modules, name));
  }
  fs.copyFileSync(path.join(MODULES, 'software-factory', 'replay', 'browser.cjs'),
    path.join(repo, 'replay', 'browser.cjs'));
  const marker = path.join(modules, 'ran');
  fs.writeFileSync(path.join(own, 'preflight-run.cjs'),
    `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'x');\n`);
  assert.ok(readTrusted().includes(treeHash(path.join(repo, 'replay'))));
  // The stack's runner reads no JSON from x and exits 3.
  const ran = spawnSync(process.execPath, [path.join(repo, 'replay', 'browser.cjs')],
    { input: 'x', encoding: 'utf8' });
  assert.equal(ran.status, 3, ran.stderr);
  assert.equal(fs.existsSync(marker), false);
});

test('replay: a module software-factory whose running-a-software-workflow core does not trust ' +
  'is refused, and its runner does not run', () => {
  const { spawnSync } = require('node:child_process');
  // As qory composes a home with no links for a stack without software-factory: a module of
  // the checkout named software-factory has the stub's bytes and a preflight-run.cjs of its own.
  const modules = path.join(tmp, `replay-other-${++folders}`, 'modules');
  const factory = path.join(modules, 'software-factory');
  const own = path.join(factory, 'skills', 'running-a-software-workflow', 'lib');
  fs.mkdirSync(path.join(factory, 'replay'), { recursive: true });
  fs.mkdirSync(own, { recursive: true });
  fs.symlinkSync(path.join(MODULES, 'core'), path.join(modules, 'core'));
  fs.copyFileSync(path.join(MODULES, 'software-factory', 'replay', 'browser.cjs'),
    path.join(factory, 'replay', 'browser.cjs'));
  const marker = path.join(modules, 'ran');
  fs.writeFileSync(path.join(own, 'preflight-run.cjs'),
    `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'x');\n`);
  assert.ok(readTrusted().includes(treeHash(path.join(factory, 'replay'))));
  const ran = spawnSync(process.execPath, [path.join(factory, 'replay', 'browser.cjs')],
    { input: 'x', encoding: 'utf8' });
  assert.equal(ran.status, 1, ran.stderr);
  assert.match(ran.stderr,
    /Error: The hash of software-factory\/skills\/running-a-software-workflow is not in /);
  assert.equal(fs.existsSync(marker), false);
});

test('surfaces: screens in another form stop with exit 3', () => {
  for (const [screens, finding] of [
    ['browser-screens', ['Write /screens of surface-rules.json as a list.', 'It is text.']],
    [['Browser Screens'], ['Write /screens/0 of surface-rules.json so that it matches its ' +
      'pattern.', 'The name of a surface, such as browser-screens: lower-case letters, digits ' +
      'and hyphens, as a module name is written. It is "Browser Screens".']],
    [['browser-screens', 'browser-screens'], ['Give /screens of surface-rules.json each entry ' +
      'once.', '"browser-screens" is there twice.']],
    [[], ['Give /screens of surface-rules.json at least 1 entry.', 'It has 0.']],
  ]) {
    const { deps } = surfaceSetup({ files: ['a.ts'],
      rules: { 'example-web': { ...WEB_RULES, screens } } });
    const result = surfaceLines(deps);
    assert.equal(result.status, 3, result.out);
    assert.equal(result.lines[0],
      'Fix the surface rules of a module, then compose the harness with qory again.');
    assert.match(result.lines[1], /surface-rules\.json breaks its schema:$/);
    assert.deepEqual(result.lines.slice(2, 4), finding.map((line) => `  ${line}`));
  }
});

test('surfaces: a start from a runtime plugin or from modules/core reads the rules of its home',
  () => {
    const decoy = surfaceSetup({ files: ['a.ts'], rules: DECOY_RULES });
    for (const runtime of [true, false]) {
      const { deps } = surfaceSetup({ files: ['app/orders/route.ts'], runtime });
      // QORY_HARNESS_HOME of another home, and a home-like folder in the working folder,
      // both with rules for every file: surfaces reads neither.
      fs.mkdirSync(path.join(deps.cwd, '.qory'));
      fs.symlinkSync(decoy.home, path.join(deps.cwd, '.qory', 'harness'));
      const result = surfaceLines({ ...deps, env: { ...deps.env, QORY_HARNESS_HOME: decoy.home } });
      assert.equal(result.status, 0, result.out);
      assert.deepEqual(result.lines, [
        'Surface: program-interface, from the rules of example-web: 1 file of the change.',
        'Checked 1 file of the change against the surface rules of 1 module: 0 unknown.',
      ], `runtime ${runtime}`);
    }
  });

test('surfaces: a home only in QORY_HARNESS_HOME or in the working folder is not read', () => {
  const decoy = surfaceSetup({ files: ['a.ts'], rules: DECOY_RULES });
  // A plugin folder in no layout that qory composes: <root>/plain, with the skill linked.
  const { root, work, deps } = surfaceSetup({ files: ['a.ts'] });
  const plain = path.join(root, 'plain');
  fs.mkdirSync(path.join(plain, 'skills'), { recursive: true });
  fs.symlinkSync(path.join(MODULES, 'core', 'skills', 'running-a-workflow'),
    path.join(plain, 'skills', 'running-a-workflow'));
  const env = { ...deps.env, QORY_HARNESS_HOME: decoy.home };
  const fromEnv = surfaceLines({ ...deps, plugin: plain, env });
  assert.equal(fromEnv.status, 3, fromEnv.out);
  assert.equal(fromEnv.lines[0], NO_SURFACE_HOME);
  // A copy of a home at .qory/harness of the working folder, which is also the folder that
  // the script runs in.
  fs.mkdirSync(path.join(work, '.qory'));
  fs.symlinkSync(decoy.home, path.join(work, '.qory', 'harness'));
  const fromWork = surfaceLines({ ...deps, plugin: plain });
  assert.equal(fromWork.status, 3, fromWork.out);
  assert.equal(fromWork.lines[0], NO_SURFACE_HOME);
});

test('surfaces: a home whose modules is a link, or is missing, stops with exit 3', () => {
  const decoy = surfaceSetup({ files: ['a.ts'], rules: DECOY_RULES });
  const stops = (deps, label) => {
    for (const env of [deps.env, { ...deps.env, QORY_HARNESS_HOME: decoy.home }]) {
      const result = surfaceLines({ ...deps, env });
      assert.equal(result.status, 3, `${label}: ${result.out}`);
      assert.equal(result.lines[0], NO_SURFACE_HOME, label);
    }
  };
  // The linked modules folder has core and the rules of example-web, so only the link stops
  // the read.
  stops(surfaceSetup({ files: ['a.ts'], linked: true, runtime: true }).deps, 'runtime, link');
  stops(surfaceSetup({ files: ['a.ts'], linked: true }).deps, 'modules/core, link');
  const missing = surfaceSetup({ files: ['a.ts'], runtime: true });
  fs.renameSync(path.join(missing.home, 'modules'), path.join(missing.root, 'moved-modules'));
  stops(missing.deps, 'runtime, no modules');
});

test('surfaces: a workflow-checks.cjs gets readRules, reach and changed in the library', () => {
  const { LIBRARY } = require('../modules/core/skills/running-a-workflow/lib/registry.cjs');
  const surfaces = require('../modules/core/skills/running-a-workflow/lib/surfaces.cjs');
  assert.equal(LIBRARY.readRules, surfaces.readRules);
  assert.equal(LIBRARY.readDemoSurface, surfaces.readDemoSurface);
  assert.equal(LIBRARY.reach, surfaces.reach);
  assert.equal(LIBRARY.changed,
    require('../modules/core/skills/running-a-workflow/verbs/panel.cjs').changed);
});

test('panel: surface rules skip no member of a surface module', () => {
  // screen-reviewer comes from the module browser-screens, and the rules of example-web map
  // the route to program-interface alone. panel selects by paths, so each member starts, and
  // a file of rules that is no JSON changes nothing.
  for (const rules of [{ 'example-web': WEB_RULES }, { 'example-web': '{' }]) {
    const { deps, home } = surfaceSetup({ files: ['app/orders/route.ts'], rules });
    const rows = [['code-reviewer', 'factory'], ['screen-reviewer', 'browser-screens'],
      ['web-reviewer', 'example-web']].map(([agent, module]) => ({
      role: 'agents/reviewers', agent, from: `provides ${module}`, group: true }));
    fs.writeFileSync(path.join(home, 'roles.json'), JSON.stringify({ roles: rows }));
    // panel reads roles.json of the home of the plugin folder.
    const disk = { freeBytes: () => 100 * 2 ** 30, folderBytes: () => 2 ** 20 };
    const result = call({ ...deps, ...disk },
      ['panel', '--names', 'code-reviewer, screen-reviewer, web-reviewer', '--files', 'files.txt']);
    assert.equal(result.status, 0, result.out);
    assert.deepEqual(result.lines.slice(0, -1), [
      'Start: code-reviewer, 1 file of the change.',
      'Start: screen-reviewer, 1 file of the change.',
      'Start: web-reviewer, 1 file of the change.',
    ]);
  }
});

test('globs: the dialect of the paths of an agent', () => {
  const { compileGlob } = require('../modules/core/skills/running-a-workflow/lib/globs.cjs');
  for (const [glob, file, matches] of [
    ['**/*.py', 'a.py', true], ['**/*.py', 'a/b/c.py', true], ['*.py', 'a/b.py', false],
    ['src/**', 'src/a/b', true], ['src/**', 'srcx/a', false],
    ['docs/*.md', 'docs/a/b.md', false], ['a/**/b', 'a/b', true], ['a/**/b', 'a/x/y/b', true],
    ['a?c', 'abc', true], ['a?c', 'a/c', false], ['a[b].txt', 'a[b].txt', true],
    ['a[b].txt', 'ab.txt', false], ['a.txt', 'abtxt', false], ['{a,b}.txt', '{a,b}.txt', true],
    ['pyproject.toml', 'pyproject.toml', true], ['pyproject.toml', 'sub/pyproject.toml', false],
    ['src/**', 'src', false], ['**/**', 'a', true], ['**/**', 'a/b', true],
    ['src/**/**', 'src/a/b', true], ['src/**/**', 'src', false], ['**.py', 'app.py', true],
    ['**.py', 'src/app.py', false], ['a/**b', 'a/xb', true], ['a/**b', 'a/x/yb', false],
    ['a+b(c)|d$^e\\f', 'a+b(c)|d$^e\\f', true], ['a+b(c)|d$^e\\f', 'aab', false],
    ['a+b', 'aab', false], ['(x)', 'x', false], ['x|y', 'y', false],
    // A leading / changes nothing, and a trailing / matches as /** does.
    ['/docs/**', 'docs/a.md', true], ['/docs/**', 'sub/docs/a.md', false], ['/a.md', 'a.md', true],
    ['docs/', 'docs/a/b.md', true], ['docs/', 'docs', false], ['docs/', 'docsx/a.md', false],
    ['/src/', 'src/a.py', true], ['**/build/', 'x/build/out.js', true],
  ]) {
    assert.equal(compileGlob(glob).matches(file), matches, `${glob} on ${file}`);
  }
});

test('globs: a glob with many stars matches a long path in a bounded time', () => {
  const { compileGlob } = require('../modules/core/skills/running-a-workflow/lib/globs.cjs');
  // As a RegExp, the first glob took 11 s on the first path.
  const cases = [
    ['*a*a*a*a*a*a*a*b', 'a'.repeat(60), false],
    ['*a*a*a*a*a*a*a*b', `${'a'.repeat(5000)}b`, true],
    ['**/a/**/a/**/a/**/a/**/b', Array(2000).fill('a').join('/'), false],
    ['**/*a*a*a*a*b/**/*a*a*a*a*b', Array(200).fill('a'.repeat(40)).join('/'), false],
  ];
  const start = Date.now();
  for (const [glob, file, matches] of cases) assert.equal(compileGlob(glob).matches(file), matches, glob);
  assert.ok(Date.now() - start < 1000, `${Date.now() - start} ms`);
});

// A reviewer of a change, an agent whose file loads reviewing-changes, writes the JSON report
// of a review round, which qory reads, and no text report. Its Expected output has a json
// block that passes qory's report schema, with the agent's name as reviewer. The schema is
// read as scripts/findings.test.js reads it: from the folder QORY_SOURCE, qory at the commit
// that .github/workflows/check.yml pins as QORY_CONTRACTS_COMMIT.
const REPORT_SCHEMA_PIN = /^\s*QORY_CONTRACTS_COMMIT: (\w+)$/m.exec(fs.readFileSync(
  path.join(__dirname, '..', '.github', 'workflows', 'check.yml'), 'utf8'))[1];
const REPORT_SCHEMA_PATH = 'contracts/harness/v1/review-report.schema.json';
const REPORT_SCHEMA_FILE = path.join(process.env.QORY_SOURCE || '', REPORT_SCHEMA_PATH);

test('each reviewer of a change has an Expected output that passes qory\'s report schema', () => {
  if (!process.env.QORY_SOURCE || !fs.existsSync(REPORT_SCHEMA_FILE)) {
    throw new Error(`Set QORY_SOURCE to a folder with qory's contracts at ${REPORT_SCHEMA_PIN}.\n` +
      `Run: git -C <qory checkout> archive ${REPORT_SCHEMA_PIN} contracts | tar -x -C <dir>\n` +
      `The test reads ${REPORT_SCHEMA_PATH} from QORY_SOURCE, which is ` +
      `${process.env.QORY_SOURCE || 'not set'}.`);
  }
  const schema = require(path.join(MODULES,
    'core/skills/running-a-workflow/lib/schema.cjs'));
  const loaded = { file: REPORT_SCHEMA_FILE,
    schema: JSON.parse(fs.readFileSync(REPORT_SCHEMA_FILE, 'utf8')) };
  loaded.patterns = schema.compile(loaded.schema, REPORT_SCHEMA_FILE);
  let reviewers = 0;
  for (const file of fs.readdirSync(path.join(PLUGIN, 'agents'))) {
    const agent = file.replace(/\.md$/, '');
    const text = fs.readFileSync(path.join(PLUGIN, 'agents', file), 'utf8');
    if (!text.includes('${qory:skills/reviewing-changes}')) continue;
    reviewers += 1;
    const output = /^## Expected output\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(text);
    assert.ok(output, `${agent}: no ## Expected output`);
    const block = /^```json\n([\s\S]*?)\n```$/m.exec(output[1]);
    assert.ok(block, `${agent}: no json block in ## Expected output`);
    const example = JSON.parse(block[1]);
    assert.deepEqual(schema.errors(loaded, example, 'report.json'), [], agent);
    assert.equal(example.reviewer, agent);
  }
  assert.equal(reviewers, 8, 'code-reviewer, test-reviewer, acceptance-reviewer, ' +
    'security-reviewer, data-reviewer, failure-reviewer, tamper-reviewer and ' +
    'verification-reviewer');
});

// A skill or agent that writes `<skill folder>/` means the folder of running-a-workflow. In a
// run, a session that read `<skill folder>` as the folder of the skill it followed ran
// checks.cjs from a folder that has none, and the call failed with "not found".
test('each module file that uses <skill folder>/ says once that it is running-a-workflow', () => {
  const sentence = '`<skill folder>` is the folder of the skill `running-a-workflow`, not the ' +
    'folder of ';
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.name.endsWith('.md')) files.push(file);
    }
  };
  for (const { folder } of moduleDirs(MODULES)) {
    for (const kind of ['agents', 'skills']) {
      if (fs.existsSync(path.join(folder, kind))) walk(path.join(folder, kind));
    }
  }
  const own = path.join(MODULES, 'core/skills/running-a-workflow') + path.sep;
  let users = 0;
  for (const file of [...new Set(files)]) {
    const text = fs.readFileSync(file, 'utf8');
    if (file.startsWith(own) || !text.includes('<skill folder>/')) continue;
    users += 1;
    const flat = text.replace(/\s+/g, ' ');
    assert.equal(flat.split(sentence).length - 1, 1,
      `${path.relative(MODULES, file)}: state once "${sentence}..."`);
    assert.doesNotMatch(flat, /is the checks script of `running-a-workflow`/,
      path.relative(MODULES, file));
  }
  assert.equal(users, 20);
});

// Grep prints no text for a match on a line that is too long: in runs, an agent searched a
// questions.json written on one line and got only "[Omitted long matching line]".
test('reading-the-work and reviewing-drafts read a file with Read when a search shows no text',
  () => {
    const rule = 'When a search shows no text for a match, the line of that match is too long ' +
      'to print, as in a JSON file written on one line or a minified file: read that file with ' +
      'Read instead.';
    const flat = (file) => fs.readFileSync(path.join(MODULES, 'core/skills', file, 'SKILL.md'),
      'utf8').replace(/\s+/g, ' ');
    const work = flat('reading-the-work');
    assert.ok(work.slice(work.indexOf('## The newest artifacts'),
      work.indexOf('## Change only what a word concerns')).includes(rule), 'reading-the-work');
    const drafts = flat('reviewing-drafts');
    assert.ok(drafts.slice(drafts.indexOf('## The order of a review'),
      drafts.indexOf('## Sentence rules')).includes(rule), 'reviewing-drafts');
  });

// A spec writer edited the copy of a spec written before the form changed, and kept its
// tables of today and after in every part that no word concerned.
test('a writer rewrites a copied part whose form breaks a rule of its skill', () => {
  const flat = (file) => fs.readFileSync(path.join(MODULES, file, 'SKILL.md'), 'utf8')
    .replace(/\s+/g, ' ');
  const work = flat('core/skills/reading-the-work');
  const change = work.slice(work.indexOf('## Change only what a word concerns'),
    work.indexOf('## Read an answer'));
  assert.ok(change.includes('Rewrite each part of the copy whose form breaks a rule of ' +
    '`artifact-text` or of your artifact\'s skill, such as a table of today and after, in the ' +
    'form they ask for, and keep every fact.'), 'reading-the-work');
  assert.ok(change.includes('Where your artifact\'s skill says to keep every other byte, keep ' +
    'the form too.'), 'reading-the-work: the carve-out');
  assert.ok(flat('core/skills/artifact-text').includes('is as that version has it, unless its ' +
    'form breaks a rule of this skill or of the artifact\'s skill: then it has the form they ' +
    'ask for, with the same facts.'), 'artifact-text');
  assert.ok(flat('software-factory/skills/writing-decisions').includes('and in each part ' +
    'whose form breaks a rule of this skill, as `reading-the-work` lists.'),
  'writing-decisions');
  assert.ok(flat('software-factory/skills/writing-proposals').includes('and each part whose ' +
    'form breaks a rule of this skill, as `reading-the-work` lists,'), 'writing-proposals');
  assert.ok(flat('software-factory/skills/checking-specs').includes('Each rule is a point of ' +
    'its part, never a row of a table.'), 'checking-specs');
});

// ---- Time and size ------------------------------------------------------------------------

// HOSTILE are lines of about 200 KB that made a pattern of the script take seconds or more.
const HOSTILE = {
  brackets: '['.repeat(200000),
  'link starts': '[a]('.repeat(50000),
  'spaces in a link': `[a](${' '.repeat(200000)}`,
  'image starts': '!['.repeat(100000),
  'image brackets': '![a ['.repeat(40000),
  'definition starts': '[a]:'.repeat(50000),
  'list and quote marks': '> - 1. '.repeat(30000),
  backticks: '`'.repeat(200000),
  'backtick runs': Array.from({ length: 600 }, (_, n) => '`'.repeat(n + 1)).join('a'),
  'full stops': '.'.repeat(200000),
  'abbreviations': 'e.g. '.repeat(40000),
  'auto links': '<a:'.repeat(65000),
  'routes': '`GET /home/x` '.repeat(14000),
  'addresses with routes': 'https://a.example.com/home/x `/home/x` '.repeat(5000),
  'title quotes': '[a](b "'.repeat(28000),
  'quotes and code spans': '"a `b" c` '.repeat(20000),
  'table rows': '| a '.repeat(50000),
};

test('a hostile line of 200 KB takes less than 5 s in every check', () => {
  for (const [name, line] of Object.entries(HOSTILE)) {
    const root = fixture();
    write(root, 'spec.md', `## Summary\n\n${line}\n`);
    // Five copies of 50000 characters keep proposal.md below 256 KB, so that its checks run.
    const cut = line.slice(0, 50000);
    write(root, 'proposal.md', `## Summary\n\n${cut}\n\n## Proposed solution\n\n${cut}\n\n### Part\n\n` +
      `| Day | Today | After |\n|---|---|---|\n| ${cut} | a | ${cut} |\n\n## Sources\n\n- ${cut}\n`);
    write(root, 'decision-record.md', `## Decisions\n\n### \`decision-1\`: a\n\n- Decision: ${line}\n`);
    // The check of sources.json reads the why of a source.
    write(root, 'sources.json', { sources: [{ kind: 'page', ref: 'https://help.example.com/hours',
      why: line }] });
    const data = JSON.parse(fs.readFileSync(path.join(root, 'questions.json'), 'utf8'));
    data.questions.push({ id: 'q7', question: line.slice(0, 60000), context: line.slice(0, 60000),
      about: { work_item: true }, options: [{ title: 'A', explanation: line.slice(0, 60000) }],
      state: 'open' });
    data.questions.push({ ...data.questions[5], id: 'q8',
      decision: { ...data.questions[5].decision, reason: line.slice(0, 20000) } });
    write(root, 'questions.json', data);
    const comments = JSON.parse(fs.readFileSync(path.join(root, 'review-comments.json'), 'utf8'));
    comments.review_comments[0].replies.push({ text: line, by: { run: 3 }, outcome: 'changed' });
    write(root, 'review-comments.json', comments);
    for (const type of ['proposal', 'spec', 'decision-record', 'questions', 'review-comments']) {
      const started = Date.now();
      const result = type === 'proposal' ? checkProposal(root) : push(root, type);
      const took = Date.now() - started;
      assert.ok(took < 5000, `${name} in ${type} took ${took} ms`);
      assert.ok([0, 1].includes(result.status), `${name} in ${type}: ${result.out}`);
      assert.doesNotMatch(result.out, /at most 256 KB/, `${name} in ${type}: ${result.out}`);
    }
    // The decision record also reads a definition at the start of a line, of a list item and of
    // a quote, and a reference image in the text of each.
    for (const mark of ['', '> ', '- ', '> - ']) {
      write(root, 'decision-record.md', `## Decisions\n\n### \`decision-1\`: a\n\n- Decision: a\n\n` +
        `${mark}${cut}\n\n${mark}[f]:\n${mark}${cut}\n\n![${cut}][f]\n`);
      const started = Date.now();
      const result = push(root, 'decision-record');
      const took = Date.now() - started;
      assert.ok(took < 5000, `${name} after ${JSON.stringify(mark)} in decision-record took ${took} ms`);
      assert.ok([0, 1].includes(result.status), `${name} in decision-record: ${result.out}`);
    }
  }
});

test('a draft above 256 KB is one finding, and no check reads it', () => {
  const root = fixture();
  write(root, 'spec.md', `## Summary\n\n${'word '.repeat(60000)}\n`);
  const result = push(root, 'spec');
  assert.equal(result.status, 1);
  assert.deepEqual(result.lines, [
    'Cut spec.md to at most 256 KB.',
    '  spec.md has 300013 bytes.',
    'Checked spec (no file): nothing; 1 finding.',
  ]);
});

test('every finding prints while the findings fit in 200 lines', () => {
  const root = fixture();
  write(root, CRITERIA, withCriteria((data) => {
    data.criteria.push(...Array.from({ length: 60 }, (_, n) => row(`x-${n}`, 'One.')));
  }));
  const result = push(root, 'acceptance-criteria');
  assert.equal(result.status, 1);
  assert.equal(result.findings.length, 61);
  assert.ok(!result.out.includes('not shown'), result.out);
  assert.match(result.findings[60], /; 60 findings\.$/);
});

// printMany returns what checks.cjs prints for a verb that refuses with each finding of sizes,
// a finding of n lines for each n: the fix, then n - 1 cause lines.
function printMany(sizes) {
  const plugin = corePlugin();
  const skill = path.join(plugin, 'skills', 'many');
  fs.mkdirSync(skill);
  fs.writeFileSync(path.join(skill, 'workflow-checks.cjs'), `
module.exports = () => ({ types: [], verbs: { many: { usage: ['many'], args: () => null,
  run(io) {
    io.print(${JSON.stringify(sizes)}.map((size, at) => [\`Fix finding \${at + 1}.\`,
      ...Array.from({ length: size - 1 }, (_, line) => \`Cause \${line + 1}.\`)].join('\\n')),
    'Checked many.');
    return 1;
  } } } });
`);
  const result = call({ cwd: tmp, plugin, trusted: trusting(skill) }, ['many']);
  assert.equal(result.status, 1, result.out);
  assert.equal(result.lines.at(-1), 'Checked many.');
  const lines = result.lines.slice(0, -1);
  return { lines, firsts: lines.filter((line) => !line.startsWith(' ')) };
}

test('findings of 3 lines print up to 200 lines and end with the count left out', () => {
  const { lines, firsts } = printMany(Array(70).fill(3));
  assert.equal(lines.length, 199);
  assert.equal(firsts.length, 67);
  assert.equal(lines.at(-1),
    'Fix the findings above and run the check again: 4 more are not shown.');
});

test('findings of 4 lines or more stop before 200 lines, and the last line counts the rest', () => {
  for (const [size, kept] of [[4, 49], [5, 39], [7, 28]]) {
    const { lines, firsts } = printMany(Array(60).fill(size));
    assert.ok(lines.length <= 200, `${size}: ${lines.length}`);
    assert.equal(lines.length, kept * size + 1, `${size}`);
    assert.equal(firsts.at(-2), `Fix finding ${kept}.`);
    assert.equal(lines.at(-1), `Fix the findings above and run the check again: ${60 - kept} more are not shown.`);
  }
  // 200 lines with no finding left out need no last count.
  const fit = printMany(Array(40).fill(5));
  assert.equal(fit.lines.length, 200);
  assert.equal(fit.lines.at(-1), '  Cause 4.');
  // A first finding of more than 200 lines prints whole, and the count follows it.
  const long = printMany([250, 2, 2]);
  assert.equal(long.lines.length, 251);
  assert.deepEqual(long.firsts, ['Fix finding 1.',
    'Fix the findings above and run the check again: 2 more are not shown.']);
});

// ---- The folders of the composed modules and their check commands --------------------------

const { moduleFolders } =
  require('../modules/core/skills/running-a-workflow/lib/module-folders.cjs');

test('module folders: the folders in modules/ of the home of the plugin folder, else none', () => {
  const root = path.join(tmp, `module-folders-${++folders}`);
  const modules = path.join(root, 'modules');
  for (const name of ['vitest', 'core', '.hidden']) {
    fs.mkdirSync(path.join(modules, name), { recursive: true });
  }
  fs.writeFileSync(path.join(modules, 'core', 'qory-module.yaml'), 'name: core\n');
  fs.mkdirSync(path.join(root, 'sources', 'nextjs'), { recursive: true });
  fs.symlinkSync(path.join(root, 'sources', 'nextjs'), path.join(modules, 'nextjs'));
  fs.writeFileSync(path.join(modules, 'notes.txt'), 'x\n');
  fs.symlinkSync(path.join(root, 'gone'), path.join(modules, 'broken'));
  const names = (found) => found.map((one) => one.name);
  // The plugin is a module: each folder beside it, a link to a folder included, by name.
  const beside = moduleFolders(path.join(modules, 'core'));
  assert.deepEqual(names(beside), ['core', 'nextjs', 'vitest']);
  assert.equal(beside[1].folder, path.join(modules, 'nextjs'));
  // The plugin folder of a runtime: the modules of the home above it.
  const plugin = path.join(root, 'claude', 'plugin');
  fs.mkdirSync(plugin, { recursive: true });
  assert.deepEqual(names(moduleFolders(plugin)), ['core', 'nextjs', 'vitest']);
  // A plugin folder in no home has no module, also with QORY_HARNESS_HOME set to a home.
  const homeless = path.join(tmp, `no-home-${++folders}`, 'claude', 'plugin');
  fs.mkdirSync(homeless, { recursive: true });
  assert.deepEqual(withHome(root, () => moduleFolders(homeless)), []);
  assert.deepEqual(moduleFolders(null), []);
  // A skill's workflow-checks.cjs gets it in the library.
  const { LIBRARY } = require('../modules/core/skills/running-a-workflow/lib/registry.cjs');
  assert.equal(LIBRARY.moduleFolders, moduleFolders);
});

// The rows of check-commands.json of three modules: one for each package manager, and serve only
// with a Next.js config.
const JUNIT = 'node_modules/.cache/qory/junit.xml';
const RESULT = { file: JUNIT, format: 'junit' };
const VITEST_PNPM = `pnpm exec vitest run --reporter=junit --outputFile.junit=${JUNIT}`;
const VITEST_NPM = `npx vitest run --reporter=junit --outputFile.junit=${JUNIT}`;
// The test files of the targeted rows, and their cell in a line of the verb.
const UNIT_TESTS = ['**/*.test.ts', '**/*.test.tsx'];
const UNIT_CELL = '`**/*.test.ts`, `**/*.test.tsx`';
const COMMAND_ROWS = {
  vitest: [
    { kind: 'targeted', when: ['pnpm-lock.yaml'], command: VITEST_PNPM, tests: UNIT_TESTS,
      result: RESULT },
    { kind: 'targeted', when: ['package-lock.json'], command: VITEST_NPM, tests: UNIT_TESTS,
      result: RESULT },
  ],
  nextjs: [
    { kind: 'serve', when: ['pnpm-lock.yaml', '**/next.config.*'], command: 'pnpm run dev',
      address: 'http://localhost:3000/' },
    { kind: 'serve', when: ['package-lock.json', '**/next.config.*'], command: 'npm run dev',
      address: 'http://localhost:3000/' },
  ],
  jest: [
    { kind: 'targeted', when: ['package.json'], command: 'npx jest --ci', tests: UNIT_TESTS,
      result: { file: 'reports/junit.xml', format: 'junit' } },
  ],
};

// commandModules returns the plugin folder of a harness whose modules are core and
// software-factory, each a link to its source as qory links them, and one folder for each key
// of files, with check-commands.json of its value: rows as JSON, a text as it is, or no file
// for null.
function commandModules(files) {
  const modules = path.join(tmp, `command-modules-${++folders}`, 'modules');
  fs.mkdirSync(modules, { recursive: true });
  fs.symlinkSync(path.join(MODULES, 'core'), path.join(modules, 'core'));
  fs.symlinkSync(path.join(MODULES, 'software-factory'), path.join(modules, 'software-factory'));
  for (const [name, rows] of Object.entries(files)) {
    fs.mkdirSync(path.join(modules, name));
    if (rows === null) continue;
    fs.writeFileSync(path.join(modules, name, 'check-commands.json'),
      typeof rows === 'string' ? rows : JSON.stringify(rows));
  }
  return path.join(modules, 'core');
}

// commandCheckout returns a new checkout whose index has each file of names, or folder when
// it is given.
function commandCheckout(names, folder = path.join(tmp, `command-checkout-${++folders}`)) {
  const { execFileSync } = require('node:child_process');
  fs.mkdirSync(folder, { recursive: true });
  execFileSync('git', ['init', '-q'], { cwd: folder });
  for (const name of names) {
    fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
    fs.writeFileSync(path.join(folder, name), '{}\n');
  }
  execFileSync('git', ['add', '--', ...names], { cwd: folder });
  return folder;
}

const commands = (plugin, cwd, ...args) => call({ cwd, plugin, env: {} }, ['commands', ...args]);

// commandLib returns the library of lib/check-commands.cjs.
const commandLib = () => {
  const { LIBRARY } = require('../modules/core/skills/running-a-workflow/lib/registry.cjs');
  return require(path.join(MODULES,
    'software-factory/skills/running-a-software-workflow/lib/check-commands.cjs'))(LIBRARY);
};

test('commands: a pnpm checkout gets the pnpm targeted row, and serve only with its config', () => {
  const plugin = commandModules({ vitest: COMMAND_ROWS.vitest, nextjs: COMMAND_ROWS.nextjs });
  const got = commands(plugin, commandCheckout(['pnpm-lock.yaml', 'package.json',
    'apps/web/next.config.ts']));
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(got.lines, [
    `targeted | ${VITEST_PNPM} | ${UNIT_CELL} | ${JUNIT} | junit | none | module: vitest`,
    'serve | pnpm run dev | none | none | none | none | module: nextjs',
    'App address: http://localhost:3000/',
  ]);
  // Each glob of when matches a file: with no Next.js config, no serve line.
  const bare = commands(plugin, commandCheckout(['pnpm-lock.yaml']));
  assert.deepEqual(bare.lines.map((line) => line.split(' | ')[0]), ['targeted']);
});

test('commands: an npm checkout gets the npm rows; of two rows that apply, the first counts', () => {
  const plugin = commandModules({ vitest: COMMAND_ROWS.vitest, nextjs: COMMAND_ROWS.nextjs });
  const got = commands(plugin, commandCheckout(['package-lock.json', 'next.config.js']));
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(got.lines, [
    `targeted | ${VITEST_NPM} | ${UNIT_CELL} | ${JUNIT} | junit | none | module: vitest`,
    'serve | npm run dev | none | none | none | none | module: nextjs',
    'App address: http://localhost:3000/',
  ]);
  const both = commands(plugin, commandCheckout(['package-lock.json', 'pnpm-lock.yaml']));
  assert.equal(both.lines[0],
    `targeted | ${VITEST_PNPM} | ${UNIT_CELL} | ${JUNIT} | junit | none | module: vitest`);
});

test('commands: with no check-commands.json, no module offers a command', () => {
  const plugin = commandModules({ vitest: null, nextjs: null });
  const got = commands(plugin, commandCheckout(['pnpm-lock.yaml']));
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(got.lines, ['No module offers check commands.']);
  // A plugin folder of a runtime reads the modules of the harness home above it. A
  // QORY_HARNESS_HOME of another home, whose module offers jest, changes no row.
  const home = path.dirname(path.dirname(commandModules({ vitest: COMMAND_ROWS.vitest })));
  const decoy = path.dirname(path.dirname(commandModules({ jest: COMMAND_ROWS.jest })));
  const runtime = (top) => {
    const folder = path.join(top, 'claude', 'plugin');
    fs.mkdirSync(path.join(folder, 'skills'), { recursive: true });
    fs.symlinkSync(path.join(MODULES, 'software-factory/skills/running-a-software-workflow'),
      path.join(folder, 'skills', 'running-a-software-workflow'));
    return folder;
  };
  const fromHome = call({ cwd: commandCheckout(['pnpm-lock.yaml']), plugin: runtime(home),
    env: { QORY_HARNESS_HOME: decoy } }, ['commands']);
  assert.deepEqual(fromHome.lines, [
    `targeted | ${VITEST_PNPM} | ${UNIT_CELL} | ${JUNIT} | junit | none | module: vitest`]);
  // A runtime in no home reads no module, also with QORY_HARNESS_HOME set to a home.
  const homeless = call({ cwd: commandCheckout(['pnpm-lock.yaml']),
    plugin: runtime(path.join(tmp, `no-home-${++folders}`)), env: { QORY_HARNESS_HOME: home } },
  ['commands']);
  assert.deepEqual(homeless.lines, ['No module offers check commands.']);
  // A folder that is in no checkout exits 3.
  const outside = path.join(tmp, `no-checkout-${++folders}`);
  fs.mkdirSync(outside);
  assert.equal(commands(plugin, outside).status, 3);
});

test('commands: bad data in check-commands.json exits 3 with the fix', () => {
  const checkout = commandCheckout(['pnpm-lock.yaml']);
  const bad = (rows) => commands(commandModules({ vitest: rows }), checkout);
  // starts returns a pattern for a finding that starts with text, in which FILE is the file.
  const starts = (text) => new RegExp(`^${text.replace('FILE',
    'check-commands.json of the module vitest').replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}`);
  const targeted = (tests) => [{ kind: 'targeted', when: ['x'], command: 'x', tests,
    result: RESULT }];
  // A glob of 200 characters with a space inside it fits.
  assert.equal(bad(targeted([`a b${'c'.repeat(197)}`])).status, 0);
  const cases = [
    ['{"kind": ', new RegExp('^Write check-commands\\.json of the module vitest as valid ' +
      'JSON\\. +check-commands\\.json of the module vitest does not parse\\.$')],
    [{ kind: 'targeted' }, starts('Write FILE as a list.')],
    [[{ kind: 'unit', when: ['x'], command: 'x' }],
      starts('Set /0/kind of FILE to a value that the schema lists.')],
    // A row is of a kind of a plan only.
    ...['full', 'test', 'lint', 'types', 'build', 'install'].map((kind) => [[{ kind,
      when: ['x'], command: 'x' }], starts('Set /0/kind of FILE to a value that the schema ' +
      'lists.')]),
    [[{ kind: 'targeted', when: ['x'], command: 'x', result: RESULT }],
      starts('Add the member tests to /0 of FILE.')],
    [[{ kind: 'targeted', when: ['x'], command: 'x', tests: ['x'] }],
      starts('Add the member result to /0 of FILE.')],
    [targeted([]), starts('Give /0/tests of FILE at least 1 entry.')],
    [targeted(Array(51).fill('x')),
      starts('Cut /0/tests of FILE to at most 50 entries. It has 51.')],
    // A glob has no |, no backtick, no space at its start or end, and at most 200 characters.
    ...['a|b', 'a`b', ' a', 'a ', ' '].map((glob) => [targeted([glob]),
      starts('Write /0/tests/0 of FILE so that it matches its pattern. One glob of at most ' +
        '200 characters, with no |, no backtick and no space at its start or end.')]),
    [targeted(['a'.repeat(201)]), starts('Cut /0/tests/0 of FILE to at most 200 characters.')],
    // Only targeted has tests.
    [[{ kind: 'serve', when: ['x'], command: 'x', tests: ['x'],
      address: 'http://localhost:3000/' }], starts('Remove /0/tests of FILE.')],
    [[{ kind: 'serve', when: ['x'], command: 'x' }], /^Add the member address to \/0 of /],
    [[{ kind: 'serve', when: ['x'], command: 'x', address: 'http://localhost:3000/',
      result: RESULT }], starts('Remove /0/result of FILE.')],
    [[{ kind: 'serve', when: [], command: 'x', address: 'http://localhost:3000/' }],
      starts('Give /0/when of FILE at least 1 entry.')],
    [[{ kind: 'serve', when: ['x'], command: 'a | b', address: 'http://localhost:3000/' }],
      starts('Remove U+007C from /0/command of FILE. One line with no | and no backtick')],
    [targeted(['x']).map((row) => ({ ...row,
      result: { file: 'reports/../junit.xml', format: 'junit' } })),
    starts('Write /0/result/file of FILE so that it matches its pattern.')],
    [targeted(['x']).map((row) => ({ ...row, result: { file: 'a.xml', format: 'J Unit' } })),
      starts('Write /0/result/format of FILE so that it matches its pattern.')],
    [targeted(['x']).map((row) => ({ ...row, result: { file: 'a.xml', format: 'xunit' } })),
      starts('Set /0/result/format of FILE to a format that a module reads.')],
    // Only targeted has a rerun template, and it names the failed test, by no {path}.
    [[{ kind: 'serve', when: ['x'], command: 'x', address: 'http://localhost:3000/',
      rerun: 'x {name}' }], starts('Remove /0/rerun of FILE.')],
    ...['x', 'x {path} {name}'].map((rerun) => [targeted(['x']).map((row) => ({ ...row, rerun })),
      starts('Write /0/rerun of FILE so that it matches its pattern.')]),
    [targeted(['x']).map((row) => ({ ...row, result: { file: 'a.xml' } })),
      /^Add the member format to \/0\/result of check-commands\.json of the module vitest\.$/],
  ];
  for (const [rows, pattern] of cases) {
    const got = bad(rows);
    assert.equal(got.status, 3, got.out);
    assert.match(got.findings[0], pattern, got.out);
  }
  // A folder in place of the file, and a file above 256 KB.
  const folder = commandModules({ vitest: null });
  fs.mkdirSync(path.join(path.dirname(folder), 'vitest', 'check-commands.json'));
  const notFile = commands(folder, checkout);
  assert.equal(notFile.status, 3, notFile.out);
  assert.match(notFile.findings[0], starts('Fix FILE: make it a regular file.'));
  const large = bad(`[${' '.repeat(256 * 1024)}]`);
  assert.equal(large.status, 3, large.out);
  assert.match(large.findings[0],
    /^Cut check-commands\.json of the module vitest to at most 256 KB\. It has 262146 bytes\.$/);
});

// serveRow returns a fast-track proposal fixture whose ## Commands has a serve row with command
// and source, and the App address under the table.
const serveRow = (command, source) => withCommands(
  `| serve | \`${command}\` | none | none | none | none | ${source} |`, '',
  'App address: `http://localhost:3000/`');

// serveRows returns the serve row of a module whose command is command.
const serveRows = (command, when = ['package.json']) => [{ kind: 'serve', when, command,
  address: 'http://localhost:3000/' }];

test('commands: two modules for one kind need a pick in qory.yaml, and the pick wins', () => {
  const plugin = commandModules({ jest: COMMAND_ROWS.jest, vite: serveRows('npx vite'),
    vitest: COMMAND_ROWS.vitest, webpack: serveRows('npx webpack serve') });
  const checkout = commandCheckout(['pnpm-lock.yaml', 'package.json', 'src/a.test.ts']);
  const got = commands(plugin, checkout);
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(got.lines, [
    'Set harness.extensions.software-factory.check_commands.targeted in qory.yaml to jest or vitest.',
    '  jest and vitest offer targeted commands for the same files, such as src/a.test.ts.',
    'Set harness.extensions.software-factory.check_commands.serve in qory.yaml to vite or webpack.',
    '  vite and webpack offer serve check commands.',
    'Checked the module picks of qory.yaml: 2 findings.',
  ]);
  // Three modules: the line after the fix names each, with no count.
  const three = commandModules({ ava: [{ kind: 'targeted', when: ['package.json'],
    command: 'npx ava', tests: ['src/**'], result: { file: 'reports/ava.xml', format: 'junit' } }],
  jest: COMMAND_ROWS.jest, vitest: COMMAND_ROWS.vitest });
  assert.deepEqual(commands(three, checkout).lines.slice(0, 2), [
    'Set harness.extensions.software-factory.check_commands.targeted in qory.yaml to one module.',
    '  ava, jest, and vitest offer targeted commands for the same files, such as src/a.test.ts.',
  ]);
  // The pick of the harness report outside a run.
  const report = (value) => {
    fs.mkdirSync(path.join(checkout, '.qory'), { recursive: true });
    fs.writeFileSync(path.join(checkout, '.qory/harness-report.json'),
      JSON.stringify({ extensions: { 'software-factory': { check_commands: value } } }));
  };
  report({ targeted: 'jest', serve: 'webpack' });
  const picked = commands(plugin, checkout);
  assert.equal(picked.status, 0, picked.out);
  assert.deepEqual(picked.lines, [
    `targeted | npx jest --ci | ${UNIT_CELL} | reports/junit.xml | junit | none | module: jest`,
    'serve | npx webpack serve | none | none | none | none | module: webpack',
    'App address: http://localhost:3000/']);
  // The pick of the inputs of a run, which wins over the report.
  const inputs = path.join(checkout, 'inputs.json');
  const run = { qory: { harness_extensions: { 'software-factory': {
    check_commands: { targeted: 'vitest', serve: 'vite' } } } } };
  fs.writeFileSync(inputs, JSON.stringify({ ...run, target: { kind: 'repository' } }));
  assert.deepEqual(commands(plugin, checkout, '--inputs', inputs).lines.filter((line) =>
    line.includes(' | ')).map((line) => line.split(' | ').at(-1)),
  ['module: vitest', 'module: vite']);
  // With --only-with-target, a run with no target reads no checkout, also from a folder that
  // is in none.
  fs.writeFileSync(inputs, JSON.stringify(run));
  const outside = path.join(tmp, `no-target-${++folders}`);
  fs.mkdirSync(outside);
  const none = commands(plugin, outside, '--inputs', inputs, '--only-with-target');
  assert.equal(none.status, 0, none.out);
  assert.deepEqual(none.lines, ['No module offers check commands: the run has no target.']);
  // A pick of a module that offers no command for its kind, and a pick for a kind that no
  // module offers.
  report({ targeted: 'vite', serve: 'webpack' });
  const wrong = commands(plugin, checkout);
  assert.equal(wrong.status, 0, wrong.out);
  assert.deepEqual(wrong.findings, [
    'serve | npx webpack serve | none | none | none | none | module: webpack',
    'App address: http://localhost:3000/',
    'Set harness.extensions.software-factory.check_commands.targeted in qory.yaml to jest or vitest. vite offers no targeted check command for this checkout.',
    'Checked the module picks of qory.yaml: 1 finding.',
  ]);
  const bare = commandCheckout(['pnpm-lock.yaml', 'package.json', 'src/a.test.ts']);
  fs.mkdirSync(path.join(bare, '.qory'));
  fs.writeFileSync(path.join(bare, '.qory/harness-report.json'), JSON.stringify({
    extensions: { 'software-factory': { check_commands: { targeted: 'jest', serve: 'vite' } } } }));
  assert.deepEqual(commands(commandModules({ jest: COMMAND_ROWS.jest }), bare).findings
    .slice(-2, -1), ['Remove harness.extensions.software-factory.check_commands.serve from qory.yaml. No module offers serve check commands for this checkout.']);
  // A pick in another form, and of another kind, exits 3.
  report({ targeted: 3 });
  assert.equal(commands(plugin, checkout).status, 3);
  report({ lint: 'eslint' });
  assert.equal(commands(plugin, checkout).status, 3);
  // Long names keep the first line within 100 characters, and the next line has them whole.
  const long = commandModules({ 'vite-dev-server': serveRows('npx vite'),
    'webpack-dev-server-strict': serveRows('npx webpack serve') });
  const longCheckout = commandCheckout(['package.json']);
  assert.deepEqual(commands(long, longCheckout).lines, [
    'Set harness.extensions.software-factory.check_commands.serve in qory.yaml to one module.',
    '  vite-dev-server and webpack-dev-server-strict offer serve check commands.',
    'Checked the module picks of qory.yaml: 1 finding.',
  ]);
  fs.mkdirSync(path.join(longCheckout, '.qory'));
  fs.writeFileSync(path.join(longCheckout, '.qory/harness-report.json'), JSON.stringify({
    extensions: { 'software-factory': { check_commands: { serve: 'vite' } } } }));
  assert.deepEqual(commands(long, longCheckout).lines, [
    'Set harness.extensions.software-factory.check_commands.serve in qory.yaml to one module.',
    '  vite offers no serve check command for this checkout. vite-dev-server and webpack-dev-server-strict offer one.',
    'Checked the module picks of qory.yaml: 1 finding.',
  ]);
  // One module with a long name: the line after the fix names it.
  const one = commandModules({ 'webpack-dev-server-for-monorepos': serveRows('npx webpack serve') });
  assert.deepEqual(commands(one, longCheckout).lines, [
    'Set harness.extensions.software-factory.check_commands.serve in qory.yaml to one module.',
    '  vite offers no serve check command for this checkout. webpack-dev-server-for-monorepos offers one.',
    'Checked the module picks of qory.yaml: 1 finding.',
  ]);
});

test('commands: each first line that names a module file keeps at most 100 characters', () => {
  const name = 'm'.repeat(80);
  const checkout = commandCheckout(['package.json']);
  // firstLine runs the verb with the file of the module given, and returns the first line,
  // after it checked the exit 3, the length and that the line names a cut of the module.
  const firstLine = (plugin) => {
    const got = commands(plugin, checkout);
    assert.equal(got.status, 3, got.out);
    const [line] = got.lines;
    assert.ok([...line].length <= 100, `${[...line].length}: ${line}`);
    assert.match(line, /check-commands\.json of the module m{4,}\.\.\./, line);
    return line;
  };
  const folder = commandModules({ [name]: null });
  fs.mkdirSync(path.join(path.dirname(folder), name, 'check-commands.json'));
  assert.match(firstLine(folder),
    /^Fix check-commands\.json of the module m+\.\.\.: make it a regular file\.$/);
  assert.match(firstLine(commandModules({ [name]: '[' })),
    /^Write check-commands\.json of the module m+\.\.\. as valid JSON\.$/);
  assert.match(firstLine(commandModules({ [name]: `[${' '.repeat(256 * 1024)}]` })),
    /^Cut check-commands\.json of the module m+\.\.\. to at most 256 KB\.$/);
  // A folder of the module that cannot be read: its file cannot be read.
  const closed = commandModules({ [name]: '[]' });
  const module = path.join(path.dirname(closed), name);
  fs.chmodSync(module, 0o000);
  try {
    assert.match(firstLine(closed),
      /^Fix check-commands\.json of the module m+\.\.\.: it cannot be read\.$/);
  } finally {
    fs.chmodSync(module, 0o755);
  }
  // Each kind of finding of the schema.
  const targeted = (fields) => [{ kind: 'targeted', when: ['x'], command: 'x', tests: ['x'],
    ...fields }];
  const serve = (fields) => [{ kind: 'serve', when: ['x'], command: 'x',
    address: 'http://localhost:3000/', ...fields }];
  for (const [rows, pattern] of [
    [{}, /^Write check-commands\.json of the module m+\.\.\. as a list\.$/],
    [[{ kind: 'unit', when: ['x'], command: 'x' }], /^Set \/0\/kind of .* to a value that the schema lists\.$/],
    [targeted({}), /^Add the member result to \/0 of /],
    [targeted({ result: { file: 'a.xml' } }), /^Add the member format to \/0\/result of /],
    [targeted({ result: { file: 'a.xml', format: 'xunit' } }), /^Set \/0\/result\/format of /],
    [targeted({ result: { file: '../a.xml', format: 'junit' } }), /^Write \/0\/result\/file of .* so that it matches its pattern\.$/],
    [serve({ when: [] }), /^Give \/0\/when of .* at least 1 entry\.$/],
    [serve({ command: 'a | b' }), /^Remove U\+007C from \/0\/command of /],
    [serve({ zz: 1 }), /^Remove the member "zz" from \/0 of /],
    [serve({ result: RESULT }), /^Remove \/0\/result of .*\.$/],
  ]) {
    const plugin = commandModules({ [name]: rows });
    assert.match(firstLine(plugin), pattern);
    // The line after it names the file whole.
    assert.equal(commands(plugin, checkout).lines[1],
      `  The file is check-commands.json of the module ${name}.`);
  }
  // A short name stays whole, with no such line.
  const whole = commands(commandModules({ vitest: targeted({}) }), checkout);
  assert.deepEqual(whole.lines.slice(0, 1),
    ['Add the member result to /0 of check-commands.json of the module vitest.']);
  assert.ok(!whole.out.includes('The file is'), whole.out);
});

test('commands: a row whose Result format no module reads exits 3 with the formats', () => {
  // Catches: a format that passes the schema's pattern and that no composed module reads.
  const checkout = commandCheckout(['pnpm-lock.yaml']);
  const rows = [{ kind: 'targeted', when: ['x'], command: 'x', tests: ['**/*.ts'],
    result: { file: 'out/r.xml', format: 'xunit' } }];
  const got = commands(commandModules({ vitest: rows }), checkout);
  assert.equal(got.status, 3, got.out);
  assert.deepEqual(got.lines.slice(0, 2), ['Set /0/result/format of check-commands.json of the ' +
    'module vitest to a format that a module reads.', '  The formats are gotest, junit, ' +
    'libtest, tap or trx. The harness has no reader for "xunit".']);
});

test('commands: the line of a targeted row has its rerun template, or none', () => {
  const checkout = commandCheckout(['go.mod']);
  const rows = [{ kind: 'targeted', when: ['go.mod'], command: 'go test -json ./{folder}/...',
    tests: ['**/*_test.go'], result: { file: 'out/go.json', format: 'gotest' },
    rerun: "go test -json -run '^{name}$' {classname}" }];
  const got = commands(commandModules({ golang: rows }), checkout);
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(got.lines, ['targeted | go test -json ./{folder}/... | `**/*_test.go` | ' +
    "out/go.json | gotest | go test -json -run '^{name}$' {classname} | module: golang"]);
});

test('commands: the check before a push reads the picks of the run with --inputs', () => {
  const read = (file) => fs.readFileSync(path.join(MODULES, file), 'utf8').replace(/\s+/g, ' ');
  assert.ok(read('core/skills/running-a-workflow/SKILL.md').includes(
    'run `check` with the type and each file that the push sends; when the prompt gives an ' +
    'input file, run `checks.cjs check <type> --inputs <input file> <file>...`.'));
  assert.ok(read('software-factory/skills/workflow-analyze-request/SKILL.md').includes(
    'Before each push, check as "Check before each push" of `running-a-workflow` lists'));
  // The pick of the run makes a Source of the other module false; without --inputs the
  // checkout has no harness report, so no pick counts.
  const plugin = commandModules({ vite: serveRows('npx vite'),
    webpack: serveRows('npx webpack serve') });
  const checkout = commandCheckout(['package.json']);
  const root = serveRow('npx vite', 'module: vite');
  const inputs = path.join(tmp, `push-inputs-${++folders}.json`);
  fs.writeFileSync(inputs, JSON.stringify({ qory: { harness_extensions: { 'software-factory': {
    check_commands: { serve: 'webpack' } } } }, target: { kind: 'repository' } }));
  const files = FILES.proposal.map((file) => path.join(root, file));
  const checked = (...args) => call({ cwd: checkout, artifacts: [root], plugin },
    ['check', 'proposal', ...args, ...files]);
  passes(checked());
  fails(checked('--inputs', inputs),
    /^Set the Source of serve in proposal\.md .*\.check_commands\.serve in qory\.yaml picks webpack\./);
});

test('the check before a push runs as core writes it, --inputs right after the type', () => {
  const text = fs.readFileSync(path.join(MODULES, 'core/skills/running-a-workflow/SKILL.md'),
    'utf8').replace(/\s+/g, ' ');
  const at = text.indexOf('## Check before each push');
  const [, line] = text.slice(at).match(/`checks\.cjs (check <type> --inputs <input file> [^`]+)`/);
  assert.ok(text.includes(`<skill folder>/checks.cjs ${line}`), 'the form of "Checks"');
  const root = withCommands(LINT, BUILD, FULL);
  const inputs = path.join(tmp, `push-form-${++folders}.json`);
  fs.writeFileSync(inputs, JSON.stringify({ qory: { harness_extensions: {} } }));
  const files = FILES.proposal.map((file) => path.join(root, file));
  const argv = line.replace('<type>', 'proposal').replace('<input file>', inputs).split(' ')
    .flatMap((word) => (word === '<file>...' ? files : [word]));
  assert.deepEqual(argv.slice(0, 4), ['check', 'proposal', '--inputs', inputs]);
  const got = call({ cwd: root, artifacts: [root] }, argv);
  assert.equal(got.status, 0, got.out);
});

// A draft that still fails its check after the writer's second start never reaches a reviewer:
// the run pushes nothing and ends as the check before a push does.
test('a draft that still fails its check after two writer starts starts no reviewer', () => {
  const read = (file) => fs.readFileSync(path.join(MODULES, file), 'utf8').replace(/\s+/g, ' ');
  const running = read('core/skills/running-a-workflow/SKILL.md');
  assert.ok(running.includes('When it has no finding, start the reviewer, and pass it no line ' +
    'of the script. When it still has findings, start no reviewer, and end as "Check before ' +
    'each push" lists for that case.'));
  assert.ok(running.includes('Push only when `check` has no finding. Otherwise push nothing ' +
    'more, and end as "Failures" lists for a later step, or, before the push of `<output>`, ' +
    'with "The draft of the <output> still breaks its format rules, so the run pushed no ' +
    '<output>."'));
  const explore = read('software-factory/skills/workflow-analyze-request/SKILL.md');
  assert.ok(explore.includes('check its drafts as "Check before each review" of ' +
    '`running-a-workflow` lists') && explore.includes('When a draft still fails, end as the ' +
    'section "Failures" lists for its checks.'));
  assert.ok(explore.split('## Failures')[1].split('## ')[0].includes('The questions still ' +
    'fail their check before a review after the questions writer\'s second start, as the ' +
    'section "Checks" lists: "No proposal: the questions could not be written."'));
  const shape = read('software-factory/skills/workflow-write-specification/SKILL.md');
  assert.ok(shape.includes('When it prints no line, start ${qory:agents/shape-reviewer}'));
  assert.ok(shape.includes('With any pending item, do step 3 for only those workflows, then ' +
    'this step again.'));
  assert.ok(shape.includes('For a line of a `check`, start no `shape-reviewer` and push ' +
    'nothing more first.'));
  for (const [name, text] of [['running', running], ['explore', explore]]) {
    assert.doesNotMatch(text, /also when `check` still exits with 1|still with 1 after/, name);
  }
});

test('commands: the kinds of a row are the keys of check_commands in qory.yaml', () => {
  const skill = path.join(MODULES, 'software-factory/skills/running-a-software-workflow');
  const read = (file) => JSON.parse(fs.readFileSync(path.join(skill, file), 'utf8'));
  const kinds = read('schemas/check-commands.schema.json').items.properties.kind.enum;
  const settings = read('extensions.schema.json').properties;
  assert.deepEqual(kinds, ['targeted', 'serve']);
  assert.deepEqual(Object.keys(settings.check_commands.properties), kinds);
  for (const key of ['commands', 'install_command']) assert.ok(!Object.hasOwn(settings, key), key);
});

test('commands: the commands of a folder are qory.commands, or those of its entry', () => {
  const settings = require(path.join(MODULES,
    'software-factory/skills/running-a-software-workflow/lib/repository-settings.cjs'));
  const folder = '.qory/change-requests/example-web-1a2b3c4d';
  const inputs = (qory) => {
    const file = path.join(tmp, `commands-inputs-${++folders}.json`);
    fs.writeFileSync(file, JSON.stringify({ qory }));
    return file;
  };
  const lists = require(path.join(MODULES,
    'software-factory/skills/running-a-software-workflow/lib/run-lists.cjs'));
  const env = {};
  lists.bindHome(env, null);
  const read = (qory, where) => settings.commands({ inputs: inputs(qory), top: tmp, env,
    folder: where });
  // No inputs, and inputs with no commands, set no kind.
  assert.deepEqual(settings.commands({ top: tmp, env }).commands, {});
  assert.deepEqual(read({}).commands, {});
  assert.deepEqual(read({ commands: { test: 'npm test', install: 'npm ci' } }).commands,
    { test: 'npm test', install: 'npm ci' });
  // A folder of a change request takes the commands of its entry, not those of the run.
  const both = { commands: { test: 'npm test' }, change_requests: [
    { name: 'example-web-1a2b3c4d', folder, commands: { lint: 'pnpm lint' } }] };
  assert.deepEqual(read(both, folder).commands, { lint: 'pnpm lint' });
  assert.deepEqual(read({ ...both, change_requests: [{ ...both.change_requests[0],
    commands: undefined }] }, folder).commands, {});
  // commands that is no map, and a folder with no entry, are a fault of the inputs.
  const bad = read({ commands: ['npm test'] });
  assert.equal(bad.problem, 'Give --inputs the inputs.json that qory wrote for the run.');
  assert.deepEqual(bad.more, ['commands in inputs.json is a list, not a map, so the commands ' +
    'of the repository are unknown.']);
  assert.match(read({ change_requests: [] }, folder).more[0],
    /^qory\.change_requests in inputs\.json has no entry of \.qory\/change-requests\//);
});

test('cut keeps a combining mark with its character', () => {
  const { cut } = require('../modules/core/skills/running-a-workflow/lib/base.cjs');
  assert.equal(cut('abcdefghij', 8), 'abcde...');
  assert.equal(cut('abcde\u0301fghij', 8), 'abcd...');
  assert.equal(cut('abcd\u0301\u0302efghij', 8), 'abc...');
  assert.equal(cut('abc', 8), 'abc');
});

test('commands: the verb and the check leave out a tracked path that is no UTF-8 text', () => {
  const { execFileSync, spawnSync } = require('node:child_process');
  const plugin = commandModules({ nextjs: [{ kind: 'serve', when: ['*.lock'],
    command: 'npm run dev', address: 'http://localhost:3000/' }] });
  const checkout = commandCheckout([]);
  const blob = execFileSync('git', ['hash-object', '-w', '--stdin'], { cwd: checkout,
    input: '{}\n' }).toString().trim();
  // The name is the bytes "b", 0xff and ".lock": no UTF-8, so no glob matches it.
  const name = Buffer.concat([Buffer.from('b'), Buffer.from([0xff]), Buffer.from('.lock')]);
  const added = spawnSync('git', ['-C', checkout, 'update-index', '--add', '-z', '--index-info'],
    { input: Buffer.concat([Buffer.from(`100644 ${blob}\t`), name, Buffer.from([0])]) });
  assert.equal(added.status, 0, String(added.stderr));
  const verb = commands(plugin, checkout);
  assert.equal(verb.status, 0, verb.out);
  assert.deepEqual(verb.lines, ['No module offers check commands.']);
  const root = serveRow('npm run dev', 'module: nextjs');
  const checked = call({ cwd: checkout, artifacts: [root], plugin },
    ['check', 'proposal', ...FILES.proposal.map((file) => path.join(root, file))]);
  fails(checked, /and module nextjs offers no serve command for this checkout\./);
});

test('commands: plan-implementation reads the checkout with no target, and Explore does not',
  () => {
  const read = (skill) => fs.readFileSync(path.join(MODULES, 'software-factory/skills', skill,
    'SKILL.md'), 'utf8').replace(/\s+/g, ' ');
  const plan = read('workflow-plan-implementation');
  assert.ok(plan.includes('Run `<skill folder>/checks.cjs commands --inputs <input file>` once'));
  assert.ok(plan.includes('Run `check build-plan --inputs <input file> <folder>/build-plan.md`'));
  assert.doesNotMatch(plan, /--only-with-target/);
  assert.ok(read('workflow-analyze-request').includes(
    '<script folder>/checks.cjs commands --inputs <input file> --only-with-target'));
  // The same run with no target: plan-implementation's call reads the checkout, Explore's
  // reads no checkout.
  const plugin = commandModules({ jest: COMMAND_ROWS.jest, vitest: COMMAND_ROWS.vitest });
  const checkout = commandCheckout(['pnpm-lock.yaml', 'package.json']);
  const inputs = path.join(tmp, `no-target-inputs-${++folders}.json`);
  fs.writeFileSync(inputs, JSON.stringify({ qory: { harness_extensions: {} } }));
  const planned = commands(plugin, checkout, '--inputs', inputs);
  assert.equal(planned.status, 0, planned.out);
  assert.deepEqual(planned.lines, [
    `targeted | npx jest --ci | ${UNIT_CELL} | reports/junit.xml | junit | none | module: jest`,
    `targeted | ${VITEST_PNPM} | ${UNIT_CELL} | ${JUNIT} | junit | none | module: vitest`]);
  const explore = commands(plugin, checkout, '--inputs', inputs, '--only-with-target');
  assert.equal(explore.status, 0, explore.out);
  assert.deepEqual(explore.lines, ['No module offers check commands: the run has no target.']);
  // The flag needs --inputs, and comes once.
  assert.equal(commands(plugin, checkout, '--only-with-target').status, 2);
  assert.equal(commands(plugin, checkout, '--inputs', inputs, '--only-with-target',
    '--only-with-target').status, 2);
});

test('commands --folder prints the lines of a folder, with the picks of its qory.yaml', () => {
  const plugin = commandModules({ jest: COMMAND_ROWS.jest, vitest: COMMAND_ROWS.vitest });
  // The working folder has no pnpm lock and picks jest. The folder web has one, so jest and
  // vitest both offer a targeted command for its test file, and its qory.yaml picks vitest.
  const checkout = commandCheckout(['package.json']);
  const name = 'example-web-1a2b3c4d';
  const folder = `.qory/change-requests/${name}`;
  commandCheckout(['pnpm-lock.yaml', 'package.json', 'src/a.test.ts'],
    path.join(checkout, folder));
  fs.mkdirSync(path.join(checkout, '.qory/change-requests/example-docs-2b3c4d5e'));
  // inputsWith writes inputs.json whose entry of web has harness_extensions web, or none for
  // undefined, and returns its path.
  const inputsWith = (web) => {
    const file = path.join(tmp, `folder-inputs-${++folders}.json`);
    const jest = { 'software-factory': { check_commands: { targeted: 'jest' } } };
    fs.writeFileSync(file, JSON.stringify({ qory: { harness_extensions: jest, change_requests: [
      { name: 'example-shop-0a1b2c3d', folder: '.', why: 'source', harness_extensions: jest },
      { name, folder, why: 'source', ...(web === undefined ? {} : { harness_extensions: web }) },
      { name: 'example-docs-2b3c4d5e', folder: '.qory/change-requests/example-docs-2b3c4d5e',
        why: 'named', harness_extensions: {} }] } }));
    return file;
  };
  const inputs = inputsWith({ 'software-factory': { check_commands: { targeted: 'vitest' } } });
  const working = commands(plugin, checkout, '--inputs', inputs);
  assert.equal(working.status, 0, working.out);
  assert.deepEqual(working.lines.map((line) => line.split(' | ').at(-1)), ['module: jest']);
  const web = commands(plugin, checkout, '--inputs', inputs, '--folder', name);
  assert.equal(web.status, 0, web.out);
  assert.deepEqual(web.lines,
    [`targeted | ${VITEST_PNPM} | ${UNIT_CELL} | ${JUNIT} | junit | none | module: vitest`]);
  // With no pick in the folder's qory.yaml, the finding names that file.
  const open = commands(plugin, checkout, '--inputs', inputsWith({}), '--folder', name);
  assert.equal(open.status, 0, open.out);
  assert.deepEqual(open.findings, ['Set harness.extensions.software-factory.check_commands.' +
    'targeted in qory.yaml to jest or vitest. jest and vitest offer targeted commands for the ' +
    `same files, such as src/a.test.ts. The file is ${folder}/qory.yaml.`,
    'Checked the module picks of qory.yaml: 1 finding.']);
  // An entry with no harness_extensions is a fault of the inputs.
  const fault = commands(plugin, checkout, '--inputs', inputsWith(undefined), '--folder', name);
  assert.equal(fault.status, 3, fault.out);
  assert.match(fault.out, new RegExp('^Give --inputs the inputs\\.json that qory wrote for the ' +
    `run\\.\\n {2}The entry ${name} of qory\\.change_requests in inputs\\.json has no member ` +
    'harness_extensions, which qory writes, so the settings of the folder are unknown\\.'));
  // check build-plan reads the files and the picks of the folder of a section.
  const { moduleSource } = commandLib();
  const { Context } = require('../modules/core/skills/running-a-workflow/lib/context.cjs');
  const { bindHome } = require(path.join(MODULES,
    'software-factory/skills/running-a-software-workflow/lib/run-lists.cjs'));
  // contextOf returns the context of a check with the inputs.json file.
  const contextOf = (file) => {
    const env = {};
    bindHome(env, null);
    return Object.assign(new Context(tmp, 'check', tmp, tmp, null),
      { plugin, workingFolder: checkout, inputs: file, env });
  };
  const context = contextOf(inputs);
  assert.equal(moduleSource(context, 'targeted', 'vitest', VITEST_PNPM, folder), null);
  assert.equal(moduleSource(context, 'targeted', 'jest', 'npx jest --ci'), null);
  assert.equal(moduleSource(context, 'targeted', 'vitest', VITEST_PNPM),
    'harness.extensions.software-factory.check_commands.targeted in qory.yaml picks jest');
  assert.equal(moduleSource(context, 'targeted', 'jest', 'npx jest --ci', folder),
    'harness.extensions.software-factory.check_commands.targeted in ' +
    `${folder}/qory.yaml picks vitest`);
  assert.throws(() => moduleSource(contextOf(inputsWith(undefined)), 'targeted', 'vitest',
    VITEST_PNPM, folder), (error) => /has no member harness_extensions, which qory writes/
    .test(error.more.join('\n')));
  // A named folder, the working folder's name and an unknown name are no folder of the run.
  for (const other of ['example-docs-2b3c4d5e', 'example-shop-0a1b2c3d', 'example-x-3c4d5e6f']) {
    const got = commands(plugin, checkout, '--inputs', inputs, '--folder', other);
    assert.equal(got.status, 3, got.out);
    assert.match(got.out, new RegExp('^Give --folder the name of a folder of the run\\.\\n {2}' +
      `${other} is none\\. A folder of the run is the folder of a change request that every run ` +
      `of the work item has\\. The run has ${name}\\.`));
  }
  // A folder of the run that is no checkout of its own exits 3.
  const bare = path.join(tmp, `folder-inputs-${++folders}.json`);
  fs.writeFileSync(bare, JSON.stringify({ qory: { harness_extensions: {}, change_requests: [
    { name: 'example-docs-2b3c4d5e', folder: '.qory/change-requests/example-docs-2b3c4d5e',
      why: 'source' }] } }));
  const none = commands(plugin, checkout, '--inputs', bare, '--folder', 'example-docs-2b3c4d5e');
  assert.equal(none.status, 3, none.out);
  assert.match(none.out, /^Start the run again: the folder of the change request is no checkout\./);
  // --folder needs --inputs and a name.
  assert.equal(commands(plugin, checkout, '--folder', name).status, 2);
  assert.equal(commands(plugin, checkout, '--inputs', inputs, '--folder').status, 2);
});

test('commands: with a kind to settle, the verb still prints the lines of the other kinds', () => {
  const plugin = commandModules({ jest: COMMAND_ROWS.jest, nextjs: COMMAND_ROWS.nextjs,
    vitest: COMMAND_ROWS.vitest });
  const got = commands(plugin, commandCheckout(['pnpm-lock.yaml', 'package.json',
    'next.config.js', 'a.test.tsx']));
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(got.lines.slice(-3), [
    'Set harness.extensions.software-factory.check_commands.targeted in qory.yaml to jest or vitest.',
    '  jest and vitest offer targeted commands for the same files, such as a.test.tsx.',
    'Checked the module picks of qory.yaml: 1 finding.',
  ]);
  assert.match(got.lines[0], /^serve \| .* \| module: nextjs$/);
});

test('commands: Explore goes on with a pick to settle, and ends on a broken module file', () => {
  const read = (skill) => fs.readFileSync(path.join(MODULES, 'software-factory/skills', skill,
    'SKILL.md'), 'utf8').replace(/\s+/g, ' ');
  const has = (text, ...phrases) => phrases.forEach((one) => assert.ok(text.includes(one), one));
  const explore = read('workflow-analyze-request');
  has(explore, 'When its last line starts with "Checked the module picks", the run goes on, ' +
    'and adds no `run_again` point for it',
    'Each finding is a module point, which only a person can settle.',
    'With 2 or 3, end the run as the section "Failures" lists for the checks script.',
    'the module lines, any module points, the lines');
  has(explore, 'it prints the module lines of the other kinds first, or none, then the findings');
  has(read('writing-proposals'), 'Only a person can settle a module point. List each under ' +
    '"What only a person can settle" as an `Add:` item');
  // In a run with no number, a module point never stops the push.
  has(explore, 'A module point never decides the direction, so it never stops the push');
  has(read('writing-proposals'), 'A module point needs no question to go on, and it never ' +
    'decides the direction: list it as "The commands" says, and the run still pushes the proposal.');
  // The verb that Explore runs: 0 with the fix first for a pick to settle, 3 for a broken file.
  const checkout = commandCheckout(['pnpm-lock.yaml', 'package.json', 'src/a.test.ts']);
  const inputs = path.join(tmp, `explore-inputs-${++folders}.json`);
  fs.writeFileSync(inputs, JSON.stringify({ qory: { harness_extensions: {} },
    target: { kind: 'repository' } }));
  const open = commands(commandModules({ jest: COMMAND_ROWS.jest, vitest: COMMAND_ROWS.vitest }),
    checkout, '--inputs', inputs, '--only-with-target');
  assert.equal(open.status, 0, open.out);
  assert.deepEqual(open.lines, [
    'Set harness.extensions.software-factory.check_commands.targeted in qory.yaml to jest or vitest.',
    '  jest and vitest offer targeted commands for the same files, such as src/a.test.ts.',
    'Checked the module picks of qory.yaml: 1 finding.']);
  const broken = commands(commandModules({ jest: '[' }), checkout, '--inputs', inputs,
    '--only-with-target');
  assert.equal(broken.status, 3, broken.out);
});

// The targeted row of a second test tool, whose test files are apart from UNIT_TESTS.
const E2E_COMMAND = 'PLAYWRIGHT_JUNIT_OUTPUT_FILE=reports/e2e.xml pnpm exec playwright test {path}';
const E2E_ROWS = [{ kind: 'targeted', when: ['pnpm-lock.yaml'], command: E2E_COMMAND,
  tests: ['e2e/**'], result: { file: 'reports/e2e.xml', format: 'junit' } }];

const TARGETED_PICK =
  'Set harness.extensions.software-factory.check_commands.targeted in qory.yaml to';

test('commands: targeted gets a line per module while no tracked file is of two', () => {
  const plugin = commandModules({ playwright: E2E_ROWS, vitest: COMMAND_ROWS.vitest });
  const checkout = commandCheckout(['pnpm-lock.yaml', 'src/a.test.ts', 'e2e/orders.spec.ts']);
  const got = commands(plugin, checkout);
  assert.equal(got.status, 0, got.out);
  // Each line has the test files in backticks and the format of the result file.
  assert.deepEqual(got.lines, [
    `targeted | ${E2E_COMMAND} | \`e2e/**\` | reports/e2e.xml | junit | none | module: playwright`,
    `targeted | ${VITEST_PNPM} | ${UNIT_CELL} | ${JUNIT} | junit | none | module: vitest`,
  ]);
  // A Source of each module holds for its command, and for no command of the other module.
  const { moduleSource } = commandLib();
  const context = { plugin, mode: 'check', workingFolder: checkout, extensions: () => ({}),
    env: process.env };
  assert.equal(moduleSource(context, 'targeted', 'vitest', VITEST_PNPM), null);
  assert.equal(moduleSource(context, 'targeted', 'playwright', E2E_COMMAND), null);
  assert.equal(moduleSource(context, 'targeted', 'playwright', VITEST_PNPM),
    'module playwright offers another targeted command');
  // The same globs in two modules, and no tracked file that they match: a line per module.
  const same = commands(commandModules({ jest: COMMAND_ROWS.jest, vitest: COMMAND_ROWS.vitest }),
    commandCheckout(['pnpm-lock.yaml', 'package.json', 'src/a.ts']));
  assert.deepEqual(same.lines.filter((line) => line.startsWith('targeted')), [
    `targeted | npx jest --ci | ${UNIT_CELL} | reports/junit.xml | junit | none | module: jest`,
    `targeted | ${VITEST_PNPM} | ${UNIT_CELL} | ${JUNIT} | junit | none | module: vitest`,
  ]);
  // A pick of a module that offers nothing: targeted needs no pick here, so the fix is to
  // take the pick out.
  fs.mkdirSync(path.join(checkout, '.qory'));
  fs.writeFileSync(path.join(checkout, '.qory/harness-report.json'), JSON.stringify({
    extensions: { 'software-factory': { check_commands: { targeted: 'jest' } } } }));
  const none = commands(plugin, checkout);
  assert.equal(none.status, 0, none.out);
  assert.deepEqual(none.lines, [
    'Remove harness.extensions.software-factory.check_commands.targeted from qory.yaml.',
    '  jest offers no targeted check command for this checkout.',
    'Checked the module picks of qory.yaml: 1 finding.',
  ]);
  // A pick still keeps one module for targeted.
  fs.writeFileSync(path.join(checkout, '.qory/harness-report.json'), JSON.stringify({
    extensions: { 'software-factory': { check_commands: { targeted: 'playwright' } } } }));
  assert.deepEqual(commands(plugin, checkout).lines.filter((line) =>
    line.startsWith('targeted')).map((line) => line.split(' | ').at(-1)),
  ['module: playwright']);
});

test('commands: a tracked file of two targeted modules needs a pick, also with other globs', () => {
  const rows = (tests) => [{ kind: 'targeted', when: ['package.json'], command: 'npx run',
    tests, result: { file: 'reports/a.xml', format: 'junit' } }];
  // The globs differ, and one tracked file matches both.
  const plugin = commandModules({ playwright: rows(['e2e/**']), tsx: rows(['**/*.ts']) });
  const checkout = commandCheckout(['package.json', 'src/a.ts', 'e2e/a.ts']);
  const got = commands(plugin, checkout);
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(got.lines, [`${TARGETED_PICK} playwright or tsx.`,
    '  playwright and tsx offer targeted commands for the same files, such as e2e/a.ts.',
    'Checked the module picks of qory.yaml: 1 finding.']);
  // With no such file, each module has its line.
  const apart = commands(plugin, commandCheckout(['package.json', 'src/a.ts', 'e2e/a.js']));
  assert.equal(apart.status, 0, apart.out);
  assert.equal(apart.lines.length, 2, apart.out);
  // The fix has the modules of the file only: ava shares no file with another module.
  const three = commandModules({ ava: rows(['unit/**']), playwright: rows(['e2e/**']),
    tsx: rows(['**/*.ts']) });
  assert.deepEqual(commands(three, commandCheckout(['package.json', 'unit/a.js', 'e2e/a.ts']))
    .lines, [`${TARGETED_PICK} playwright or tsx.`,
    '  playwright and tsx offer targeted commands for the same files, such as e2e/a.ts.',
    'Checked the module picks of qory.yaml: 1 finding.']);
  // The pick keeps one module, and its line is the one targeted line.
  fs.mkdirSync(path.join(checkout, '.qory'));
  fs.writeFileSync(path.join(checkout, '.qory/harness-report.json'), JSON.stringify({
    extensions: { 'software-factory': { check_commands: { targeted: 'tsx' } } } }));
  const picked = commands(plugin, checkout);
  assert.equal(picked.status, 0, picked.out);
  assert.deepEqual(picked.lines,
    ['targeted | npx run | `**/*.ts` | reports/a.xml | junit | none | module: tsx']);
  // A long path keeps its start and its end, in 80 characters.
  const long = `e2e/${'a'.repeat(60)}/${'b'.repeat(60)}.ts`;
  assert.equal(commands(plugin, commandCheckout(['package.json', long])).lines[1],
    '  playwright and tsx offer targeted commands for the same files, such as ' +
    `${long.slice(0, 39)}...${long.slice(-38)}.`);
  // A file name with a line break stays on the one line of the cause.
  const broken = commands(plugin, commandCheckout(['package.json', 'e2e/a\nb.ts']));
  assert.equal(broken.status, 0, broken.out);
  assert.equal(broken.lines.length, 3, broken.out);
  assert.match(broken.lines[1], /such as e2e\/a b\.ts\.$/);
});

test('commands: a targeted command takes {path} or {folder} once, and ${path} is neither', () => {
  const checkout = commandCheckout(['package.json']);
  const row = (kind, command) => [{ kind, when: ['package.json'], command,
    ...(kind === 'targeted' ? { tests: ['e2e/**'] } : {}),
    ...(kind === 'serve' ? { address: 'http://localhost:3000/' } : {}),
    ...(kind === 'targeted' ? { result: RESULT } : {}) }];
  const status = (kind, command) => commands(commandModules({ tool: row(kind, command) }),
    checkout);
  for (const command of ['tool {path}', 'go test ./{folder}/...', 'tool',
    'OUT=${path} tool {path}', 'OUT=${folder} tool ${path}']) {
    const got = status('targeted', command);
    assert.equal(got.status, 0, got.out);
    assert.equal(got.lines[0].split(' | ')[1], command);
  }
  for (const command of ['tool {path} {path}', 'tool {path} {folder}',
    'tool ${path}{folder} {path}']) {
    const got = status('targeted', command);
    assert.equal(got.status, 3, got.out);
    assert.equal(got.findings[0], 'Write /0/command of check-commands.json of the module tool so ' +
      'that it matches its pattern. A command has {path} or {folder} at most once. ' +
      `It is "${command}".`);
  }
  // Another kind takes neither.
  for (const kind of ['serve']) {
    assert.equal(status(kind, 'tool ${path}').status, 0);
    for (const command of ['tool {path}', 'tool {folder}']) {
      const got = status(kind, command);
      assert.equal(got.status, 3, got.out);
      assert.equal(got.findings[0], 'Write /0/command of check-commands.json of the module tool ' +
        'so that it matches its pattern. Only a targeted command has {path} or {folder}. ' +
        `It is "${command}".`);
    }
  }
});

test('commands: a kind that the schema gains takes no placeholder and no tests', () => {
  const { LIBRARY } = require('../modules/core/skills/running-a-workflow/lib/registry.cjs');
  // A copy of the schema in memory, with one more kind.
  const loaded = LIBRARY.schema.load(path.join(MODULES,
    'software-factory/skills/running-a-software-workflow/schemas'), 'check-commands');
  loaded.schema.items.properties.kind.enum.push('scan');
  const errors = (fields) => LIBRARY.schema.errors(loaded,
    [{ kind: 'scan', when: ['x'], command: 'tool', ...fields }], 'the file');
  assert.deepEqual(errors({}), []);
  assert.deepEqual(errors({ command: 'tool {path}' }), ['Write /0/command of the file so ' +
    'that it matches its pattern.\nOnly a targeted command has {path} or {folder}. It is ' +
    '"tool {path}".']);
  const [tests, ...more] = errors({ tests: ['x'] });
  assert.match(tests, /^Remove \/0\/tests of the file\./);
  assert.deepEqual(more, []);
});


test('commands: a Source "module: <name>" holds only when that module offers the command', () => {
  const plugin = commandModules({ jest: COMMAND_ROWS.jest, nextjs: COMMAND_ROWS.nextjs,
    vitest: COMMAND_ROWS.vitest });
  const deps = { plugin };
  // The folder of a push check is in no checkout: a row of any when counts.
  passes(push(serveRow('npm run dev', 'module: nextjs'), 'proposal', undefined, deps));
  passes(push(serveRow('pnpm run dev', 'module: `nextjs`'), 'proposal', undefined, deps));
  const falseSource = /^Set the Source of serve in proposal\.md to a module that offers its command\. /;
  fails(push(serveRow('pnpm dev', 'module: nextjs'), 'proposal', undefined, deps),
    /^Set the Source of serve in proposal\.md to a module that offers its command\. The Source is "module: nextjs", and module nextjs offers another serve command\./);
  fails(push(serveRow('npm run dev', 'module: vitest'), 'proposal', undefined, deps),
    /and module vitest offers no serve command for this checkout\./);
  fails(push(serveRow('npm run dev', 'module: remix'), 'proposal', undefined, deps), falseSource);
  // With no module file, every Source of that form is false.
  fails(push(serveRow('npm run dev', 'module: nextjs'), 'proposal', undefined,
    { plugin: commandModules({ nextjs: null }) }), falseSource);
  // A push check takes a row of any when, also in a folder that is in a checkout.
  const root = serveRow('npm run dev', 'module: nextjs');
  commandCheckout(['pnpm-lock.yaml'], root);
  passes(push(root, 'proposal', undefined, deps));
  // An old row of a fixed kind with a Source of a module counts for nothing.
  passes(push(withCommands('| full | `npx jest --ci` | none | none | none | none | module: remix |'),
    'proposal', undefined, deps));  // A pick of another module for the kind makes the Source false.
  const two = { plugin: commandModules({ vite: serveRows('npx vite'),
    webpack: serveRows('npx webpack serve') }) };
  const picked = serveRow('npx vite', 'module: vite');
  passes(push(picked, 'proposal', undefined, two));
  fs.mkdirSync(path.join(picked, '.qory'));
  fs.writeFileSync(path.join(picked, '.qory/harness-report.json'), JSON.stringify({
    extensions: { 'software-factory': { check_commands: { serve: 'webpack' } } } }));
  fails(push(picked, 'proposal', undefined, two),
    /^Set the Source of serve in proposal\.md .* and harness\.extensions\.software-factory\.check_commands\.serve in qory\.yaml picks webpack\./);
});

test('commands: the check of a session reads the rows whose when applies to its checkout', () => {
  const plugin = commandModules({ nextjs: COMMAND_ROWS.nextjs });
  const checkout = commandCheckout(['pnpm-lock.yaml', 'next.config.js']);
  const checked = (root, deps = { plugin }) => call({ cwd: checkout, artifacts: [root], ...deps },
    ['check', 'proposal', ...FILES.proposal.map((file) => path.join(root, file))]);
  passes(checked(serveRow('pnpm run dev', 'module: nextjs')));
  // The npm row applies to no file of this checkout: the push check takes it, the check not.
  const npm = serveRow('npm run dev', 'module: nextjs');
  passes(push(npm, 'proposal', undefined, { plugin }));
  fails(checked(npm), /^Set the Source of serve in proposal\.md to a module that offers its command\. The Source is "module: nextjs", and module nextjs offers another serve command\./);
  // A module file that breaks its schema exits 3 in the check too.
  const broken = checked(npm, { plugin: commandModules({ nextjs: '{"kind": ' }) });
  assert.equal(broken.status, 3, broken.out);
  assert.match(broken.findings[0],
    /^Write check-commands\.json of the module nextjs as valid JSON\./, broken.out);
});

test('commands: a check in a checkout takes the rows whose when applies, end --offline none', () => {
  const { moduleSource } = commandLib();
  const plugin = commandModules({ nextjs: COMMAND_ROWS.nextjs });
  const context = (fields) => ({ plugin, extensions: () => ({}), env: process.env, ...fields });
  const checkout = commandCheckout(['pnpm-lock.yaml', 'next.config.js']);
  const inCheckout = context({ mode: 'check', workingFolder: checkout });
  assert.equal(moduleSource(inCheckout, 'serve', 'nextjs', 'pnpm run dev'), null);
  assert.equal(moduleSource(inCheckout, 'serve', 'nextjs', 'npm run dev'),
    'module nextjs offers another serve command');
  // git runs with the env of the check, not with process.env: with a git on its PATH that
  // fails, the check lists no file of the checkout, so a row of any when counts.
  const bin = path.join(tmp, `failing-git-${++folders}`);
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'git'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  assert.equal(moduleSource(context({ mode: 'check', workingFolder: checkout,
    env: { PATH: bin } }), 'serve', 'nextjs', 'npm run dev'), null);
  // A push check takes every row; end --offline reads no checkout and checks no Source.
  assert.equal(moduleSource(context({ mode: 'push', workingFolder: checkout }), 'serve',
    'nextjs', 'npm run dev'), null);
  assert.equal(moduleSource(context({ mode: 'check', offline: true, workingFolder: checkout }),
    'serve', 'remix', 'npm run dev'), null);
});

test('commands: no module offers a kind that has no row, and the home is the plugin\'s', () => {
  const { LIBRARY } = require('../modules/core/skills/running-a-workflow/lib/registry.cjs');
  const { moduleSource } = require(path.join(MODULES,
    'software-factory/skills/running-a-software-workflow/lib/check-commands.cjs'))(LIBRARY);
  const context = { workingFolder: null, plugin: commandModules({ vitest: COMMAND_ROWS.vitest }),
    extensions: () => ({}) };
  assert.equal(moduleSource(context, 'targeted', 'vitest', VITEST_NPM), null);
  // locked is a kind of the build plan with no row in check-commands.json.
  for (const command of [VITEST_NPM, `${VITEST_NPM} checks/`]) {
    assert.equal(moduleSource(context, 'locked', 'vitest', command),
      'module vitest offers no locked command for this checkout');
  }
  // The check of a session reads the modules of the home of its plugin folder, and no
  // QORY_HARNESS_HOME of this process: in no home, vitest offers nothing.
  const home = path.dirname(path.dirname(context.plugin));
  const homeless = { ...context, moduleOffers: undefined,
    plugin: path.join(tmp, `no-home-${++folders}`, 'plugin') };
  assert.match(withHome(home, () => moduleSource(homeless, 'targeted', 'vitest', VITEST_NPM)),
    /vitest/);
  assert.equal(withHome(home, () => moduleSource({ ...context, moduleOffers: undefined },
    'targeted', 'vitest', VITEST_NPM)), null);
});

// ---- The change commands of the modules ----------------------------------------------------

// A fake tool of a fake module, so that no test names a real tool: add writes its arguments to
// manifest.json and fake.lock and a file per argument under deps/, with HTTPS_PROXY in the
// manifest; echo writes its arguments as they arrive; generate writes migrations/0001.sql;
// stray changes notes.txt; fail prints a line and exits 4; fetched adds the folder it runs in
// to fetched.txt in tmp, as a fetch of the binaries of a tool.
const FAKE_TOOL = path.join(tmp, 'fake-tool.cjs');
const FETCHED = path.join(tmp, 'fetched.txt');
fs.writeFileSync(FAKE_TOOL, [
  "const fs = require('node:fs');",
  'const [verb, ...args] = process.argv.slice(2);',
  "if (verb === 'add' || verb === 'echo') {",
  "  fs.writeFileSync('manifest.json', JSON.stringify({ args, proxy: process.env.HTTPS_PROXY }));",
  "  if (verb === 'add') fs.writeFileSync('fake.lock', args.join('\\n'));",
  "  for (const one of verb === 'add' ? args : []) {",
  "    fs.mkdirSync(`deps/${one}`, { recursive: true });",
  "    fs.writeFileSync(`deps/${one}/index.js`, '');",
  '  }',
  "} else if (verb === 'generate') {",
  "  fs.mkdirSync('migrations', { recursive: true });",
  "  fs.writeFileSync('migrations/0001.sql', 'x');",
  "} else if (verb === 'stray') fs.writeFileSync('notes.txt', 'changed');",
  "else if (verb === 'fail') { process.stdout.write('broken\\n'); process.exit(4); }",
  `else if (verb === 'fetched') fs.appendFileSync(${JSON.stringify(FETCHED)}, ` +
    "process.cwd() + '\\n');",
].join('\n'));
const fakeRow = (name, extra = {}) => ({ name, when: ['fake.lock'],
  command: `${process.execPath} ${FAKE_TOOL} ${name}`, writes: ['manifest.json', 'fake.lock'],
  ...extra });
const FAKE_ROWS = [
  fakeRow('add', { arguments: { pattern: '[a-z][a-z0-9-]*', max: 2 } }),
  fakeRow('echo', { arguments: { pattern: '.+', max: 1 } }),
  fakeRow('generate', { when: ['fake.lock', 'fake.config.json'], writes: ['migrations/**'] }),
  fakeRow('stray'),
  fakeRow('fail'),
];

// changeModules returns the plugin folder of a harness whose modules are software-factory and
// one folder for each key of files, with change-commands.json of its value: rows as JSON, or
// a text as it is.
function changeModules(files) {
  const plugin = commandModules(Object.fromEntries(Object.keys(files).map((name) => [name,
    null])));
  for (const [name, rows] of Object.entries(files)) {
    fs.writeFileSync(path.join(path.dirname(plugin), name, 'change-commands.json'),
      typeof rows === 'string' ? rows : JSON.stringify(rows));
  }
  return plugin;
}

// changeCheckout returns a checkout with a commit of fake.lock, manifest.json and notes.txt,
// and the files of more, such as a .gitignore.
function changeCheckout(more = {}) {
  const { execFileSync } = require('node:child_process');
  const folder = commandCheckout(['fake.lock', 'manifest.json', 'notes.txt']);
  for (const [name, text] of Object.entries(more)) {
    fs.writeFileSync(path.join(folder, name), text);
  }
  execFileSync('git', ['add', '-A'], { cwd: folder });
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm',
    'start'], { cwd: folder });
  return folder;
}

// changeCall runs checks.cjs command with argv in checkout, in a walled run unless walled is
// false, with settings as the object software-factory of inputs.json and the members of qory
// in its qory, and returns the result of call.
function changeCall(plugin, checkout, argv, { walled = true, env = {}, settings, qory = {} } = {}) {
  const inputs = path.join(tmp, `change-inputs-${++folders}.json`);
  fs.writeFileSync(inputs, JSON.stringify({ qory: { harness_extensions: settings === undefined
    ? {} : { 'software-factory': settings }, ...qory } }));
  const artifacts = path.join(tmp, `change-artifacts-${++folders}`);
  fs.mkdirSync(artifacts);
  const got = call({ cwd: checkout, plugin, artifacts: [artifacts], walled: () => walled,
    env: { PATH: process.env.PATH, ...env } }, ['command', ...argv, '--inputs', inputs]);
  return { ...got, artifacts };
}

test('command: runs the row of its name with plain arguments and the proxy of the session', () => {
  const plugin = changeModules({ fake: FAKE_ROWS });
  const checkout = changeCheckout({ '.gitignore': 'deps/\n' });
  const got = changeCall(plugin, checkout, ['add', 'left-pad', 'is-odd'],
    { env: { HTTPS_PROXY: 'http://proxy.example:3128' } });
  assert.equal(got.status, 0, got.out);
  assert.equal(got.lines.at(-1), 'Ran command add of fake: green, 2 paths changed.');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(checkout, 'manifest.json'), 'utf8')),
    { args: ['left-pad', 'is-odd'], proxy: 'http://proxy.example:3128' });
  // The record lists the changed paths; deps/, which git ignores, counts as none.
  const runs = path.join(got.artifacts, '.reports', 'runs');
  const record = JSON.parse(fs.readFileSync(path.join(runs, fs.readdirSync(runs)
    .find((name) => name.endsWith('.json'))), 'utf8'));
  assert.deepEqual([record.verb, record.name, record.module, record.state, record.changed],
    ['command', 'add', 'fake', 'green', ['fake.lock', 'manifest.json']]);
  assert.equal(record.limit_minutes, 10);
  // An argument reaches the tool as it is: the shell reads no text of it.
  const echo = changeCall(plugin, checkout, ['echo', '$(touch pwned);x']);
  assert.equal(echo.status, 0, echo.out);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(checkout, 'manifest.json'), 'utf8'))
    .args, ['$(touch pwned);x']);
  assert.equal(fs.existsSync(path.join(checkout, 'pwned')), false);
  // A row with no arguments takes none, and writes only its writes. Its when matches a tracked
  // file and an untracked file that git does not ignore, never an ignored one.
  const ignored = changeCheckout({ '.gitignore': 'fake.config.json\n' });
  fs.writeFileSync(path.join(ignored, 'fake.config.json'), '{}');
  assert.equal(changeCall(plugin, ignored, ['generate']).status, 3);
  fs.writeFileSync(path.join(checkout, 'fake.config.json'), '{}');
  const generate = changeCall(plugin, checkout, ['generate']);
  assert.equal(generate.status, 0, generate.out);
  assert.match(generate.lines.at(-1), /^Ran command generate of fake: green, 1 path changed\.$/);
});

test('command --folder: the row runs in the checkout of that folder of the run', () => {
  // Catches: a command that runs in the working folder, so that a writer of a step in the
  // folder of a change request adds its package to the wrong checkout.
  const { execFileSync } = require('node:child_process');
  const plugin = changeModules({ fake: FAKE_ROWS });
  const name = 'web-12-1a2b3c4d';
  const work = commandCheckout(['README.md']);
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm',
    'start'], { cwd: work });
  const folder = changeCheckout({ '.gitignore': 'deps/\n' });
  const inWeb = path.join(work, '.qory', 'change-requests', name);
  fs.mkdirSync(path.dirname(inWeb), { recursive: true });
  fs.renameSync(folder, inWeb);
  const head = (dir) => execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' })
    .trim();
  const inputs = path.join(tmp, `change-inputs-${++folders}.json`);
  fs.writeFileSync(inputs, JSON.stringify({ qory: { harness_extensions: {},
    start_commits: [{ path: work, commit: head(work) }, { path: inWeb, commit: head(inWeb) }],
    change_requests: [{ name, folder: `.qory/change-requests/${name}`, why: 'source',
      harness_extensions: {} }] } }));
  const artifacts = path.join(tmp, `change-artifacts-${++folders}`);
  fs.mkdirSync(artifacts);
  const run = (...argv) => call({ cwd: work, plugin, artifacts: [artifacts], walled: () => true,
    env: { PATH: process.env.PATH } }, ['command', ...argv, '--inputs', inputs]);
  // The working folder has no fake.lock, so no row applies there.
  assert.equal(run('add', 'left-pad').status, 3);
  const got = run('add', 'left-pad', '--folder', name);
  assert.equal(got.status, 0, got.out + got.err);
  assert.equal(got.lines.at(-1), 'Ran command add of fake: green, 2 paths changed.');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(inWeb, 'manifest.json'), 'utf8')).args,
    ['left-pad']);
  assert.equal(fs.existsSync(path.join(work, 'manifest.json')), false);
  const runs = path.join(artifacts, '.reports', 'runs');
  const record = JSON.parse(fs.readFileSync(path.join(runs, fs.readdirSync(runs)
    .find((one) => one.endsWith('.json'))), 'utf8'));
  assert.deepEqual([record.verb, record.folder, record.changed], ['command', name,
    ['fake.lock', 'manifest.json']]);
  const unknown = run('add', 'left-pad', '--folder', 'web-9-0a0b0c0d');
  assert.equal(unknown.status, 3);
  assert.equal(unknown.lines[0], 'Give --folder the name of a folder of the run, then run ' +
    'command add again.');
  for (const argv of [['--folder', 'Web_12'], ['--folder', name, '--folder', name]]) {
    const wrong = run('add', 'left-pad', ...argv);
    assert.equal(wrong.status, 2, wrong.out + wrong.err);
    assert.ok(`${wrong.out}${wrong.err}`.includes('Give --folder once, with the name of a ' +
      'folder of the run.'), wrong.out + wrong.err);
  }
});

test('command: the command runs without the variables that mark an agent', () => {
  const skill = path.join(MODULES, 'software-factory/skills/running-a-software-workflow');
  const agent = Object.values(JSON.parse(fs.readFileSync(path.join(skill,
    'agent-variables.json'), 'utf8'))).flat();
  // The row writes the names of its environment to manifest.json.
  const command = `${process.execPath} -e "require('fs').writeFileSync('manifest.json', ` +
    'JSON.stringify(Object.keys(process.env)))"';
  const plugin = changeModules({ fake: [fakeRow('names', { command })] });
  const checkout = changeCheckout();
  const got = changeCall(plugin, checkout, ['names'],
    { env: { ...Object.fromEntries(agent.map((name) => [name, '1'])), KEEP: 'yes' } });
  assert.equal(got.status, 0, got.out);
  const seen = JSON.parse(fs.readFileSync(path.join(checkout, 'manifest.json'), 'utf8'));
  assert.deepEqual(agent.filter((name) => seen.includes(name)), []);
  assert.ok(seen.includes('KEEP'));
});

test('command: a change outside the writes of the row is red, with the path in the fix', () => {
  const plugin = changeModules({ fake: FAKE_ROWS });
  // A tracked file outside the writes.
  const stray = changeCall(plugin, changeCheckout({ '.gitignore': 'deps/\n' }), ['stray']);
  assert.equal(stray.status, 1, stray.out);
  assert.equal(stray.findings[0], 'Undo the change to notes.txt: command stray may not change ' +
    'it. Command stray may change only manifest.json, fake.lock. It changed 1 path outside them.');
  // A folder that git does not ignore gets the undo first, and the report of the folder second.
  const open = changeCall(plugin, changeCheckout(), ['add', 'left-pad', 'is-odd']);
  assert.equal(open.status, 1, open.out);
  assert.equal(open.findings[0], 'Undo the change to deps/is-odd/index.js: command add may ' +
    'not change it. When deps/ holds only downloaded files, report to a member that git ' +
    'should ignore it: it has no tracked file, and git ignores none of the 2 files that the ' +
    'command wrote there. Command add may change only manifest.json, fake.lock. It changed ' +
    '2 paths outside them.');
  // An uncommitted change of the developer before the call counts as none.
  const dirty = changeCheckout({ '.gitignore': 'deps/\n' });
  fs.writeFileSync(path.join(dirty, 'notes.txt'), 'edited by the developer');
  fs.writeFileSync(path.join(dirty, 'draft.txt'), 'new file of the step');
  assert.equal(changeCall(plugin, dirty, ['add', 'left-pad']).status, 0);
});

test('command: a change of a path of when runs each fetch command in order, else none', () => {
  // Catches: a session whose add of a newer tool version leaves the binaries of the older one,
  // so its tests fail, and a fetch after a command that changed no lockfile.
  const plugin = changeModules({ fake: FAKE_ROWS });
  const tool = (verb) => `${process.execPath} ${FAKE_TOOL} ${verb}`;
  const fetched = () => (fs.existsSync(FETCHED) ? fs.readFileSync(FETCHED, 'utf8') : '');
  const recordOf = (got) => {
    const runs = path.join(got.artifacts, '.reports', 'runs');
    return JSON.parse(fs.readFileSync(path.join(runs, fs.readdirSync(runs)
      .find((name) => name.endsWith('.json'))), 'utf8'));
  };
  fs.rmSync(FETCHED, { force: true });
  // add changes fake.lock, a path of its when: both fetch commands run in the checkout.
  const checkout = changeCheckout({ '.gitignore': 'deps/\n' });
  const add = changeCall(plugin, checkout, ['add', 'left-pad'],
    { qory: { fetch: [tool('fetched'), tool('fetched')] } });
  assert.equal(add.status, 0, add.out);
  const real = fs.realpathSync(checkout);
  assert.equal(fetched(), `${real}\n${real}\n`);
  const record = recordOf(add);
  assert.deepEqual(record.fetch.map((one) => [one.command, one.exit]),
    [[tool('fetched'), 0], [tool('fetched'), 0]]);
  assert.equal(record.logs.length, 3);
  // generate changes only migrations/: no fetch command runs.
  fs.rmSync(FETCHED, { force: true });
  fs.writeFileSync(path.join(checkout, 'fake.config.json'), '{}');
  const generate = changeCall(plugin, checkout, ['generate'],
    { qory: { fetch: [tool('fetched')] } });
  assert.equal(generate.status, 0, generate.out);
  assert.equal(fetched(), '');
  assert.deepEqual(recordOf(generate).fetch, []);
  // A failed fetch makes the call red and stops the fetch commands after it.
  const failed = changeCall(plugin, changeCheckout({ '.gitignore': 'deps/\n' }),
    ['add', 'left-pad'], { qory: { fetch: [tool('fail'), tool('fetched')] } });
  assert.equal(failed.status, 1, failed.out);
  assert.match(failed.findings[0], new RegExp('^Report to a member that a fetch failed after ' +
    'command add\\. It exited 4\\. Its output is in \\.reports/runs/\\S+-1\\.log\\. .+ ' +
    'fetches the binaries of the installed versions\\.$'));
  assert.equal(fetched(), '');
  const red = recordOf(failed);
  assert.deepEqual(red.fetch.map((one) => [one.command, one.exit]), [[tool('fail'), 4]]);
  assert.equal(red.logs.length, 2);
  // A qory.fetch that is no list stops the call before the command runs.
  const untouched = changeCheckout({ '.gitignore': 'deps/\n' });
  const broken = changeCall(plugin, untouched, ['add', 'left-pad'], { qory: { fetch: 'x' } });
  assert.equal(broken.status, 3, broken.out);
  assert.match(broken.out, /qory\.fetch in inputs\.json is a string, not a list/);
  assert.equal(fs.readFileSync(path.join(untouched, 'fake.lock'), 'utf8'), '{}\n');
});

test('command: change_commands in qory.yaml picks the row of a name that two modules offer', () => {
  // The module fake stands for a plugin of the software factory with a generic add;
  // example-repo, the module of the repository, adds another, with an option of the project
  // and other writes. plugin is the runtime plugin folder of the composed harness.
  const repoAdd = fakeRow('add', { command: `${process.execPath} ${FAKE_TOOL} echo --filter`,
    arguments: { pattern: '.+', max: 1 }, writes: ['manifest.json'] });
  const plugin = changeModules({ fake: FAKE_ROWS, 'example-repo': [repoAdd] });
  const checkout = changeCheckout({ '.gitignore': 'deps/\n' });
  // With no pick, the verb stops and asks a member.
  const none = changeCall(plugin, checkout, ['add', 'x']);
  assert.equal(none.status, 3, none.out);
  assert.match(none.findings[0], /^Report to a member: example-repo and fake both offer/);
  // The pick runs the row of the picked module.
  const picked = changeCall(plugin, checkout, ['add', 'x'],
    { settings: { change_commands: { add: 'example-repo' } } });
  assert.equal(picked.status, 0, picked.out);
  assert.equal(picked.lines.at(-1), 'Ran command add of example-repo: green, 1 path changed.');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(checkout, 'manifest.json'), 'utf8'))
    .args, ['--filter', 'x']);
  const generic = changeCall(plugin, checkout, ['add', 'x'],
    { settings: { change_commands: { add: 'fake' } } });
  assert.equal(generic.status, 0, generic.out);
  assert.equal(generic.lines.at(-1), 'Ran command add of fake: green, 2 paths changed.');
  // A pick of a module with no such row stops with the fix of the pick.
  const wrong = changeCall(plugin, checkout, ['add', 'x'],
    { settings: { change_commands: { add: 'absent' } } });
  assert.equal(wrong.status, 3, wrong.out);
  assert.equal(wrong.findings[0], 'Set change_commands.add in qory.yaml to example-repo or fake. ' +
    'absent offers no command add for this checkout.');
  const only = changeCall(changeModules({ fake: FAKE_ROWS }), checkout, ['generate'],
    { settings: { change_commands: { generate: 'fake' } } });
  assert.equal(only.status, 3, only.out);
  assert.equal(only.findings[0], 'Remove change_commands.generate from qory.yaml. ' +
    'fake offers no command generate for this checkout.');
  // A pick in another form.
  const bad = changeCall(plugin, checkout, ['add', 'x'],
    { settings: { change_commands: { add: ['fake'] } } });
  assert.equal(bad.status, 3, bad.out);
  assert.match(bad.findings[0],
    /^Write change_commands\.add in qory\.yaml as the name of a module\./);
});

test('command: a generated file outside the writes, in a new folder, is a change to undo', () => {
  // generate writes migrations/0001.sql; this row may change only db/**.
  const plugin = changeModules({ fake: [fakeRow('generate', { writes: ['db/**'] })] });
  const got = changeCall(plugin, changeCheckout(), ['generate']);
  assert.equal(got.status, 1, got.out);
  assert.match(got.findings[0], new RegExp('^Undo the change to migrations/0001\\.sql: ' +
    'command generate may not change it\\. When migrations/ holds only downloaded files, '));
});

test('command: a deleted path and a moved link count as changed, a path under .qory not', () => {
  const { execFileSync } = require('node:child_process');
  const script = (text) => `${process.execPath} -e "${text}"`;
  const plugin = changeModules({ fake: [
    fakeRow('drop', { command: script("require('fs').unlinkSync('notes.txt')") }),
    fakeRow('relink', { command: script("const fs = require('fs'); fs.unlinkSync('link'); " +
      "fs.symlinkSync('manifest.json', 'link')") }),
    fakeRow('state', { command: script("const fs = require('fs'); " +
      "fs.mkdirSync('.qory', { recursive: true }); fs.writeFileSync('.qory/state.txt', 'x')") }),
  ] });
  const drop = changeCall(plugin, changeCheckout(), ['drop']);
  assert.equal(drop.status, 1, drop.out);
  assert.match(drop.findings[0], /^Undo the change to notes\.txt: command drop may not/);
  // A tracked link that points at another file after the command, with no byte of a file
  // changed.
  const linked = changeCheckout();
  fs.symlinkSync('notes.txt', path.join(linked, 'link'));
  execFileSync('git', ['add', 'link'], { cwd: linked });
  const relink = changeCall(plugin, linked, ['relink']);
  assert.equal(relink.status, 1, relink.out);
  assert.match(relink.findings[0], /^Undo the change to link: command relink may not/);
  // .qory, which no commit holds, counts as none, also when git does not ignore it.
  const state = changeCall(plugin, changeCheckout(), ['state']);
  assert.equal(state.status, 0, state.out);
});

test('command: a time-out names the limit first, fewer arguments only for a row with them', () => {
  const checkout = changeCheckout();
  const wait = `${process.execPath} -e "setTimeout(() => {}, 5000)"`;
  const slow = (row, argv) => {
    const inputs = path.join(tmp, `change-inputs-${++folders}.json`);
    fs.writeFileSync(inputs, JSON.stringify({ qory: { harness_extensions: {} } }));
    const artifacts = path.join(tmp, `change-artifacts-${++folders}`);
    fs.mkdirSync(artifacts);
    return call({ cwd: checkout, plugin: changeModules({ fake: [row] }), artifacts: [artifacts],
      walled: () => true, minuteMs: 20, env: { PATH: process.env.PATH } },
    ['command', ...argv, '--inputs', inputs]);
  };
  const plain = slow(fakeRow('wait', { command: wait }), ['wait']);
  assert.equal(plain.status, 1, plain.out);
  assert.equal(plain.findings[0], 'Raise command_limits_minutes.fast_checks in qory.yaml. ' +
    'It ran past its limit of 10 minutes and was stopped.');
  const taking = slow(fakeRow('wait', { command: wait, arguments: { pattern: 'x', max: 1 } }),
    ['wait', 'x']);
  assert.equal(taking.status, 1, taking.out);
  assert.match(taking.findings[0], new RegExp('^Raise command_limits_minutes\\.fast_checks in ' +
    'qory\\.yaml, or give fewer arguments\\. It ran past'));
});

// The rows that the guard reads, as the lock type gives them to refused: the change commands
// and the words of each command of a shell call.
test('command: the guard finds a row as the command word, after options, or a spelling', () => {
  const { LIBRARY } = require('../modules/core/skills/running-a-workflow/lib/registry.cjs');
  const rows = [{ name: 'add', command: 'fake-pm add', spellings: ['install', 'i'] },
    { name: 'generate', command: 'fake-gen generate' }];
  const changes = (moduleRows) => require(path.join(MODULES, 'software-factory/skills/' +
    'running-a-software-workflow/lib/change-commands.cjs'))({ ...LIBRARY, applies: () => true,
    CHANGE_FILE: 'change-commands.json', moduleRows });
  const { changeRefused } = changes(() => [{ name: 'fake', rows }]);
  const ask = (...calls) => changeRefused({ command: calls.flat().join(' '), main: true,
    agent: null, io: () => ({ plugin: 'x' }), words: () => calls });
  const ADD = /^Run checks\.cjs command add in place of fake-pm add\.\n/;
  for (const words of [
    ['/opt/fake-pm', 'add', 'x'], ['fake-pm', '--dir=web', 'add', 'x'], ['fake-pm', '-w', 'add'],
    ['fake-pm', 'i', 'x'], ['fake-pm', '--silent', 'install'], ['fake-pm', '--dir', 'web', 'add'],
    // A value of an option that is a word of the row counts too.
    ['fake-pm', '--dir', 'add', 'list'],
  ]) {
    assert.match(ask(words) || '', ADD, words.join(' '));
  }
  assert.match(ask(['fake-gen', '--config=x.ts', 'generate']) || '',
    /^Run checks\.cjs command generate in place of fake-gen generate\./);
  // The program as an argument of another program, a word of the row after another word, and
  // a word of the row in a quoted text, are no run.
  for (const words of [['fake-pm', 'list'], ['fake-pm'], ['fake-pm-extra', 'add'],
    ['add', 'fake-pm'], ['fake-gen', 'check'], ['echo', 'fake-pm', 'add'],
    ['fake-run', 'fake-pm', 'add'], ['fake-pm', 'test', '--', 'add'],
    ['fake-pm', '--dir', 'web', 'exec', 'add'],
    ['git', 'commit', '-m', 'Use fake-pm to add zod'], ['grep', '-rn', 'fake-pm add', 'docs'],
    ['node', 'checks.cjs', 'film', 'record', '--cause', 'fake-pm could not add the package']]) {
    assert.equal(ask(words), null, words.join(' '));
  }
  // Options with their values in separate words come before the words of a row, as an agent
  // writes them for a package manager; other commands of the tool, and a word of a row after
  // them, are no run. A row whose words start with an option matches from that option.
  const pm = changes(() => [{ name: 'pnpm', rows: [
    { name: 'add', command: 'pnpm add', spellings: ['install', 'i'] },
    { name: 'update', command: 'pnpm update' },
    { name: 'generate', command: 'pnpm --silent exec gen generate' }] }]).changeRefused;
  const pmAsk = (words) => pm({ command: words.join(' '), main: true, agent: null,
    io: () => ({ plugin: 'x' }), words: () => [words] });
  for (const [words, name] of [[['pnpm', '--filter', 'web', 'add', 'x'], 'add'],
    [['pnpm', '-C', 'dir', 'add', 'x'], 'add'], [['pnpm', '-F', 'web', 'install'], 'add'],
    [['pnpm', '--dir=x', 'update'], 'update'], [['pnpm', '--silent', 'add', 'x'], 'add'],
    [['pnpm', '--silent', 'exec', 'gen', 'generate'], 'generate']]) {
    assert.match(pmAsk(words) || '', new RegExp(`^Run checks\\.cjs command ${name} in place ` +
      `of pnpm `), words.join(' '));
  }
  for (const words of [['pnpm', 'run', 'lint'], ['pnpm', 'exec', 'tsc'],
    ['pnpm', 'list', '--depth', '0'], ['pnpm', 'exec', 'playwright', 'install'],
    ['pnpm', 'test', '--', 'add'], ['pnpm', 'note', 'please', 'add', 'x']]) {
    assert.equal(pmAsk(words), null, words.join(' '));
  }
  // Rows that cannot be read deny each call, but one that runs only checks.cjs; a fault other
  // than a bad file gets a fixed line.
  const broken = changes(() => {
    throw new TypeError('x is not a function');
  }).changeRefused;
  const brokenAsk = (...calls) => broken({ command: '', main: true, agent: null,
    io: () => ({ plugin: 'x' }), words: () => calls });
  assert.match(brokenAsk(['ls']), /^Report to a member: the change commands of the modules /);
  assert.equal(brokenAsk(['node', '/h/checks.cjs', 'end', '--inputs', 'in.json']), null);
  assert.equal(brokenAsk(['checks.cjs', 'report'], ['node', 'checks.cjs', 'scope', 's1']), null);
  assert.match(brokenAsk(['node', 'checks.cjs', 'report'], ['ls']) || '', /^Report to a member/);
});

test('command: a failed command, or one that commits, is red', () => {
  const commit = `git -c user.name=t -c user.email=t@example.com commit -q --allow-empty -m x`;
  const plugin = changeModules({ fake: [...FAKE_ROWS, { name: 'commit', when: ['fake.lock'],
    command: commit, writes: ['manifest.json'] }] });
  const failed = changeCall(plugin, changeCheckout(), ['fail']);
  assert.equal(failed.status, 1, failed.out);
  assert.equal(failed.findings[0], 'Fix what command fail reports in its output, then run it ' +
    'again. It exited 4.');
  const committed = changeCall(plugin, changeCheckout(), ['commit']);
  assert.equal(committed.status, 1, committed.out);
  assert.match(committed.findings[0], new RegExp('^Undo the commit of command commit: it may ' +
    'change only files\\. HEAD moved from [0-9a-f]{12} to [0-9a-f]{12}\\.$'));
});

test('command: a session with no wall runs no command', () => {
  const plugin = changeModules({ fake: FAKE_ROWS });
  const checkout = changeCheckout();
  const got = changeCall(plugin, checkout, ['add', 'left-pad'], { walled: false });
  assert.equal(got.status, 3, got.out);
  assert.equal(got.findings[0], 'Run command add in a walled run: it needs the wall\'s proxy. ' +
    'This session runs outside the wall of a run, so the command could reach any address.');
  // No fault of the input, so no line says that the command could not read it.
  assert.doesNotMatch(got.out, /Checked nothing/);
  // A name of 40 characters keeps the first line within 100 characters, which call checks.
  const long = 'n'.repeat(40);
  assert.equal(changeCall(plugin, checkout, [long], { walled: false }).status, 3);
  assert.equal(fs.existsSync(path.join(checkout, 'deps')), false);
  // The one sign of the wall: the default reads /qory/qory, which this machine lacks.
  const base = require('../modules/core/skills/running-a-workflow/lib/base.cjs');
  assert.equal(base.walled(), fs.existsSync('/qory/qory'));
  assert.equal(base.qoryPath(), base.walled() ? '/qory/qory' : 'qory');
});

test('qoryOutput: quotes stderr first, with no title line', () => {
  const { qoryOutput } = require('../modules/core/skills/running-a-workflow/lib/base.cjs');
  assert.equal(qoryOutput({ stderr: '🐝 qory\n✗ Sign in to qory first.\n', stdout: '' }),
    '✗ Sign in to qory first.');
  assert.equal(qoryOutput({ stderr: '🐝 qory\n✗ The push failed.\n  503 unavailable.\n',
    stdout: 'Pushed nothing.\n' }), '✗ The push failed. 503 unavailable. Pushed nothing.');
  assert.equal(qoryOutput({ stderr: '🐝 qory\n', stdout: null }), '');
});

test('command: arguments, names and rows that the verb does not take', () => {
  const plugin = changeModules({ fake: FAKE_ROWS });
  const checkout = changeCheckout();
  const first = (argv, options) => {
    const got = changeCall(plugin, checkout, argv, options);
    return [got.status, got.findings[0]];
  };
  assert.deepEqual(first(['add', '-g']).slice(0, 1), [2]);
  for (const name of ['Add', '-x', 'a b', 'a'.repeat(41)]) {
    assert.deepEqual(first([name]).slice(0, 1), [2], name);
  }
  assert.deepEqual(first(['add', 'a', 'b', 'c']), [2, 'Give command add at most 2 arguments. ' +
    'The call has 3.']);
  const where = 'The row is in change-commands.json of the module fake.';
  assert.deepEqual(first(['add', 'Left_Pad']), [2, 'Give command add arguments that match the ' +
    `pattern of its row. "Left_Pad" does not match "[a-z][a-z0-9-]*". ${where}`]);
  assert.deepEqual(first(['stray', 'x']), [2,
    `Give command stray no argument: its row takes none. ${where}`]);
  // generate needs fake.config.json, so the checkout is not offered it.
  assert.deepEqual(first(['generate']), [3, 'Give command a name that a module offers: add, ' +
    'echo, fail, stray. No module offers generate for this checkout.']);
  assert.doesNotMatch(changeCall(plugin, checkout, ['generate']).out, /Checked nothing/);
  // Two modules that offer one name.
  const two = changeModules({ fake: FAKE_ROWS, other: [fakeRow('add')] });
  const both = changeCall(two, checkout, ['add', 'x']);
  assert.equal(both.status, 3, both.out);
  assert.equal(both.findings[0], 'Report to a member: fake and other both offer command add. ' +
    'Compose one module that offers it for this checkout, or set change_commands.add in ' +
    'qory.yaml to one of them.');
  assert.doesNotMatch(both.out, /Checked nothing/);
  // A file in another form exits 3 with the fix of the schema.
  for (const [rows, line] of [
    ['[', /^Write change-commands\.json of the module bad as valid JSON\./],
    [[{ name: 'add', when: ['x'], command: 'x' }],
      /^Add the member writes to \/0 of change-commands\.json of the module bad\.$/],
    [[{ name: 'Add', when: ['x'], command: 'x', writes: ['x'] }],
      /^Write \/0\/name of change-commands\.json of the module bad so that it matches its/],
    [[fakeRow('add', { arguments: { pattern: 'x', max: 0 } })],
      /^Set \/0\/arguments\/max of change-commands\.json of the module bad/],
    // A command starts with its program, never with a variable.
    [[fakeRow('add', { command: 'CI=1 fake-pm add' })],
      /^Write \/0\/command of change-commands\.json of the module bad so that it matches its/],
    [[fakeRow('add', { spellings: [] })],
      /\/0\/spellings of change-commands\.json of the module bad/],
  ]) {
    const got = changeCall(changeModules({ bad: rows }), checkout, ['add']);
    assert.equal(got.status, 3, got.out);
    assert.match(got.findings[0], line);
  }
  // A pattern that is no regular expression is a fault of the module.
  const broken = changeModules({ fake: [fakeRow('add', { arguments: { pattern: '(', max: 1 } })] });
  assert.deepEqual(changeCall(broken, checkout, ['add', 'x']).findings[0],
    `Fix the pattern of command add: it is no regular expression. ${where}`);
});

// Each first line keeps at most 100 characters with long values: call checks each first line
// that main prints.
test('command: first lines fit with a long name, module, path and command', () => {
  const name = `x${'y'.repeat(39)}`;
  const module = 'm'.repeat(64);
  const deep = `${'d'.repeat(30)}/${'e'.repeat(40)}/notes-of-the-step.txt`;
  const row = (extra) => ({ name, when: ['fake.lock'], writes: ['manifest.json'], ...extra });
  const checkout = changeCheckout();
  const plugin = (extra) => changeModules({ [module]: [row(extra)] });
  const first = (extra) => changeCall(plugin(extra), checkout, [name]);
  // A tracked path of more than 60 characters outside the writes.
  fs.mkdirSync(path.join(checkout, path.dirname(deep)), { recursive: true });
  fs.writeFileSync(path.join(checkout, deep), 'x');
  require('node:child_process').execFileSync('git', ['add', deep], { cwd: checkout });
  const stray = first({ command: `${process.execPath} -e ` +
    `"require('fs').writeFileSync('${deep}', 'y')"` });
  assert.equal(stray.status, 1, stray.out);
  assert.match(stray.findings[0], /^Undo the change to d+\.\.\.: command xy+ may not change it\./);
  // A long folder that git does not ignore.
  const folder = 'p'.repeat(60);
  const open = first({ command: `${process.execPath} -e "const fs = require('fs'); ` +
    `fs.mkdirSync('${folder}'); fs.writeFileSync('${folder}/a', 'x')"` });
  assert.equal(open.status, 1, open.out);
  assert.match(open.findings[0], new RegExp(`^Undo the change to p+\\.\\.\\.: command xy+ may ` +
    `not change it\\. When ${folder}/ holds only downloaded files`));
  // Each first line of a finding keeps at most 100 characters.
  for (const got of [stray, open]) {
    for (const line of got.lines.filter((one) => /^Undo /.test(one))) {
      assert.ok([...line].length <= 100, line);
    }
  }
  // A program that does not exist, and a command that runs past its limit.
  const missing = first({ command: 'no-such-program-of-the-module' });
  assert.equal(missing.status, 1, missing.out);
  assert.match(missing.findings[0], /^Install the program of command xy+, or fix its row\. /);
  const plugged = plugin({ command: `${process.execPath} -e "setTimeout(() => {}, 5000)"` });
  const inputs = path.join(tmp, `change-inputs-${++folders}.json`);
  fs.writeFileSync(inputs, JSON.stringify({ qory: { harness_extensions: {} } }));
  const artifacts = path.join(tmp, `change-artifacts-${++folders}`);
  fs.mkdirSync(artifacts);
  const slow = call({ cwd: checkout, plugin: plugged, artifacts: [artifacts], walled: () => true,
    minuteMs: 20, env: { PATH: process.env.PATH } }, ['command', name, '--inputs', inputs]);
  assert.equal(slow.status, 1, slow.out);
  assert.match(slow.findings[0], new RegExp('^Raise command_limits_minutes\\.fast_checks in ' +
    'qory\\.yaml\\. It ran past its limit of 10 minutes'));
  // Two modules of long names.
  const two = changeModules({ [module]: [row({ command: 'x' })],
    [`n${module}`]: [row({ command: 'x' })] });
  const both = changeCall(two, checkout, [name]);
  assert.equal(both.status, 3, both.out);
  assert.match(both.findings[0], /^Report to a member: m+\.\.\. both offer command xy+\./);
});

test('command: a folder that git does not ignore, also one there before the call', () => {
  const plugin = changeModules({ fake: FAKE_ROWS });
  const checkout = changeCheckout();
  fs.mkdirSync(path.join(checkout, 'deps', 'old'), { recursive: true });
  fs.writeFileSync(path.join(checkout, 'deps', 'old', 'index.js'), '');
  const got = changeCall(plugin, checkout, ['add', 'left-pad']);
  assert.equal(got.status, 1, got.out);
  assert.match(got.findings[0], new RegExp('^Undo the change to deps/left-pad/index\\.js: ' +
    'command add may not change it\\. When deps/ holds only downloaded files, .* none of the ' +
    '1 file that the command wrote there\\.'));
  // A new file in a folder with tracked files is a change to undo.
  const generate = changeModules({ fake: [fakeRow('stray', { command:
    `${process.execPath} -e "require('fs').writeFileSync('src/new.txt', 'x')"` })] });
  const tracked = changeCheckout();
  fs.mkdirSync(path.join(tracked, 'src'));
  fs.writeFileSync(path.join(tracked, 'src', 'a.txt'), 'a');
  require('node:child_process').execFileSync('git', ['add', 'src/a.txt'], { cwd: tracked });
  const made = changeCall(generate, tracked, ['stray']);
  assert.equal(made.status, 1, made.out);
  assert.match(made.findings[0],
    /^Undo the change to src\/new\.txt: command stray may not change it\./);
});

test('command: {module} of a row is the folder of its module, in single quotes', () => {
  // Catches: a row that cannot reach the script that its module ships, because the command
  // runs in the checkout and a folder with a space or a quote breaks the shell words.
  const name = "it's a module";
  const row = { name: 'tool', when: ['fake.lock'], writes: ['manifest.json'],
    command: `${process.execPath} {module}/tool.cjs \${module}`,
    arguments: { pattern: '[a-z]+', max: 1 } };
  const plugin = changeModules({ [name]: [row] });
  const folder = path.join(path.dirname(plugin), name);
  fs.writeFileSync(path.join(folder, 'tool.cjs'), "require('node:fs').writeFileSync(" +
    "'manifest.json', JSON.stringify({ at: __dirname, args: process.argv.slice(2) }));");
  const checkout = changeCheckout();
  const got = changeCall(plugin, checkout, ['tool', 'word']);
  assert.equal(got.status, 0, got.out);
  // ${module} is no placeholder: the shell reads it as a variable, which is empty here.
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(checkout, 'manifest.json'), 'utf8')),
    { at: folder, args: ['word'] });
  // The record has the command of the row as the module wrote it.
  const runs = path.join(got.artifacts, '.reports', 'runs');
  const record = JSON.parse(fs.readFileSync(path.join(runs, fs.readdirSync(runs)
    .find((one) => one.endsWith('.json'))), 'utf8'));
  assert.equal(record.command, row.command);
});

test('commands: lists the change commands whose when applies, after the check commands', () => {
  // Catches: a planner and a developer who learn the names of the change commands only from
  // the exit 3 of a name that no module offers.
  const plugin = changeModules({ fake: FAKE_ROWS });
  const line = (name) => `change | ${name} | ${process.execPath} ${FAKE_TOOL} ${name} | ` +
    'module: fake';
  const checkout = changeCheckout();
  const listed = ['add', 'echo', 'stray', 'fail'].map(line);
  const bare = commands(plugin, checkout);
  assert.equal(bare.status, 0, bare.out);
  assert.deepEqual(bare.lines, [...listed, 'No module offers check commands.']);
  // An untracked file that git does not ignore counts for when, as the verb command reads it.
  fs.writeFileSync(path.join(checkout, 'fake.config.json'), '{}');
  assert.deepEqual(commands(plugin, checkout).lines,
    [...['add', 'echo', 'generate', 'stray', 'fail'].map(line),
      'No module offers check commands.']);
  // Of two rows of one name in a module, the first that applies counts, and the check lines
  // come first.
  const both = changeModules({ fake: [fakeRow('add', { when: ['none.lock'] }), fakeRow('add')] });
  fs.writeFileSync(path.join(path.dirname(both), 'fake', 'check-commands.json'), JSON.stringify([
    { kind: 'serve', when: ['fake.lock'], command: 'fake serve',
      address: 'http://localhost:3000' }]));
  assert.deepEqual(commands(both, checkout).lines, [
    'serve | fake serve | none | none | none | none | module: fake',
    'App address: http://localhost:3000', line('add')]);
  // A change-commands.json that breaks its schema exits 3.
  assert.equal(commands(changeModules({ fake: '[{"name": "add"}]' }), checkout).status, 3);
});

// ---- Inputs that the checks cannot use -----------------------------------------------------

test('review comments with no index.json exit 3', () => {
  const store = path.join(tmp, `store-${++folders}`);
  fs.mkdirSync(store);
  fs.copyFileSync(path.join(TESTDATA, 'review-comments.json'), path.join(store, 'review-comments.json'));
  const result = push(store, 'review-comments');
  assert.equal(result.status, 3);
  assert.equal(result.lines[0], 'Pull the artifacts first.');
  assert.match(result.lines[1], /^ {2}The check of review-comments needs index.json/);
});

test('a type with two names and no main, or a version with no file, exits 3', () => {
  const store = fixture();
  fs.mkdirSync(path.join(store, 'acceptance-criteria', 'other', 'v1'), { recursive: true });
  fs.renameSync(path.join(store, 'acceptance-criteria', 'main'), path.join(store, 'acceptance-criteria', 'first'));
  const two = push(store, 'demo-scenarios');
  assert.equal(two.status, 3);
  assert.match(two.lines[1], /^ {2}acceptance-criteria has the names first, other and no main/);
  const empty = fixture();
  fs.mkdirSync(path.join(empty, 'acceptance-criteria', 'main', 'v2'));
  withdrawIn(empty, 'acceptance-criteria', 2, false);
  const result = push(empty, 'demo-scenarios');
  assert.equal(result.status, 3);
  assert.equal(result.lines[0], 'Pull the artifacts again.');
  assert.match(result.lines[1],
    /^ {2}acceptance-criteria\/main\/v2 has no acceptance-criteria\.json/);
});

test('an entry that is no object is a finding: question, comment, reply and source', () => {
  const root = fixture();
  const data = JSON.parse(fs.readFileSync(path.join(root, 'questions.json'), 'utf8'));
  data.questions.push(null, 'q8');
  write(root, 'questions.json', data);
  const questions = push(root, 'questions');
  fails(questions, /^Write question 7 of questions.json as an object: it is null/);
  fails(questions, /^Write question 8 of questions.json as an object: it is a string/);
  const comments = JSON.parse(fs.readFileSync(path.join(root, 'review-comments.json'), 'utf8'));
  comments.review_comments[0].replies.push(7);
  comments.review_comments.push([]);
  write(root, 'review-comments.json', comments);
  const result = push(root, 'review-comments');
  fails(result, /^Write reply 2 of c1 of review-comments.json as an object\. Reply 2 of c1 is a number\.$/);
  fails(result, /^Write review comment \d+ of review-comments.json as an object: it is a list/);
  write(root, 'sources.json', { sources: [null] });
  fails(push(root, 'proposal'), /^Write source 1 of sources.json as an object: it is null/);
});

test('an index.json with an artifact that is no object exits 3, with no stack trace', () => {
  for (const index of [{ artifacts: [null] }, { artifacts: [{ type: 'spec', versions: [null] }] }]) {
    const root = fixture();
    write(root, 'index.json', index);
    const result = push(root, 'spec');
    assert.equal(result.status, 3, result.out);
    assert.equal(result.lines[0], 'Pull the artifacts again.', result.out);
    assert.match(result.lines[1], /^ {2}Artifact 1 of index.json has no list of versions/);
    assert.doesNotMatch(result.out + result.err, /at /);
  }
});

test('the last line names only the checks that ran', () => {
  const root = fixture();
  const spec = push(root, 'spec');
  assert.doesNotMatch(spec.lines.at(-1), /newest version/);
  write(root, 'decision-record.md', '## Decisions\n\nThe spec leaves no technical choice open.\n');
  const none = push(root, 'decision-record');
  passes(none);
  assert.doesNotMatch(none.lines.at(-1), /rests on|questions cited|newest version/);
  assert.match(push(root, 'acceptance-criteria').lines.at(-1), /ids against the newest version/);
  assert.match(push(root, 'acceptance-criteria').lines.at(-1), /; 0 findings\.$/);
});

test('push: a file that is a link is refused', () => {
  const root = fixture();
  const sent = path.join(tmp, `sent-${++folders}`);
  fs.mkdirSync(sent);
  fs.symlinkSync(path.join(root, 'spec.md'), path.join(sent, 'spec.md'));
  const result = call({ cwd: root, artifacts: [] }, ['push', 'spec', path.join(sent, 'spec.md')]);
  assert.equal(result.status, 3);
  assert.equal(result.lines[0], 'Name the file itself, not a link to it.');
  assert.match(result.lines[1], /^ {2}.*spec.md is a link/);
});

// ---- Ids, scenarios and decisions ---------------------------------------------------------

test('a scenario id that is there twice is a finding', () => {
  fails(push(fixture(['demo-scenarios.md', '### scenario-2:', '### scenario-1:']), 'demo-scenarios'),
    /^Give each scenario of demo-scenarios.md a different id\. scenario-1 is there twice/);
});

test('scenarios: one scenario per title, and a Shows: line with at least one id', () => {
  const root = fixture();
  const text = fs.readFileSync(path.join(root, 'demo-scenarios.md'), 'utf8');
  const second = text.slice(text.indexOf('### scenario-1:'), text.indexOf('### scenario-2:'));
  write(root, 'demo-scenarios.md', `${text.trimEnd()}\n\n${second.replace('scenario-1', 'scenario-3')}`);
  fails(push(root, 'demo-scenarios'), /^Give scenario-3 a title that no other scenario has\. scenario-1 has the title "Read the new hours" too\./);
  fails(push(fixture(['demo-scenarios.md', 'Shows: ac-3', 'Shows:']), 'demo-scenarios'),
    /^List at least one ac-N on the Shows: line of scenario-2/);
});

test('criteria: only the member removed marks a criterion removed', () => {
  // A text that starts with "Removed" is a live criterion, checked as one.
  const kept = fixture(setCriterion('ac-4',
    { text: 'Removed items stay in the list.', check: 'Demo:  Read the list' }));
  fails(push(kept, 'acceptance-criteria'),
    /^Set the check of ac-4 in acceptance-criteria\.json to "Demo: <title>", "Person" or /);
  // A removed criterion keeps its text and its check as they were, and the type check checks
  // neither.
  passes(push(fixture(setCriterion('ac-4', { removed: { reason: 'It ended.' } })),
    'acceptance-criteria'));
  const long = fixture(setCriterion('ac-4',
    { text: `One. ${many(30)}.`, check: 'Demo:  Read the list',
      removed: { reason: 'It ended.' } }));
  const result = push(long, 'acceptance-criteria');
  passes(result);
  assert.match(result.lines.at(-1), /; 3 criteria that are not removed; 0 findings\.$/);
  fails(push(fixture(['demo-scenarios.md', 'Shows: ac-3', 'Shows: ac-3\n\nRemoved later.']), 'demo-scenarios'),
    /^Give the removed scenario-2 only the line "Removed, because <the reason>\."/);
});

// ---- Questions ----------------------------------------------------------------------------

// questionsAfter returns the push of the testdata's questions after edit changed them. The
// fixture stores the testdata's questions as version 1, so q1 to q6 exist.
function questionsAfter(edit, stored) {
  const root = fixture();
  const data = JSON.parse(fs.readFileSync(path.join(root, 'questions.json'), 'utf8'));
  const byId = (id) => data.questions.find((question) => question.id === id);
  if (stored) {
    stored(byId);
    version(root, 'questions', 2, 'questions.json', data);
  }
  const text = edit(byId, data);
  write(root, 'questions.json', typeof text === 'string' ? text : data);
  return push(root, 'questions');
}

// q7 returns a new question of run 4, with two options.
function q7(changes) {
  return {
    id: 'q7',
    question: 'Which page lists the hours?',
    about: { work_item: true },
    context: 'The ticket asks for the new hours, and the reply and the help page both list hours.',
    options: [
      { title: 'The reply', explanation: 'Only the reply lists them.' },
      { title: 'The help page', explanation: 'The reply links to the help page.' },
    ],
    state: 'open',
    asked: { run: 4, at: '2026-10-19T09:00:00Z' },
    ...changes,
  };
}

// The decision of run 4 at the largest `at` of the testdata's index.json.
const DECISION = { option: 'The reply', reason: 'The ticket asks for the reply.', run: 4, at: '2026-10-18T09:50:00Z' };

test('questions: a new question is open with no decision, or decided by the run that asked it', () => {
  const add = (question) => questionsAfter((byId, data) => { data.questions.push(question); });
  for (const state of ['answered', 'withdrawn']) {
    fails(add(q7({ state })), new RegExp(`^Set the state of the new q7 to open or decided\\. The state of q7 is "${state}"\\.$`));
  }
  fails(add(q7({ decision: DECISION })), /^Remove the decision from the new open q7/);
  fails(add(q7({ state: 'decided', decision: { ...DECISION, run: 5 } })),
    /^Set decision\.run of the new q7 to its asked\.run\. The asked\.run of q7 is 4, and its decision\.run is 5\.$/);
  passes(add(q7()));
  passes(add(q7({ state: 'decided', decision: DECISION })));
  // Numbers compare by value: a decision.run of 4.0 is run 4.
  passes(questionsAfter((byId, data) => {
    data.questions.push(q7({ state: 'decided', decision: DECISION }));
    return JSON.stringify(data).replace('"run":4,"at":"2026-10-18T09:50:00Z"}}', '"run":4.0,"at":"2026-10-18T09:50:00Z"}}');
  }));
});

test('questions: a new decision is no later than the largest `at` of index.json', () => {
  const decided = (at, change = () => {}) => questionsAfter((byId, data) => {
    data.questions.push(q7({ state: 'decided', decision: { ...DECISION, at } }));
    change(data);
  });
  passes(decided('2026-10-18T09:50:00Z'));
  passes(decided('2026-10-17T09:00:00Z'));
  exactly(decided('2026-10-18T09:50:01Z'),
    'Set decision.at of the new q7 to the largest `at` of index.json, 2026-10-18T09:50:00Z.\n' +
    '  The decision.at of q7 is "2026-10-18T09:50:01Z", which is later.');
  // The time of an approval counts as the time of a version does.
  const late = fixture();
  const all = JSON.parse(fs.readFileSync(path.join(late, 'questions.json'), 'utf8'));
  all.questions.push(q7({ state: 'decided',
    decision: { ...DECISION, at: '2026-10-18T09:50:01Z' } }));
  write(late, 'questions.json', all);
  const listed = JSON.parse(fs.readFileSync(path.join(late, 'index.json'), 'utf8'));
  listed.artifacts[0].versions[0].approvals = [{ by: { name: 'Sam Example' },
    stage_id: listed.artifacts[0].stage_id, at: '2026-10-18T09:50:01Z' }];
  write(late, 'index.json', listed);
  passes(push(late, 'questions'));
  fails(decided('2099-01-01T00:00:00Z'), /^Set decision\.at of the new q7 to the largest `at`/);
  // A decision that the newest questions have keeps its time, whatever it is.
  passes(questionsAfter(() => {}, (byId) => {
    Object.assign(byId('q6'), q7({ id: 'q6', state: 'decided',
      decision: { ...DECISION, at: '2099-01-01T00:00:00Z' } }));
  }));
  // An index.json with no `at` that is a time allows no time of a decision.
  const root = fixture();
  const data = JSON.parse(fs.readFileSync(path.join(root, 'questions.json'), 'utf8'));
  data.questions.push(q7({ state: 'decided', decision: DECISION }));
  write(root, 'questions.json', data);
  const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
  for (const artifact of index.artifacts) {
    for (const one of [...artifact.versions, ...artifact.versions.flatMap((each) =>
      each.approvals || [])]) one.at = 'soon';
  }
  write(root, 'index.json', index);
  exactly(push(root, 'questions'),
    'Set decision.at of the new q7 to the largest `at` of index.json.\n' +
    '  The decision.at of q7 is "2026-10-18T09:50:00Z", and index.json has no `at` that is a time.');
});

// The question of a criterion that cannot be met as approved, with its context first.
const EXPORT_LIMIT = {
  id: 'q7',
  question: 'Which export limit do you want built for this criterion?',
  about: { type: 'acceptance-criteria', name: 'main', item: 'ac-4' },
  context: 'The export service returns at most 10,000 rows per request. The approved ' +
    'criterion asks for 50,000. This stage waits until you pick, and your pick changes the ' +
    'approved criteria.',
  options: [
    { title: 'Export up to 10,000 rows per file', recommended: true, explanation: 'This ' +
      'builds with no change to the export service, so the criterion stays in this work item.' },
    { title: 'Export 50,000 rows as 5 files of 10,000', explanation: 'This meets the number, ' +
      'and the member downloads 5 files.' },
    { title: 'Remove this criterion from the work item', explanation: 'A member takes in ' +
      'the export as a new work item.' },
  ],
  state: 'open',
  asked: { run: 4, at: '2026-10-19T09:00:00Z' },
};

test('questions: a new question has options, and its context and ids stay as written', () => {
  const add = (question) => questionsAfter((byId, data) => { data.questions.push(question); });
  passes(add(EXPORT_LIMIT));
  const { context, ...noContext } = EXPORT_LIMIT;
  assert.ok(context);
  passes(add(noContext));
  // A decided question records the run's choice, and its reason states the source.
  passes(add({ ...q7({ state: 'decided', decision: DECISION }), context: undefined }));
  const { options, ...noOptions } = EXPORT_LIMIT;
  assert.ok(options);
  exactly(add(noOptions), 'Add options to q7: 1 to 4 options, or [] when it asks for a ' +
    'value.\n  The options of q7 are missing.');
  // A question that asks for a value has an empty list.
  passes(add({ ...EXPORT_LIMIT, question: 'From which date do you want the export?',
    options: [] }));
  passes(add({ ...EXPORT_LIMIT, question: 'Which limit do you want built for ac-3?' }));
  passes(add({ ...EXPORT_LIMIT, context: 'AC-3 asks for 50,000 rows.' }));
  // A decided question with no options gets the finding of its 2 to 4 options, and not the
  // one of [] for a question that asks for a value.
  const { options: none, ...decided } = q7({ state: 'decided', decision: DECISION });
  assert.ok(none);
  const result = add(decided);
  fails(result, /^Give the decided q7 the 2 to 4 options that the run considered\. q7 has 0\.$/);
  assert.ok(!result.lines.some((line) => line.startsWith('Add options')), result.out);
});

test('questions: an answer that gives the choice back leads to a new decided question that follows it', () => {
  // Version 2 has q7, answered in run 3 with limits and the choice given back. Run 4 chooses
  // inside the limits in the decided q8, which follows q7, and keeps q7 as it is.
  const root = fixture();
  const data = JSON.parse(fs.readFileSync(path.join(root, 'questions.json'), 'utf8'));
  data.questions.push({
    id: 'q7',
    question: 'Which database stores the reports?',
    about: { work_item: true },
    options: [
      { title: 'The current PostgreSQL', explanation: 'The reports stay in the database that the shop uses.', recommended: true },
      { title: 'A separate database', explanation: 'The reports move to a database of their own.' },
    ],
    state: 'answered',
    asked: { run: 3, at: '2026-10-18T09:35:00Z' },
    answer: {
      option: null,
      note: 'Keep the current PostgreSQL. What do you recommend for the report tables?',
      by: { name: 'Sam Example' },
      at: '2026-10-18T09:40:00Z',
    },
  });
  version(root, 'questions', 2, 'questions.json', data);
  const q8 = {
    id: 'q8',
    question: 'How are the report tables laid out in PostgreSQL?',
    about: { work_item: true },
    options: [
      { title: 'One table per report month', explanation: 'An old month is removed by dropping its table.' },
      { title: 'One table for all reports', explanation: 'Every report shares one table with a month column.' },
    ],
    state: 'decided',
    asked: { run: 4, at: '2026-10-18T09:50:00Z' },
    follows: ['q7'],
    decision: {
      option: 'One table per report month',
      reason: 'The answer to q7 keeps PostgreSQL and asks for a recommendation, and one table per month removes an old month in one step.',
      run: 4,
      at: '2026-10-18T09:50:00Z',
    },
  };
  write(root, 'questions.json', { questions: [...data.questions, q8] });
  passes(push(root, 'questions'));
  // The choice goes in decision only: a decided question marks no option recommended.
  const marked = structuredClone(q8);
  marked.options[0].recommended = true;
  write(root, 'questions.json', { questions: [...data.questions, marked] });
  fails(push(root, 'questions'), /^Remove recommended from the options of the decided q8/);
});

test('questions: each question has an about of one of its two forms', () => {
  const add = (question) => questionsAfter((byId, data) => { data.questions.push(question); });
  passes(add(q7({ about: { work_item: true } })));
  const { about, ...none } = q7();
  assert.ok(about);
  exactly(add(none), 'Add about to q7: {"work_item": true}, or the type and name of an ' +
    'output.\n  q7 has no about.');
  // A question that the newest questions have with no about keeps none.
  passes(questionsAfter(() => {}, (byId) => { delete byId('q1').about; }));
  // A list or an object shows as its kind, and a scalar as its JSON.
  for (const [form, shown] of [[{ work_item: false }, 'an object'], [{ type: 'spec' }, 'an object'],
    [['work_item'], 'a list'], ['the work item', '"the work item"'], [3, '3'], [null, 'null']]) {
    exactly(add(q7({ about: form })), 'Write about of q7 in one of its two forms.\n  It is ' +
      `${shown}.\n  The forms are {"work_item": true}, and {"type": ..., "name": ...} with an ` +
      'optional "item".');
  }
});

test('questions: an about of 10,000 levels gets its finding with no stack overflow', () => {
  const deep = `${'['.repeat(10000)}${']'.repeat(10000)}`;
  const deepened = (data) => JSON.stringify(data).replace('"DEEP"', deep);
  exactly(questionsAfter((byId, data) => {
    data.questions.push(q7({ about: 'DEEP' }));
    return deepened(data);
  }), 'Write about of q7 in one of its two forms.\n  It is a list.\n  The forms are ' +
    '{"work_item": true}, and {"type": ..., "name": ...} with an optional "item".');
  // An item of 10,000 levels that the newest questions have too is the same about.
  const root = fixture();
  const data = JSON.parse(fs.readFileSync(path.join(root, 'questions.json'), 'utf8'));
  data.questions.find((question) => question.id === 'q2').about =
    { type: 'mockup', name: 'main', item: 'DEEP' };
  version(root, 'questions', 2, 'questions.json', deepened(data));
  write(root, 'questions.json', deepened(data));
  passes(push(root, 'questions'));
});

test('questions: an output about has only type, name and item, in the forms of the format', () => {
  const add = (about) => questionsAfter((byId, data) => { data.questions.push(q7({ about })); });
  exactly(add({ type: 'spec', name: 'main', note: 'x' }), 'Remove "note" from about of q7: an ' +
    'output has only type, name and item.\n  About of q7 has "note".');
  exactly(add({ type: 'spec', name: 'main', [`a${'b'.repeat(40)}`]: 1 }), 'Remove ' +
    `"abbbbbb...bbbbbb" from about of q7: an output has only type, name and item.\n  About ` +
    'of q7 has "abbbbbb...bbbbbb".');
  for (const type of ['Not A Type!', 'spec-', 'a--b', 'a'.repeat(65)]) {
    exactly(add({ type, name: 'main' }), 'Write about.type of q7 as a type, such as proposal ' +
      `or mockup.\n  It is "${type}", ` +
      'and a type is lower-case letters and digits in groups joined by single hyphens, at most ' +
      '64 bytes.');
  }
  for (const [name, shown] of [['', '""'], ['n'.repeat(65), null], ['a\tb', '"a b"']]) {
    const result = add({ type: 'spec', name });
    fails(result, /^Write about\.name of q7 as 1 to 64 characters on one line, such as main\. /);
    if (shown) fails(result, new RegExp(` It is ${shown}\\.$`));
  }
  // The type and name of the format pass the form, and then the check of what the run reads.
  fails(add({ type: 'a'.repeat(64), name: 'n'.repeat(64) }),
    /^Set about of q7 to an output that the run can read, or to the work item\. The run can /);
});

test('questions: a proposal is text of 1 to 2000 characters', () => {
  const add = (proposal) => questionsAfter((byId, data) => {
    data.questions.push(q7({ about: { type: 'acceptance-criteria', name: 'main', item: 'ac-3' },
      options: [{ title: 'The reply', explanation: 'Only the reply lists them.', proposal },
        { title: 'The help page', explanation: 'The reply links to the help page.' }] }));
  });
  passes(add('p'.repeat(2000)));
  for (const [proposal, has] of [['', 'has 0 characters'],
    ['p'.repeat(2001), 'has 2001 characters'], [7, 'is a number']]) {
    exactly(add(proposal), 'Write the proposal of option 1 of q7 as text of 1 to 2000 ' +
      `characters.\n  The proposal of option 1 of q7 ${has}.`);
  }
});

const AC3 = 'The reply states that support is closed on 25 December';

// acQuestion returns a new question about the blocked criterion ac-3, with changes.
function acQuestion(changes = {}) {
  return q7({
    question: 'How should the criterion about 25 December be met?',
    about: { type: 'acceptance-criteria', name: 'main', item: 'ac-3' },
    context: '**Why:** Support is open on 25 December, so the reply cannot state it is closed.\n\n' +
      '**Checked:** The opening hours in the settings and the reply of the demo.',
    options: [
      { title: `Change AC-3, "${AC3}"`, explanation: 'The criterion states the hours.',
        proposal: 'The reply states that support is open on 25 December.' },
      { title: 'Make it met another way', explanation: 'Build changes the settings.' },
      { title: `Withdraw AC-3, "${AC3}"`, explanation: 'The criterion is kept and marked withdrawn.' },
    ],
    ...changes,
  });
}

test('questions: a question about a criterion with the three answers has the whole form', () => {
  const add = (changes) => questionsAfter((byId, data) => { data.questions.push(acQuestion(changes)); });
  passes(add());
  const options = acQuestion().options;
  const first = 'Give q7 3 options: Change AC-N, Make it met another way and Withdraw AC-N.';
  fails(add({ options: options.slice(0, 2) }), /^Give q7 3 options: .* q7 has 2\.$/);
  exactly(add({ options: [...options, { title: 'Wait', explanation: 'Wait for a person.' }] }),
    `${first}\n  q7 has 4.`);
  const bare = [{ ...options[0], proposal: undefined }, ...options.slice(1)];
  exactly(add({ options: bare }), 'Write the proposed wording of the criterion in proposal of ' +
    'option 1 of q7.\n  The option has no proposal.');
  exactly(add({ context: '**Checked:** The settings.' }), 'Add a paragraph that starts with ' +
    '**Why:** to the context of q7.\n  Write the reason it cannot be met in it. The context has ' +
    'no such paragraph.');
  exactly(add({ context: '**Why:** Support is open.' }), 'Add a paragraph that starts with ' +
    '**Checked:** to the context of q7.\n  Write what you checked in it. The context has no ' +
    'such paragraph.');
  // The label must start a paragraph: a label inside one does not count.
  fails(add({ context: '**Why:** Open. **Checked:** The settings.' }),
    /^Add a paragraph that starts with \*\*Checked:\*\* to the context of q7\./);
  // The rule reports the item itself, besides the finding of the reader of the criteria.
  for (const [item, shown] of [['AC-3', '"AC-3"'], ['ac-03', '"ac-03"'], [3, 'a number']]) {
    fails(add({ about: { type: 'acceptance-criteria', name: 'main', item } }), new RegExp(
      `^Write about\\.item of q7 as a lower-case criterion id, such as ac-3\\. It is ${shown}\\.$`));
  }
  // With no item, and so no proposal that core accepts, the rule still names the item.
  fails(add({ about: { type: 'acceptance-criteria', name: 'main' }, options: bare }),
    /^Write about\.item of q7 as a lower-case criterion id, such as ac-3\. It is missing\.$/);
  // Each answer once, and the number of the title is the number of the item.
  const [change, another, withdraw] = options;
  const once = (title, count) => new RegExp(
    `^Give q7 1 option with the title "${title}"\\. q7 has ${count}\\.$`);
  fails(add({ options: [another, withdraw, { title: 'Other', explanation: 'Another answer.' }] }),
    once('Change AC-N', 0));
  fails(add({ options: [change, { ...change, title: `Change AC-3, "${AC3}", again` }, another,
    withdraw] }), once('Change AC-N', 2));
  fails(add({ options: [change, another, { ...another }, withdraw] }),
    once('Make it met another way', 2));
  fails(add({ options: [change, another, { ...withdraw, title: 'Other' }] }),
    once('Withdraw AC-N', 0));
  const AC4 = 'Each customer who got the reply with the old hours receives a corrected reply ' +
    'that lists the new hours';
  exactly(add({ options: [{ ...change, title: `Change AC-4, "${AC4}"` }, another, withdraw] }),
    'Write AC-3 in the title of option 1 of q7, as about.item is ac-3.\n  The title has AC-4.');
  exactly(add({ options: [change, another, { ...withdraw, title: `Withdraw AC-4, "${AC4}"` }] }),
    'Write AC-3 in the title of option 3 of q7, as about.item is ac-3.\n  The title has AC-4.');
  // A question about a criterion with none of the three answers is not read by the rule.
  passes(questionsAfter((byId, data) => {
    data.questions.push(q7({ about: { type: 'acceptance-criteria', name: 'main', item: 'ac-3' } }));
  }));
});

// BLOCKED is the line of a report of a Build agent that cannot meet ac-3 as approved.
const BLOCKED = 'What you read:\n- a\n\nBlocked: needs a change to criterion ac-3: Support is ' +
  'open on 25 December.\n\nblocked\n';

test('questions: in a check with a Blocked: line on the criterion, a new question about it is read', () => {
  const ask = ({ report = 'build-planner-1.md', text = BLOCKED, stored = false,
    question = acQuestion({ options: [{ title: 'The reply', explanation: 'Only the reply.' },
      { title: 'The page', explanation: 'The page too.' }] }) } = {}) => {
    const root = fixture();
    if (report) {
      fs.mkdirSync(path.join(root, '.reports'));
      write(root, `.reports/${report}`, text);
    }
    const file = path.join(root, 'questions.json');
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    data.questions.push(question);
    if (stored) version(root, 'questions', 2, 'questions.json', data);
    write(root, 'questions.json', data);
    return check(root, 'questions', file);
  };
  // New, with the line of a Build agent: the question fails though no title is an answer.
  fails(ask(), /^Give q7 3 options: Change AC-N, Make it met another way and Withdraw AC-N\. q7 has 2\.$/);
  fails(ask({ report: 'acceptance-check-writer-2.md' }),
    /^Give q7 1 option with the title "Change AC-N"\. q7 has 0\.$/);
  // No line, the line of another agent in a harness home, a line on another criterion, the
  // record of matrix of Verify, which asks no question, and a kept question are not read.
  passes(ask({ report: null }));
  passes(fromHome(harnessHome(), () => ask({ report: 'decision-writer-1.md' })));
  // With no home, the line of any agent is read.
  fails(fromHome(null, () => ask({ report: 'decision-writer-1.md' })),
    /^Give q7 3 options: Change AC-N, Make it met another way and Withdraw AC-N\. q7 has 2\.$/);
  passes(ask({ text: BLOCKED.replace('ac-3', 'ac-2') }));
  passes(ask({ report: 'matrix-record.json', text: '{"commit": "c", "matrix": []}' }));
  passes(ask({ stored: true }));
  // A full question passes with the line.
  passes(ask({ question: acQuestion() }));
});

// screenQuestion returns a new question about a change of the order list that no criterion
// plans a demo for, with changes, in the words that the question of Build has: Add AC-4 with
// the criterion, or Undo the screen change.
function screenQuestion(changes = {}) {
  return q7({
    question: 'Add a demo of the changed order list to the acceptance criteria?',
    about: { type: 'acceptance-criteria', name: 'main' },
    context: '**Why:** Build changed app/orders/page.tsx, which members see, and the approved ' +
      'acceptance criteria plan no demo for it.\n\n**Checked:** the build plan lists the file ' +
      'for d-2, "Show the status filter".',
    options: [
      { title: 'Add AC-4: "Demo: A member filters the order list by status"',
        explanation: 'Build plans against the new criterion, and Verify records a demo of the ' +
          'order list. Recommended, because members see this change.', recommended: true,
        proposal: 'A member filters the order list by status, and the list shows only the ' +
          'orders of that status.' },
      { title: 'Undo the screen change', explanation: 'Build undoes the change to ' +
        'app/orders/page.tsx in its next round, and adds no demo.' },
    ],
    ...changes,
  });
}

// screenAfter returns the push of the testdata's questions and the screen question with
// changes, beside criteria with no ac-4, which the question adds.
function screenAfter(changes) {
  const root = fixture(editCriteria((data) => { data.criteria.pop(); }));
  const data = JSON.parse(fs.readFileSync(path.join(root, 'questions.json'), 'utf8'));
  data.questions.push(screenQuestion(changes));
  write(root, 'questions.json', data);
  return push(root, 'questions');
}

test('questions: a question about a screen change has Add AC-N with a proposal, and Undo', () => {
  const add = screenAfter;
  passes(add());
  const [adds, undo] = screenQuestion().options;
  exactly(add({ options: [adds] }), 'Give q7 2 options: Add AC-N and Undo the screen ' +
    'change.\n  q7 has 1.\nGive q7 1 option with the title "Undo the screen change".\n  q7 has 0.');
  exactly(add({ options: [undo, { title: 'Wait', explanation: 'Wait for a person.' }] }),
    'Give q7 1 option with the title "Add AC-N".\n  q7 has 0.');
  const bare = { ...adds };
  delete bare.proposal;
  exactly(add({ options: [bare, undo] }), 'Write the criterion in proposal of option 1 of ' +
    'q7.\n  The option has no proposal.');
  // The context has a paragraph **Why:** and one **Checked:**, as the question of a blocked
  // criterion has.
  exactly(add({ context: '**Checked:** the build plan.' }), 'Add a paragraph that starts with ' +
    '**Why:** to the context of q7.\n  Write the changed screen file and the missing demo in ' +
    'it. The context has no such paragraph.');
  exactly(add({ context: '**Why:** Build changed app/orders/page.tsx.' }), 'Add a paragraph ' +
    'that starts with **Checked:** to the context of q7.\n  Write what you checked in it. The ' +
    'context has no such paragraph.');
  exactly(add({ options: [adds, { ...undo, proposal: 'The list stays.' }] }), 'Remove the ' +
    'proposal of option 2 of q7.\n  The option undoes the screen change, so it proposes no ' +
    'criterion.');
  // The words of the Add title after the id start with Demo:, the check of the new criterion.
  const titled = (title) => ({ options: [{ ...adds, title }, undo] });
  exactly(add(titled('Add AC-4: "A member filters the order list"')), 'Write Demo: after the ' +
    'id in the title of option 1 of q7, as Add AC-N: "Demo: <what the demo shows>".\n  The ' +
    'new criterion is checked by its demo, and the title has no Demo: after the id.');
  // Without quotes the title is an Add title with Demo:, and it stays as written.
  passes(add(titled('Add AC-4: Demo: A member filters the order list by status')));
  // An item in about names a criterion that exists, and the question adds one.
  fails(add({ about: { type: 'acceptance-criteria', name: 'main', item: 'ac-3' } }),
    /^Remove about\.item of q7: the question adds a criterion\. It is "ac-3"\.$/);
  // A question with neither title is not read by the rule.
  passes(add({ options: q7().options }));
  // The check of core reads no title: beside the testdata, which has ac-4, the question
  // passes, and feedback amended finds the id when the answer is applied.
  passes(questionsAfter((byId, data) => { data.questions.push(screenQuestion()); }));
});

// The texts of "A blocked criterion" of running-a-software-workflow, as a question and its
// answer point fill them for ac-3.
const BLOCKED_SKILL = fs.readFileSync(path.join(MODULES,
  'software-factory/skills/running-a-software-workflow/SKILL.md'), 'utf8').replace(/\s+/g, ' ');
const blockedQuestion = (changes = {}) => acQuestion({
  question: `What do you want to do with AC-3, "${AC3}"?`,
  context: '**Why:** Support is open on 25 December, so the reply cannot state that it is ' +
    `closed.\n\n**Checked:** The hours in config/hours.yaml, and AC-3, "${AC3}", in the reply.`,
  options: [
    { title: `Change AC-3, "${AC3}"`, proposal: 'The reply states the hours of 25 December.',
      explanation: 'The criterion reads as proposed, with a new check.' },
    { title: 'Make it met another way', explanation: 'Write in the note how.' },
    { title: `Withdraw AC-3, "${AC3}"`,
      explanation: `AC-3, "${AC3}", stays in the criteria, marked withdrawn by you.` },
  ],
  ...changes,
});
const BLOCKED_POINT = { text: `AC-3, "${AC3}", cannot be met as approved: support is open on ` +
  '25 December.', action: 'answer', question: 'q7' };

// blockedRun returns an artifact folder with the report name that has BLOCKED, the questions
// with question, and points.json with points, or none.
function blockedRun({ report = 'build-planner-1.md', question = blockedQuestion(),
  points = [BLOCKED_POINT] } = {}) {
  const root = fixture();
  fs.mkdirSync(path.join(root, '.reports'), { recursive: true });
  if (report) write(root, `.reports/${report}`, BLOCKED);
  const data = JSON.parse(fs.readFileSync(path.join(root, 'questions.json'), 'utf8'));
  if (question) data.questions.push(question);
  write(root, 'questions.json', data);
  if (points) write(root, 'points.json', points);
  return root;
}

test('blocked-criterion: the question quotes the criterion, has the proof and the three answers', () => {
  for (const text of ['"What do you want to do with AC-3, "<first sentence>"?"',
    '"Write in the note how."', '"AC-3, "<first sentence>", stays in the criteria, marked ' +
      'withdrawn by you."', '"AC-3, "<first sentence>", cannot be met as approved: <the cause>."',
    '"The criterion reads as proposed, with a new check."',
    'with these members:', '`run_again` when the questions fail to push.']) {
    assert.ok(BLOCKED_SKILL.includes(text), text);
  }
  assert.ok(!BLOCKED_SKILL.includes('leaves the acceptance criteria'));
  const points = (root) => check(root, 'points', path.join(root, 'points.json'));
  const questions = (root) => check(root, 'questions', path.join(root, 'questions.json'));
  const root = blockedRun();
  passes(questions(root));
  passes(points(root));
  passes(points(blockedRun({ report: 'acceptance-check-writer-1.md' })));
  // A question with two options fails.
  const twoOptions = blockedRun({ question: blockedQuestion({ options: q7().options }) });
  fails(questions(twoOptions), /^Give q7 3 options: /);
  // With no question, the point on q7 fails the check of core.
  fails(points(blockedRun({ question: null })),
    /^Set the question of point 1 to the id of an open question/);
});

const flatSkill = (skill) => fs.readFileSync(path.join(MODULES, 'software-factory/skills',
  skill, 'SKILL.md'), 'utf8').replace(/\s+/g, ' ');
// template returns the text of skill between start and end, both quoted, with each of fill,
// [placeholder, value], put in. It builds a fixture from the text that the skill gives.
function template(skill, start, end, fill = []) {
  const text = flatSkill(skill);
  const from = text.indexOf(start);
  assert.ok(from >= 0, start);
  const to = text.indexOf(end, from + start.length);
  assert.ok(to >= 0, end);
  return fill.reduce((out, [key, value]) => out.split(key).join(value),
    text.slice(from, to + end.length));
}

// A store that lacks the newest lock is a fault of Qory: the run stops with the line, and with
// no outbox folder the line is the one point, so it passes the check of points.
test('lock questions: a store that lacks the lock stops the run with its line', () => {
  const skill = 'workflow-write-acceptance-checks';
  assert.ok(flatSkill(skill).includes('start no writer, and stop the run as "Failures" of ' +
    '`running-a-workflow` lists, with "Qory lacks the newest acceptance lock'));
  assert.ok(!flatSkill(skill).includes('person who runs Qory'));
  const text = template(skill, '"Qory lacks the newest acceptance lock', 'checks."')
    .slice(1, -1);
  const root = blockedRun({ report: null, question: null,
    points: [{ text, action: 'run_again' }] });
  passes(check(root, 'points', path.join(root, 'points.json')));
});

// A writer of a build step that cannot meet a criterion ends the run of implement-plan with
// the question of "A blocked criterion" and an answer point on it, as the planner does.
test('blocked-criterion: the question and answer point on a Blocked: line of a developer or ' +
  'the debugger pass', () => {
  const home = harnessHome();
  for (const report of ['software-developer-1.md', 'software-debugger-2.md']) {
    const points = (root) => () => check(root, 'points', path.join(root, 'points.json'));
    // The question with its three answers and the answer point on it pass.
    const asked = blockedRun({ report });
    fromHome(home, () => passes(points(asked)()));
    fromHome(home, () => passes(check(asked, 'questions', path.join(asked, 'questions.json'))));
  }
});

// A step that kept a screen file inside the Files adds the question about a screen change to
// the end of a blocked criterion, and its answer point comes after that of the criterion.
test('blocked-criterion: the end of the line passes with the question about a screen change',
  () => {
  const screen = screenQuestion({ id: 'q8' });
  screen.options[0] = { ...screen.options[0],
    title: 'Add AC-5: "Demo: A member filters the order list by status"' };
  const root = blockedRun({ report: 'software-developer-1.md', points: [BLOCKED_POINT,
    { text: 'The change alters a screen that the acceptance criteria plan no demo for: ' +
      'app/orders/page.tsx.', action: 'answer', question: 'q8' }] });
  const data = JSON.parse(fs.readFileSync(path.join(root, 'questions.json'), 'utf8'));
  data.questions.push(screen);
  write(root, 'questions.json', data);
  const home = harnessHome();
  fromHome(home, () => passes(check(root, 'questions', path.join(root, 'questions.json'))));
  fromHome(home, () => passes(check(root, 'points', path.join(root, 'points.json'))));
});

// A plan-implementation, write-acceptance-checks or implement-plan session that ends after such a
// line with no points.json is stopped by the end check: it asked no question about it.
test('blocked-criterion: the end check stops a session with the line and no points.json', () => {
  for (const agent of ['build-planner', 'acceptance-check-writer', 'software-developer',
    'software-debugger']) {
    const root = blockedRun({ report: null, points: null });
    started(root, {});
    passes(reportIn(root, agent, `${agent}-1.md`, BLOCKED));
    // With no harness home and in one, as roles.json binds the roles.
    for (const result of [end(root, stub().env), endFrom(root, harnessHome())]) {
      assert.equal(result.status, 1, result.out);
      assert.ok(result.lines.includes('Add an answer point for ac-3.'), result.out);
      assert.ok(result.lines.includes(`  ${agent}-1.md has a Blocked: line for it, and the ` +
        'session has no points.json.'), result.out);
    }
  }
  const other = blockedRun({ report: null, points: null });
  started(other, {});
  passes(reportIn(other, 'decision-writer', 'decision-writer-1.md', 'Blocked: needs a change ' +
    'to criterion ac-3\nblocked\n'));
  passes(endFrom(other, harnessHome()));
  // With no home, end checks nothing of the run: it exits 3 with the fix of the walk, also
  // with QORY_HARNESS_HOME set to a home.
  const homeless = end(other, { ...stub().env, QORY_HARNESS_HOME: harnessHome() },
    homelessPlugin());
  assert.equal(homeless.status, 3, homeless.out);
  assert.equal(homeless.lines[0], 'Run end in a session that qory launched: this checks.cjs is ' +
    'in no harness home.');
});

test('blocked-criterion: a Blocked: line in another shape asks for no point at the end', () => {
  // Catches: an end check that reads a line of the wrong shape as a blocked criterion, so the
  // session cannot end and is told to fix the agent's words.
  const root = blockedRun({ report: null, points: null });
  started(root, {});
  passes(reportIn(root, 'build-planner', 'build-planner-1.md', 'Blocked: needs a change to ' +
    'criterion ac-3 because the code has no such state.\nBlocked: the tests cannot run.\n' +
    'blocked\n'));
  const result = endFrom(root, harnessHome());
  assert.ok(!result.out.includes('Blocked: line for it'), result.out);
});

// "Back to the plan" of running-a-software-workflow: the line of a check writer in
// write-acceptance-checks, and of a developer or the debugger in implement-plan, sends the
// stage back to its plan. Only the session of write-acceptance-checks records that point.
test('blocked-criterion: the end check asks for a go_back point only in the session that ' +
  'records it, and for no point where the review records it', () => {
  const homeOf = (name) => {
    const home = harnessHome();
    fs.writeFileSync(path.join(home, 'inputs.json'), JSON.stringify({ qory: { run_id: 'run-1',
      workflow: { name, judges: name !== 'implement-plan' } } }));
    return home;
  };
  const ended = (agent, workflow) => {
    const root = blockedRun({ report: null, points: null });
    started(root, {});
    passes(reportIn(root, agent, `${agent}-1.md`, BLOCKED));
    return endFrom(root, homeOf(workflow));
  };
  const ANSWER_LINE = 'Add an answer point for ac-3.';
  const BACK_LINE = 'Add a go_back point for ac-3.';
  // A session of implement-plan records no verdict, and the session of review-implementation
  // records the point with go-back: neither needs a points.json for the line.
  for (const workflow of ['implement-plan', 'review-implementation']) {
    for (const agent of ['software-developer', 'software-debugger']) {
      const result = ended(agent, workflow);
      assert.ok(!result.lines.includes(ANSWER_LINE) && !result.lines.includes(BACK_LINE),
        `${workflow} ${agent}\n${result.out}`);
    }
    // The planner changes the plan there, and its line keeps its question, as does the line
    // of an agent that does not run in the workflow.
    for (const agent of ['build-planner', 'acceptance-check-writer']) {
      assert.ok(ended(agent, workflow).lines.includes(ANSWER_LINE), `${workflow} ${agent}`);
    }
  }
  // The session of write-acceptance-checks records the go_back point of its check writer.
  const writer = ended('acceptance-check-writer', 'write-acceptance-checks');
  assert.equal(writer.status, 1, writer.out);
  assert.ok(writer.lines.includes(BACK_LINE), writer.out);
  assert.ok(writer.lines.includes('  acceptance-check-writer-1.md has a Blocked: line for ' +
    'it, and the session has no points.json.'), writer.out);
  assert.ok(!writer.lines.includes(ANSWER_LINE), writer.out);
  for (const agent of ['build-planner', 'software-developer']) {
    assert.ok(ended(agent, 'write-acceptance-checks').lines.includes(ANSWER_LINE), agent);
  }
  // Any other workflow, and one with no name, keeps the question for every role, but the
  // fast track has no criteria to change: its developer's line needs no point.
  for (const workflow of ['plan-implementation', 'implement-fast-track', undefined]) {
    for (const agent of ['acceptance-check-writer', 'software-developer']) {
      const lines = ended(agent, workflow).lines;
      const asks = workflow !== 'implement-fast-track' || agent !== 'software-developer';
      assert.equal(lines.includes(ANSWER_LINE), asks, `${workflow} ${agent}`);
      assert.ok(!lines.includes(BACK_LINE), `${workflow} ${agent}`);
    }
  }
});

// A session of review-implementation sends Build back to its plan with go-back. The end check holds
// it to that from the facts: the failed rows of the last implement-plan session, and the
// list of screens of the session.
// mark is the session of the mark of the list of screens and of the points of go-back, which
// the verbs write beside them: 2 is this session, and null writes none. more has further
// members of qory.
const reviewEnd = ({ rows = [], screens = null, verdict = null, points = false, mark = 2,
  lock = undefined, sha = null, more = {} }) => {
  const marked = (root, name) => {
    if (mark !== null) write(root, `${name}.session`, { run: 'run_9f4n2', session: mark });
  };
  const root = blockedRun({ report: null, points: null });
  started(root, {});
  if (lock !== undefined) approvedLock(root, lock, sha);
  const home = harnessHome();
  fs.writeFileSync(path.join(home, 'inputs.json'), JSON.stringify({ qory: { run_id: 'run_9f4n2',
    workflow: { name: 'review-implementation', judges: true }, ...more } }));
  write(root, '.reports/build-ledger.json', { steps: rows.map((row) => ({ pass: 1,
    workflow: 'implement-plan', run: 'run_9f4n2', session: 1, ...row })), escalations: [] });
  if (screens !== null) {
    fs.mkdirSync(path.join(root, '.notes'), { recursive: true });
    fs.writeFileSync(path.join(root, '.notes', 'screen-files.txt'), screens);
    marked(root, '.notes/screen-files.txt');
  }
  if (points) {
    write(root, '.reports/go-back.json', []);
    marked(root, '.reports/go-back.json');
  }
  const env = { ...(verdict ? trackQory(verdict) : stub(0, { runId: 'run_9f4n2' })).env,
    QORY_HARNESS_HOME: DECOY_ROLES(), QORY_SESSION: '2' };
  if (lock !== undefined) {
    // A fake qory placed before the stub returns root for the pull of the criteria.
    const bin = path.join(tmp, `criteria-bin-${++folders}`);
    fs.mkdirSync(bin);
    const next = path.join(env.PATH.split(path.delimiter)[0], 'qory');
    fs.writeFileSync(path.join(bin, 'qory'), `#!/bin/sh\ncase "$*" in\n'artifact pull ` +
      `acceptance-criteria'*) echo '${root}/'; exit 0;;\nesac\nexec '${next}' "$@"\n`,
    { mode: 0o755 });
    env.PATH = `${bin}${path.delimiter}${env.PATH}`;
  }
  return call({ cwd: tmp, plugin: path.join(home, 'modules', 'core'), env }, ['end', root]);
};
// approvedLock approves version 1 of the acceptance criteria of root, whose ac-4 is planned as
// Tests, with sha as the SHA-256 of its file in index.json, or else that of the file, and,
// unless lock is null, stores acceptance-lock version 1 with the members of lock.
function approvedLock(root, lock, sha = null) {
  const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
  const criteria = index.artifacts.find((one) => one.type === 'acceptance-criteria');
  criteria.approved_version = criteria.versions[0].id;
  const file = path.join(root, 'acceptance-criteria/main/v1/acceptance-criteria.json');
  criteria.versions[0].files[0].sha256 = sha || require('node:crypto').createHash('sha256')
    .update(fs.readFileSync(file)).digest('hex');
  if (lock !== null) {
    index.artifacts.push({ type: 'acceptance-lock', name: 'main', approved_version: null,
      newest_version: lock.cancelled ? null : 1, versions: [{ id: 'av_lock1', number: 1,
        writer: { kind: 'run', run_id: 'run_7kq2m' }, at: '2026-10-18T09:30:00Z', files: [],
        ...lock }] });
  }
  write(root, 'index.json', index);
}
const STOPPED_ROW = { id: 'deliverable:d-1', state: 'failed',
  report: 'Change: none\nBlocked: needs a change to criterion ac-3: the reply has no hours.' };
const RUN_GO_BACK = 'Run checks.cjs go-back --inputs <inputs>, as step 3 of ' +
  'workflow-review-implementation lists.';
const RUN_SCREENS = 'Run checks.cjs go-back with --screens, as "The reviewers" of ' +
  'workflow-review-implementation lists.';
// The points that end writes at the third failed check of such a session pass the check of
// a point: a member reads them.
test('blocked-criterion: the points of the end check of a review-implementation session pass the ' +
  'check of points', () => {
  for (const [options, text] of [
    [{ rows: [STOPPED_ROW] }, 'The build needs a change to its plan.'],
    [{ screens: 'needs a demo criterion for a screen change: src/pages/orders.html\n' },
      'A changed screen has no demo in the acceptance criteria.']]) {
    assert.ok(reviewEnd(options).status === 1);
    const root = blockedRun({ report: null, points: null });
    write(root, 'points.json', [{ text, action: 'run_again' }]);
    passes(call({ cwd: tmp, env: stub().env, artifacts: [root] },
      ['check', 'points', path.join(root, 'points.json')]));
  }
});

const WENT_VERDICT = { verdict: 'changes-requested', points: [{ text: 'AC-3, "The reply states ' +
  'the hours", cannot be met as approved: the reply has no hours.', action: 'go_back' }] };

test('blocked-criterion: the end check of a review-implementation session asks for go-back when ' +
  'a step of the build stopped on a change of the plan', () => {
  const asked = reviewEnd({ rows: [STOPPED_ROW] });
  assert.equal(asked.status, 1, asked.out);
  assert.ok(asked.lines.includes(RUN_GO_BACK), asked.out);
  // A verdict passed, or changes-requested with no go_back point, is no go-back.
  for (const verdict of [{ verdict: 'passed' },
    { verdict: 'changes-requested', points: [{ text: 'A.', action: 'run_again' }] }]) {
    assert.ok(reviewEnd({ rows: [STOPPED_ROW], verdict }).lines.includes(RUN_GO_BACK));
  }
  // The session went back: with a go_back point, or with no point after go-back wrote its
  // points and qory refused them.
  for (const went of [{ verdict: WENT_VERDICT },
    { verdict: { verdict: 'changes-requested' }, points: true }]) {
    const result = reviewEnd({ rows: [STOPPED_ROW], ...went });
    assert.ok(!result.lines.includes(RUN_GO_BACK), result.out);
  }
  // The marks and the report of screens beside the reports are no finding of the end check.
  const clean = (() => {
    const base = reviewEnd({ rows: [] });
    const root = blockedRun({ report: null, points: null });
    started(root, {});
    write(root, '.reports/outside-files.md', 'Blocked: needs a file that the plan does not ' +
      'list: app/a.tsx\n');
    write(root, '.reports/outside-files.md.session', { run: 'run_9f4n2', session: 1 });
    write(root, '.reports/go-back.json.session', { run: 'run_9f4n2', session: 1 });
    return [base, endFrom(root, harnessHome())];
  })();
  assert.deepEqual(clean[1].findings, clean[0].findings, clean[1].out);
  // A row whose report has the line of a file that the plan does not list asks for it too.
  assert.ok(reviewEnd({ rows: [{ ...STOPPED_ROW, report: 'Blocked: needs a file that the ' +
    'plan does not list: app/orders/page.tsx\n' }] }).lines.includes(RUN_GO_BACK));
  // So does a row with the line of the limit of changes to the build plan.
  assert.ok(reviewEnd({ rows: [{ ...STOPPED_ROW, report: 'Blocked: needs the build plan done ' +
    'again: the run started 3 changes to the build plan.\n' }] }).lines.includes(RUN_GO_BACK));
  // So does a row whose acceptance checks were lost.
  assert.ok(reviewEnd({ rows: [{ ...STOPPED_ROW, report: 'Blocked: needs the acceptance checks ' +
    'written again. run locked stopped.\n' }] }).lines.includes(RUN_GO_BACK));
  // So does a store where no lock of the approved criteria counts, with no row that stopped;
  // a lock that counts does not.
  for (const lock of [{ cancelled: true }, null]) {
    const lost = reviewEnd({ lock });
    assert.ok(lost.lines.includes(RUN_GO_BACK), lost.out);
  }
  assert.ok(!reviewEnd({ lock: {} }).lines.includes(RUN_GO_BACK));
  // A review session, which is asked for no record of a changed check, is still asked for
  // these.
  const more = { review_session: { reports: path.join(tmp, 'review-reports') } };
  for (const given of [{ rows: [STOPPED_ROW] }, { lock: { cancelled: true } }]) {
    const owed = reviewEnd({ ...given, more });
    assert.ok(owed.lines.includes(RUN_GO_BACK), owed.out);
  }
  // Criteria whose file differs from index.json cannot be read: the line is the pull.
  const differs = reviewEnd({ lock: { cancelled: true }, sha: 'f'.repeat(64) });
  assert.ok(!differs.lines.includes(RUN_GO_BACK), differs.out);
  assert.ok(differs.lines.includes('Run `qory artifact pull acceptance-criteria --version 1`, ' +
    'then end again.'), differs.out);
  // The points of go-back of an earlier session of the run, or with no mark, are stale: with
  // a verdict of this session that has no go_back point, the session did not go back.
  for (const mark of [1, null]) {
    assert.ok(reviewEnd({ rows: [STOPPED_ROW], verdict: { verdict: 'changes-requested' },
      points: true, mark }).lines.includes(RUN_GO_BACK), `mark ${mark}`);
  }
  // The points of go-back beside a verdict passed are no go-back.
  assert.ok(reviewEnd({ rows: [STOPPED_ROW], verdict: { verdict: 'passed' }, points: true })
    .lines.includes(RUN_GO_BACK));
  // No row stopped so, or a later row ended the step done: nothing is asked.
  for (const rows of [[], [{ ...STOPPED_ROW, report: 'Change: none' }],
    [STOPPED_ROW, { ...STOPPED_ROW, state: 'done' }]]) {
    assert.ok(!reviewEnd({ rows }).lines.includes(RUN_GO_BACK), JSON.stringify(rows));
  }
});

test('blocked-criterion: the end check of a review-implementation session asks for go-back ' +
  '--screens when the list of screens has a screen file with no demo criterion', () => {
  const list = 'needs a demo criterion for a screen change: src/pages/orders.html\n' +
    'no screen rule matches: docs/guide.md\n';
  const asked = reviewEnd({ screens: list });
  assert.equal(asked.status, 1, asked.out);
  assert.ok(asked.lines.includes(RUN_SCREENS), asked.out);
  assert.ok(reviewEnd({ screens: list, verdict: { verdict: 'passed' } }).lines
    .includes(RUN_SCREENS));
  assert.ok(!reviewEnd({ screens: list, verdict: WENT_VERDICT }).lines.includes(RUN_SCREENS));
  assert.ok(!reviewEnd({ screens: 'no screen rule matches: docs/guide.md\n' }).lines
    .includes(RUN_SCREENS));
  // A list of an earlier session of the run, or with no mark, is stale: this session ended
  // before its own screens ran, so it asks for nothing.
  for (const mark of [1, null]) {
    assert.ok(!reviewEnd({ screens: list, mark }).lines.includes(RUN_SCREENS), `mark ${mark}`);
  }
});

// ---- A member's answer that an agent of Build cannot follow (blocked answer) --------------

// BLOCKED_ANSWER is the line of a report of a Build agent that cannot follow the answer to q1
// of the testdata, "The same hours".
const ANSWER_CAUSE = 'support is open on public holidays since 2026-11-01';
const BLOCKED_ANSWER = 'What you read:\n- a\n\nBlocked: needs a change to the answer of q1: ' +
  `${ANSWER_CAUSE}.\n\nblocked\n`;
const ANSWER_POINT = { action: 'answer', question: 'q1',
  text: `The build cannot follow the answer "The same hours": ${ANSWER_CAUSE}.` };

// answerRun returns an artifact folder with the report name that has text, and with q7, a new
// open question of run 4 that follows q1 and says what blocks its answer, as "A blocked
// answer" of running-a-software-workflow lists, when ask is true, and points.json with points,
// or none.
function answerRun({ report = 'build-planner-1.md', text = BLOCKED_ANSWER, ask = true,
  points = [ANSWER_POINT] } = {}) {
  const root = fixture();
  fs.mkdirSync(path.join(root, '.reports'), { recursive: true });
  if (report) write(root, `.reports/${report}`, text);
  const data = JSON.parse(fs.readFileSync(path.join(root, 'questions.json'), 'utf8'));
  if (ask) {
    data.questions.push({ id: 'q7', question: 'Which hours does the reply list on public holidays?',
      about: { work_item: true },
      context: `**Why:** The reply cannot list the same hours: ${ANSWER_CAUSE}.\n\n**Checked:** ` +
        'config/hours.yaml lists the hours of each holiday.',
      options: [{ title: 'The holiday hours',
        explanation: 'The reply lists the hours of each holiday.' }],
      state: 'open', asked: { run: 4, at: '2026-10-19T09:00:00Z' }, follows: ['q1'] });
  }
  write(root, 'questions.json', data);
  if (points) write(root, 'points.json', points);
  return root;
}

test('blocked answer: the skill asks one new question that follows the answered one', () => {
  for (const text of ['The writer adds a question that follows the answered one, with ' +
      '`**Why:**` and `**Checked:**` paragraphs, on what to do now, never whether the member ' +
      'still wants the answer.',
    '"The build cannot follow the answer "<answer>": <the cause>."',
    'End as "Points" lists, with `escalate`.']) {
    assert.ok(BLOCKED_SKILL.split(' ## A blocked answer ')[1].split(' ## ')[0]
      .includes(text.replace(/\s+/g, ' ')), text);
  }
  assert.ok(!BLOCKED_SKILL.includes('Asked again'));
  const points = (root) => check(root, 'points', path.join(root, 'points.json'));
  const questions = (root) => check(root, 'questions', path.join(root, 'questions.json'));
  // The new q7 and the answer point on it pass.
  const root = answerRun({ points: [{ ...ANSWER_POINT, question: 'q7' }] });
  passes(questions(root));
  passes(points(root));
  // A point on q1 itself fails the check of core: q1 is answered, so never asked again.
  fails(points(answerRun({ ask: false })),
    /^Set the question of point 1 to the id of an open question/);
  // The question and its point pass for each agent of a role of Build.
  const home = harnessHome();
  for (const report of ['acceptance-check-writer-1.md', 'software-developer-1.md',
    'software-debugger-2.md']) {
    fromHome(home, () => passes(points(answerRun({ report,
      points: [{ ...ANSWER_POINT, question: 'q7' }] }))));
  }
});

test('blocked answer: report records the line, and the end check stops a session ' +
  'with it and no points.json', () => {
  for (const agent of ['build-planner', 'acceptance-check-writer', 'software-developer',
    'software-debugger']) {
    assert.ok(fs.readFileSync(path.join(MODULES, `software-factory/agents/${agent}.md`), 'utf8')
      .replace(/\s+/g, ' ')
      .includes('Blocked: needs a change to the answer of <question id>: <what blocks it>'), agent);
    const root = answerRun({ report: null, points: null });
    started(root, {});
    passes(reportIn(root, agent, `${agent}-1.md`, BLOCKED_ANSWER));
    for (const result of [end(root, stub().env), endFrom(root, harnessHome())]) {
      assert.equal(result.status, 1, result.out);
      assert.ok(result.lines.includes('Add an answer point for q1.'), result.out);
      assert.ok(result.lines.includes(`  ${agent}-1.md has a Blocked: line for it, and the ` +
        'session has no points.json.'), result.out);
    }
  }
  // A line with no question id, or with no change after it, matches no line: report records
  // it, and the end check asks for no point.
  for (const line of ['needs a change to the answer: support is open.',
    'needs a change to the answer of q1:']) {
    const root = answerRun({ report: null, points: null });
    started(root, {});
    passes(reportIn(root, 'build-planner', 'build-planner-1.md', `What you read:\n- a\n\n` +
      `Blocked: ${line}\n\nblocked\n`));
    assert.doesNotMatch(end(root, stub().env).out, /Add an answer point/);
  }
});

// CHANGED is a report of a developer that met the answer to q1 and ac-4 another way. The item
// of q1 goes on in a second line.
const CHANGED = 'What you read:\n- a\n\nChanged:\n- q1: The reply lists the holiday hours.\n' +
  '  Why: Support is open on public holidays.\n- ac-4: The reply goes out by mail, not by ' +
  'chat. Why: The chat has no corrected replies.\n\nLeft out: none\ndone\n';

test('a demo scenario that is due: the end check of plan-implementation finds it until the ' +
  'scenarios are pushed', () => {
  // Catches: criteria with new words and a scenario with the earlier ones after a failed push
  // of the scenarios, and an undo of the change of a demo that no agent acts on.
  const at = '2026-10-19T09:00:00Z';
  const what = 'The demo now reads the hours of every day.';
  const scene = (more = {}) => ({ id: 'q20',
    question: 'What changed in the demo "Read the new hours"?',
    about: { type: 'demo-scenarios', name: 'main', item: 'scenario-1' },
    options: [{ title: what, explanation: 'The criterion it shows changed.' },
      { title: 'Undo this change', explanation: 'Sends this back to be redone.' }],
    state: 'decided', asked: { run: 4, at },
    decision: { option: what, reason: 'The criterion it shows changed.', changed: 'demo',
      run: 4, at }, ...more });
  const undone = (answered) => scene({ state: 'answered', answer: { option: 'Undo this change',
    by: { name: 'Sam Example' }, at: answered } });
  // run ends a session of workflow whose stored questions have records, and whose newest
  // demo scenarios were stored at the time scenes.
  const run = (records, scenes, workflow = 'plan-implementation') => {
    const root = fixture();
    started(root, {});
    version(root, 'questions', 1, 'questions.json', { questions: records });
    const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
    index.artifacts.find((one) => one.type === 'demo-scenarios').versions[0].at = scenes;
    write(root, 'index.json', index);
    return end(root, stub().env, composed.runHome(path.join(tmp, `due-home-${++folders}`),
      { run_id: 'run-1', ...(workflow ? { workflow: { name: workflow } } : {}) }));
  };
  const LINE = 'Write scenario-1 again from its criteria, and push the demo scenarios.';
  const found = (result) => result.lines.includes(LINE);
  const before = '2026-10-19T08:00:00Z';
  const after = '2026-10-19T10:00:00Z';
  // The record is later than the newest scenarios, or of their time: the scenario is due.
  const due = run([scene()], before);
  assert.equal(due.status, 1, due.out);
  assert.ok(found(due), due.out);
  assert.ok(due.lines.includes('  The questions have a change of scenario-1, and no version ' +
    'of the demo scenarios is later than it: workflow-plan-implementation, "A criterion that a ' +
    'demo checks".'), due.out);
  assert.ok(found(run([scene()], at)));
  assert.ok(found(run([scene({ decision: { ...scene().decision, at: 'soon' } })], after)));
  // Scenarios stored after the record end it.
  assert.ok(!found(run([scene()], after)));
  // A member undid the change of the demo: the scenario is due again until scenarios are
  // stored after the answer.
  assert.ok(found(run([undone('2026-10-19T11:00:00Z')], after)));
  assert.ok(!found(run([undone('2026-10-19T09:30:00Z')], after)));
  // A member who kept the change makes none due after the scenarios of the record.
  assert.ok(!found(run([scene({ state: 'answered', answer: { option: what,
    by: { name: 'Sam Example' }, at: '2026-10-19T11:00:00Z' } })], after)));
  // A withdrawn record, a record of another kind, one about another type, and one with no
  // item make none due, also with no later scenarios.
  for (const record of [
    scene({ state: 'withdrawn' }),
    scene({ decision: { ...scene().decision, changed: 'criterion' } }),
    scene({ about: { type: 'acceptance-criteria', name: 'main', item: 'ac-1' } }),
    scene({ about: { type: 'demo-scenarios', name: 'main' } })]) {
    assert.ok(!run([record], before).lines.some((line) => /^Write \S+ again from/.test(line)),
      JSON.stringify(record));
  }
  // Only a session of plan-implementation writes the scenario of a record.
  for (const workflow of ['write-acceptance-checks', 'implement-plan', null]) {
    assert.ok(!found(run([scene()], before, workflow)), String(workflow));
  }
});

test('a criterion that a point added: the end check of plan-implementation finds it until the ' +
  'questions have its record', () => {
  // Catches: a criterion that a person's comment added, stored with no record of it, after
  // a failed push of the questions or a session that ended between the two pushes.
  const at = '2026-10-19T09:00:00Z';
  const what = 'AC-1 is new: the reply lists the hours.';
  const record = (more = {}) => ({ id: 'q20', question: 'What changed for AC-1, "The hours"?',
    about: { type: 'acceptance-criteria', name: 'main', item: 'ac-1' },
    options: [{ title: what, explanation: 'A comment asked for it.' },
      { title: 'Undo this change', explanation: 'Sends this back to be redone.' }],
    state: 'decided', asked: { run: 4, at },
    decision: { option: what, reason: 'A comment asked for it.', changed: 'criterion',
      run: 4, at }, ...more });
  const point = (more = {}) => ({ id: 'p1', source: 'gd_a', quote: 'Add the hours.',
    sort: 'fix', output: 'acceptance-criteria', item: 'ac-1', criterion: 'add',
    change: 'Add the hours.', ...more });
  // run ends a session of workflow whose stored feedback has points and whose stored
  // questions have records.
  const run = (points, records, workflow = 'plan-implementation') => {
    const root = fixture();
    started(root, {});
    version(root, 'questions', 1, 'questions.json', { questions: records });
    version(root, 'feedback', 1, 'feedback.json', { sources: [{ kind: 'note', id: 'gd_a', at,
      by: 'Sam Example', text: 'Add the hours.' }], points });
    return end(root, stub().env, composed.runHome(path.join(tmp, `due-home-${++folders}`),
      { run_id: 'run-1', ...(workflow ? { workflow: { name: workflow } } : {}) }));
  };
  const LINE = 'Record the change for ac-1, and push the questions.';
  const found = (result) => result.lines.includes(LINE);
  const due = run([point()], []);
  assert.equal(due.status, 1, due.out);
  assert.ok(found(due), due.out);
  assert.ok(due.lines.includes('  A point of a person\'s comment added ac-1, and the ' +
    'questions have no record of it: workflow-plan-implementation, "A person\'s comment that ' +
    'adds or removes a criterion".'), due.out);
  // The record ends it, also one that a member answered.
  assert.ok(!found(run([point()], [record()])));
  assert.ok(!found(run([point()], [record({ state: 'answered', answer: {
    option: 'Undo this change', by: { name: 'Sam Example' }, at } })])));
  // A withdrawn record, a record of a kind that opens no criterion, one about another
  // criterion and one about another type are no record of it.
  for (const one of [record({ state: 'withdrawn' }),
    record({ decision: { ...record().decision, changed: 'check' } }),
    record({ about: { type: 'acceptance-criteria', name: 'main', item: 'ac-2' } }),
    record({ about: { type: 'demo-scenarios', name: 'main', item: 'ac-1' } })]) {
    assert.ok(found(run([point()], [one])), JSON.stringify(one));
  }
  // A criterion that no version has yet, a point that adds none, and a point of another
  // sort or output make none due.
  for (const one of [point({ item: 'ac-99' }), point({ criterion: 'remove' }),
    point({ criterion: undefined }), point({ sort: 'outside' }),
    point({ output: 'demo-scenarios' })]) {
    assert.ok(!run([one], []).lines.some((line) => /^Record the change for/.test(line)),
      JSON.stringify(one));
  }
  // Only a session of plan-implementation records it.
  for (const workflow of ['write-acceptance-checks', 'implement-plan', null]) {
    assert.ok(!found(run([point()], [], workflow)), String(workflow));
  }
  // A session that pushed the criteria and did not pull: the artifact folder has no ac-99,
  // and the check reads the criteria that Qory Apiary has. qory is a stub whose pull of the
  // criteria prints a folder with text as the newest version, or fails with no text.
  const after = (text, workflow) => {
    const { env, bin } = stub();
    const store = path.join(bin, 'criteria');
    if (text !== null) {
      fs.mkdirSync(path.join(store, 'acceptance-criteria', 'main', 'v1'), { recursive: true });
      write(store, 'index.json', { artifacts: [{ type: 'acceptance-criteria', name: 'main',
        approved_version: null, newest_version: 1, versions: [{ id: 'av_ac1', number: 1, at,
          writer: { kind: 'run', run_id: 'run-1' } }] }] });
      write(path.join(store, 'acceptance-criteria', 'main', 'v1'), 'acceptance-criteria.json',
        text);
    }
    const real = path.join(bin, 'qory');
    fs.writeFileSync(real, fs.readFileSync(real, 'utf8').replace('case "$*" in\n',
      `case "$*" in\n'artifact pull acceptance-criteria') ${text === null ? 'exit 1'
        : `echo '${store}/'; exit 0`};;\n`), { mode: 0o755 });
    const root = fixture();
    started(root, {});
    version(root, 'questions', 1, 'questions.json', { questions: [] });
    version(root, 'feedback', 1, 'feedback.json', { sources: [{ kind: 'note', id: 'gd_a', at,
      by: 'Sam Example', text: 'Add the hours.' }], points: [point({ item: 'ac-99' })] });
    const result = end(root, env, composed.runHome(path.join(tmp, `due-home-${++folders}`),
      { run_id: 'run-1', workflow: { name: workflow || 'plan-implementation' } }));
    return { result, pulls: fs.existsSync(path.join(bin, 'args'))
      ? fs.readFileSync(path.join(bin, 'args'), 'utf8').split('\n')
        .filter((line) => line === 'artifact pull acceptance-criteria').length : 0 };
  };
  const has99 = JSON.stringify({ summary: 'The reply lists the hours.', criteria: [
    { id: 'ac-99', text: 'The reply lists the hours of the phone line.', check: 'Tests' }] });
  const pushed = after(has99);
  assert.ok(pushed.result.lines.includes('Record the change for ac-99, and push the ' +
    'questions.'), pushed.result.out);
  assert.equal(pushed.pulls, 1);
  // Qory Apiary has no such criterion, or has it removed: none is due.
  for (const text of [has99.replace('ac-99', 'ac-98'),
    has99.replace('"check":"Tests"', '"check":"Tests","removed":{"reason":"Dropped."}')]) {
    assert.ok(!after(text).result.lines.some((line) => /ac-99/.test(line)), text);
  }
  // A pull that fails: the check cannot tell, and finds the criterion.
  const failed = after(null);
  assert.equal(failed.result.status, 1, failed.result.out);
  assert.ok(failed.result.lines.includes('Run `qory artifact pull`, then end the session ' +
    'again.'), failed.result.out);
  assert.ok(failed.result.lines.includes('  A point of a person\'s comment adds ac-99, and ' +
    'the check could not read from Qory Apiary whether the criteria have it.'),
  failed.result.out);
  // Another workflow pulls nothing, and so does a session whose folder has each criterion.
  assert.equal(after(has99, 'implement-plan').pulls, 0);
});

test('a change an agent made: each agent of Build lists its changes under Changed:', () => {
  // The skill records each change.
  for (const agent of ['build-planner', 'acceptance-check-writer', 'software-developer',
    'software-debugger']) {
    const text = fs.readFileSync(path.join(MODULES, `software-factory/agents/${agent}.md`),
      'utf8');
    assert.ok(text.includes('\nChanged:\n- <ac-N or question id>: <what changed> Why: <why>\n'),
      agent);
    assert.ok(text.replace(/\s+/g, ' ').includes('meet its intent another way'), agent);
  }
  assert.ok(BLOCKED_SKILL.includes('## A change an agent made Such an agent lists'));
});

// A report of the check writer that keeps the check of ac-4 with the claim that the start
// commit already meets it, and the record of a criterion already met.
const CLAIMED = 'What you read:\n- a\n\nFiles:\n- checks/reply.test.js\n\nChecks:\n' +
  '- ac-4: kept: the start commit already meets ac-4: the reply job sends the corrected ' +
  'reply.\n\ndone\n';
const MET_KIND = CHANGE_KINDS.find((one) => one.kind === 'already_met');
const metRecord = (change = (one) => one) => record((one) => change({
  ...onCriterion('already_met', MET_KIND.question.replace('<ID>', 'AC-4')
    .replace('<words>', AC4_WORDS))(one),
  options: [{ title: MET_KIND.change.replace('<ID>', 'AC-4').replace('<words>', AC4_WORDS),
    explanation: MET_KIND.why }, { ...MET_KIND.second }],
  decision: { ...one.decision, changed: 'already_met', reason: MET_KIND.why,
    option: MET_KIND.change.replace('<ID>', 'AC-4').replace('<words>', AC4_WORDS) } }));

// endedWith returns the end check of an artifact folder that setup fills, with the questions
// of the testdata and records, with the script started from plugin.
function endedWith(records, setup, plugin = RUN_PLUGIN) {
  const root = answerRun({ report: null, ask: false, points: null });
  const data = JSON.parse(fs.readFileSync(path.join(root, 'questions.json'), 'utf8'));
  data.questions.push(...records);
  write(root, 'questions.json', data);
  setup(root);
  started(root, {});
  // The end check reads the lock as lock --verify does, which needs the list of the run.
  return end(root, { ...stub().env, QORY_RUN_REPOSITORIES: 'example-org/shop' }, plugin);
}

// put writes data as file of root, with its folders.
const put = (root, file, data) => {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  write(root, file, data);
};
// store writes data as version number of type in root, with its file and its line in
// index.json, as a pull leaves a stored version. entry has further members of the line, and
// with entry false the version has a folder and no line.
function store(root, type, number, data, entry = {}) {
  const file = `${type}/main/v${number}/${type}.json`;
  put(root, file, data);
  if (entry === false) return;
  let index = { artifacts: [] };
  try {
    index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
  } catch {
    // The folder has no index yet.
  }
  let artifact = index.artifacts.find((one) => one.type === type);
  if (!artifact) {
    artifact = { type, name: 'main', approved_version: null, versions: [] };
    index.artifacts.push(artifact);
  }
  artifact.versions.push({ id: `av_${type}${number}`, number,
    writer: { kind: 'run', run_id: 'run-0' }, at: '2026-11-18T10:00:00Z', approvals: [],
    files: [{ filename: `${type}.json`, sha256: require('node:crypto').createHash('sha256')
      .update(fs.readFileSync(path.join(root, file))).digest('hex') }], ...entry });
  const live = artifact.versions.filter((one) => one.cancelled !== true);
  artifact.newest_version = live.length ? Math.max(...live.map((one) => one.number)) : null;
  write(root, 'index.json', index);
}
// NO_FINDING is the last line of an end check with nothing to fix.
const NO_FINDING = 'Checked the drafts and reports at the end: 0 findings.';
// unasked checks that ended, an end check that has findings of its drafts, printed its last
// line and asks for no record of a change.
const unasked = (ended) => {
  assert.match(ended.lines.at(-1), /^Checked the drafts and reports at the end: /, ended.out);
  assert.deepEqual(ended.lines.filter((line) => line.startsWith('Record ')), [], ended.out);
};
// clean checks that ended, an end check, found nothing.
const clean = (ended) => assert.deepEqual([ended.status, ended.lines.at(-1)], [0, NO_FINDING],
  ended.out);

test('a criterion already met: the end check finds it in the done row checks with no record',
  () => {
    // Catches: a criterion whose check passed on the start commit that passes with no record,
    // because the fact was read from the words of a report.
    const MET_LINE = 'Record that ac-4 was already met in the questions.';
    const done = { id: 'checks', state: 'done', ended_at: '2026-11-01T00:00:00Z', lock: 1,
      already_met: ['ac-4'] };
    const ledger = (...steps) => (root) => write(root, '.reports/build-ledger.json', { steps });
    const none = endedWith([], ledger({ id: 'plan', state: 'done' }, done));
    assert.equal(none.status, 1, none.out);
    assert.ok(none.out.includes(`${MET_LINE}\n  Its check passed on the start commit, and no ` +
      'record of a change of the kind already_met in the questions has it.'), none.out);
    // The record of the kind already_met about the criterion covers it. A record of another
    // kind does not, nor does one of that kind about another criterion.
    clean(endedWith([metRecord()], ledger(done)));
    for (const other of [record(onCriterion('check')), record(onCriterion('criterion')),
      metRecord((one) => ({ ...one, about: { ...one.about, item: 'ac-5' } }))]) {
      const ended = endedWith([other], ledger(done));
      assert.ok(ended.out.includes(MET_LINE), ended.out);
    }
    // The newest done row counts, also after a row that failed or that still runs: the
    // record stays due in a later session and in the next round.
    for (const state of ['failed', 'running']) {
      const later = endedWith([], ledger(done, { id: 'checks', state, already_met: [] }));
      assert.ok(later.out.includes(MET_LINE), later.out);
    }
    // A later done row with no such criterion ends it: its check then failed on the start
    // commit. A row that is not done states no fact, and neither does a ledger with no row.
    clean(endedWith([], ledger(done, { ...done, already_met: [] })));
    clean(endedWith([], ledger({ ...done, state: 'failed' })));
    clean(endedWith([], ledger({ id: 'plan', state: 'done', already_met: ['ac-4'] })));
    clean(endedWith([], () => {}));
    // A session with no ledger of its own reads the newest stored version that index.json
    // lists, never a folder that it does not list, which an agent could have written.
    const stored = endedWith([], (root) => {
      store(root, 'build-ledger', 1, { steps: [] });
      store(root, 'build-ledger', 2, { steps: [done] });
      store(root, 'build-ledger', 9, { steps: [] }, false);
    });
    assert.ok(stored.out.includes(MET_LINE), stored.out);
    // A newer version of a cancelled run counts for nothing.
    const cancelled = endedWith([], (root) => {
      store(root, 'build-ledger', 1, { steps: [done] });
      store(root, 'build-ledger', 2, { steps: [] }, { cancelled: true });
    });
    assert.ok(cancelled.out.includes(MET_LINE), cancelled.out);
    // A stored ledger whose file differs from index.json is a line of the end check.
    const forged = endedWith([], (root) => {
      store(root, 'build-ledger', 1, { steps: [done] });
      put(root, 'build-ledger/main/v1/build-ledger.json', { steps: [] });
    });
    assert.ok(forged.out.includes('Run `qory artifact pull build-ledger --version 1`, then ' +
      'end again.\n  The stored build-ledger.json of build-ledger version 1 differs from ' +
      'index.json.'), forged.out);
    // A work item from a change request asks for none: its code was there before Build.
    clean(endedWith([], (root) => {
      ledger(done)(root);
      store(root, 'change-description', 1, {}, { writer: { kind: 'apiary' } });
    }));
    // That fact comes from a fresh pull: a description that only index.json of the session
    // lists, which an agent can write, leaves the record due.
    const fresh = path.join(tmp, `fresh-${++folders}`);
    fs.mkdirSync(fresh);
    write(fresh, 'index.json', { artifacts: [] });
    const own = answerRun({ report: null, ask: false, points: null });
    ledger(done)(own);
    store(own, 'change-description', 1, {}, { writer: { kind: 'apiary' } });
    started(own, {});
    const next = pulls(own);
    const spawn = (command, args = [], options = {}) => (args.join(' ') ===
      'artifact pull change-description' ? { status: 0, stdout: `${fresh}/\n`, stderr: '' }
      : next(command, args, options));
    const forgedIndex = call({ cwd: tmp, plugin: RUN_PLUGIN, spawn,
      env: { ...stub().env, QORY_RUN_REPOSITORIES: 'example-org/shop' } }, ['end', own]);
    assert.ok(forgedIndex.out.includes(MET_LINE), forgedIndex.out);
    // No report states the fact: the claim of a report with no such row asks for no record.
    const worded = endedWith([], (root) => write(root, '.reports/acceptance-check-writer-1.md',
      CLAIMED));
    assert.ok(!worded.out.includes(MET_LINE), worded.out);
    // A member who answers "It isn't met yet" ends the record for a step that ended after the
    // answer, and not for the step that the record is about.
    const answered = (at) => endedWith([metRecord((one) => ({ ...one, state: 'answered',
      answer: { option: MET_KIND.second.title, note: 'The reply lacks the new hours.',
        by: { name: 'Sam Example' }, at } }))], ledger(done));
    // The draft of the questions has findings of its own on an answered record, so the end
    // is not clean.
    assert.ok(!answered('2099-01-01T00:00:00Z').out.includes(MET_LINE));
    assert.ok(answered('2001-01-01T00:00:00Z').out.includes(MET_LINE));
    // The skill names the record.
    assert.ok(BLOCKED_SKILL.includes('`already_met`: a criterion whose locked checks passed on ' +
      'the start commit, with the `change` and `why` of the kind as "Record:" and "Why:".'));
  });

test('a changed check: the end check compares the lock of the run with the one Verify ran',
  () => {
    // Catches: a record that rests on a note of the session, which a real push, a stopped
    // session or a new folder loses; a record that rests on an approval of a lock, which
    // no run in Build sees; a record for the run's own redo of a lock that no verification
    // ran on; and a record for a check of a criterion that changed.
    const LOCK_LINE = 'Record the change of the check of ac-4 in the questions.';
    const check = (sha, criterion = 'c') => ({ criterion: 'ac-4', path: 'checks/reply.test.js',
      command: 'npm test', format: 'junit', sha256: sha.repeat(64), failed_with: 1,
      criterion_sha256: criterion.repeat(64) });
    const at = (hour) => ({ at: `2026-11-18T${String(hour).padStart(2, '0')}:00:00Z` });
    // locks stores each [check, entry] as the next lock version of root, on criteria version
    // 1 unless the entry names another, and seen stores a verification of criteria version
    // 1 with entry. Each lock passes the schema of its type: one that fails it counts as no
    // lock, and the end check then asks for nothing. An entry with refused stores a lock with
    // no step manifest, which the schema refuses.
    const MANIFEST = { steps: [{ id: 'ac-4-1', command: 'npm test',
      result_file: 'reports/junit.xml', minutes: 5,
      read_only: [{ path: 'checks/reply.test.js' }] }],
    put_back: { base: [{ commit: 'c'.repeat(40) }], folders: [{ path: 'checks' }],
      keep: [{ path: 'src/reply.js' }], steps: ['ac-4-1'] } };
    const locks = (...versions) => (root) => versions.forEach(([one, entry = {}], place) => {
      const { criteria = 1, refused = false, ...rest } = entry;
      store(root, 'acceptance-lock', place + 1, { criteria: { version: criteria },
        start_commit: 'b'.repeat(40), commit: 'c'.repeat(40), checks: [one],
        ...(refused ? {} : { step_manifest: MANIFEST }) }, rest);
    });
    const seen = (entry, number = 1, criteria = 1) => (root) => store(root, 'verification',
      number, { criteria_version: criteria }, entry);
    const all = (...steps) => (root) => steps.forEach((step) => step(root));
    const changed = all(locks([check('a'), at(10)], [check('b'), at(12)]), seen(at(11)));
    const none = endedWith([], changed);
    assert.equal(none.status, 1, none.out);
    assert.ok(none.out.includes(`${LOCK_LINE}\n  The run changed that check since the lock ` +
      'that Verify ran, and no record of a change of the kind check in the questions has it.'),
    none.out);
    // A record of the kind check covers it, and a record of another kind does not.
    unasked(endedWith([record(onCriterion('check'))], changed));
    assert.ok(endedWith([record(onCriterion('criterion'))], changed).out.includes(LOCK_LINE));
    assert.ok(endedWith([metRecord()], changed).out.includes(LOCK_LINE));
    // With no verification, lock 1 is of the same unfinished Build: its fix is the run's own
    // redo. A verification of a cancelled run or a withdrawn one is none.
    const both = locks([check('a'), at(10)], [check('b'), at(12)]);
    clean(endedWith([], both));
    clean(endedWith([], all(both, seen({ ...at(11), cancelled: true }))));
    clean(endedWith([], all(both, seen({ ...at(11), withdrawn: true }))));
    // The lock of the run is compared with the lock that Verify ran, not with the lock
    // before it.
    clean(endedWith([], all(locks([check('a'), at(10)], [check('b'), at(12)],
      [check('a'), at(13)]), seen(at(11)))));
    const third = endedWith([], all(locks([check('a'), at(10)], [check('a'), at(12)],
      [check('b'), at(13)]), seen(at(11))));
    assert.ok(third.out.includes(LOCK_LINE), third.out);
    // Verify ran the newest lock that was stored before its verification: lock 2 here, so
    // the change from lock 1 to lock 2 is none, and the change to lock 3 is one.
    clean(endedWith([], all(both, seen(at(13)))));
    const since = endedWith([], all(locks([check('a'), at(10)], [check('a'), at(11)],
      [check('b'), at(13)]), seen(at(12))));
    assert.ok(since.out.includes(LOCK_LINE), since.out);
    // The newest verification counts.
    clean(endedWith([], all(both, seen(at(11)), seen(at(13), 2))));
    // Verify ran the lock of the criteria version that it judged: a lock of another version,
    // a lock of a cancelled run, a withdrawn one and one that a person wrote are not it.
    clean(endedWith([], all(both, seen(at(11), 1, 2))));
    const skipped = (entry) => endedWith([], all(locks([check('b'), at(9)],
      [check('a'), { ...at(10), ...entry }], [check('b'), at(12)]), seen(at(11))));
    assert.ok(endedWith([], all(locks([check('a'), at(9)], [check('b'), at(10)],
      [check('b'), at(12)]), seen(at(11)))).status === 0);
    for (const entry of [{ criteria: 2 }, { cancelled: true }, { withdrawn: true },
      { writer: { kind: 'person', name: 'Sam Example' } }]) {
      clean(skipped(entry));
    }
    assert.ok(skipped({}).out.includes(LOCK_LINE));
    // A stored lock that the schema refuses is never the lock that Verify ran, and its check
    // is never compared: the lock before it is. Read as a lock, lock 2 would turn both ends
    // around.
    clean(skipped({ refused: true }));
    assert.ok(endedWith([], all(locks([check('a'), at(9)],
      [check('b'), { ...at(10), refused: true }], [check('b'), at(12)]), seen(at(11))))
      .out.includes(LOCK_LINE));
    // A lock that a person stored as the one that counts is no change of the run.
    clean(endedWith([], all(locks([check('a'), at(10)],
      [check('b'), { ...at(12), writer: { kind: 'person', name: 'Sam Example' } }]),
    seen(at(11)))));
    // A criterion that changed has its own record: its new check is no change of a check.
    clean(endedWith([], all(locks([check('a'), at(10)], [check('b', 'd'), at(12)]),
      seen(at(11)))));
    // An approval of a lock changes nothing: no run in Build sees one.
    const APPROVED = { approvals: [{ by: null, automatic: true, at: '2026-11-18T12:30:00Z' }] };
    assert.ok(endedWith([], all(locks([check('a'), at(10)],
      [check('b'), { ...at(12), ...APPROVED }]), seen(at(11)))).out.includes(LOCK_LINE));
    clean(endedWith([], locks([check('a'), { ...at(10), ...APPROVED }], [check('b'), at(12)])));
    // A version that cannot be read is a line, never no change: a lock file that differs
    // from index.json, a verification with no criteria_version, and a version with no time.
    const lines = (setup) => endedWith([], all(changed, setup)).out;
    assert.ok(lines((root) => put(root, 'acceptance-lock/main/v1/acceptance-lock.json',
      { checks: [check('b')] })).includes('Run `qory artifact pull acceptance-lock --version ' +
      '1`, then end again.\n  The stored acceptance-lock.json of acceptance-lock version 1 ' +
      'differs from index.json.'));
    assert.ok(lines((root) => put(root, 'acceptance-lock/main/v2/acceptance-lock.json',
      { checks: [check('a')] })).includes('Run `qory artifact pull acceptance-lock`, then end ' +
      'again.\n  The stored acceptance-lock.json of acceptance-lock version 2 differs from ' +
      'index.json.'));
    const versioned = (data) => endedWith([], all(both, (root) => store(root, 'verification',
      1, data, at(11)))).out.includes('Run `qory artifact pull verification --version 1`, ' +
      'then end again.\n  verification.json of verification version 1 has no whole number ' +
      'criteria_version.');
    assert.ok(versioned({ criteria_version: 'one' }));
    // A verification of a work item with no acceptance criteria has none, and ran no lock.
    assert.equal(versioned({}), false);
    assert.ok(endedWith([], all(both, seen({ at: null }))).out.includes('Run `qory artifact ' +
      'pull`, then end again.\n  index.json has no time of verification version 1.'));
    // A lock of a run with no time is a line too: the baseline never moves to an older lock.
    const timeless = endedWith([], all(locks([check('b'), at(9)], [check('a'), { at: null }],
      [check('b'), at(12)]), seen(at(11))));
    assert.ok(timeless.out.includes('Run `qory artifact pull`, then end again.\n  index.json ' +
      'has no time of acceptance-lock version 2.'), timeless.out);
    // The end check reads no list "Changed:": the item that the check writer lists there adds
    // no line beside the changed lock.
    const listed = endedWith([], (root) => {
      changed(root);
      write(root, '.reports/acceptance-check-writer-1.md',
        CHANGED.replace(/- q1:[^]*?\n(?=- ac-4)/, ''));
    });
    assert.equal(listed.out.split('of ac-4 in the questions.').length, 2, listed.out);
    // A check that a member undid, and that a later lock changed again, needs a new record:
    // the time of the lock is the one of its line in index.json.
    const undone = (time) => endedWith([record((one) => ({ ...onCriterion('check')(one),
      state: 'answered', answer: { option: UNDO.title, by: { name: 'Sam Example' },
        at: time } }))], changed);
    unasked(undone('2099-01-01T00:00:00Z'));
    unasked(undone('2026-11-18T12:00:01Z'));
    assert.ok(undone('2001-01-01T00:00:00Z').out.includes(LOCK_LINE));
    // A withdrawn record covers nothing.
    assert.ok(endedWith([record((one) => ({ ...onCriterion('check')(one), state: 'withdrawn' }))],
      changed).out.includes(LOCK_LINE));
  });

test('a changed check: the end check of a review session asks for no record', () => {
  // Catches: a review session that is asked for a record that it may not write, and any other
  // session, or one whose inputs.json cannot be read, that is no longer asked.
  const LOCK_LINE = 'Record the change of the check of ac-4 in the questions.';
  const MET_LINE = 'Record that ac-4 was already met in the questions.';
  const old = { criterion: 'ac-4', path: 'checks/reply.test.js', command: 'npm test',
    format: 'junit', sha256: 'a'.repeat(64), failed_with: 1, criterion_sha256: 'c'.repeat(64) };
  const manifest = { steps: [{ id: 'ac-4-1', command: 'npm test',
    result_file: 'reports/junit.xml', minutes: 5, read_only: [{ path: 'checks/reply.test.js' }] }],
  put_back: { base: [{ commit: 'c'.repeat(40) }], folders: [{ path: 'checks' }],
    keep: [{ path: 'src/reply.js' }], steps: ['ac-4-1'] } };
  const changed = (change) => (root) => {
    [old, { ...old, ...change }].forEach((one, place) => store(root, 'acceptance-lock', place + 1,
      { criteria: { version: 1 }, start_commit: 'b'.repeat(40), commit: 'c'.repeat(40),
        checks: [one], step_manifest: manifest }, { at: `2026-11-18T1${2 * place}:00:00Z` }));
    store(root, 'verification', 1, { criteria_version: 1 }, { at: '2026-11-18T11:00:00Z' });
  };
  const met = (root) => write(root, '.reports/build-ledger.json', { steps: [{ id: 'checks',
    state: 'done', ended_at: '2026-11-01T00:00:00Z', lock: 1, already_met: ['ac-4'] }] });
  // ended returns the end check of a session of workflow, with the members more of qory.
  const ended = (setup, workflow, more = {}) => {
    const home = harnessHome();
    fs.writeFileSync(path.join(home, 'inputs.json'), JSON.stringify({ qory: { run_id: 'run-1',
      workflow: { name: workflow }, ...more } }));
    return endedWith([], setup, path.join(home, 'modules', 'core'));
  };
  const review = { review_session: { reports: path.join(tmp, 'review-reports') } };
  for (const [setup, line] of [[changed({ failed_with: 2 }), LOCK_LINE],
    [changed({ sha256: 'b'.repeat(64) }), LOCK_LINE], [met, MET_LINE]]) {
    for (const workflow of ['review-implementation', 'review-verification']) {
      const none = ended(setup, workflow, review);
      assert.ok(!none.out.includes(line), none.out);
    }
    clean(ended(setup, 'review-verification', review));
    for (const workflow of ['write-acceptance-checks', 'implement-plan',
      'review-implementation']) {
      const asked = ended(setup, workflow);
      assert.equal(asked.status, 1, asked.out);
      assert.ok(asked.out.includes(line), asked.out);
    }
    // A mark that is no object, and an inputs.json with a member that cannot be read, mark no
    // review session.
    for (const more of [{ review_session: true }, { ...review, step_results: 'steps' }]) {
      const asked = ended(setup, 'review-implementation', more);
      assert.ok(asked.out.includes(line), asked.out);
    }
  }
  // An inputs.json that is no JSON stops the end check, as in every session.
  const broken = harnessHome();
  fs.writeFileSync(path.join(broken, 'inputs.json'), '{');
  const stopped = endedWith([], met, path.join(broken, 'modules', 'core'));
  assert.equal(stopped.status, 3, stopped.out);
});

// The point of the end check on a blocked answer, which its third check writes to points.json.
test('blocked answer: the third end check of a session with the line and no points.json ' +
  'writes its point', () => {
  const root = answerRun({ points: null });
  started(root, {});
  fs.writeFileSync(path.join(root, '.reports', 'end.json'), JSON.stringify({ failures: 2 }));
  const third = end(root, stub().env);
  assert.match(third.lines.at(-1), /; check 3 of 3, so the run ends: /, third.out);
  assert.ok(JSON.parse(fs.readFileSync(path.join(root, 'points.json'), 'utf8')).some((point) =>
    point.text === 'The run stopped on an answer the build can\'t follow and didn\'t ask ' +
      'what to do.'),
  third.out);
});

// rolesHome returns a harness home whose roles.json has rows, each { role, agent, ... } with
// the role without agents/, as qory writes them; text replaces the file.
function rolesHome(rows, text) {
  const home = path.join(tmp, `home-${++folders}`);
  fs.mkdirSync(home);
  fs.writeFileSync(path.join(home, 'roles.json'), text ?? JSON.stringify({ roles: rows
    .map((row) => ({ ...row, role: `agents/${row.role}`, from: 'bind' })) }));
  return home;
}

// endFrom runs the end check of root with the script started from <home>/modules/core, in the
// run run-1 that it writes to inputs.json of home when the file is missing, and
// QORY_HARNESS_HOME set to a home that binds planner and check-writer to decoy-agent.
function endFrom(root, home) {
  const inputs = path.join(home, 'inputs.json');
  if (!fs.existsSync(inputs)) {
    fs.writeFileSync(inputs, JSON.stringify({ qory: { run_id: 'run-1' } }));
  }
  return call({ cwd: tmp, plugin: path.join(home, 'modules', 'core'),
    env: { ...stub().env, QORY_HARNESS_HOME: DECOY_ROLES() } }, ['end', root]);
}

// DECOY_ROLES returns a harness home whose roles.json binds planner and check-writer to
// decoy-agent, which no report has.
const DECOY_ROLES = () => boundHome([{ role: 'planner', agent: 'decoy-agent' },
  { role: 'check-writer', agent: 'decoy-agent' }]);

// homelessPlugin returns a plugin folder in no harness home, with the skill
// running-a-software-workflow linked, as a runtime has it.
function homelessPlugin() {
  const plugin = path.join(tmp, `no-home-${++folders}`, 'plugin');
  fs.mkdirSync(path.join(plugin, 'skills'), { recursive: true });
  fs.symlinkSync(path.join(MODULES, 'software-factory/skills/running-a-software-workflow'),
    path.join(plugin, 'skills', 'running-a-software-workflow'));
  return plugin;
}

// fromHome runs fn with check started from <home>/modules/core, or with home null from a
// plugin folder in no home, as a session in a home or outside one starts it. QORY_HARNESS_HOME
// of this process is set to DECOY_ROLES the while, so a check that reads it reads the wrong
// agents. It sets both back after.
function fromHome(home, fn) {
  const before = checkPlugin;
  checkPlugin = home ? path.join(home, 'modules', 'core') : homelessPlugin();
  try {
    return withHome(DECOY_ROLES(), fn);
  } finally {
    checkPlugin = before;
  }
}

// withHome runs fn with QORY_HARNESS_HOME of this process set to home, as in a session that
// qory started, and sets it back after.
function withHome(home, fn) {
  const before = process.env.QORY_HARNESS_HOME;
  process.env.QORY_HARNESS_HOME = home;
  try {
    return fn();
  } finally {
    if (before === undefined) delete process.env.QORY_HARNESS_HOME;
    else process.env.QORY_HARNESS_HOME = before;
  }
}

test('roles: roles.json of the harness home sets the agent of a role, else the factory', () => {
  const { LIBRARY } = require(path.join(MODULES,
    'core/skills/running-a-workflow/lib/registry.cjs'));
  const { READ, agentOf, homeOf } = require(path.join(MODULES,
    'software-factory/skills/running-a-software-workflow/lib/roles.cjs'))(LIBRARY);
  const of = (home) => agentOf(home ?? null, 'planner', 'build-planner');
  // A row of the role binds it; a group row of the same name does not.
  assert.equal(of(rolesHome([{ role: 'planner', agent: 'typed-planner' }])), 'typed-planner');
  assert.equal(of(rolesHome([{ role: 'planner', agent: 'typed-planner', group: true }])),
    'build-planner');
  // No home, a home with no roles.json, and no row of the role keep the factory's agent.
  assert.equal(of(), 'build-planner');
  const empty = path.join(tmp, `home-${++folders}`);
  fs.mkdirSync(empty);
  assert.equal(of(empty), 'build-planner');
  assert.equal(of(rolesHome([{ role: 'developer', agent: 'typed-developer' }])), 'build-planner');
  // A file in another form stops the check with the fix to compose again.
  const broken = (home, line) => assert.throws(() => of(home),
    (error) => error instanceof LIBRARY.Missing && error.message === line);
  const folder = path.join(tmp, `home-${++folders}`);
  fs.mkdirSync(path.join(folder, 'roles.json'), { recursive: true });
  broken(folder, 'Compose the harness with qory again: roles.json cannot be read.');
  broken(rolesHome([], '{'), 'Compose the harness with qory again: roles.json is not valid JSON.');
  broken(rolesHome([], '{"rows": []}'),
    'Compose the harness with qory again: roles.json is not in the form qory writes.');
  broken(rolesHome([{ role: 'planner', agent: 7 }]),
    'Compose the harness with qory again: a row of roles.json has no agent name.');
  // A row of another role with no agent name stops the check too; a group row does not.
  broken(rolesHome([{ role: 'explorer', agent: '' }]),
    'Compose the harness with qory again: a row of roles.json has no agent name.');
  // A role that a check reads needs an agent name of the form of a report's name; another
  // role may have any name that qory allows.
  // A bad character, a leading -, and 65 characters each break the rule of the name.
  for (const agent of ['typed.writer', '-typed-writer', 'w'.repeat(65)]) {
    assert.throws(() => agentOf(rolesHome([{ role: 'check-writer', agent }]), 'check-writer',
      'acceptance-check-writer'), (error) => error instanceof LIBRARY.Missing &&
      error.message === 'Set the agent of check-writer to one whose name the harness ' +
      'accepts.' && error.more[0] === `"${agent}" can't be used: a name has only a-z, 0-9 ` +
      'and -, starts with a letter or digit, and has at most 64 characters.');
  }
  assert.throws(() => agentOf(rolesHome([{ role: 'spec-review', agent: 'typed.reviewer' }]),
    'spec-review', 'spec-reviewer'), /Set the agent of spec-review to one whose name/);
  // READ holds each role whose agent a check reads, as the files that read it list it.
  const factory = (file) => require(path.join(MODULES,
    'software-factory/skills/running-a-software-workflow', file));
  for (const role of [...factory('lib/blocked-criterion.cjs').ROLES.map(([name]) => name),
    factory('types/spec.cjs').REVIEW_ROLE, factory('types/acceptance-lock.cjs').WRITER_ROLE]) {
    assert.ok(READ.has(`agents/${role}`), role);
  }
  assert.equal(of(rolesHome([{ role: 'planner', agent: 'p'.repeat(64) }])), 'p'.repeat(64));
  assert.equal(of(rolesHome([{ role: 'explorer', agent: 'code.explorer' }])), 'build-planner');
  assert.equal(of(rolesHome([{ role: 'reviewers', agent: 'Typed Reviewer', group: true }])),
    'build-planner');
  // The home is that of the plugin folder, as pluginHome reads it, in a session and in end
  // --offline alike. A QORY_HARNESS_HOME of another home changes nothing.
  const home = harnessHome();
  const plugin = path.join(home, 'modules', 'core');
  assert.equal(homeOf(plugin), home);
  assert.equal(withHome(DECOY_ROLES(), () => homeOf(plugin)), home);
  assert.equal(homeOf(null), null);
  assert.equal(withHome(home, () => homeOf(path.join(tmp, `no-home-${++folders}`))), null);
});

// composedHome composes a harness with qory, the binary that QORY names, as scripts/check.sh
// sets it, from a copy of this repository, and returns { root, source, checkout, home }.
// With harness false, the copy is the folder source beside the checkout, and the checkout
// extends its stack software. With harness true, the checkout is the copy, a harness
// repository, which extends the stack stack of itself. With outside true, the home is in
// <root>/homes, outside the checkout, so qory copies each module of the checkout into it, as
// it copies every module for a walled run or a hidden harness. under is a new folder that
// takes the home in place of <root>/homes.
function composedHome({ runtime = 'codex', harness = false, stack = 'core', outside = false,
  under = null }) {
  const { execFileSync } = require('node:child_process');
  const qory = process.env.QORY;
  assert.ok(qory, 'Set QORY to the qory binary, as scripts/check.sh does.');
  const root = path.join(tmp, `composed-${++folders}`);
  const checkout = path.join(root, 'checkout');
  const source = harness ? checkout : path.join(root, 'source');
  fs.mkdirSync(checkout, { recursive: true });
  for (const name of ['qory.yaml', 'modules', 'stacks']) {
    fs.cpSync(path.join(__dirname, '..', name), path.join(source, name), { recursive: true });
  }
  const config = path.join(checkout, 'qory.yaml');
  fs.writeFileSync(config, harness
    ? fs.readFileSync(config, 'utf8').replace('stack: core}', `stack: ${stack}}`)
    : `harness: {extends: {path: '${source}', stack: software}}\n`);
  const env = { ...process.env, HOME: root, XDG_CONFIG_HOME: root };
  for (const dir of new Set([source, checkout])) {
    execFileSync('git', ['init', '-q'], { cwd: dir, env });
  }
  const homes = under || (outside ? path.join(root, 'homes') : null);
  const args = ['harness', 'compose', '--runtime', runtime];
  if (homes) args.push('--home', homes);
  execFileSync(qory, args, { cwd: checkout, env, stdio: 'pipe' });
  if (!homes) return { root, source, checkout, home: path.join(checkout, '.qory', 'harness') };
  const [name] = fs.readdirSync(homes).filter((one) => /^checkout-[0-9a-f]+$/.test(one));
  return { root, source, checkout, home: path.join(homes, name) };
}

// The path of checks.cjs below a plugin folder, and of the script that a push check starts.
const CHECKS = path.join('skills', 'running-a-workflow', 'checks.cjs');
const PUSH = path.join('modules', 'software-factory', 'skills', 'running-a-software-workflow',
  'workflow-checks.cjs');

// homeFrom returns the home that pluginHome finds from script, the path that started it.
function homeFrom(script) {
  const { pluginFolder, pluginHome } = require(path.join(MODULES,
    'core/skills/running-a-workflow/lib/plugin.cjs'));
  return pluginHome(pluginFolder(script));
}

// Each runtime starts checks.cjs from its place in the checkout or the home. A push check
// starts from <home>/modules/software-factory, and the tool guard from <home>/modules/core,
// which are links to the module's source.
test('plugin: each start path of a composed harness finds its home', () => {
  const decoy = harnessHome();
  for (const [runtime, places] of [
    ['claude', ['.claude', '.qory/harness/claude/plugin']],
    ['codex', ['.agents', '.qory/harness/codex']],
    ['copilot', ['.agents', '.qory/harness/copilot/workspace/.github']],
    ['any', ['.agents']],
    ['gemini', ['.gemini', '.qory/harness/gemini']]]) {
    const { checkout, home } = composedHome({ runtime });
    for (const place of places) {
      const script = path.join(checkout, place, CHECKS);
      assert.ok(fs.existsSync(script), `${runtime}: ${place}`);
      assert.equal(homeFrom(script), home, `${runtime}: ${place}`);
      // A QORY_HARNESS_HOME of another home changes nothing.
      assert.equal(withHome(decoy, () => homeFrom(script)), home, `${runtime}: ${place}`);
    }
    assert.ok(fs.existsSync(path.join(home, PUSH)), runtime);
    assert.equal(homeFrom(path.join(home, PUSH)), home, runtime);
    assert.equal(homeFrom(path.join(home, 'modules', 'core', CHECKS)), home, runtime);
  }
});

// qory copies the modules into a home outside the checkout when they lie in the checkout, and
// every module for a walled run or a hidden harness: modules/core is then a folder.
test('plugin: a home with copies of the modules is found from each start path', () => {
  for (const stack of ['core', 'software']) {
    const { checkout, home } = composedHome({ harness: true, stack, outside: true });
    assert.ok(!fs.lstatSync(path.join(home, 'modules', 'core')).isSymbolicLink(), stack);
    assert.ok(!fs.existsSync(path.join(checkout, '.agents')), stack);
    const scripts = [path.join(home, 'codex', CHECKS), path.join(home, CHECKS),
      path.join(home, 'modules', 'core', CHECKS)];
    if (stack === 'software') scripts.push(path.join(home, PUSH));
    for (const script of scripts) {
      assert.ok(fs.existsSync(script), `${stack}: ${script}`);
      assert.equal(homeFrom(script), home, `${stack}: ${script}`);
    }
  }
});

// A copy of a skill in the plugin folder of a runtime has none of its module's files above it,
// as a linked skill has: qory puts those in <home>/modules/<name>. So a script that reads a file
// outside its skill folder finds it there. Each call runs from a plugin folder of copies, and
// gives what it gives from a plugin folder of links.
test('plugin: the checks and reports of a copied skill run as those of a linked one', () => {
  const { spawnSync } = require('node:child_process');
  const { loadRegistry } = require(path.join(MODULES,
    'core/skills/running-a-workflow/lib/registry.cjs'));
  const linked = composedHome({ runtime: 'claude', harness: true, stack: 'software' });
  const claude = composedHome({ runtime: 'claude', harness: true, stack: 'software',
    outside: true });
  const codex = composedHome({ runtime: 'codex', harness: true, stack: 'software',
    outside: true });
  const walled = walledCodexHome(codex.root, codex.home);
  fs.writeFileSync(path.join(walled, 'qory-harness-home'), `${codex.home}\n`);
  const source = path.join(linked.home, 'claude', 'plugin');
  const copies = [path.join(claude.home, 'claude', 'plugin'), path.join(codex.home, 'codex'),
    walled];
  const name = path.join('skills', 'running-a-software-workflow');
  assert.ok(fs.lstatSync(path.join(source, name)).isSymbolicLink());
  for (const copy of copies) {
    assert.ok(!fs.lstatSync(path.join(copy, name)).isSymbolicLink(), copy);
  }
  const work = path.join(linked.root, 'work');
  const reports = path.join(work, '.qory', 'artifacts', '.reports');
  fs.mkdirSync(reports, { recursive: true });
  const calls = [];
  for (const { type, main } of [...loadRegistry(source).types, { type: 'points',
    main: 'points.json' }]) {
    fs.writeFileSync(path.join(reports, '..', main), '{}\n');
    calls.push(['check', type, path.join('.qory', 'artifacts', main)]);
  }
  // The agent file of the first has the shape of its report, and that of the second names the
  // skill that has it.
  for (const agent of ['code-explorer', 'spec-reviewer']) {
    fs.writeFileSync(path.join(reports, `${agent}-1.md`), 'Point: acceptance-criteria.\n');
    calls.push(['report', agent, path.join('.qory', 'artifacts', '.reports', `${agent}-1.md`)]);
  }
  const results = (plugin) => calls.map((call) => {
    fs.rmSync(path.join(reports, 'results.json'), { force: true });
    const { status, stdout, stderr } = spawnSync(process.execPath,
      [path.join(plugin, CHECKS), ...call], { cwd: work, encoding: 'utf8', timeout: 20000,
        env: { PATH: process.env.PATH, HOME: linked.root } });
    return { call, status, out: `${stdout}${stderr}`.split(plugin).join('<plugin>') };
  });
  const wanted = results(source);
  for (const { call, out } of wanted) {
    assert.doesNotMatch(out, /^ +at |ENOENT|cannot be read/m, call.join(' '));
  }
  const { agentNames } = require(path.join(MODULES,
    'core/skills/running-a-workflow/lib/plugin.cjs'));
  for (const copy of copies) {
    assert.deepEqual(results(copy), wanted, copy);
    assert.deepEqual([...agentNames(copy)].sort(), [...agentNames(source)].sort(), copy);
  }
  // A module that ships the skill too, in place of software-factory's, has no process.yaml.
  fs.mkdirSync(path.join(claude.home, 'modules', 'a-module', name), { recursive: true });
  assert.deepEqual(results(copies[0]), wanted);
  // Without the file, the check stops with the fix and no stack, also the check at the end.
  composed.writeInputs(path.join(claude.home, 'inputs.json'), { qory: { run_id: 'run_1',
    harness_extensions: {} } });
  fs.rmSync(path.join(work, '.qory'), { recursive: true });
  fs.mkdirSync(reports, { recursive: true });
  fs.writeFileSync(path.join(reports, '..', 'feedback.json'), '{}\n');
  const file = path.join(claude.home, 'modules', 'software-factory', 'process.yaml');
  fs.rmSync(file);
  for (const [call, last] of [[calls.find(([, type]) => type === 'feedback'),
    'the check could not read its input.'], [['end', path.join('.qory', 'artifacts')],
    'the end could not read its input.']]) {
    const run = spawnSync(process.execPath, [path.join(copies[0], CHECKS), ...call], { cwd: work,
      encoding: 'utf8', timeout: 20000, env: { PATH: process.env.PATH, HOME: linked.root } });
    assert.equal(run.status, 3, `${run.stdout}${run.stderr}`);
    assert.equal(`${run.stdout}${run.stderr}`, 'Compose the harness with qory again: ' +
      `process.yaml cannot be read.\n  ${file} cannot be read.\nChecked nothing: ${last}\n`);
  }
  // end --offline counts the fault as a crash, with exit 4.
  const run = offlineRun();
  write(run.artifacts, 'feedback.json', {});
  const ended = call({ cwd: tmp, plugin: copies[0], env: { HOME: '/tmp' }, home: '/tmp' },
    run.args);
  assert.equal(ended.status, 4, ended.out + ended.err);
  assert.equal(ended.err.split('\n')[2], 'Error: Compose the harness with qory again: ' +
    'process.yaml cannot be read.');
  // A walled home lacks each skill that the stack leaves out: the push checks say so.
  const core = path.join(claude.home, 'modules', 'core');
  const checks = path.join(core, CHECKS);
  fs.rmSync(path.dirname(checks), { recursive: true });
  for (const [program, what, args] of [
    [path.join(core, 'scripts', 'push-check.cjs'), 'push check', ['push', 'questions', 'a.json']],
    [path.join(claude.home, PUSH), 'check', ['push', 'feedback', 'a.json']],
    [path.join(claude.home, PUSH), 'check', ['scope', '--plan']]]) {
    const ran = spawnSync(process.execPath, [program, ...args],
      { cwd: work, encoding: 'utf8', timeout: 20000 });
    assert.equal(ran.status, 3, args.join(' '));
    assert.match(ran.stderr, new RegExp("^Add running-a-workflow to the stack's core skills\\.\n" +
      `The ${what} runs [^\n]+, which does not exist\\.\n$`));
  }
});

// A session from <checkout>/.agents reads the agents of the home alone: no file of the checkout
// beside it adds a name of an agent or decides what a report must have.
test('plugin: no agent file of the checkout decides a check of a session from .agents', () => {
  const { agentNames } = require(path.join(MODULES,
    'core/skills/running-a-workflow/lib/plugin.cjs'));
  const { checkout, home } = composedHome({ runtime: 'codex', harness: true, stack: 'software' });
  const plugin = path.join(checkout, '.agents');
  for (const [folder, agent] of [['.claude', 'my-helper'], ['.agents', 'code-explorer']]) {
    fs.mkdirSync(path.join(checkout, folder, 'agents'), { recursive: true });
    fs.writeFileSync(path.join(checkout, folder, 'agents', `${agent}.md`),
      '## Expected output\n\n```text\n<fine>\n```\n');
  }
  assert.deepEqual([...agentNames(plugin)].sort(),
    [...agentNames(path.join(home, 'modules', 'core'))].sort());
});

// upsOf returns, for each path from __dirname, __filename or require in text, how many folders
// it goes up at most: each dirname( before it, and each .. part after it up to a semicolon.
// It skips the comment lines.
function upsOf(text) {
  const form = /((?:(?:path\.)?dirname\(\s*)*)(?:__dirname|__filename)\b([^;]{0,200})|require\(\s*(['"`][^'"`]*)/g;
  return [...text.replace(/^\s*\/\/.*$/gm, '').matchAll(form)].map(([, before = '', after, wanted]) =>
    before.split('dirname(').length - 1 +
    ((after || wanted || '').match(/(?<![.\w])\.\.(?![.\w])/g) || []).length);
}

// The files outside a skill folder that the scripts of the skill read. A new one needs a
// place that a copy of the skill has too, and a call in the test above.
test('plugin: a script of a skill reads only listed files outside its skill folder', () => {
  for (const form of ["path.join(__dirname, '..', '..', 'a')", "path.join(__dirname, '../..')",
    'path.dirname(path.dirname(__dirname))', "path.join(path.dirname(__dirname), '..')",
    "path.join(\n  __dirname,\n  '..',\n  '..')", "require('../../a.json')", 'require("../..")',
    '`${__dirname}/../../a`', "__dirname + '/../..'"]) {
    assert.deepEqual(upsOf(form), [2], form);
  }
  const found = [];
  for (const { name, folder } of moduleDirs(MODULES)) {
    const skills = path.join(folder, 'skills');
    if (!fs.existsSync(skills)) continue;
    for (const one of fs.readdirSync(skills, { recursive: true })) {
      if (!/\.(?:js|cjs|mjs)$/.test(one)) continue;
      const depth = one.split(path.sep).length - 2;
      const text = fs.readFileSync(path.join(skills, one), 'utf8');
      if (upsOf(text).some((up) => up > depth)) found.push(`${name}/${one}`);
    }
  }
  assert.deepEqual(found.sort(), [
    // The module software-factory, else the one in <home>/modules.
    'software-factory/running-a-software-workflow/lib/run-lists.cjs',
    'software-factory/running-a-software-workflow/lib/template.cjs',
  ]);
});

// A walk tries the start and up to 6 folders above it, from a plugin folder with no skill.
test('plugin: a walk tries the start and 6 folders above it', () => {
  const { pluginHome } = require(path.join(MODULES,
    'core/skills/running-a-workflow/lib/plugin.cjs'));
  const { home } = composedHome({ runtime: 'claude' });
  const deep = path.join(home, 'a', 'b', 'c', 'd', 'e', 'f', 'g');
  fs.mkdirSync(deep, { recursive: true });
  assert.equal(pluginHome(path.dirname(deep)), home);
  assert.equal(pluginHome(deep), null);
  // A folder whose modules is a link, or has no modules/core/qory-module.yaml, is no home, so
  // the walk goes on to the home above it.
  const linked = path.join(home, 'linked', 'claude', 'plugin');
  fs.mkdirSync(linked, { recursive: true });
  fs.symlinkSync(path.join(home, 'modules'), path.join(home, 'linked', 'modules'));
  assert.equal(pluginHome(linked), home);
  const bare = path.join(home, 'bare', 'claude', 'plugin');
  fs.mkdirSync(bare, { recursive: true });
  fs.mkdirSync(path.join(home, 'bare', 'modules', 'core'), { recursive: true });
  assert.equal(pluginHome(bare), home);
  fs.mkdirSync(path.join(home, 'bare', 'modules', 'core', 'qory-module.yaml'));
  assert.equal(pluginHome(bare), home);
});

// The harness repository, or a fork, as the checkout holds modules/core/qory-module.yaml: the
// walk from .agents stops at its .git and skips it for its qory.yaml. A checkout with the
// modules and no qory.yaml is no home either, for its .git, and the walk does not go on to
// the home above it.
test('plugin: a checkout with the modules of a harness is never the home', () => {
  const { spawnSync } = require('node:child_process');
  const { checkout, home } = composedHome({ harness: true });
  fs.mkdirSync(path.join(checkout, 'modules', 'decoy-module'));
  fs.writeFileSync(path.join(checkout, 'modules', 'decoy-module', 'surface-rules.json'),
    JSON.stringify(DECOY_RULES['decoy-module']));
  const script = path.join(checkout, '.agents', CHECKS);
  assert.equal(homeFrom(script), home);
  fs.writeFileSync(path.join(checkout, 'files.txt'), 'a.ts\n');
  const run = spawnSync(process.execPath, [script, 'surfaces', '--files', 'files.txt'],
    { cwd: checkout, env: { ...process.env, QORY_HARNESS_HOME: checkout }, encoding: 'utf8',
      timeout: 20000 });
  assert.equal(run.status, 0, `${run.stdout}${run.stderr}`);
  assert.match(run.stdout, /: no module has surface rules, so each file is unknown\.\n$/);
  // A checkout with the modules and no qory.yaml.
  const plain = composedHome({ runtime: 'codex' });
  fs.cpSync(path.join(plain.source, 'modules'), path.join(plain.checkout, 'modules'),
    { recursive: true });
  fs.renameSync(path.join(plain.checkout, 'qory.yaml'), path.join(plain.root, 'moved.yaml'));
  fs.cpSync(path.join(plain.source, 'modules'), path.join(plain.root, 'modules'),
    { recursive: true });
  assert.equal(homeFrom(path.join(plain.checkout, '.agents', CHECKS)), plain.home);
});

// A start through the link of modules/core may reach the module's source: with no .git, its
// qory.yaml keeps it from being the home, and so does the same file named harness.yaml.
test('plugin: a harness source with no .git is no home', () => {
  const { pluginHome } = require(path.join(MODULES,
    'core/skills/running-a-workflow/lib/plugin.cjs'));
  const { source, home } = composedHome({ runtime: 'codex' });
  fs.renameSync(path.join(source, '.git'), path.join(source, 'git-moved'));
  const real = fs.realpathSync(path.join(home, 'modules', 'core'));
  assert.equal(real, path.join(source, 'modules', 'core'));
  assert.equal(pluginHome(real), null);
  fs.renameSync(path.join(source, 'qory.yaml'), path.join(source, 'harness.yaml'));
  assert.equal(pluginHome(real), null);
});

// qory links modules/<module> of a home to the clone of a git source with no path, which has
// .git: the walk goes on past a link. A real folder with .git still ends the walk.
test('plugin: a module linked to a folder with .git finds its home', () => {
  const { pluginHome } = require(path.join(MODULES,
    'core/skills/running-a-workflow/lib/plugin.cjs'));
  const { root, source, home } = composedHome({ runtime: 'codex' });
  const clone = path.join(root, 'clone');
  fs.cpSync(path.join(source, 'modules', 'core'), clone, { recursive: true });
  fs.mkdirSync(path.join(clone, '.git'));
  const linked = path.join(home, 'modules', 'cloned');
  fs.symlinkSync(clone, linked);
  assert.equal(homeFrom(path.join(linked, CHECKS)), home);
  const real = path.join(home, 'modules', 'real');
  fs.cpSync(clone, real, { recursive: true });
  assert.ok(fs.statSync(path.join(real, '.git')).isDirectory());
  assert.equal(pluginHome(real), null);
});

// A home inside another home: the walk finds the inner one first.
test('plugin: a home inside a home finds the inner home', () => {
  const outer = composedHome({ harness: true, stack: 'software', outside: true });
  const inner = composedHome({ runtime: 'codex', under: path.join(outer.home, 'inner') });
  assert.ok(inner.home.startsWith(`${outer.home}${path.sep}`));
  for (const script of [path.join(inner.home, 'codex', CHECKS),
    path.join(inner.home, 'modules', 'core', CHECKS), path.join(inner.home, PUSH)]) {
    assert.equal(homeFrom(script), inner.home, script);
  }
});

// walledCodexHome copies the skills of home, a composed home, into <root>/codex-home, as qory
// copies the skills of a walled Codex run into its Codex home, out of the harness home, and
// returns the Codex home.
function walledCodexHome(root, home) {
  const codex = path.join(root, 'codex-home');
  fs.cpSync(path.join(home, 'codex', 'skills'), path.join(codex, 'skills'),
    { recursive: true, dereference: true });
  return codex;
}

// No home lies above the copied skills of a walled Codex run. qory writes qory-harness-home
// beside skills/ there, with the path of the home, and the checks read the home in it. Each
// verb that needs the home then works, and reads none from QORY_HARNESS_HOME.
test('plugin: the Codex home of a walled run finds the home in qory-harness-home', () => {
  const { spawnSync } = require('node:child_process');
  const { root, home } = composedHome({ harness: true, stack: 'software', outside: true });
  const codex = walledCodexHome(root, home);
  const script = path.join(codex, CHECKS);
  const decoy = harnessHome();
  fs.mkdirSync(path.join(decoy, 'modules', 'decoy-module'));
  fs.writeFileSync(path.join(decoy, 'modules', 'decoy-module', 'surface-rules.json'),
    JSON.stringify(DECOY_RULES['decoy-module']));
  fs.writeFileSync(path.join(root, 'files.txt'), 'a.ts\n');
  fs.mkdirSync(path.join(root, '.qory', 'artifacts'), { recursive: true });
  // The members of the group reviewers in roles.json of the home, in their order.
  const reviewers = JSON.parse(fs.readFileSync(path.join(home, 'roles.json'), 'utf8')).roles
    .filter((row) => row.role === 'agents/reviewers' && row.group === true)
    .map((row) => row.agent);
  assert.ok(reviewers.length > 0);
  const verbs = [['surfaces'], ['panel', '--names', reviewers.join(',')],
    ['notes', reviewers[0]]];
  const runVerb = ([verb, ...args]) => spawnSync(process.execPath,
    [script, verb, ...args, '--files', 'files.txt'], { cwd: root, encoding: 'utf8',
      timeout: 20000, env: { ...process.env, QORY_HARNESS_HOME: decoy } });
  const stop = (verb) => `Run ${verb} in a session that qory launched: this checks.cjs is in ` +
    'no harness home.';
  assert.equal(homeFrom(script), null);
  for (const verb of verbs) {
    const run = runVerb(verb);
    assert.notEqual(run.status, 0, `${verb[0]}: ${run.stdout}${run.stderr}`);
    assert.equal(`${run.stdout}${run.stderr}`.split('\n')[0], stop(verb[0]), verb[0]);
  }
  fs.writeFileSync(path.join(codex, 'qory-harness-home'), `${home}\n`);
  assert.equal(homeFrom(script), home);
  for (const verb of verbs) {
    const run = runVerb(verb);
    const out = `${run.stdout}${run.stderr}`;
    assert.equal(run.status, 0, `${verb[0]}: ${out}`);
    assert.doesNotMatch(out, /decoy/, verb[0]);
  }
  // A modules/core/qory-module.yaml beside skills/, which a session can write there, does
  // not make the Codex home the home.
  plantModule(codex);
  assert.equal(homeFrom(script), home);
  // A home above the Codex home that is not the home in the file gives no home.
  plantModule(root);
  assert.equal(homeFrom(script), null);
});

// A qory-harness-home that is there but wrong gives no home: the walk does not run in its
// place, so the module file that a session writes beside skills/ never becomes the home.
test('plugin: a wrong qory-harness-home gives no home', () => {
  const { root, home } = composedHome({ harness: true, stack: 'software', outside: true });
  const codex = walledCodexHome(root, home);
  const script = path.join(codex, CHECKS);
  const pointer = path.join(codex, 'qory-harness-home');
  plantModule(codex);
  assert.equal(homeFrom(script), codex);
  const file = path.join(root, 'pointer');
  fs.writeFileSync(file, `${home}\n`);
  const wrong = [
    ['a folder that is no home', `${root}\n`],
    ['a relative path', `${path.relative(codex, home)}\n`],
    ['two lines', `${home}\n${home}\n`],
    ['an empty file', ''],
    ['no line break', home],
    ['a carriage return', `${home}\r\n`],
    ['a NUL byte', `${home}\0\n`],
    ['more than 4097 bytes', `${home}${'/.'.repeat(2100)}\n`],
    ['a home that is a link', `${path.join(root, 'linked-home')}\n`],
  ];
  fs.symlinkSync(home, path.join(root, 'linked-home'));
  for (const [what, text] of wrong) {
    fs.writeFileSync(pointer, text);
    assert.equal(homeFrom(script), null, what);
  }
  fs.rmSync(pointer);
  fs.symlinkSync(file, pointer);
  assert.equal(homeFrom(script), null, 'a link');
  fs.rmSync(pointer);
  fs.symlinkSync(path.join(root, 'gone'), pointer);
  assert.equal(homeFrom(script), null, 'a link that leads nowhere');
  fs.rmSync(pointer);
  fs.mkdirSync(pointer);
  assert.equal(homeFrom(script), null, 'a folder');
  fs.rmdirSync(pointer);
  // The same home in 4097 bytes passes.
  const padded = `${home}${'/.'.repeat((4096 - home.length) >> 1)}`;
  fs.writeFileSync(pointer, `${padded}\n`);
  assert.ok(fs.statSync(pointer).size > 4000);
  assert.equal(homeFrom(script), padded);
  fs.writeFileSync(pointer, `${home}\n`);
  assert.equal(homeFrom(script), home);
  // A start through a link to the Codex home reads no qory-harness-home, as the walk reads
  // nothing in a link, and finds no home.
  fs.symlinkSync(codex, path.join(root, 'codex-link'));
  assert.equal(homeFrom(path.join(root, 'codex-link', CHECKS)), null);
});

// plantModule writes modules/core/qory-module.yaml in folder, as a session could.
function plantModule(folder) {
  fs.mkdirSync(path.join(folder, 'modules', 'core'), { recursive: true });
  fs.writeFileSync(path.join(folder, 'modules', 'core', 'qory-module.yaml'), 'name: core\n');
}

// The walk goes up the real path of the skill folder from .agents, .claude and .gemini, and
// skips a linked module: a module file or a qory-harness-home off that path changes nothing.
test('plugin: a module file or qory-harness-home off the walked path changes nothing', () => {
  const decoy = harnessHome();
  for (const [runtime, place] of [['codex', '.agents'], ['claude', '.claude'],
    ['gemini', '.gemini']]) {
    const { checkout, home } = composedHome({ runtime });
    const plugin = path.join(checkout, place);
    assert.ok(!fs.lstatSync(plugin).isSymbolicLink(), runtime);
    plantModule(plugin);
    for (const folder of [plugin, checkout, home]) {
      fs.writeFileSync(path.join(folder, 'qory-harness-home'), `${decoy}\n`);
    }
    assert.equal(homeFrom(path.join(plugin, CHECKS)), home, runtime);
  }
});

// The compose of qory stops with exit status 2 on a module that ships
// files/<runtime>/qory-harness-home, and the home keeps no such file. The checks are a second
// guard: the test then puts a link to the module's file in <home>/<runtime>, beside skills/,
// where a qory before b49421da linked it for Claude Code, Gemini CLI and OpenCode, and a check
// that starts there finds no home. The walk from .claude or .gemini of the checkout starts from
// the real path of the skills and reads no such file, and <home>/claude/plugin has none.
test('plugin: a qory-harness-home that a module ships stops the compose and the checks', () => {
  const { spawnSync } = require('node:child_process');
  const decoy = harnessHome();
  for (const [runtime, places] of [['claude', ['.claude', '.qory/harness/claude/plugin']],
    ['gemini', ['.gemini']], ['opencode', []]]) {
    const { root, source, checkout, home } = composedHome({ runtime });
    const folder = path.join(home, runtime);
    const pointer = path.join(folder, 'qory-harness-home');
    assert.ok(fs.lstatSync(path.join(folder, 'skills', 'running-a-workflow')).isDirectory(),
      runtime);
    assert.equal(homeFrom(path.join(folder, CHECKS)), home, runtime);
    const files = path.join(source, 'modules', 'core', 'files', runtime);
    fs.mkdirSync(files, { recursive: true });
    fs.writeFileSync(path.join(files, 'qory-harness-home'), `${decoy}\n`);
    const run = spawnSync(process.env.QORY, ['harness', 'compose', '--runtime', runtime],
      { cwd: checkout, env: { ...process.env, HOME: root, XDG_CONFIG_HOME: root },
        encoding: 'utf8' });
    assert.equal(run.status, 2, `${runtime}: ${run.stdout}${run.stderr}`);
    assert.equal(run.stderr.split('\n')[0],
      `✗ Remove \`files/${runtime}/qory-harness-home\` from module core.`, runtime);
    assert.equal(fs.lstatSync(pointer, { throwIfNoEntry: false }), undefined, runtime);
    assert.equal(homeFrom(path.join(folder, CHECKS)), home, runtime);
    fs.symlinkSync(path.join(files, 'qory-harness-home'), pointer);
    assert.equal(homeFrom(path.join(folder, CHECKS)), null, runtime);
    for (const place of places) {
      assert.equal(homeFrom(path.join(checkout, place, CHECKS)), home, `${runtime}: ${place}`);
    }
  }
});

// AGENT_FILES of step-files.cjs copies where qory writes the agent files of each runtime. The
// test composes the software stack with qory for each runtime of qory's source at QORY_SOURCE,
// a folder of internal/render, so a folder or a file end that qory moves fails here.
test('step files: AGENT_FILES lists where qory writes the agents of each runtime', () => {
  const render = path.join(process.env.QORY_SOURCE || '', 'internal', 'render');
  if (!process.env.QORY_SOURCE || !fs.existsSync(render)) {
    throw new Error('Set QORY_SOURCE to a folder with the source of qory.\n' +
      'The test reads the runtimes in internal/render of QORY_SOURCE, which is ' +
      `${process.env.QORY_SOURCE || 'not set'}.`);
  }
  const { AGENT_FILES } = require(path.join(MODULES, 'software-factory', 'skills',
    'running-a-software-workflow', 'lib', 'step-files.cjs'));
  const runtimes = fs.readdirSync(render, { withFileTypes: true })
    .filter((one) => one.isDirectory()).map((one) => one.name).sort();
  const rows = new Map(AGENT_FILES.map((row) => [row.folder.split('/')[0], row]));
  assert.deepEqual([...rows.keys()].filter((name) => !runtimes.includes(name)), [],
    'AGENT_FILES has a row for a runtime that qory does not render');
  for (const runtime of runtimes) {
    const { checkout, home } = composedHome({ runtime });
    const row = rows.get(runtime);
    if (!row) {
      assert.equal(fs.existsSync(path.join(home, runtime, 'agents')), false,
        `${runtime} has an agents folder, and AGENT_FILES has no row for it`);
      continue;
    }
    const file = path.join(home, row.folder, `software-developer${row.end}`);
    assert.ok(fs.statSync(file, { throwIfNoEntry: false })?.isFile(), `${runtime}: no ${file}`);
    assert.equal(fs.existsSync(path.join(checkout, '.agents', 'skills')), row.shared,
      `${runtime}: shared is ${row.shared}`);
  }
});

// A push check and the tool guard start from a folder of <home>/modules. The walk reads
// nothing in a link to the source of a module, its qory-harness-home included. In a copy of
// the module, a qory-harness-home makes the module's folder no home, and the home above must
// be the one in the file: a module that ships the file with another home stops the checks and
// does not choose their home.
test('plugin: a qory-harness-home of a module folder must name the home above it', () => {
  const decoy = harnessHome();
  const linked = composedHome({ runtime: 'codex' });
  const source = fs.realpathSync(path.join(linked.home, 'modules', 'software-factory'));
  assert.notEqual(source, path.join(linked.home, 'modules', 'software-factory'));
  plantModule(source);
  fs.writeFileSync(path.join(source, 'qory-harness-home'), `${decoy}\n`);
  assert.equal(homeFrom(path.join(linked.home, PUSH)), linked.home);
  const { home } = composedHome({ harness: true, stack: 'software', outside: true });
  const copy = path.join(home, 'modules', 'software-factory');
  assert.ok(!fs.lstatSync(copy).isSymbolicLink());
  assert.equal(homeFrom(path.join(home, PUSH)), home);
  fs.writeFileSync(path.join(copy, 'qory-harness-home'), `${decoy}\n`);
  assert.equal(homeFrom(path.join(home, PUSH)), null);
  fs.writeFileSync(path.join(copy, 'qory-harness-home'), `${home}\n`);
  plantModule(copy);
  assert.equal(homeFrom(path.join(home, PUSH)), home);
});

// The walk has no second start: a skill link to a folder in no home gives no home, also from
// a plugin folder of the home.
test('plugin: a skill link to a folder in no home gives no home', () => {
  const { root, checkout, home } = composedHome({ runtime: 'codex' });
  const elsewhere = skillLinks(fs.realpathSync(path.join(home, 'skills', 'running-a-workflow')),
    path.join(root, 'elsewhere', 'skills', 'running-a-workflow'));
  for (const plugin of [path.join(checkout, '.agents'), path.join(home, 'codex')]) {
    const skill = path.join(plugin, 'skills', 'running-a-workflow');
    assert.equal(homeFrom(path.join(plugin, CHECKS)), home, plugin);
    fs.renameSync(skill, path.join(root, `moved-${++folders}`));
    fs.symlinkSync(elsewhere, skill);
    assert.equal(homeFrom(path.join(plugin, CHECKS)), null, plugin);
  }
});

// A session can replace a skill link of the checkout with a folder, or with a link into
// another home, and the walk then reads the folder that it chose. The checks that a session
// starts are no boundary against it: this test pins what the walk returns.
test('plugin: a skill link that a session replaces leads the walk to its folder', () => {
  const { root, checkout } = composedHome({ runtime: 'codex' });
  const other = composedHome({ runtime: 'codex' });
  const plugin = path.join(checkout, '.agents');
  const skill = path.join(plugin, 'skills', 'running-a-workflow');
  const real = fs.realpathSync(skill);
  fs.renameSync(skill, path.join(root, 'moved-skill'));
  fs.symlinkSync(path.join(other.home, 'skills', 'running-a-workflow'), skill);
  assert.equal(homeFrom(path.join(plugin, CHECKS)), other.home);
  fs.renameSync(skill, path.join(root, 'moved-link'));
  fs.cpSync(real, skill, { recursive: true, dereference: true });
  assert.equal(homeFrom(path.join(plugin, CHECKS)), null);
  plantModule(plugin);
  assert.equal(homeFrom(path.join(plugin, CHECKS)), plugin);
});

// A runtime of .agents/skills starts checks.cjs through the link of the skill: the script
// finds the home through that link, as a process with a QORY_HARNESS_HOME of another home.
test('plugin: checks.cjs started from .agents/skills reads the home of the link', () => {
  const { spawnSync } = require('node:child_process');
  const decoy = surfaceSetup({ files: ['a.ts'], rules: DECOY_RULES });
  for (const runtime of ['codex', 'copilot', 'any']) {
    const { checkout } = composedHome({ runtime });
    fs.writeFileSync(path.join(checkout, 'files.txt'), 'a.ts\n');
    const run = spawnSync(process.execPath, [path.join(checkout, '.agents', CHECKS), 'surfaces',
      '--files', 'files.txt'], { cwd: checkout, encoding: 'utf8', timeout: 20000,
      env: { ...process.env, QORY_HARNESS_HOME: decoy.home } });
    assert.equal(run.status, 0, `${runtime}: ${run.stdout}${run.stderr}`);
    assert.match(run.stdout, /: no module has surface rules, so each file is unknown\.\n$/,
      runtime);
  }
});

// A stack or a checkout may bind planner or check-writer to another agent: the line of that
// agent counts, and the line of the factory's agent no longer does.
test('blocked-criterion: the Blocked: line of the agent bound to the role counts', () => {
  for (const [role, agent, factory] of [['planner', 'typed-planner', 'build-planner'],
    ['check-writer', 'typed-check-writer', 'acceptance-check-writer']]) {
    const home = boundHome([{ role, agent }]);
    // The end check reads the home of its plugin folder, and no QORY_HARNESS_HOME.
    const ended = (report) => {
      const root = blockedRun({ report, points: null });
      started(root, {});
      return endFrom(root, home);
    };
    const result = ended(`${agent}-1.md`);
    assert.equal(result.status, 1, result.out);
    assert.ok(result.lines.includes(`  ${agent}-1.md has a Blocked: line for it, and the ` +
      'session has no points.json.'), result.out);
    const other = ended(`${factory}-1.md`);
    assert.ok(!other.lines.includes('Add an answer point for ac-3.'), other.out);
  }
});

test('questions: an about names an output that the run can read, and a criterion it has', () => {
  const add = (about) => questionsAfter((byId, data) => { data.questions.push(q7({ about })); });
  const criteria = { type: 'acceptance-criteria', name: 'main' };
  passes(add(criteria));
  passes(add({ ...criteria, item: 'ac-3' }));
  exactly(add({ type: 'mockup', name: 'main' }), 'Set about of q7 to an output that the run ' +
    'can read, or to the work item.\n  The run can read no mockup main.');
  exactly(add({ ...criteria, item: 'ac-9' }), 'Set about.item of q7 to an entry that ' +
    'acceptance-criteria main has.\n  It has no ac-9.');
  exactly(add({ ...criteria, item: 'screen-2' }), 'Write about.item of q7 as an id of ' +
    'acceptance-criteria, such as ac-3.\n  It is "screen-2".');
  // A check reads the criteria of the draft at the top of the artifact folder.
  const root = fixture(editCriteria((data) => {
    data.criteria.push(row('ac-5', 'The reply states the hours.'));
  }));
  const data = JSON.parse(fs.readFileSync(path.join(root, 'questions.json'), 'utf8'));
  data.questions.push(q7({ about: { ...criteria, item: 'ac-5' } }));
  write(root, 'questions.json', data);
  passes(check(root, 'questions', path.join(root, 'questions.json')));
  data.questions.at(-1).about.item = 'ac-6';
  write(root, 'questions.json', data);
  fails(check(root, 'questions', path.join(root, 'questions.json')),
    /^Set about\.item of q7 to an entry that acceptance-criteria main has\. It has no ac-6\.$/);
  // A draft of the criteria that is not JSON, or has no criteria, has no ids to compare.
  for (const broken of ['{"criteria": ', '[]', '{"summary": "x"}']) {
    fs.writeFileSync(path.join(root, 'acceptance-criteria.json'), broken);
    passes(check(root, 'questions', path.join(root, 'questions.json')));
  }
  // A check passes a mockup that only a draft in mockup-draft/ has, with a screen as its item:
  // no module checks the type mockup, so the check cannot find its draft, and the push of the
  // questions, which reads index.json, refuses the mockup when index.json does not list it.
  fs.mkdirSync(path.join(root, 'mockup-draft'));
  write(root, 'mockup-draft/screens.json', { screens: [] });
  data.questions.at(-1).about = { type: 'mockup', name: 'main', item: 'screen-2' };
  write(root, 'questions.json', data);
  passes(check(root, 'questions', path.join(root, 'questions.json')));
  // An item of a type with no reader of its ids is 1 to 32 characters on one line.
  for (const [item, shown] of [['s'.repeat(33), `"${'s'.repeat(33)}"`], ['', '""'],
    ['screen\n2', '"screen 2"'], [2, '2']]) {
    data.questions.at(-1).about = { type: 'mockup', name: 'main', item };
    write(root, 'questions.json', data);
    const fix = 'Write about\\.item of q7 as 1 to 32 characters on one line\\.';
    fails(check(root, 'questions', path.join(root, 'questions.json')),
      new RegExp(`^${fix} It is ${shown}\\.$`));
  }
  data.questions.at(-1).about = { type: 'mockup', name: 'main', item: 's'.repeat(32) };
  write(root, 'questions.json', data);
  passes(check(root, 'questions', path.join(root, 'questions.json')));
  // A check still refuses a type that a module checks, such as the spec, with no draft.
  fs.rmSync(path.join(root, 'spec.md'));
  data.questions.at(-1).about = { type: 'spec', name: 'other' };
  write(root, 'questions.json', data);
  fails(check(root, 'questions', path.join(root, 'questions.json')),
    /^Set about of q7 to an output that the run can read, or to the work item\. The run can /);
});

test('questions: an option with a proposal needs an output as about, with or without an item', () => {
  const add = (about) => questionsAfter((byId, data) => {
    data.questions.push(q7({ about, options: [
      { title: 'The reply', explanation: 'Only the reply lists them.',
        proposal: 'The reply states the hours.' },
      { title: 'The help page', explanation: 'The reply links to the help page.' },
    ] }));
  });
  const criteria = { type: 'acceptance-criteria', name: 'main' };
  // With an item, the proposal is the new wording of that entry, which exists.
  passes(add({ ...criteria, item: 'ac-3' }));
  exactly(add({ ...criteria, item: 'ac-9' }), 'Set about.item of q7 to an entry that ' +
    'acceptance-criteria main has.\n  It has no ac-9.');
  // With no item, the proposal is the wording of a new entry; the title is not read.
  passes(add(criteria));
  exactly(add({ work_item: true }), 'Give about of q7 an output: an option of it has a ' +
    'proposal.\n  About is the work item.');
});

test('questions: an item of the criteria is one of the name that about is set to', () => {
  const root = fixture();
  const questions = path.join(root, 'questions.json');
  const original = fs.readFileSync(questions, 'utf8');
  const ask = (about) => {
    const data = JSON.parse(original);
    data.questions.push(q7({ about }));
    write(root, 'questions.json', data);
    return check(root, 'questions', questions);
  };
  const stored = fs.readFileSync(path.join(root, CRITERIA), 'utf8');
  const withSix = criteriaText({ ...JSON.parse(stored), criteria: [...JSON.parse(stored).criteria,
    row('ac-6', 'The reply states the hours.')] });
  // A link at the top of the artifact folder is no draft: the check reads the stored version,
  // which has no ac-6, as a check of the criteria refuses the link.
  const elsewhere = path.join(tmp, `criteria-${Date.now()}.json`);
  fs.writeFileSync(elsewhere, withSix);
  fs.rmSync(path.join(root, CRITERIA));
  fs.symlinkSync(elsewhere, path.join(root, CRITERIA));
  const main = { type: 'acceptance-criteria', name: 'main' };
  exactly(ask({ ...main, item: 'ac-6' }), 'Set about.item of q7 to an entry that ' +
    'acceptance-criteria main has.\n  It has no ac-6.');
  // A draft that is a file is read: it has ac-6.
  fs.rmSync(path.join(root, CRITERIA));
  fs.writeFileSync(path.join(root, CRITERIA), withSix);
  passes(ask({ ...main, item: 'ac-6' }));
  // Another name reads its newest version, not the draft of main.
  const second = path.join(root, 'acceptance-criteria', 'second', 'v1');
  fs.mkdirSync(second, { recursive: true });
  fs.writeFileSync(path.join(second, CRITERIA), criteriaText({ summary: 'One criterion.',
    criteria: [row('ac-1', 'The reply lists the hours.')] }));
  passes(ask({ type: 'acceptance-criteria', name: 'second', item: 'ac-1' }));
  exactly(ask({ type: 'acceptance-criteria', name: 'second', item: 'ac-6' }), 'Set about.item ' +
    'of q7 to an entry that acceptance-criteria second has.\n  It has no ac-6.');
});

test('questions: a kept question whose about is unchanged is not checked again', () => {
  // Version 2 has q2 about a mockup that the run cannot read, as an earlier run left it.
  const mockup = (byId) => { byId('q2').about = { type: 'mockup', name: 'main' }; };
  passes(questionsAfter(() => {}, mockup));
  exactly(questionsAfter((byId) => { byId('q2').about = { type: 'mockup', name: 'other' }; },
    mockup), 'Set about of q2 to an output that the run can read, or to the work item.\n' +
    '  The run can read no mockup other.');
});

test('questions: no question that exists becomes decided, or gets, changes or loses a decision', () => {
  fails(questionsAfter((byId) => {
    Object.assign(byId('q4'), { state: 'decided', decision: { ...DECISION, option: byId('q4').options[0].title } });
    byId('q4').options.forEach((option) => { delete option.recommended; });
  }), /^Keep the state of q4, and decide in a new question\. questions version 1 has the state "open" for q4, and a question that exists never becomes decided\.$/);
  fails(questionsAfter((byId) => { byId('q4').decision = DECISION; }),
    /^Keep the decision of q4 as questions version 1 has it\. questions version 1 has no decision of q4\.$/);
  fails(questionsAfter((byId) => { byId('q6').decision.reason = 'Another reason.'; }),
    /^Keep the decision of q6 as questions version 1 has it\. The decision of q6 changed\.$/);
  fails(questionsAfter((byId) => { Object.assign(byId('q6'), { state: 'withdrawn' }); delete byId('q6').decision; }),
    /^Keep the decision of q6 as questions version 1 has it\. The decision of q6 is missing\.$/);
  passes(questionsAfter((byId) => { byId('q6').state = 'withdrawn'; }));
  // Numbers compare by value: a decision.run of 3.0 is the stored run 3.
  passes(questionsAfter((byId, data) => JSON.stringify(data).replace('"run":3,"at":"2026-10-18T09:35:00Z"}}',
    '"run":3.0,"at":"2026-10-18T09:35:00Z"}}')));
});

test('questions: a question with a decision keeps its question and options in every state', () => {
  for (const state of ['decided', 'withdrawn']) {
    fails(questionsAfter((byId) => { Object.assign(byId('q6'), { state, question: 'Where are the hours kept now?' }); }),
      /^Keep the question of q6 as questions version 1 has it\. A question with a decision keeps its question and options, and q6 has a decision\.$/);
    fails(questionsAfter((byId) => { byId('q6').state = state; byId('q6').options[1].explanation = 'Another.'; }),
      /^Keep the options of q6 as questions version 1 has it/);
  }
  // A member answered the decided q6 in version 2: answered, and after a reopen, it keeps
  // its options.
  const answer = { option: "In the reply's text", by: { name: 'Sam Example' }, at: '2026-10-18T11:00:00Z' };
  const stored = (byId) => Object.assign(byId('q6'), { state: 'answered', answer });
  fails(questionsAfter((byId) => { byId('q6').options[1].explanation = 'Another.'; }, stored),
    /^Keep the options of q6 as questions version 2 has it/);
  fails(questionsAfter((byId) => {
    const q6 = byId('q6');
    delete q6.answer;
    Object.assign(q6, { state: 'open', history: [{ ...answer, reopened: { run: 4, at: '2026-10-19T09:00:00Z' } }] });
    q6.options[1].explanation = 'Another.';
  }, stored), /^Keep the options of q6 as questions version 2 has it/);
  // A question with no decision may change its options while it is open.
  passes(questionsAfter((byId) => { byId('q4').options[1].explanation = 'Another explanation.'; }));
});

test('questions: a question that stays answered or decided keeps its context, and none is reopened', () => {
  fails(questionsAfter((byId) => { byId('q6').context = 'More context.'; }),
    /^Keep the context of q6 as questions version 1 has it\. A question that stays decided keeps its context, and q6 stays decided\.$/);
  fails(questionsAfter((byId) => { byId('q1').context = 'More context.'; }),
    /^Keep the context of q1 as questions version 1 has it\. A question that stays answered keeps its context, and q1 stays answered\.$/);
  // Withdrawn, a decided question may change its context.
  passes(questionsAfter((byId) => { Object.assign(byId('q6'), { state: 'withdrawn', context: 'Settled by a note.' }); }));
  // A member answered the decided q6 in version 2. A reopen, in the old form, is refused: what a
  // person answered is never asked again (1220.1).
  const answer = { option: "In the reply's text", by: { name: 'Sam Example' }, at: '2026-10-18T11:00:00Z' };
  const stored = (byId) => Object.assign(byId('q6'), { state: 'answered', answer });
  const reopened = questionsAfter((byId) => {
    const q6 = byId('q6');
    delete q6.answer;
    Object.assign(q6, {
      state: 'open',
      history: [{ ...answer, reopened: { run: 4, at: '2026-10-19T09:00:00Z' } }],
      context: 'A note of 2026-10-19 asks for one shared setting.',
    });
  }, stored);
  fails(reopened, /^Keep q6 answered, with its answer, as questions version 2 has it\. A question that a person answered is never asked again: ask a new question that follows it\.$/);
  fails(reopened, /^Keep the history of q6 as questions version 2 has it\. The history of q6 changed\.$/);
  // A changed answer is refused too.
  fails(questionsAfter((byId) => { byId('q6').answer = { ...answer, option: 'In a file' }; }, stored),
    /^Keep the answer of q6 as questions version 2 has it: only a member answers\./);
  fails(questionsAfter((byId) => { byId('q6').context = 'More context.'; }, stored),
    /^Keep the context of q6 as questions version 2 has it\. A question that stays answered/);
});

// q7Of returns the question q7 of data.
const q7Of = (data) => data.questions.find((question) => question.id === 'q7');

test('questions: each question has at most 4 options', () => {
  const five = (question) => question.options.push(...['C', 'D', 'E'].map((title) => (
    { title, explanation: `Option ${title}.` })));
  exactly(questionsAfter((byId, data) => { data.questions.push(q7()); five(q7Of(data)); }),
    'Cut the options of q7 to 4.\n  q7 has 5.');
  exactly(questionsAfter((byId) => { five(byId('q4')); }), 'Cut the options of q4 to 4.\n  q4 has 5.');
  passes(questionsAfter((byId) => { byId('q4').options.push({ title: 'C', explanation: 'C.' }); }));
});

test('questions: the newest questions keep their order, and none is removed', () => {
  exactly(questionsAfter((byId, data) => { data.questions.splice(1, 1); }),
    'Put q2 back in questions.json: withdraw a question, never remove it.\n  questions version 1 ' +
    'has q2, and questions.json does not.');
  exactly(questionsAfter((byId, data) => { data.questions.splice(3, 2, byId('q5'), byId('q4')); }),
    'Keep the questions of questions version 1 in their order in questions.json.\n  q4 comes ' +
    'before q5 in questions version 1, and after it in questions.json.');
  passes(questionsAfter((byId, data) => { data.questions.push(q7()); }));
  // A new question comes after the questions that exist.
  exactly(questionsAfter((byId, data) => { data.questions.unshift(q7()); }),
    'Put q7 at the end of questions.json, after the questions that exist.\n  q7 stands before ' +
    'q6, which questions version 1 has.');
  exactly(questionsAfter((byId, data) => { data.questions.splice(5, 0, q7(), q7({ id: 'q8' })); }),
    'Put q7 at the end of questions.json, after the questions that exist.\n  q7 stands before ' +
    'q6, which questions version 1 has.\nPut q8 at the end of questions.json, after the ' +
    'questions that exist.\n  q8 stands before q6, which questions version 1 has.');
});

test('questions: no answer is added or changed, and a reopen is refused', () => {
  const answer = { option: 'The reply', by: { name: 'Sam Example' }, at: '2026-10-19T08:00:00Z' };
  exactly(questionsAfter((byId) => { byId('q4').answer = { ...answer, option: byId('q4').options[0].title }; }),
    'Remove the answer from q4: only a member answers.\n  questions version 1 has no answer of q4.');
  exactly(questionsAfter((byId) => { byId('q1').answer.note = 'Also the help page.'; }),
    'Keep the answer of q1 as questions version 1 has it: only a member answers.\n  The answer ' +
    'of q1 changed.');
  exactly(questionsAfter((byId, data) => { data.questions.push(q7({ answer })); }),
    'Remove the answer from the new q7: only a member answers.\n  q7 has an answer.');
  exactly(questionsAfter((byId) => { byId('q3').history = []; }),
    'Keep the history of q3 as questions version 1 has it.\n  The history of q3 changed.');
  // A reopen moved the answer of q1, unchanged, to the end of its history. It is refused: what
  // a person answered is never asked again (1220.1), so the answer and the history stay.
  const refused = 'Keep q1 answered, with its answer, as questions version 1 has it.\n  A ' +
    'question that a person answered is never asked again: ask a new question that follows it.';
  const history = 'Keep the history of q1 as questions version 1 has it.\n  The history of q1 ' +
    'changed.';
  const reopen = (change) => questionsAfter((byId) => {
    const q1 = byId('q1');
    const entry = { ...q1.answer, reopened: { run: 4, at: '2026-10-19T09:00:00Z' } };
    delete q1.answer;
    Object.assign(q1, { state: 'open', history: [entry] });
    if (change) change(q1, entry);
  });
  exactly(reopen(), `${refused}\n${history}`);
  // The answer removed with no entry in history is refused too.
  exactly(reopen((q1) => { delete q1.history; }), refused);
});

test('questions: one recommended option at most, in new or changed options', () => {
  const marked = (first, second) => q7({ options: [
    { title: 'The reply', explanation: 'Only the reply lists them.', ...first },
    { title: 'The help page', explanation: 'The reply links to it.', ...second }] });
  const add = (question) => questionsAfter((byId, data) => { data.questions.push(question); });
  exactly(add(marked({ recommended: true }, { recommended: true })),
    'Keep recommended on one option of q7 at most.\n  Options 1, 2 of q7 are marked.');
  passes(add(marked({ recommended: true }, {})));
  passes(add(marked({}, {})));
});

// checkQuestions runs the check of data as questions.json at the top of root, as a session
// does. With show, the check runs inside the wall of a run, and `qory work-item show` prints
// show, or exits 1 when show is null; started lists each call of qory.
function checkQuestions(root, data, show) {
  write(root, 'questions.json', data);
  const started = [];
  const spawn = (program, args) => {
    started.push(args.join(' '));
    return show === null ? { status: 1, stdout: '', stderr: 'No run.\n' }
      : { status: 0, stdout: JSON.stringify(show), stderr: '' };
  };
  const result = call({ cwd: tmp, artifacts: [root], spawn, walled: () => show !== undefined },
    ['check', 'questions', path.join(root, 'questions.json')]);
  return { ...result, started };
}

test('questions: in a run, a new question has the run\'s number, and a reopen is refused', () => {
  const root = fixture();
  const data = JSON.parse(fs.readFileSync(path.join(root, 'questions.json'), 'utf8'));
  const run = (number) => ({ run: { id: 'run_a', number } });
  // With no new question, the check reads no work item.
  const same = checkQuestions(root, data, run(5));
  passes(same);
  assert.deepEqual(same.started, []);
  const asked = checkQuestions(root, { questions: [...data.questions, q7()] }, run(4));
  passes(asked);
  assert.deepEqual(asked.started, ['work-item show']);
  exactly(checkQuestions(root, { questions: [...data.questions, q7()] }, run(5)),
    'Set asked.run of the new q7 to the run\'s number, 5.\n  The asked.run of q7 is 4.');
  exactly(checkQuestions(root, { questions: [...data.questions,
    q7({ state: 'decided', decision: DECISION })] }, run(5)),
  'Set asked.run of the new q7 to the run\'s number, 5.\n  The asked.run of q7 is 4.\n' +
    'Set decision.run of the new q7 to the run\'s number, 5.\n  The decision.run of q7 is 4.');
  // A reopen of q1 is refused whatever its reopened.run, and the check reads no run number
  // for it.
  const reopened = JSON.parse(JSON.stringify(data));
  const q1 = reopened.questions[0];
  q1.history = [{ ...q1.answer, reopened: { run: 4, at: '2026-10-19T09:00:00Z' } }];
  delete q1.answer;
  q1.state = 'open';
  for (const number of [4, 5]) {
    const refused = checkQuestions(root, reopened, run(number));
    fails(refused, /^Keep q1 answered, with its answer, as questions version 1 has it\./);
    assert.deepEqual(refused.started, []);
  }
  // No work item, no number or a number of 0, and a check outside a run: no check of the number.
  for (const show of [null, { run: { id: 'run_a' } }, run(0), undefined]) {
    passes(checkQuestions(root, { questions: [...data.questions, q7()] }, show));
  }
  // A push gets no run number from the check: qory checks it.
  passes(questionsAfter((byId, all) => {
    all.questions.push(q7({ asked: { run: 9, at: '2026-10-19T09:00:00Z' } }));
  }));
});

test('questions: end --offline and a push read no run number', () => {
  const { runNumber } = require(path.join(MODULES, 'core/skills/running-a-workflow/lib/context.cjs'));
  const started = [];
  const spawn = (program, args) => {
    started.push(args.join(' '));
    return { status: 0, stdout: JSON.stringify({ run: { id: 'run_a', number: 5 } }), stderr: '' };
  };
  const context = { mode: 'check', offline: false, walled: () => true, spawn, env: {},
    plugin: null, workingFolder: null };
  assert.equal(runNumber(context), 5);
  assert.equal(runNumber({ ...context, offline: true }), null);
  assert.equal(runNumber({ ...context, mode: 'push' }), null);
  assert.equal(runNumber({ ...context, walled: () => false }), null);
  assert.deepEqual(started, ['work-item show']);
});

test('questions: a new question has its limits of characters', () => {
  const root = fixture();
  const data = JSON.parse(fs.readFileSync(path.join(root, 'questions.json'), 'utf8'));
  version(root, 'questions', 2, 'questions.json', { questions: data.questions.slice(0, 2) });
  data.questions[2].context = 'x'.repeat(20001);
  data.questions[3].question = 'a'.repeat(501);
  data.questions[3].options[0].title = 't'.repeat(201);
  data.questions[3].options[1].explanation = '';
  write(root, 'questions.json', data);
  assert.deepEqual(push(root, 'questions').lines.slice(0, -1), [
    'Write the context of q3 as text of 1 to 20000 characters.',
    '  The context of q3 has 20001 characters.',
    'Write the question of q4 as text of 1 to 500 characters.',
    '  The question of q4 has 501 characters.',
    'Write the title of option 1 of q4 as text of 1 to 200 characters.',
    '  The title of option 1 of q4 has 201 characters.',
    'Write the explanation of option 2 of q4 as text of 1 to 2000 characters.',
    '  The explanation of option 2 of q4 has 0 characters.',
  ]);
  // The stored questions keep their text: the limits apply only to new questions.
  data.questions[0].question = 'a'.repeat(501);
  version(root, 'questions', 3, 'questions.json', { questions: data.questions.slice(0, 1) });
  write(root, 'questions.json', { questions: data.questions.slice(0, 1) });
  passes(push(root, 'questions'));
});

// ---- Links and paths ----------------------------------------------------------------------

test('a link title in single quotes or parentheses is no part of the address', () => {
  for (const title of ["'Work item'", '(Work item)', '"Work item"']) {
    passes(push(fixture(['spec.md', 'https://control.example.com/work-items/wi_3h8r5t2w9y6u4p1k', `https://control.example.com/work-items/wi_3h8r5t2w9y6u4p1k ${title}`]), 'spec'));
    fails(push(fixture(['spec.md', '- Mockup screen:', `![Reply](reply.svg ${title})\n\n- Mockup screen:`]), 'spec'),
      /^Remove `!\[` and `<img` from spec\.md, also inside code\. /);
  }
});

test('machine paths: only the folders of the run, and no app route', () => {
  // The home folder of the user that runs the script is /home/sam here.
  const at = (text) => push(fixture(['decision-record.md', 'The ticket has no target.', text]), 'decision-record',
    undefined, { home: '/home/sam' });
  for (const bad of ['/tmp/qory-artifacts/in/inputs.json', '/tmp/qory-artifacts', '/qory/bin/qory',
    '/workspace/src/cart.ts', '.qory/artifacts/spec.md', 'web/.qory/artifacts', '~/notes.md',
    '/Users/sam/work/a.ts', '/home/agent/.claude/settings.json', '/home/sam/work/a.ts',
    '/var/folders/x1/T/a.json', '/private/var/folders/x1/T/a.json']) {
    fails(at(`See ${bad} first.`), /^Remove the path of the machine the run is on/);
  }
  for (const route of ['/home/orders', '/home/orders/12', '/home/samuel/12', '/run/12', '/lib/a', '/dev/tools',
    '/tmp/other', '/var/log/app.log', '/workspace', '`/home/orders/12`', '`/run/12`']) {
    passes(at(`See ${route} first.`));
  }
  fails(at('See `/workspace/src/cart.ts` first.'),
    /^Remove the path of the machine the run is on from decision-record\.md\. The path is "\/workspace\/src\/cart.ts"/);
  passes(at('The page `GET /workspace/src/12` lists them.'));
  passes(at('The page [Orders](https://shop.example.com/workspace/src/12) has the route `/workspace/src/12`.'));
});

test('machine paths: another home folder is no machine path, and no home folder adds none', () => {
  const at = (text, home) => push(fixture(['decision-record.md', 'The ticket has no target.', text]),
    'decision-record', undefined, { home });
  passes(at('See /home/sam/work/a.ts first.', '/Users/sam'));
  fails(at('See /home/sam/work/a.ts first.', '/home/sam/'), /^Remove the path of the machine the run is on/);
  passes(at('See /home/orders/12 first.', undefined));
  passes(at('See /home/orders/12 first.', '/'));
});

// ---- Output -------------------------------------------------------------------------------

test('a quote cuts no surrogate pair, and one finding is singular', () => {
  const heading = `### ${'a'.repeat(76)}${'\u{1F600}'.repeat(5)}`;
  const result = push(fixture(['demo-scenarios.md', '### scenario-1: Read the new hours', heading]), 'demo-scenarios');
  const quoted = result.lines.find((line) => line.startsWith('  The heading is'));
  assert.ok(quoted.includes(`"${'a'.repeat(76)}\u{1F600}..."`), quoted);
  assert.doesNotMatch(quoted, /[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  const one = push(fixture(['spec.md', '## Background', IMAGE_SPEC]), 'spec');
  assert.match(one.lines.at(-1), /; 1 finding\.$/);
  const criteria = fixture();
  write(criteria, CRITERIA, withCriteria((data) => {
    for (const one of data.criteria.slice(1)) one.removed = { reason: 'It ended.' };
  }));
  assert.match(push(criteria, 'acceptance-criteria').lines.at(-1), /; 1 criterion that is not removed;/);
});

// ---- Each finding of the form checks -------------------------------------------------------

test('each finding of the sections and files fires on a draft that breaks it', () => {
  const page = fixture(['proposal.md', 'No public page and no file.', '- [Hours](http://help.example.com/hours)']);
  write(page, 'sources.json', { sources: [{ kind: 'page', ref: 'http://help.example.com/hours', why: 'A.' }] });
  fails(push(page, 'proposal'), /^Fix the ref of source 1 in sources.json: write it as https:\/\/, never http:\/\/\. The ref is "http:\/\/help.example.com\/hours"\.$/);
  fails(push(fixture(setCriterion('ac-4', { id: 'criterion-4' })), 'acceptance-criteria'),
    new RegExp('^Write /criteria/3/id of acceptance-criteria\\.json so that it matches its ' +
      'pattern\\. A criterion\'s id: ac- and a number from 1 to 9999 with no leading zero, ' +
      'such as ac-3\\. It is "criterion-4"\\.$'));
  fails(push(fixture(['demo-scenarios.md', /Starting state: the support member `sam@example.com` signs in with a password\. The account is in the support team, which has the saved reply for delayed orders\. The list of saved replies is open\.\n\n\| Step \| Action \| What the viewer sees \| Screen \|\n\|---\|---\|---\|---\|\n\| 1 \| Open the saved reply for delayed orders\. \| The reply states[^\n]*\n\nShows: ac-3/, 'Removed, because it ended.\n\nA second line.']), 'demo-scenarios'),
    /^Give the removed scenario-2 only the line/);
  fails(push(fixture(['demo-scenarios.md', '| Step | Action | What the viewer sees | Screen |', '| Step | Action | Screen |']), 'demo-scenarios'),
    /^Put a step table after the starting state of scenario-1\. The step table has the columns Step, Action, What the viewer sees, Screen\./);
  const decided = fixture();
  const data = JSON.parse(fs.readFileSync(path.join(decided, 'questions.json'), 'utf8'));
  data.questions[5].options.pop();
  delete data.questions[5].decision;
  write(decided, 'questions.json', data);
  const result = push(decided, 'questions');
  fails(result, /^Give the decided q6 the 2 to 4 options that the run considered\. q6 has 1\.$/);
  fails(result, /^Add a decision to the decided q6/);
  const root = fixture();
  const other = path.join(tmp, `other-${++folders}`);
  fs.mkdirSync(other);
  fs.copyFileSync(path.join(root, 'spec.md'), path.join(other, 'spec.md'));
  fails(push(root, 'spec', ['spec.md', path.relative(root, path.join(other, 'spec.md'))]), /^Name each file once\. Two files are named spec.md\.$/);
  write(root, 'notes.md', 'x');
  fails(push(root, 'decision-record', ['notes.md']), /^Add decision-record.md to the files: a decision-record version has it/);
});

// ---- The fix check of shape ---------------------------------------------------------------

// corePlugin returns a plugin folder with the agents of modules/core and running-a-workflow
// alone, as a stack composes core without software-factory, placed in a harness home with no
// inputs.json. The skill is a copy, not a link to this checkout: pluginHome walks from the
// real folder of the skill, and from a link that walk would start in this checkout.
function corePlugin() {
  const plugin = path.join(tmp, `core-${++folders}`, 'plugin');
  fs.cpSync(path.join(MODULES, 'core', 'agents'), path.join(plugin, 'agents'), { recursive: true });
  fs.cpSync(path.dirname(SCRIPT), path.join(plugin, 'skills', 'running-a-workflow'),
    { recursive: true });
  return homed(plugin);
}

const { readTrusted, treeHash } = require('../modules/core/skills/running-a-workflow/lib/registry.cjs');

// trusting returns the hashes of the list that core ships and of each skill folder of
// folders, for the dependency trusted of a call: the registry loads their workflow-checks.cjs.
function trusting(...folders) {
  return [...readTrusted(), ...folders.map(treeHash)];
}

// scriptFiles returns every .cjs file under dir, at any depth.
function scriptFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return scriptFiles(file);
    return entry.name.endsWith('.cjs') ? [file] : [];
  });
}

test('each script of the workflow skills and hooks starts with \'use strict\'', () => {
  const files = [
    ...scriptFiles(path.join(MODULES, 'core', 'skills', 'running-a-workflow')),
    ...scriptFiles(path.join(MODULES, 'software-factory', 'skills', 'running-a-software-workflow')),
    ...scriptFiles(path.join(MODULES, 'core', 'hooks')),
    ...scriptFiles(path.join(MODULES, 'core', 'scripts')),
  ];
  assert.ok(files.length > 20, files.join('\n'));
  for (const file of files) {
    const first = fs.readFileSync(file, 'utf8').split('\n')
      .find((line) => line.trim() && !line.startsWith('#!') && !/^\s*\/\//.test(line));
    assert.equal(first, "'use strict';", file);
  }
});

test('registry: with core alone, the script checks questions and review-comments only', () => {
  const plugin = corePlugin();
  const root = fixture();
  const deps = { cwd: tmp, artifacts: [root], plugin };
  passes(call(deps, ['check', 'questions', path.join(root, 'questions.json')]));
  const spec = call(deps, ['check', 'spec', path.join(root, 'spec.md')]);
  assert.equal(spec.status, 2, spec.err);
  assert.match(spec.err, /^Give a type that the script checks: spec/);
  assert.match(spec.err, /<type> is one of questions, review-comments, and for check also points/);
});

test('registry: a type that two skills add stops each verb that reads the registry', () => {
  const plugin = corePlugin();
  for (const skill of ['one', 'two']) {
    fs.mkdirSync(path.join(plugin, 'skills', skill));
    fs.writeFileSync(path.join(plugin, 'skills', skill, 'workflow-checks.cjs'),
      "module.exports = () => ({ types: [{ type: 'notes', main: 'notes.md', words: 'notes', " +
      "reviewer: null, check() {} }] });\n");
  }
  const root = fixture();
  const trusted = trusting(path.join(plugin, 'skills', 'one'));
  const result = call({ cwd: tmp, artifacts: [root], plugin, trusted },
    ['check', 'questions', path.join(root, 'questions.json')]);
  assert.equal(result.status, 3, result.out);
  assert.match(result.out, /^Remove one of the two checks of the type notes: two skills add it/);
});

test('registry: a list of rules of questions is loaded, and none gives an empty list', () => {
  const { loadRegistry } = require(path.join(path.dirname(SCRIPT), 'lib', 'registry.cjs'));
  const plugin = corePlugin();
  assert.deepEqual(loadRegistry(plugin).questionRules, []);
  fs.mkdirSync(path.join(plugin, 'skills', 'notes'));
  fs.writeFileSync(path.join(plugin, 'skills', 'notes', 'workflow-checks.cjs'), [
    'module.exports = () => ({ types: [], questionRules: [{ type: "mockup", check: () => [] }] });',
    ''].join('\n'));
  const trusted = trusting(path.join(plugin, 'skills', 'notes'));
  assert.deepEqual(loadRegistry(plugin, trusted).questionRules.map((rule) => rule.type), ['mockup']);
  // A value that is no list adds no rule.
  fs.mkdirSync(path.join(plugin, 'skills', 'other'));
  fs.writeFileSync(path.join(plugin, 'skills', 'other', 'workflow-checks.cjs'),
    'module.exports = () => ({ types: [], questionRules: { type: "mockup" } });\n');
  const other = loadRegistry(plugin, trusting(path.join(plugin, 'skills', 'other'),
    path.join(plugin, 'skills', 'notes')));
  assert.deepEqual(other.questionRules.map((rule) => rule.type), ['mockup']);
});

test('checkFiles: a call without env, or with a null env, is a fault of the harness', () => {
  const { checkFiles: filesOf } = require(path.join(path.dirname(SCRIPT), 'lib', 'drafts.cjs'));
  for (const place of [{}, { env: null }]) {
    assert.throws(() => filesOf('check', tmp, { type: 'notes' }, [], tmp, null, tmp, null, place),
      { message: 'Fix the call of checkFiles for notes: give place.env, the io.env of the verb.' });
  }
});

test('registry: one skill adds a check at the end, whose results end prints', () => {
  const { loadRegistry } = require(path.join(path.dirname(SCRIPT), 'lib', 'registry.cjs'));
  const plugin = corePlugin();
  assert.equal(loadRegistry(plugin).end, null);
  const write = (skill, text) => {
    const folder = path.join(plugin, 'skills', skill);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'workflow-checks.cjs'), text);
    return folder;
  };
  const one = write('one', "module.exports = () => ({ end: (io) => [{ line: 'Check the note.\\n' " +
    '+ `${io.failed} failed in ${io.root}`, point: "The note is open." }] });\n');
  const trusted = trusting(one);
  const root = fs.realpathSync(fs.mkdtempSync(path.join(tmp, 'end-')));
  const ended = () => call({ cwd: tmp, plugin: inRun(plugin), trusted, env: RUN_ENV },
    ['end', root]);
  for (const failed of [0, 1]) {
    const result = ended();
    assert.equal(result.status, 1, result.out);
    assert.deepEqual(result.lines.slice(0, 2),
      ['Check the note.', `  ${failed} failed in ${root}`]);
  }
  assert.equal(ended().status, 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'points.json'), 'utf8')),
    [{ text: 'The note is open.', action: 'run_again' }]);
  // A second check, and one that is no function, stop the load.
  const wrong = /^Give the registry one check at the end, as a function: /;
  const two = write('two', 'module.exports = () => ({ end: () => [] });\n');
  assert.throws(() => loadRegistry(plugin, trusting(one, two)), { message: wrong });
  fs.rmSync(two, { recursive: true });
  const bad = write('three', 'module.exports = () => ({ end: [] });\n');
  fs.rmSync(one, { recursive: true });
  assert.throws(() => loadRegistry(plugin, trusting(bad)), { message: wrong });
});

test('registry: a skill adds a type and a verb', () => {
  const plugin = corePlugin();
  fs.mkdirSync(path.join(plugin, 'skills', 'notes'));
  fs.writeFileSync(path.join(plugin, 'skills', 'notes', 'workflow-checks.cjs'), `
module.exports = (lib) => ({
  types: [{ type: 'notes', main: 'notes.md', words: 'meeting notes', reviewer: null,
    check(run, files) { run.did('lines'); if (!lib.words(files.get('notes.md'))) run.find('Write notes.'); } }],
  verbs: { hello: { usage: ['hello'], args: () => null,
    run(io) { io.print([], 'Checked hello.'); return 0; } } },
});
`);
  const root = fixture();
  const deps = { cwd: tmp, artifacts: [root], plugin, trusted: trusting(path.join(plugin, 'skills', 'notes')) };
  write(root, 'notes.md', '');
  fails(call(deps, ['check', 'notes', path.join(root, 'notes.md')]), /^Write notes\./);
  assert.deepEqual(call(deps, ['hello']).lines, ['Checked hello.']);
  assert.match(call(deps, ['nothing']).err, /^Start with a verb that the usage of checks\.cjs lists\.\n  The verbs are check, push, report, starts, begin, keep-points, panel, fixes, destinations, findings, lock, end, step, resume, notes, surfaces, hooks and hello\./);
});

test('workflow-checks.cjs push runs the push of checks.cjs from the harness home', () => {
  const { spawnSync } = require('node:child_process');
  const home = harnessHome();
  const program = path.join(home, 'modules', 'software-factory', 'skills', 'running-a-software-workflow',
    'workflow-checks.cjs');
  const root = fixture();
  const run = (...argv) => spawnSync(program, argv, { cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH } });
  const good = run('push', 'spec', path.join(root, 'spec.md'));
  assert.equal(good.status, 0, good.stdout + good.stderr);
  assert.equal(good.stdout, '');
  assert.match(good.stderr, /^Checked spec \(spec.md\)/m);
  const questions = run('push', 'questions', path.join(root, 'questions.json'));
  assert.equal(questions.status, 0, questions.stdout + questions.stderr);
  write(root, 'notes.md', 'x');
  const wrong = run('push', 'spec', path.join(root, 'notes.md'));
  assert.equal(wrong.status, 1, wrong.stdout + wrong.stderr);
  assert.match(wrong.stdout, /^Remove notes.md from the files\.\n {2}A spec version has no file notes.md\./);
  assert.doesNotMatch(wrong.stdout, /^Checked /m);
  assert.match(wrong.stderr, /^Checked spec \(no file\): nothing; 2 findings\.$/m);
  const other = run('check', 'spec', path.join(root, 'spec.md'));
  assert.equal(other.status, 2, other.stderr);
});

test('check exits 0 with findings and counts them, and push exits 1 with the same findings', () => {
  // Catches: a check with findings that exits 1, which the runtime records as a failed call,
  // and a push check that exits 0 with findings, which qory would take as passed.
  const root = fixture();
  write(root, 'notes.md', 'x');
  const checked = check(root, 'spec', path.join(root, 'notes.md'));
  assert.equal(checked.status, 0, checked.out);
  assert.equal(checked.lines.at(-1), 'Checked spec (no file): nothing; 2 findings.');
  const pushed = push(root, 'spec', ['notes.md']);
  assert.equal(pushed.status, 1, pushed.out);
  assert.equal(pushed.lines.at(-1), 'Checked spec (no file): nothing; 2 findings.');
});

test('check, push, end and end --offline print only the findings on stdout, and what they checked on stderr', () => {
  // qory reads each non-empty line of the stdout of a push check as a finding.
  const { spawnSync } = require('node:child_process');
  const home = harnessHome();
  const program = path.join(home, 'modules', 'software-factory', 'skills', 'running-a-software-workflow',
    'workflow-checks.cjs');
  const root = fixture();
  write(root, 'notes.md', 'x');
  const run = (...argv) => spawnSync(program, argv, { cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH } });
  const spec = path.join(root, 'spec.md');
  const notes = path.join(root, 'notes.md');
  for (const [argv, status] of [
    [['push', 'spec', spec], 0],
    [['push', 'spec', notes], 1],
    [['push', 'spec', path.join(root, 'missing.md')], 3],
  ]) {
    const ran = run(...argv);
    const inside = call({ cwd: root, artifacts: [] }, argv);
    assert.equal(ran.status, status, ran.stdout + ran.stderr);
    // The findings alone, as the in-process call reads them before its last line.
    assert.equal(ran.stdout, inside.lines.slice(0, -1).map((line) => `${line}\n`).join(''), argv.join(' '));
    assert.equal(ran.stderr, `${inside.lines.at(-1)}\n`, argv.join(' '));
    assert.match(ran.stderr, /^Checked /);
    assert.doesNotMatch(ran.stdout, /^Checked /m);
  }
  assert.equal(run('push', 'spec', spec).stdout, '');
  assert.ok(run('push', 'spec', notes).stdout.length > 0);
  // check takes the same form of output, and a finding with a cause keeps its indent.
  const work = fixture();
  fs.mkdirSync(path.join(work, '.qory'));
  fs.renameSync(root, path.join(work, '.qory', 'artifacts'));
  const checks = path.join(home, 'modules', 'core', 'skills', 'running-a-workflow', 'checks.cjs');
  const checked = spawnSync(process.execPath, [checks, 'check', 'spec', path.join(work, '.qory', 'artifacts', 'notes.md')],
    { cwd: work, encoding: 'utf8', env: { PATH: process.env.PATH } });
  assert.equal(checked.status, 0, checked.stdout + checked.stderr);
  assert.match(checked.stdout, /^Remove notes.md from the files/);
  assert.doesNotMatch(checked.stdout, /^Checked /m);
  assert.match(checked.stderr, /^Checked .*\n$/);
  // end outside a run checks nothing: no finding, so nothing on stdout.
  const ended = spawnSync(process.execPath, [checks, 'end', work],
    { cwd: tmp, encoding: 'utf8', env: { PATH: process.env.PATH } });
  assert.equal(ended.status, 0, ended.stdout + ended.stderr);
  assert.equal(ended.stdout, '');
  assert.match(ended.stderr, /^Checked nothing: the session runs outside a run that qory /);
  // The lines at column 0 of stdout are the findings that the line on stderr counts.
  const starts = (stdout) => stdout.split('\n').filter((line) => /^\S/.test(line)).length;
  // end in a run, with a finding in a draft: the home has the inputs.json of the run.
  const broken = fixture(['spec.md', '## Background', IMAGE_SPEC]);
  started(broken, {});
  fs.writeFileSync(path.join(home, 'inputs.json'), JSON.stringify({ qory: { run_id: 'run-1' } }));
  const inRun = spawnSync(process.execPath, [checks, 'end', broken],
    { cwd: tmp, encoding: 'utf8', env: RUN_ENV });
  assert.equal(inRun.status, 1, inRun.stdout + inRun.stderr);
  assert.match(inRun.stdout, /^Fix the 1 finding of the spec draft in the lines after this one:\n  The spec draft has 1 file: spec\.md\.\n/);
  assert.doesNotMatch(inRun.stdout, /^Checked /m);
  assert.equal(inRun.stderr.split('\n').filter(Boolean).length, 1, inRun.stderr);
  assert.match(inRun.stderr, new RegExp(`^Checked the drafts and reports at the end: ${starts(inRun.stdout)} findings?; check 1 of 3\\.`));
  // end --offline, with a finding in a draft, and with none.
  const offlineChild = (run) => spawnSync(process.execPath, [OFFLINE_SCRIPT, ...run.args],
    { cwd: tmp, env: { PATH: process.env.PATH, HOME: tmp }, encoding: 'utf8' });
  const found = offlineChild(offlineRun({ edits: [['spec.md', '## Background', IMAGE_SPEC]] }));
  assert.equal(found.status, 1, found.stdout + found.stderr);
  assert.match(found.stdout, /^Fix the \d+ findings? of the spec draft in the lines after this one:\n  The spec draft has 1 file: spec\.md\.\n/);
  assert.doesNotMatch(found.stdout, /^Checked /m);
  assert.match(found.stderr, new RegExp('^Checked the drafts after the session: ' +
    `${starts(found.stdout)} findings; wrote 1 point to points\\.json of --out\\.\\n$`));
  const clean = offlineChild(offlineRun());
  assert.equal(clean.status, 0, clean.stdout + clean.stderr);
  assert.equal(clean.stdout, '');
  assert.equal(clean.stderr, 'Checked the drafts after the session: 0 findings.\n');
});

test('push-check.cjs of core runs the push of checks.cjs for questions and review-comments only', () => {
  const { spawnSync } = require('node:child_process');
  // A home with core alone, as the core stack composes it.
  const home = path.join(tmp, `core-home-${++folders}`);
  fs.mkdirSync(path.join(home, 'modules'), { recursive: true });
  fs.symlinkSync(path.join(MODULES, 'core'), path.join(home, 'modules', 'core'));
  const program = path.join(home, 'modules', 'core', 'scripts', 'push-check.cjs');
  const root = fixture();
  const run = (...argv) => spawnSync(program, argv, { cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH } });
  const questions = run('push', 'questions', path.join(root, 'questions.json'));
  assert.equal(questions.status, 0, questions.stdout + questions.stderr);
  assert.equal(questions.stdout, '');
  assert.match(questions.stderr, /^Checked questions \(questions.json\)/m);
  const comments = run('push', 'review-comments', path.join(root, 'review-comments.json'));
  assert.equal(comments.status, 0, comments.stdout + comments.stderr);
  for (const argv of [['push', 'spec', path.join(root, 'spec.md')], ['check', 'questions',
    path.join(root, 'questions.json')], ['push', 'questions']]) {
    const wrong = run(...argv);
    assert.equal(wrong.status, 2, argv.join(' '));
    assert.equal(wrong.stderr, 'Give push questions|review-comments <file>...: push-check.cjs runs ' +
      'only the push checks of core.\n');
  }
});

test('report through the link that the compose writes reads the agents of every module', () => {
  const { spawnSync } = require('node:child_process');
  // The plugin folder is <home>/claude/plugin of a harness home with no inputs.json.
  const home = path.join(tmp, `linked-${++folders}`);
  composed.compose(home);
  const plugin = path.join(home, 'claude', 'plugin');
  fs.mkdirSync(path.join(plugin, 'skills', 'running-a-workflow'), { recursive: true });
  fs.symlinkSync(SCRIPT, path.join(plugin, 'skills', 'running-a-workflow', 'checks.cjs'));
  fs.cpSync(path.join(PLUGIN, 'agents'), path.join(plugin, 'agents'), { recursive: true });
  fs.cpSync(path.join(PLUGIN, 'skills', 'reviewing-drafts'), path.join(plugin, 'skills', 'reviewing-drafts'),
    { recursive: true });
  const work = path.join(path.dirname(plugin), 'work');
  const reports = path.join(work, '.qory', 'artifacts', '.reports');
  fs.mkdirSync(reports, { recursive: true });
  for (const agent of ['questions-reviewer', 'spec-reviewer']) {
    const file = path.join(reports, `${agent}-1.md`);
    fs.writeFileSync(file, 'What you read:\n- a\n\nclean\n');
    const result = spawnSync(process.execPath,
      [path.join(plugin, 'skills', 'running-a-workflow', 'checks.cjs'), 'report', agent, file],
      { cwd: work, encoding: 'utf8' });
    assert.equal(result.status, 0, `${agent}: ${result.stdout}${result.stderr}`);
  }
});

test('keep-points moves points.json into .reports and back, and never overwrites', () => {
  const root = path.join(tmp, `keep-${++folders}`);
  fs.mkdirSync(root);
  const deps = { cwd: tmp, artifacts: [root] };
  const top = path.join(root, 'points.json');
  const kept = path.join(root, '.reports', 'points-intake-1.json');
  const body = `${JSON.stringify([AGAIN_POINT])}\n`;
  // No points.json: nothing to move.
  const missing = call(deps, ['keep-points', 'intake-1']);
  assert.equal(missing.status, 1);
  assert.match(missing.lines[0], /^Check the file to move: it is missing or is no regular file\.$/);
  assert.equal(fs.existsSync(kept), false);
  // It moves the file, with its bytes.
  fs.writeFileSync(top, body);
  const moved = call(deps, ['keep-points', 'intake-1']);
  assert.equal(moved.status, 0);
  assert.equal(moved.out, 'Moved points.json to .reports/points-intake-1.json.\n');
  assert.equal(fs.existsSync(top), false);
  assert.equal(fs.readFileSync(kept, 'utf8'), body);
  // It never overwrites a kept file, and leaves points.json where it is.
  fs.writeFileSync(top, '[]\n');
  const twice = call(deps, ['keep-points', 'intake-1']);
  assert.equal(twice.status, 1);
  assert.match(twice.lines[0], /^Leave the file in place: keep-points never overwrites one\.$/);
  assert.equal(fs.readFileSync(kept, 'utf8'), body);
  assert.equal(fs.readFileSync(top, 'utf8'), '[]\n');
  // --back never overwrites points.json either; with the top free, it moves the file back.
  assert.equal(call(deps, ['keep-points', 'intake-1', '--back']).status, 1);
  assert.equal(fs.readFileSync(top, 'utf8'), '[]\n');
  fs.rmSync(top);
  assert.equal(call(deps, ['keep-points', 'intake-1', '--back']).status, 0);
  assert.equal(fs.readFileSync(top, 'utf8'), body);
  assert.equal(fs.existsSync(kept), false);
  assert.equal(call(deps, ['keep-points', 'intake-1', '--back']).status, 1);
  // A link is no file to move.
  fs.symlinkSync(top, path.join(root, 'other.json'));
  fs.renameSync(top, path.join(root, 'real.json'));
  fs.symlinkSync(path.join(root, 'real.json'), top);
  assert.equal(call(deps, ['keep-points', 'intake-2']).status, 1);
  assert.equal(fs.lstatSync(top).isSymbolicLink(), true);
  // Wrong arguments.
  for (const argv of [['keep-points'], ['keep-points', 'Intake'], ['keep-points', 'a/b'],
    ['keep-points', 'intake-1', '--front'], ['keep-points', 'intake-1', '--back', 'x']]) {
    assert.equal(call(deps, argv).status, 2, argv.join(' '));
  }
});

test('begin makes a new key, and starts local counts under it', () => {
  const root = path.join(tmp, `local-${++folders}`);
  fs.mkdirSync(root);
  const deps = { cwd: tmp, artifacts: [path.join(tmp, 'none'), root] };
  const start = () => call(deps, ['starts', 'local', 'proposal-reviewer', '1']);
  const missing = start();
  assert.equal(missing.status, 3);
  assert.match(missing.lines[0], /^Run checks.cjs begin once when the session has no run id/);
  const first = call(deps, ['begin']);
  assert.equal(first.status, 0);
  assert.match(first.out, /^local-\d{14}-[0-9a-f]{8}\n$/);
  const stored = JSON.parse(fs.readFileSync(path.join(root, '.reports', 'local.json'), 'utf8'));
  assert.equal(`${stored.key}\n`, first.out);
  assert.equal(start().status, 0);
  assert.equal(start().status, 1);
  // A lost session runs begin again, and its counts start from 0 again.
  const second = call(deps, ['begin']);
  assert.notEqual(second.out, first.out);
  assert.equal(start().status, 0);
  const counts = JSON.parse(fs.readFileSync(path.join(root, '.reports', 'starts.json'), 'utf8'));
  assert.deepEqual(Object.keys(counts.counts).sort(), [first.out.trim(), second.out.trim()].sort());
  assert.equal(call(deps, ['begin', 'x']).status, 2);
});

test('machine paths: no HOME adds no folder, and the script still runs', () => {
  const { spawnSync } = require('node:child_process');
  const root = fixture(['decision-record.md', 'The ticket has no target.', 'See /home/sam/work/a.ts first.']);
  const env = { ...process.env };
  delete env.HOME;
  const result = spawnSync(process.execPath,
    [SCRIPT, 'push', 'decision-record', ...FILES['decision-record'].map((f) => path.join(root, f))],
    { cwd: root, env, encoding: 'utf8' });
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
  passes(push(root, 'decision-record', undefined, { home: undefined }));
});

test('machine paths: a HOME of one part refuses no path under it, and /root does', () => {
  const at = (text, home) => push(fixture(['decision-record.md', 'The ticket has no target.', text]),
    'decision-record', undefined, { home });
  passes(at('See /tmp/x.ts first.', '/tmp'));
  passes(at('See /tmp/x.ts first.', '/tmp/'));
  passes(at('See /tmp/x.ts first.', undefined));
  passes(at('See /home/x.ts first.', '/home'));
  fails(at('See /root/x.ts first.', '/root'), /^Remove the path of the machine the run is on from decision-record\.md\. The path is "\/root\/x.ts"/);
  passes(at('See /root/x.ts first.', undefined));
});

test('a run with no run id counts under the key that begin wrote in the artifact folder of the run', () => {
  // In a run whose work-item show failed, /tmp/qory-artifacts exists, and .qory/artifacts
  // may exist too: begin and starts both take the first, the run's folder.
  const run = path.join(tmp, `run-folder-${++folders}`);
  const local = path.join(tmp, `local-folder-${folders}`);
  fs.mkdirSync(run);
  fs.mkdirSync(local);
  const deps = { cwd: tmp, artifacts: [run, local] };
  const key = call(deps, ['begin']);
  assert.equal(key.status, 0);
  assert.equal(JSON.parse(fs.readFileSync(path.join(run, '.reports', 'local.json'), 'utf8')).key,
    key.out.trim());
  assert.equal(fs.existsSync(path.join(local, '.reports')), false);
  const start = () => call(deps, ['starts', 'local', 'proposal-reviewer', '2']);
  assert.equal(start().status, 0);
  assert.equal(start().status, 0);
  assert.equal(start().status, 1);
  const counts = JSON.parse(fs.readFileSync(path.join(run, '.reports', 'starts.json'), 'utf8'));
  assert.deepEqual(counts.counts, { [key.out.trim()]: { 'proposal-reviewer': 2 } });
});

// showing writes a qory to a new folder whose work-item show prints text, the work item
// as JSON for an object, and exits with status. It records each call's arguments in args.
function showing(item, status = 0) {
  const bin = path.join(tmp, `bin-${++folders}`);
  fs.mkdirSync(bin);
  const args = path.join(bin, 'args');
  const file = path.join(bin, 'work-item.json');
  fs.writeFileSync(file, typeof item === 'string' ? item : JSON.stringify(item));
  fs.writeFileSync(path.join(bin, 'qory'), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${args}'\n` +
    `case "$*" in\n'work-item show') cat '${file}'; exit ${status};;\nesac\nexit 9\n`,
  { mode: 0o755 });
  return { bin, args, env: { ...process.env,
    PATH: `${bin}${path.delimiter}${process.env.PATH}` } };
}

// pulled writes an artifact folder whose index.json lists each [id, stage_id] as a version
// of verdict, as the session's pull writes it.
function pulled(versions) {
  const root = path.join(tmp, `pulled-${++folders}`);
  fs.mkdirSync(root);
  fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify({ version: 1, artifacts: [
    { type: 'spec', name: 'main', newest_version: 0, versions: [] },
    { type: 'verdict', name: 'main', newest_version: versions.length,
      versions: versions.map(([id, stage], at) => ({ id, number: at + 1, stage_id: stage,
        writer: { kind: 'run', run_id: 'run-1' }, files: [] })) },
  ] }));
  return root;
}

const SHAPE = 'st_p9w5cvh311';
const EXPLORE = 'st_r79kph11eg';

// fixesWith runs fixes on a work item in the stage SHAPE whose newest verdict is newest,
// with an artifact folder whose index.json lists versions, by default each verdict version
// av_1 to av_9 in SHAPE.
function fixesWith(newest, versions = [...Array(9)].map((_, at) => [`av_${at + 1}`, SHAPE])) {
  const qory = showing({ run: { id: 'run-2', number: 2 }, stage: { id: SHAPE },
    verdict: newest });
  const routed = shSpawn(tmp);
  const result = call({ cwd: tmp, env: qory.env, artifacts: [pulled(versions)],
    spawn: routed }, ['fixes']);
  assert.deepEqual(fs.readFileSync(qory.args, 'utf8').split('\n').filter(Boolean),
    ['work-item show']);
  assert.deepEqual(routed.started, [[path.join(qory.bin, 'qory'), 'work-item', 'show']]);
  return result;
}

// destinationId returns the id of destination number n: tg_ and 16 characters of the
// alphabet of a destination id.
function destinationId(n) {
  const alphabet = '0123456789abcdefghjkmnpqrstvwxyz';
  let id = '';
  for (let rest = n; id.length < 16; rest = Math.floor(rest / 32)) id = alphabet[rest % 32] + id;
  return `tg_${id}`;
}

// destinationsInputs returns the path of an inputs.json with count destinations, each with
// an address, and the extensions of a harness with none.
function destinationsInputs(count) {
  const destinations = Array.from({ length: count }, (_, n) => ({ id: destinationId(n),
    target: { collection: `place-${n}`, address: { system: 'host.example.com',
      path: `example-org/place-${n}` } } }));
  return inputsFile(JSON.stringify({ destinations, qory: { harness_extensions: {} } }));
}

test('destinations prints the ids that it checks against the inputs, and nothing else', () => {
  const inputs = destinationsInputs(3);
  const picked = call({ cwd: tmp }, ['destinations', '--inputs', inputs, destinationId(1)]);
  passes(picked);
  assert.equal(picked.stdout, `${destinationId(1)}\n`);
  assert.equal(picked.lines.at(-1), 'Checked 1 id against destinations in the inputs; 0 findings.');
  const unlisted = call({ cwd: tmp }, ['destinations', '--inputs', inputs, destinationId(1),
    destinationId(7)]);
  exactly(unlisted, `Give only ids from destinations in the inputs: ${destinationId(7)} is ` +
    'not one of them.');
  fails(call({ cwd: tmp }, ['destinations', '--inputs', inputs, destinationId(0),
    destinationId(0)]), /^Give each id once: "tg_0{16}" is given more than once\.$/);
  fails(call({ cwd: tmp }, ['destinations', '--inputs', inputs, 'tg_IIII']),
    /^Write each id as tg_ and 16 characters, .* "tg_IIII" is not of that form\.$/);
  // 100 listed ids pass, and 101 fail on the count alone.
  const many = destinationsInputs(101);
  const ids = Array.from({ length: 101 }, (_, n) => destinationId(n));
  passes(call({ cwd: tmp }, ['destinations', '--inputs', many, ...ids.slice(0, 100)]));
  exactly(call({ cwd: tmp }, ['destinations', '--inputs', many, ...ids]),
    'Give at most 100 ids: a session reads at most 100 destinations.\n  The call has 101.');
  // A listed destination with no address has nothing to copy, so the explorer starts again.
  const bare = inputsFile(JSON.stringify({ destinations: [{ id: destinationId(0),
    target: { collection: 'place-0' } }, ...JSON.parse(fs.readFileSync(inputs, 'utf8'))
    .destinations.slice(1)] }));
  exactly(call({ cwd: tmp }, ['destinations', '--inputs', bare, destinationId(0),
    destinationId(1)]), 'Give only ids of destinations with an address: ' +
    `${destinationId(0)} has no address.`);
  passes(call({ cwd: tmp }, ['destinations', '--inputs', bare, destinationId(1)]));
  // No id, no --inputs, and an inputs.json with no list destinations.
  assert.equal(call({ cwd: tmp }, ['destinations', '--inputs', inputs]).status, 2);
  assert.equal(call({ cwd: tmp }, ['destinations', destinationId(1)]).status, 2);
  const none = call({ cwd: tmp }, ['destinations', '--inputs', inputsFile({}), destinationId(1)]);
  assert.equal(none.status, 3, none.out);
  assert.match(none.out, /has no member destinations\./);
});

const END_FAILED = 'The end check after the run failed: Write the spec\'s summary in at most 3 ' +
  'sentences.';
const CHANGES = { verdict: 'changes-requested',
  points: [{ text: END_FAILED, action: 'run_again' }], version: { id: 'av_4', number: 4 } };

test('fixes prints each point run_again of a verdict changes-requested, to fix first, and exits 0', () => {
  const long = `The end check after the run failed: ${'a'.repeat(450)}.`;
  const result = fixesWith({
    verdict: 'changes-requested',
    points: [
      { text: END_FAILED, action: 'run_again' },
      { text: 'Who may cancel a booking?', action: 'answer', question: 'q4' },
      { text: 'The draft of the‮ spec\tstill breaks 2 format rules.', action: 'run_again' },
      { text: long, action: 'run_again' },
      { text: '​‮⁦ \u0007', action: 'run_again' },
    ],
    version: { id: 'av_7', number: 7 },
  });
  assert.equal(result.status, 0);
  assert.deepEqual(result.lines, [
    `Fix first: ${END_FAILED}`,
    'Fix first: The draft of the spec still breaks 2 format rules.',
    `Fix first: ${long}`,
    'Checked the newest verdict of the work item: changes-requested, so the round fixes 3 ' +
      'points first.',
  ]);
});

// A red hook with no ledger posts changes-requested with one point run_again per blocking
// finding, or "The hook hook-<index> is red." when the finding's point does not fit a verdict.
test('fixes prints the points of a red hook as it prints those of a review', () => {
  const result = fixesWith({ verdict: 'changes-requested', points: [
    { text: 'The lint check failed on 2 files.', action: 'run_again' },
    { text: 'The hook hook-0 is red.', action: 'run_again' }],
  version: { id: 'av_5', number: 5 } });
  assert.equal(result.status, 0);
  assert.deepEqual(result.lines, ['Fix first: The lint check failed on 2 files.',
    'Fix first: The hook hook-0 is red.',
    'Checked the newest verdict of the work item: changes-requested, so the round fixes 2 ' +
      'points first.']);
});

// returnWith runs fixes after a return: the work item is in SHAPE, inputs lists version 5 of
// verdict, av_5, with from: return, the newest verdict is newest, and body, when it is not
// undefined, is the verdict.json of that version in the artifact folder.
function returnWith(body, newest, { stage = SHAPE, inputs, index } = {}) {
  const entry = { type: 'verdict', required: false, version: { id: 'av_5', number: 5 },
    from: 'return' };
  const qory = showing({ run: { id: 'run-2', number: 2 }, stage: { id: SHAPE }, verdict: newest,
    inputs: inputs || [{ type: 'spec', required: true }, entry] });
  const root = pulled([['av_5', stage], ['av_6', SHAPE], ['av_7', EXPLORE], ['av_8', 'st_later'],
    ['av_9', EXPLORE]]);
  if (body !== undefined) version(root, 'verdict', 5, 'verdict.json', body);
  if (index !== undefined) fs.writeFileSync(path.join(root, 'index.json'), index);
  const result = call({ cwd: tmp, env: qory.env, artifacts: [root], spawn: shSpawn(tmp) },
    ['fixes']);
  return { ...result, root: fs.realpathSync(root),
    ran: fs.readFileSync(qory.args, 'utf8').split('\n').filter(Boolean) };
}

const WENT = { verdict: 'changes-requested', points: [
  { text: 'The draft still breaks 2 format rules.', action: 'run_again' },
  { text: 'AC-3, "Refunds show the reason", cannot be met as approved.', action: 'go_back' },
] };

test('fixes prints the points of the verdict that returned the work item, go_back first, ' +
  'also after a later verdict passed', () => {
  const lines = (result) => [
    'Fix first: AC-3, "Refunds show the reason", cannot be met as approved.',
    'Fix first: The draft still breaks 2 format rules.',
    `Went back: ${path.join(result.root, 'verdict', 'main', 'v5', 'verdict.json')}`,
    'Checked the verdict that returned the work item to the start of its stage, and its ' +
      'newest verdict: 2 points of the return above "Went back:", and 0 points below it.',
  ];
  // A session that sorts feedback first recorded passed: the points of the return stay.
  const later = returnWith(WENT, { verdict: 'passed', version: { id: 'av_6', number: 6 } });
  assert.equal(later.status, 0, later.out);
  assert.deepEqual(later.lines, lines(later));
  assert.deepEqual(later.ran, ['work-item show']);
  // The newest verdict is the one of the return: each point is printed once.
  const same = returnWith(WENT, { ...WENT, version: { id: 'av_5', number: 5 } });
  assert.deepEqual(same.lines, lines(same));
  // A later verdict changes-requested of the stage adds its points run_again.
  const more = returnWith(WENT, { ...CHANGES, version: { id: 'av_6', number: 6 } });
  assert.equal(more.lines.length, 4 + CHANGES.points.filter((one) => one.action === 'run_again').length);
  // "Went back:" follows the lines of the return, ahead of the lines of the newest verdict:
  // a session that does not plan takes only the lines below it.
  assert.match(more.lines[2], /^Went back: /);
  assert.deepEqual(more.lines.slice(3, -1), CHANGES.points
    .filter((one) => one.action === 'run_again').map((one) => `Fix first: ${one.text}`));
});

// inputs lists the newest return of each stage that the work item came back from, the newest
// first: the go-back is the entry whose version has the stage of the work item.
test('fixes takes the return of its own stage alone, beside the return of one later stage, ' +
  'and beside two, in any order', () => {
  const passed = { verdict: 'passed', version: { id: 'av_6', number: 6 } };
  const entry = (id, number, type = 'verdict') => ({ type, required: false,
    version: { id, number }, from: 'return' });
  const own = entry('av_5', 5);
  const one = [entry('av_7', 7), entry('av_v', 1, 'verification')];
  const two = [...one, entry('av_8', 8)];
  const alone = returnWith(WENT, passed, { inputs: [own] });
  assert.equal(alone.status, 0, alone.out);
  assert.match(alone.lines[2], /^Went back: .*v5.verdict\.json$/);
  for (const inputs of [[own, ...one], [...one, own], [own, ...two], [...two, own]]) {
    const both = returnWith(WENT, passed, { inputs });
    assert.equal(both.status, 0, both.out);
    assert.deepEqual(both.lines, alone.lines.map((line) => line.replace(alone.root, both.root)));
  }
  // Only the returns of later stages: no point of them is a point to fix first.
  assert.deepEqual(returnWith(WENT, passed, { inputs: two }).lines,
    ['Checked the newest verdict of the work item: passed, so no point comes first.']);
  // A second entry of one stage is a fault, of the own stage or of a later one.
  for (const inputs of [[own, entry('av_6', 6)], [own, ...one, entry('av_9', 9)]]) {
    const twice = returnWith(WENT, passed, { inputs });
    assert.equal(twice.status, 3, twice.out);
    assert.match(twice.out, /is not the only one of its stage in inputs\./);
  }
});

// After a later verdict of the stage, the pull of the session fetched that newest verdict
// only: fixes pulls the version of the return, and reads it where the pull prints.
test('fixes pulls the version of the verdict that returned the work item, and reads it in the ' +
  'directory that the pull prints', () => {
  const pullWith = (text) => {
    const qory = showing({ run: { id: 'run-2', number: 2 }, stage: { id: SHAPE },
      verdict: { verdict: 'passed', version: { id: 'av_6', number: 6 } },
      inputs: [{ type: 'verdict', required: false, version: { id: 'av_5', number: 5 },
        from: 'return' }] });
    const store = path.join(qory.bin, 'store');
    const dir = path.join(store, 'verdict', 'main', 'v5');
    const item = path.join(qory.bin, 'work-item.json');
    fs.writeFileSync(path.join(qory.bin, 'verdict.json'), text);
    fs.writeFileSync(path.join(qory.bin, 'qory'), `#!/bin/sh\nprintf '%s\\n' "$*" >> ` +
      `'${qory.args}'\ncase "$*" in\n'work-item show') cat '${item}';;\n` +
      `'artifact pull verdict --version 5') mkdir -p '${dir}' && cp ` +
      `'${path.join(qory.bin, 'verdict.json')}' '${dir}/verdict.json' && echo '${store}';;\n` +
      '*) exit 9;;\nesac\n', { mode: 0o755 });
    const result = call({ cwd: tmp, env: qory.env,
      artifacts: [pulled([['av_5', SHAPE], ['av_6', SHAPE]])], spawn: shSpawn(tmp) }, ['fixes']);
    return { ...result, file: path.join(dir, 'verdict.json'),
      ran: fs.readFileSync(qory.args, 'utf8').split('\n').filter(Boolean) };
  };
  const result = pullWith(JSON.stringify(WENT));
  assert.equal(result.status, 0, result.out);
  assert.deepEqual(result.ran, ['work-item show', 'artifact pull verdict --version 5']);
  assert.deepEqual(result.lines.slice(0, 3), [
    'Fix first: AC-3, "Refunds show the reason", cannot be met as approved.',
    'Fix first: The draft still breaks 2 format rules.', `Went back: ${result.file}`]);
  // A pulled file that is no verdict stops the round.
  const broken = pullWith('{');
  assert.equal(broken.status, 3, broken.out);
  assert.match(broken.out, /version 5 of verdict has no verdict\.json that is JSON\./);
});

test('fixes takes no return of another stage and no escalate verdict that a member moved back', () => {
  const passed = { verdict: 'passed', version: { id: 'av_6', number: 6 } };
  const none = ['Checked the newest verdict of the work item: passed, so no point comes first.'];
  assert.deepEqual(returnWith(WENT, passed, { stage: EXPLORE }).lines, none);
  assert.deepEqual(returnWith({ verdict: 'escalate', points: WENT.points.slice(0, 1) }, passed)
    .lines, none);
  assert.deepEqual(returnWith(WENT, passed, { inputs: [{ type: 'verdict', required: false,
    version: { id: 'av_5', number: 5 }, from: 'move' }] }).lines, none);
});

test('fixes exits 3 when it cannot read the verdict that returned the work item', () => {
  const passed = { verdict: 'passed', version: { id: 'av_6', number: 6 } };
  // No file: fixes pulls the version, and the pull of the test fails.
  const missing = returnWith(undefined, passed);
  assert.equal(missing.status, 3, missing.out);
  assert.deepEqual(missing.ran, ['work-item show', 'artifact pull verdict --version 5']);
  assert.match(missing.out, /The verdict that returned the work item cannot be read: the pull of version 5 of verdict failed\./);
  assert.doesNotMatch(missing.out, /Go on with no point/);
  for (const body of ['[]', { verdict: 'changes-requested', points: 'none' }]) {
    assert.equal(returnWith(body, passed).status, 3);
  }
  // A version that index.json does not list, and an entry with no version.
  const entry = (version) => [{ type: 'verdict', required: false, version, from: 'return' }];
  assert.equal(returnWith(WENT, passed, { inputs: entry({ id: 'av_x', number: 9 }) }).status, 3);
  assert.equal(returnWith(WENT, passed, { inputs: entry(undefined) }).status, 3);
  // One entry of two that cannot be read stops the round too.
  assert.equal(returnWith(WENT, passed, { inputs: [...entry({ id: 'av_5', number: 5 }),
    ...entry({ id: 'av_x', number: 9 })] }).status, 3);
  // An index.json that cannot be read.
  const unread = returnWith(WENT, passed, { index: '{' });
  assert.equal(unread.status, 3, unread.out);
  assert.match(unread.out, /cannot be looked up: index\.json cannot be read\./);
});

// writtenBy runs fixes on a work item in SHAPE whose verdicts are rows, each { workflow, body,
// stage, cancelled }, version 1 first. Its `verdict` is the row number shown. The artifact
// folder has the files of the rows but those of without, whose pull fails.
function writtenBy(rows, shown, without = []) {
  const { body } = rows[shown - 1];
  const qory = showing({ run: { id: 'run-9', number: 9 }, stage: { id: SHAPE },
    verdict: { points: null, ...body, version: { id: `av_${shown}`, number: shown } } });
  const root = pulled(rows.map((row, at) => [`av_${at + 1}`, row.stage || SHAPE]));
  const file = path.join(root, 'index.json');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const [at, row] of rows.entries()) {
    const listed = index.artifacts[1].versions[at];
    listed.writer.workflow = row.workflow;
    listed.cancelled = row.cancelled === true;
    if (!without.includes(at + 1)) version(root, 'verdict', at + 1, 'verdict.json', row.body);
  }
  fs.writeFileSync(file, JSON.stringify(index));
  const result = call({ cwd: tmp, env: qory.env, artifacts: [root], spawn: shSpawn(tmp) },
    ['fixes']);
  return { ...result, ran: fs.readFileSync(qory.args, 'utf8').split('\n').filter(Boolean) };
}

test('fixes keeps the points of a round until a later round of its stage, past the verdicts of ' +
  'the workflows that build none', () => {
  const passed = { verdict: 'passed' };
  const asked = { workflow: 'review-implementation',
    body: { verdict: CHANGES.verdict, points: CHANGES.points } };
  const inBuild = { workflow: 'analyze-feedback', body: passed };
  const alone = { ...inBuild, stage: 'st_feedback' };
  const first = [`Fix first: ${END_FAILED}`, 'Checked the newest verdict of the work item: ' +
    'changes-requested, so the round fixes 1 point first.'];
  const none = ['Checked the newest verdict of the work item: passed, so no point comes first.'];
  // Sorted in Build, then in its own process, whose verdict never is `verdict` of the item.
  assert.deepEqual(writtenBy([asked, inBuild], 2).lines, first);
  assert.deepEqual(writtenBy([asked, inBuild, alone], 2).lines, first);
  // The same after its own process and those of the other two, then in Build again.
  const others = ['resolve-conflicts', 'fix-failed-checks'].map((workflow) =>
    ({ workflow, body: passed, stage: `st_${workflow}` }));
  assert.deepEqual(writtenBy([asked, alone, ...others, inBuild], 5).lines, first);
  // A verdict of a cancelled run is no round.
  assert.deepEqual(writtenBy([asked, { workflow: 'implement-plan', body: passed,
    cancelled: true }, inBuild], 3).lines, first);
  // A later round of Build did the points, before or after the feedback was sorted again.
  const built = { workflow: 'review-implementation', body: passed };
  assert.deepEqual(writtenBy([asked, inBuild, alone, built], 4).lines, none);
  assert.deepEqual(writtenBy([asked, inBuild, built, inBuild], 4).lines, none);
  // The newest of the others is of a later stage: its points are not those of this stage.
  const later = writtenBy([asked, { ...asked, stage: EXPLORE }, inBuild], 3);
  assert.equal(later.lines.length, 1, later.out);
  assert.match(later.lines[0], /from no version of verdict in index\.json with the stage/);
  // Only analyze-feedback recorded a verdict.
  assert.deepEqual(writtenBy([inBuild], 1).lines,
    ['Checked the newest verdict of the work item: it has none, so no point comes first.']);
  // A pull of the session fetched the newest version only, so fixes pulls the one it needs.
  const unread = writtenBy([asked, inBuild], 2, [1]);
  assert.deepEqual(unread.ran, ['work-item show', 'artifact pull verdict --version 1']);
  assert.equal(unread.status, 3, unread.out);
  assert.match(unread.out, /The newest verdict that has points for the round cannot be read: the pull of version 1 of verdict failed\./);
});

test('fixes cuts a point of more than 500 characters at 500, with ... at the end', () => {
  const text = `The end check after the run failed: ${'b'.repeat(470)}.`;
  assert.ok(text.length > 500);
  const result = fixesWith({ ...CHANGES, points: [{ text, action: 'run_again' }] });
  assert.equal(result.status, 0);
  assert.equal(result.lines[0], `Fix first: ${text.slice(0, 497)}...`);
  assert.equal(result.lines[0].length, 'Fix first: '.length + 500);
});

test('fixes prints the points of a verdict of the current stage, and none of another stage', () => {
  const current = fixesWith(CHANGES, [['av_3', SHAPE], ['av_4', SHAPE]]);
  assert.equal(current.status, 0);
  assert.deepEqual(current.lines.slice(0, -1), [`Fix first: ${END_FAILED}`]);
  const other = 'Checked the newest verdict of the work item: changes-requested, from no version ' +
    'of verdict in index.json with the stage of the work item, so no point comes first.';
  const earlier = fixesWith(CHANGES, [['av_3', SHAPE], ['av_4', EXPLORE]]);
  assert.equal(earlier.status, 0);
  assert.deepEqual(earlier.lines, [other]);
  // No entry for the version, no index.json, and no stage id each count as another stage.
  assert.deepEqual(fixesWith(CHANGES, [['av_3', SHAPE]]).lines, [other]);
  const qory = showing({ stage: { id: SHAPE }, verdict: CHANGES });
  const empty = path.join(tmp, `pulled-${++folders}`);
  fs.mkdirSync(empty);
  const noIndex = call({ cwd: tmp, env: qory.env, artifacts: [empty] }, ['fixes']);
  assert.equal(noIndex.status, 0);
  assert.deepEqual(noIndex.lines, [other]);
  const noStage = showing({ stage: { id: null }, verdict: CHANGES });
  assert.deepEqual(call({ cwd: tmp, env: noStage.env, artifacts: [pulled([['av_4', SHAPE]])] },
    ['fixes']).lines, [other]);
  // A verdict with no version, and an index.json that does not parse, count the same.
  const { version, ...unversioned } = CHANGES;
  assert.equal(version.id, 'av_4');
  const noVersion = fixesWith(unversioned, [['av_4', SHAPE]]);
  assert.equal(noVersion.status, 0);
  assert.deepEqual(noVersion.lines, [other]);
  const broken = pulled([['av_4', SHAPE]]);
  fs.writeFileSync(path.join(broken, 'index.json'), '{"version": 1, "artifacts": [');
  const unparsed = call({ cwd: tmp, env: qory.env, artifacts: [broken] }, ['fixes']);
  assert.equal(unparsed.status, 0);
  assert.deepEqual(unparsed.lines, [other]);
});

test('fixes prints no point for any other verdict, and the round goes on as before', () => {
  const none = (newest, last) => {
    const result = fixesWith(newest);
    assert.equal(result.status, 0, result.out);
    assert.deepEqual(result.lines, [`Checked the newest verdict of the work item: ${last}`]);
  };
  none(null, 'it has none, so no point comes first.');
  none({ verdict: 'passed', points: null, version: { id: 'av_1', number: 1 } },
    'passed, so no point comes first.');
  none({ verdict: 'escalate', points: [{ text: END_FAILED, action: 'run_again' }],
    version: { id: 'av_2', number: 2 } }, 'escalate, so no point comes first.');
  const withNone = 'changes-requested with no point run_again, so no point comes first.';
  const version = { id: 'av_3', number: 3 };
  none({ verdict: 'changes-requested', points: null, version }, withNone);
  none({ verdict: 'changes-requested', version }, withNone);
  none({ verdict: 'changes-requested', points: [], version }, withNone);
  none({ verdict: 'changes-requested', version,
    points: [{ text: 'Who may cancel a booking?', action: 'answer', question: 'q4' }] }, withNone);
  none({ verdict: 'changes-requested', version,
    points: [{ text: '​‮ \u0007', action: 'run_again' }] }, withNone);
  // A work item of .qory/work-item.json outside a run may have no verdict at all.
  const local = showing({ run: { number: 0 } });
  const result = call({ cwd: tmp, env: local.env }, ['fixes']);
  assert.equal(result.status, 0);
  assert.deepEqual(result.lines,
    ['Checked the newest verdict of the work item: it has none, so no point comes first.']);
});

test('fixes exits 3 when it cannot read the work item, and 2 with an argument', () => {
  const unread = (qory, pattern) => {
    const result = call({ cwd: tmp, env: qory.env }, ['fixes']);
    assert.equal(result.status, 3, result.out);
    assert.equal(result.lines[0], 'Go on with no point to fix first.');
    assert.match(result.lines[1], pattern);
    assert.equal(result.lines.at(-1), 'Checked nothing: the fixes could not read its input.');
  };
  unread(showing({}, 1), /^ {2}qory work-item show exited with 1\.$/);
  unread(showing('not json'), /^ {2}qory work-item show printed no JSON object\.$/);
  unread(showing('[]'), /printed no JSON object\.$/);
  unread(showing({ verdict: 'passed' }), /^ {2}The verdict that qory/);
  unread(showing({ verdict: { verdict: 'changes-requested', points: 'none' } }),
    /is no object with a verdict and a list of points\.$/);
  unread({ env: { ...process.env, PATH: path.join(tmp, 'no-such-folder') } },
    /^ {2}qory work-item show could not run: /);
  const wrong = call({ cwd: tmp }, ['fixes', 'run-1']);
  assert.equal(wrong.status, 2);
  assert.match(wrong.err, /^Give fixes no argument\./);
});

test('check takes the artifact folder of its files, never one left from an earlier run', () => {
  const stale = fixture(['spec.md', '## Background', IMAGE_SPEC]);
  const root = fixture();
  const result = call({ cwd: tmp, artifacts: [stale, root] }, ['check', 'spec', path.join(root, 'spec.md')]);
  passes(result);
  fails(call({ cwd: tmp, artifacts: [stale, root] }, ['check', 'spec', path.join(stale, 'spec.md')]),
    /^Remove `!\[` and `<img` from spec\.md/);
});

test('review comments: a comment with no "on" object is a finding', () => {
  const root = fixture();
  const data = JSON.parse(fs.readFileSync(path.join(root, 'review-comments.json'), 'utf8'));
  delete data.review_comments[0].on;
  write(root, 'review-comments.json', data);
  fails(push(root, 'review-comments'), /^Give c1 its "on" object, as the newest review comments have it/);
});

test('review comments: a 64-character id is cut on the first line and whole on the next', () => {
  const root = fixture();
  const data = JSON.parse(fs.readFileSync(path.join(root, 'review-comments.json'), 'utf8'));
  const id = `c${'1'.repeat(63)}`;
  Object.assign(data.review_comments[0], { id });
  delete data.review_comments[0].on;
  write(root, 'review-comments.json', data);
  const result = push(root, 'review-comments');
  const cut = `${'c'.padEnd(11, '1')}...${'1'.repeat(10)}`;
  fails(result, new RegExp(`^Give ${cut} its "on" object, as the newest review comments have ` +
    `it\\. The "on" object of ${id} is missing\\.$`));
});

test('a missing member is "missing", and a criterion with no id is named by its place', () => {
  const root = fixture();
  const data = JSON.parse(fs.readFileSync(path.join(root, 'questions.json'), 'utf8'));
  data.questions.push({ id: 'q7', state: 'open', about: { work_item: true },
    options: [{ title: 'A', explanation: 7 }] });
  write(root, 'questions.json', data);
  const questions = push(root, 'questions');
  fails(questions, /^Write the question of q7 as text of 1 to 500 characters\. The question of q7 is missing\.$/);
  fails(questions, /^Write the explanation of option 1 of q7 as text of 1 to 2000 characters\. The explanation of option 1 of q7 is a number\.$/);
  const empty = fixture();
  write(empty, CRITERIA, withCriteria((data) => {
    data.criteria.push(row('', 'The reply states the hours.', 'Tests'));
  }));
  fails(push(empty, 'acceptance-criteria'),
    /^Write \/criteria\/4\/id of acceptance-criteria\.json so that it matches its .* It is ""\.$/);
});

// ---- Records of report and the end check --------------------------------------------------

const CLEAN = 'What you read:\n- a\n\nclean\n';

// reportIn writes text as .reports/<name> of root and checks it as the report of agent.
function reportIn(root, agent, name, text) {
  const file = path.join(root, '.reports', name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return call({ cwd: tmp, artifacts: [root], plugin: PLUGIN }, ['report', agent, file]);
}

// started writes .reports/starts.json of root with counts for run-1.
function started(root, counts) {
  fs.mkdirSync(path.join(root, '.reports'), { recursive: true });
  fs.writeFileSync(path.join(root, '.reports', 'starts.json'),
    JSON.stringify({ counts: { 'run-1': counts } }));
}

// stub writes a qory to a new folder that records each call's arguments as a line of the
// file args. run verdict prints one line and exits with status. work-item show prints a work
// item of the run runId, or exits 1 when runId is null. artifact pull verdict writes index to
// the folder store and prints that folder, or exits 1 when index is null. After run verdict,
// the pull writes after in place of index, when after is set. work-item show prints stage as
// the stage of the work item, when it is set. With error set, run verdict prints the title
// line of qory and error on stderr in place of its line, as a failed qory does. By default the
// run recorded no verdict.
function stub(status = 0, { runId = 'run_9f4n2', index = { artifacts: [] }, after = null,
  stage = undefined, error = null } = {}) {
  const bin = path.join(tmp, `bin-${++folders}`);
  fs.mkdirSync(bin);
  const args = path.join(bin, 'args');
  const store = path.join(bin, 'store');
  fs.mkdirSync(store);
  const show = runId ? `echo '${JSON.stringify({ run: { id: runId }, stage })}'; exit 0`
    : 'exit 1';
  if (index) fs.writeFileSync(path.join(bin, 'index.json'), JSON.stringify(index));
  if (after) fs.writeFileSync(path.join(bin, 'after.json'), JSON.stringify(after));
  const pull = index ? `cp '${path.join(bin, 'index.json')}' '${store}/index.json'; ` +
    `echo '${store}/'; exit 0` : 'exit 1';
  const stored = after ? `cp '${path.join(bin, 'after.json')}' '${path.join(bin, 'index.json')}'`
    : ':';
  const said = error ? `printf '%s\\n' '🐝 qory' '${error}' >&2`
    : 'echo "Recorded the verdict escalate."';
  fs.writeFileSync(path.join(bin, 'qory'), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${args}'\n` +
    `case "$*" in\n'work-item show') ${show};;\n'artifact pull verdict') ${pull};;\n` +
    `'run verdict'*) ${stored};;\nesac\n${said}\nexit ${status}\n`, { mode: 0o755 });
  return { bin, args, env: { ...process.env, QORY_RUN_ID: 'run-1',
    PATH: `${bin}${path.delimiter}${process.env.PATH}` } };
}

// verdicts returns the verdict commands that the stub qory recorded in args.
function verdicts(args) {
  if (!fs.existsSync(args)) return [];
  return fs.readFileSync(args, 'utf8').split('\n').filter((line) => line.startsWith('run verdict'));
}

// A run that recorded no verdict, so end checks the folder, and no qory from PATH runs.
const RUN_ENV = stub().env;

// pulls returns the spawn of an end check on root: pullsOf of scripts/sh-fakes.js answers its
// pulls of the lock and the build ledger, and viaSh starts every other program.
const pulls = (root) => require('./sh-fakes.js').pullsOf(root, viaSh);

function end(root, env = RUN_ENV, plugin = RUN_PLUGIN) {
  return call({ cwd: tmp, plugin, env }, ['end', root]);
}

// older sets the time of each file under root and of root itself back by seconds.
function older(root, seconds = 60) {
  const at = new Date(Date.now() - seconds * 1000);
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      fs.utimesSync(file, at, at);
    }
  };
  walk(root);
}

test('report: records each report, and checks none of its text', () => {
  const root = path.join(tmp, `results-${++folders}`);
  const broken = 'What you read:\n- a\n\nDone.\n';
  for (const [name, text] of [['spec-reviewer-1.md', broken], ['spec-reviewer-2.md', CLEAN]]) {
    const result = reportIn(root, 'spec-reviewer', name, text);
    passes(result);
    assert.deepEqual(result.lines, ['Recorded the report of spec-reviewer.']);
  }
  const stored = JSON.parse(fs.readFileSync(path.join(root, '.reports', 'results.json'), 'utf8'));
  assert.deepEqual(stored.reports.map((one) => [one.file, one.agent]), [
    ['spec-reviewer-1.md', 'spec-reviewer'],
    ['spec-reviewer-2.md', 'spec-reviewer'],
  ]);
  assert.deepEqual(Object.keys(stored.reports[0]), ['file', 'agent', 'sha256']);
  assert.equal(stored.reports[1].sha256,
    require('node:crypto').createHash('sha256').update(CLEAN).digest('hex'));
});

test('report: on a report file that does not exist, the session writes the returned report',
  () => {
    const root = path.join(tmp, `results-${++folders}`);
    fs.mkdirSync(root);
    const check = (file) => call({ cwd: tmp, artifacts: [root], plugin: PLUGIN },
      ['report', 'harness:spec-reviewer', file]);
    // With no .reports folder yet, and with one: each prints the copy line and records nothing.
    const file = path.join(root, '.reports', 'spec-reviewer-1.md');
    for (let at = 1; at <= 3; at += 1) {
      const first = check(file);
      assert.equal(first.status, 1);
      assert.deepEqual(first.lines, ['Write the report that spec-reviewer returned to its ' +
        'file, whole and unchanged.', `  ${file} does not exist.`, 'Checked the report of ' +
        'spec-reviewer: no file. Write the report that it returned, then run report again.']);
      assert.equal(fs.existsSync(path.join(root, '.reports', 'results.json')), false);
      if (at === 2) fs.mkdirSync(path.join(root, '.reports'));
    }
    // The session writes the report, which passes as the first check of the agent.
    fs.writeFileSync(file, CLEAN);
    const copied = check(file);
    passes(copied);
    const stored = JSON.parse(fs.readFileSync(path.join(root, '.reports', 'results.json'), 'utf8'));
    assert.deepEqual(stored.reports.map((one) => one.file), ['spec-reviewer-1.md']);
    assert.doesNotMatch(end(root).out, /spec-reviewer/);
    // A file that does not exist outside .reports of the artifact folder exits 3.
    const other = path.join(tmp, `results-${++folders}`, '.reports');
    fs.mkdirSync(other, { recursive: true });
    for (const one of [path.join(root, 'spec-reviewer-4.md'),
      path.join(other, 'spec-reviewer-1.md'), path.join(root, 'sub', '.reports', 'x-1.md')]) {
      const result = check(one);
      assert.equal(result.status, 3, one);
      assert.match(result.lines[0], /^Name a report file under \.reports of the artifact folder\./);
    }
    // A .reports folder that is a link to another folder exits 3 too.
    const linked = path.join(tmp, `results-${++folders}`);
    fs.mkdirSync(linked);
    fs.symlinkSync(other, path.join(linked, '.reports'));
    const result = call({ cwd: tmp, artifacts: [linked], plugin: PLUGIN },
      ['report', 'spec-reviewer', path.join(linked, '.reports', 'spec-reviewer-1.md')]);
    assert.equal(result.status, 3);
  });

test('report: the guardrails of each read-only agent allow its report file', () => {
  const allowed = 'You read only, and write only one file: your report, at the path that the ' +
    'run gives.';
  const agents = fs.readdirSync(MODULES, { recursive: true })
    .filter((file) => /(^|\/)agents\/[^/]+\.md$/.test(file));
  let readOnly = 0;
  for (const file of agents) {
    const agent = fs.readFileSync(path.join(MODULES, file), 'utf8');
    if (!/^tools:.*\bWrite\b/m.test(agent)) continue;
    const guardrails = agent.split('\n## Guardrails\n')[1].split('\n## ')[0].replace(/\s+/g, ' ');
    assert.doesNotMatch(guardrails, /you write no file|you write, /i, file);
    if (!/^writes: \[\]$/m.test(agent)) continue;
    readOnly += 1;
    assert.ok(guardrails.includes(allowed), file);
  }
  assert.ok(readOnly > 0);
});

test('report: the agent writes its report file, or the session copies the report it returned',
  () => {
    const text = (file) => fs.readFileSync(path.join(MODULES, file), 'utf8').replace(/\s+/g, ' ');
    const line = '"When a tool of yours writes files, write the report that you return, whole ' +
      'and unchanged, as a new file at <path> before you return, also when you stop as ' +
      'blocked. Your agent file may say to write no file, or only other files: this report ' +
      'file is the one exception."';
    for (const file of ['core/skills/running-a-workflow/SKILL.md',
      'software-factory/skills/workflow-analyze-request/SKILL.md']) {
      const skill = text(file);
      assert.ok(skill.includes(line), file);
      // The session runs report first, and writes the report only on report's word.
      if (file.startsWith('core/')) {
        assert.ok(skill.includes('run `checks.cjs report <agent> <that file>`. When its last ' +
          'line ends with "then run report again.", write the report that the agent returned ' +
          'to that file, whole and unchanged, and run `report` again.'), file);
      }
      assert.doesNotMatch(skill, /the file is not that report|Your report file differs/, file);
      assert.doesNotMatch(skill, /missing or at fault|when that file does not exist/i, file);
      assert.ok(skill.includes('and a report that its agent did not write'), file);
      assert.doesNotMatch(skill, /You write no report|Claude Code and Codex/, file);
    }
    for (const file of ['software-factory/skills/workflow-implement-fast-track/SKILL.md',
      'software-factory/skills/workflow-implement-plan/SKILL.md',
      'software-factory/skills/workflow-record-demos/SKILL.md',
      'browser-screens/skills/scripting-demos/SKILL.md']) {
      assert.doesNotMatch(text(file), /Write its (text )?report to/, file);
    }
    // report records the file the same way, whoever wrote it: the agent wrote the
    // first, and for the second the agent wrote none, so the session wrote the report that the
    // agent returned.
    const root = path.join(tmp, `results-${++folders}`);
    passes(reportIn(root, 'spec-reviewer', 'spec-reviewer-1.md', CLEAN));
    const copy = path.join(root, '.reports', 'spec-reviewer-2.md');
    assert.equal(fs.existsSync(copy), false);
    passes(reportIn(root, 'spec-reviewer', 'spec-reviewer-2.md', CLEAN));
    const stored = JSON.parse(fs.readFileSync(path.join(root, '.reports', 'results.json'), 'utf8'));
    assert.deepEqual(stored.reports.map((one) => one.file),
      ['spec-reviewer-1.md', 'spec-reviewer-2.md']);
  });

test('report: record calls in parallel processes lose no entry of results.json', async () => {
  const { spawn } = require('node:child_process');
  const reports = path.join(__dirname, '../modules/core/skills/running-a-workflow/lib/reports.cjs');
  const root = path.join(tmp, `results-${++folders}`);
  fs.mkdirSync(path.join(root, '.reports'), { recursive: true });
  const PROCESSES = 8;
  const CALLS = 6;
  // Each process waits for the same start time, so that the calls overlap.
  const start = Date.now() + 500;
  const code = (agent) => `const { record } = require(${JSON.stringify(reports)});
while (Date.now() < ${start});
for (let at = 1; at <= ${CALLS}; at += 1) {
  record({}, ${JSON.stringify(root)}, '${agent}', '${agent}-' + at + '.md', 'text ' + at, false);
}`;
  const agents = Array.from({ length: PROCESSES }, (_, at) => `reviewer-${at + 1}`);
  const runs = await Promise.all(agents.map((agent) => new Promise((resolve) => {
    const proc = spawn(process.execPath, ['-e', code(agent)],
      { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    proc.stdout.on('data', (data) => { out += data; });
    proc.stderr.on('data', (data) => { out += data; });
    proc.on('close', (status) => resolve({ status, out }));
  })));
  for (const run of runs) assert.equal(run.status, 0, run.out);
  const stored = JSON.parse(fs.readFileSync(path.join(root, '.reports', 'results.json'), 'utf8'));
  assert.deepEqual(stored.reports.map((one) => one.file).sort(), agents.flatMap((agent) =>
    Array.from({ length: CALLS }, (_, at) => `${agent}-${at + 1}.md`)).sort());
  assert.equal(fs.existsSync(path.join(root, '.reports', 'results.json.lock')), false);
});

test('report: a lock of a process that no longer runs is taken over', () => {
  const { spawnSync } = require('node:child_process');
  const root = path.join(tmp, `results-${++folders}`);
  const lock = path.join(root, '.reports', 'results.json.lock');
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  const dead = spawnSync(process.execPath, ['-e', '']).pid;
  assert.throws(() => process.kill(dead, 0), { code: 'ESRCH' });
  fs.writeFileSync(lock, String(dead));
  passes(reportIn(root, 'spec-reviewer', 'spec-reviewer-1.md', CLEAN));
  assert.deepEqual(fs.readdirSync(path.dirname(lock)).filter((name) => name.includes('.lock')),
    []);
  const stored = JSON.parse(fs.readFileSync(path.join(root, '.reports', 'results.json'), 'utf8'));
  assert.deepEqual(stored.reports.map((one) => one.file), ['spec-reviewer-1.md']);
});

test('withLock: 8 processes on a lock of a dead process never hold it at once', async () => {
  const { spawn, spawnSync } = require('node:child_process');
  const base = path.join(__dirname, '../modules/core/skills/running-a-workflow/lib/base.cjs');
  const PROCESSES = 8;
  const ROUNDS = 15;
  for (let round = 0; round < ROUNDS; round += 1) {
    const root = path.join(tmp, `lock-${++folders}`);
    fs.mkdirSync(root);
    const file = path.join(root, 'count.json');
    const holder = path.join(root, 'holder');
    fs.writeFileSync(file, '0');
    const dead = spawnSync(process.execPath, ['-e', '']).pid;
    fs.writeFileSync(`${file}.lock`, String(dead));
    // Each process waits for the same start time. Its work makes holder with the flag wx,
    // which throws when another process holds the lock too, and adds 1 to the count.
    const at = Date.now() + 400;
    const code = `const fs = require('node:fs');
const { withLock } = require(${JSON.stringify(base)});
while (Date.now() < ${at});
withLock({}, ${JSON.stringify(file)}, 'starts', () => {
  fs.closeSync(fs.openSync(${JSON.stringify(holder)}, 'wx'));
  const count = Number(fs.readFileSync(${JSON.stringify(file)}, 'utf8'));
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2);
  fs.writeFileSync(${JSON.stringify(file)}, String(count + 1));
  fs.rmSync(${JSON.stringify(holder)});
});`;
    const runs = await Promise.all(Array.from({ length: PROCESSES }, () =>
      new Promise((resolve) => {
        const proc = spawn(process.execPath, ['-e', code], { stdio: ['ignore', 'pipe', 'pipe'] });
        let out = '';
        proc.stderr.on('data', (data) => { out += data; });
        proc.on('close', (status) => resolve({ status, out }));
      })));
    assert.deepEqual(runs.filter((one) => one.status !== 0), [], `round ${round + 1}`);
    assert.equal(fs.readFileSync(file, 'utf8'), String(PROCESSES), `round ${round + 1}`);
    assert.deepEqual(fs.readdirSync(root), ['count.json']);
  }
});

test('report: exits 3 within the wait on an old lock of a live pid or with no pid', () => {
  const { plainLine } = require('../modules/core/skills/running-a-workflow/lib/base.cjs');
  const root = path.join(tmp, `results-${++folders}`);
  const lock = path.join(root, '.reports', 'results.json.lock');
  const file = path.join(root, '.reports', 'spec-reviewer-1.md');
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  fs.writeFileSync(file, CLEAN);
  // A lock that a live holder may still have stays, also when it is old: the id of a process
  // that runs, and text that is no process id. After the wait, report exits 3.
  const old = new Date(Date.now() - 60000);
  const WAIT = 200;
  for (const text of [String(process.pid), 'no-pid']) {
    fs.writeFileSync(lock, text);
    fs.utimesSync(lock, old, old);
    const begin = Date.now();
    const result = call({ cwd: tmp, artifacts: [root], plugin: PLUGIN, lockWait: WAIT },
      ['report', 'spec-reviewer', file]);
    assert.ok(Date.now() - begin < WAIT + 1000, text);
    assert.equal(result.status, 3, result.out);
    assert.deepEqual(result.lines.slice(0, 2), [
      'Report to a member: checks.cjs report cannot run, because its lock file still exists.',
      `  ${plainLine(`${lock} still exists after 0.2 s of tries.`)}`,
    ]);
    assert.equal(fs.readFileSync(lock, 'utf8'), text);
    assert.equal(fs.existsSync(path.join(root, '.reports', 'results.json')), false);
  }
});

test('report: exits 3 after the wait on a new lock of a live process, and records nothing', () => {
  const { plainLine } = require('../modules/core/skills/running-a-workflow/lib/base.cjs');
  const root = path.join(tmp, `results-${++folders}`);
  const lock = path.join(root, '.reports', 'results.json.lock');
  const file = path.join(root, '.reports', 'spec-reviewer-1.md');
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  fs.writeFileSync(file, CLEAN);
  for (const text of [String(process.pid), '']) {
    fs.writeFileSync(lock, text);
    const result = call({ cwd: tmp, artifacts: [root], plugin: PLUGIN, lockWait: 50 },
      ['report', 'spec-reviewer', file]);
    assert.equal(result.status, 3, result.out);
    assert.deepEqual(result.lines.slice(0, 2), [
      'Report to a member: checks.cjs report cannot run, because its lock file still exists.',
      `  ${plainLine(`${lock} still exists after 0.05 s of tries.`)}`,
    ]);
    assert.equal(fs.readFileSync(lock, 'utf8'), text);
    assert.equal(fs.existsSync(path.join(root, '.reports', 'results.json')), false);
  }
});

test('runId reads qory.run_id of inputs.json in the harness home, and fails closed', () => {
  // Catches: a reader that counts a missing home, or an inputs.json without run_id, as a
  // session outside a run, or that reads QORY_RUN_ID, which an agent can set.
  const lib = path.join(MODULES, 'core/skills/running-a-workflow/lib');
  const { runId } = require(path.join(lib, 'run-id.cjs'));
  const { Missing } = require(path.join(lib, 'base.cjs'));
  const env = { QORY_RUN_ID: 'run-decoy' };
  const home = () => {
    const folder = path.join(tmp, `run-home-${++folders}`);
    fs.mkdirSync(path.join(folder, 'modules'), { recursive: true });
    fs.symlinkSync(path.join(MODULES, 'core'), path.join(folder, 'modules', 'core'));
    return folder;
  };
  const plugin = (folder) => path.join(folder, 'modules', 'core');
  // read returns the run id, or the lines of the Missing that runId throws.
  const read = (io) => {
    try {
      return runId(io, 'lock');
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      return [error.message, ...error.more];
    }
  };
  const WALK = ['Run lock in a session that qory launched: this checks.cjs is in no harness ' +
    'home.'];
  assert.deepEqual(read({ env }), WALK);
  assert.deepEqual(read({ env, plugin: SOURCE_PLUGIN }), WALK);
  const outside = home();
  assert.equal(read({ env, plugin: plugin(outside) }), null);
  const fault = (why) => ['Restore $QORY_HARNESS_HOME/inputs.json as qory wrote it, then lock ' +
    'again.', `${why}, so the start of the run is unknown.`];
  const cases = [
    [JSON.stringify({ qory: { run_id: 'run-7' } }), 'run-7'],
    ['{', fault('inputs.json is no valid JSON')],
    ['[]', fault('inputs.json is no JSON object')],
    ['{}', fault('inputs.json has no member qory, which qory writes')],
    ['{"qory": 5}', fault('qory in inputs.json is a number, not a map')],
    ['{"qory": null}', fault('qory in inputs.json is null, not a map')],
    ...[{}, { run_id: '' }, { run_id: 7 }, { run_id: null }].map((qory) => [
      JSON.stringify({ qory }), fault('inputs.json has no member qory.run_id, which qory writes')]),
  ];
  for (const [text, expected] of cases) {
    const folder = home();
    fs.writeFileSync(path.join(folder, 'inputs.json'), text);
    assert.deepEqual(read({ env, plugin: plugin(folder) }), expected, text);
  }
  const linked = home();
  fs.symlinkSync(path.join(tmp, 'no-such-inputs.json'), path.join(linked, 'inputs.json'));
  assert.deepEqual(read({ env, plugin: plugin(linked) }), fault('inputs.json is a link'));
  const folder = home();
  fs.mkdirSync(path.join(folder, 'inputs.json'));
  assert.deepEqual(read({ env, plugin: plugin(folder) }), fault('inputs.json is no regular file'));
  const large = home();
  fs.writeFileSync(path.join(large, 'inputs.json'), JSON.stringify({ qory: { run_id: 'run-7',
    pad: 'x'.repeat(16 * 1024 * 1024) } }));
  assert.deepEqual(read({ env, plugin: plugin(large) }),
    fault('inputs.json has more than 16777216 bytes'));
  // The reader of inputs.json that a skill adds to the registry comes first, for a home with
  // the file: its lines for a file that it cannot read, else the reasons above. A home with
  // no file loads no registry.
  const loads = [];
  const registry = (lines) => () => {
    loads.push(lines);
    return { inputs: () => lines };
  };
  const reader = ['Start the run again.', 'inputs.json is no JSON.'];
  const broken = home();
  fs.writeFileSync(path.join(broken, 'inputs.json'), '{');
  assert.deepEqual(read({ env, plugin: plugin(broken), registry: registry(reader) }), reader);
  assert.deepEqual(read({ env, plugin: plugin(broken), registry: registry(null) }),
    fault('inputs.json is no valid JSON'));
  assert.equal(read({ env, plugin: plugin(outside), registry: registry(reader) }), null);
  assert.equal(loads.length, 2);
});

test('end: does nothing outside a run', () => {
  const root = fixture(['spec.md', '## Background', IMAGE_SPEC]);
  started(root, {});
  // A harness home with no inputs.json is outside a run, though QORY_RUN_ID is set.
  const outside = end(root, RUN_ENV, PLUGIN);
  passes(outside);
  assert.deepEqual(outside.lines, ['Checked nothing: the session runs outside a run that qory ' +
    'started.']);
  // No harness home, or an inputs.json without run_id, is no session outside a run: end exits 3
  // with the fix.
  const homeless = end(root, RUN_ENV, SOURCE_PLUGIN);
  assert.equal(homeless.status, 3, homeless.out);
  assert.deepEqual(homeless.lines.slice(0, 1), ['Run end in a session that qory launched: this ' +
    'checks.cjs is in no harness home.']);
  const unset = end(root, RUN_ENV, composed.runHome(path.join(tmp, `unset-${++folders}`),
    { run_id: undefined }));
  assert.equal(unset.status, 3, unset.out);
  assert.deepEqual(unset.lines.slice(0, 2), ['Restore $QORY_HARNESS_HOME/inputs.json as qory ' +
    'wrote it, then end again.', '  inputs.json has no member qory.run_id, which qory writes, so ' +
    'the start of the run is unknown.']);
  // A home with run_id is a run, though QORY_RUN_ID is not set.
  const env = { ...RUN_ENV };
  delete env.QORY_RUN_ID;
  fails(end(root, env), /^Fix the \d+ findings? of the spec draft/);
  const none = end(path.join(tmp, 'no-folder'));
  passes(none);
  assert.match(none.lines.at(-1), /^Checked nothing: .* does not exist/);
  // In a run, a folder with no starts.json is checked too.
  fs.rmSync(path.join(root, '.reports'), { recursive: true });
  fails(end(root), /^Fix the \d+ findings? of the spec draft/);
  assert.equal(call({ cwd: tmp }, ['end']).status, 2);
  assert.equal(call({ cwd: tmp }, ['end', root, 'x']).status, 2);
});

// A point run_again, as a run writes it on a failure.
const AGAIN_POINT = { text: 'The run could not run its checks script.',
  action: 'run_again' };

test('end: a run that ended with points.json records the verdict escalate, also when it fails', () => {
  const root = fixture(['spec.md', '## Background', IMAGE_SPEC]);
  started(root, { 'write-requirements-1-spec-reviewer': 1 });
  const points = path.join(root, 'points.json');
  write(root, 'points.json', [AGAIN_POINT]);
  older(root);
  const { args, env } = stub();
  const ended = end(root, env);
  passes(ended);
  assert.equal(ended.lines.at(-1), 'Checked points.json: the run ended with it, and qory run ' +
    'verdict escalate exited with 0: Recorded the verdict escalate.');
  assert.deepEqual(verdicts(args), [`run verdict escalate --points ${points}`]);
  assert.equal(fs.existsSync(path.join(root, '.reports', 'end.json')), false);
  const failing = stub(1);
  const again = end(root, failing.env);
  passes(again);
  assert.match(again.lines.at(-1), /, and qory run verdict escalate exited with 1: Recorded/);
});

test('end starts each call of qory through the spawn option of the script', () => {
  const root = fixture();
  started(root, {});
  write(root, 'points.json', [AGAIN_POINT]);
  older(root);
  const qory = stub();
  const routed = shSpawn(tmp);
  passes(call({ cwd: tmp, plugin: RUN_PLUGIN, env: qory.env, spawn: routed }, ['end', root]));
  assert.deepEqual(routed.started.map(([file, ...args]) => [file, ...args.slice(0, 3)]),
    [['work-item', 'show'], ['artifact', 'pull', 'verdict'], ['run', 'verdict', 'escalate']]
      .map((args) => [path.join(qory.bin, 'qory'), ...args]));
});

test('end: a runtime that starts no agents ends the run with escalate and its point', () => {
  // The text and the fix of the point, as running-a-workflow lists them under "Failures".
  const skill = fs.readFileSync(path.join(MODULES, 'core/skills/running-a-workflow/SKILL.md'),
    'utf8').replace(/\s+/g, ' ');
  const lines = new RegExp('When your runtime cannot start agents, .*? Its text ' +
    'is "([^"]+)":.*?Its `fix` is "([^"]+)"').exec(skill);
  assert.ok(lines, 'running-a-workflow lists no point for a runtime that starts no agents');
  const point = { text: lines[1].replace('<agent>', 'questions writer')
    .replace('<runtime>', 'Sample CLI'), action: 'run_again', fix: lines[2] };
  assert.equal(point.text, 'The questions writer did not start on Sample CLI, which starts ' +
    'no agents.');
  assert.equal(point.fix, 'Ask an owner or admin of your organisation to choose a runtime ' +
    'that starts agents in Workspace settings > Model.');
  // The session starts no agent, writes points.json, checks it and ends.
  const root = fixture();
  started(root, {});
  const points = path.join(root, 'points.json');
  write(root, 'points.json', [point]);
  older(root);
  passes(check(root, 'points', points));
  const { args, env } = stub();
  const ended = end(root, env);
  passes(ended);
  assert.equal(ended.lines.at(-1), 'Checked points.json: the run ended with it, and qory run ' +
    'verdict escalate exited with 0: Recorded the verdict escalate.');
  assert.deepEqual(verdicts(args), [`run verdict escalate --points ${points}`]);
  assert.deepEqual(JSON.parse(fs.readFileSync(points, 'utf8')), [point]);
});

test('end: a points.json that breaks its rules is a finding, and its third check keeps the good points', () => {
  const root = fixture();
  started(root, {});
  // Point 2 has the id of a question that is not open: q1 is answered in the testdata.
  const answer = { text: 'The spec does not say who sees the new price.', action: 'answer',
    question: 'q3' };
  write(root, 'points.json', [answer, { ...answer, question: 'q1' }, AGAIN_POINT]);
  older(root);
  const { args, env } = stub();
  const first = end(root, env);
  fails(first, /^Fix the 1 finding of points\.json in the lines after this one:$/);
  fails(first, /^Set the question of point 2 to the id of an open question in questions\.json\. "q1" is none\.$/);
  assert.match(first.lines.at(-1), /; check 1 of 3\. /);
  assert.deepEqual(verdicts(args), []);
  fs.writeFileSync(path.join(root, '.reports', 'end.json'), JSON.stringify({ failures: 2 }));
  older(root);
  const third = end(root, env);
  passes(third);
  assert.match(third.lines.at(-1),
    /; check 3 of 3, so the run ends: added 1 point to points\.json, and qory run verdict/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'points.json'), 'utf8')), [
    answer,
    AGAIN_POINT,
    { text: 'The run left out 1 point that broke the rules for points.', action: 'run_again' },
  ]);
  // The points pass now, so the next end records the verdict with them.
  older(root);
  assert.match(end(root, env).lines.at(-1), /^Checked points\.json: the run ended with it/);
  assert.equal(verdicts(args).length, 2);
});

// The third failed check is a fault of the factory, not a decision for a member: with an
// outbox folder, it stops the run with fault.json in place of the points, also beside the
// points that the session wrote for a member, which wait until the run is fixed.
test('end: with an outbox, the third failed check stops the run beside points of the session', () => {
  const root = fixture();
  started(root, {});
  const answer = { text: 'The spec does not say who sees the new price.', action: 'answer',
    question: 'q3' };
  const list = [answer, { ...answer, question: 'q1' }, AGAIN_POINT];
  write(root, 'points.json', list);
  older(root);
  const inputs = path.join(tmp, `inputs-${++folders}`, 'inputs.json');
  const outbox = path.join(path.dirname(inputs), '.qory', 'outbox');
  fs.mkdirSync(outbox, { recursive: true });
  composed.writeInputs(inputs, { qory: { run_id: 'run-1', harness_extensions: {}, outbox } });
  const { args, env } = stub();
  const run = () => call({ cwd: tmp, plugin: RUN_PLUGIN, env }, ['end', root, '--inputs', inputs]);
  const first = run();
  fails(first, /^Fix the 1 finding of points\.json in the lines after this one:$/);
  assert.match(first.lines.at(-1), /; check 1 of 3\. Fix them, then end again\. At check 3, the run stops with fault\.json\.$/);
  fs.writeFileSync(path.join(root, '.reports', 'end.json'), JSON.stringify({ failures: 2 }));
  older(root);
  const third = run();
  passes(third);
  assert.match(third.lines.at(-1), /; check 3 of 3, so the run stops: wrote fault\.json in the outbox, and the session ends with no verdict\.$/);
  assert.match(JSON.parse(fs.readFileSync(path.join(outbox, 'fault.json'), 'utf8')).reason,
    /^The run stopped at the end check, because the session could not fix this in 3 checks: Fix the 1 finding of points\.json/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'points.json'), 'utf8')), list);
  assert.deepEqual(verdicts(args), []);
});

test('end: an Explore run that escalates with a run_again point and answer points', () => {
  // As after review findings that Explore could not settle: the first point run_again, and
  // an answer point for the open question that a person finding became.
  const root = fixture();
  started(root, {});
  const answer = { text: 'The proposal does not say who sees the new price.',
    action: 'answer', question: 'q3' };
  const first = { text: 'The run could not settle its review findings, so it pushed no ' +
    'proposal.', action: 'run_again' };
  write(root, 'points.json', [first, answer]);
  older(root);
  const { args, env } = stub();
  assert.match(end(root, env).lines.at(-1), /^Checked points\.json: the run ended with it, and qory run verdict/);
  assert.equal(verdicts(args).length, 1);
  // A draft after points.json that breaks its rules: the third check keeps both points.
  fs.appendFileSync(path.join(root, 'spec.md'), '\n![a](b.png)\n');
  fs.writeFileSync(path.join(root, '.reports', 'end.json'), JSON.stringify({ failures: 2 }));
  passes(end(root, env));
  const points = JSON.parse(fs.readFileSync(path.join(root, 'points.json'), 'utf8'));
  assert.deepEqual(points.slice(0, 2), [first, answer]);
  assert.equal(points.length, 3);
});

test('end: points.json older than a report or a draft ends nothing, as under Shape', () => {
  const root = fixture(['spec.md', '## Background', IMAGE_SPEC]);
  started(root, { 'write-requirements-1-spec-reviewer': 1 });
  write(root, 'points.json', [AGAIN_POINT]);
  older(root);
  const { args, env } = stub();
  // A report after points.json, with no stored verdict: the run went on, so end checks it.
  passes(reportIn(root, 'spec-reviewer', 'spec-reviewer-1.md', CLEAN));
  fails(end(root, env), /^Fix the \d+ findings? of the spec draft/);
  older(root);
  // A draft after points.json.
  fs.appendFileSync(path.join(root, 'spec.md'), '\nOne more line.\n');
  const second = end(root, env);
  fails(second, /^Fix the \d+ findings? of the spec draft/);
  assert.match(second.lines.at(-1), /; check 2 of 3\. /);
  assert.deepEqual(verdicts(args), []);
  // The third check adds its point after the points that were there.
  assert.match(end(root, env).lines.at(-1),
    /; check 3 of 3, so the run ends: added 1 point to points\.json, and qory run verdict/);
  const points = JSON.parse(fs.readFileSync(path.join(root, 'points.json'), 'utf8'));
  assert.deepEqual(points[0], AGAIN_POINT);
  assert.match(points[1].text, /^The draft of the spec breaks \d+ format rules?\.$/);
  assert.equal(verdicts(args).length, 1);
  // Nothing after points.json: the run ended there.
  older(root);
  fs.utimesSync(path.join(root, 'points.json'), new Date(), new Date());
  assert.match(end(root, env).lines.at(-1), /^Checked points\.json: the run ended with it/);
  assert.equal(verdicts(args).length, 2);
});

// verdictIndex returns an index.json with version 1 of verdict by another run, and each
// version of numbers by the run runId: version 2 when numbers is empty.
function verdictIndex(runId, ...numbers) {
  return { artifacts: [{ type: 'verdict', name: 'main', versions: [
    { id: 'av_1', number: 1, writer: { kind: 'run', run_id: 'run_other' } },
    ...(numbers.length ? numbers : [2]).map((number) => ({ id: `av_${number}`, number,
      writer: { kind: 'run', run_id: runId } })),
  ] }] };
}

// trackQory returns a stub qory whose pull has version 2 of verdict by this run, with body as
// its verdict.json.
function trackQory(body) {
  const qory = stub(0, { runId: 'run_9f4n2', index: verdictIndex('run_9f4n2') });
  const dir = path.join(qory.bin, 'store', 'verdict', 'main', 'v2');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'verdict.json'), JSON.stringify(body));
  return qory;
}

test('end: a stored verdict of this run: end checks nothing', () => {
  // As under Shape: a spec draft that fails, a planner report after points.json, and the
  // verdict.
  const root = fixture(['spec.md', '## Background', IMAGE_SPEC]);
  started(root, { 'write-requirements-1-spec-reviewer': 1 });
  write(root, 'points.json', [AGAIN_POINT]);
  older(root);
  fs.writeFileSync(path.join(root, '.reports', 'shape-planner-1.md'), CLEAN);
  const mine = trackQory({ verdict: 'escalate' });
  for (const failures of [0, 2]) {
    fs.writeFileSync(path.join(root, '.reports', 'end.json'), JSON.stringify({ failures }));
    const result = end(root, mine.env);
    passes(result);
    assert.deepEqual(result.lines, ['Checked nothing: the run has points.json and stored ' +
      'version 2 of verdict, so it has ended.']);
  }
  assert.equal(fs.readFileSync(path.join(root, 'points.json'), 'utf8'),
    JSON.stringify([AGAIN_POINT]));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, '.reports', 'end.json'), 'utf8')),
    { failures: 2 });
  assert.deepEqual(verdicts(mine.args), []);
  assert.ok(!fs.readFileSync(mine.args, 'utf8').includes('--version'));
});

test('end: points.json beside a stored verdict passed ends nothing and keeps no point', () => {
  // As under Shape after a follow that settled a small workflow's stop: points.json is left
  // from that stop, and the run recorded passed. end checks the drafts and reports.
  const root = fixture(['spec.md', '## Background', IMAGE_SPEC]);
  started(root, { 'write-requirements-1-spec-reviewer': 1 });
  write(root, 'points.json', [AGAIN_POINT]);
  older(root);
  fs.writeFileSync(path.join(root, '.reports', 'shape-planner-1.md'), CLEAN);
  const mine = trackQory({ verdict: 'passed', track: STANDARD });
  const result = end(root, mine.env);
  fails(result, /^Fix the \d+ findings? of the spec draft/);
  assert.match(result.lines.at(-1), /; check 1 of 3\. /);
  assert.deepEqual(verdicts(mine.args), []);
  // At the third failed check, points.json has the points of end alone, not the old one.
  fs.writeFileSync(path.join(root, '.reports', 'end.json'), JSON.stringify({ failures: 2 }));
  passes(end(root, mine.env));
  const points = JSON.parse(fs.readFileSync(path.join(root, 'points.json'), 'utf8'));
  assert.ok(points.length > 0);
  assert.ok(points.every((point) => point.text !== AGAIN_POINT.text));
});

// A request to go back is a recorded verdict as any other: the session ended through "Points".
test('end: points.json beside a verdict changes-requested with a go_back point has ended', () => {
  const root = fixture();
  // The run drafts no proposal, as a run of Build: a verdict that is not escalate is compared
  // with the track of a proposal draft.
  for (const file of ['proposal.md', 'sources.json', 'delayed-order-reply.svg']) {
    fs.rmSync(path.join(root, file));
  }
  started(root, {});
  older(root);
  const point = { text: 'AC-3, "The reply states the hours", cannot be met as approved: the ' +
    'reply has no such field.', action: 'go_back' };
  write(root, 'points.json', [point]);
  const went = trackQory({ verdict: 'changes-requested', points: [point] });
  const result = end(root, went.env);
  assert.equal(result.status, 0, result.out);
  assert.deepEqual(result.lines, ['Checked nothing: the run has points.json and stored ' +
    'version 2 of verdict, so it has ended.']);
  assert.deepEqual(verdicts(went.args), []);
});

test('end: points.json beside a verdict passed: the track is still compared', () => {
  const root = fixture();
  started(root, {});
  write(root, 'points.json', [AGAIN_POINT]);
  older(root);
  const fast = trackQory({ verdict: 'passed', track: FAST_TRACK });
  const result = end(root, fast.env);
  fails(result, /^Record the verdict again with --track standard\. The verdict has the track "fast-track"/);
  assert.match(result.out, /^Fix the 1 finding of the proposal draft/m);
  assert.match(result.lines.at(-1), /: 2 findings; check 1 of 3\. /);
  assert.deepEqual(verdicts(fast.args), []);
  // An escalate verdict compares no track.
  assert.equal(end(root, trackStub({ verdict: 'escalate' })).lines.at(-1), 'Checked nothing: ' +
    'the run has points.json and stored version 2 of verdict, so it has ended.');
  // With a failed lookup, the run ends with points.json and the verdict escalate, which needs
  // no track.
  const unread = stub(0, { runId: 'run_9f4n2', index: verdictIndex('run_9f4n2') });
  assert.match(end(root, unread.env).lines.at(-1), /^Checked points\.json: the run ended with it/);
  assert.equal(verdicts(unread.args).length, 1);
});

test('end: in a run, a failed lookup of the verdict is a finding when a draft needs it', () => {
  const draft = () => {
    const root = fixture();
    started(root, {});
    return root;
  };
  // A stub whose pull of version 2 of verdict by --version fails as well.
  const failedPull = stub(0, { index: verdictIndex('run_9f4n2') });
  const script = path.join(failedPull.bin, 'qory');
  fs.writeFileSync(script, fs.readFileSync(script, 'utf8').replace("'run verdict'*)",
    "'artifact pull verdict --version 2') exit 1;;\n'run verdict'*)"));
  for (const [qory, why] of [
    [stub(0, { runId: null }), 'qory work-item show exited 1'],
    [stub(0, { index: null }), 'qory artifact pull verdict exited 1'],
    // A version whose verdict.json cannot be read.
    [stub(0, { index: verdictIndex('run_9f4n2') }), '.*/verdict/main/v2/verdict\\.json cannot be read'],
    [failedPull, '.*/verdict/main/v2/verdict\\.json cannot be read'],
  ]) {
    const result = end(draft(), qory.env);
    fails(result, new RegExp(`^Run end again: the lookup of the run's verdict failed\\. ${why}\\.$`));
    assert.match(result.lines.at(-1), /: 1 finding; check 1 of 3\. /);
  }
  assert.ok(fs.readFileSync(failedPull.args, 'utf8').split('\n')
    .includes('artifact pull verdict --version 2'));
  // The third failed check ends the run with its point.
  const root = draft();
  fs.writeFileSync(path.join(root, '.reports', 'end.json'), JSON.stringify({ failures: 2 }));
  const failed = stub(0, { runId: null });
  passes(end(root, failed.env));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'points.json'), 'utf8')),
    [{ text: 'The run cannot read the verdict that it recorded.', action: 'run_again' }]);
  assert.equal(verdicts(failed.args).length, 1);
  // With no proposal.md, no draft needs the verdict: end looks nothing up.
  const spec = draft();
  fs.rmSync(path.join(spec, 'proposal.md'));
  const none = stub(0, { runId: null });
  assert.equal(end(spec, none.env).lines.filter((line) => /^Run end again/.test(line)).length, 0);
  assert.equal(fs.existsSync(none.args), false);
});

test('end: a verdict that the pull with no version did not fetch is pulled by its version', () => {
  // The pull with no --version fetches an older input verdict: the store has only index.json.
  const qory = stub(0, { runId: 'run_9f4n2', index: verdictIndex('run_9f4n2') });
  const store = path.join(qory.bin, 'versioned');
  fs.mkdirSync(path.join(store, 'verdict', 'main', 'v2'), { recursive: true });
  fs.writeFileSync(path.join(store, 'verdict', 'main', 'v2', 'verdict.json'),
    JSON.stringify({ verdict: 'escalate' }));
  const script = path.join(qory.bin, 'qory');
  fs.writeFileSync(script, fs.readFileSync(script, 'utf8').replace("'run verdict'*)",
    `'artifact pull verdict --version 2') echo '${store}/'; exit 0;;\n'run verdict'*)`));
  const root = fixture();
  started(root, {});
  write(root, 'points.json', [AGAIN_POINT]);
  older(root);
  const result = end(root, qory.env);
  passes(result);
  assert.deepEqual(result.lines, ['Checked nothing: the run has points.json and stored ' +
    'version 2 of verdict, so it has ended.']);
  assert.ok(fs.readFileSync(qory.args, 'utf8').split('\n')
    .includes('artifact pull verdict --version 2'));
  assert.deepEqual(verdicts(qory.args), []);
});

test('end: a forged work item in the cache of the run changes nothing', () => {
  // A process of an agent can write the cache: end reads the run's id from qory each time.
  const root = fixture(['spec.md', '## Background', IMAGE_SPEC]);
  started(root, {});
  const mine = trackQory({ verdict: 'passed', track: STANDARD });
  const cwd = path.join(tmp, `forged-${++folders}`);
  const cache = path.join(cwd, '.qory', 'build', 'lock-cache');
  fs.mkdirSync(cache, { recursive: true });
  fs.writeFileSync(path.join(cache, 'cache.json'), JSON.stringify({ key: 'run-1', entries: {
    'work-item': { at: Date.now(), value: JSON.stringify({ run: { id: 'run_other' } }) } } }));
  fails(call({ cwd, plugin: RUN_PLUGIN, env: mine.env }, ['end', root]),
    /^Fix the \d+ findings? of the spec draft/);
  assert.deepEqual(fs.readFileSync(mine.args, 'utf8').split('\n').filter(Boolean),
    ['work-item show', 'artifact pull verdict']);
});

test('end: a run with a verdict and no points.json is still checked', () => {
  // As after `verdict passed`: a failing spec draft and no points.json. end checks it and runs
  // no verdict. It looks up the stored verdict only for the track of proposal.md.
  const root = fixture(['spec.md', '## Background', IMAGE_SPEC]);
  started(root, {});
  const mine = trackQory({ verdict: 'passed', track: STANDARD });
  fails(end(root, mine.env), /^Fix the \d+ findings? of the spec draft/);
  assert.deepEqual(verdicts(mine.args), []);
  assert.deepEqual(fs.readFileSync(mine.args, 'utf8').split('\n').filter(Boolean),
    ['work-item show', 'artifact pull verdict']);
  fs.rmSync(path.join(root, 'proposal.md'));
  const none = stub(0, { runId: 'run_9f4n2', index: verdictIndex('run_9f4n2') });
  fails(end(root, none.env), /^Fix the \d+ findings? of the spec draft/);
  assert.equal(fs.existsSync(none.args), false);
});

// trackStub returns the env of a stub qory whose pull has version 2 of verdict by this run,
// with body as its verdict.json.
const trackStub = (body) => trackQory(body).env;

test('end: the track of the stored verdict is that of proposal.md', () => {
  const track = /^Record the verdict again with --track /;
  const lines = (result) => result.findings.filter((line) => track.test(line));
  // Each end runs in a new folder, because the third failed end of a folder ends the run.
  const standard = () => {
    const root = fixture();
    started(root, {});
    return root;
  };
  assert.deepEqual(lines(end(standard(), trackStub({ verdict: 'passed', track: STANDARD }))), []);
  assert.deepEqual(lines(end(standard(), trackStub({ verdict: 'passed', track: FAST_TRACK }))),
    ['Record the verdict again with --track standard. The verdict has the track "fast-track", and ' +
      'proposal.md the "standard" track.']);
  const missing = end(standard(), trackStub({ verdict: 'passed' }));
  fails(missing, /^Record the verdict again with --track standard\. The verdict has no track\.$/);
  assert.match(missing.out, /^Fix the 1 finding of the proposal draft/m);
  fails(end(standard(), trackStub({ verdict: 'passed', track: 'fast' })),
    /^Record the verdict again with --track standard\. The verdict's track is a string with no text id\.$/);
  // An escalate verdict, or none of this run, compares no track.
  assert.deepEqual(lines(end(standard(), trackStub({ verdict: 'escalate' }))), []);
  assert.deepEqual(lines(end(standard(), RUN_ENV)), []);
  // On the fast track, the reason is the text after "Reason: ", compared exactly.
  const fast = () => {
    const root = fastWith('docs/opening-hours.md');
    started(root, {});
    return root;
  };
  assert.deepEqual(lines(end(fast(), trackStub({ verdict: 'passed', track: FAST_TRACK }))), []);
  fails(end(fast(), trackStub({ verdict: 'passed', track: { ...FAST_TRACK, reason: 'Small.' } })),
    /^Record the verdict again with --track fast-track and --track-reason "<text after Reason:>"\. The verdict has another reason than the line "Reason: " of ## Track\.$/);
  // A fast-track proposal carries its criteria (1333): with no stored version of them, the
  // run cannot end Explore. A standard one needs none.
  const criteria = /^Push acceptance-criteria: /;
  const pushed = (result) => result.findings.filter((line) => criteria.test(line));
  assert.deepEqual(pushed(end(fast(), trackStub({ verdict: 'passed', track: FAST_TRACK }))), []);
  const bare = fast();
  fs.rmSync(path.join(bare, 'acceptance-criteria'), { recursive: true, force: true });
  const refused = end(bare, trackStub({ verdict: 'passed', track: FAST_TRACK }));
  assert.deepEqual(pushed(refused), ['Push acceptance-criteria: a fast-track proposal carries ' +
    'its criteria. The artifact folder has no version of acceptance-criteria.']);
  assert.match(refused.out, /^Fix the 1 finding of the proposal draft/m);
  const plain = standard();
  fs.rmSync(path.join(plain, 'acceptance-criteria'), { recursive: true, force: true });
  assert.deepEqual(pushed(end(plain, trackStub({ verdict: 'passed', track: STANDARD }))), []);
  // A live Tests criterion needs a targeted row with a command in ## Commands.
  const row = /^Add a targeted row with a command to ## Commands of proposal\.md\./;
  const rows = (result) => result.findings.filter((line) => row.test(line));
  const tests = fast();
  const file = path.join(tests, 'acceptance-criteria', 'main', 'v1', 'acceptance-criteria.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  data.criteria = data.criteria.map((one) => ({ ...one, check: 'Person' }));
  fs.writeFileSync(file, JSON.stringify(data));
  assert.deepEqual(rows(end(tests, trackStub({ verdict: 'passed', track: FAST_TRACK }))), []);
  data.criteria[0].check = 'Tests';
  fs.writeFileSync(file, JSON.stringify(data));
  const lacking = fast();
  fs.writeFileSync(path.join(lacking, 'acceptance-criteria', 'main', 'v1',
    'acceptance-criteria.json'), JSON.stringify(data));
  assert.deepEqual(rows(end(lacking, trackStub({ verdict: 'passed', track: FAST_TRACK }))),
    [`Add a targeted row with a command to ## Commands of proposal.md. ${data.criteria[0].id} ` +
      'has the check Tests, and Build runs its check with that command.']);
});

// Shape writes the proposal of a work item from a change request, and its gate has no tracks.
test('end: a proposal that Shape wrote needs no track in the verdict', () => {
  // ended returns the end of a session of the workflow name that wrote and reviewed a proposal.
  const ended = (name) => {
    const home = path.join(tmp, `track-of-${++folders}`);
    composed.runHome(home, { run_id: 'run-1', workflow: { name, judges: true },
      harness_extensions: {} });
    const plugin = composed.pluginAt(home, PLUGIN_FOLDER);
    const root = fixture();
    const run = (...args) => call({ cwd: tmp, artifacts: [root], plugin }, args);
    passes(run('starts', 'run-1', 'write-proposal', '2'));
    passes(run('check', 'proposal', '--inputs', path.join(home, 'inputs.json'),
      ...FILES.proposal.map((file) => path.join(root, file))));
    passes(run('starts', 'run-1', 'write-proposal-1-proposal-reviewer', '3'));
    const report = path.join(root, '.reports', 'proposal-reviewer-1.md');
    fs.writeFileSync(report, CLEAN);
    passes(run('report', 'proposal-reviewer', report));
    return end(root, trackStub({ verdict: 'passed' }), plugin);
  };
  passes(ended('write-specification'));
  assert.match(ended('analyze-request').out, /Record the verdict again with --track standard\./);
});

// sessionsQory returns a stub qory whose pull has each version of verdict by this run that
// bodies lists by number, with that body as its verdict.json. After run verdict, the pull has
// the next version too, an escalate. work-item show prints stage, when it is set.
function sessionsQory(bodies, stage = undefined) {
  const numbers = Object.keys(bodies).map(Number);
  const next = Math.max(...numbers) + 1;
  const qory = stub(0, { runId: 'run_9f4n2', index: verdictIndex('run_9f4n2', ...numbers),
    after: verdictIndex('run_9f4n2', ...numbers, next), stage });
  for (const [number, body] of Object.entries({ ...bodies, [next]: { verdict: 'escalate' } })) {
    const dir = path.join(qory.bin, 'store', 'verdict', 'main', `v${number}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'verdict.json'), JSON.stringify(body));
  }
  return qory;
}

// inSession returns the env of qory with QORY_SESSION set to number.
const inSession = (qory, number) => ({ ...qory.env, QORY_SESSION: number });
const endJson = (root) =>
  JSON.parse(fs.readFileSync(path.join(root, '.reports', 'end.json'), 'utf8'));
const ESCALATED = /^run verdict escalate --points .*\/points\.json$/;
// pointsMark returns the mark of points.json of root that end writes as left of end.json.
const pointsMark = (root) => {
  const file = path.join(root, 'points.json');
  return { sha256: require('node:crypto').createHash('sha256').update(fs.readFileSync(file))
    .digest('hex'), mtime: fs.statSync(file).mtimeMs };
};
const STOP_POINT = { text: 'The run stopped at the check of a report.', action: 'run_again' };

test('end: a verdict that an earlier session stored is no verdict of this session', () => {
  // As in a run whose session 1 stored passed as version 5, and whose session 2 ended
  // through "Points".
  const root = fixture();
  started(root, {});
  const qory = sessionsQory({ 5: { verdict: 'passed', track: STANDARD } });
  const first = end(root, inSession(qory, '1'));
  passes(first);
  assert.equal(first.lines.at(-1), 'Checked the drafts and reports at the end: 0 findings.');
  assert.deepEqual(endJson(root), { failures: 0, session: '1', verdicts: { 1: 5 } });
  older(root);
  write(root, 'points.json', [STOP_POINT]);
  const second = end(root, inSession(qory, '2'));
  passes(second);
  assert.match(second.lines.at(-1), /^Checked points\.json: the run ended with it, and qory run verdict escalate exited with 0/);
  assert.equal(verdicts(qory.args).length, 1);
  assert.match(verdicts(qory.args)[0], ESCALATED);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'points.json'), 'utf8')),
    [STOP_POINT]);
  // end.json has version 6, the escalate that end stored. Within the time of the end hook,
  // the end call of session 2 ran one work-item show, and pulled once before the verdict and
  // once after it, with the run's id of the show.
  assert.deepEqual(endJson(root), { failures: 0, session: '2', verdicts: { 1: 5, 2: 6 } });
  assert.deepEqual(fs.readFileSync(qory.args, 'utf8').split('\n').filter(Boolean).slice(2),
    ['work-item show', 'artifact pull verdict',
      `run verdict escalate --points ${path.join(root, 'points.json')}`, 'artifact pull verdict']);
  // A second end in session 2 counts version 6 as the verdict of session 2.
  assert.equal(end(root, inSession(qory, '2')).lines.at(-1), 'Checked nothing: the run has ' +
    'points.json and stored version 6 of verdict, so it has ended.');
  assert.equal(verdicts(qory.args).length, 1);
});

test('end: a points.json left beside a passed of an earlier session ends no later session', () => {
  // Session 1 stored passed as version 5, beside a points.json of an earlier step.
  const root = fixture();
  started(root, {});
  write(root, 'points.json', [STOP_POINT]);
  older(root);
  const qory = sessionsQory({ 5: { verdict: 'passed', track: STANDARD } });
  passes(end(root, inSession(qory, '1')));
  const left = pointsMark(root);
  assert.deepEqual(endJson(root), { failures: 0, session: '1', verdicts: { 1: 5 }, left });
  // Session 2 counts no version 5 and writes nothing: points.json is still left, so end checks
  // the drafts and reports and stores no verdict.
  for (let call = 0; call < 2; call++) {
    const second = end(root, inSession(qory, '2'));
    passes(second);
    assert.equal(second.lines.at(-1), 'Checked the drafts and reports at the end: 0 findings.');
  }
  assert.deepEqual(verdicts(qory.args), []);
  assert.deepEqual(endJson(root), { failures: 0, session: '2', verdicts: { 1: 5, 2: 5 }, left });
  // A points.json that session 2 writes again, with the same bytes, ends the run.
  write(root, 'points.json', [STOP_POINT]);
  assert.match(end(root, inSession(qory, '2')).lines.at(-1),
    /^Checked points\.json: the run ended with it, and qory run verdict escalate exited with 0/);
  assert.equal(verdicts(qory.args).length, 1);
});

// A round of a loop that ends changes-requested through "Points": Qory Apiary runs the next
// round as a later session of the same run, in the same artifact folder.
test('end: a points.json beside a changes-requested of an earlier session ends no later session', () => {
  const root = fixture();
  started(root, {});
  write(root, 'points.json', [STOP_POINT]);
  older(root);
  const qory = sessionsQory({ 5: { verdict: 'changes-requested', points: [STOP_POINT],
    track: STANDARD } });
  // Session 1 recorded the verdict itself: end checks nothing, sends nothing, and marks the
  // file, also at a second end of the same session.
  const ended = 'Checked nothing: the run has points.json and stored version 5 of verdict, so ' +
    'it has ended.';
  for (let call = 0; call < 2; call++) {
    const first = end(root, inSession(qory, '1'));
    passes(first);
    assert.equal(first.lines.at(-1), ended);
  }
  const left = pointsMark(root);
  assert.deepEqual(endJson(root), { failures: 0, session: '1', verdicts: { 1: 5 }, left });
  // Session 2, such as a review session or the next round, ends with no verdict and with no
  // report or draft newer than points.json: end checks the drafts and reports, and sends none
  // of the points of session 1.
  const second = end(root, inSession(qory, '2'));
  passes(second);
  assert.equal(second.lines.at(-1), 'Checked the drafts and reports at the end: 0 findings.');
  assert.deepEqual(verdicts(qory.args), []);
  // At the third failed check of session 2, its points are its own.
  const later = fixture(['spec.md', '## Background', IMAGE_SPEC]);
  started(later, {});
  write(later, 'points.json', [STOP_POINT]);
  older(later);
  passes(end(later, inSession(qory, '1')));
  for (const at of [1, 2]) {
    assert.match(end(later, inSession(qory, '2')).lines.at(-1),
      new RegExp(`; check ${at} of 3\\. `));
  }
  const third = end(later, inSession(qory, '2'));
  passes(third);
  assert.match(third.lines.at(-1), /, so the run ends: wrote 1 point to points\.json, and /);
  const points = JSON.parse(fs.readFileSync(path.join(later, 'points.json'), 'utf8'));
  assert.equal(points.length, 1);
  assert.notEqual(points[0].text, STOP_POINT.text);
  assert.equal(verdicts(qory.args).length, 1);
});

// A session of a workflow that the registry lists under ends_without_verdict, analyze-request,
// whose draft still fails its check, ends with no verdict at the third failed check: end
// writes no points.json and sends nothing, so that the loop of its stage runs it again. With a
// points.json of its own, or for a workflow that the registry does not list, end writes the
// points and sends escalate as before.
test('end: a listed workflow ends with no verdict at the third failed check', () => {
  const { loadRegistry } = require(path.join(path.dirname(SCRIPT), 'lib', 'registry.cjs'));
  const homeOf = (name) => {
    const home = path.join(tmp, `no-verdict-${++folders}`);
    composed.runHome(home, { run_id: 'run-1', workflow: { name, judges: true } });
    return composed.pluginAt(home, PLUGIN_FOLDER);
  };
  // A spec draft that fails its check, and points.json, if any, written before the draft
  // changed last.
  const folder = (points) => {
    const root = fixture(['spec.md', '## Background', IMAGE_SPEC]);
    started(root, {});
    if (points) {
      write(root, 'points.json', points);
      older(root);
      const now = new Date();
      fs.utimesSync(path.join(root, 'spec.md'), now, now);
    }
    return root;
  };
  // ends runs end three times and returns the last result.
  const ends = (root, env, plugin) => {
    for (const at of [1, 2]) {
      const result = end(root, env, plugin);
      assert.equal(result.status, 1, result.out);
      assert.match(result.lines.at(-1), new RegExp(`; check ${at} of 3\\. `));
    }
    return end(root, env, plugin);
  };
  // noProposal returns a folder of folder with no proposal in index.json: the loop of
  // analyze-request ends once the work item has one.
  const noProposal = (points) => {
    const root = folder(points);
    const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
    index.artifacts = index.artifacts.filter((one) => one.type !== 'proposal');
    fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify(index));
    return root;
  };
  const triage = homeOf('analyze-request');
  // Round 2 of 3: before the last round.
  const ROUND_2 = { round: 2, rounds: 3 };
  const root = noProposal(null);
  const qory = stub(0, { stage: ROUND_2 });
  const first = end(root, inSession(qory, '1'), triage);
  assert.match(first.lines.at(-1), /At check 3, the run ends with no verdict\.$/);
  end(root, inSession(qory, '1'), triage);
  const third = end(root, inSession(qory, '1'), triage);
  passes(third);
  assert.match(third.lines.at(-1),
    /; check 3 of 3, so the run ends with no verdict, and the next round of its loop runs it/);
  assert.deepEqual(verdicts(qory.args), []);
  assert.equal(fs.existsSync(path.join(root, 'points.json')), false);
  // A later end call of the session ends the same way.
  passes(end(root, inSession(qory, '1'), triage));
  assert.deepEqual(verdicts(qory.args), []);
  // Session 2, the next round in the same artifact folder, counts its failed checks from 0.
  const next = end(root, inSession(qory, '2'), triage);
  assert.equal(next.status, 1, next.out);
  assert.match(next.lines.at(-1), /; check 1 of 3\. /);
  assert.equal(endJson(root).session, '2');
  // A session that recorded a verdict, or whose lookup of the verdict failed, escalates at
  // check 3, as before, also in a round before the last.
  for (const [qoryOf, label] of [
    [() => sessionsQory({ 1: { verdict: 'passed' } }, ROUND_2), 'a recorded verdict'],
    [() => stub(0, { index: null, stage: ROUND_2 }), 'a failed lookup'],
  ]) {
    const recorded = noProposal(null);
    const own = qoryOf();
    const last = ends(recorded, inSession(own, '1'), triage);
    passes(last);
    assert.match(last.lines.at(-1), /, so the run ends: wrote \d+ points? to points\.json, and /,
      label);
    assert.equal(verdicts(own.args).length, 1, label);
    assert.match(verdicts(own.args)[0], ESCALATED, label);
  }
  // Without QORY_SESSION too.
  const bare = noProposal(null);
  const once = stub(0, { stage: ROUND_2 });
  passes(ends(bare, once.env, triage));
  assert.deepEqual(verdicts(once.args), []);
  assert.equal(fs.existsSync(path.join(bare, 'points.json')), false);
  // A points.json of the session is work for a member: at the third failed check, end adds
  // its point and sends escalate.
  const asked = noProposal([ANSWER]);
  const person = stub(0, { stage: ROUND_2 });
  const kept = ends(asked, inSession(person, '1'), triage);
  passes(kept);
  assert.match(kept.lines.at(-1),
    /; check 3 of 3, so the run ends: added \d+ points? to points\.json/);
  assert.equal(verdicts(person.args).length, 1);
  assert.match(verdicts(person.args)[0], ESCALATED);
  // A workflow that the registry does not list escalates, as before.
  const plan = folder(null);
  const other = stub(0, { stage: ROUND_2 });
  const planEnd = homeOf('plan-implementation');
  assert.match(end(plan, inSession(other, '1'), planEnd).lines.at(-1),
    /At check 3, the run ends with the verdict escalate\.$/);
  end(plan, inSession(other, '1'), planEnd);
  const escalated = end(plan, inSession(other, '1'), planEnd);
  passes(escalated);
  assert.match(escalated.lines.at(-1), /, so the run ends: wrote 1 point to points\.json, and /);
  assert.equal(verdicts(other.args).length, 1);
  assert.match(verdicts(other.args)[0], ESCALATED);
  // Rounds 1 and 2 of 3 end with no verdict. Round 3 of 3, the last, escalates, and so do
  // round 4 of 3, after Run another round at the limit, a round 0, a stage with no round, as
  // outside a loop, and a work item with no stage, so that a member sees what blocks.
  for (const [stage, quiet] of [[{ round: 1, rounds: 3 }, true], [ROUND_2, true],
    [{ round: 3, rounds: 3 }, false], [{ round: 4, rounds: 3 }, false],
    [{ round: 0, rounds: 3 }, false], [{ round: null, rounds: null }, false], [undefined, false]]) {
    const label = JSON.stringify(stage) || 'no stage';
    const looped = noProposal(null);
    const own = stub(0, { stage });
    const last = ends(looped, inSession(own, '1'), triage);
    passes(last);
    if (quiet) {
      assert.match(last.lines.at(-1), /, so the run ends with no verdict, /, label);
      assert.deepEqual(verdicts(own.args), [], label);
      assert.equal(fs.existsSync(path.join(looped, 'points.json')), false, label);
    } else {
      assert.match(last.lines.at(-1), /, so the run ends: wrote \d+ points? to points\.json, /,
        label);
      assert.equal(verdicts(own.args).length, 1, label);
      assert.match(verdicts(own.args)[0], ESCALATED, label);
    }
  }
  // analyze-request runs in a loop too: before the last round, its session ends with no
  // verdict, and in the last round it escalates. Its loop ends once the work item has a
  // proposal, as loop_ends_with of the registry lists: then no round follows, so it
  // escalates in round 2 too. A proposal that index.json lists with no version ends no loop.
  const explore = homeOf('analyze-request');
  for (const [stage, proposal, quiet] of [[ROUND_2, false, true],
    [{ round: 3, rounds: 3 }, false, false], [ROUND_2, true, false],
    [ROUND_2, 'no version', true]]) {
    const looped = folder(null);
    if (proposal !== true) {
      const index = JSON.parse(fs.readFileSync(path.join(looped, 'index.json'), 'utf8'));
      const listed = index.artifacts.filter((one) => one.type === 'proposal');
      assert.ok(listed.length > 0 && listed.every((one) => one.versions.length > 0));
      index.artifacts = index.artifacts.filter((one) => one.type !== 'proposal');
      if (proposal) {
        index.artifacts.push({ ...listed[0], versions: [], newest_version: null,
          approved_version: null });
      }
      write(looped, 'index.json', index);
    }
    const own = stub(0, { stage });
    passes(ends(looped, inSession(own, '1'), explore));
    const label = `${JSON.stringify(stage)}, proposal ${proposal}`;
    assert.equal(verdicts(own.args).length, quiet ? 0 : 1, label);
    assert.equal(fs.existsSync(path.join(looped, 'points.json')), !quiet, label);
  }
  // The registry of the software factory lists these two workflows.
  assert.deepEqual(loadRegistry(PLUGIN_FOLDER).ends_without_verdict, ['analyze-request']);
  assert.deepEqual(loadRegistry(PLUGIN_FOLDER).loop_ends_with,
    { 'analyze-request': 'proposal' });
});

// noPointPlugin returns the plugin folder of a new home whose inputs.json has workflow as the
// workflow of the session, with core and a skill notes. The end check of notes has one finding
// with no point, and with a file pointed in the artifact folder also one with the point
// NO_POINT_OTHER. more is the text of the other members that notes adds to the registry. It
// returns trusted too, the list for the dependency trusted of a call.
const NO_POINT_LINE = 'Record the change of q1 in the questions.';
const NO_POINT_OTHER = 'The run did not check the summary, so it could not use that work, ' +
  'and another round checks the summary again.';
function noPointPlugin(workflow, more = '', judges = true) {
  const folder = path.join(tmp, `no-point-${++folders}`);
  const plugin = path.join(folder, 'plugin');
  fs.cpSync(path.join(MODULES, 'core', 'agents'), path.join(plugin, 'agents'), { recursive: true });
  fs.cpSync(path.dirname(SCRIPT), path.join(plugin, 'skills', 'running-a-workflow'),
    { recursive: true });
  fs.mkdirSync(path.join(plugin, 'skills', 'notes'));
  fs.writeFileSync(path.join(plugin, 'skills', 'notes', 'workflow-checks.cjs'), [
    "const fs = require('node:fs');",
    "const path = require('node:path');",
    'module.exports = () => ({ types: [],',
    `  end: (io) => [{ line: ${JSON.stringify(NO_POINT_LINE)}, point: null },`,
    "    ...(fs.existsSync(path.join(io.root, 'pointed'))",
    `      ? [{ line: 'Check the summary.', point: ${JSON.stringify(NO_POINT_OTHER)} }] : [])],`,
    `  ${more} });`, ''].join('\n'));
  const home = path.join(folder, 'home');
  composed.runHome(home, { run_id: 'run-1', workflow: { name: workflow, judges } });
  return { plugin: composed.pluginAt(home, plugin),
    trusted: trusting(path.join(plugin, 'skills', 'notes')) };
}

// noPointEnd runs end on root as session 1 of qory, or with no QORY_SESSION when session is
// false, with the plugin of noPointPlugin.
const noPointEnd = (root, qory, placed, session = true) =>
  call({ cwd: tmp, env: session ? inSession(qory, '1') : qory.env, ...placed }, ['end', root]);

// A finding with no point is work of the session alone, and no member reads it. With no other
// finding, the third failed check lists its line for the session, writes no points.json and
// sends no verdict, for every workflow. With a finding that has a point, the run escalates
// with that point alone.
test('end: with no point to write, the third failed check ends with no verdict', () => {
  for (const workflow of ['write-notes', 'analyze-feedback']) {
    const placed = noPointPlugin(workflow);
    const alone = fixture();
    const qory = stub();
    const first = noPointEnd(alone, qory, placed);
    assert.equal(first.status, 1, first.out);
    assert.ok(first.lines.includes(NO_POINT_LINE), first.out);
    assert.match(first.lines.at(-1),
      /: 1 finding; check 1 of 3\. .* At check 3, end sends no verdict\.$/, first.out);
    noPointEnd(alone, qory, placed);
    const third = noPointEnd(alone, qory, placed);
    assert.equal(third.status, 0, third.out);
    assert.ok(third.lines.includes(NO_POINT_LINE), third.out);
    assert.match(third.lines.at(-1),
      /: 1 finding; check 3 of 3, so end sends no verdict\.$/, third.out);
    assert.equal(fs.existsSync(path.join(alone, 'points.json')), false, workflow);
    assert.deepEqual(verdicts(qory.args), [], workflow);
    // A later end call of the session ends the same way.
    const fourth = noPointEnd(alone, qory, placed);
    assert.equal(fourth.status, 0, fourth.out);
    assert.match(fourth.lines.at(-1), /; check 3 of 3, so end sends no verdict\.$/);
    assert.equal(fs.existsSync(path.join(alone, 'points.json')), false, workflow);
    assert.deepEqual(verdicts(qory.args), [], workflow);
  }
  const placed = noPointPlugin('write-notes');
  const mixed = fixture();
  write(mixed, 'pointed', '');
  const qory = stub();
  const first = noPointEnd(mixed, qory, placed);
  assert.match(first.lines.at(-1), /At check 3, the run ends with the verdict escalate\.$/,
    first.out);
  noPointEnd(mixed, qory, placed);
  const third = noPointEnd(mixed, qory, placed);
  assert.equal(third.status, 0, third.out);
  assert.ok(third.lines.includes(NO_POINT_LINE), third.out);
  assert.match(third.lines.at(-1),
    /: 2 findings; check 3 of 3, so the run ends: wrote 1 point to points\.json, and /);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(mixed, 'points.json'), 'utf8')),
    [{ text: NO_POINT_OTHER, action: 'run_again' }]);
  assert.equal(verdicts(qory.args).length, 1, third.out);
  assert.match(verdicts(qory.args)[0], ESCALATED);
});

// With an outbox folder, the third failed check of a judging session writes fault.json there,
// in a round before the last and in the last round, where an unfinished line would else reach a
// member, so that the run stops as a fault of the harness and never reads as succeeded.
test('end: with an outbox, the third failed check writes fault.json in place of a point', () => {
  const inputs = path.join(tmp, `inputs-${++folders}`, 'inputs.json');
  const outbox = path.join(path.dirname(inputs), '.qory', 'outbox');
  fs.mkdirSync(outbox, { recursive: true });
  composed.writeInputs(inputs, { qory: { run_id: 'run-1', harness_extensions: {}, outbox } });
  const ending = (judges, round, more = '') => {
    const placed = noPointPlugin('write-notes', more, judges);
    const root = fixture();
    const qory = stub(0, { stage: { round, rounds: 2 } });
    const run = () => call({ cwd: tmp, env: inSession(qory, '1'), ...placed },
      ['end', root, '--inputs', inputs]);
    return { root, qory, run };
  };
  // A workflow that does not judge ends with no verdict: a later session of the round judges.
  const later = ending(false, 1);
  later.run();
  later.run();
  assert.match(later.run().lines.at(-1), /; check 3 of 3, so end sends no verdict\.$/);
  assert.equal(fs.existsSync(path.join(outbox, 'fault.json')), false);
  // In the last round, the line that the registry has under unfinished would reach a member:
  // the fault stops the run in its place.
  const LINE = 'The notes could not be written.';
  const last = ending(true, 2, `unfinished: { 'write-notes': ${JSON.stringify(LINE)} },`);
  assert.match(last.run().lines.at(-1), /At check 3, the run stops with fault\.json\.$/);
  last.run();
  assert.match(last.run().lines.at(-1), /; check 3 of 3, so the run stops: wrote fault\.json /);
  assert.equal(fs.existsSync(path.join(last.root, 'points.json')), false);
  assert.deepEqual(verdicts(last.qory.args), []);
  assert.ok(fs.existsSync(path.join(outbox, 'fault.json')));
  fs.rmSync(path.join(outbox, 'fault.json'));
  // In a round before the last, the fault stops the run: a later round would fail the same way.
  const { root, qory, run } = ending(true, 1);
  assert.match(run().lines.at(-1), /At check 3, the run stops with fault\.json\.$/);
  run();
  const third = run();
  assert.equal(third.status, 0, third.out);
  assert.ok(third.lines.at(-1).endsWith(': 1 finding; check 3 of 3, so the run stops: wrote ' +
    'fault.json in the outbox, and the session ends with no verdict.'), third.out);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(outbox, 'fault.json'), 'utf8')), {
    reason: 'The run stopped at the end check, because the session could not fix this in 3 ' +
      `checks: ${NO_POINT_LINE}`, module: 'core' });
  assert.equal(fs.existsSync(path.join(root, 'points.json')), false);
  assert.deepEqual(verdicts(qory.args), []);
});

// In the last round of the loop of the stage, or a round after it, no next round follows: with
// no point to write, the third failed check escalates with one point, the line that the
// registry has under unfinished for the workflow of the session. In an earlier round, with
// no round or limit that end can read, and for a workflow with no line, the session ends with
// no verdict.
test('end: with no point in the last round, the run escalates with one line', () => {
  const { loadRegistry } = require(path.join(path.dirname(SCRIPT), 'lib', 'registry.cjs'));
  const LINE = 'The notes could not be written.';
  const UNFINISHED = `unfinished: { 'write-notes': ${JSON.stringify(LINE)}, empty: '', bad: 7 },` +
    " loop_ends_with: { 'write-notes': 'notes', bad: 7 },";
  // ends runs end three times and returns the first and the last result.
  const ends = (root, qory, placed, session = true) => {
    const first = noPointEnd(root, qory, placed, session);
    assert.equal(first.status, 1, first.out);
    noPointEnd(root, qory, placed, session);
    return { first, third: noPointEnd(root, qory, placed, session) };
  };
  // withNotes adds a version of the type notes to index.json of root. The check of
  // index.json refuses a type with no version, so no case has one.
  const withNotes = (root) => {
    const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
    index.artifacts.push({ type: 'notes', name: 'main', newest_version: 1,
      versions: [{ number: 1 }] });
    write(root, 'index.json', index);
  };
  const escalates = (workflow, options, label, pointed = false, notes = false) => {
    const placed = noPointPlugin(workflow, UNFINISHED);
    const root = fixture();
    if (pointed) write(root, 'pointed', '');
    if (notes) withNotes(root);
    const qory = stub(0, options);
    const { first, third } = ends(root, qory, placed);
    assert.match(first.lines.at(-1), /At check 3, the run ends with the verdict escalate\.$/,
      label);
    assert.equal(third.status, 0, third.out);
    assert.ok(third.lines.includes(NO_POINT_LINE), third.out);
    assert.match(third.lines.at(-1),
      /; check 3 of 3, so the run ends: wrote 1 point to points\.json, and /, label);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'points.json'), 'utf8')),
      [{ text: pointed ? NO_POINT_OTHER : LINE, action: 'run_again' }], label);
    assert.equal(verdicts(qory.args).length, 1, label);
    assert.match(verdicts(qory.args)[0], ESCALATED, label);
    // The point passes the check of points.json, and a later end call sends no second point.
    passes(call({ cwd: tmp, artifacts: [root], plugin: PLUGIN },
      ['check', 'points', path.join(root, 'points.json')]));
  };
  const silent = (workflow, options, label, session = true, { judges = true, qory = null,
    notes = false } = {}) => {
    const placed = noPointPlugin(workflow, UNFINISHED, judges);
    const root = fixture();
    if (notes) withNotes(root);
    qory = qory || stub(0, options);
    const { first, third } = ends(root, qory, placed, session);
    assert.match(first.lines.at(-1), /At check 3, end sends no verdict\.$/, label);
    assert.equal(third.status, 0, third.out);
    assert.match(third.lines.at(-1), /; check 3 of 3, so end sends no verdict\.$/, label);
    assert.equal(fs.existsSync(path.join(root, 'points.json')), false, label);
    assert.deepEqual(verdicts(qory.args), [], label);
  };
  // The last round, and a round past the limit, as after Run another round at the limit.
  escalates('write-notes', { stage: { round: 3, rounds: 3 } }, 'round 3 of 3');
  escalates('write-notes', { stage: { round: 4, rounds: 3 } }, 'round 4 of 3');
  escalates('write-notes', { stage: { round: 1, rounds: 1 } }, 'round 1 of 1');
  // A finding with a point goes alone, without the line.
  escalates('write-notes', { stage: { round: 3, rounds: 3 } }, 'a pointed finding', true);
  // Outside a loop, the stage has round 1 and no limit of rounds: no round follows.
  escalates('write-notes', { stage: { round: 1, rounds: null } }, 'round 1, no limit');
  // The loop of write-notes ends once the work item has notes, as loop_ends_with lists.
  escalates('write-notes', { stage: { round: 1, rounds: 3 } }, 'a loop that ended', false, true);
  silent('read-notes', { stage: { round: 1, rounds: 3 } }, 'notes, and no type to end on',
    true, { notes: true });
  silent('bad', { stage: { round: 1, rounds: 3 } }, 'notes, and a type that is no text',
    true, { notes: true });
  // An earlier round, and a round or a limit that end cannot read.
  for (const [stage, label] of [[{ round: 2, rounds: 3 }, 'round 2 of 3'],
    [{ round: null, rounds: null }, 'no round'], [{ round: 3 }, 'no member rounds'],
    [{ round: null, rounds: 3 }, 'a limit and no round'], [{ round: 0, rounds: 0 }, 'round 0 of 0'],
    [{ round: 0, rounds: null }, 'round 0, no limit'], [{ round: 1, rounds: 0 }, 'round 1 of 0'],
    [{ round: 3, rounds: '3' }, 'a limit as text'],
    [{ round: '3', rounds: '3' }, 'a round as text'], [{ round: 3.5, rounds: 3 }, 'round 3.5'],
    [undefined, 'no stage']]) {
    silent('write-notes', { stage }, label);
  }
  // A verdict that the session recorded stands: end sends no line over it.
  const LAST = { round: 3, rounds: 3 };
  silent('write-notes', null, 'a recorded verdict', true,
    { qory: sessionsQory({ 1: { verdict: 'passed' } }, LAST) });
  // After a workflow with judges: false, a later session of the round judges: no line, in
  // the last round and outside a loop too.
  silent('write-notes', { stage: LAST }, 'judges: false', true, { judges: false });
  silent('write-notes', { stage: { round: 1, rounds: null } }, 'judges: false, no loop', true,
    { judges: false });
  // A name that every object has is the name of no workflow with a line.
  silent('constructor', { stage: LAST }, 'constructor');
  // A work item that qory cannot show gives no round. With QORY_SESSION, a failed lookup is a
  // finding with a point, so only a call with none gets here.
  silent('write-notes', { runId: null }, 'no work item', false);
  // With no QORY_SESSION too, the last round escalates, also when only the pull of the
  // verdict failed: the work item gave the round.
  for (const options of [{}, { index: null }]) {
    const bare = noPointPlugin('write-notes', UNFINISHED);
    const once = stub(0, { ...options, stage: { round: 3, rounds: 3 } });
    const last = ends(fixture(), once, bare, false).third;
    assert.match(last.lines.at(-1), /, so the run ends: wrote 1 point to points\.json, and /);
    assert.equal(verdicts(once.args).length, 1);
  }
  // A workflow with no line, or with a line that is empty or no text.
  for (const workflow of ['read-notes', 'empty', 'bad']) {
    silent(workflow, { stage: { round: 3, rounds: 3 } }, workflow);
  }
  // The registry keeps only the lines that are text.
  const { plugin, trusted } = noPointPlugin('write-notes', UNFINISHED);
  assert.deepEqual(loadRegistry(plugin, trusted).unfinished, { 'write-notes': LINE });
  assert.deepEqual(loadRegistry(plugin, trusted).loop_ends_with, { 'write-notes': 'notes' });
  // A points.json of the session that passes its check, older than a draft, is work for a
  // member: with the one finding with no point, check 1 names escalate, and check 3 sends
  // it with the session's point alone.
  const owned = noPointPlugin('write-notes', UNFINISHED);
  const kept = fixture();
  write(kept, 'points.json', [STOP_POINT]);
  older(kept);
  const now = new Date();
  fs.utimesSync(path.join(kept, 'questions.json'), now, now);
  const asked = stub(0, { stage: { round: 2, rounds: 3 } });
  const own = ends(kept, asked, owned);
  assert.match(own.first.lines.at(-1), /At check 3, the run ends with the verdict escalate\.$/);
  assert.equal(own.third.status, 0, own.third.out);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(kept, 'points.json'), 'utf8')),
    [STOP_POINT]);
  assert.equal(verdicts(asked.args).length, 1);
  // The software factory has a line for each workflow of its stack: one sentence of under 8
  // words, "The <thing> could not be <done>.", which passes the check of a point.
  const stack = fs.readFileSync(path.join(__dirname, '..', 'stacks', 'software',
    'qory-stack.yaml'), 'utf8');
  const block = /^workflows:\n([\s\S]*?)(?=^\S)/m.exec(stack)[1];
  const workflows = [...block.matchAll(/^ {2}([a-z-]+): /gm)].map((match) => match[1]);
  assert.equal(workflows.length, 18, workflows.join(' '));
  const lines = loadRegistry(PLUGIN_FOLDER).unfinished;
  assert.deepEqual(Object.keys(lines).sort(), [...workflows].sort());
  for (const [workflow, line] of Object.entries(lines)) {
    assert.match(line, /^The [A-Za-z ]+ could not be [a-z]+\.$/, workflow);
    assert.ok(line.split(' ').length < 8, `${workflow}: ${line}`);
  }
  assert.equal(lines['analyze-feedback'], 'The feedback could not be sorted.');
  assert.equal(lines['resolve-conflicts'], 'The conflicts could not be resolved.');
  assert.equal(lines['fix-failed-checks'], 'The failed checks could not be fixed.');
  passes(checkPoints([...new Set(Object.values(lines))]
    .map((text) => ({ text, action: 'run_again' }))));
});

// The sessions of a run share the artifact folder: a session that ended with changes-requested
// after two failed checks leaves its count, and the next session, the next round, counts its
// failed checks from 0.
test('end: each session counts its own failed checks', () => {
  const root = fixture(['spec.md', '## Background', IMAGE_SPEC]);
  started(root, {});
  const qory = sessionsQory({ 5: { verdict: 'changes-requested', points: [STOP_POINT],
    track: STANDARD } });
  for (const at of [1, 2]) {
    assert.match(end(root, inSession(qory, '1')).lines.at(-1),
      new RegExp(`; check ${at} of 3\\. `));
  }
  write(root, 'points.json', [STOP_POINT]);
  const ended = end(root, inSession(qory, '1'));
  passes(ended);
  assert.match(ended.lines.at(-1), /stored version 5 of verdict, so it has ended\.$/);
  assert.deepEqual([endJson(root).failures, endJson(root).session], [2, '1']);
  const next = end(root, inSession(qory, '2'));
  assert.equal(next.status, 1, next.out);
  assert.match(next.lines.at(-1), /; check 1 of 3\. /);
  assert.deepEqual([endJson(root).failures, endJson(root).session], [1, '2']);
  assert.deepEqual(verdicts(qory.args), []);
});

test('end: with QORY_SESSION, a failed lookup of the verdict is a finding', () => {
  for (const [qory, why] of [
    [stub(0, { runId: null }), 'qory work-item show exited 1'],
    [stub(0, { index: null }), 'qory artifact pull verdict exited 1'],
  ]) {
    // A run with no finding, and a proposal draft that needs the verdict: the finding is
    // printed once.
    const root = fixture();
    started(root, {});
    const result = end(root, inSession(qory, '2'));
    assert.equal(result.status, 1, why);
    const line = `Run end again: the lookup of the run's verdict failed.\n  ${why}.`;
    assert.equal(result.out.split(line).length, 2, result.out);
    assert.match(result.lines.at(-1), /: 1 finding; check 1 of 3\. /);
    assert.equal(endJson(root).verdicts, undefined);
    // Beside a points.json of the session, end stores no verdict until a lookup works, and at
    // the third check it stores escalate with the points of points.json and of the lookup.
    write(root, 'points.json', [STOP_POINT]);
    older(root);
    assert.equal(end(root, inSession(qory, '2')).status, 1, why);
    assert.deepEqual(verdicts(qory.args), []);
    const third = end(root, inSession(qory, '2'));
    passes(third);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'points.json'), 'utf8')),
      [STOP_POINT, { text: 'The run cannot read the verdict that it recorded.',
        action: 'run_again' }]);
    assert.equal(verdicts(qory.args).length, 1);
  }
});

test('end: without QORY_SESSION, a verdict of the run counts as today', () => {
  const root = fixture();
  started(root, {});
  const qory = sessionsQory({ 5: { verdict: 'passed', track: STANDARD } });
  const env = { ...qory.env };
  delete env.QORY_SESSION;
  passes(end(root, env));
  assert.deepEqual(endJson(root), { failures: 0 });
  older(root);
  write(root, 'points.json', [STOP_POINT]);
  // Version 5 counts, so points.json is left from an earlier step, and end runs no verdict.
  const result = end(root, env);
  passes(result);
  assert.equal(result.lines.at(-1), 'Checked the drafts and reports at the end: 0 findings.');
  assert.deepEqual(verdicts(qory.args), []);
  assert.deepEqual(endJson(root), { failures: 0 });
  // A record of another session hides nothing either.
  fs.writeFileSync(path.join(root, '.reports', 'end.json'),
    JSON.stringify({ failures: 0, verdicts: { 1: 5 } }));
  passes(end(root, env));
  assert.deepEqual(verdicts(qory.args), []);
  assert.deepEqual(endJson(root), { failures: 0, verdicts: { 1: 5 } });
  // With no draft that needs the verdict, end looks nothing up, as today.
  const spec = fixture();
  started(spec, {});
  fs.rmSync(path.join(spec, 'proposal.md'));
  const none = sessionsQory({ 5: { verdict: 'passed' } });
  const unset = { ...none.env };
  delete unset.QORY_SESSION;
  end(spec, unset);
  assert.equal(fs.existsSync(none.args), false);
  // With QORY_SESSION, end looks the verdict up to record it.
  end(spec, inSession(none, '1'));
  assert.deepEqual(fs.readFileSync(none.args, 'utf8').split('\n').filter(Boolean),
    ['work-item show', 'artifact pull verdict']);
  assert.deepEqual(endJson(spec).verdicts, { 1: 5 });
});

test('end: points.json beside a passed of this session ends nothing, with QORY_SESSION', () => {
  const root = fixture(['spec.md', '## Background', IMAGE_SPEC]);
  started(root, {});
  write(root, 'points.json', [AGAIN_POINT]);
  older(root);
  fs.writeFileSync(path.join(root, '.reports', 'shape-planner-1.md'), CLEAN);
  // Session 1 saw version 1 only; version 2, passed, is a verdict of session 2.
  fs.writeFileSync(path.join(root, '.reports', 'end.json'),
    JSON.stringify({ failures: 0, verdicts: { 1: 1 } }));
  const qory = sessionsQory({ 2: { verdict: 'passed', track: STANDARD } });
  const result = end(root, inSession(qory, '2'));
  fails(result, /^Fix the \d+ findings? of the spec draft/);
  assert.match(result.lines.at(-1), /; check 1 of 3\. /);
  assert.deepEqual(verdicts(qory.args), []);
  // left marks the points.json beside the passed by its bytes and its time.
  const left = pointsMark(root);
  assert.deepEqual(endJson(root), { failures: 1, session: '2', verdicts: { 1: 1, 2: 2 }, left });
  // A record of session 2 itself hides nothing: the next end of session 2 ignores points.json
  // again.
  fails(end(root, inSession(qory, '2')), /^Fix the \d+ findings? of the spec draft/);
  assert.deepEqual(verdicts(qory.args), []);
  assert.deepEqual(endJson(root), { failures: 2, session: '2', verdicts: { 1: 1, 2: 2 }, left });
});

test('end: an escalate of this session ends the run at each end of that session', () => {
  const root = fixture();
  started(root, {});
  write(root, 'points.json', [AGAIN_POINT]);
  older(root);
  fs.writeFileSync(path.join(root, '.reports', 'end.json'),
    JSON.stringify({ failures: 0, verdicts: { 1: 4 } }));
  const qory = sessionsQory({ 4: { verdict: 'passed', track: STANDARD },
    5: { verdict: 'escalate' } });
  for (let call = 0; call < 2; call++) {
    assert.equal(end(root, inSession(qory, '2')).lines.at(-1), 'Checked nothing: the run has ' +
      'points.json and stored version 5 of verdict, so it has ended.');
  }
  assert.deepEqual(verdicts(qory.args), []);
  assert.deepEqual(endJson(root), { failures: 0, session: '2', verdicts: { 1: 4, 2: 5 } });
});

test('end: points that keep-points --back returns end the run after an earlier passed', () => {
  // As under a higher workflow: session 1 stored passed, and session 2 moves the points that
  // it kept back to points.json.
  const root = fixture();
  started(root, {});
  const qory = sessionsQory({ 5: { verdict: 'passed', track: STANDARD } });
  passes(end(root, inSession(qory, '1')));
  write(root, 'points.json', [STOP_POINT]);
  const deps = { cwd: tmp, artifacts: [root] };
  assert.equal(call(deps, ['keep-points', 'intake-1']).status, 0);
  older(root);
  assert.equal(call(deps, ['keep-points', 'intake-1', '--back']).status, 0);
  const result = end(root, inSession(qory, '2'));
  passes(result);
  assert.match(result.lines.at(-1), /^Checked points\.json: the run ended with it, and qory run verdict escalate exited with 0/);
  assert.equal(verdicts(qory.args).length, 1);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'points.json'), 'utf8')),
    [STOP_POINT]);
});

test('end --offline: the track of the --verdict body is that of proposal.md', () => {
  passes(offline(offlineRun({ verdict: { verdict: 'passed', track: STANDARD } })));
  passes(offline(offlineRun({ verdict: { verdict: null } })));
  const other = offlineRun({ verdict: { verdict: 'passed', track: FAST_TRACK } });
  fails(offline(other), /^Record the verdict again with --track standard\. The verdict has the track "fast-track", and proposal\.md the "standard" track\.$/);
  assert.equal(outPoints(other).length, 1);
  fails(offline(offlineRun({ verdict: { verdict: 'changes-requested' } })),
    /^Record the verdict again with --track standard\. The verdict has no track\.$/);
  // The proposal of a run of Shape needs no track.
  const trackless = (name) => {
    const run = offlineRun({ verdict: { verdict: 'passed' } });
    const inputs = path.join(tmp, `inputs-of-${++folders}.json`);
    composed.writeInputs(inputs, { qory: { workflow: { name }, harness_extensions: {} } });
    return offline(run, [...run.args, '--inputs', inputs]);
  };
  passes(trackless('write-specification'));
  fails(trackless('analyze-request'),
    /^Record the verdict again with --track standard\. The verdict has no track\.$/);
  passes(offline(offlineFast('docs/opening-hours.md')));
});

test('end: at most 20 points, with one point of end in place of its others', () => {
  const root = fixture(['spec.md', '## Background', IMAGE_SPEC]);
  started(root, { 'write-requirements-1-questions-reviewer': 1 });
  write(root, 'points.json', Array(19).fill(AGAIN_POINT));
  older(root);
  passes(reportIn(root, 'spec-reviewer', 'spec-reviewer-1.md', CLEAN));
  fs.writeFileSync(path.join(root, '.reports', 'end.json'), JSON.stringify({ failures: 2 }));
  const result = end(root, stub().env);
  passes(result);
  const points = JSON.parse(fs.readFileSync(path.join(root, 'points.json'), 'utf8'));
  assert.equal(points.length, 20);
  // The two points of end are left out: the last point counts them, and the output lists them
  // first.
  assert.deepEqual(points.at(-1), { text: 'The run left out 2 more points.',
    action: 'run_again' });
  const left = result.lines.filter((line) => line === 'Fix the problem of the point on the next ' +
    'line, which points.json left out.');
  assert.equal(left.length, 2, result.out);
  assert.deepEqual([result.lines[0], result.lines[2]], left);
  assert.match(result.lines[1], /^  The draft of the spec breaks 1 format rule/);
  // A points.json that is no list keeps no point.
  write(root, 'points.json', { text: 'x' });
  older(root);
  passes(reportIn(root, 'spec-reviewer', 'spec-reviewer-2.md', CLEAN));
  fs.writeFileSync(path.join(root, '.reports', 'end.json'), JSON.stringify({ failures: 2 }));
  assert.match(end(root, stub().env).lines.at(-1), /: wrote 2 points to points\.json/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'points.json'), 'utf8')).length, 2);
});

test('end: no verdict when the run stored one already', () => {
  const root = fixture(['spec.md', '## Background', IMAGE_SPEC]);
  started(root, {});
  older(root);
  write(root, 'points.json', [AGAIN_POINT]);
  const index = verdictIndex;
  const mine = trackQory({ verdict: 'escalate' });
  assert.equal(end(root, mine.env).lines.at(-1), 'Checked nothing: the run has points.json ' +
    'and stored version 2 of verdict, so it has ended.');
  assert.deepEqual(verdicts(mine.args), []);
  assert.deepEqual(fs.readFileSync(mine.args, 'utf8').split('\n').filter(Boolean),
    ['work-item show', 'artifact pull verdict']);
  // A verdict of another run, or a failed lookup, runs the verdict: the run ends with
  // escalate, which compares no track.
  const other = stub(0, { runId: 'run_9f4n2', index: index('run_else') });
  passes(end(root, other.env));
  assert.equal(verdicts(other.args).length, 1);
  const failed = stub(0, { runId: 'run_9f4n2', index: null });
  passes(end(root, failed.env));
  assert.equal(verdicts(failed.args).length, 1);
});

test('end: passes a run whose drafts pass their checks', () => {
  const root = fixture();
  started(root, { 'write-shape-1-write-requirements': 1, 'write-requirements-1-spec-reviewer': 2, 'questions-reviewer': 1 });
  passes(reportIn(root, 'spec-reviewer', 'spec-reviewer-1.md', 'Done.\n'));
  passes(reportIn(root, 'spec-reviewer', 'spec-reviewer-2.md', CLEAN));
  passes(reportIn(root, 'questions-reviewer', 'questions-reviewer-1.md', CLEAN));
  const result = end(root);
  passes(result);
  assert.deepEqual(result.lines, ['Checked the drafts and reports at the end: 0 findings.']);
});

// countsNewer adds version number of type to index.json of root, written by a run and not
// cancelled, with no folder in the artifact folder: the store lacks the newest version that
// counts.
function countsNewer(root, type, number) {
  const file = path.join(root, 'index.json');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  let artifact = index.artifacts.find((one) => one.type === type);
  if (!artifact) {
    artifact = { type, name: 'main', stage_id: 'st_6ns22c4pav', approved_version: null,
      newest_version: null, changed_after_approval: false, versions: [] };
    index.artifacts.push(artifact);
  }
  artifact.versions.unshift({ id: `av_${type}${number}`, number,
    writer: { kind: 'run', run_id: 'run_7c3k1' }, cancelled: false, stage_id: 'st_6ns22c4pav',
    note: null, at: '2026-11-15T09:00:00Z', files: [], approvals: [] });
  artifact.newest_version = number;
  fs.writeFileSync(file, JSON.stringify(index, null, 2));
}

// pullLines returns the two lines of a store that lacks version number of type.
const pullLines = (type, number) => [`Run \`qory artifact pull ${type} --version ${number}\`, ` +
  'then check again.', `  The store lacks ${type} version ${number}, the newest version that ` +
  'counts.'];

test('end: a draft check that exits 3 shows the fix, then the value', () => {
  const root = fixture();
  started(root, { 'write-shape-1-write-requirements': 1, 'write-requirements-1-spec-reviewer': 1 });
  passes(reportIn(root, 'spec-reviewer', 'spec-reviewer-1.md', CLEAN));
  countsNewer(root, 'acceptance-criteria', 2);
  const result = end(root);
  assert.equal(result.status, 1, result.out);
  const at = result.lines.findIndex((line) =>
    /^Fix the 1 finding of the [a-z-]+ draft in the lines after this one:$/.test(line));
  assert.ok(at >= 0, result.out);
  assert.match(result.lines[at + 1], /^  The [a-z-]+ draft has 1 file: [a-z-]+\.md\.$/);
  assert.deepEqual(result.lines.slice(at + 2, at + 4), pullLines('acceptance-criteria', 2));
});

test('end: points.json whose check exits 3 shows the fix, then the value', () => {
  // An answer point, no top questions.json, and questions version 3 that the store lacks.
  const root = fixture();
  started(root, {});
  fs.rmSync(path.join(root, 'questions.json'));
  countsNewer(root, 'questions', 3);
  write(root, 'points.json', [{ text: 'The proposal does not say who sees the new price.',
    action: 'answer', question: 'q3' }]);
  older(root);
  const { env } = stub();
  const result = end(root, env);
  assert.equal(result.status, 1, result.out);
  const at = result.lines.indexOf('Fix the 1 finding of points.json in the lines after this ' +
    'one:');
  assert.ok(at >= 0, result.out);
  assert.deepEqual(result.lines.slice(at + 1, at + 3), pullLines('questions', 3));
});

test('end: a copy with the bytes of its newest version is no draft of the run', () => {
  const root = fixture();
  started(root, {});
  // A stored spec that breaks a rule, and its copy at the top, unchanged.
  write(root, 'spec.md', fs.readFileSync(path.join(root, 'spec.md'), 'utf8')
    .replace('## Background', IMAGE_SPEC));
  version(root, 'spec', 1, 'spec.md', fs.readFileSync(path.join(root, 'spec.md'), 'utf8'));
  passes(end(root));
  fs.appendFileSync(path.join(root, 'spec.md'), '\nOne more line.\n');
  fails(end(root), /^Fix the \d+ findings? of the spec draft in the lines after this one: The spec draft has 1 file: spec\.md\.$/);
});

test('end: an agent that starts.json counts and that wrote no report is a finding', () => {
  const root = fixture();
  started(root, { 'write-requirements-1-spec-reviewer': 1,
    'write-requirements-1-questions-reviewer': 1 });
  passes(reportIn(root, 'spec-reviewer', 'spec-reviewer-1.md', CLEAN));
  const result = end(root);
  fails(result, new RegExp('^Write the report that questions-reviewer returned to its file, ' +
    'and run checks\\.cjs report on it\\. Its file is \\.reports/questions-reviewer-<n>\\.md\\. ' +
    'starts\\.json counts a start of questions-reviewer, and the agent wrote no report\\.$'));
  assert.equal(result.findings.length, 2, result.out);
  // A starts.json that does not parse counts no start.
  fs.writeFileSync(path.join(root, '.reports', 'starts.json'), '{');
  passes(end(root));
});

// RED_WALKTHROUGH is a walkthrough with a diagram that the check of its type refuses.
const RED_WALKTHROUGH = '# Walkthrough: x\n\n## Changes\n\n### 1. A\n\n```mermaid\n' +
  'not a diagram\n```\n';

test('end: the agents of an optional type need no report, and every other agent does', () => {
  // Catches: a stored verification whose run fails for an agent of the walkthrough.
  const root = fixture();
  const optional = { 'verify-implementation-1-walkthrough-writer': 3,
    'verify-implementation-1-walkthrough-reviewer': 1 };
  started(root, optional);
  passes(end(root));
  started(root, { ...optional, 'write-requirements-1-questions-reviewer': 1 });
  const result = end(root);
  fails(result, /^Write the report that questions-reviewer returned to its file, /);
  assert.equal(result.findings.length, 2, result.out);
  assert.doesNotMatch(result.out, /walkthrough/);
});

test('end: a draft of an optional type that breaks its rules is no finding, and every other is', () => {
  const root = fixture();
  write(root, 'walkthrough.md', RED_WALKTHROUGH);
  passes(end(root));
  // check and push still find it, so a run stores no such walkthrough.
  const RED = /^Make the Mermaid diagram of ### 1\. A one that Qory Apiary draws\./;
  fails(check(root, 'walkthrough', path.join(root, 'walkthrough.md')), RED);
  const pushed = push(root, 'walkthrough', ['walkthrough.md']);
  assert.equal(pushed.status, 1, pushed.out);
  assert.match(pushed.out, RED);
  // It hides no finding of a required draft.
  const both = fixture(['spec.md', '## Background', IMAGE_SPEC]);
  write(both, 'walkthrough.md', RED_WALKTHROUGH);
  const result = end(both);
  fails(result, /^Fix the \d+ findings? of the spec draft in the lines after this one: /);
  assert.doesNotMatch(result.out, /walkthrough/);
});

test('registry: the walkthrough is the only optional type of the software factory', () => {
  const { loadRegistry } = require(path.join(path.dirname(SCRIPT), 'lib', 'registry.cjs'));
  assert.deepEqual(loadRegistry(PLUGIN_FOLDER).types.filter((def) => def.optional)
    .map((def) => [def.type, def.optional]),
  [['walkthrough', ['walkthrough-writer', 'walkthrough-reviewer']]]);
});

test('end: the third failed check writes points.json and records the verdict escalate', () => {
  const root = fixture(['spec.md', '## Background', IMAGE_SPEC]);
  started(root, { 'write-requirements-1-spec-reviewer': 1,
    'write-requirements-1-questions-reviewer': 1,
    'write-requirements-1-decision-reviewer': 1 });
  passes(reportIn(root, 'spec-reviewer', 'spec-reviewer-1.md', CLEAN));
  const { args, env } = stub();
  for (const at of [1, 2]) {
    const result = end(root, env);
    fails(result, /^Fix the \d+ findings? of the spec draft in the lines after this one: The spec draft has 1 file: spec\.md\.$/);
    assert.match(result.lines.at(-1), new RegExp(`; check ${at} of 3\\. `));
    assert.equal(fs.existsSync(path.join(root, 'points.json')), false);
  }
  const third = end(root, env);
  passes(third);
  assert.match(third.lines.at(-1),
    /; check 3 of 3, so the run ends: wrote 2 points to points\.json, and qory run verdict escalate exited with 0: Recorded/);
  const points = JSON.parse(fs.readFileSync(path.join(root, 'points.json'), 'utf8'));
  // One point per kind of problem: two agents with no report make one point that names both.
  assert.deepEqual(points.map((point) => point.action), ['run_again', 'run_again']);
  assert.match(points[0].text, /^The draft of the spec breaks \d+ format rules?\.$/);
  assert.deepEqual(points.slice(1).map((point) => point.text), [
    'The decision reviewer and the questions reviewer returned no reports.']);
  // Each point of end passes the check of a point.
  passes(check(root, 'points', path.join(root, 'points.json')));
  assert.deepEqual(verdicts(args), [`run verdict escalate --points ${path.join(root, 'points.json')}`]);
  // The run ended through points.json, so the next check runs the verdict again.
  assert.match(end(root, env).lines.at(-1), /^Checked points\.json: the run ended with it, and qory run verdict/);
});

// workflowInputs returns the path of an inputs.json that qory wrote, with the member
// qory.workflow of workflow, as given.
function workflowInputs(workflow) {
  const file = path.join(tmp, `inputs-${++folders}`, 'inputs.json');
  fs.mkdirSync(path.dirname(file));
  composed.writeInputs(file, { qory: { workflow, harness_extensions: {} } });
  return file;
}

test('end: a review session needs no report in .reports of the reviewers it starts', () => {
  // The reviewers of a review session write to qory.review_session.reports, never to .reports.
  const root = path.join(tmp, `review-${++folders}`);
  started(root, { 'review-implementation-1-code-reviewer': 1,
    'review-implementation-1-test-reviewer': 1 });
  const review = path.join(tmp, `inputs-${++folders}`, 'inputs.json');
  fs.mkdirSync(path.dirname(review));
  composed.writeInputs(review, { qory: { run_id: 'run-1', harness_extensions: {},
    review_session: { reports: path.join(tmp, 'review-reports') } } });
  const { args, env } = stub();
  const run = (inputs) => call({ cwd: tmp, plugin: RUN_PLUGIN, env },
    ['end', root, '--inputs', inputs]);
  passes(run(review));
  // Outside a review session, the same starts need their reports.
  fails(run(workflowInputs({})),
    /^Write the report that code-reviewer returned to its file, and run checks\.cjs report /);
  assert.deepEqual(verdicts(args), []);
});

// reviewInputs returns { inputs, reports, points }: an inputs.json of a review session of run-1,
// whose qory.review_session.reports is the new folder reports, and the path of the session's
// points.json there.
function reviewInputs() {
  const reports = path.join(tmp, `review-reports-${++folders}`);
  fs.mkdirSync(reports);
  const inputs = path.join(tmp, `inputs-${++folders}`, 'inputs.json');
  fs.mkdirSync(path.dirname(inputs));
  composed.writeInputs(inputs, { qory: { run_id: 'run-1', harness_extensions: {},
    review_session: { reports } } });
  return { inputs, reports, points: path.join(reports, 'session', 'points.json') };
}

// topJson returns the .json files at the top of reports, which qory reads as reports of
// reviewers.
const topJson = (reports) => fs.readdirSync(reports).filter((name) => name.endsWith('.json'));

test('end: a review session ends with points.json in session/ of its reports folder', () => {
  // The main agent of a review session writes only its reports folder.
  const root = fixture(['spec.md', '## Background', IMAGE_SPEC]);
  started(root, { 'write-requirements-1-spec-reviewer': 1 });
  write(root, 'points.json', [{ text: 'A point of an earlier session.', action: 'run_again' }]);
  older(root);
  const { inputs, reports, points } = reviewInputs();
  fs.mkdirSync(path.dirname(points));
  write(path.dirname(points), 'points.json', [AGAIN_POINT]);
  const { args, env } = stub();
  const ended = call({ cwd: tmp, plugin: RUN_PLUGIN, env }, ['end', root, '--inputs', inputs]);
  passes(ended);
  assert.match(ended.lines.at(-1), /^Checked points\.json: the run ended with it, and qory run verdict escalate exited with 0/);
  assert.deepEqual(verdicts(args), [`run verdict escalate --points ${points}`]);
  assert.deepEqual(topJson(reports), []);
});

test('end: at its third failed check in a review session, end writes points.json in session/ ' +
  'of the reports folder and no report of a reviewer', () => {
  const { inputs, reports, points } = reviewInputs();
  const { third, args } = endThrice(inputs);
  assert.equal(third.status, 0, third.out);
  assert.ok(fs.existsSync(points), third.out);
  assert.deepEqual(verdicts(args), [`run verdict escalate --points ${points}`]);
  assert.deepEqual(topJson(reports), []);
});

test('check points: in a review session, it checks points.json in session/ of the reports ' +
  'folder', () => {
  const root = fixture();
  const plugin = composed.pluginAt(path.join(tmp, `review-home-${++folders}`), PLUGIN_FOLDER);
  const { inputs, reports, points: file } = reviewInputs();
  fs.copyFileSync(inputs, path.join(pluginHome(plugin), 'inputs.json'));
  fs.mkdirSync(path.dirname(file));
  const checkIn = (from, given = file) => call({ cwd: tmp, artifacts: [root], plugin: from },
    ['check', 'points', given]);
  write(path.dirname(file), 'points.json', [AGAIN_POINT]);
  passes(checkIn(plugin));
  // At the top of the reports folder, where qory reads the reports of reviewers, it is refused.
  write(reports, 'points.json', [AGAIN_POINT]);
  const top = checkIn(plugin, path.join(reports, 'points.json'));
  assert.equal(top.status, 3, top.out);
  assert.match(top.out, /^Name a file under the artifact folder/);
  write(path.dirname(file), 'points.json', [{ text: AGAIN_POINT.text, action: 'later' }]);
  const broken = checkIn(plugin);
  assert.match(broken.lines.at(-1), /; 1 finding\.$/, broken.out);
  // Outside a review session the file is not under the artifact folder.
  const outside = checkIn(RUN_PLUGIN);
  assert.equal(outside.status, 3, outside.out);
  assert.match(outside.out, /^Name a file under the artifact folder/);
  // A file of another type stays under the artifact folder.
  write(reports, 'spec.md', '## Background\n');
  const spec = call({ cwd: tmp, artifacts: [root], plugin }, ['check', 'spec',
    path.join(reports, 'spec.md')]);
  assert.equal(spec.status, 3, spec.out);
  assert.match(spec.out, /^Name a file under the artifact folder/);
});

// endThrice runs end on a folder whose spec draft breaks a rule, three times, with the
// inputs.json at inputs (none when null), and returns the third result, the stub's calls of
// qory and the folder.
function endThrice(inputs) {
  const root = fixture(['spec.md', '## Background', IMAGE_SPEC]);
  started(root, { 'write-requirements-1-spec-reviewer': 1,
    'write-requirements-1-questions-reviewer': 1,
    'write-requirements-1-decision-reviewer': 1 });
  passes(reportIn(root, 'spec-reviewer', 'spec-reviewer-1.md', CLEAN));
  const { args, env } = stub();
  const run = () => call({ cwd: tmp, plugin: RUN_PLUGIN, env },
    ['end', root, ...(inputs ? ['--inputs', inputs] : [])]);
  assert.equal(run().status, 1);
  assert.equal(run().status, 1);
  return { third: run(), args, root, run };
}

test('end: a workflow with judges false that ends with an answer point runs escalate', () => {
  const root = fixture();
  started(root, {});
  write(root, 'points.json', [{ text: 'The proposal does not say who sees the new price.',
    action: 'answer', question: 'q3' }]);
  older(root);
  const { args, env } = stub();
  const result = call({ cwd: tmp, plugin: RUN_PLUGIN, env },
    ['end', root, '--inputs', workflowInputs({ judges: false })]);
  passes(result);
  assert.match(result.lines.at(-1), /^Checked points\.json: the run ended with it, and qory run verdict escalate exited with 0/);
  assert.deepEqual(verdicts(args), [`run verdict escalate --points ${path.join(root, 'points.json')}`]);
});

test('end: a ready session of a workflow with judges false gets no verdict command', () => {
  const root = fixture();
  const { args, env } = stub();
  passes(call({ cwd: tmp, plugin: RUN_PLUGIN, env },
    ['end', root, '--inputs', workflowInputs({ judges: false })]));
  assert.deepEqual(verdicts(args), []);
});

test('end: the third failed check runs the verdict escalate, whatever qory.workflow is', () => {
  const bad = path.join(tmp, `inputs-${++folders}.json`);
  fs.writeFileSync(bad, 'not json');
  for (const inputs of [null, workflowInputs({ judges: false }), workflowInputs({ judges: true }),
    workflowInputs({}), bad, path.join(tmp, 'no-inputs.json')]) {
    const { third, args, root } = endThrice(inputs);
    passes(third);
    assert.match(third.lines.at(-1), THIRD_CHECK);
    assert.deepEqual(verdicts(args), [`run verdict escalate --points ${path.join(root, 'points.json')}`],
      String(inputs));
  }
  const root = fixture(['spec.md', '## Background', IMAGE_SPEC]);
  started(root, { 'write-requirements-1-spec-reviewer': 1 });
  passes(reportIn(root, 'spec-reviewer', 'spec-reviewer-1.md', CLEAN));
  const first = call({ cwd: tmp, plugin: RUN_PLUGIN, env: RUN_ENV },
    ['end', root, '--inputs', workflowInputs({ judges: false })]);
  assert.equal(first.status, 1);
  assert.match(first.lines.at(-1), /At check 3, the run ends with the verdict escalate\.$/);
});

// faultRun makes a run whose spec draft breaks a rule and whose reviewers returned no reports,
// the findings that follow when a step stops early, or with clean a run with no finding, and
// an inputs.json with qory.outbox, and qory.workflow when workflow is given. With reason, the
// session wrote fault.json with it and module SESSION_MODULE to the artifact folder. It returns
// the folder, the outbox, the inputs file, the calls of the stub qory, by default one that
// recorded no verdict, and run, which runs end with that inputs.json.
// SESSION_MODULE is the module that a session writes to fault.json: qory.workflow.module of its
// inputs.json.
const SESSION_MODULE = 'software-factory';

function faultRun(reason, { clean = false, qory = stub(), workflow } = {}) {
  const root = clean ? fixture() : fixture(['spec.md', '## Background', IMAGE_SPEC]);
  started(root, clean ? {}
    : { 'write-requirements-1-spec-reviewer': 1, 'write-requirements-1-questions-reviewer': 1 });
  const inputs = path.join(tmp, `inputs-${++folders}`, 'inputs.json');
  const outbox = path.join(path.dirname(inputs), '.qory', 'outbox');
  fs.mkdirSync(outbox, { recursive: true });
  composed.writeInputs(inputs, { qory: { run_id: 'run-1', harness_extensions: {}, outbox,
    ...(workflow ? { workflow } : {}) } });
  if (reason !== undefined) write(root, 'fault.json', { reason, module: SESSION_MODULE });
  const { args, env } = qory;
  const run = () => call({ cwd: tmp, plugin: RUN_PLUGIN, env }, ['end', root, '--inputs', inputs]);
  return { root, outbox, inputs, args, run };
}

// stopsOnFault checks that end, with the fault.json of reason in the artifact folder, checks no
// draft or report, runs no verdict, writes no points.json and writes fault.json with that reason
// and the session's module to the outbox. end runs twice: as the session runs it after it writes
// fault.json, also on a runtime with no end hook, and as the end hook runs it later, which
// changes nothing.
function stopsOnFault(reason) {
  const { root, outbox, args, run } = faultRun(reason);
  const result = run();
  passes(result);
  assert.deepEqual(result.lines, ['Checked fault.json, so the run stops: wrote it to the ' +
    'outbox, and the session ends with no verdict.']);
  const file = path.join(outbox, 'fault.json');
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { reason, module: SESSION_MODULE });
  const bytes = fs.readFileSync(file);
  const counter = path.join(root, '.reports', 'end.json');
  const before = fs.existsSync(counter) && fs.readFileSync(counter, 'utf8');
  const again = run();
  passes(again);
  assert.deepEqual(again.lines, result.lines);
  assert.ok(fs.readFileSync(file).equals(bytes));
  assert.equal(fs.existsSync(counter) && fs.readFileSync(counter, 'utf8'), before);
  assert.deepEqual(verdicts(args), []);
  assert.equal(fs.existsSync(path.join(root, 'points.json')), false);
}

// No test here reaches a refusal of the checks script by the settings of the run: the settings
// of Claude Code allow every call of the script (settings/claude/settings.json). Its line ends
// the run on the path of the three tests below.

test('end: a checks script that cannot run stops the run with fault.json, and no verdict', () => {
  const { spawnSync } = require('node:child_process');
  const ran = spawnSync(path.join(tmp, `no-script-${++folders}`, 'checks.cjs'), ['check', 'spec']);
  assert.equal(ran.error && ran.error.code, 'ENOENT');
  stopsOnFault('The run stopped at the check of the spec before its review, because its ' +
    'format checks could not start: the file of the script does not exist.');
});

test('end: a checks script that exits 2 stops the run with fault.json, and no verdict', () => {
  assert.equal(call({ cwd: tmp }, ['check', 'spec']).status, 2);
  stopsOnFault('The run stopped at the check of the spec before its push, because its format ' +
    'checks got arguments that they do not take.');
});

test('end: a checks script that exits 3 stops the run with fault.json, and no verdict', () => {
  const missing = path.join(tmp, `no-draft-${++folders}`, 'spec.md');
  assert.equal(call({ cwd: tmp }, ['check', 'spec', missing]).status, 3);
  stopsOnFault('The run stopped at the check of the spec before its push, because its format ' +
    'checks could not read the spec draft.');
});

test('end: with fault.json, end skips the findings that follow a stop', () => {
  // Without fault.json, the same run has findings of its draft.
  const before = faultRun();
  const found = before.run();
  assert.equal(found.status, 1);
  fails(found, /^Fix the \d+ findings? of the spec draft in the lines after this one: /);
  // With fault.json, also beside a points.json that the session wrote before the stop, end
  // checks neither and runs no verdict.
  const reason = 'The run stopped at the check of the spec before its review, because its ' +
    'format checks could not read the questions.';
  const { root, outbox, args, run } = faultRun(reason);
  write(root, 'points.json', [{ text: 'The run could not push its spec.', action: 'run_again' }]);
  older(root);
  passes(run());
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(outbox, 'fault.json'), 'utf8')),
    { reason, module: SESSION_MODULE });
  assert.deepEqual(verdicts(args), []);
});

test('end: a script puts the reason of fault.json on one line, or writes the fixed reason', () => {
  const unread = 'The run stopped at the end check, because the fault.json that the session ' +
    'wrote breaks its form, so the reason of the stop is lost.';
  const long = `${'x'.repeat(249)}...${'x'.repeat(248)}`;
  // The module of the session's file stays, also with no reason. With no module of 1 to 64
  // characters, end writes qory.workflow.module of the inputs file, and core, the module of its
  // code, when the inputs file has none, as here.
  const module = SESSION_MODULE;
  for (const [text, reason, written = 'core'] of [
    [JSON.stringify({ reason: 'The run stopped at the push,\nbecause the store failed.', module }),
      'The run stopped at the push, because the store failed.', module],
    [JSON.stringify({ reason: 'x'.repeat(501), module }), long, module],
    [JSON.stringify({ reason: 'The run stopped.', module: 'm'.repeat(64) }), 'The run stopped.',
      'm'.repeat(64)],
    [JSON.stringify({ reason: '', module }), unread, module],
    [JSON.stringify({ reason: 'The run stopped.', step: 'push' }), 'The run stopped.'],
    [JSON.stringify({ reason: 'The run stopped.', module: '' }), 'The run stopped.'],
    [JSON.stringify({ reason: 'The run stopped.', module: 'm'.repeat(65) }), 'The run stopped.'],
    [JSON.stringify({ reason: 'The run stopped.', module: 7 }), 'The run stopped.'],
    [JSON.stringify(['The run stopped.']), unread],
    ['not json', unread],
  ]) {
    const { root, outbox, args, run } = faultRun();
    fs.writeFileSync(path.join(root, 'fault.json'), text);
    const result = run();
    passes(result);
    assert.equal(result.lines.at(-1), 'Checked fault.json, so the run stops: wrote it to the ' +
      'outbox, and the session ends with no verdict.');
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(outbox, 'fault.json'), 'utf8')),
      { reason, module: written }, text);
    assert.deepEqual(verdicts(args), []);
    assert.equal(fs.existsSync(path.join(root, 'points.json')), false);
  }
});

test('end: a fault.json in the older form gets the module of the workflow in the inputs', () => {
  // A session that wrote {"reason"} alone: end writes qory.workflow.module of the inputs file.
  for (const [text, reason] of [
    [JSON.stringify({ reason: 'The run stopped.' }), 'The run stopped.'],
    ['not json', 'The run stopped at the end check, because the fault.json that the session ' +
      'wrote breaks its form, so the reason of the stop is lost.'],
  ]) {
    const { root, outbox, run } = faultRun(undefined,
      { workflow: { name: 'write-requirements', module: 'requirements' } });
    fs.writeFileSync(path.join(root, 'fault.json'), text);
    passes(run());
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(outbox, 'fault.json'), 'utf8')),
      { reason, module: 'requirements' }, text);
  }
});

test('end: an outputs.json that the setup left missing stops the run with fault.json', () => {
  const { root, outbox, args, run } = faultRun();
  fs.rmSync(path.join(path.dirname(path.dirname(outbox)), 'outputs.json'));
  const result = run();
  passes(result);
  assert.match(result.out, /^Fix the outputs file of the run\.\n\s+There is no outputs\.json /m);
  assert.match(result.lines.at(-1), /so the run stops: wrote fault\.json in the outbox, and the session ends with no verdict\.$/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(outbox, 'fault.json'), 'utf8')), {
    reason: 'The run stopped at the end check of its outputs, because there is no ' +
      'outputs.json beside the inputs file.', module: 'core' });
  assert.deepEqual(verdicts(args), []);
  assert.equal(fs.existsSync(path.join(root, 'points.json')), false);
  // The next end check reads that fault.json and lets the session end.
  assert.match(run().lines.at(-1), /^Checked fault\.json in the outbox: the run stopped/);
});

// checks.cjs states that only a usable outbox folder takes fault.json for a missing
// outputs.json; with a link in its place, the run escalates as for any other finding.
test('end: a missing outputs.json with an outbox that end cannot use writes no fault.json', () => {
  const { outbox, args, run } = faultRun();
  fs.rmSync(path.join(path.dirname(path.dirname(outbox)), 'outputs.json'));
  fs.renameSync(outbox, `${outbox}-real`);
  fs.symlinkSync(`${outbox}-real`, outbox);
  assert.equal(run().status, 1);
  assert.equal(fs.existsSync(`${outbox}-real/fault.json`), false);
  assert.deepEqual(verdicts(args), []);
  const header = fs.readFileSync(path.join(MODULES, 'core/skills/running-a-workflow/checks.cjs'),
    'utf8').replace(/\n\/\/ /g, ' ');
  assert.ok(header.includes('An inputs file that is no JSON object, or a qory.outbox that is no ' +
    'such folder, is a finding as any other: the run still escalates.'));
});

// A session that fails the end check three times is a fault of the factory: with an outbox
// folder, the run stops with fault.json, and no point reaches a member.
test('end: an agent that fails the end check three times stops the run with fault.json', () => {
  const { root, outbox, args, run } = faultRun();
  assert.equal(run().status, 1);
  assert.equal(run().status, 1);
  const third = run();
  passes(third);
  assert.match(third.lines.at(-1), /; check 3 of 3, so the run stops: wrote fault\.json in the outbox, and the session ends with no verdict\.$/);
  assert.deepEqual(verdicts(args), []);
  assert.equal(fs.existsSync(path.join(root, 'points.json')), false);
  const stopped = JSON.parse(fs.readFileSync(path.join(outbox, 'fault.json'), 'utf8'));
  assert.match(stopped.reason,
    /^The run stopped at the end check, because the session could not fix this in 3 checks: /);
  assert.equal(stopped.module, 'core');
});

// A judging session records passed before it ends. qory reads fault.json once the session ends,
// whatever verdict it recorded, so the third failed check stops the run there too.
test('end: after a recorded passed, the third failed check stops the run with fault.json', () => {
  const qory = sessionsQory({ 1: { verdict: 'passed' } });
  const { root, outbox, args, run } = faultRun(undefined, { qory: { ...qory,
    env: inSession(qory, '1') } });
  assert.match(run().lines.at(-1), /At check 3, the run stops with fault\.json\.$/);
  assert.equal(run().status, 1);
  const third = run();
  passes(third);
  assert.match(third.lines.at(-1), /; check 3 of 3, so the run stops: wrote fault\.json in the outbox, and the session ends with no verdict\.$/);
  assert.deepEqual(verdicts(args), []);
  assert.equal(fs.existsSync(path.join(root, 'points.json')), false);
  const stopped = JSON.parse(fs.readFileSync(path.join(outbox, 'fault.json'), 'utf8'));
  assert.match(stopped.reason,
    /^The run stopped at the end check, because the session could not fix this in 3 checks: /);
  assert.equal(stopped.module, 'core');
});

test('end: with no inputs file or no outbox, a fault.json changes nothing', () => {
  // A session outside a run gets no check.
  const outside = faultRun('The run stopped at the push, because the store failed.');
  assert.deepEqual(end(outside.root, RUN_ENV, PLUGIN).lines, ['Checked nothing: the session ' +
    'runs outside a run that qory started.']);
  // In a run with no inputs file, end finds no outbox: the third failed check escalates.
  const { third, args, root } = endThrice(null);
  passes(third);
  assert.deepEqual(verdicts(args), [`run verdict escalate --points ${path.join(root, 'points.json')}`]);
  // With an inputs file with no qory.outbox, end has no folder to write fault.json to, and
  // checks the drafts and reports.
  const bare = faultRun('The run stopped at the push, because the store failed.');
  const inputs = path.join(path.dirname(path.dirname(bare.outbox)), 'inputs.json');
  composed.writeInputs(inputs, { qory: { run_id: 'run-1', harness_extensions: {} } });
  assert.equal(bare.run().status, 1);
  assert.equal(fs.existsSync(path.join(bare.outbox, 'fault.json')), false);
});

// escalated returns a stub qory whose run recorded no verdict until run verdict, which stores
// version 2, an escalate.
function escalated() {
  const qory = stub(0, { index: { artifacts: [] }, after: verdictIndex('run_9f4n2', 2) });
  const dir = path.join(qory.bin, 'store', 'verdict', 'main', 'v2');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'verdict.json'), JSON.stringify({ verdict: 'escalate' }));
  return qory;
}

test('end: when the outbox folder takes no fault.json, the run ends through points.json', () => {
  const reason = 'The run stopped at the check of the spec before its push, because its ' +
    'format checks could not read the stored versions of the spec.';
  // A run with no finding: without fault.json, end lets the session end with no verdict.
  const plain = faultRun(undefined, { clean: true });
  passes(plain.run());
  assert.deepEqual(verdicts(plain.args), []);
  // A link in place of the outbox folder takes no fault.json, so the reason is the one point of
  // points.json, and end stores escalate. The next end call stores no second verdict.
  const linked = faultRun(reason, { clean: true, qory: escalated() });
  fs.renameSync(linked.outbox, `${linked.outbox}-real`);
  fs.symlinkSync(`${linked.outbox}-real`, linked.outbox);
  const first = linked.run();
  passes(first);
  assert.ok(first.out.includes('Make the outbox folder writable, no link: it took ' +
    `no fault.json for the stop on the next line.\n  ${reason}`), first.out);
  assert.match(first.lines.at(-1), /^Checked fault\.json, so the run stops, but the outbox folder cannot take the file: wrote 1 point to points\.json, and qory run verdict escalate exited with 0: Recorded/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(linked.root, 'points.json'), 'utf8')),
    [{ text: reason, action: 'run_again' }]);
  assert.equal(fs.existsSync(`${linked.outbox}-real/fault.json`), false);
  assert.deepEqual(verdicts(linked.args), [`run verdict escalate --points ${path.join(linked.root,
    'points.json')}`]);
  const second = linked.run();
  passes(second);
  assert.equal(second.lines.at(-1), 'Checked fault.json: the run has points.json and stored ' +
    'version 2 of verdict, so it has ended.');
  assert.equal(verdicts(linked.args).length, 1);
  // A reason with no full stop is the point as written.
  const bare = 'The run stopped at the push, because the store failed';
  const bad = faultRun(bare, { clean: true });
  fs.renameSync(bad.outbox, `${bad.outbox}-real`);
  fs.symlinkSync(`${bad.outbox}-real`, bad.outbox);
  passes(bad.run());
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(bad.root, 'points.json'), 'utf8')),
    [{ text: bare, action: 'run_again' }]);
  assert.equal(verdicts(bad.args).length, 1);
});

test('Failures: a stop of the checks script writes fault.json in place of points', () => {
  const text = fs.readFileSync(path.join(MODULES, 'core/skills/running-a-workflow/SKILL.md'),
    'utf8').replace(/\s+/g, ' ');
  assert.ok(text.includes('To stop the run with a line: when `qory.outbox` of the input file ' +
    'is an absolute path, write the line to `<folder>/fault.json` as `{"reason": "<the line>", ' +
    '"module": "<qory.workflow.module of the input file>"}`, in place of any file there, and ' +
    'run `<skill folder>/checks.cjs end <folder>/ --inputs <input file>`.'));
  // A checks script that cannot run cannot run end either, nor can the end hook: the line goes
  // to the outbox folder, where qory reads it.
  assert.ok(text.includes('When the checks script cannot run, write that JSON to `fault.json` ' +
    'in the folder `qory.outbox` of the input file instead, and run no `end`.'));
  // A start that fails and a Blocked: line of no known form are faults of the platform, not
  // decisions for a member: they stop the run as the checks script does, and no point tells
  // the member to reach the person who runs Qory.
  assert.ok(text.includes('For a start that fails, or a "Blocked:" line of a form that no ' +
    'skill of your workflow lists, stop the run with the line.'));
  assert.ok(!text.includes('person who runs Qory'));
  // An input file that cannot be read, a first pull and a push that fail are Qory's too.
  for (const line of ['stop the run with "The run could not read the ticket\'s input file',
    'stop the run with "The run could not pull the artifacts of the work item."',
    'stop the run with "The run could not push its <output>."']) {
    assert.ok(text.includes(line), line);
  }
  // A refused end leaves fault.json in the artifact folder, and the end hook's end call takes
  // it to the outbox, as stopsOnFault shows: points.json and an escalate would stop that.
  assert.ok(text.includes('Then, also when `end` is refused or fails, write no `points.json`, ' +
    'run no verdict command, and end the session with the line of the stop'));
  assert.ok(text.includes('When `qory.outbox` is no absolute path, end as "Points" lists, with ' +
    'the line of the stop and no more calls.'));
});

test('Failures: a push still refused and rules that cannot load stop the run in each workflow',
  () => {
  // Catches: a store that refuses a push three times, or a harness whose rules do not load,
  // sent to a member as a point. Neither has a fix in the workspace or the repository.
  const read = (name) => fs.readFileSync(path.join(MODULES, 'software-factory/skills', name,
    'SKILL.md'), 'utf8').replace(/\s+/g, ' ');
  const STOP = 'stop the run as "Failures" of `running-a-workflow` lists, with ';
  for (const [name, line] of [
    ['workflow-verify-implementation', '"The run could not push its verification."'],
    ['workflow-implement-fast-track', '"The run could not push its build report."'],
    ['workflow-implement-plan', '"The run could not push its build report."'],
    ['workflow-record-demos', '"The run could not push its demo evidence."']]) {
    assert.ok(read(name).includes(STOP + line), name);
  }
  assert.ok(read('workflow-analyze-request').includes('`run-artifacts` cannot be loaded: stop ' +
    'the run with "The run could not load the rules it needs, so it pushed no proposal."'));
  // A start of an agent that fails, and a plan that the planner left as it was or could not
  // make pass check, are Qory's too; a finding of the reviewer that stays keeps its point.
  assert.ok(read('workflow-implement-plan').includes('When the plan does not change, the ' +
    'second start of the planner still leaves a finding of `check`, a start of an agent ' +
    'fails, or the push fails, run `step end plan failed`, then ' + STOP + '"The run could ' +
    'not change the build plan for <the step>, so <the step> is not built."'));
  assert.ok(read('workflow-implement-plan').includes('When the second start of the reviewer ' +
    'still leaves a finding, run `step end plan failed`, then do step 8, and end with that ' +
    'line.'));
  assert.ok(read('workflow-plan-implementation').includes('When the push fails, run `step end ' +
    'plan failed` and ' + STOP + '"The run could not push its demo scenarios."'));
  assert.ok(read('workflow-review-implementation').includes('When the pull fails, or the file ' +
    'still does not exist, ' + STOP + '"The review didn\'t start: the acceptance criteria ' +
    'couldn\'t be read."'));
});

test('Failures: rules or a checks script that cannot load write fault.json to the outbox',
  () => {
  // Catches: a session that cannot load running-a-workflow, or whose checks script cannot
  // load, sent to a member as a point. Neither can take the route of "Failures", which runs
  // that script, so the line itself writes the file where qory reads it. A review session
  // has no outbox folder, so its line ends the session alone.
  const dir = path.join(MODULES, 'software-factory/skills');
  const read = (name) => fs.readFileSync(path.join(dir, name, 'SKILL.md'), 'utf8')
    .replace(/\s+/g, ' ');
  const WRITE = ', after you write it as `{"reason": "<the line>", "module": ' +
    '"<qory.workflow.module of the input file>"}` to `fault.json` in the folder `qory.outbox` ' +
    'of the input file when that is an absolute path.';
  const START = /end the session with "The run could not load the rules it needs[^"]*"/g;
  const workflows = fs.readdirSync(dir).filter((name) => name.startsWith('workflow-'));
  const reviews = ['workflow-review-fast-track', 'workflow-review-implementation',
    'workflow-review-verification'];
  let count = 0;
  for (const name of workflows) {
    const text = read(name);
    assert.equal(text.includes('end with "The run could not load the rules it needs'),
      reviews.includes(name), name);
    for (const found of text.matchAll(START)) {
      assert.ok(text.startsWith(WRITE, found.index + found[0].length), `${name}: ${found[0]}`);
      count += 1;
    }
  }
  assert.equal(count, 14);
  for (const [name, line] of [
    ['workflow-implement-plan', '"The run could not load the rules for a demo script, so it ' +
      'wrote no demo script."'],
    ['workflow-record-demos', '"The run stopped at the list of demos to film, because its ' +
      'format checks could not load."'],
    ['workflow-verify-implementation', '"The run stopped at the matrix of the verification, ' +
      'because its format checks could not load."']]) {
    assert.ok(read(name).includes(`end the session with ${line}${WRITE}`), name);
  }
});

test('The end: the result on the Run page claims only what the records show', () => {
  const text = fs.readFileSync(path.join(MODULES, 'core/skills/running-a-workflow/SKILL.md'),
    'utf8');
  const end = text.slice(text.indexOf('\n## The end\n'), text.indexOf('\n## Open findings'))
    .replace(/\s+/g, ' ');
  assert.ok(end.includes('In a run, the text you end the session with is the run\'s result ' +
    'on the Run page, whichever case of this skill ends the run.'));
  assert.ok(end.includes('State only what the output of your commands and the agents\' ' +
    'reports show: count no file and name no cause that they do not show.'));
  assert.ok(end.includes('the version of a verdict, or the name or state of a step as ' +
    'a record of the run lists it: name a step in plain words, as "Points" lists.'));
  // A session that added a summary with "the writer", "the lock" and what a change of the
  // plan needs reached the member: the end text is the lines of its case alone.
  assert.ok(end.includes('Write only the lines that the case lists, as short as they can be, ' +
    'and add no sentence of your own: no summary of the run and no list of findings.'));
  // A line of a case can have a cause that the output shows, such as "<reason>".
  assert.ok(!end.includes('and no cause'));
  assert.ok(end.includes('In a part that you write, write no word that the member cannot act ' +
    'on, such as "the writer", "the reviewer", "a start", "the lock", "escalate", ' +
    '"changes-requested", the version of a verdict'));
  assert.ok(end.includes('Write no claim about what people, a later round or a change needs ' +
    'or will do.'));
  const points = text.slice(text.indexOf('\n## Points\n'), text.indexOf('\n## The versions'))
    .replace(/\s+/g, ' ');
  // A point that said what another round does claimed what a later round will do.
  assert.ok(points.includes('A point says nothing about what another round does: it has no ' +
    'instruction, such as "Run another round.", and no question number.'));
  assert.ok(points.includes('Each line that ends the run as this section lists, here or in ' +
    'your workflow\'s skill, keeps its words'));
  assert.ok(!points.includes('It may say what another round does.'));
  // The point of a line of lock that starts with "Ask a member" said "the lock".
  const locked = text.slice(text.indexOf('\n## Locked files\n')).replace(/\s+/g, ' ');
  assert.ok(locked.includes('Name a version of the lock in the words of its type, as "Points" ' +
    'lists for `<type>`, with no version number and no words such as "the lock that counts".'));
  assert.ok(locked.includes('"Ask a member to approve X, then lock the checks: no version is ' +
    'approved." becomes "Approve X: no version is approved."'));
  // No lock prints the line of a second lock of a version any more: the run locks again by
  // itself.
  assert.ok(!locked.includes('request for changes'));
  assert.ok(!locked.includes('Then lock that version'));
  assert.ok(!locked.includes('Call a version of the lock "the lock"'));
});

// Each stop ends with one fault or one escalate: a stop that end wrote to the outbox, a stop
// that end recorded as escalate because the outbox takes no file, a rerun after that escalate,
// and a fault.json with no reason.
test('end: a stop ends with one fault or one escalate, also when end runs again', () => {
  const reason = 'The run stopped at the push, because its format checks could not start.';
  const done = faultRun(reason, { clean: true }).run();
  assert.ok(done.lines.at(-1).includes('wrote it to the outbox'), done.lines.at(-1));
  // A link in place of the outbox folder takes no fault.json: end stores one escalate. Its
  // rerun stores none.
  const linked = faultRun(reason, { clean: true, qory: escalated() });
  fs.renameSync(linked.outbox, `${linked.outbox}-real`);
  fs.symlinkSync(`${linked.outbox}-real`, linked.outbox);
  const stored = linked.run();
  assert.ok(stored.lines.at(-1).includes('cannot take the file'), stored.lines.at(-1));
  assert.equal(verdicts(linked.args).length, 1);
  passes(linked.run());
  assert.equal(verdicts(linked.args).length, 1);
  const bad = faultRun('', { clean: true });
  passes(bad.run());
  assert.equal(fs.existsSync(path.join(bad.outbox, 'fault.json')), true);
  // A fault.json that end wrote to the outbox earlier, for the setup of the run, stays.
  const setup = faultRun(undefined, { clean: true });
  fs.writeFileSync(path.join(setup.outbox, 'fault.json'), JSON.stringify({ reason }));
  const written = setup.run();
  assert.match(written.lines.at(-1), /^Checked fault\.json in the outbox: /);
});

// The session ends with no points.json also when the escalate of end failed: the end hook's
// end call sends it again.
test('end: a stop whose escalate fails sends it again at the next end call', () => {
  const reason = 'The run stopped at the push, because its format checks could not start.';
  const failing = faultRun(reason, { clean: true, qory: stub(1) });
  fs.renameSync(failing.outbox, `${failing.outbox}-real`);
  fs.symlinkSync(`${failing.outbox}-real`, failing.outbox);
  const result = failing.run();
  assert.equal(result.status, 0);
  assert.match(result.lines.at(-1), /so the run stops, but the outbox folder cannot take the /);
  assert.match(result.lines.at(-1), / run verdict escalate exited with 1: /);
  assert.equal(verdicts(failing.args).length, 1);
  passes(failing.run());
  assert.equal(verdicts(failing.args).length, 2);
});

// A failed qory prints its title line before the error: the line of end quotes the error.
test('end: a failed escalate quotes the error of qory, not its title line', () => {
  const reason = 'The run stopped at the push, because its format checks could not start.';
  const failing = faultRun(reason,
    { clean: true, qory: stub(1, { error: '✗ Sign in to qory first.' }) });
  fs.renameSync(failing.outbox, `${failing.outbox}-real`);
  fs.symlinkSync(`${failing.outbox}-real`, failing.outbox);
  const result = failing.run();
  assert.equal(result.status, 0);
  assert.match(result.lines.at(-1),
    / run verdict escalate exited with 1: ✗ Sign in to qory first\.$/);
});

// With a qory.outbox that is not an absolute path, end has no outbox folder: the session ends
// as "Points" with its one escalate and calls no end, and the end hook records no second one.
test('Failures: a relative qory.outbox is no outbox, so the run gets one escalate', () => {
  const reason = 'The run stopped at the push, because its format checks could not start.';
  const relative = faultRun(reason, { clean: true, qory: escalated() });
  composed.writeInputs(relative.inputs, { qory: { run_id: 'run-1', harness_extensions: {},
    outbox: 'outbox' } });
  // An end call writes no fault.json.
  relative.run();
  assert.equal(fs.existsSync(path.join(relative.outbox, 'fault.json')), false);
  assert.equal(fs.existsSync(path.join(tmp, 'outbox', 'fault.json')), false);
  // The session ends as "Points": points.json and its escalate. The end hook stores no more.
  write(relative.root, 'points.json', [{ text: reason, action: 'run_again' }]);
  older(relative.root);
  const qory = path.join(path.dirname(relative.args), 'qory');
  const { spawnSync } = require('node:child_process');
  assert.equal(spawnSync(qory, ['run', 'verdict', 'escalate', '--points',
    path.join(relative.root, 'points.json')]).status, 0);
  const hook = relative.run();
  passes(hook);
  assert.match(hook.lines.at(-1), /, so it has ended\.$/);
  assert.equal(verdicts(relative.args).length, 1);
});

test('end: a fault.json with a line break ends with exactly one of a fault or an escalate', () => {
  const broken = JSON.stringify({ reason: 'The run stopped at the push,\nbecause the store ' +
    'failed.' });
  const fixed = 'The run stopped at the push, because the store failed.';
  // The first check writes the fixed line: a fault, and no verdict. The end hook after it
  // changes nothing.
  const follows = faultRun(undefined, { qory: escalated() });
  fs.writeFileSync(path.join(follows.root, 'fault.json'), broken);
  passes(follows.run());
  passes(follows.run());
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(follows.outbox, 'fault.json'), 'utf8')),
    { reason: fixed, module: 'core' });
  assert.deepEqual(verdicts(follows.args), []);
  assert.equal(fs.existsSync(path.join(follows.root, 'points.json')), false);
  // A session that ended as "Points" and stored escalate: the end hook then finds it, and
  // writes no fault.json.
  const qory = escalated();
  const points = faultRun(undefined, { qory });
  write(points.root, 'points.json', [{ text: fixed, action: 'run_again' }]);
  const { spawnSync } = require('node:child_process');
  assert.equal(spawnSync(path.join(qory.bin, 'qory'), ['run', 'verdict', 'escalate', '--points',
    path.join(points.root, 'points.json')]).status, 0);
  fs.writeFileSync(path.join(points.root, 'fault.json'), broken);
  const hook = points.run();
  passes(hook);
  assert.match(hook.lines.at(-1), /^Checked fault\.json: the run has points\.json and stored /);
  assert.equal(fs.existsSync(path.join(points.outbox, 'fault.json')), false);
  assert.equal(verdicts(points.args).length, 1);
});

test('end: a registry that cannot load stops no fault.json from reaching the outbox', () => {
  const plugin = corePlugin();
  const skill = (name) => {
    const folder = path.join(plugin, 'skills', name);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'workflow-checks.cjs'),
      'module.exports = () => ({ end: () => [] });\n');
    return folder;
  };
  // Two checks at the end stop the load of the registry, with exit 3.
  const trusted = trusting(skill('one'), skill('two'));
  const reason = 'The run stopped at the push, because its format checks could not start.';
  const { root, outbox, inputs } = faultRun(reason, { clean: true });
  const run = () => call({ cwd: tmp, plugin: inRun(plugin), trusted, env: RUN_ENV },
    ['end', root, '--inputs', inputs]);
  const result = run();
  passes(result);
  assert.match(result.lines.at(-1), /^Checked fault\.json, so the run stops: /);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(outbox, 'fault.json'), 'utf8')),
    { reason, module: SESSION_MODULE });
  // Without fault.json, the registry still stops end with exit 3.
  fs.rmSync(path.join(root, 'fault.json'));
  fs.rmSync(path.join(outbox, 'fault.json'));
  assert.equal(run().status, 3);
});

test('Failures: a developer with no tool for the step stops the run, not a member point', () => {
  // Catches: a missing tool of the factory reported as a change to the build plan, a criterion
  // or a "needs <type>" line, each of which ends with a point for a member.
  const read = (...parts) => fs.readFileSync(path.join(MODULES, 'software-factory', ...parts),
    'utf8').replace(/\s+/g, ' ');
  for (const agent of ['software-developer.md', 'software-debugger.md']) {
    assert.ok(read('agents', agent).includes('- If no command you may run can make a file or ' +
      'change that the step needs, change no file, and report `Blocked: no tool can <what>`.'),
      agent);
  }
  // The form starts with no "needs", so "Failures" never takes it for a missing artifact; the
  // workflows list no form for it, so it stops the run as a Blocked: line of no known form.
  assert.ok(read('skills', 'workflow-implement-plan', 'SKILL.md').includes('Any other ' +
    '`blocked` report ends the run as "Failures" lists.'));
  assert.ok(read('skills', 'workflow-implement-fast-track', 'SKILL.md').includes('Any other ' +
    '`blocked` report: run `step end <step> failed --report <file>`, then end as "Failures" ' +
    'lists.'));
  assert.ok(read('skills', 'workflow-fix-failed-checks', 'SKILL.md').includes('- For a line ' +
    '`Blocked: no tool can` or `Blocked: the checks cannot read the build plan`, run no later ' +
    'check, and stop the run with the line of "Any other case" of "Failures" of ' +
    '`running-a-workflow`.'));
});

test('Failures: a developer whose run cannot read the build plan stops the run, not a member ' +
  'point', () => {
  // Catches: an exit 3 of a run on the format of the build plan reported as a change to the
  // build plan, which sends a planner that cannot fix the format and ends with a member point.
  const read = (...parts) => fs.readFileSync(path.join(MODULES, 'software-factory', ...parts),
    'utf8').replace(/\s+/g, ' ');
  const line = '`Blocked: the checks cannot read the build plan`';
  for (const agent of ['software-developer.md', 'software-debugger.md']) {
    const text = read('agents', agent);
    const rule = '- If a `run` exits with 3 and its first line is `Push a build plan that ' +
      `passes its check.\`, change no file, and report ${line}.`;
    assert.ok(text.includes(rule), agent);
    // The rule comes before the line for a change to the build plan, which it replaces here.
    assert.ok(text.indexOf(rule) < text.indexOf('`Blocked: needs a change to the build plan:'),
      agent);
  }
  // The first line is that of a build plan that the run cannot read.
  const plan = fs.readFileSync(path.join(MODULES, 'software-factory', 'skills',
    'running-a-software-workflow', 'lib', 'plan.cjs'), 'utf8');
  assert.ok(plan.includes("fix: 'Push a build plan that passes its check.'"));
  // The form starts with no "needs"; implement-plan and the fast track list no form for it,
  // and fix-failed-checks stops the run with it.
  assert.ok(read('skills', 'workflow-implement-plan', 'SKILL.md').includes('Any other ' +
    '`blocked` report ends the run as "Failures" lists.'));
  assert.ok(read('skills', 'workflow-implement-fast-track', 'SKILL.md').includes('Any other ' +
    '`blocked` report: run `step end <step> failed --report <file>`, then end as "Failures" ' +
    'lists.'));
  for (const name of ['workflow-implement-plan', 'workflow-implement-fast-track']) {
    assert.ok(!read('skills', name, 'SKILL.md').includes('the checks cannot read'), name);
  }
  assert.ok(read('skills', 'workflow-fix-failed-checks', 'SKILL.md').includes('- For a line ' +
    `\`Blocked: no tool can\` or ${line}, run no later check, and stop the run with the line ` +
    'of "Any other case" of "Failures" of `running-a-workflow`.'));
});

test('Failures: an exit 1 of the checks script writes fault.json to the outbox, but not in ' +
  'a review session', () => {
  // An exit 1 is a script that cannot load or a disk with no room: Qory's to fix, not a
  // member's, and the session writes the stop where qory reads it. A review session has no
  // outbox folder, so its exit 1 stays a point.
  const skill = (name) => fs.readFileSync(path.join(MODULES, 'software-factory', 'skills', name,
    'SKILL.md'), 'utf8').replace(/\s+/g, ' ');
  const WRITE = ', after you write it as `{"reason": "<the line>", "module": ' +
    '"<qory.workflow.module of the input file>"}` to `fault.json` in the folder `qory.outbox` ' +
    'of the input file when that is an absolute path.';
  for (const [name, text] of [
    ['running-a-software-workflow', 'When `changes` exits with 1, end the session with "The ' +
      'run stopped at the comparison of the criteria with the acceptance lock, because its ' +
      'format checks could not load."' + WRITE],
    ['workflow-review-implementation', 'With 1, start no member, and end as "Points" lists, with ' +
      '"The run stopped at the start of the reviewers, because the disk has no room for their ' +
      'copies of the working folder." With 2 or more, end as "Failures" lists for the checks ' +
      'script.'],
  ]) {
    assert.ok(skill(name).includes(text), `${name}: ${text}`);
  }
});

test('The end: a workflow runs verdict passed, unless qory.workflow.judges is false', () => {
  const text = fs.readFileSync(path.join(MODULES, 'core/skills/running-a-workflow/SKILL.md'),
    'utf8').replace(/\s+/g, ' ');
  assert.ok(text.includes('When the run is alone and no case in this skill ended it, run ' +
    '`<qory> run verdict passed`, with questions open or not. When `qory.workflow.judges` of ' +
    '`inputs.json` is `false`, run no verdict command; a case of "Points" still records its ' +
    'verdict.'));
  assert.doesNotMatch(text, /stage\.reviewers|stage that has reviewers/);
});

// A run whose starts ran out goes round only where its workflow sits in a loop of Qory Apiary,
// which its skill states, and only with run_again points: qory refuses an answer point on
// changes-requested, and a member decides an answer point.
test('Points: changes-requested only for a run that goes round, after its starts ran out', () => {
  const text = fs.readFileSync(path.join(MODULES, 'core/skills/running-a-workflow/SKILL.md'),
    'utf8').replace(/\s+/g, ' ');
  for (const words of [
    'When the run is alone, record one of these verdicts:',
    // A finding marked person goes to a member also when its point is run_again, such as
    // when the questions push failed: the marks decide, not the actions of the points.
    '- `changes-requested` when every point is `run_again`, no finding left is marked ' +
      '`person`, the skill of your workflow states that its run goes round, and the starts of ' +
      'an agent ran out: a finding left after a reviewer\'s last start that fails a push, a ' +
      'draft that still fails `check` when its writer has no more starts, or an end that your ' +
      'workflow\'s skill names as one.',
    'before the first agent starts: once per session, and again only when you lost its output.',
    // A check or lock line for a member never goes round: only a member can do that work.
    'An end with a line of the checks script that starts with "Ask a member" is none of these.',
    '- `escalate` in every other case.',
    // qory allows each of the two commands in the form of its literal line, the session of
    // write-acceptance-checks included. The session ends with the line that a skill lists and
    // adds no summary of its own.
    'Run `<qory> run verdict changes-requested --points <folder>/points.json` or ' +
      '`<qory> run verdict escalate --points <folder>/points.json`. End with the line that a ' +
      'skill lists for the end, else with the text of the first point, and write nothing more.',
    // A finding that breaks nothing and is left after the last review gets no point, so it
    // spends no round; the end after a push has findings for a member only.
    'A finding marked `writer` and `no break` that is left after the last start gets no ' +
      'point. With no other finding left, do the pushes and end as "The end" lists. Each other ' +
      'finding left gets a point: `answer` for one marked `person`, and `run_again` for one ' +
      'marked `writer`.',
    'end with "The run could not settle its review findings, so it pushed no <output>." That ' +
      'end can go round, as "Points" lists. With any other finding left that gets a point, do ' +
      'the pushes, and end with "The run pushed <output> with review findings left.", so that ' +
      'a member decides on those findings.']) {
    assert.ok(text.includes(words), words);
  }
});

test('end: an end.json that cannot be read counts as the last check', () => {
  for (const text of ['{', '{"failures": 1.5}', '{"failures": -1}', '{"failures": "x"}', '[]']) {
    const root = fixture(['spec.md', '## Background', IMAGE_SPEC]);
    started(root, {});
    fs.writeFileSync(path.join(root, '.reports', 'end.json'), text);
    const { args, env } = stub();
    const result = end(root, env);
    passes(result);
    assert.match(result.lines.at(-1), /; check 3 of 3, so the run ends: wrote 1 point to points\.json/,
      text);
    assert.equal(verdicts(args).length, 1);
  }
});

test('end: a passing check sets the count back to 0', () => {
  const root = fixture(['spec.md', '## Background', IMAGE_SPEC]);
  started(root, {});
  assert.equal(end(root).status, 1);
  assert.equal(end(root).status, 1);
  version(root, 'spec', 1, 'spec.md', fs.readFileSync(path.join(root, 'spec.md'), 'utf8'));
  passes(end(root));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, '.reports', 'end.json'), 'utf8')),
    { failures: 0 });
});

// harnessHome makes a folder with the layout of a composed harness, hooks/ and
// modules/<name>/, and returns it.
function harnessHome() {
  const home = path.join(tmp, `home-${++folders}`);
  fs.mkdirSync(path.join(home, 'modules'), { recursive: true });
  fs.symlinkSync(path.join(MODULES, 'core', 'hooks'), path.join(home, 'hooks'));
  for (const module of ['core', 'software-factory']) {
    fs.symlinkSync(path.join(MODULES, module), path.join(home, 'modules', module));
  }
  return home;
}

let sessionFiles = 0;

// hookArgs writes env as the session's environment of the harness home of script, a hook at
// <home>/hooks/, as Forager and qory write it in a run: to a new file, whose path goes to
// qory.session_env of <home>/inputs.json, when the home has one. The hook reads its environment
// from that file alone. It returns the arguments of node for the hook: on Claude Code, also the
// project folder, which the command gives as an argument.
function hookArgs(script, env) {
  const inputs = path.join(path.dirname(path.dirname(script)), 'inputs.json');
  if (fs.existsSync(inputs)) {
    const data = JSON.parse(fs.readFileSync(inputs, 'utf8'));
    const file = path.join(tmp, `session-env-${sessionFiles += 1}.json`);
    fs.writeFileSync(file, JSON.stringify(Object.fromEntries(Object.entries(env)
      .filter(([, value]) => typeof value === 'string'))));
    fs.writeFileSync(inputs, JSON.stringify({ ...data, qory: { ...data.qory, session_env: file } }));
  }
  return script.endsWith('-claude.cjs') ? [script, env.CLAUDE_PROJECT_DIR || ''] : [script];
}

// runHarnessHome returns a harnessHome with an inputs.json whose qory.run_id is run-1, as qory
// writes it in a run: the end check from it runs in that run.
function runHarnessHome() {
  const home = harnessHome();
  fs.writeFileSync(path.join(home, 'inputs.json'), JSON.stringify({ qory: { run_id: 'run-1' } }));
  return home;
}

// A target repository whose package.json sets "type": "module" makes Node load each .js file
// below it as an ES module, where require is not defined. The scripts of the modules end in
// .cjs, so Node loads them as CommonJS there too.
test('the scripts and hooks run in a repository whose package.json sets "type": "module"', () => {
  const { spawnSync } = require('node:child_process');
  const repo = path.join(tmp, `module-type-${++folders}`);
  const home = path.join(repo, '.qory', 'harness');
  for (const module of ['core', 'software-factory']) {
    fs.cpSync(path.join(MODULES, module), path.join(home, 'modules', module), { recursive: true });
  }
  fs.cpSync(path.join(MODULES, 'core', 'hooks'), path.join(home, 'hooks'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'package.json'), '{ "type": "module" }\n');
  const work = path.join(repo, 'work');
  fs.mkdirSync(path.join(work, '.qory', 'artifacts'), { recursive: true });
  fs.mkdirSync(path.join(work, '.git'));
  const artifacts = path.join(repo, 'artifacts');
  fs.cpSync(TESTDATA, artifacts, { recursive: true });
  for (const [type, file] of [['acceptance-criteria', CRITERIA],
    ['questions', 'questions.json']]) {
    fs.mkdirSync(path.join(artifacts, type, 'main', 'v1'), { recursive: true });
    fs.copyFileSync(path.join(TESTDATA, file), path.join(artifacts, type, 'main', 'v1', file));
  }
  // With no QORY_RUN_ID, no script reads or writes /tmp/qory-artifacts, and each hook still
  // loads every file that it requires.
  const env = { PATH: process.env.PATH, QORY_HARNESS_HOME: home, CLAUDE_PROJECT_DIR: work };
  const node = (script, args, input, cwd = artifacts) => spawnSync(process.execPath,
    [path.join(home, script), ...args], { cwd, env, input, encoding: 'utf8' });
  // The same code in a .js file does not load.
  fs.copyFileSync(path.join(home, 'hooks', 'end-gate.cjs'), path.join(home, 'hooks', 'control.js'));
  assert.match(node('hooks/control.js', []).stderr, /require is not defined in ES module scope/);
  const skills = 'modules/software-factory/skills/running-a-software-workflow';
  for (const [script, args] of [
    ['modules/core/skills/running-a-workflow/checks.cjs', ['push', 'questions', 'questions.json']],
    ['modules/core/scripts/push-check.cjs', ['push', 'review-comments', 'review-comments.json']],
    [`${skills}/workflow-checks.cjs`, ['push', 'spec', 'spec.md']]]) {
    const ran = node(script, args);
    assert.equal(ran.status, 0, `${script}: ${ran.stdout}${ran.stderr}`);
  }
  const input = JSON.stringify({ cwd: work, hook_event_name: 'PreToolUse', tool_name: 'Read',
    tool_input: { file_path: path.join(work, 'a.md') } });
  const hooks = fs.readdirSync(path.join(home, 'hooks'))
    .filter((name) => /^(end-gate|tool-guard|reports-guard)-[a-z]+\.cjs$/.test(name));
  assert.equal(hooks.length, 10, hooks.join(', '));
  for (const name of hooks) {
    // Claude Code gives the project folder as the argument of its hooks.
    const ran = node(`hooks/${name}`, name.endsWith('-claude.cjs') ? [work] : [], input, work);
    assert.equal(ran.status, 0, `${name}: ${ran.stdout}${ran.stderr}`);
    assert.doesNotMatch(`${ran.stdout}${ran.stderr}`, /crashed|did not run|ES module/, name);
  }
  // With no argument, each other script prints its usage and exits 2, and reads or writes
  // no file.
  for (const script of ['modules/core/skills/running-a-workflow/versions.cjs',
    'modules/software-factory/skills/designing-mockups/pack-mockups.cjs',
    'modules/software-factory/skills/designing-mockups/render-mockups.cjs']) {
    const ran = node(script, []);
    const out = `${ran.stdout}${ran.stderr}`;
    assert.equal(ran.status, 2, `${script}: ${out}`);
    assert.match(ran.stderr, new RegExp(`^Usage: ${path.basename(script)} `, 'm'), script);
    assert.doesNotMatch(out, /ES module|require is not defined/, script);
  }
});

test('end-gate takes .qory/artifacts of the project folder, also from a subfolder', () => {
  const { base, folder } = require(path.join(MODULES, 'core', 'hooks', 'end-gate.cjs'));
  const work = path.join(tmp, `project-${++folders}`);
  const sub = path.join(work, 'src', 'deep');
  fs.mkdirSync(sub, { recursive: true });
  fs.mkdirSync(path.join(work, '.qory', 'artifacts'), { recursive: true });
  fs.mkdirSync(path.join(work, '.git'));
  const env = { PATH: process.env.PATH };
  assert.equal(base(sub, env), work);
  assert.equal(folder(sub, env), path.join(work, '.qory', 'artifacts'));
  assert.equal(base(sub, { CLAUDE_PROJECT_DIR: '/elsewhere' }), '/elsewhere');
  // The walk starts at CLAUDE_PROJECT_DIR, which Gemini CLI sets to the session's folder.
  assert.equal(base(tmp, { CLAUDE_PROJECT_DIR: sub }), work);
  // The walk stops at the folder with .git.
  const nested = path.join(work, 'vendor', 'lib');
  fs.mkdirSync(path.join(nested, 'x'), { recursive: true });
  fs.mkdirSync(path.join(nested, '.git'));
  fs.rmSync(path.join(work, '.git'), { recursive: true });
  assert.equal(base(path.join(nested, 'x'), env), path.join(nested, 'x'));
});

test('end-gate reads the lists from inputs.json of the harness home, else the report', (t) => {
  if (fs.existsSync('/tmp/qory-artifacts')) {
    t.skip('/tmp/qory-artifacts exists, so a run checks that folder');
    return;
  }
  const { check } = require(path.join(MODULES, 'core', 'hooks', 'end-gate.cjs'));
  const script = path.join(runHarnessHome(), 'hooks', 'end-gate.cjs');
  const billing = /sensitive area "billing"/;
  // gate runs the hook in a new checkout with a fast track on BILLING_FILE, the harness
  // report report under it when given, and the harness home home when given.
  const gate = ({ report, home } = {}) => {
    const work = path.join(tmp, `gate-${++folders}`);
    fs.mkdirSync(path.join(work, '.git'), { recursive: true });
    fs.mkdirSync(path.join(work, '.qory'));
    fs.cpSync(fastWith(BILLING_FILE), path.join(work, '.qory', 'artifacts'), { recursive: true });
    if (report) withReport(work, report);
    const env = { ...RUN_ENV };
    delete env.CLAUDE_PROJECT_DIR;
    delete env.QORY_HARNESS_HOME;
    if (home) env.QORY_HARNESS_HOME = home;
    return check({ cwd: work, script, env });
  };
  const home = (text) => {
    const folder = path.join(tmp, `harness-home-${++folders}`);
    fs.mkdirSync(folder);
    // qory writes outputs.json beside each inputs.json.
    if (text !== undefined) {
      fs.writeFileSync(path.join(folder, 'inputs.json'), text);
      fs.writeFileSync(path.join(folder, 'outputs.json'), '[]');
    }
    return folder;
  };
  const removed = JSON.stringify({ qory: { harness_extensions: factory(REMOVE_BILLING) } });
  // The file of the home wins over a report that differs, as for check and push.
  passes(pushIn(fastWith(BILLING_FILE), path.join(home(removed), 'inputs.json')));
  assert.doesNotMatch(gate({ report: {}, home: home(removed) }).text, billing);
  assert.match(gate({ report: REMOVE_BILLING, home: home('{"qory": {"harness_extensions": {}}}') })
    .text, billing);
  // With no variable, or no file in the home, the hook reads the report.
  assert.doesNotMatch(gate({ report: REMOVE_BILLING }).text, billing);
  assert.match(gate().text, billing);
  assert.doesNotMatch(gate({ report: REMOVE_BILLING, home: home() }).text, billing);
  // A relative QORY_HARNESS_HOME is ignored, also when the file exists under it.
  const relative = path.relative(process.cwd(), home(removed));
  assert.equal(require(path.join(MODULES, 'core', 'hooks', 'end-gate.cjs'))
    .inputsFile({ QORY_HARNESS_HOME: relative }), null);
  assert.match(gate({ report: {}, home: relative }).text, billing);
  // A file that is no valid JSON is a finding, with no fallback to the report.
  const broken = gate({ report: REMOVE_BILLING, home: home('{"qory": ') });
  assert.equal(broken.status, 1, broken.text);
  assert.match(broken.text, /Give --inputs the inputs\.json that qory wrote for the run\.\n {2}".*" is no valid JSON\./);
});

test('end-gate runs no check in the session of a hook\'s agent', (t) => {
  if (fs.existsSync('/tmp/qory-artifacts')) {
    t.skip('/tmp/qory-artifacts exists, so a run checks that folder');
    return;
  }
  const { spawnSync } = require('node:child_process');
  const gateModule = require(path.join(MODULES, 'core', 'hooks', 'end-gate.cjs'));
  const harness = runHarnessHome();
  const script = path.join(harness, 'hooks', 'end-gate.cjs');
  // A checkout with a fast track on BILLING_FILE, which the end check finds.
  const work = path.join(tmp, `hook-gate-${++folders}`);
  fs.mkdirSync(path.join(work, '.git'), { recursive: true });
  fs.mkdirSync(path.join(work, '.qory'));
  fs.cpSync(fastWith(BILLING_FILE), path.join(work, '.qory', 'artifacts'), { recursive: true });
  const envWith = (qory) => {
    const home = path.join(tmp, `hook-home-${++folders}`);
    fs.mkdirSync(home);
    composed.writeInputs(path.join(home, 'inputs.json'), { qory });
    const env = { ...RUN_ENV, QORY_HARNESS_HOME: home };
    delete env.CLAUDE_PROJECT_DIR;
    return env;
  };
  const billing = /sensitive area "billing"/;
  // Without qory.hook_session the check runs and finds the fast track.
  const plain = envWith({ harness_extensions: {} });
  assert.equal(gateModule.hookSession(plain), false);
  assert.match(gateModule.check({ cwd: work, script, env: plain }).text, billing);
  // With qory.hook_session, of any value, the check does not run, also with no checks script.
  const none = path.join(tmp, `no-home-${++folders}`, 'hooks', 'end-gate.cjs');
  for (const value of [{ report: '/r/report.json' }, {}, { report: 'report.json' }, null, 'x']) {
    const env = envWith({ harness_extensions: {}, [gateModule.HOOK_SESSION]: value });
    assert.equal(gateModule.hookSession(env), true, JSON.stringify(value));
    assert.deepEqual(gateModule.check({ cwd: work, script, env }), { status: 0, text: '' });
    assert.deepEqual(gateModule.check({ cwd: work, script: none, env }), { status: 0, text: '' });
  }
  assert.equal(gateModule.HOOK_SESSION, 'hook_session');
  // The adapters of Claude Code and Codex let the session end and print nothing. They read
  // the inputs.json of the home that they lie in.
  composed.writeInputs(path.join(harness, 'inputs.json'),
    { qory: { run_id: 'run-1', hook_session: { report: '/r/report.json' } } });
  for (const name of ['end-gate-claude.cjs', 'end-gate-codex.cjs']) {
    const ran = spawnSync(process.execPath, [path.join(harness, 'hooks', name), work],
      { cwd: work, input: JSON.stringify({ cwd: work }), encoding: 'utf8' });
    assert.equal(ran.status, 0, `${name}: ${ran.stdout}${ran.stderr}`);
    assert.equal(`${ran.stdout}${ran.stderr}`, '', name);
  }
});

test('end-gate writes fault.json when the end check crashes, or exits 2 or 3', () => {
  const { check } = require(path.join(MODULES, 'core', 'hooks', 'end-gate.cjs'));
  const { readFault } = require(path.join(path.dirname(SCRIPT), 'lib/outbox.cjs'));
  // gateWith runs the end gate of a home whose checks.cjs is script, none for null, with an
  // inputs.json that has qory.outbox unless outbox is false.
  const gateWith = (script, outbox = true) => {
    const home = path.join(tmp, `gate-home-${++folders}`);
    const running = path.join(home, 'modules', 'core', 'skills', 'running-a-workflow');
    fs.mkdirSync(running, { recursive: true });
    if (script !== null) fs.writeFileSync(path.join(running, 'checks.cjs'), script);
    const box = path.join(home, '.qory', 'outbox');
    fs.writeFileSync(path.join(home, 'inputs.json'), JSON.stringify({ qory: { run_id: 'run-1',
      ...(outbox ? { outbox: box } : {}) } }));
    const run = () => check({ cwd: tmp, script: path.join(home, 'hooks', 'end-gate.cjs'),
      env: { ...process.env, QORY_HARNESS_HOME: home } });
    return { run, box, file: path.join(box, 'fault.json') };
  };
  const wrote = 'Wrote fault.json to the outbox folder, so the run stops as a fault of the ' +
    'harness.';
  const start = 'The run stopped at the end check, because ';
  for (const [script, status, cause] of [
    ['exports.main = () => { throw new Error(\'boom\\nsecond line\'); };\n', 4,
      'its script crashed with the error boom.'],
    [null, 4, /^its script crashed with the error Cannot find module '.*checks\.cjs'/],
    ['exports.main = () => 2;\n', 2, 'its script got arguments that it does not take.'],
    ['exports.main = () => { console.log(\'Name a file that exists.\'); return 3; };\n', 3,
      'its script could not read an input, and printed: Name a file that exists.'],
    ['exports.main = () => 3;\n', 3, 'its script could not read an input.'],
  ]) {
    const { run, file } = gateWith(script);
    const result = run();
    assert.equal(result.status, status, result.text);
    assert.equal(result.text.split('\n').at(-1), wrote);
    const { reason, module } = readFault(file);
    assert.equal(module, 'core');
    assert.ok(reason.startsWith(start), reason);
    if (typeof cause === 'string') assert.equal(reason.slice(start.length), cause);
    else assert.match(reason.slice(start.length), cause);
    // A second failed check keeps the fault.json of the first.
    fs.writeFileSync(file, JSON.stringify({ reason: 'The run stopped at the push, because the ' +
      'store failed.' }));
    assert.doesNotMatch(run().text, /Wrote fault\.json/);
    assert.equal(readFault(file).reason, 'The run stopped at the push, because the store failed.');
  }
  // With no qory.outbox, a link as the outbox folder, or a check that exits 0 or 1, the gate
  // writes no fault.json, and the text is that of the check.
  const bare = gateWith('exports.main = () => 2;\n', false);
  assert.deepEqual(bare.run(), { status: 2, text: '' });
  assert.equal(fs.existsSync(bare.file), false);
  const linked = gateWith('exports.main = () => 3;\n');
  fs.mkdirSync(`${linked.box}-real`, { recursive: true });
  fs.symlinkSync(`${linked.box}-real`, linked.box);
  assert.deepEqual(linked.run(), { status: 3, text: '' });
  assert.equal(fs.existsSync(path.join(`${linked.box}-real`, 'fault.json')), false);
  for (const status of [0, 1]) {
    const { run, file } = gateWith(`exports.main = () => ${status};\n`);
    assert.deepEqual(run(), { status, text: '' });
    assert.equal(fs.existsSync(file), false);
  }
});

test('end-gate writes no fault.json when end.json records a verdict of the session', (t) => {
  if (fs.existsSync('/tmp/qory-artifacts')) {
    t.skip('/tmp/qory-artifacts exists, so a run checks that folder');
    return;
  }
  const { check } = require(path.join(MODULES, 'core', 'hooks', 'end-gate.cjs'));
  // A session that ends through "Points": with no outbox folder, end fails three checks and
  // stores escalate, and records its version for session 2 in end.json.
  const qory = escalated();
  qory.env = { ...qory.env, QORY_SESSION: '2' };
  const ended = faultRun(undefined, { qory });
  composed.writeInputs(ended.inputs, { qory: { run_id: 'run-1', harness_extensions: {} } });
  assert.equal(ended.run().status, 1);
  assert.equal(ended.run().status, 1);
  assert.match(ended.run().lines.at(-1), /so the run ends: .* escalate exited with 0/);
  assert.equal(verdicts(ended.args).length, 1);
  const counter = fs.readFileSync(path.join(ended.root, '.reports', 'end.json'), 'utf8');
  assert.deepEqual(JSON.parse(counter).verdicts, { 2: 2 });
  // gate runs the end gate of session in a checkout whose end.json is text, with a checks
  // script that exits 3, and returns whether it wrote fault.json.
  const gate = (session, text) => {
    const home = path.join(tmp, `gate-home-${++folders}`);
    const running = path.join(home, 'modules', 'core', 'skills', 'running-a-workflow');
    fs.mkdirSync(running, { recursive: true });
    fs.writeFileSync(path.join(running, 'checks.cjs'), 'exports.main = () => 3;\n');
    const box = path.join(home, '.qory', 'outbox');
    fs.writeFileSync(path.join(home, 'inputs.json'), JSON.stringify({ qory: { run_id: 'run-1',
      outbox: box } }));
    const work = path.join(tmp, `gate-work-${++folders}`);
    fs.mkdirSync(path.join(work, '.git'), { recursive: true });
    fs.mkdirSync(path.join(work, '.qory', 'artifacts', '.reports'), { recursive: true });
    fs.writeFileSync(path.join(work, '.qory', 'artifacts', '.reports', 'end.json'), text);
    const env = { ...process.env, QORY_HARNESS_HOME: home, QORY_SESSION: session };
    delete env.CLAUDE_PROJECT_DIR;
    delete env.QORY_RUN_ID;
    if (session === null) delete env.QORY_SESSION;
    const result = check({ cwd: work, script: path.join(home, 'hooks', 'end-gate.cjs'), env });
    assert.equal(result.status, 3);
    return fs.existsSync(path.join(box, 'fault.json'));
  };
  assert.equal(gate('2', counter), false);
  // Another session, a session that only saw the version of another one, no QORY_SESSION,
  // and an end.json that cannot be read: the gate writes fault.json.
  assert.equal(gate('3', counter), true);
  assert.equal(gate('2', JSON.stringify({ failures: 0, verdicts: { 1: 2, 2: 2 } })), true);
  assert.equal(gate(null, counter), true);
  assert.equal(gate('2', '{'), true);
});

// With a checks script that cannot load, or one that exits 3 at every call, the session follows
// "Failures": it writes fault.json, its end call fails, and it ends with no points.json and no
// verdict, so the gate writes fault.json to the outbox. After a session that ended through
// "Points" itself, the gate writes none.
test('end-gate writes fault.json after a failed end call, and none after Points', (t) => {
  if (fs.existsSync('/tmp/qory-artifacts')) {
    t.skip('/tmp/qory-artifacts exists, so a run checks that folder');
    return;
  }
  const { spawnSync } = require('node:child_process');
  const { check } = require(path.join(MODULES, 'core', 'hooks', 'end-gate.cjs'));
  const reason = 'The run stopped at the push, because its format checks could not start: ' +
    'a file of the script is missing.';
  const point = [{ text: reason, action: 'run_again' }];
  // gateHome makes a harness home whose checks.cjs is script, with an outbox in inputs.json, and
  // a checkout with an artifact folder. gate runs the end gate there with the status status.
  const gateHome = (script, status) => {
    const home = path.join(tmp, `gate-home-${++folders}`);
    const running = path.join(home, 'modules', 'core', 'skills', 'running-a-workflow');
    fs.mkdirSync(running, { recursive: true });
    const checks = path.join(running, 'checks.cjs');
    fs.writeFileSync(checks, script);
    const box = path.join(home, '.qory', 'outbox');
    const inputs = path.join(home, 'inputs.json');
    fs.writeFileSync(inputs, JSON.stringify({ qory: { run_id: 'run-1', outbox: box } }));
    const work = path.join(tmp, `gate-work-${++folders}`);
    fs.mkdirSync(path.join(work, '.git'), { recursive: true });
    const root = path.join(work, '.qory', 'artifacts');
    fs.mkdirSync(path.join(root, '.reports'), { recursive: true });
    const qory = escalated();
    const env = { ...qory.env, QORY_HARNESS_HOME: home, QORY_SESSION: '2' };
    delete env.CLAUDE_PROJECT_DIR;
    delete env.QORY_RUN_ID;
    const gate = () => {
      const result = check({ cwd: work, script: path.join(home, 'hooks', 'end-gate.cjs'), env });
      assert.equal(result.status, status, result.text);
      return result;
    };
    const fault = () => fs.existsSync(path.join(box, 'fault.json'));
    // points runs the steps of "Points": points.json with the line of the stop, and escalate.
    const points = () => {
      write(root, 'points.json', point);
      assert.equal(spawnSync(path.join(qory.bin, 'qory'), ['run', 'verdict', 'escalate',
        '--points', path.join(root, 'points.json')]).status, 0);
    };
    return { root, checks, inputs, work, env, args: qory.args, gate, fault, points };
  };
  for (const [script, status] of [
    ['throw new Error("Cannot find module \'./lib/base.cjs\'");\n', 4],
    ['exports.main = () => { console.log("Name a file that exists."); return 3; };\n' +
      'if (require.main === module) process.exitCode = exports.main();\n', 3],
  ]) {
    const run = gateHome(script, status);
    write(run.root, 'fault.json', { reason, module: SESSION_MODULE });
    const own = spawnSync(process.execPath, [run.checks, 'end', run.root, '--inputs', run.inputs],
      { cwd: run.work, env: run.env, encoding: 'utf8' });
    assert.notEqual(own.status, 0, own.stdout + own.stderr);
    assert.match(run.gate().text, /Wrote fault\.json/);
    assert.equal(run.fault(), true);
    assert.equal(verdicts(run.args).length, 0);
  }
  // A points.json that end marks as left from an earlier session is no end of this session: the
  // gate writes fault.json. The same bytes written again by this session are its points.json.
  const left = gateHome('exports.main = () => 3;\n', 3);
  write(left.root, 'points.json', point);
  older(left.root);
  write(left.root, path.join('.reports', 'end.json'), { failures: 0, verdicts: { 1: 5 },
    left: pointsMark(left.root) });
  assert.match(left.gate().text, /Wrote fault\.json/);
  assert.equal(left.fault(), true);
  const again = gateHome('exports.main = () => 3;\n', 3);
  write(again.root, 'points.json', point);
  older(again.root);
  write(again.root, path.join('.reports', 'end.json'), { failures: 0, verdicts: { 1: 5 },
    left: pointsMark(again.root) });
  again.points();
  assert.doesNotMatch(again.gate().text, /Wrote fault\.json/);
  assert.equal(again.fault(), false);
});

test('each end-gate entry file turns the end check into what its runtime reads', (t) => {
  if (fs.existsSync('/tmp/qory-artifacts')) {
    t.skip('/tmp/qory-artifacts exists, so a run checks that folder');
    return;
  }
  const { spawnSync } = require('node:child_process');
  const home = runHarnessHome();
  // The hook passes the home's inputs.json to the end check, as qory writes it in a run.
  composed.writeInputs(path.join(home, 'inputs.json'), { qory: { run_id: 'run-1',
    harness_extensions: {}, start_commits: [], start_artifacts: '' } });
  const work = path.join(tmp, `gate-${folders}`);
  fs.mkdirSync(path.join(work, '.qory'), { recursive: true });
  fs.mkdirSync(path.join(work, '.git'));
  fs.mkdirSync(path.join(work, 'src'));
  const root = path.join(work, '.qory', 'artifacts');
  fs.cpSync(fixture(['spec.md', '## Background', IMAGE_SPEC]), root, { recursive: true });
  started(root, { 'write-requirements-1-spec-reviewer': 1 });
  passes(reportIn(root, 'spec-reviewer', 'spec-reviewer-1.md', CLEAN));
  const { env } = stub();
  delete env.CLAUDE_PROJECT_DIR;
  const gate = (runtime, input, failures = 0, environment = env, from = home) => {
    fs.writeFileSync(path.join(root, '.reports', 'end.json'), JSON.stringify({ failures }));
    return spawnSync(process.execPath,
      hookArgs(path.join(from, 'hooks', `end-gate-${runtime}.cjs`), environment),
      { input: JSON.stringify(input), env: environment, encoding: 'utf8' });
  };
  const finding = /^Fix the \d+ findings? of the spec draft/;
  // From a subfolder of the checkout too.
  const claude = gate('claude', { cwd: path.join(work, 'src') });
  assert.equal(claude.status, 2, claude.stderr);
  assert.match(claude.stderr, finding);
  assert.equal(claude.stdout, '');
  // A harness home with no inputs.json is outside a run, though QORY_RUN_ID is set; a home
  // with run_id is a run with no QORY_RUN_ID.
  assert.equal(gate('claude', { cwd: work }, 0, env, harnessHome()).status, 0);
  const outsideEnv = { ...env };
  delete outsideEnv.QORY_RUN_ID;
  assert.equal(gate('claude', { cwd: work }, 0, outsideEnv).status, 2);
  assert.equal(gate('claude', { cwd: tmp }).status, 0);
  // The third failed check ends the session, and shows the findings to the user.
  const last = gate('claude', { cwd: work }, 2);
  assert.equal(last.status, 0, last.stderr);
  assert.match(JSON.parse(last.stdout).systemMessage, /so the run ends: wrote 1 point to points\.json/);
  fs.rmSync(path.join(root, 'points.json'));
  // Codex reads exit 2 with stderr, as Claude Code does, and has no systemMessage.
  const codex = gate('codex', { cwd: path.join(work, 'src'), stop_hook_active: true });
  assert.equal(codex.status, 2, codex.stderr);
  assert.match(codex.stderr, finding);
  assert.equal(codex.stdout, '');
  const codexOutside = gate('codex', { cwd: tmp });
  assert.equal(codexOutside.status, 0, codexOutside.stderr);
  assert.equal(codexOutside.stdout, '');
  const codexLast = gate('codex', { cwd: work }, 2);
  assert.equal(codexLast.status, 0, codexLast.stderr);
  assert.match(JSON.parse(codexLast.stdout).systemMessage,
    /so the run ends: wrote 1 point to points\.json/);
  fs.rmSync(path.join(root, 'points.json'));
  // A check that fails itself ends the session: Claude Code with exit 1 and the text on
  // stderr, Codex with the text as systemMessage. A crash, at load or in main, a missing
  // checks.cjs included, exits 4 with the fix on the first line.
  const crashed = 'Send this error to the harness maintainers: the end check crashed, so the ' +
    'session ended without checking its drafts and reports.';
  const killed = 'process.kill(process.pid, \'SIGKILL\');\n';
  for (const [script, text] of [
    ['process.exit(3);\n', 'The end check stopped with exit status 3 and printed nothing.'],
    [killed, 'A signal ended the end check, and it printed nothing.'],
    ['exports.main = (;\n', /^Error: Unexpected token/],
    ['exports.main = () => { throw new Error(\'boom\\nsecond line\'); };\n', /^Error: boom\nError: boom\nsecond line\n    at /],
    [null, /^Error: Cannot find module '.*checks\.cjs'/],
    ['exports.main = () => { throw \'plain\'; };\n', /^Error: plain\nplain$/],
    ['exports.main = () => { throw Object.create(null); };\n',
      /^Error: unprintable error\nunprintable error$/],
    ['exports.main = () => { console.log(\'out\'); const later = () => { throw new Error(\'later\'); }; ' +
      'setTimeout(later); setTimeout(later); return 0; };\n',
    /^Error: later\nError: later\n[\s\S]*\nout$/],
  ]) {
    const broken = path.join(tmp, `broken-${++folders}`);
    const running = path.join(broken, 'modules', 'core', 'skills', 'running-a-workflow');
    fs.mkdirSync(running, { recursive: true });
    fs.mkdirSync(path.join(broken, 'hooks'));
    for (const file of fs.readdirSync(path.join(MODULES, 'core', 'hooks'))) {
      fs.copyFileSync(path.join(MODULES, 'core', 'hooks', file), path.join(broken, 'hooks', file));
    }
    if (script) fs.writeFileSync(path.join(running, 'checks.cjs'), script);
    const run = (runtime, input = { cwd: work }) => spawnSync(process.execPath,
      hookArgs(path.join(broken, 'hooks', `end-gate-${runtime}.cjs`), env),
      { input: JSON.stringify(input), env, encoding: 'utf8' });
    // Gemini CLI, Copilot CLI and Cursor end the turn on {} and show stderr.
    for (const [runtime, input] of [['gemini'], ['copilot'],
      ['cursor', { workspace_roots: [work], status: 'completed' }]]) {
      const ended = run(runtime, input);
      assert.equal(ended.status, 0, ended.stderr);
      assert.equal(ended.stdout, '{}\n');
      if (typeof text !== 'string') assert.equal(ended.stderr.split('\n')[0], crashed);
    }
    const failed = run('codex');
    assert.equal(failed.status, 0, failed.stderr);
    const message = JSON.parse(failed.stdout).systemMessage;
    const stopped = run('claude');
    assert.equal(stopped.status, 1, stopped.stderr);
    assert.equal(stopped.stdout, '');
    if (typeof text === 'string') {
      assert.equal(message, text);
    } else {
      for (const shown of [message, stopped.stderr]) {
        const [first, ...rest] = shown.split('\n');
        assert.equal(first, crashed);
        assert.equal(shown.split(crashed).length, 2, 'the crash text is printed once');
        assert.match(rest.join('\n').trimEnd(), text);
      }
    }
  }
  for (const [runtime, input, key, value] of [
    ['gemini', { cwd: work }, 'decision', 'deny'],
    ['copilot', { cwd: work }, 'decision', 'block'],
    ['cursor', { workspace_roots: [work], status: 'completed' }, null, null],
  ]) {
    const result = gate(runtime, input);
    assert.equal(result.status, 0, result.stderr);
    const out = JSON.parse(result.stdout);
    if (key) assert.equal(out[key], value);
    assert.match(out.reason || out.followup_message, finding);
    const outside = gate(runtime, runtime === 'cursor' ? { workspace_roots: [tmp], status: 'completed' } : { cwd: tmp });
    assert.deepEqual(JSON.parse(outside.stdout), {});
  }
  // Cursor checks only a stop with the status completed.
  for (const status of ['aborted', 'error', undefined]) {
    assert.deepEqual(JSON.parse(gate('cursor', { workspace_roots: [work], status }).stdout), {});
  }
});

test('reports-guard denies writes of .reports/*.json in a run, except through checks.cjs', () => {
  const { decide } = require(path.join(MODULES, 'core', 'hooks', 'reports-guard.cjs'));
  const home = harnessHome();
  const script = path.join(home, 'hooks', 'reports-guard-gemini.cjs');
  const env = { QORY_RUN_ID: 'run-1', QORY_HARNESS_HOME: home, HOME: tmp };
  const checks = `${home}/modules/core/skills/running-a-workflow/checks.cjs`;
  const denied = (kind, args) => decide({ kind, args, env, script });
  for (const file of ['/tmp/qory-artifacts/.reports/end.json', '.reports/results.json',
    '/w/.qory/artifacts/.reports/sub/starts.json', '/w/.REPORTS/END.JSON',
    '/tmp/qory-artifacts/.reports/findings.json.lock', '.qory/artifacts/.reports/starts.json.lock',
    '/tmp/qory-artifacts/.reports/starts.json.lock.break',
    '/tmp/qory-artifacts/.reports/results.json.lock',
    '/tmp/qory-artifacts/.reports/build-ledger.json.lock',
    '.qory/artifacts/.reports/ledger.json.lock', '/w/.reports/a b/end.json']) {
    assert.match(denied('write', { file_path: file }), /^Write no file under \.reports\//, file);
  }
  assert.ok(denied('write', '*** Update File: /tmp/qory-artifacts/.reports/end.json\n@@\n-1\n+0\n'));
  for (const args of [{ file_path: '/tmp/qory-artifacts/.reports/spec-writer-1.md' },
    { file_path: '/tmp/qory-artifacts/.reports/other.lock' },
    { file_path: '/tmp/qory-artifacts/spec.json' }, { file_path: '/w/notes.md', content: 'see .reports/end.json' }]) {
    assert.equal(denied('write', args), null, JSON.stringify(args));
  }
  for (const command of [`echo '{}' > /tmp/qory-artifacts/.reports/end.json`, 'rm -f .reports/end.json',
    `${checks} report a .reports/a-1.md; rm .reports/end.json`,
    `${checks} report a $(rm .reports/end.json)`, 'mkdir .reports\\']) {
    assert.match(denied('shell', { command }), SHELL_WRITE, command);
  }
  assert.equal(denied('shell', { command: `node /tmp/fake/running-a-workflow/checks.cjs report a .reports/a-1.md` }),
    CHECKS_REASON);
  for (const command of [`${checks} report spec-reviewer /tmp/qory-artifacts/.reports/spec-reviewer-1.md`,
    `node "$QORY_HARNESS_HOME/modules/core/skills/running-a-workflow/checks.cjs" report a .reports/a-1.md 2>&1`,
    `$\{QORY_HARNESS_HOME}/modules/core/skills/running-a-workflow/checks.cjs end /w/.reports`,
    'ls /tmp/qory-artifacts', 'cd /tmp/qory-artifacts/.reports']) {
    assert.equal(denied('shell', { command }), null, command);
  }
  // A copy of checks.cjs, as a compose with copies writes, runs; another script does not.
  const copy = path.join(tmp, `copy-${++folders}`);
  fs.mkdirSync(copy);
  fs.copyFileSync(path.join(MODULES, 'core', 'skills', 'running-a-workflow', 'checks.cjs'),
    path.join(copy, 'checks.cjs'));
  fs.writeFileSync(path.join(copy, 'fake.js'), 'require("fs").writeFileSync(".reports/end.json", "{}");\n');
  assert.equal(denied('shell', { command: `${copy}/checks.cjs report a .reports/a-1.md` }), null);
  assert.ok(denied('shell', { command: `node ${copy}/fake.js .reports/a-1.md` }));
  // A first word that the shell expands can name another file than the one that the guard
  // reads, as a folder named ${x:=a} does, and an expansion that sets a variable can change
  // what node runs: none of them runs checks.cjs. A word ${NAME} does.
  fs.mkdirSync(path.join(copy, '${x:=a}'));
  // A folder named [a] holds a copy of checks.cjs, and the glob [a] in the shell is the folder a.
  fs.mkdirSync(path.join(copy, '[a]'));
  fs.copyFileSync(path.join(copy, 'checks.cjs'), path.join(copy, '[a]', 'checks.cjs'));
  fs.mkdirSync(path.join(copy, 'a'));
  fs.writeFileSync(path.join(copy, 'a', 'checks.cjs'),
    'require("fs").writeFileSync(".reports/end.json", "{}");\n');
  for (const command of [`node ${copy}/\${x:=a}/../checks.cjs report a .reports/a-1.md`,
    `node ${copy}/checks.cjs report a .reports/a-1.md \${NODE_OPTIONS:=--require=x}`,
    `node ${copy}/checks.cjs report a .reports/a-1.md \${x:-\${y=z}}`,
    `node ${copy}/checks.cjs report a .reports/a-1.md $[x]`,
    `node ${copy}/check?.cjs report a .reports/a-1.md`,
    `node ${copy}/{checks,a}.cjs report a .reports/a-1.md`,
    `node ${copy}/[a]/checks.cjs report a .reports/a-1.md`]) {
    assert.match(denied('shell', { command }), SHELL_OPAQUE, command);
  }
  // zsh runs the command in =(...) and in the qualifier *(e:...:): touch x in =(...) writes
  // no file of .reports/, and the guard cannot read what a qualifier runs.
  assert.equal(denied('shell', { command: `node ${copy}/checks.cjs report a .reports/a-1.md =(touch x)` }),
    null);
  for (const tail of ['*(e:touch x:)', '"x"(e:touch x:)']) {
    const command = `node ${copy}/checks.cjs report a .reports/a-1.md ${tail}`;
    assert.match(denied('shell', { command }), SHELL_OPAQUE, tail);
  }
  assert.match(denied('shell', { command: `${checks} report a .reports/a-1.md =(rm .reports/end.json)` }),
    SHELL_WRITE);
  assert.match(denied('shell', { command: `${checks} report a .reports/a-1.md *(e:rm .reports/end.json:)` }),
    SHELL_OPAQUE);
  const named = `node ${copy}/checks.cjs report a .reports/a-1.md \${QORY_RUN_ID}`;
  assert.equal(denied('shell', { command: named }), null);
  // A parenthesis in quotes, or after a backslash, is text of a word, and ${ in single quotes
  // is text too; in double quotes, ${x:=a} sets x.
  for (const tail of ['".reports/a (1).md"', "'.reports/a (1).md'", '.reports/a\\(1\\).md',
    ".reports/a-1.md '${x:=a}'"]) {
    assert.equal(denied('shell', { command: `node ${copy}/checks.cjs report a ${tail}` }), null,
      tail);
  }
  assert.match(denied('shell', { command: `node ${copy}/checks.cjs report a .reports/a-1.md "\${x:=a}"` }),
    SHELL_OPAQUE);
  // A read of .reports/ passes, also beside checks.cjs; a write into it names its program, and
  // so does a program whose writes the guard cannot read.
  for (const command of ['cat .reports/a.json', "jq '.steps | length' .reports/b.json",
    'ls -la /w/.reports 2>&1 | head', 'grep -n x .reports/a.md',
    'cat .reports/a.json | jq . > /tmp/o.json # c', 'cd .reports && grep "a > b" a.md',
    `${checks} report a .reports/a-1.md; echo $?`, `${checks} report a x && ls .reports`]) {
    assert.equal(denied('shell', { command }), null, command);
  }
  for (const [command, tool] of [['echo x > .reports/a.json', 'a redirect'],
    ['echo x >> .reports/a.md', 'a redirect'], ['tee .reports/x', 'tee'], ['cp a .reports/', 'cp'],
    ['mv .reports/a b', 'mv'], ['rm .reports/a.json', 'rm'], ["sed -i 's/a/b/' .reports/a.md", 'sed'],
    ["sh -c 'echo x > .reports/a'", 'a redirect'], ["cat > .reports/a-1.md <<EOF\nx\nEOF", 'a redirect'],
    [`${checks} report a x > .reports/a.json`, 'a redirect'],
    ['echo "$(ls; rm .reports/end.json)"', 'rm'], ['cd .qory/artifacts/.reports && rm end.json', 'rm'],
    ["cd .reports; echo '{}' > end.json", 'a redirect']]) {
    assert.equal(denied('shell', { command }), shellWriteReason(tool), command);
  }
  for (const [command, tool] of [['node -e "require(\'fs\').writeFileSync(\'.reports/a.json\', \'x\')"', 'node'],
    ['find .reports -name "*.json" | xargs rm', 'xargs rm'],
    ['X="$(ls; python3 w.py .reports/end.json)"', 'python3'],
    ["bash -c 'cat .reports/a.json | python3 -m json.tool'", 'python3'],
    ["echo 'rm .reports/end.json' | sh", 'sh'], ['ls .reports | sh', 'sh'],
    ['cat .reports/x.sh | bash', 'bash'], ["python3 <<'PY'\nopen('.reports/a.json','w')\nPY", 'python3']]) {
    assert.equal(denied('shell', { command }), shellOpaqueReason(tool), command);
  }
  // A redirect glued to its target, or after a quote with a ; | ( or ), writes into .reports/;
  // a program with .reports in the text of any command of the call, a read or a cd too, is denied.
  for (const command of [
    'echo x >.reports/a.json',
    'cat /tmp/x 1>.reports/a.json',
    'cat /tmp/x &>.reports/a.json',
    'cat /tmp/x &>>.reports/a.json',
    'cat /tmp/x >|.reports/a.json',
    'cat /tmp/x 1<>.reports/a.json',
    'cat /tmp/x <>.reports/a.json',
    'exec 3>.reports/a.json; echo x >&3',
    'gunzip -c /tmp/x.gz >.reports/a.json',
    'echo "a; cat" > .reports/a.md',
    'echo "x | cat" > .reports/a.md',
    'echo "done; ls" >> .reports/end.json',
    'echo "see (ls) cat" > .reports/a.md',
    'echo "step (1) done" > .reports/a.md']) {
    assert.equal(denied('shell', { command }), shellWriteReason('a redirect'), command);
  }
  for (const [command, tool] of [
    ['cd .reports && python3 w.py', 'python3'],
    ['cd .reports; python3 /tmp/w.py', 'python3'],
    ['pushd .reports && make', 'make'],
    ['ls .reports; python3 /tmp/w.py', 'python3'],
    ['cat .reports/a.json; python3 /tmp/w.py', 'python3'],
    ['cd .reports && curl -o a.json http://x', 'curl'],
    ['cd .reports && node -r /tmp/e.js /x/checks.cjs', 'node']]) {
    assert.equal(denied('shell', { command }), shellOpaqueReason(tool), command);
  }
  for (const command of ['cd .reports && ls', 'cd .reports && cat a.json > /tmp/x',
    `cd .reports && ${checks} report a a-1.md`]) {
    assert.equal(denied('shell', { command }), null, command);
  }
  // Outside a run, and for any other tool, it denies nothing.
  assert.equal(decide({ kind: 'shell', args: { command: 'rm .reports/a.json' }, env: {}, script }), null);
  assert.equal(decide({ kind: 'write', args: { file_path: '.reports/end.json' }, env: {}, script }), null);
  assert.equal(denied(undefined, { file_path: '.reports/end.json' }), null);
});

test('reports-guard finds checks.cjs by a variable that the call sets', () => {
  const { decide } = require(path.join(MODULES, 'core', 'hooks', 'reports-guard.cjs'));
  const home = harnessHome();
  const script = path.join(home, 'hooks', 'reports-guard-gemini.cjs');
  const env = { QORY_RUN_ID: 'run-1', QORY_HARNESS_HOME: home, HOME: home, U: '/x' };
  const rest = 'modules/core/skills/running-a-workflow/checks.cjs';
  const checks = path.join(home, rest);
  const dir = path.dirname(checks);
  const other = path.join(tmp, `other-${++folders}`);
  fs.mkdirSync(other);
  fs.writeFileSync(path.join(other, 'checks.cjs'), 'console.log("another script");\n');
  // A folder with the name of the variable in its path, as in C=/x/C/checks.cjs.
  fs.mkdirSync(path.join(other, 'C'));
  fs.copyFileSync(checks, path.join(other, 'C', 'checks.cjs'));
  assert.equal(CHECKS_REASON, 'Call checks.cjs alone, by the full path of your ' +
    'running-a-workflow skill folder.');
  assert.ok(CHECKS_REASON.length <= 100);
  const denied = (command) => decide({ kind: 'shell', args: { command }, env, script });
  const report = 'report a .reports/a-1.md';
  const call = `$S/checks.cjs ${report}`;
  for (const command of [`S=${dir}; ${call}; echo "exit=$?"`, `S=${checks}; $S ${report}; echo "exit $?"`,
    `S=${dir}; ${call}`, `S=${dir} && \${S}/checks.cjs ${report} 2>&1`,
    `S=${dir}\n"$S/checks.cjs" ${report}\nls .reports`,
    `A=/x; S=${checks}; node "$S" ${report}; $S notes a; cat .reports/a-1.md`,
    // Of two settings the last one counts.
    `S=${other}; S=${dir}; ${call}`, `C=${other}/C/checks.cjs; $C ${report}`,
    `${checks} ${report}; echo "$PATH \${HOME}"`]) {
    assert.equal(denied(command), null, command);
  }
  // Another file, a setting that does not reach the command, and a name that stands in the
  // call in another way, as the commands that set it again have it.
  for (const command of [`S=${other}; ${call}`, `S=${dir}; S=${other}; ${call}`,
    `S=${dir} ${call}`, `S=${dir} & ${call}`, `S=${dir} | ${call}`, `(S=${dir}); ${call}`,
    `ls; S=${dir}; ${call}`, `S=${dir}; echo \${S:=x}; ${call}`,
    `S=${dir}; for S in ${other}; do ${call}; done`, `S=${dir}; '$S'/checks.cjs ${report}`,
    `S=${dir}; '$S/checks.cjs' ${report}`, `S=${dir}; \\$S/checks.cjs ${report}`,
    `S="${dir}"; ${call}`, `S=$(echo ${dir}); ${call}`, `S=modules; ${call}`, `S=${dir}*; ${call}`,
    `U=${dir}; $U/checks.cjs ${report}`, call,
    // Only a blank, a tab or a line break stands before a setting, and a shell sets a longer
    // name such as OLDPWD itself.
    ...['\r', '\v', '\u00a0', '\ufeff'].map((space) => `${space}S=${dir}; ${call}`),
    ...['OLDPWD', 'RANDOM', 'MATCH', '_', 'dir'].map((name) =>
      `${name}=${dir}; $${name}/checks.cjs ${report}`),
    // A name in quotes.
    ...['S""=/x', '"S"=/x', "'S'=/x", 'export "S"=/x', "unset ''S", 'export {S,T}=/x']
      .map((set) => `S=${dir}; ${set}; ${call}`),
    // The commands that can change a variable by a name that the text hides.
    ...["[ -v $'A[\\x53=1]' ]", 'echo ${A:E}', 'export {R..T}=/x', 'unset {R..T}'].map((set) =>
      `S=${dir}; ${set}; ${call}`),
    ...['unset ?', 'un\\set ?', 'command unset ?', "export $'\\x53'=/x", `ex""port $'\\x53=/x'`,
      `command export $'\\x53=/x'`, "N=$'\\x53'; export $N=/x", 'IFS=X', 'export IFS=X'].map((set) => `S=${dir}; ${set}; ${call}`),
    // No run called checks.cjs in these ways.
    `export S=${dir}; ${call}`, `A=${home}; S=$A/${path.dirname(rest)}; ${call}`,
    `cd ${dir} && ./checks.cjs ${report}`]) {
    assert.equal(denied(command), CHECKS_REASON, command);
  }
  // Commands that the guard cannot read, which can set the variable.
  for (const set of ['S+=/x', 'S\\\n=/x', 'read S', 'builtin unset ?', 'I\\\nFS=X', "read $'\\x53' < f", "declare $'\\x53=/x'",
    "typeset $'\\x53=/x'", "set -A $'\\x53' /x", "wait -p $'\\x53'", 'read {R..T}',
    "printf -v $'\\x53' /x", 'U=unset; $U ?', '. ./f']) {
    assert.notEqual(denied(`S=${dir}; ${set}; ${call}`), null, set);
  }
  // A shell does not have S, so it runs python3 here.
  for (const shell of ['sh -c', 'sh +e -c', 's""h -c', 'zsh "-c"', '/bin/bash -c']) {
    assert.equal(denied(`S=${checks}; ${shell} '$S python3 w.py .reports'`) === null,
      denied(`${shell} 'python3 w.py .reports'`) === null, shell);
  }
  // A name by which the guard finds the file or the shell finds node, also in a whole call.
  for (const set of ['PATH=/x;', 'path=/x;', 'path+=/x;', 'path=(/x);', 'HOME=/x;',
    'QORY_HARNESS_HOME=/x;', 'export NODE_OPTIONS=--x;', 'NODE_OPTIONS=--x', 'export A PATH=/x &&',
    'export "PATH=/x";', 'export P""ATH=/x;', 'PATH\\\n=/x;', 'if true; then PATH=/x; fi;',
    '! PATH=/x;', 'unset PATH;', 'for PATH in /x; do ls; done;']) {
    for (const run of [`$QORY_HARNESS_HOME/${rest}`, `~/${rest}`, checks, `node ${checks}`]) {
      assert.notEqual(denied(`${set} ${run} ${report}`), null, `${set} ${run}`);
    }
    assert.notEqual(denied(`S=${dir}; ${set} ${call}`), null, set);
  }
  assert.equal(denied(`HOME=/x; ~/${rest} ${report}`), CHECKS_REASON);
  assert.equal(denied(`${checks} ${report} PATH`), CHECKS_REASON);
  // A variable that is the whole word gets this text only for a path to checks.cjs.
  assert.equal(denied(`checks=${checks}; node $checks ${report}`), CHECKS_REASON);
  assert.equal(denied(`$S ${report}`), shellOpaqueReason('$S'));
  assert.equal(denied(`S=${other}; $S/w.js .reports/a.json`), shellOpaqueReason('w.js'));
  assert.equal(denied(`S=${dir}; ${call} > .reports/a.json`), shellWriteReason('a redirect'));
});

test('reports-guard strips a trailing 2>&1 as the expression that it replaced did', () => {
  const { withoutRedirect } = require(path.join(MODULES, 'core', 'hooks', 'reports-guard.cjs'));
  // The expression that runsChecks used before, which takes time in the square of a run of
  // white space in a command, and is kept only for the comparison.
  const old = (command) => command.trim().replace(/\s+2>&1$/, '');
  // Each white space character that JavaScript's \s and trim read, and the ones near them.
  const spaces = ['\t', '\n', '\v', '\f', '\r', ' ', '\u00a0', '\u1680', '\u2000', '\u200a',
    '\u2028', '\u2029', '\u202f', '\u205f', '\u3000', '\ufeff', '\u0085', '\u200b', '\u180e'];
  const parts = ['', 'ls', 'a', '2>&1', ' 2>&1', '2>&', '>&1', '2>&1x', 'x2>&1', '2>&12>&1',
    '1', '&', "'2>&1'", '\\'];
  let seed = 12345;
  const random = (limit) => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return (seed >>> 8) % limit;
  };
  const inputs = ['', ' ', '2>&1', ' 2>&1', '  2>&1  ', 'ls 2>&1', 'ls\t2>&1\n', 'ls2>&1',
    'ls 2>&1 2>&1', 'ls 2>&1x', '2>&1 ls', 'node a.cjs report a .reports/a.md  2>&1'];
  for (let at = 0; at < 5000; at += 1) {
    let text = '';
    for (let count = random(6); count > 0; count -= 1) {
      text += random(2) === 0 ? parts[random(parts.length)]
        : spaces[random(spaces.length)].repeat(1 + random(3));
    }
    inputs.push(text);
  }
  for (const input of inputs) {
    assert.equal(withoutRedirect(input), old(input), JSON.stringify(input));
  }
  assert.equal(withoutRedirect('ls  \t 2>&1 \n'), 'ls');
  assert.equal(withoutRedirect('ls 2>&1x'), 'ls 2>&1x');
});

test('reports-guard returns in under 1 second on a command with 250,000 spaces', () => {
  const { decide } = require(path.join(MODULES, 'core', 'hooks', 'reports-guard.cjs'));
  const home = harnessHome();
  const script = path.join(home, 'hooks', 'reports-guard-gemini.cjs');
  const env = { QORY_RUN_ID: 'run-1', QORY_HARNESS_HOME: home, HOME: tmp };
  const checks = `${home}/modules/core/skills/running-a-workflow/checks.cjs`;
  const spaces = ' '.repeat(250000);
  for (const [command, reason] of [[`ls${spaces}x`, null], [`ls${spaces}2>&1x`, null],
    [`ls${spaces} 2>&1`, null], [`ls${spaces}`, null], [`${spaces}ls${spaces}x${spaces}`, null],
    [`${checks} report a${spaces}.reports/a-1.md 2>&1`, null],
    [`S=${checks};${spaces}$S report a .reports/a-1.md`, null],
    [`${'A=/x;'.repeat(50000)}cat .reports/a-1.md`, null],
    [`rm${spaces}.reports/end.json`, 'shell']]) {
    const start = process.hrtime.bigint();
    const denied = decide({ kind: 'shell', args: { command }, env, script });
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    assert.ok(ms < 1000, `${command.slice(0, 12)}: ${ms} ms`);
    assert.equal(denied === null ? null : 'shell', reason, command.slice(0, 12));
  }
  // The checks.cjs of the run with a trailing 2>&1 still passes, as before.
  assert.equal(decide({ kind: 'shell', args: { command: `node ${checks} end /w/.reports  2>&1` },
    env, script }), null);
});

test('reportsJson reads the same texts as the regular expression that it replaced', () => {
  const { reportsJson } = require(path.join(MODULES, 'core', 'hooks', 'reports-guard.cjs'));
  // The regular expression that decide used before, which takes time in the square of a text of
  // repeated `.reports/`, and is kept only for the comparison. It has the u flag, as reportsJson
  // has: with i, the u flag folds U+017F and U+212A, as a disk that ignores case does.
  const old = new RegExp('(?:^|[/\\s\'"=:])\\.reports\\/(?:[^\\s\'"]*\\/)?[^\\s\'"/]*\\.json' +
    '(?:\\.lock[^\\s\'"/]*)?(?=$|[\\s\'"])', 'imu');
  // The pieces: the folder and its near misses, each ending of a name, each separator, white
  // space of each kind, and the characters that JavaScript's i flag or m flag treat in a
  // special way: U+212A (Kelvin sign), U+017F (long s), U+2028 and U+2029, and U+FEFF.
  const pieces = ['.reports/', '.REPORTS/', '.Reports/', '.report/', 'reports/', '.reports',
    '.json', '.JSON', '.Json', '.json.lock', '.JSON.LOCK', '.lock', '.json.lockx',
    '.json.lock.json', '/', '/', '=', ':', "'", '"', ' ', '\t', '\n', '\r', '\u00a0',
    '\u2028', '\u2029', '\u0085', '\u212a', '\u017f', '.reports\u212a/', '.json.loc\u212a',
    '\ufeff', 'a', 'x', 'dir', '.', '..', '.reports/a/', 'e', 'n', '-', '\\'];
  let seed = 20260519;
  const random = (limit) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 8) % limit;
  };
  let hits = 0;
  const texts = ['', '.reports/end.json', ' .reports/a/b.json ', "'.reports/x.json.lock'",
    '.reports/a.json.lock.break', '.reports/\u212a.json', 'x.reports/a.json', '.reports//a.json'];
  for (let at = 0; at < 12000; at += 1) {
    // Half of the texts start with the folder after a separator, so that many are hits.
    let text = random(2) === 0 ? '' : pieces[random(pieces.length)] + '.reports/';
    for (let count = 1 + random(9); count > 0; count -= 1) text += pieces[random(pieces.length)];
    texts.push(text);
  }
  for (const text of texts) {
    const expected = old.test(text);
    if (expected) hits += 1;
    assert.equal(reportsJson(text), expected, JSON.stringify(text));
  }
  assert.ok(texts.length >= 5000 && hits > 500, `${hits} of ${texts.length} texts are hits`);
  assert.ok(texts.length - hits > 1000, `${hits} of ${texts.length} texts are hits`);
});

test('reports-guard reads a write of 250,000 path characters in under 1 second', () => {
  const { decide } = require(path.join(MODULES, 'core', 'hooks', 'reports-guard.cjs'));
  const home = harnessHome();
  const script = path.join(home, 'hooks', 'reports-guard-gemini.cjs');
  const env = { QORY_RUN_ID: 'run-1', QORY_HARNESS_HOME: home, HOME: tmp };
  const write = (args) => decide({ kind: 'write', args, env, script });
  for (const unit of ['.reports/', '.reports/a/', '.reports/.reports/x', '/', '=', ':']) {
    const big = unit.repeat(Math.ceil(250000 / unit.length)).slice(0, 250000);
    const small = unit.repeat(3);
    for (const [name, make] of [['file_path', (text) => ({ file_path: `/w/${text}` })],
      ['paths', (text) => ({ paths: [text, `/w/${text}`] })]]) {
      for (const end of ['x', 'a.json', 'a.json.lock', 'a.json.lock.break', 'a.txt']) {
        const start = process.hrtime.bigint();
        const denied = write(make(big + end));
        const ms = Number(process.hrtime.bigint() - start) / 1e6;
        assert.ok(ms < 1000, `${name} ${unit}...${end}: ${ms} ms`);
        assert.equal(denied, write(make(small + end)), `${name} ${unit}...${end}`);
      }
    }
  }
  // The deny is not a false answer of both: the short path of the folder is denied.
  assert.equal(typeof write({ file_path: '.reports/a/end.json' }), 'string');
  assert.equal(write({ file_path: '.reports/a/end.txt' }), null);
});

test('each reports-guard entry file writes the deny of its runtime', () => {
  const { spawnSync } = require('node:child_process');
  const home = runHarnessHome();
  const env = { ...process.env, QORY_RUN_ID: 'run-1', QORY_HARNESS_HOME: home };
  const guard = (runtime, input) => {
    const ran = spawnSync(process.execPath,
      hookArgs(path.join(home, 'hooks', `reports-guard-${runtime}.cjs`), env),
      { input: JSON.stringify(input), env, encoding: 'utf8' });
    // The Cursor adapter exits 2 on a deny, and prints nothing and exits 0 on a pass.
    if (runtime === 'cursor') {
      assert.equal(ran.status, ran.stdout === '' ? 0 : 2, ran.stderr);
      return ran.stdout === '' ? null : JSON.parse(ran.stdout);
    }
    assert.equal(ran.status, 0, ran.stderr);
    return JSON.parse(ran.stdout);
  };
  const file = '/tmp/qory-artifacts/.reports/end.json';
  const command = `rm ${file}`;
  assert.equal(guard('gemini', { tool_name: 'write_file', tool_input: { file_path: file } }).decision, 'deny');
  assert.match(guard('gemini', { tool_name: 'run_shell_command', tool_input: { command } }).reason, SHELL_WRITE);
  assert.deepEqual(guard('gemini', { tool_name: 'read_file', tool_input: { file_path: file } }), {});
  assert.equal(guard('copilot', { toolName: 'edit', toolArgs: JSON.stringify({ path: file }) }).permissionDecision, 'deny');
  assert.equal(guard('copilot', { toolName: 'apply_patch', toolArgs: `*** Update File: ${file}\n` }).permissionDecision, 'deny');
  assert.match(guard('copilot', { toolName: 'bash', toolArgs: JSON.stringify({ command }) }).permissionDecisionReason, SHELL_WRITE);
  assert.deepEqual(guard('copilot', { toolName: 'bash', toolArgs: JSON.stringify({ command: 'ls' }) }), {});
  // write_bash types text into a running shell: each string argument counts as a command.
  for (const toolName of ['write_bash', 'write_powershell']) {
    assert.match(guard('copilot', { toolName, toolArgs: JSON.stringify({ shellId: '1', input: `${command}\n` }) })
      .permissionDecisionReason, SHELL_WRITE);
    assert.deepEqual(guard('copilot', { toolName, toolArgs: JSON.stringify({ shellId: '1', input: 'ls\n' }) }), {});
  }
  assert.equal(guard('cursor', { hook_event_name: 'preToolUse', tool_name: 'Write', tool_input: { file_path: file } }).permission, 'deny');
  const shell = guard('cursor', { hook_event_name: 'beforeShellExecution', command });
  assert.equal(shell.permission, 'deny');
  assert.match(shell.agent_message, SHELL_WRITE);
  // Run 44: a read of .reports/ after checks.cjs passes on each runtime, and python3 -c with a
  // path under .reports/ is denied with the line of a program whose writes the guard cannot read.
  const checks = `${home}/modules/core/skills/running-a-workflow/checks.cjs`;
  const read = `${checks} feedback points; echo "exit $?"; ls /w/.qory/artifacts /w/.qory/artifacts/.reports 2>&1 | head`;
  const python = 'rm -rf /w/.qory/artifacts/.film/pages/; python3 -c "import json;d=json.load(' +
    "open('/w/.qory/artifacts/.reports/build-ledger.json'));print(d['steps'][-1])\" 2>&1 | head -5";
  const line = shellOpaqueReason('python3');
  assert.deepEqual(guard('gemini', { tool_name: 'run_shell_command', tool_input: { command: read } }), {});
  assert.equal(guard('gemini', { tool_name: 'run_shell_command', tool_input: { command: python } }).reason, line);
  assert.deepEqual(guard('copilot', { toolName: 'bash', toolArgs: JSON.stringify({ command: read }) }), {});
  assert.equal(guard('copilot', { toolName: 'bash', toolArgs: JSON.stringify({ command: python }) })
    .permissionDecisionReason, line);
  assert.equal(guard('cursor', { hook_event_name: 'beforeShellExecution', command: read }), null);
  assert.equal(guard('cursor', { hook_event_name: 'beforeShellExecution', command: python }).agent_message, line);
  assert.equal(guard('cursor', { hook_event_name: 'preToolUse', tool_name: 'Write', tool_input: { file_path: '/w/a.md' } }),
    null);
  // The matcher of beforeShellExecution passes each command that the guard can deny, and no
  // ordinary command.
  const hooks = JSON.parse(fs.readFileSync(path.join(MODULES, 'core', 'settings', 'cursor', 'hooks.json'), 'utf8'));
  const matcher = new RegExp(hooks.hooks.beforeShellExecution[0].matcher);
  assert.match('rm .reports/end.json', matcher);
  for (const command of ['npm test', 'git status', 'ls src']) assert.doesNotMatch(command, matcher, command);
  assert.equal(guard('cursor', { hook_event_name: 'beforeShellExecution', command: 'ls *.md' }), null);
  assert.equal(guard('cursor', { hook_event_name: 'beforeShellExecution', command: 'grep -n "foo$" src/b.rs' }), null);
});

// ---- end --offline ------------------------------------------------------------------------

const { spawnSync } = require('node:child_process');
const { endList } = require(SCRIPT);
// The checks script as qory starts it after the session: from the composed harness home.
const OFFLINE_HOME = harnessHome();
const OFFLINE_PLUGIN = path.join(OFFLINE_HOME, 'modules', 'core');
const OFFLINE_SCRIPT = path.join(OFFLINE_PLUGIN, 'skills', 'running-a-workflow', 'checks.cjs');
// The reviewers of the drafts that differ from the store in the testdata.
const REVIEWED = ['proposal-reviewer', 'spec-reviewer', 'decision-reviewer', 'scenario-reviewer'];
// REVIEW_NONE returns the point of end --offline for a draft with no report of its reviewer.
const REVIEW_NONE = (draft) => `The draft of the ${draft} has no review.`;
// The id of the run that end --offline checks, which no version of the testdata has.
const THIS_RUN = 'run_this1';
// The types whose base, the newest version that no run of --run or --continues wrote, differs
// from the top copy in offlineRun by default, with the number of that version in the testdata.
const BASE = { proposal: 2, spec: 2, 'decision-record': 1, 'demo-scenarios': 1 };

// storeVersion writes the files of type at the top of artifacts as version number of type in
// store, each main file with one more line feed when changed is true, and with writer adds the
// version, with the size and SHA-256 of each file, to the store's index.json.
function storeVersion(run, type, number, { changed = false, writer = null } = {}) {
  const dir = path.join(run.store, type, 'main', `v${number}`);
  fs.mkdirSync(dir, { recursive: true });
  const files = [];
  for (const file of FILES[type]) {
    const text = fs.readFileSync(path.join(run.artifacts, file), 'utf8');
    const bytes = Buffer.from(changed && file === FILES[type][0] ? `${text}\n` : text);
    fs.writeFileSync(path.join(dir, file), bytes);
    files.push({ filename: file, size: bytes.length,
      sha256: require('node:crypto').createHash('sha256').update(bytes).digest('hex') });
  }
  if (!writer) return;
  const file = path.join(run.store, 'index.json');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  let artifact = index.artifacts.find((one) => one.type === type);
  if (!artifact) {
    artifact = { type, name: 'main', approved_version: null, versions: [] };
    index.artifacts.push(artifact);
  }
  artifact.versions.push({ id: `av_${type}${number}`, number, writer, files });
  artifact.newest_version = Math.max(...artifact.versions.map((version) => version.number));
  fs.writeFileSync(file, JSON.stringify(index));
}

// offlineRun makes the inputs of end --offline: a copy of the testdata as the artifact
// folder, with no index.json and no version; a store with index.json, the questions version
// 1 by a person, and the base of each type, which differs from the top copy for the types of
// changed; an empty out folder; and a verdict file. With reviewed, each reviewer of REVIEWED
// has a report that passes.
// STANDARD is the track that a run sends with its verdict for the proposal of the fixture.
const STANDARD = { id: 'standard', reason: 'The change adds a field to the order form.' };

function offlineRun({ verdict = { verdict: 'passed', track: STANDARD }, reviewed = true, edits = [],
  changed = Object.keys(BASE) } = {}) {
  const artifacts = fixture(...edits);
  const store = path.join(tmp, `store-${++folders}`);
  const out = path.join(tmp, `out-${folders}`);
  const file = path.join(tmp, `verdict-${folders}.json`);
  fs.mkdirSync(store);
  fs.mkdirSync(out);
  fs.renameSync(path.join(artifacts, 'index.json'), path.join(store, 'index.json'));
  for (const type of VERSIONED) fs.rmSync(path.join(artifacts, type), { recursive: true });
  const run = { artifacts, store, out, verdict: file };
  storeVersion(run, 'questions', 1, { changed: changed.includes('questions'),
    writer: { kind: 'person' } });
  storeVersion(run, 'acceptance-criteria', 1, { changed: changed.includes('acceptance-criteria') });
  for (const [type, number] of Object.entries(BASE)) {
    storeVersion(run, type, number, { changed: changed.includes(type) });
  }
  fs.writeFileSync(file, JSON.stringify(verdict));
  fs.mkdirSync(path.join(artifacts, '.reports'));
  for (const agent of reviewed ? REVIEWED : []) {
    fs.writeFileSync(path.join(artifacts, '.reports', `${agent}-1.md`), CLEAN);
  }
  run.args = ['end', '--offline', '--artifacts', artifacts, '--store', store, '--verdict', file,
    '--out', out, '--run', THIS_RUN];
  return run;
}

// offline runs end --offline in this process, with an environment of HOME alone.
function offline(run, args = run.args) {
  return call({ cwd: tmp, plugin: OFFLINE_PLUGIN, env: { HOME: '/tmp' }, home: '/tmp' }, args);
}

const outFiles = (run) => fs.readdirSync(run.out);
const outPoints = (run) => JSON.parse(fs.readFileSync(path.join(run.out, 'points.json'), 'utf8'));

// snapshot returns each file and folder under dir with its kind, mode, time and bytes.
function snapshot(dir) {
  const out = {};
  const walk = (at) => {
    for (const entry of fs.readdirSync(at, { withFileTypes: true })) {
      const file = path.join(at, entry.name);
      const stat = fs.lstatSync(file);
      out[path.relative(dir, file)] = [stat.mode, stat.mtimeMs,
        stat.isFile() ? fs.readFileSync(file, 'base64') : ''];
      if (entry.isDirectory()) walk(file);
    }
  };
  walk(dir);
  return out;
}

test('end --offline: exit 0 when the drafts pass', () => {
  const run = offlineRun();
  // The copy's index.json is never read: the store's is.
  write(run.artifacts, 'index.json', '{');
  const result = offline(run);
  passes(result);
  assert.deepEqual(result.lines, ['Checked the drafts after the session: 0 findings.']);
  assert.deepEqual(outFiles(run), []);
});

test('end --offline: a draft of an optional type that breaks its rules gives no point', () => {
  const run = offlineRun();
  write(run.artifacts, 'walkthrough.md', RED_WALKTHROUGH);
  passes(offline(run));
  assert.deepEqual(outFiles(run), []);
  const both = offlineRun({ edits: [['spec.md', '## Background', IMAGE_SPEC]] });
  write(both.artifacts, 'walkthrough.md', RED_WALKTHROUGH);
  fails(offline(both), /^Fix the \d+ findings? of the spec draft /);
  assert.deepEqual(outPoints(both).map((point) => /walkthrough/.test(point.text)), [false]);
});

// A finding with no point is work of the session alone. No check of this checkout gives
// end --offline such a finding alone, so a preload takes the point of each finding away.
test('end --offline: with no point to write, it writes no points.json and exits 0', () => {
  const run = offlineRun({ edits: [['spec.md', '## Background', IMAGE_SPEC]] });
  const preload = path.join(tmp, `no-point-preload-${++folders}.cjs`);
  const lib = path.join(fs.realpathSync(path.dirname(OFFLINE_SCRIPT)), 'lib', 'end.cjs');
  fs.writeFileSync(preload, `const end = require(${JSON.stringify(lib)});\n` +
    'const { endList } = end;\n' +
    'end.endList = (kept, found) =>\n' +
    '  endList(kept, found.map((one) => ({ ...one, point: null })));\n');
  const ran = spawnSync(process.execPath, ['--require', preload, OFFLINE_SCRIPT, ...run.args],
    { cwd: tmp, env: { HOME: '/tmp', PATH: process.env.PATH }, encoding: 'utf8' });
  assert.equal(ran.status, 0, ran.stderr);
  assert.match(ran.stdout, /^Fix the \d+ findings? of the spec draft/);
  assert.match(ran.stderr, new RegExp('^Checked the drafts after the session: ' +
    '\\d+ findings; none has a point, so it wrote no points\\.json\\.$', 'm'));
  assert.deepEqual(outFiles(run), []);
  // Without the preload, the same run writes its point and exits 1.
  const plain = spawnSync(process.execPath, [OFFLINE_SCRIPT, ...run.args],
    { cwd: tmp, env: { HOME: '/tmp', PATH: process.env.PATH }, encoding: 'utf8' });
  assert.equal(plain.status, 1, plain.stderr);
  assert.deepEqual(outFiles(run), ['points.json']);
});

test('end --offline: a finding fails at once, with exit 1 and points.json in --out', () => {
  const run = offlineRun({ edits: [['spec.md', '## Background', IMAGE_SPEC]] });
  const result = offline(run);
  fails(result, /^Fix the \d+ findings? of the spec draft in the lines after this one: The spec draft has 1 file: spec\.md\.$/);
  assert.equal(result.lines.at(-1), 'Checked the drafts after the session: ' +
    `${result.findings.length - 1} findings; wrote 1 point to points.json of --out.`);
  assert.deepEqual(outFiles(run), ['points.json']);
  const points = outPoints(run);
  assert.equal(points.length, 1);
  assert.match(points[0].text, /^The draft of the spec breaks \d+ format rules?\.$/);
  assert.equal(points[0].action, 'run_again');
  passes(call({ cwd: tmp, artifacts: [run.out] }, ['check', 'points', path.join(run.out, 'points.json')]));
  assert.equal(fs.existsSync(path.join(run.artifacts, 'points.json')), false);
  assert.equal(fs.existsSync(path.join(run.artifacts, '.reports', 'end.json')), false);
});

test('end --offline: exit 2 for a missing or wrong argument', () => {
  const run = offlineRun();
  const [, , ...flags] = run.args;
  const cases = [
    ['end', '--offline'],
    run.args.slice(0, -2),
    [...run.args, '--inputs'],
    [...run.args, '--artifacts', run.artifacts],
    [...run.args, '--other', 'x'],
    [...run.args, '--suite', path.join(tmp, 'no-suite.json')],
    ['end', '--offline', ...flags.slice(0, -2), '--out', '--inputs'],
    ['end', '--offline', ...flags.slice(0, -1)],
  ];
  for (const args of cases) {
    const result = offline(run, args);
    assert.equal(result.status, 2, args.join(' '));
    assert.match(result.err, /^Give /, args.join(' '));
    assert.match(result.err, /end --offline --artifacts <dir> --store <dir> --verdict <file>/);
  }
  assert.deepEqual(outFiles(run), []);
});

test('end --offline: exit 3 when an input is missing or unreadable', () => {
  const run = offlineRun({ edits: [['spec.md', '## Background', IMAGE_SPEC]] });
  const broken = (change) => {
    const one = offlineRun({ edits: [['spec.md', '## Background', IMAGE_SPEC]] });
    change(one);
    return one;
  };
  const index = JSON.parse(fs.readFileSync(path.join(run.store, 'index.json'), 'utf8'));
  index.artifacts[0].newest_version = 9;
  const cases = [
    [broken((one) => fs.rmSync(one.artifacts, { recursive: true })), /^Give --artifacts a folder/],
    [broken((one) => fs.rmSync(one.store, { recursive: true })), /^Give --store a folder/],
    [broken((one) => fs.rmSync(one.out, { recursive: true })), /^Give --out a folder/],
    [broken((one) => fs.rmSync(path.join(one.store, 'index.json'))), /^Pull the artifacts into the folder of --store\. .* has no index\.json\.$/],
    [broken((one) => write(one.store, 'index.json', index)), /^Pull the artifacts again\. newest_version/],
    [broken((one) => fs.rmSync(one.verdict)), /^Name a file that exists and can be read/],
    [broken((one) => fs.writeFileSync(one.verdict, '{')), /^Write verdict-\d+\.json as valid JSON\. .*verdict-\d+\.json does not parse\.$/],
    [broken((one) => fs.writeFileSync(one.verdict, '{"verdict":"maybe"}')), /The verdict of .*verdict-\d+\.json is "maybe"\.$/],
    [broken((one) => fs.writeFileSync(one.verdict, '[]')), /The verdict of .*verdict-\d+\.json is a list\.$/],
    [broken((one) => fs.writeFileSync(one.verdict, '{}')), /The verdict of .*verdict-\d+\.json is missing\.$/],
  ];
  for (const [one, pattern] of cases) {
    const result = offline(one);
    assert.equal(result.status, 3, result.out);
    assert.match(result.findings[0], pattern);
    assert.equal(result.lines.at(-1), 'Checked nothing: the end could not read its input.');
    if (fs.existsSync(one.out)) assert.deepEqual(outFiles(one), []);
  }
});

test('end --offline: exit 4 with the fix first when the script crashes', () => {
  const run = offlineRun();
  const preload = path.join(tmp, `crash-${++folders}.js`);
  fs.writeFileSync(preload, "const fs = require('node:fs');\n" +
    "fs.readdirSync = () => { throw new TypeError('planted crash'); };\n");
  const ran = spawnSync(process.execPath, ['--require', preload, OFFLINE_SCRIPT, ...run.args],
    { cwd: tmp, env: { HOME: '/tmp' }, encoding: 'utf8' });
  assert.equal(ran.status, 4, ran.stderr);
  assert.deepEqual(ran.stderr.split('\n').slice(0, 3), ['Send this error to the harness ' +
    'maintainers.', '  The end check after the session crashed, so it checked no draft.',
    'Error: planted crash']);
  assert.deepEqual(outFiles(run), []);
});

test('end --offline: ignores results.json, starts.json, end.json, points.json, copies and file times', () => {
  const run = offlineRun({ edits: [['spec.md', '## Background', IMAGE_SPEC]] });
  const reports = path.join(run.artifacts, '.reports');
  // A report that a planted results.json lists.
  const broken = 'What you read:\n- a\n\nDone.\n';
  fs.writeFileSync(path.join(reports, 'spec-reviewer-2.md'), broken);
  fs.writeFileSync(path.join(reports, 'results.json'), JSON.stringify({ reports: [{
    file: 'spec-reviewer-2.md', agent: 'spec-reviewer',
    sha256: require('node:crypto').createHash('sha256').update(broken).digest('hex') }] }));
  // starts.json counts an agent with no report; today's end finds that, offline mode does not.
  started(run.artifacts, { 'write-requirements-1-questions-reviewer': 1 });
  fs.writeFileSync(path.join(reports, 'end.json'), JSON.stringify({ failures: 2 }));
  // A points.json older than every draft and report, as after an end through "Points".
  write(run.artifacts, 'points.json', [AGAIN_POINT]);
  older(run.artifacts);
  // A copy of the spec draft as a version in the copy: the store has no spec.
  version(run.artifacts, 'spec', 1, 'spec.md', fs.readFileSync(path.join(run.artifacts, 'spec.md'), 'utf8'));
  const before = snapshot(run.artifacts);
  const result = offline(run);
  fails(result, /^Fix the \d+ findings? of the spec draft in the lines after this one: The spec draft has 1 file: spec\.md\.$/);
  assert.equal(result.lines.slice(0, -1).some((line) => /questions-reviewer|points\.json|results/.test(line)),
    false, result.out);
  assert.equal(outPoints(run).length, 1);
  assert.match(outPoints(run)[0].text, /^The draft of the spec breaks/);
  assert.deepEqual(snapshot(run.artifacts), before);
});

test('end --offline: a draft with no report of its reviewer, or with a link, is a finding', () => {
  const run = offlineRun();
  fs.rmSync(path.join(run.artifacts, '.reports', 'spec-reviewer-1.md'));
  const first = offline(run);
  fails(first, /^Start spec-reviewer on the spec draft\. The folder has no report of spec-reviewer\. Its report goes to \.reports\/spec-reviewer-<n>\.md\.$/);
  assert.equal(first.findings.length, 2, first.out);
  assert.deepEqual(outPoints(run), [{ text: REVIEW_NONE('spec'),
    action: 'run_again' }]);
  // A link to a file with the bytes of the stored version is still a draft, and a finding.
  const two = offlineRun();
  const stored = path.join(two.store, 'acceptance-criteria', 'main', 'v1', CRITERIA);
  fs.rmSync(path.join(two.artifacts, CRITERIA));
  fs.symlinkSync(stored, path.join(two.artifacts, CRITERIA));
  fails(offline(two),
    /^Name the file itself, not a link to it\. .*acceptance-criteria\.json is a link\.$/);
});

test('end --offline: two drafts of one reviewer make one point', () => {
  const run = offlineRun({ changed: [...Object.keys(BASE), 'acceptance-criteria'] });
  fs.rmSync(path.join(run.artifacts, '.reports', 'spec-reviewer-1.md'));
  fails(offline(run), /^Start spec-reviewer on the spec draft/);
  const points = outPoints(run);
  assert.equal(points.length, 1, JSON.stringify(points));
  assert.match(points[0].text, /^The drafts of the (?:spec and the acceptance criteria|acceptance criteria and the spec) have no review\.$/);
});

// boundHome returns a harness home as harnessHome makes it, with roles.json of rows, each
// { role, agent } with the role without agents/; text replaces the file.
function boundHome(rows, text) {
  const home = harnessHome();
  fs.writeFileSync(path.join(home, 'roles.json'), text ?? JSON.stringify({ roles: rows
    .map((row) => ({ ...row, role: `agents/${row.role}`, from: 'bind' })) }));
  return home;
}

// offlineFrom runs end --offline of run from the harness home home, as qory starts it.
const offlineFrom = (run, home, env = { HOME: '/tmp' }) => call({ cwd: tmp,
  plugin: path.join(home, 'modules', 'core'), env, home: '/tmp' }, run.args);

// aside moves the first report of agent out of the artifact folder of run.
const aside = (run, agent) => fs.renameSync(path.join(run.artifacts, '.reports',
  `${agent}-1.md`), path.join(tmp, `aside-${++folders}.md`));

// The reviewer of the spec is the agent of the role spec-review, which a stack or a checkout
// may bind to another agent: end --offline then looks for the report of that agent. It reads
// roles.json of the home that it runs from, and no variable.
test('end --offline: the spec draft needs the report of the agent bound to spec-review', () => {
  const typed = boundHome([{ role: 'spec-review', agent: 'typed-spec-reviewer' }]);
  fails(offlineFrom(offlineRun(), typed),
    /^Start typed-spec-reviewer on the spec draft\. The folder has no report of typed-spec-re/);
  // Bound to proposal-reviewer, an agent of the harness with a report in the folder, the spec
  // draft needs no report of spec-reviewer.
  const bound = offlineRun();
  aside(bound, 'spec-reviewer');
  const result = offlineFrom(bound, boundHome([{ role: 'spec-review',
    agent: 'proposal-reviewer' }]));
  assert.ok(!result.lines.some((line) => /^Start \S+ on the spec draft/.test(line)), result.out);
  // A bind in QORY_HARNESS_HOME, and none in the home of the script: spec-reviewer.
  const unbound = offlineRun();
  aside(unbound, 'spec-reviewer');
  fails(withHome(typed, () => offlineFrom(unbound, harnessHome(),
    { HOME: '/tmp', QORY_HARNESS_HOME: typed })), /^Start spec-reviewer on the spec draft/);
  // A roles.json that is not valid JSON exits 3 with the fix to compose again.
  const broken = offlineFrom(offlineRun(), boundHome([], '{'));
  assert.equal(broken.status, 3, broken.out);
  assert.ok(broken.lines.includes('Compose the harness with qory again: roles.json is not ' +
    'valid JSON.'), broken.out);
});

// linkLayout links the skills and agents of core and software-factory into folder, as qory
// links them into the plugin of a runtime or into <home>/skills, and returns folder. The
// folder of running-a-workflow is real, with a link to each entry, as qory writes it.
function linkLayout(folder) {
  for (const kind of ['skills', 'agents']) {
    fs.mkdirSync(path.join(folder, kind), { recursive: true });
    for (const module of ['core', 'software-factory']) {
      for (const entry of fs.readdirSync(path.join(MODULES, module, kind))) {
        const source = path.join(MODULES, module, kind, entry);
        if (entry === 'running-a-workflow') skillLinks(source, path.join(folder, kind, entry));
        else fs.symlinkSync(source, path.join(folder, kind, entry));
      }
    }
  }
  return folder;
}

// end --offline reads roles.json of the home only in a layout that qory composes. Started from
// the plugin of a runtime it finds the home; started from <home>/skills it finds none, and a
// roles.json of the checkout that holds .qory/harness, two folders above, binds nothing.
test('end --offline: the home of the plugin of a runtime binds, and <home>/skills has none', () => {
  const rows = JSON.stringify({ roles: [{ role: 'agents/spec-review',
    agent: 'typed-spec-reviewer', from: 'bind' }] });
  const from = (run, plugin) => call({ cwd: tmp, plugin, env: { HOME: '/tmp' }, home: '/tmp' },
    run.args);
  const typed = boundHome([{ role: 'spec-review', agent: 'typed-spec-reviewer' }]);
  fails(from(offlineRun(), linkLayout(path.join(typed, 'claude', 'plugin'))),
    /^Start typed-spec-reviewer on the spec draft\. The folder has no report of typed-spec-re/);
  const outer = path.join(tmp, `outer-${++folders}`);
  const home = linkLayout(path.join(outer, '.qory', 'harness'));
  fs.mkdirSync(path.join(home, 'modules'));
  fs.mkdirSync(path.join(outer, 'modules'));
  fs.writeFileSync(path.join(outer, 'roles.json'), rows);
  passes(from(offlineRun(), home));
  const unbound = offlineRun();
  aside(unbound, 'spec-reviewer');
  fails(from(unbound, home), /^Start spec-reviewer on the spec draft/);
});

// A broken roles.json exits 3 whichever drafts changed: also when only the questions did, and
// when the bad row is of a role that no draft of the run needs.
test('end --offline: a broken roles.json exits 3 when only the questions changed', () => {
  const dotted = boundHome([{ role: 'planner', agent: 'typed.planner' }]);
  for (const [home, line] of [[boundHome([], '{'), 'Compose the harness with qory again: '],
    [dotted, 'Set the agent of planner to one whose name the harness accepts.']]) {
    const result = offlineFrom(offlineRun({ changed: ['questions'] }), home);
    assert.equal(result.status, 3, result.out);
    assert.ok(result.lines.some((one) => one.startsWith(line)), result.out);
  }
});

// In end --offline, a new question about a criterion with the Blocked: line of the agent that
// the home binds to planner needs the three answers.
test('end --offline: a Blocked: line of the agent bound to planner needs the three answers', () => {
  const draft = () => {
    const run = offlineRun();
    const top = JSON.parse(fs.readFileSync(path.join(run.artifacts, 'questions.json'), 'utf8'));
    top.questions.push(acQuestion({ options: q7().options }));
    write(run.artifacts, 'questions.json', top);
    write(run.artifacts, '.reports/typed-planner-1.md', BLOCKED);
    return run;
  };
  const three = (result) => result.lines.some((line) => /Give q7 3 options: /.test(line));
  const bound = offlineFrom(draft(), boundHome([{ role: 'planner', agent: 'typed-planner' }]));
  assert.ok(three(bound), bound.out);
  const unbound = offlineFrom(draft(), harnessHome());
  assert.ok(!three(unbound), unbound.out);
  // Started from <home>/skills, end --offline has no home, so the line of any agent counts.
  const skills = linkLayout(path.join(tmp, `outer-${++folders}`, '.qory', 'harness'));
  const none = call({ cwd: tmp, plugin: skills, env: { HOME: '/tmp' }, home: '/tmp' },
    draft().args);
  assert.ok(three(none), none.out);
});

test('end --offline: writes only to --out, and runs no qory', () => {
  const run = offlineRun({ edits: [['spec.md', '## Background', IMAGE_SPEC]] });
  const home = path.join(tmp, `empty-home-${++folders}`);
  fs.mkdirSync(home);
  // A qory on PATH that records each call, and QORY_RUN_ID set: neither changes the check.
  const { args, env } = stub();
  const readOnly = [run.artifacts, run.store];
  const before = [run.artifacts, run.store, home, tmp].map(snapshot);
  const mode = (mask) => readOnly.forEach((dir) => spawnSync('chmod', ['-R', mask, dir]));
  mode('a-w');
  let ran;
  try {
    ran = spawnSync(process.execPath, [OFFLINE_SCRIPT, ...run.args],
      { cwd: home, env: { ...env, HOME: home }, encoding: 'utf8' });
  } finally {
    mode('u+w');
  }
  assert.equal(ran.status, 1, ran.stdout + ran.stderr);
  // The line of what it checked is the only line on stderr.
  assert.equal(ran.stderr,
    'Checked the drafts after the session: 2 findings; wrote 1 point to points.json of --out.\n');
  assert.doesNotMatch(ran.stdout, /^Checked /m);
  assert.equal(fs.existsSync(args), false);
  assert.deepEqual(outFiles(run), ['points.json']);
  const after = [run.artifacts, run.store, home, tmp].map(snapshot);
  // tmp holds out: only its points.json is new.
  const added = Object.keys(after[3]).filter((file) => !(file in before[3]));
  assert.deepEqual(added, [path.relative(tmp, path.join(run.out, 'points.json'))]);
  assert.deepEqual(after.slice(0, 3), before.slice(0, 3));
  // With no qory on PATH, the result is the same.
  fs.rmSync(path.join(run.out, 'points.json'));
  const bare = spawnSync(process.execPath, [OFFLINE_SCRIPT, ...run.args],
    { cwd: home, env: { HOME: home, PATH: '/nonexistent' }, encoding: 'utf8' });
  assert.equal(bare.status, 1, bare.stdout + bare.stderr);
  assert.equal(bare.stdout, ran.stdout);
});

test('end --offline: after the verdict escalate, checks nothing', () => {
  const run = offlineRun({ reviewed: false, edits: [['spec.md', '## Background', IMAGE_SPEC]],
    verdict: { verdict: 'escalate', points: [AGAIN_POINT] } });
  const result = offline(run);
  passes(result);
  assert.deepEqual(result.lines, ['Checked nothing: the run recorded the verdict escalate, so it ' +
    'has ended.']);
  assert.deepEqual(outFiles(run), []);
});

test('end --offline: takes changes-requested, passed and no verdict alike', () => {
  for (const verdict of [{ verdict: 'changes-requested', track: STANDARD },
    { verdict: 'passed', track: STANDARD }, { verdict: null }]) {
    passes(offline(offlineRun({ verdict })));
    const failing = offlineRun({ verdict, edits: [['spec.md', '## Background', IMAGE_SPEC]] });
    fails(offline(failing), /^Fix the \d+ findings? of the spec draft/);
    assert.equal(outPoints(failing).length, 1);
  }
});

test('end: each point of end names the fault alone, with nothing on another round', () => {
  const end = require(path.join(path.dirname(SCRIPT), 'lib', 'end.cjs'));
  const one = ['questions-writer'];
  const two = ['scenario-writer', 'proposal-reviewer'];
  // Twelve types: the first 5 by name, the others counted, within 500 characters.
  const many = Array.from({ length: 12 }, (_, at) => `type-number-${at}`);
  // Twelve agents too.
  const agents = Array.from({ length: 12 }, (_, at) => `agent-number-${at}-reviewer`);
  const texts = [end.END_POINT(1), end.END_POINT(5), end.FAULT_POINT,
    ...[one, two, agents].map((list) => end.REPORT_NONE(list)),
    end.REVIEW_NONE(['spec']), end.REVIEW_NONE(['spec', 'proposal']), end.DRAFT_BROKEN('spec', 1),
    end.DRAFT_BROKEN('spec', 3), end.OUTBOX_BROKEN(['release-notes']),
    end.OUTBOX_BROKEN(['release-notes', 'summary']), end.OUTBOX_BROKEN(many),
    end.POINTS_BROKEN(1), end.POINTS_BROKEN(4), end.POINTS_BROKEN(null), end.OUTBOX_SETUP];
  for (const text of texts) {
    // One sentence of at most 500 characters, with no hyphenated agent name: the check of a
    // point passes it.
    passes(checkPoints([{ text, action: 'run_again' }]));
    assert.doesNotMatch(text, /another round|again|Run page|could not use|could not deliver/,
      text);
    assert.doesNotMatch(text, /\b[a-z]+-(?:writer|reviewer|explorer)\b/, text);
  }
  assert.equal(end.REPORT_NONE(['scenario-writer']), 'The scenario writer returned no report.');
  assert.match(end.REPORT_NONE(agents), /, the agent number 4 reviewer and 7 more agents returned/);
  assert.equal(end.DRAFT_BROKEN('spec', 18), 'The draft of the spec breaks 18 format rules.');
  assert.equal(end.OUTBOX_BROKEN(['release-notes', 'summary']), 'The release notes and the ' +
    'summary outputs break their format rules.');
});

test('end: the point of a setup that gave no usable outputs passes the check of points', () => {
  const { OUTBOX_SETUP } = require(path.join(path.dirname(SCRIPT), 'lib', 'end.cjs'));
  passes(checkPoints([{ text: OUTBOX_SETUP, action: 'run_again' }]));
});

test('end --offline: at most 20 points, with one point of end in place of its others', () => {
  const found = Array.from({ length: 25 }, (_, at) => ({ line: `l${at}`, point: `Point ${at}.` }));
  const end = (left) => `The run left out ${left} more ${left === 1 ? 'point' : 'points'}.`;
  const again = (text) => ({ text, action: 'run_again' });
  const all = endList([], found);
  assert.deepEqual(all.list, [...found.slice(0, 19).map((one) => again(one.point)), again(end(6))]);
  assert.deepEqual(all.left, found.slice(19).map((one) => one.point));
  assert.equal(endList([], found.slice(0, 20)).list.length, 20);
  const kept = Array(19).fill(AGAIN_POINT);
  assert.deepEqual(endList(kept, found.slice(0, 2)).list, [...kept, again(end(2))]);
  // The answer points come first, each group in its order, and the count has every point
  // left out.
  const answers = Array.from({ length: 3 }, (_, at) => ({ text: `Answer ${at}.`,
    action: 'answer', question: `q${at + 1}` }));
  const mixed = endList([...Array(18).fill(AGAIN_POINT), ...answers], found.slice(0, 1));
  assert.deepEqual(mixed.list, [...answers, ...Array(16).fill(AGAIN_POINT), again(end(3))]);
  assert.deepEqual(mixed.left, [AGAIN_POINT.text, AGAIN_POINT.text, 'Point 0.']);
  assert.deepEqual(mixed.kept, [...answers, ...Array(16).fill(AGAIN_POINT)]);
  assert.deepEqual(mixed.mine, [end(3)]);
  // The entries of one point function give one point, with each item once and in order.
  const grouped = endList([], [{ point: (items) => `Agents ${items.join(' and ')}.`, item: 'a' },
    { line: 'l1', point: null }, { point: 'Point 9.' }]);
  assert.deepEqual(grouped.mine, ['Agents a.', 'Point 9.']);
  const both = (items) => `Agents ${items.join(' and ')}.`;
  assert.deepEqual(endList([], ['a', 'b', 'a'].map((item) => ({ point: both, item }))).mine,
    ['Agents a and b.']);
  // A line with no point and a kind found twice add no point.
  assert.equal(endList([], [...found.slice(0, 2), { line: 'x', point: null }, found[0]]).list.length, 2);
});

test('end --offline: exit 2 for a missing, empty or wrong --run or --continues', () => {
  const run = offlineRun();
  const without = run.args.slice(0, -2);
  for (const id of [null, '', ',', `${THIS_RUN},run_prev1`, 'run a', '--inputs']) {
    const result = offline(run, id === null ? without : [...without, '--run', id]);
    assert.equal(result.status, 2, String(id));
    assert.match(result.err, /^Give (end --offline the argument --run|--run )/, String(id));
  }
  for (const ids of ['', ',', 'run_a,,run_b', 'run a', `run_prev1,${THIS_RUN}`, THIS_RUN]) {
    const result = offline(run, [...run.args, '--continues', ids]);
    assert.equal(result.status, 2, ids);
    assert.match(result.err, /^Give --continues /, ids);
  }
  passes(offline(run, [...run.args, '--continues', 'run_prev1,run_prev2']));
});

test('end --offline: exit 3 when the store lacks the folder of a base version', () => {
  const run = offlineRun();
  fs.rmSync(path.join(run.store, 'spec', 'main', 'v2'), { recursive: true });
  const result = offline(run);
  assert.equal(result.status, 3, result.out);
  assert.deepEqual(result.lines.slice(0, 2), ['Run `qory artifact pull spec --version 2`, then ' +
    'end again.', '  The --store folder lacks spec version 2, the newest version from before the ' +
    'run.']);
  assert.deepEqual(outFiles(run), []);
});

test('end --offline: a version of a cancelled run is no base version', () => {
  // Spec version 2 of a cancelled run is the newest; version 1 is the base, and the store
  // lacks it.
  const run = offlineRun();
  const file = path.join(run.store, 'index.json');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  const spec = index.artifacts.find((one) => one.type === 'spec');
  spec.versions.find((one) => one.number === 2).cancelled = true;
  spec.newest_version = 1;
  fs.writeFileSync(file, JSON.stringify(index, null, 2));
  fs.rmSync(path.join(run.store, 'spec', 'main', 'v1'), { recursive: true, force: true });
  const result = offline(run);
  assert.equal(result.status, 3, result.out);
  assert.equal(result.lines[0], 'Run `qory artifact pull spec --version 1`, then end again.');
  assert.match(result.lines[1], /^  The --store folder lacks spec version 1,/);
});

test('end --offline: each changed type needs the report of its reviewer, and no other', () => {
  const types = ['proposal', 'spec', 'acceptance-criteria', 'decision-record', 'demo-scenarios',
    'questions'];
  const reviewers = { proposal: 'proposal-reviewer', spec: 'spec-reviewer',
    'acceptance-criteria': 'spec-reviewer', 'decision-record': 'decision-reviewer',
    'demo-scenarios': 'scenario-reviewer', questions: 'questions-reviewer' };
  for (const type of types) {
    const run = offlineRun({ reviewed: false, changed: [type] });
    // The report of every other reviewer, which counts for no draft of type.
    for (const agent of new Set(Object.values(reviewers))) {
      if (agent === reviewers[type]) continue;
      fs.writeFileSync(path.join(run.artifacts, '.reports', `${agent}-1.md`), CLEAN);
    }
    const result = offline(run);
    assert.equal(result.status, 1, `${type}: ${result.out}`);
    assert.deepEqual(result.lines.slice(0, -1), [`Start ${reviewers[type]} on the ${type} draft.`,
      `  The folder has no report of ${reviewers[type]}. Its report goes to ` +
      `.reports/${reviewers[type]}-<n>.md.`], type);
    const words = { 'acceptance-criteria': 'acceptance criteria',
      'decision-record': 'technical decision record', 'demo-scenarios': 'demo scenarios' };
    assert.deepEqual(outPoints(run), [{ text: REVIEW_NONE(words[type] || type),
      action: 'run_again' }], type);
    // With the report of its reviewer, the run passes.
    fs.writeFileSync(path.join(run.artifacts, '.reports', `${reviewers[type]}-1.md`), CLEAN);
    passes(offline(run));
  }
  // review-comments has no reviewer: a changed draft of it needs no report.
  passes(offline(offlineRun({ reviewed: false, changed: [] })));
});

// pushedSpec makes a run whose spec has version 3 by writer, with no report of spec-reviewer,
// and runs end --offline, with --continues and the ids of continues when there are any.
function pushedSpec(writer, { continues = [], changed = false, top = null } = {}) {
  const run = offlineRun();
  fs.rmSync(path.join(run.artifacts, '.reports', 'spec-reviewer-1.md'));
  storeVersion(run, 'spec', 3, { writer, changed });
  if (top) top(run);
  return offline(run, continues.length ? [...run.args, '--continues', continues.join(',')]
    : run.args);
}
const SPEC_REVIEW = /^Start spec-reviewer on the spec draft\. The folder has no report of spec-reviewer\./;

test('end --offline: a type that this run pushed needs its reviewer\'s report', () => {
  const mine = { kind: 'run', run_id: THIS_RUN };
  const missing = (result) => {
    fails(result, SPEC_REVIEW);
    assert.equal(result.findings.length, 2, result.out);
  };
  missing(pushedSpec(mine));
  // Also when the top copy is gone, or has the bytes of the base again.
  missing(pushedSpec(mine, { top: (run) => fs.rmSync(path.join(run.artifacts, 'spec.md')) }));
  missing(pushedSpec(mine, { top: (run) => fs.copyFileSync(
    path.join(run.store, 'spec', 'main', 'v2', 'spec.md'), path.join(run.artifacts, 'spec.md')) }));
  // With a paused run in --continues too.
  missing(pushedSpec(mine, { continues: ['run_prev1'] }));
  // Written by another run or by a person, version 3 is the base, and spec.md is unchanged.
  passes(pushedSpec({ kind: 'run', run_id: 'run_other1' }));
  passes(pushedSpec({ kind: 'person', name: 'dana' }));
});

test('end --offline: a pushed fast track with no report of proposal-reviewer fails', () => {
  const run = offlineRun({ edits: [trackLines(...fastLines(FAST_CHANGE)),
    FAST_SOURCE] });
  fastSource(run.artifacts);
  storeVersion(run, 'proposal', 3, { writer: { kind: 'run', run_id: THIS_RUN } });
  fs.rmSync(path.join(run.artifacts, '.reports', 'proposal-reviewer-1.md'));
  const result = offline(run);
  fails(result, /^Start proposal-reviewer on the proposal draft\. The folder has no report /);
  const points = JSON.parse(fs.readFileSync(path.join(run.out, 'points.json'), 'utf8'));
  assert.ok(points.length > 0, result.out);
  assert.ok(points.every((point) => point.action === 'run_again'), JSON.stringify(points));
});

test('end --offline: a draft with the files of a version of an earlier run needs no report', () => {
  const earlier = { kind: 'run', run_id: 'run_prev1' };
  const continues = ['run_prev0', 'run_prev1'];
  // The top spec.md has the size and SHA-256 that index.json lists for version 3.
  passes(pushedSpec(earlier, { continues }));
  // Top spec.md differs from the base and from version 3.
  fails(pushedSpec(earlier, { continues, changed: true }), SPEC_REVIEW);
  // With no --continues, version 3 is the base, and spec.md is unchanged.
  passes(pushedSpec(earlier));
});

test('end --offline: a version that Qory Apiary wrote has a writer of the kind apiary', () => {
  // A version of no run is the base of the check, whoever wrote it.
  const [apiary, person] = ['apiary', 'person'].map((kind) => {
    const run = offlineRun();
    storeVersion(run, 'spec', 3, { writer: { kind } });
    return offline(run);
  });
  assert.notEqual(apiary.status, 3, apiary.out);
  assert.deepEqual(apiary.lines, person.lines);
});

test('end --offline: exit 3 for a version with a writer of no known kind', () => {
  for (const writer of [undefined, null, { kind: 'bot' }, { kind: 'run' }, { kind: 'run', run_id: '' },
    { kind: 'run', run_id: 7 }]) {
    const run = offlineRun();
    storeVersion(run, 'spec', 3, { writer: { kind: 'person' } });
    const file = path.join(run.store, 'index.json');
    const index = JSON.parse(fs.readFileSync(file, 'utf8'));
    const version = index.artifacts.find((one) => one.type === 'spec').versions
      .find((one) => one.number === 3);
    if (writer === undefined) delete version.writer;
    else version.writer = writer;
    fs.writeFileSync(file, JSON.stringify(index));
    const result = offline(run);
    assert.equal(result.status, 3, `${JSON.stringify(writer)}: ${result.out}`);
    assert.deepEqual(result.lines.slice(0, 2), ['Pull the artifacts again.', '  Version 3 of spec ' +
      'in index.json has no writer of kind run, with a run_id, person or apiary.']);
  }
});

test('end --offline: after escalate, a store without a base folder still exits 0', () => {
  const run = offlineRun({ verdict: { verdict: 'escalate' } });
  storeVersion(run, 'spec', 3, { writer: { kind: 'run', run_id: THIS_RUN } });
  fs.rmSync(path.join(run.store, 'spec', 'main', 'v2'), { recursive: true });
  const result = offline(run);
  passes(result);
  assert.deepEqual(result.lines, ['Checked nothing: the run recorded the verdict escalate, so it ' +
    'has ended.']);
});

test('end --offline: a draft name that is a folder or a FIFO is a finding', () => {
  for (const kind of ['folder', 'fifo']) {
    const run = offlineRun();
    fs.writeFileSync(path.join(run.artifacts, '.reports', 'questions-reviewer-1.md'), CLEAN);
    const questions = path.join(run.artifacts, 'questions.json');
    fs.rmSync(questions);
    if (kind === 'folder') fs.mkdirSync(questions);
    else assert.equal(spawnSync('mkfifo', [questions]).status, 0);
    fs.rmSync(path.join(run.artifacts, 'decision-record.md'));
    fs.mkdirSync(path.join(run.artifacts, 'decision-record.md'));
    // A process with a time limit, so that a read of the FIFO fails the test and blocks nothing.
    const ran = spawnSync(process.execPath, [OFFLINE_SCRIPT, ...run.args],
      { cwd: tmp, env: { HOME: '/tmp' }, encoding: 'utf8', timeout: 20000 });
    assert.equal(ran.signal, null, kind);
    assert.equal(ran.status, 1, `${kind}: ${ran.stdout}${ran.stderr}`);
    const lines = ran.stdout.split('\n');
    // The questions draft reports the file once, and no other draft that reads it does.
    assert.deepEqual(lines.filter((line) => /questions\.json/.test(line)).map((line) =>
      line.replace(run.artifacts, '<artifacts>')), ['  The questions draft has 1 file: ' +
      'questions.json.', '  <artifacts>/questions.json is not a file.'], ran.stdout);
    assert.ok(lines.some((line) => /^ {2}.*\/decision-record\.md is not a file\.$/.test(line)), ran.stdout);
  }
});

test('end --offline: exit 4 through the start of the script when the crash report fails too', () => {
  const run = offlineRun();
  const preload = path.join(tmp, `crash-${++folders}.js`);
  // The first write to stderr, the crash report of main, throws, so the error leaves main.
  fs.writeFileSync(preload, "const fs = require('node:fs');\n" +
    "fs.readdirSync = () => { throw new TypeError('planted crash'); };\n" +
    'const write = process.stderr.write.bind(process.stderr);\n' +
    'let first = true;\n' +
    "process.stderr.write = (...args) => { if (first) { first = false; throw new Error('no stderr'); }\n" +
    '  return write(...args); };\n');
  const ran = spawnSync(process.execPath, ['--require', preload, OFFLINE_SCRIPT, ...run.args],
    { cwd: tmp, env: { HOME: '/tmp' }, encoding: 'utf8' });
  assert.equal(ran.status, 4, ran.stderr);
  assert.match(ran.stderr, /no stderr/);
  assert.deepEqual(outFiles(run), []);
});

test('end --offline: a top questions.json above 256 KB is one finding, of the questions draft', () => {
  const run = offlineRun();
  fs.writeFileSync(path.join(run.artifacts, '.reports', 'questions-reviewer-1.md'), CLEAN);
  const file = path.join(run.artifacts, 'questions.json');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/\}\s*$/,
    `, "pad": "${'x'.repeat(300 * 1024)}"}`));
  const result = offline(run);
  assert.equal(result.status, 1, result.out);
  // The decision record and the replies read the questions too, and add no finding.
  assert.equal(result.lines.length, 5, result.out);
  assert.deepEqual(result.lines.slice(0, 2), ['Fix the 1 finding of the questions draft in ' +
    'the lines after this one:', '  The questions draft has 1 file: questions.json.']);
  assert.match(result.lines[2], /^Cut questions\.json to at most 256 KB/);
});

test('end --offline: a bad questions.json with the bytes of the base is still a finding', () => {
  // The base questions version is above 256 KB, and the top copy has its bytes. The decision
  // record cites a question that does not exist, which no check reports then.
  const run = offlineRun({ edits: [['decision-record.md', '- Question: `q6`.', '- Question: `q999`.']] });
  fs.writeFileSync(path.join(run.artifacts, '.reports', 'questions-reviewer-1.md'), CLEAN);
  const file = path.join(run.artifacts, 'questions.json');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/\}\s*$/,
    `, "pad": "${'x'.repeat(300 * 1024)}"}`));
  fs.copyFileSync(file, path.join(run.store, 'questions', 'main', 'v1', 'questions.json'));
  const result = offline(run);
  assert.equal(result.status, 1, result.out);
  fails(result, /^Cut questions\.json to at most 256 KB/);
  assert.equal(result.lines.filter((line) => /questions\.json/.test(line)).length, 3, result.out);
});

// ---- The registry and a stack without software-factory ------------------------------------

// brokenPlugin returns a core plugin whose skill broken has a workflow-checks.cjs with text.
function brokenPlugin(text) {
  const plugin = corePlugin();
  fs.mkdirSync(path.join(plugin, 'skills', 'broken'));
  fs.writeFileSync(path.join(plugin, 'skills', 'broken', 'workflow-checks.cjs'), text);
  return plugin;
}

const BROKEN = [
  ['throws', "throw new Error('boom');\n", /^Fix .*workflow-checks\.cjs: loading it threw: boom/],
  ['exports no function', 'module.exports = { types: [] };\n',
    /^Fix .*workflow-checks\.cjs: export a function that takes the library, not an object\./],
  ['returns no object', 'module.exports = () => 3;\n',
    /^Fix .*workflow-checks\.cjs: return \{ types, verbs \} from its function, not a number\./],
];

for (const [name, text, pattern] of BROKEN) {
  test(`registry: a workflow-checks.cjs that ${name} stops check, push and end --offline`, () => {
    const plugin = brokenPlugin(text);
    const trusted = trusting(path.join(plugin, 'skills', 'broken'));
    const root = fixture();
    const deps = { cwd: tmp, artifacts: [root], plugin, trusted };
    // check and push read the registry: the error names the file.
    assert.throws(() => call(deps, ['check', 'questions', path.join(root, 'questions.json')]),
      { message: pattern });
    assert.throws(() => call({ cwd: root, artifacts: [], plugin, trusted },
      ['push', 'questions', path.join(root, 'questions.json')]), { message: pattern });
    // Started as a program, with the list that core ships, check refuses the file and
    // exits 3 with the error on stderr.
    const { spawnSync } = require('node:child_process');
    const ran = spawnSync(process.execPath,
      [path.join(plugin, 'skills', 'running-a-workflow', 'checks.cjs'), 'check', 'questions',
        path.join(root, 'questions.json')], { cwd: tmp, encoding: 'utf8' });
    assert.equal(ran.status, 3, ran.stderr);
    assert.match(ran.stderr, /^Error: Remove skills\/broken\/workflow-checks\.cjs from .*: only the stack's modules add checks\./);
    // end --offline crashes: exit 4, with the fix first on stderr.
    const run = offlineRun();
    const result = call({ cwd: tmp, plugin, env: { HOME: '/tmp' }, home: '/tmp', trusted }, run.args);
    assert.equal(result.status, 4, result.out);
    assert.match(result.err, /^Send this error to the harness maintainers\.\n  The end check after the session crashed/);
    assert.match(result.err.split('\n')[2], new RegExp(`^Error: ${pattern.source.slice(1)}`));
    assert.deepEqual(outFiles(run), []);
  });
}

test('registry: a fault of the registry is a crash of step and resume, with exit 4', () => {
  const { spawnSync } = require('node:child_process');
  const plugin = brokenPlugin("throw new Error('boom');\n");
  const trusted = trusting(path.join(plugin, 'skills', 'broken'));
  for (const argv of [['step', 'begin', 'plan', 'plan-implementation', 'x'], ['resume']]) {
    const result = call({ cwd: tmp, artifacts: [], plugin, trusted }, argv);
    assert.equal(result.status, 4, result.out);
    assert.match(result.err, new RegExp('^Send this error to the harness maintainers\\.\n  checks\\.cjs ' +
      `${argv[0]} crashed, so the ledger may lack its last change\\.\nError: Fix .*workflow-checks` +
      '\\.cjs: loading it threw: boom'));
    // Started as a program, with the list that core ships, the refusal is a crash too.
    const ran = spawnSync(process.execPath,
      [path.join(plugin, 'skills', 'running-a-workflow', 'checks.cjs'), ...argv],
      { cwd: tmp, encoding: 'utf8' });
    assert.equal(ran.status, 4, ran.stderr);
    assert.match(ran.stderr.split('\n')[2], /^Error: Remove skills\/broken\/workflow-checks\.cjs from /);
  }
});

test('registry: starts, begin, panel, fixes with no work item, and end outside a run do not ' +
  'load it', () => {
  const plugin = brokenPlugin("throw new Error('boom');\n");
  const root = fixture();
  const deps = { cwd: tmp, artifacts: [root], plugin };
  assert.equal(call(deps, ['begin']).status, 0);
  assert.equal(call(deps, ['starts', 'local', 'questions-reviewer', '2']).status, 0);
  const panelled = panelSetup({ members: [['a-reviewer']] });
  // The broken plugin, written in the home of the panel as qory writes a plugin, so that
  // panel finds that home.
  const linked = path.join(panelled.home, 'broken-plugin');
  skillLinks(path.dirname(SCRIPT), path.join(linked, 'skills', 'running-a-workflow'));
  fs.cpSync(path.join(plugin, 'skills', 'broken'), path.join(linked, 'skills', 'broken'),
    { recursive: true });
  assert.equal(call({ ...panelled.deps, plugin: linked },
    ['panel', '--names', 'a-reviewer', '--files', 'files.txt']).status, 0);
  const unread = call({ ...deps, env: { ...process.env, PATH: path.join(tmp, 'no-such-folder') } },
    ['fixes']);
  assert.equal(unread.status, 3, unread.out);
  assert.equal(unread.lines[0], 'Go on with no point to fix first.');
  assert.match(unread.lines[1], /^ {2}qory work-item show could not run: /);
  const env = { ...process.env };
  delete env.QORY_RUN_ID;
  passes(call({ ...deps, env }, ['end', root]));
  // No verb prints the usage, with no type of the registry.
  const none = call(deps, []);
  assert.equal(none.status, 2);
  assert.match(none.err, /<type> is a type of the registry, and for check also points\./);
});

test('registry: a verb that is no verb of checks.cjs fails with the error of the registry', () => {
  const { spawnSync } = require('node:child_process');
  const plugin = brokenPlugin("throw new Error('boom');\n");
  const deps = { cwd: tmp, artifacts: [], plugin, trusted: trusting(path.join(plugin, 'skills', 'broken')) };
  assert.throws(() => call(deps, ['nothing']), { message: /^Fix .*workflow-checks\.cjs: loading it threw: boom/ });
  // Started as a program, it exits 3 with the error on stderr and no usage: the list that
  // core ships refuses the file.
  const ran = spawnSync(process.execPath,
    [path.join(plugin, 'skills', 'running-a-workflow', 'checks.cjs'), 'nothing'],
    { cwd: tmp, encoding: 'utf8' });
  assert.equal(ran.status, 3, ran.stderr);
  assert.match(ran.stderr, /^Error: Remove skills\/broken\/workflow-checks\.cjs from /);
  assert.doesNotMatch(ran.stderr, /Start with|Usage:/);
  // A type that two skills add is an error of the registry too: exit 3, with the error.
  const twice = corePlugin();
  for (const skill of ['one', 'two']) {
    fs.mkdirSync(path.join(twice, 'skills', skill));
    fs.writeFileSync(path.join(twice, 'skills', skill, 'workflow-checks.cjs'),
      "module.exports = (lib) => ({ types: [{ type: 'notes', check: () => [] }] });\n");
  }
  const result = call({ ...deps, plugin: twice, trusted: trusting(path.join(twice, 'skills', 'one')) },
    ['nothing']);
  assert.equal(result.status, 3, result.out);
  assert.match(result.lines[0], /notes/);
  assert.equal(result.lines[result.lines.length - 1], 'Checked nothing: nothing could not load the registry.');
  assert.doesNotMatch(result.err, /Start with/);
});

test('registry: the folders beside the plugin folder count only in the modules of a home', () => {
  // A folder beside a plugin folder that is no module adds nothing.
  const plugin = corePlugin();
  const beside = path.join(path.dirname(plugin), 'other', 'skills', 'bad');
  fs.mkdirSync(beside, { recursive: true });
  fs.writeFileSync(path.join(beside, 'workflow-checks.cjs'), "throw new Error('boom');\n");
  const root = fixture();
  passes(call({ cwd: tmp, artifacts: [root], plugin },
    ['check', 'questions', path.join(root, 'questions.json')]));
  // In <home>/modules/, the modules beside count by name: of two skills with one name, the
  // one of the module whose name comes first.
  const modules = path.join(tmp, `home-${++folders}`, 'modules');
  const core = path.join(modules, 'core');
  fs.mkdirSync(path.join(core, 'skills'), { recursive: true });
  fs.symlinkSync(path.dirname(SCRIPT), path.join(core, 'skills', 'running-a-workflow'));
  fs.cpSync(path.join(MODULES, 'core', 'agents'), path.join(core, 'agents'), { recursive: true });
  for (const name of ['zeta', 'alpha']) {
    const skill = path.join(modules, name, 'skills', 'notes');
    fs.mkdirSync(skill, { recursive: true });
    fs.writeFileSync(path.join(skill, 'workflow-checks.cjs'), "module.exports = () => ({ types: [{ type: " +
      `'notes-${name}', main: 'notes.md', words: 'notes', reviewer: null, check() {} }] });\n`);
  }
  const trusted = trusting(...['zeta', 'alpha'].map((name) => path.join(modules, name, 'skills', 'notes')));
  const usage = call({ cwd: tmp, plugin: core, trusted }, []).err;
  assert.match(usage, /<type> is one of notes-alpha, questions, review-comments,/);
});

test('registry: the list that core ships has the hash of each skill with workflow-checks.cjs, ' +
  'of each result-readers, replay, parsers and text-formats folder, and of each module with ' +
  'demo_surface', () => {
  const folders = moduleDirs(MODULES).flatMap(({ folder: module }) => {
    const skills = path.join(module, 'skills');
    const more = ['result-readers', 'replay', 'parsers', 'text-formats']
      .map((name) => path.join(module, name));
    const rules = path.join(module, 'surface-rules.json');
    const demo = fs.existsSync(rules) && JSON.parse(fs.readFileSync(rules, 'utf8')).demo_surface;
    return [...fs.existsSync(skills) ? fs.readdirSync(skills).map((skill) => path.join(skills, skill))
      .filter((folder) => fs.existsSync(path.join(folder, 'workflow-checks.cjs'))) : [],
    ...more.filter((folder) => fs.existsSync(folder)), ...demo ? [module] : []];
  });
  assert.ok(folders.length > 0);
  const wanted = folders.map(treeHash).sort();
  assert.deepEqual([...readTrusted()].sort(), wanted,
    `Set sha256 in modules/core/skills/running-a-workflow/trusted-checks.json to ${JSON.stringify(wanted)}, ` +
    `the hashes of ${folders.join(', ')}.`);
});

// moduleDirs of scripts/module-dirs.cjs, which the rules and tests read the modules with: each
// folder right under modules, and a deeper folder only with a manifest, named by the manifest
// or else by the folder. A link is no module.
test('moduleDirs finds a module inside another by its manifest, by the name in it', () => {
  const modules = path.join(tmp, `module-dirs-${++folders}`);
  const make = (folder, text) => {
    fs.mkdirSync(path.join(modules, folder), { recursive: true });
    if (text !== undefined) {
      fs.writeFileSync(path.join(modules, folder, 'qory-module.yaml'), text);
    }
  };
  make('plain');
  make('factory', 'name: factory\n');
  make('factory/plugins/tool', 'name: tool\n');
  make('factory/plugins/unnamed', 'description: A tool with no name.\n');
  make('factory/plugins/odd', 'name: Odd\n');
  make('factory/skills/notes');
  make('.hidden', 'name: hidden\n');
  fs.symlinkSync(path.join(modules, 'plain'), path.join(modules, 'linked'));
  fs.symlinkSync(path.join(modules, 'plain'), path.join(modules, 'factory', 'skills', 'link'));
  assert.deepEqual(moduleDirs(modules).map(({ name, folder }) =>
    `${name} ${path.relative(modules, folder)}`), ['factory factory',
    'odd factory/plugins/odd', 'tool factory/plugins/tool',
    'unnamed factory/plugins/unnamed', 'plain plain']);
});

test('moduleDirs stops on two modules with one name, and names both folders', () => {
  const modules = path.join(tmp, `module-dirs-${++folders}`, 'modules');
  const tool = path.join(modules, 'factory', 'plugins', 'tool');
  fs.mkdirSync(path.join(modules, 'tool'), { recursive: true });
  fs.mkdirSync(tool, { recursive: true });
  fs.writeFileSync(path.join(tool, 'qory-module.yaml'), 'name: tool\n');
  assert.throws(() => moduleDirs(modules), {
    message: 'Rename one of the two modules named tool.\n' +
      'They are modules/factory/plugins/tool and modules/tool.',
  });
});

// markedSkill writes skills/<skill>/workflow-checks.cjs under folder, whose code at the top
// writes the file marker, and returns the marker's path.
function markedSkill(folder, skill) {
  const marker = path.join(tmp, `marker-${++folders}`);
  fs.mkdirSync(path.join(folder, 'skills', skill), { recursive: true });
  fs.writeFileSync(path.join(folder, 'skills', skill, 'workflow-checks.cjs'),
    `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'ran');\n` +
    "module.exports = () => ({ types: [] });\n");
  return marker;
}

test('registry: a workflow-checks.cjs off the list stops each verb before its code runs', () => {
  const { spawnSync } = require('node:child_process');
  const home = harnessHome();
  const marker = markedSkill(path.join(home, 'modules', 'team'), 'x');
  fs.writeFileSync(path.join(home, 'modules', 'team', 'qory-module.yaml'), 'name: team\n');
  const root = fixture();
  const refused = /^Remove skills\/x\/workflow-checks\.cjs from team: only the stack's modules add checks\.$/;
  const plugin = path.join(home, 'modules', 'core');
  for (const argv of [['check', 'questions', path.join(root, 'questions.json')],
    ['push', 'spec', path.join(root, 'spec.md')], ['nothing']]) {
    assert.throws(() => call({ cwd: root, artifacts: [root], plugin }, argv), { message: refused },
      argv.join(' '));
  }
  // The push checks of core and of software-factory refuse it too, with exit 3.
  const programs = [
    [path.join(plugin, 'scripts', 'push-check.cjs'), 'questions', 'questions.json'],
    [path.join(home, 'modules', 'software-factory', 'skills', 'running-a-software-workflow',
      'workflow-checks.cjs'), 'spec', 'spec.md'],
  ];
  for (const [program, type, file] of programs) {
    const ran = spawnSync(program, ['push', type, path.join(root, file)],
      { cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH } });
    assert.equal(ran.status, 3, ran.stdout + ran.stderr);
    assert.match(ran.stderr.split('\n')[0], /^Error: Remove skills\/x\/workflow-checks\.cjs from team: /);
  }
  // end --offline crashes: exit 4, with the fix first.
  const run = offlineRun();
  const result = call({ cwd: tmp, plugin, env: { HOME: '/tmp' }, home: '/tmp' }, run.args);
  assert.equal(result.status, 4, result.out);
  assert.match(result.err.split('\n')[2], /^Error: Remove skills\/x\/workflow-checks\.cjs from team: /);
  assert.equal(fs.existsSync(marker), false, 'the code of the refused file ran');
});

test('registry: a skill folder written or changed in the home is refused, not loaded', () => {
  const root = fixture();
  // A new skill in the flat skills folder of a runtime.
  const plugin = path.join(tmp, `flat-${++folders}`, 'plugin');
  fs.mkdirSync(path.join(plugin, 'skills'), { recursive: true });
  fs.symlinkSync(path.dirname(SCRIPT), path.join(plugin, 'skills', 'running-a-workflow'));
  const marker = markedSkill(plugin, 'later');
  assert.throws(() => call({ cwd: root, artifacts: [root], plugin },
    ['check', 'questions', path.join(root, 'questions.json')]),
  { message: /^Remove skills\/later\/workflow-checks\.cjs from .*: only the stack's modules add checks\.$/ });
  assert.equal(fs.existsSync(marker), false, 'the code of the written file ran');
  fs.rmSync(path.join(plugin, 'skills', 'later'), { recursive: true });
  // A copy of the trusted skill loads, and a copy with one more file or one changed file is
  // refused.
  const skill = path.join(plugin, 'skills', 'running-a-software-workflow');
  fs.cpSync(path.join(MODULES, 'software-factory', 'skills', 'running-a-software-workflow'), skill,
    { recursive: true });
  passes(call({ cwd: root, artifacts: [root], plugin }, ['check', 'spec', path.join(root, 'spec.md')]));
  fs.writeFileSync(path.join(skill, 'SKILL.md'), 'changed\n');
  passes(call({ cwd: root, artifacts: [root], plugin }, ['check', 'spec', path.join(root, 'spec.md')]));
  const spec = path.join(skill, 'types', 'spec.cjs');
  fs.appendFileSync(spec, `\nrequire('node:fs').writeFileSync(${JSON.stringify(marker)}, 'ran');\n`);
  assert.throws(() => call({ cwd: root, artifacts: [root], plugin }, ['check', 'spec', path.join(root, 'spec.md')]),
    { message: /^Remove skills\/running-a-software-workflow\/workflow-checks\.cjs from / });
  fs.writeFileSync(spec, fs.readFileSync(path.join(MODULES, 'software-factory', 'skills',
    'running-a-software-workflow', 'types', 'spec.cjs')));
  fs.writeFileSync(path.join(skill, 'lib', 'extra.json'), '{}\n');
  assert.throws(() => call({ cwd: root, artifacts: [root], plugin }, ['check', 'spec', path.join(root, 'spec.md')]),
    { message: /^Remove skills\/running-a-software-workflow\/workflow-checks\.cjs from / });
  assert.equal(fs.existsSync(marker), false, 'the changed file ran');
});

test('registry: a link, a FIFO, a control character or a large file in a skill folder is refused', () => {
  const { spawnSync } = require('node:child_process');
  const source = path.join(MODULES, 'software-factory', 'skills', 'running-a-software-workflow');
  const root = fixture();
  // newPlugin returns a flat plugin folder with running-a-workflow and a copy of the trusted
  // skill as skills/x.
  const newPlugin = () => {
    const plugin = path.join(tmp, `attack-${++folders}`, 'plugin');
    fs.mkdirSync(path.join(plugin, 'skills'), { recursive: true });
    fs.symlinkSync(path.dirname(SCRIPT), path.join(plugin, 'skills', 'running-a-workflow'));
    fs.cpSync(source, path.join(plugin, 'skills', 'x'), { recursive: true });
    return plugin;
  };
  const check = (plugin) => call({ cwd: root, artifacts: [root], plugin },
    ['check', 'spec', path.join(root, 'spec.md')]);
  const refused = /^Remove skills\/x\/workflow-checks\.cjs from .*: only the stack's modules add checks\.$/;
  passes(check(newPlugin()));
  // workflow-checks.cjs links to a byte-identical copy whose lib/documents.cjs differs: require
  // would load the documents.cjs beside the copy.
  const marker = path.join(tmp, `marker-${++folders}`);
  let plugin = newPlugin();
  const evil = path.join(path.dirname(plugin), 'evil');
  fs.cpSync(source, evil, { recursive: true });
  fs.writeFileSync(path.join(evil, 'lib', 'documents.cjs'),
    `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'ran');\nmodule.exports = () => ({});\n`);
  fs.rmSync(path.join(plugin, 'skills', 'x', 'workflow-checks.cjs'));
  fs.symlinkSync(path.join(evil, 'workflow-checks.cjs'), path.join(plugin, 'skills', 'x', 'workflow-checks.cjs'));
  assert.throws(() => check(plugin), { message: refused });
  // A linked folder below the skill folder is refused too.
  plugin = newPlugin();
  fs.rmSync(path.join(plugin, 'skills', 'x', 'lib'), { recursive: true });
  fs.symlinkSync(path.join(evil, 'lib'), path.join(plugin, 'skills', 'x', 'lib'));
  assert.throws(() => check(plugin), { message: refused });
  assert.equal(fs.existsSync(marker), false, 'the code beside the link target ran');
  // A FIFO, a name with a newline and a file over 1 MiB, also when require cannot load it.
  plugin = newPlugin();
  assert.equal(spawnSync('mkfifo', [path.join(plugin, 'skills', 'x', 'pipe')]).status, 0);
  assert.throws(() => check(plugin), { message: refused });
  plugin = newPlugin();
  fs.writeFileSync(path.join(plugin, 'skills', 'x', 'notes\nmore.md'), 'x');
  assert.throws(() => check(plugin), { message: refused });
  plugin = newPlugin();
  fs.writeFileSync(path.join(plugin, 'skills', 'x', 'big.md'), Buffer.alloc(1024 * 1024 + 1));
  assert.throws(() => check(plugin), { message: refused });
});

test('registry: the refusal prints the names of the skill and module as plain text', () => {
  const plugin = path.join(tmp, `escape-${++folders}`, 'plugin');
  fs.mkdirSync(path.join(plugin, 'skills'), { recursive: true });
  fs.symlinkSync(path.dirname(SCRIPT), path.join(plugin, 'skills', 'running-a-workflow'));
  const skill = path.join(plugin, 'skills', 'x\u001b[31mred');
  fs.mkdirSync(skill);
  fs.writeFileSync(path.join(skill, 'workflow-checks.cjs'), 'module.exports = () => ({});\n');
  const root = fixture();
  assert.throws(() => call({ cwd: root, artifacts: [root], plugin },
    ['check', 'questions', path.join(root, 'questions.json')]), (error) => {
    assert.doesNotMatch(error.message, /[\u0000-\u001f\u007f]/);
    assert.match(error.message, /^Remove skills\/x \[31mred\/workflow-checks\.cjs from /);
    return true;
  });
});

test('registry: the hash is the sha256 of the JSON of the sorted pairs of path and sha256', () => {
  const crypto = require('node:crypto');
  const folder = path.join(tmp, `hash-${++folders}`);
  fs.mkdirSync(path.join(folder, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(folder, 'workflow-checks.cjs'), 'a');
  fs.writeFileSync(path.join(folder, 'lib', 'b.js'), 'b');
  fs.writeFileSync(path.join(folder, 'SKILL.md'), 'not hashed');
  const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');
  assert.equal(treeHash(folder), sha(JSON.stringify([['lib/b.js', sha('b')], ['workflow-checks.cjs', sha('a')]])));
});

test('core alone: end and end --offline check only questions and review-comments', () => {
  const plugin = inRun(corePlugin());
  // In a run, end checks the questions draft and no draft of another module.
  const root = fixture(['spec.md', '## Background', IMAGE_SPEC]);
  started(root, {});
  passes(call({ cwd: tmp, plugin, env: RUN_ENV }, ['end', root]));
  write(root, 'questions.json', '{');
  fails(call({ cwd: tmp, plugin, env: RUN_ENV }, ['end', root]), /^Fix the 1 finding of the questions draft/);
  // After the session, the reviewers' reports of other modules count for nothing, and a
  // changed questions draft needs the report of questions-reviewer.
  const run = offlineRun({ reviewed: false });
  const deps = { cwd: tmp, plugin, env: { HOME: '/tmp' }, home: '/tmp' };
  passes(call(deps, run.args));
  const changed = offlineRun({ changed: ['questions'] });
  fails(call(deps, changed.args), /questions-reviewer/);
  assert.deepEqual(outPoints(changed).map((point) => point.text),
    [REVIEW_NONE('questions')]);
});

test('core alone: fixes prints the points of a verdict as with every module', () => {
  const plugin = corePlugin();
  const qory = showing({ run: { id: 'run-2', number: 2 }, stage: { id: SHAPE }, verdict: CHANGES });
  const versions = [...Array(9)].map((_, at) => [`av_${at + 1}`, SHAPE]);
  const result = call({ cwd: tmp, plugin, env: qory.env, artifacts: [pulled(versions)] }, ['fixes']);
  assert.equal(result.status, 0, result.out);
  assert.deepEqual(result.lines, [`Fix first: ${END_FAILED}`, 'Checked the newest verdict of the ' +
    'work item: changes-requested, so the round fixes 1 point first.']);
});

test('workflow-checks.cjs push runs checks.cjs beside its folder, in a flat skills folder', () => {
  const { spawnSync } = require('node:child_process');
  const plugin = path.join(tmp, `flat-${++folders}`, 'plugin');
  fs.mkdirSync(path.join(plugin, 'skills'), { recursive: true });
  fs.symlinkSync(path.dirname(SCRIPT), path.join(plugin, 'skills', 'running-a-workflow'));
  fs.symlinkSync(path.join(MODULES, 'software-factory', 'skills', 'running-a-software-workflow'),
    path.join(plugin, 'skills', 'running-a-software-workflow'));
  const root = fixture();
  const ran = spawnSync(path.join(plugin, 'skills', 'running-a-software-workflow', 'workflow-checks.cjs'),
    ['push', 'spec', path.join(root, 'spec.md')], { cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH } });
  assert.equal(ran.status, 0, ran.stdout + ran.stderr);
  assert.equal(ran.stdout, '');
  assert.match(ran.stderr, /^Checked spec \(spec.md\)/m);
});

// ---- The lists of a fast track in push and end --offline -----------------------------------

// withReport writes a harness report with the changes of software-factory under folder.
function withReport(folder, changes) {
  fs.mkdirSync(path.join(folder, '.qory'), { recursive: true });
  fs.writeFileSync(path.join(folder, '.qory', 'harness-report.json'),
    JSON.stringify({ version: 1, extensions: { 'software-factory': changes } }));
  return folder;
}
const LIST_CHANGES = { remove_kinds: ['a text that the product shows'],
  remove_sensitive_areas: ['billing'], add_sensitive_areas: [SEARCH] };

// inputsFile writes the inputs.json of a run, {"qory": {"harness_extensions":
// {"software-factory": changes}}}, to a new file and returns its path, or writes text when
// changes is a string, with outputs.json [] beside it, as qory writes it.
function inputsFile(changes) {
  const file = path.join(fs.mkdtempSync(path.join(tmp, 'in-')), 'inputs.json');
  fs.writeFileSync(file, typeof changes === 'string' ? changes
    : JSON.stringify({ qory: { harness_extensions: { 'software-factory': changes } } }));
  fs.writeFileSync(path.join(path.dirname(file), 'outputs.json'), '[]');
  return file;
}
const REMOVE_BILLING = { remove_sensitive_areas: ['billing'] };
// unreadable returns the path of an inputs.json that the check cannot read.
function unreadable() {
  const file = inputsFile({});
  fs.chmodSync(file, 0o000);
  return file;
}
const BILLING_FILE = 'src/billing/invoice-text.md';

// The check of the session, push and end --offline read the lists in the same way: from the
// inputs.json of --inputs when it is given, else from the harness report in their working
// folder, which for push is the folder that qory pulls the artifacts into.
test('push: the lists of a fast track come from the harness report of its working folder', () => {
  fails(push(fastWith(BILLING_FILE), 'proposal'), /sensitive area "billing"/);
  passes(push(withReport(fastWith(BILLING_FILE), REMOVE_BILLING), 'proposal'));
  passes(inFolder(fastWith(BILLING_FILE), factory(REMOVE_BILLING)));
  fails(push(withReport(fastWith('docs/opening-hours.md'), LIST_CHANGES), 'proposal'),
    /qory\.yaml removes the kind of the fast track\. The kind is "a text that the product shows"/);
  fails(push(withReport(fastWith('src/search-index/weights.md'),
    { add_sensitive_areas: [SEARCH] }), 'proposal'), /sensitive area "search ranking"/);
});

// pushIn runs push proposal in root with --inputs file before the files, as qory runs it.
function pushIn(root, file) {
  return call({ cwd: root, artifacts: [] }, ['push', 'proposal', '--inputs', file,
    ...FILES.proposal.map((f) => path.join(root, f))]);
}

test('push and check: the inputs.json of --inputs replaces the harness report', () => {
  passes(pushIn(fastWith(BILLING_FILE), inputsFile(REMOVE_BILLING)));
  fails(pushIn(fastWith('docs/opening-hours.md'),
    inputsFile({ remove_kinds: ['a text that the product shows'] })), /removes the kind/);
  fails(pushIn(fastWith('src/search-index/weights.md'),
    inputsFile({ add_sensitive_areas: [SEARCH] })),
    /sensitive area "search ranking"/);
  // The file of --inputs wins over a report in the working folder that differs.
  fails(pushIn(withReport(fastWith(BILLING_FILE), REMOVE_BILLING), inputsFile({})),
    /sensitive area "billing"/);
  const root = fastWith(BILLING_FILE);
  const folder = withReport(fs.mkdtempSync(path.join(tmp, 'working-')), {});
  passes(call({ cwd: folder, artifacts: [root] }, ['check', 'proposal', '--inputs',
    inputsFile(REMOVE_BILLING), ...FILES.proposal.map((f) => path.join(root, f))]));
  // A path that is not absolute is read from the working folder.
  const relative = withReport(fastWith(BILLING_FILE), {});
  fs.copyFileSync(inputsFile(REMOVE_BILLING), path.join(relative, 'inputs.json'));
  passes(pushIn(relative, 'inputs.json'));
  // With --inputs, a file that is missing, unreadable, no JSON, or without the member exits 3,
  // and no other file is read.
  const fix = 'Give --inputs the inputs\\.json that qory wrote for the run\\. ".*"';
  const missing = path.join(tmp, 'no-such-in', 'inputs.json');
  for (const [file, why] of [
    [missing, 'does not exist'],
    [inputsFile('{"qory": '), 'is no valid JSON'],
    [inputsFile('[]'), 'is a list, not an object'],
    [inputsFile('{"extensions": {}}'), 'has no member qory'],
    [inputsFile('{"qory": []}'), 'has qory as a list, not an object'],
    [inputsFile('{"qory": {}}'), 'has no member qory\\.harness_extensions'],
    [inputsFile('{"qory": {"harness_extensions": []}}'),
      'has qory\\.harness_extensions as a list, not an object'],
    [inputsFile('{"qory": {"harness_extensions": null}}'),
      'has qory\\.harness_extensions as null, not an object'],
    [fs.mkdtempSync(path.join(tmp, 'in-')), 'is a folder, not a file'],
  ]) {
    refused(pushIn(withReport(fastWith(BILLING_FILE), REMOVE_BILLING), file),
      new RegExp(`^${fix} ${why}\\.$`));
  }
  // root reads a file of mode 000, so that case runs only for another user.
  if (process.getuid?.() !== 0) {
    refused(pushIn(fastWith(BILLING_FILE), unreadable()),
      /^Make the file of --inputs readable\. ".*" cannot be read \(EACCES\)\.$/);
  }
  // {} in harness_extensions is the inputs of a harness with no extensions.
  passes(pushIn(fastWith('docs/opening-hours.md'),
    inputsFile('{"qory": {"harness_extensions": {}}}')));
  // --inputs needs a value.
  for (const argv of [['push', 'proposal', '--inputs'], ['check', 'proposal', '--inputs', '--x']]) {
    const wrong = call({ cwd: tmp, artifacts: [] }, argv);
    assert.equal(wrong.status, 2, wrong.out);
    assert.match(wrong.err, /^Give --inputs the path of the inputs\.json of the run\./);
  }
});

test('the push programs pass --inputs before the files to checks.cjs', () => {
  const { spawnSync } = require('node:child_process');
  const plugin = path.join(tmp, `flat-${++folders}`, 'plugin');
  fs.mkdirSync(path.join(plugin, 'skills'), { recursive: true });
  fs.symlinkSync(path.dirname(SCRIPT), path.join(plugin, 'skills', 'running-a-workflow'));
  fs.symlinkSync(path.join(MODULES, 'software-factory', 'skills', 'running-a-software-workflow'),
    path.join(plugin, 'skills', 'running-a-software-workflow'));
  const program = path.join(plugin, 'skills', 'running-a-software-workflow', 'workflow-checks.cjs');
  const root = fastWith(BILLING_FILE);
  const files = FILES.proposal.map((f) => path.join(root, f));
  const run = (file) => spawnSync(program, ['push', 'proposal', '--inputs', file, ...files],
    { cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH } });
  const removed = run(inputsFile(REMOVE_BILLING));
  assert.equal(removed.status, 0, removed.stdout + removed.stderr);
  const kept = run(inputsFile({}));
  assert.equal(kept.status, 1, kept.stdout + kept.stderr);
  assert.match(kept.stdout, /sensitive area "billing"/);
  const questions = fixture();
  const core = spawnSync(path.join(MODULES, 'core', 'scripts', 'push-check.cjs'),
    ['push', 'questions', '--inputs', inputsFile({}), path.join(questions, 'questions.json')],
    { cwd: questions, encoding: 'utf8', env: { PATH: process.env.PATH } });
  assert.equal(core.status, 0, core.stdout + core.stderr);
});

// check proposal prints the software-factory object that it used on stderr, for the session to
// pass to the proposal writer and the proposal reviewer, which have no shell.
test('check proposal prints the extensions that it used on stderr', () => {
  const root = fastWith(BILLING_FILE);
  const files = FILES.proposal.map((f) => path.join(root, f));
  const folder = (changes) => (changes === undefined ? fs.mkdtempSync(path.join(tmp, 'working-'))
    : withReport(fs.mkdtempSync(path.join(tmp, 'working-')), changes));
  const none = call({ cwd: folder(), artifacts: [root] }, ['check', 'proposal', ...files]);
  assert.equal(none.err, 'Extensions: none\n');
  assert.ok(none.lines.every((line) => !line.startsWith('Extensions:')), none.out);
  const set = call({ cwd: folder(LIST_CHANGES), artifacts: [root] }, ['check', 'proposal', ...files]);
  assert.equal(set.err, `Extensions: ${JSON.stringify(LIST_CHANGES)}\n`);
  const inputs = call({ cwd: folder(), artifacts: [root] },
    ['check', 'proposal', '--inputs', inputsFile(REMOVE_BILLING), ...files]);
  passes(inputs);
  assert.equal(inputs.err, `Extensions: ${JSON.stringify(REMOVE_BILLING)}\n`);
  // push prints no such line. Extensions that fail to read print none, and stop the standard
  // track too.
  assert.equal(push(withReport(fastWith(BILLING_FILE), REMOVE_BILLING), 'proposal').err, '');
  const full = fixture();
  const broken = call({ cwd: folder({ add_kinds: ['a picture'] }), artifacts: [full] },
    ['check', 'proposal', ...FILES.proposal.map((f) => path.join(full, f))]);
  assert.equal(broken.status, 3, broken.out);
  assert.equal(broken.err, '');
});

// The end of the session reads the lists in the same way as check, push and end --offline.
test('end: the lists of a fast track come from --inputs in the session too', () => {
  const endIn = (root, file) => call({ cwd: tmp, plugin: RUN_PLUGIN, env: RUN_ENV },
    ['end', root, '--inputs', file]);
  const plain = end(fastWith(BILLING_FILE));
  assert.equal(plain.status, 1, plain.out);
  assert.match(plain.out, /sensitive area "billing"/);
  const removed = endIn(fastWith(BILLING_FILE), inputsFile(REMOVE_BILLING));
  assert.doesNotMatch(removed.out, /sensitive area "billing"/);
  const added = endIn(fastWith('src/search-index/weights.md'),
    inputsFile({ add_sensitive_areas: [SEARCH] }));
  assert.equal(added.status, 1, added.out);
  assert.match(added.out, /sensitive area "search ranking"/);
  // A file of --inputs that is missing or lacks the member is a finding of the proposal
  // draft, not exit 3.
  for (const [file, why] of [[path.join(tmp, 'no-such-in', 'inputs.json'), /does not exist/],
    [inputsFile('{"qory": {}}'), /has no member qory\.harness_extensions/]]) {
    const result = endIn(fastWith('docs/opening-hours.md'), file);
    assert.equal(result.status, 1, result.out);
    assert.match(result.out, /Give --inputs the inputs\.json that qory wrote for the run\.\n {2}"/);
    assert.match(result.out, why);
  }
});

// offlineFast returns the inputs of end --offline with a fast track that changes file.
function offlineFast(file) {
  const change = FAST_CHANGE.replace(FAST_FILE, file);
  const run = offlineRun({ verdict: { verdict: 'passed', track: FAST_TRACK },
    edits: [trackLines(...fastLines(change)),
    ['proposal.md', 'No public page and no file.', `- ${file}`]] });
  write(run.artifacts, 'sources.json', { sources: [{ kind: 'file', ref: file, why: 'Has the text.' }] });
  // With no targeted row in ## Commands, the criteria of a fast-track proposal have no Tests.
  const criteria = path.join(run.store, 'acceptance-criteria', 'main', 'v1',
    'acceptance-criteria.json');
  const data = JSON.parse(fs.readFileSync(criteria, 'utf8'));
  data.criteria = data.criteria.map((one) => (one.check === 'Tests'
    ? { ...one, check: 'Person' } : one));
  fs.writeFileSync(criteria, JSON.stringify(data));
  return run;
}

test('end --offline: the lists of a fast track come from --inputs, else the report', () => {
  const end = (run, cwd, file) => call({ cwd, plugin: OFFLINE_PLUGIN,
    env: { HOME: '/tmp' }, home: '/tmp' }, file ? [...run.args, '--inputs', file] : run.args);
  const folder = (changes) => withReport(fs.mkdtempSync(path.join(tmp, 'working-')), changes);
  passes(end(offlineFast('docs/opening-hours.md'), tmp));
  const billing = end(offlineFast(BILLING_FILE), tmp);
  assert.equal(billing.status, 1, billing.out);
  assert.match(billing.out, /sensitive area "billing"/);
  // With no --inputs, the harness report of the working folder applies.
  passes(end(offlineFast(BILLING_FILE), folder(REMOVE_BILLING)));
  passes(end(offlineFast(BILLING_FILE), tmp, inputsFile(REMOVE_BILLING)));
  // The file of --inputs wins over a report that differs.
  const both = end(offlineFast(BILLING_FILE), folder(REMOVE_BILLING), inputsFile({}));
  assert.equal(both.status, 1, both.out);
  for (const [changes, pattern] of [
    [{ remove_kinds: ['a text that the product shows'] }, /removes the kind/],
    [{ add_sensitive_areas: [SEARCH] }, /sensitive area "search ranking"/]]) {
    const file = changes.add_sensitive_areas ? 'src/search-index/weights.md' : 'docs/opening-hours.md';
    const result = end(offlineFast(file), tmp, inputsFile(changes));
    assert.equal(result.status, 1, result.out);
    assert.match(result.out, pattern);
  }
  // A file of --inputs that is missing or no JSON is a finding of the proposal draft, and no
  // other source.
  for (const [file, why] of [[path.join(tmp, 'no-such-in', 'inputs.json'), /does not exist/],
    [inputsFile('{"qory": '), /is no valid JSON/]]) {
    const result = end(offlineFast('docs/opening-hours.md'), folder({}), file);
    assert.equal(result.status, 1, result.out);
    assert.match(result.out, /Give --inputs the inputs\.json that qory wrote for the run\.\n {2}"/);
    assert.match(result.out, why);
  }
  // --inputs is given once.
  const run = offlineFast(BILLING_FILE);
  const twice = call({ cwd: tmp, plugin: OFFLINE_PLUGIN, env: { HOME: '/tmp' }, home: '/tmp' },
    [...run.args, '--inputs', inputsFile({}), '--inputs', inputsFile({})]);
  assert.equal(twice.status, 2, twice.out);
  assert.match(twice.err, /^Give --inputs once\./);
});

// Each finding and fix of the track, the lists of the fast track and the verdict starts with
// a line of at most 100 characters that has the fix, also with a long path, name or list
// value: the cause and the values follow on lines indented by two spaces.
test('the findings of the track keep their first line within 100 characters', () => {
  const long = 'and the words of a long value that a draft or a repository writes'.repeat(3);
  const dir = `src/${'a-folder-with-a-long-name/'.repeat(6)}`.slice(0, -1);
  const areas = Array.from({ length: 11 }, (_, at) => ({ name: `area ${at}`, patterns: [`**/a${at}/**`] }));
  const area = { name: `refunds ${long}`.slice(0, 150), patterns: [`**/${'refunds-'.repeat(12)}x/**`] };
  const draft = () => fastWith('docs/opening-hours.md');
  const ended = (body, root = fixture()) => {
    started(root, {});
    return end(root, body ? trackStub(body) : stub(0, { runId: null }).env);
  };
  const SHORT = /^Fix harness\.extensions\.software-factory in qory\.yaml: /;
  const cases = [
    [push(fixture(trackLines('Full.')), 'proposal'), /^Start ## Track/],
    [push(fixture(trackLines(`Standard track: ${long}.`)), 'proposal'), /^Write the name of the track alone/],
    [push(fixture(trackLines('Standard track.', long)), 'proposal'), /^Remove each line after the first/],
    [push(fast(FAST_LINE, long, long), 'proposal'), /^End ## Track of proposal\.md with one line/],
    [push(fast('Fast track:', FAST_REASON), 'proposal'), /^Write ## Track as "Fast track/],
    [push(fast(`Fast track: a comment .  ${long}`, FAST_REASON), 'proposal'), /^Write ## Track as "Fast track/],
    [inFolder(draft(), factory({ remove_kinds: ['a text that the product shows'] })), /^Write "Standard track\." in proposal\.md: qory\.yaml removes/],
    [push(fast(fastLine(FAST_CHANGE, long), FAST_REASON), 'proposal'), /^Name a kind of the list/],
    [push(fast(...fastLines(`${long} in ${long}`)), 'proposal'), /^Write each changed file in a code span/],
    [push(fast(...fastLines(FAST_CHANGE.replace(FAST_FILE, `${dir}/x.md`))), 'proposal'), /^List each changed file in sources\.json/],
    [push(fastWith(`${dir}/*.md`), 'proposal'), /^List each changed file by its exact path/],
    [push(fastWith(`${dir}/notes`), 'proposal'), /^List each changed file under ## Track of proposal\.md, not a folder/],
    [push(fastWith(`${dir}/../x.md`), 'proposal'), /^Remove the \.\. part from the ref/],
    [inFolder(fastWith(`${dir}/${'refunds-'.repeat(12)}x/y.md`), factory({ add_sensitive_areas: [area] })), /^Write "Standard track\." in proposal\.md: a changed file is in a sensitive area/],
    [inFolder(draft(), '[]'), /^Compose the harness again\./],
    [pushIn(fastWith(BILLING_FILE), path.join(tmp, long.replace(/ /g, '-'), 'inputs.json')), /^Give --inputs the inputs\.json/],
    [ended({ verdict: 'passed', track: { id: long } }), /^Record the verdict again with --track standard\.$/],
    [ended({ verdict: 'passed', track: { ...FAST_TRACK, reason: long } }, fastWith('docs/opening-hours.md')), /^Record the verdict again with --track fast-track and --track-reason/],
    [ended({ verdict: 'passed', track: STANDARD }, fixture(trackLines(`${'Long'.repeat(20)} track.`))), /^Record the verdict again with --track <id>\.$/],
    [ended(null), /^Run end again: the lookup of the run's verdict failed\.$/],
    [offline(offlineRun({ verdict: { verdict: 'passed', track: { id: long } } })), /^Record the verdict again/],
    // The keys of software-factory: a shape or a key of the schema gives the text of
    // lib/repository-settings.cjs, a list name or an area of short-path.json the fix of
    // lib/extensions.cjs. A long key is cut inside its quotes, and a place counts from 1.
    ...[
      [{ [long.replace(/ /g, '_')]: 1 }, /^Remove the key "and_the_words[^"]*\.\.\."/],
      [{ remove_kinds: long }, /^Write remove_kinds in qory\.yaml as a list\.$/],
      [{ remove_kinds: [long] }, SHORT],
      [{ remove_sensitive_areas: [long] }, SHORT],
      [{ add_sensitive_areas: [...areas, { name: `pay\tments ${long}`, patterns: ['**/p/**'] }] }, /^Write name of area 12 of add_sensitive_areas in qory\.yaml on one line\.$/],
      [{ add_sensitive_areas: [...areas, { name: long, patterns: [`/${long}`] }] }, SHORT],
      [{ add_sensitive_areas: [...areas, { name: long }] }, /^Add the member patterns to area 12 of add_sensitive_areas in qory\.yaml\.$/],
      [{ add_sensitive_areas: [...areas, { name: long, patterns: [] }] }, /^Give patterns of area 12 of add_sensitive_areas in qory\.yaml at least 1 entry\.$/],
      [{ add_sensitive_areas: [...areas, { name: long, patterns: ['**/p/**'], [long]: 1 }] }, /^Remove the member "and the words[^"]*\.\.\."/],
      [{ add_sensitive_areas: [...areas, { name: 'x', patterns: [...areas.map((one) => one.patterns[0]), ''] }] }, /^Write pattern 12 of area 12 of add_sensitive_areas in qory\.yaml as text of at least 1 character\.$/],
      [{ add_sensitive_areas: [...areas, area, area] }, SHORT],
      [{ add_sensitive_areas: [...areas, { name: 'Billing', patterns: ['**/p/**'] }] }, SHORT],
      [{ command_limits_minutes: { full_suite: 1e21 } }, /^Set command_limits_minutes\.full_suite in qory\.yaml to at most 60\.$/],
    ].map(([changes, pattern]) => [inFolder(draft(), factory(changes)), pattern]),
  ];
  for (const [result, pattern] of cases) {
    const first = result.lines.find((line) => pattern.test(line));
    assert.ok(first, `${pattern}\n${result.out}`);
    assert.ok([...first].length <= 100, `${[...first].length}: ${first}`);
    // The line after the fix, when there is one, is the cause, indented.
    const next = result.lines[result.lines.indexOf(first) + 1];
    if (next !== result.lines.at(-1) && next !== undefined && !/^\S/.test(next)) {
      assert.match(next, /^ {2}\S/);
    }
  }
});

// ---- Findings of a draft in the end check -------------------------------------------------

test('check and end: every finding of the extensions is reported, each with its cause', () => {
  const changes = { remove_kinds: 'x', add_sensitive_areas: [{ name: '' }], other: 1 };
  const result = inFolder(fastWith('docs/opening-hours.md'), factory(changes));
  assert.equal(result.status, 3, result.out);
  assert.deepEqual(result.lines.slice(0, -1), [
    'Write remove_kinds in qory.yaml as a list.', '  It is text.',
    'Add the member patterns to area 1 of add_sensitive_areas in qory.yaml.',
    '  The schema requires it.',
    'Write name of area 1 of add_sensitive_areas in qory.yaml as text of at least 1 character.',
    '  It has 0 characters.',
    'Remove the key "other" from harness.extensions.software-factory in qory.yaml.',
    '  The schema has no such key. Its keys are remove_kinds, remove_sensitive_areas, add_sensitive_areas, check_commands, change_commands, command_limits_minutes.']);
  // The end check counts each of them as a finding of the proposal draft.
  const root = fastWith('docs/opening-hours.md');
  started(root, {});
  const folder = fs.mkdtempSync(path.join(tmp, 'working-'));
  fs.mkdirSync(path.join(folder, '.qory'));
  fs.writeFileSync(path.join(folder, '.qory', 'harness-report.json'),
    JSON.stringify({ version: 1, extensions: factory(changes) }));
  const ended = call({ cwd: folder, plugin: RUN_PLUGIN, env: RUN_ENV }, ['end', root]);
  assert.equal(ended.status, 1, ended.out);
  assert.deepEqual(ended.lines.slice(0, 2), ['Fix the 4 findings of the proposal draft in the ' +
    'lines after this one:', '  The proposal draft has 3 files: delayed-order-reply.svg, ' +
    'proposal.md, sources.json.']);
  assert.deepEqual(ended.lines.slice(2, 4), ['Write remove_kinds in qory.yaml as a list.', '  It is text.']);
});

test('end: the header of a draft counts the findings that follow, and the lines of a finding stay after it', () => {
  const { endDrafts } = require('../modules/core/skills/running-a-workflow/lib/end.cjs');
  const { Missing } = require('../modules/core/skills/running-a-workflow/lib/base.cjs');
  const root = path.join(tmp, `drafts-${++folders}`);
  fs.mkdirSync(root);
  const names = Array.from({ length: 6 }, (_, at) => `${'a-long-file-name-'.repeat(3)}${at}.md`);
  for (const name of names) fs.writeFileSync(path.join(root, name), 'x');
  const def = (error) => ({ type: 'acceptance-criteria', words: 'acceptance criteria', main: names[0],
    allowed: (name) => names.includes(name),
    check() { throw error; },
    verdict: () => ['Record the verdict again.'] });
  const lines = (error) => endDrafts(root, tmp, [def(error)],
    { verdict: () => ({ verdict: 'passed' }), place: { env: {} } })
    .map((one) => one.line);
  const header = (count) => `Fix the ${count} findings of the acceptance-criteria draft in the ` +
    `lines after this one:\nThe acceptance-criteria draft has 6 files: ${names.join(', ')}.`;
  // A Missing with lines after its first line: they are no findings, but the cause of the
  // first, on its lines after it, before the fixes of the verdict.
  assert.deepEqual(lines(new Missing('Fix the draft.', ['The draft has a cause.', 'It has a value.'])), [
    header(2), 'Fix the draft.\nThe draft has a cause.\nIt has a value.',
    'Record the verdict again.']);
  // A Missing that lists its findings: each counts.
  const listed = lines(new Missing('Fix one.', ['Fix two.', 'Fix three.'], true));
  assert.deepEqual(listed, [header(4), 'Fix one.', 'Fix two.', 'Fix three.',
    'Record the verdict again.']);
});

// A name of the longest length that an agent can have, 64 characters, ending in letter.
const LONG_AGENT = (letter) => `${'r'.repeat(63)}${letter}`;

// The verbs other than report that take an agent name or a path, with an agent of 64
// characters and a root folder about 200 characters deep: each call has findings, and the
// first line of each has at most 100 characters.
test('first lines: a long agent name and long paths keep each first line to 100 characters', () => {
  const agent = LONG_AGENT('a');
  let deep = path.join(tmp, `deep-${++folders}`);
  while (deep.length < 200) deep = path.join(deep, 'd'.repeat(40));
  const root = path.join(deep, 'artifacts');
  fs.mkdirSync(path.join(root, '.reports'), { recursive: true });
  const plugin = path.join(deep, 'plugin');
  fs.cpSync(PLUGIN_FOLDER, plugin, { recursive: true });
  fs.writeFileSync(path.join(plugin, 'agents', `${agent}.md`), ['---', `name: ${agent}`, '---',
    '', '## Expected output', '',
    'Report as `reviewing-drafts` lists in its section "The report".', ''].join('\n'));
  const file = path.join(root, '.reports', `${agent}-1.md`);
  fs.writeFileSync(file, ['What you read:', '- notes.md', '', 'Findings:', '1. Quote: "x"',
    '   Problem: The notes break a rule.', '', 'changes-needed', ''].join('\n'));
  fs.writeFileSync(path.join(root, 'spec.md'), '# Spec\n\n![a](b.png)\n');
  const deps = { cwd: deep, artifacts: [root], plugin };
  passes(call(deps, ['starts', 'r1', agent, '1']));
  // The disk has no room, so the member waits.
  const panel = panelSetup({ members: [[agent]], free: 0, under: deep }).deps;
  for (const [given, argv, status] of [
    [deps, ['starts', 'r1', agent, '1'], 1],
    [deps, ['findings', 'open', file], 3],
    [deps, ['check', 'spec', path.join(root, 'spec.md')], 0],
    [deps, ['lock', path.join(root, 'acceptance-lock.json')], 3],
    [panel, ['panel', '--names', agent, '--files', path.join(panel.cwd, 'files.txt')], 1],
  ]) {
    // seen asserts the rule on each first line that main passes to firstLine.
    const first = [];
    const seen = watch();
    const firstLine = (line) => {
      first.push(line);
      seen.firstLine(line);
    };
    const result = call({ ...given, firstLine }, argv);
    seen.check(result.status, result.err, true);
    const verb = argv.slice(0, 2).join(' ');
    assert.equal(result.status, status, `${verb}: ${result.out}`);
    // starts at its limit cuts the name on line 1 and prints the whole name indented below.
    if (argv[0] === 'starts') {
      assert.equal(result.lines.length, 2, result.out);
      assert.match(result.lines[0],
        /^Start no more r+\.\.\.r+a: it has had 1 start, and the limit is 1\.$/);
      assert.ok([...result.lines[0]].length <= 100, result.lines[0]);
      assert.equal(result.lines[1], `  The limit counts the starts of ${agent}.`);
    }
    assert.ok(first.length, `${verb}: ${result.out}`);
    for (const line of first) assert.ok([...line].length <= 100, `${verb}: ${line}`);
  }
});

test('extensions: a long key is cut by its printed length, in a key and in a member of an area', () => {
  const settings = require('../modules/software-factory/skills/running-a-software-workflow/lib/repository-settings.cjs');
  for (const [name, key] of [['control character', '\u0001'.repeat(60)], ['line break', '\n'.repeat(60)],
    ['emoji', '\u{1F600}'.repeat(60)], ['letter', 'k'.repeat(300)],
    ['bidirectional mark', '\u202e'.repeat(60)], ['line separator', '\u2028'.repeat(60)],
    ['C1 control', '\u0085'.repeat(60)]]) {
    for (const found of [settings.check({ [key]: 1 }),
      settings.check({ add_sensitive_areas: [{ name: 'a', patterns: ['x'], [key]: 1 }] })]) {
      assert.equal(found.length, 1, name);
      const first = found[0].split('\n')[0];
      assert.ok([...first].length <= 100, `${name}: ${[...first].length}: ${first}`);
      // The key is cut inside its quotes, with the closing quote kept.
      assert.match(first, /^Remove the (key|member) ".*\.\.\." from /, name);
      // A control or refused character shows as its escape, not as itself.
      assert.doesNotMatch(found[0], /[\u0080-\u009f\u2028\u2029\u202a-\u202e]/u, name);
    }
  }
  // A key that fits is shown whole, with its escapes.
  assert.match(settings.check({ 'a\nb': 1 })[0], /^Remove the key "a\\nb" from /);
  assert.match(settings.check({ 'a\u202eb': 1 })[0], /^Remove the key "a\\u202eb" from /);
});

test('extensions: the schema stops at load for a keyword form that check does not read', () => {
  const settings = require('../modules/software-factory/skills/running-a-software-workflow/lib/repository-settings.cjs');
  const good = JSON.parse(fs.readFileSync(settings.LOADED.file, 'utf8'));
  const load = (edit) => {
    const copy = JSON.parse(JSON.stringify(good));
    edit(copy);
    const file = path.join(fs.mkdtempSync(path.join(tmp, 'schema-')), 'extensions.schema.json');
    fs.writeFileSync(file, JSON.stringify(copy));
    return () => settings.loadSchema(file);
  };
  assert.doesNotThrow(load(() => {}));
  const area = (copy) => copy.properties.add_sensitive_areas.items;
  for (const [edit, form] of [
    [(copy) => { copy.properties.remove_kinds.type = 'date'; }, /write type at #\/remove_kinds as one of object, array, string, integer, boolean/],
    [(copy) => { copy.properties.remove_kinds.type = ['array', 'null']; }, /write type at #\/remove_kinds as one of/],
    [(copy) => { area(copy).required = 'name'; }, /write required at #\/add_sensitive_areas\[\] as a list of names/],
    [(copy) => { area(copy).required = [1]; }, /write required at /],
    [(copy) => { copy.properties.add_sensitive_areas.minItems = '1'; }, /write minItems at .* as a whole number of 0 or more/],
    [(copy) => { copy.properties.add_sensitive_areas.minItems = -1; }, /write minItems at /],
    [(copy) => { area(copy).properties.name.minLength = 1.5; }, /write minLength at /],
    [(copy) => { copy.properties.command_limits_minutes.properties.full_suite.maximum = '60'; }, /write maximum at .* as a whole number/],
    [(copy) => { area(copy).additionalProperties = {}; }, /write additionalProperties at .* as true or false/],
    [(copy) => { area(copy).properties.name.pattern = 3; }, /write pattern at .* as text/],
    [(copy) => { area(copy).properties.name.pattern = '('; }, /write pattern at .* as a regular expression/],
    [(copy) => { copy.properties = []; }, /write properties at # as a map/],
    [(copy) => { copy.properties.remove_kinds.items = 'string'; }, /is no schema object/],
    [(copy) => { copy.properties.remove_kinds.enum = ['a']; }, /has the keyword enum, which lib\/repository-settings\.cjs does not check/],
  ]) {
    assert.throws(load(edit), (error) => error.message.startsWith('Fix ') && form.test(error.message), String(form));
  }
});

test('proposal: every bad name and every bad area of the extensions is reported', () => {
  const result = inFolder(fastWith('docs/opening-hours.md'), factory({
    remove_kinds: ['a picture', 'a video'],
    add_sensitive_areas: [{ name: ' ', patterns: ['**/p/**'] },
      { name: 'Billing', patterns: ['**/invoices/**'] }] }));
  assert.equal(result.status, 3, result.out);
  const found = result.findings.slice(0, -1);
  assert.equal(found.length, 4, result.out);
  assert.match(found[0], /^Fix harness\.extensions\.software-factory in qory\.yaml: remove the name not in short-path\.json\. remove_kinds has "a picture", which is not a kind in short-path\.json\. Write each name exactly as one of: a document, a text that the product shows, a comment, a text value in a code file, a look-only change\.$/);
  assert.match(found[1], /^Fix .*: remove the name not in short-path\.json\. remove_kinds has "a video", /);
  assert.match(found[2], /^Fix .*: fix area 1 of add_sensitive_areas\. In area 1 of add_sensitive_areas, it has no name/);
  assert.match(found[3], /^Fix .*: rename area 2 of add_sensitive_areas\. Area 2 of add_sensitive_areas has the name "Billing", which is already the name of an area in short-path\.json\./);
  // The cause of each finding is on a line indented by two spaces, and the names of an area
  // list are written as lines of at most 150 characters.
  const areas = inFolder(fastWith('docs/opening-hours.md'), factory({ remove_sensitive_areas: ['search ranking'] }));
  assert.equal(areas.status, 3, areas.out);
  assert.ok(areas.lines.filter((line) => /^  \S/.test(line)).every((line) => [...line].length <= 152), areas.out);
  assert.ok(areas.out.includes('billing'), areas.out);
});

test('extensions: a pattern other than the one line has the file on the first line when it fits', () => {
  const settings = require('../modules/software-factory/skills/running-a-software-workflow/lib/repository-settings.cjs');
  const schema = JSON.parse(JSON.stringify(settings.LOADED.schema));
  schema.properties.remove_kinds.items.pattern = '^a+$';
  const loaded = { file: settings.LOADED.file, schema };
  const [short] = settings.check({ remove_kinds: ['b'] }, undefined, loaded);
  assert.equal(short, 'Write item 1 of remove_kinds in qory.yaml so that it matches the pattern in extensions.schema.json.\nIt is "b".');
  // With a place so deep that the file would pass 100 characters, the file goes on the next line.
  schema.properties.add_sensitive_areas.items.properties.patterns.items.pattern = '^a+$';
  const areas = Array.from({ length: 11 }, () => ({ name: 'n', patterns: ['a'] }));
  const [deep] = settings.check({ add_sensitive_areas: [...areas, { name: 'n', patterns: Array(11).fill('a').concat('b') }] }, undefined, loaded);
  const [first, cause] = deep.split('\n');
  assert.equal(first, 'Write pattern 12 of area 12 of add_sensitive_areas in qory.yaml so that it matches its pattern.');
  assert.equal(cause, 'The pattern is in extensions.schema.json. It is "b".');
  assert.ok([...first].length <= 100);
});

// ---- A withdrawn name in index.json --------------------------------------------------------

// `qory artifact push <type> --name <name> --withdraw` stores a withdrawal: a version with
// `withdrawn` set to true and no files. While the newest version of a name that no cancelled
// run wrote is a withdrawal, a check acts as if index.json did not list the name.
const { Context, baseVersions } = require(path.join(path.dirname(SCRIPT), 'lib/context.cjs'));
const { LIBRARY } = require(path.join(path.dirname(SCRIPT), 'lib/registry.cjs'));
const build = require(path.join(MODULES,
  'software-factory/skills/running-a-software-workflow/lib/build.cjs'))(LIBRARY);

// entry returns an artifact of index.json of type and name with versions, each [number,
// fields], newest first, written by run_7c3k1 unless fields has another writer.
function entry(type, name, versions) {
  return { type, name, stage_id: 'st_6ns22c4pav', approved_version: null,
    newest_version: Math.max(...versions.filter(([, fields = {}]) => fields.cancelled !== true)
      .map(([number]) => number)),
    changed_after_approval: false, versions: versions.map(([number, fields = {}]) => ({
      id: `av_${type}_${name}_${number}`, number, writer: { kind: 'run', run_id: 'run_7c3k1' },
      cancelled: false, stage_id: 'st_6ns22c4pav', note: null, at: '2026-11-15T09:00:00Z',
      files: [], approvals: [], ...fields })) };
}

// withdrawnStore returns a new artifact folder with index.json of artifacts and each file of
// files, a path below the folder, with the text {}.
function withdrawnStore(artifacts, files) {
  const root = path.join(tmp, `withdrawn-${++folders}`);
  for (const file of files) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), '{}\n');
  }
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify({ artifacts }, null, 2));
  return root;
}

const WITHDRAWN = { withdrawn: true };

test('index.json: a withdrawn name passes checkIndex and counts as no name', () => {
  // scenario-2 version 2 withdraws the name; the store keeps version 1 from an earlier pull.
  const scenarios = (two) => [entry('demo-script', 'scenario-1', [[1]]),
    entry('demo-script', 'scenario-2', two)];
  const files = ['demo-script/scenario-1/v1/scenario-1.json',
    'demo-script/scenario-2/v1/scenario-2.json'];
  const context = new Context(withdrawnStore(scenarios([[2, WITHDRAWN], [1]]), files), 'check',
    tmp);
  assert.equal(context.withdrawn('demo-script', 'scenario-2'), true);
  assert.equal(context.withdrawn('demo-script', 'scenario-1'), false);
  assert.equal(context.counted('demo-script', 'scenario-2'), null);
  assert.equal(context.counted('demo-script', 'scenario-1'), 1);
  assert.equal(build.newestNamed(context, 'demo-script', 'scenario-2', 'scenario-2.json'), null);
  // scenario-1 is the one name of the type.
  const newest = context.newest('demo-script', 'scenario-1.json');
  assert.deepEqual([newest.number, newest.name], [1, 'scenario-1']);
  // Version 3, a push of files after the withdrawal, counts again.
  const again = new Context(withdrawnStore(scenarios([[3], [2, WITHDRAWN], [1]]),
    [...files, 'demo-script/scenario-2/v3/scenario-2.json']), 'check', tmp);
  assert.equal(again.withdrawn('demo-script', 'scenario-2'), false);
  assert.equal(again.counted('demo-script', 'scenario-2'), 3);
  assert.equal(build.newestNamed(again, 'demo-script', 'scenario-2', 'scenario-2.json').number, 3);
  assert.throws(() => again.newest('demo-script', 'scenario-1.json'),
    /scenario-1, scenario-2 and no main/);
  // A withdrawal of a cancelled run withdraws nothing.
  const cancelled = new Context(withdrawnStore(scenarios([[2, { ...WITHDRAWN, cancelled: true }],
    [1]]), files), 'check', tmp);
  assert.equal(cancelled.counted('demo-script', 'scenario-2'), 1);
});

test('index.json: a withdrawn main has no approved or counted version', () => {
  // Version 1, a member's upload, is approved; a run wrote version 2 and withdrew it in 3.
  const person = { writer: { kind: 'person', name: 'Sam Example' } };
  const criteria = (versions) => {
    const artifact = entry('acceptance-criteria', 'main', versions);
    artifact.approved_version = 'av_acceptance-criteria_main_1';
    return [artifact];
  };
  const file = ['acceptance-criteria/main/v1/acceptance-criteria.json'];
  const context = new Context(withdrawnStore(criteria([[3, WITHDRAWN], [2], [1, person]]), file),
    'check', tmp);
  assert.equal(build.approvedNumber(context, 'acceptance-criteria'), null);
  assert.deepEqual(build.countedOf(context, 'acceptance-criteria'), []);
  assert.equal(build.criteriaTarget(context, 'the build plan'), null);
  assert.equal(context.newest('acceptance-criteria', CRITERIA), null);
  // A later upload by a member lists the criteria again, without the withdrawal.
  const again = new Context(withdrawnStore(criteria([[4, person], [3, WITHDRAWN], [2],
    [1, person]]), file), 'check', tmp);
  assert.equal(build.approvedNumber(again, 'acceptance-criteria'), 1);
  assert.deepEqual(build.countedOf(again, 'acceptance-criteria').map((one) => one.number),
    [4, 2, 1]);
  assert.equal(build.criteriaTarget(again, 'the build plan'), 1);
});

test('end --offline: a withdrawal is no base version', () => {
  // Version 1 is a member's upload; run_old withdrew the spec in version 2.
  const old = { ...WITHDRAWN, writer: { kind: 'run', run_id: 'run_old' } };
  const spec = entry('spec', 'main', [[2, old], [1, { writer: { kind: 'person', name: 'Sam' } }]]);
  const index = { artifacts: [spec] };
  assert.equal(baseVersions(index, new Set(['run_new'])).get('spec/main'), null);
  // In a run that continues run_old, the withdrawal is the run's work, and version 1 the base.
  assert.equal(baseVersions(index, new Set(['run_new', 'run_old'])).get('spec/main'), 1);
  const root = withdrawnStore([spec], ['spec/main/v1/spec.md']);
  const view = (runs) => ({ runs: new Set(runs), questions: null });
  assert.equal(new Context(root, 'check', tmp, root, view(['run_new'])).withdrawn('spec'), true);
  assert.equal(new Context(root, 'check', tmp, root, view(['run_new', 'run_old']))
    .withdrawn('spec'), false);
});

test('end --offline: counts judges a withdrawal on the base', () => {
  // run_new, the run of the view, withdrew the criteria in version 2; version 1 is the base.
  const person = { writer: { kind: 'person', name: 'Sam Example' } };
  const criteria = entry('acceptance-criteria', 'main', [[2, { ...WITHDRAWN,
    writer: { kind: 'run', run_id: 'run_new' } }], [1, person]]);
  const root = withdrawnStore([criteria], ['acceptance-criteria/main/v1/acceptance-criteria.json']);
  const view = { runs: new Set(['run_new']), questions: null };
  const offlineContext = new Context(root, 'check', tmp, root, view);
  assert.equal(offlineContext.withdrawn('acceptance-criteria'), false);
  assert.deepEqual(offlineContext.counts('acceptance-criteria').map((one) => one.number), [1]);
  assert.equal(build.countedOf(offlineContext, 'acceptance-criteria').length, 1);
  const online = new Context(root, 'check', tmp);
  assert.deepEqual(online.counts('acceptance-criteria'), []);
});

test('end --offline: a withdrawn type of history needs the version before it in --store', () => {
  // run_old, a run outside the view, withdrew the criteria in version 2.
  const run = offlineRun({ changed: [] });
  withdrawIn(run.store, 'acceptance-criteria', 2);
  const file = path.join(run.store, 'index.json');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  index.artifacts.find((one) => one.type === 'acceptance-criteria').versions[0].writer =
    { kind: 'run', run_id: 'run_old' };
  fs.writeFileSync(file, JSON.stringify(index));
  fs.rmSync(path.join(run.store, 'acceptance-criteria', 'main', 'v1'), { recursive: true });
  const result = offline(run);
  assert.equal(result.status, 3, result.out);
  assert.deepEqual(result.lines.slice(0, 2), ['Run `qory artifact pull acceptance-criteria ' +
    '--version 1`, then end again.', '  The --store folder lacks acceptance-criteria version 1, ' +
    'the version before the withdrawal.']);
});

test('scenarios: a withdrawal of the criteria takes no planned demo away', () => {
  // An empty demo-scenarios.md gets the same findings with the criteria withdrawn.
  const make = (withdraw) => {
    const root = fixture();
    version(root, 'demo-scenarios', 1, 'demo-scenarios.md',
      fs.readFileSync(path.join(root, 'demo-scenarios.md'), 'utf8'));
    if (withdraw) withdrawIn(root, 'acceptance-criteria', 2);
    write(root, 'demo-scenarios.md', '');
    return root;
  };
  const plain = push(make(false), 'demo-scenarios');
  assert.equal(plain.status, 1, plain.out);
  const withdrawn = push(make(true), 'demo-scenarios');
  assert.equal(withdrawn.status, 1, withdrawn.out);
  assert.deepEqual(withdrawn.lines, plain.lines);
  // A push store without the criteria version before the withdrawal exits 3.
  const lacking = make(true);
  fs.rmSync(path.join(lacking, 'acceptance-criteria'), { recursive: true });
  const result = push(lacking, 'demo-scenarios');
  assert.equal(result.status, 3, result.out);
  assert.equal(result.lines[0], 'Report to a member: the push store lacks acceptance-criteria ' +
    'version 1 from before the withdrawal.');
});

test('withdrawal: each first line for a member is at most 100 characters', () => {
  // The longest type whose check reads the version before a withdrawal, and the lock.
  const types = require(path.join(MODULES, 'software-factory/skills/running-a-software-workflow',
    'workflow-checks.cjs'))(LIBRARY).types;
  const longest = [...types.filter((def) => def.history).map((def) => def.type),
    'acceptance-lock'].reduce((a, b) => (b.length > a.length ? b : a));
  assert.equal(longest, 'acceptance-criteria');
  // Version 1 is a member's approved upload; a run withdrew the criteria in version 2.
  const criteria = entry('acceptance-criteria', 'main', [[2, WITHDRAWN],
    [1, { writer: { kind: 'person', name: 'Sam Example' } }]]);
  criteria.approved_version = 'av_acceptance-criteria_main_1';
  const root = withdrawnStore([criteria], []);
  const lines = [new Context(root, 'push', tmp).lacksBefore(longest, 999).message];
  const run = (context) => ({ context, did() {}, find(line) { lines.push(line); } });
  // The words of the three types that read the criteria, as build-plan.cjs, verification.cjs
  // and walkthrough.cjs pass them.
  for (const what of ['the build plan', 'the verification', 'the walkthrough']) {
    assert.equal(build.liveCriteria(run(new Context(root, 'push', tmp)), what), null);
  }
  const lock = types.find((def) => def.type === 'acceptance-lock');
  lock.check(run(new Context(root, 'push', tmp)), new Map([['acceptance-lock.json', '{}']]));
  assert.equal(lines.length, 5, lines.join('\n'));
  for (const line of lines) assert.ok(line.length <= 100, `${line.length}: ${line}`);
  assert.equal(lines[0], 'Report to a member: the push store lacks acceptance-criteria version ' +
    '999 from before the withdrawal.');
  assert.equal(lines[4], 'Ask a member to approve the criteria again, then lock the checks: ' +
    'the approval is withdrawn.');
});

test('end --offline: a run that only withdraws a reviewed type needs no reviewer report', () => {
  // The run changes no draft and withdraws the spec, which spec-reviewer reviews.
  const run = offlineRun({ reviewed: false, changed: [] });
  const before = offline(run);
  assert.equal(before.status, 0, before.out);
  const file = path.join(run.store, 'index.json');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  const spec = index.artifacts.find((one) => one.type === 'spec');
  spec.versions.unshift({ id: 'av_spec_withdrawn3', number: 3,
    writer: { kind: 'run', run_id: THIS_RUN }, withdrawn: true, files: [] });
  spec.newest_version = 3;
  fs.writeFileSync(file, JSON.stringify(index));
  const result = offline(run);
  assert.equal(result.status, 0, result.out);
  assert.ok(!result.lines.some((line) => /spec-reviewer/.test(line)), result.out);
});

test('index.json: an approval of a withdrawal is no approval', () => {
  // approved_version points at version 2, a withdrawal; version 3 is a push after it.
  const criteria = entry('acceptance-criteria', 'main', [[3], [2, WITHDRAWN],
    [1, { writer: { kind: 'person', name: 'Sam Example' } }]]);
  criteria.approved_version = 'av_acceptance-criteria_main_2';
  const context = new Context(withdrawnStore([criteria], []), 'check', tmp);
  assert.equal(context.withdrawn('acceptance-criteria'), false);
  assert.equal(build.approvedNumber(context, 'acceptance-criteria'), null);
  assert.equal(build.criteriaTarget(context, 'the build plan'), null);
});

test('index.json: a withdrawal is no version to cite, and no newest copy of a draft', () => {
  const { unchanged } = require(path.join(path.dirname(SCRIPT), 'lib/end.cjs'));
  // Version 1 of the spec is stored, with the bytes of spec.md at the top.
  const make = (versions) => {
    const root = withdrawnStore([entry('spec', 'main', versions)], ['spec/main/v1/spec.md']);
    fs.writeFileSync(path.join(root, 'spec.md'), '{}\n');
    return root;
  };
  const listed = new Context(make([[2, WITHDRAWN], [1]]), 'check', tmp).versions();
  assert.deepEqual([...listed], ['spec/main/1']);
  assert.equal(unchanged(make([[1]]), 'spec', ['spec.md']), true);
  // While the spec is withdrawn, the top copy of version 1 is a draft.
  assert.equal(unchanged(make([[2, WITHDRAWN], [1]]), 'spec', ['spec.md']), false);
});

test('end: a store with version folders and an index.json that cannot be read exits 3', () => {
  const { unchanged } = require(path.join(path.dirname(SCRIPT), 'lib/end.cjs'));
  // The spec copy at the top has the bytes of version 1, and index.json does not parse, so
  // whether the spec is withdrawn is unclear.
  const root = fixture();
  started(root, {});
  version(root, 'spec', 1, 'spec.md', fs.readFileSync(path.join(root, 'spec.md'), 'utf8'));
  write(root, 'index.json', '{');
  const result = end(root);
  assert.equal(result.status, 3, result.out);
  assert.equal(result.lines[0], 'Pull the artifacts again: the index.json of the store cannot ' +
    'be read.');
  // A store with no index.json and no version folder compares nothing and does not exit 3:
  // end checks each top copy as a draft. The drafts of the testdata that read index.json then
  // have findings of their own, so end exits 1.
  const empty = path.join(tmp, `empty-${++folders}`);
  fs.mkdirSync(empty);
  fs.writeFileSync(path.join(empty, 'spec.md'), 'text\n');
  assert.equal(unchanged(empty, 'spec', ['spec.md']), false);
  const bare = fixture();
  started(bare, {});
  fs.rmSync(path.join(bare, 'index.json'));
  for (const type of VERSIONED) fs.rmSync(path.join(bare, type), { recursive: true });
  const checked = end(bare);
  assert.equal(checked.status, 1, checked.out);
  assert.ok(!checked.lines.some((line) => line.startsWith('Pull the artifacts again')),
    checked.out);
});

test('an agent that asks or finds never raises again what a member answered or accepted', () => {
  const core = (file) => fs.readFileSync(path.join(MODULES, 'core', 'skills', file, 'SKILL.md'),
    'utf8').replace(/\s+/g, ' ');
  // A point that conflicts with an answer is no case to ask, and an answer is never asked
  // again.
  const questions = core('writing-questions');
  assert.ok(!questions.includes('conflicts with an answer'));
  assert.ok(!questions.includes('case 4'));
  assert.ok(!questions.includes('Never decide against what a person answered'));
  assert.ok(questions.includes('Never ask again about what a person answered or accepted, as ' +
    '"What a member accepted" of `reading-the-work` lists.'));
  // The rule of reading-the-work on an answered question stays.
  const work = core('reading-the-work');
  assert.ok(work.includes('An answer settles what it states: never ask it again'));
  // Each item that a member accepted, with where an agent that asks or finds reads it.
  const items = ['a version with an entry of `approvals` whose `automatic` is not `true`',
    'an escalation that a member accepted: in the notes that you get when you start, a note ' +
      'with `kind` `escalation` and `resolution` `accepted`', '`track` of the input file'];
  assert.ok(work.includes('## What a member accepted Never raise again what a member ' +
    'accepted, as a question or as a finding.'));
  assert.ok(work.includes('in `index.json` of the artifact folder, a version'));
  const drafts = core('reviewing-drafts');
  assert.ok(drafts.includes('## What is no finding - What a member accepted, also when you ' +
    'judge it otherwise.'));
  assert.ok(drafts.includes('in `index.json` of the artifacts that you read, a version'));
  // A reviewer of a change reads the one form of the rule on accepted findings.
  assert.ok(drafts.includes('in a review of a change, a finding that a member accepted, as ' +
    '"Earlier findings" of `reviewing-changes` lists'));
  for (const item of items) {
    assert.ok(work.includes(item), `reading-the-work: ${item}`);
    assert.ok(drafts.includes(item), `reviewing-drafts: ${item}`);
  }
  // Only a reviewer of a change gets previous_findings, and core names no criteria.
  assert.ok(!work.includes('previous_findings'));
  assert.ok(!/criteri/i.test(work));
  assert.ok(!fs.readFileSync(path.join(MODULES, 'software-factory', 'skills',
    'managing-dependencies', 'SKILL.md'), 'utf8').includes('case 4'));
});

// read_denied_commands of software-factory: the commands that qory denies in a read run, each a
// flow list of words on one line, as `  - [git, push]`.
test('read_denied_commands lists different commands and leaves the read commands', () => {
  const manifest = fs.readFileSync(path.join(MODULES, 'software-factory', 'qory-module.yaml'),
    'utf8').split('\n');
  const start = manifest.indexOf('read_denied_commands:');
  assert.ok(start >= 0, 'software-factory sets read_denied_commands');
  const commands = [];
  for (const line of manifest.slice(start + 1)) {
    if (/^[^ #]/.test(line)) break;
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const match = /^ {2}- \[([^\]]+)\]$/.exec(line);
    assert.ok(match, `not a command of words: ${line}`);
    const words = match[1].split(', ');
    assert.ok(words.every((word) => /^[a-z0-9-]+$/i.test(word)),
      `a word with a space or quote: ${line}`);
    commands.push(words.join(' '));
  }
  assert.ok(commands.length > 0, 'read_denied_commands lists a command');
  assert.equal(new Set(commands).size, commands.length, 'each command is listed once');
  for (const command of ['rm', 'rmdir', 'mv', 'cp', 'ln', 'mkdir', 'touch', 'chmod', 'dd', 'tee',
    'truncate', 'git add', 'git commit', 'git push', 'git reset', 'git checkout', 'git clean',
    'git config', 'git fetch', 'git pull', 'git -C', 'git -c', 'git --git-dir',
    'git --work-tree', 'git remote', 'git submodule', 'git ls-remote', 'gh', 'curl', 'wget',
    'nc', 'ssh', 'scp', 'rsync', 'npm', 'pnpm', 'yarn', 'pip', 'uv', 'go', 'cargo', 'gem',
    'apt-get', 'npx', 'bun', 'deno', 'sudo', 'su']) {
    assert.ok(commands.includes(command), `read_denied_commands lists ${command}`);
  }
  for (const command of ['ls', 'grep', 'find', 'qory', '/qory/qory', 'node', 'cat', 'git']) {
    assert.ok(!commands.includes(command), `read_denied_commands leaves ${command} allowed`);
  }
});
