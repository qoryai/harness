// Tests of the workflow resolve-conflicts: what its skill makes the session do, the texts of
// its points, the line that the developer reports, its git commands on a merge with
// conflicts as qory leaves it, and the end check of its sessions and those of
// fix-failed-checks, which looks for changes in no commit at every stage.
'use strict';

const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const MODULES = path.join(__dirname, '../modules');
const CORE = path.join(MODULES, 'core/skills/running-a-workflow');
const { main } = require(path.join(CORE, 'checks.cjs'));
const { pointCheck } = require(path.join(CORE, 'types/points.cjs'));
const registry = require(path.join(CORE, 'lib/registry.cjs'));
const { watch } = require('./first-line.js');
const homes = require('./composed-home.js');

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'resolve-conflicts-test-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const oneLine = (text) => text.replace(/\s+/g, ' ').trim();
const WORKFLOW = fs.readFileSync(path.join(MODULES,
  'software-factory/skills/workflow-resolve-conflicts/SKILL.md'), 'utf8');
const FLAT = oneLine(WORKFLOW);
const CHECKS = fs.readFileSync(path.join(MODULES,
  'software-factory/skills/running-checks/SKILL.md'), 'utf8');
const SHARED = fs.readFileSync(path.join(MODULES,
  'software-factory/skills/running-a-software-workflow/SKILL.md'), 'utf8');

// section returns the text of the ## section of skill with that title, on one line.
function section(title, skill = WORKFLOW) {
  const found = skill.split(/\n(?=## )/).find((one) => one.startsWith(`## ${title}\n`));
  assert.ok(found, `no section ${title}`);
  return oneLine(found);
}

// inOrder asserts that each phrase is in text, after the phrase before it.
function inOrder(text, ...phrases) {
  let at = -1;
  for (const phrase of phrases) {
    const next = text.indexOf(phrase, at + 1);
    assert.ok(next > at, `not in order: ${phrase}`);
    at = next;
  }
}

let folders = 0;
const fresh = (name) => {
  const dir = path.join(tmp, `${name}-${++folders}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
};
const write = (dir, file, text) => {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), typeof text === 'string' ? text : JSON.stringify(text));
};
const read = (dir, file) => fs.readFileSync(path.join(dir, file), 'utf8');

const home = fresh('home');
homes.runHome(home, { workflow: { name: 'resolve-conflicts' } });
const plugin = homes.pluginAt(home, homes.linkPlugin(fresh('plugin')));
// call runs the checks script in cwd, with the artifact folder root.
function call(cwd, root, ...argv) {
  let out = '';
  let err = '';
  const first = watch();
  const status = main(argv, {
    out: { write: (chunk) => { out += chunk; } },
    err: { write: (chunk) => { err += chunk; } },
    cwd, artifacts: [root], plugin, firstLine: first.firstLine,
  });
  first.check(status, err);
  return { status, out: out + err };
}

const GIT = { PATH: process.env.PATH, HOME: fresh('git-home'), GIT_CONFIG_NOSYSTEM: '1' };
// shell runs command in dir, with no git identity, and returns its status and output.
function shell(dir, command) {
  const ran = childProcess.spawnSync('/bin/sh', ['-c', command],
    { cwd: dir, env: GIT, encoding: 'utf8' });
  return { status: ran.status, out: ran.stdout.trim(), err: ran.stderr };
}
const sh = (dir, command) => {
  const ran = shell(dir, command);
  assert.equal(ran.status, 0, command + ran.err);
  return ran.out;
};
const WHO = '-c user.name=t -c user.email=t@example.com -c commit.gpgsign=false';
const commit = (dir) => {
  sh(dir, `git add -A && git ${WHO} commit -q -m c`);
  return sh(dir, 'git rev-parse HEAD');
};

// conflicted makes dir a checkout as qory leaves it after a merge of the base with conflicts:
// in src/list.txt and src/liste-é.txt, in old.txt, which the base removed, and in gone.txt,
// which the change removed. Both sides change both.txt with no conflict, and only the change
// adds draft.txt. The base also changes base.txt and adds new.txt, with name in it,
// so that the commits of two checkouts differ. ignore is the .gitignore; with '', the base
// changes .qory/note.md, adds .qory/new.md, and sets a merge of src/list.txt with no conflict,
// which counts only from the next merge on. It returns { dir, draft, tip, start }.
const TEXTS = ['src/list.txt', 'src/liste-é.txt'];
const CONFLICTS = ['gone.txt', 'old.txt', ...TEXTS];
function conflicted(dir, name = 'one', ignore = '/.qory/\n') {
  sh(dir, 'git init -q -b main');
  for (const file of [...CONFLICTS, 'base.txt']) write(dir, file, '1\n');
  const both = (first, last) => write(dir, 'both.txt', `${first}\n2\n3\n4\n5\n${last}\n`);
  both('1', '6');
  write(dir, '.gitignore', ignore);
  if (!ignore) write(dir, '.qory/note.md', '1\n');
  commit(dir);
  sh(dir, 'git checkout -q -b work && git rm -q gone.txt');
  for (const file of [...TEXTS, 'old.txt', 'draft.txt']) write(dir, file, 'change\n');
  both('change', '6');
  const draft = commit(dir);
  sh(dir, 'git checkout -q main && git rm -q old.txt');
  for (const file of [...TEXTS, 'gone.txt', 'base.txt', 'new.txt']) write(dir, file, 'base\n');
  both('1', 'base');
  write(dir, 'name.txt', name);
  if (!ignore) {
    write(dir, '.qory/note.md', 'base\n');
    write(dir, '.qory/new.md', 'base\n');
    write(dir, '.gitattributes', 'src/list.txt merge=union\n');
  }
  const tip = commit(dir);
  sh(dir, 'git checkout -q work');
  const tree = shell(dir, `git merge-tree --write-tree ${draft} ${tip}`).out.split('\n')[0];
  const start = sh(dir, `git ${WHO} commit-tree ${tree} -p ${draft} -p ${tip} ` +
    '-m "Merge branch main, with conflict markers"');
  shell(dir, `git ${WHO} -c attr.tree=${draft} merge -q --no-ff ${tip}`);
  for (const file of TEXTS) write(dir, file, `${sh(dir, `git show ${start}:${file}`)}\n`);
  assert.equal(sh(dir, 'git rev-parse MERGE_HEAD'), tip);
  return { dir, draft, tip, start };
}

// unfinished makes the checkout of m as qory leaves it after a session that left a marker: a
// commit of the files on the draft, with the draft's .qory, and the merge still in progress.
function unfinished(m) {
  sh(m.dir, 'git reset -q && git add -A && git reset -q -- ".qory*"');
  sh(m.dir, `git ${WHO} commit -q -m unfinished`);
  write(m.dir, '.git/MERGE_HEAD', `${m.tip}\n`);
  return sh(m.dir, 'git rev-parse HEAD');
}

// ---- What the session does --------------------------------------------------------------------

test('the skill loads the shared skills and starts the developer alone', () => {
  assert.match(WORKFLOW, /\nname: workflow-resolve-conflicts\ndescription: "/);
  assert.match(WORKFLOW, /\nThis workflow requires subagents\.\n/);
  assert.deepEqual([...new Set(WORKFLOW.match(/\$\{qory:[^}]+\}/g))].sort(), [
    '${qory:agents/developer}', '${qory:skills/run-artifacts}',
    '${qory:skills/running-a-software-workflow}', '${qory:skills/running-a-workflow}']);
});

test('the rules name no forge, vendor, language or tool that runs checks', () => {
  assert.doesNotMatch(FLAT, /\b(github|gitlab|bitbucket|gitea|jenkins|circleci|buildkite|travis|actions|CI|gh|pull requests?|npm|pnpm|yarn|node|python|go test|ruby|java|typescript|javascript|rust|eslint|vitest|jest|aws)\b/i);
});

test('the session resolves where the merge is, and leaves it for qory to commit', () => {
  inOrder(section('The merge'), '`.` when `qory` of `<inputs>` has `merge_start`, and the ' +
    '`folder` of each entry of `qory.change_requests` that has `merge_start`', 'Commit nothing, ' +
    'and run `git reset`, `git stash` or `git merge` only to take a merge back');
  inOrder(section('A merge'), 'Start the developer with',
    'With any other `blocked`, take the merge back.',
    'Take the merge back when this command prints a line before its last line',
    'Make the calls of "The tests of the touched files" of ' +
      '`running-a-software-workflow`',
    'After each new start of the developer, do steps 3 and 4 first.',
    'With no red call but `<own>` that may stay red, run in `.`, off the Fast track, `scope ' +
    '--plan --inputs <inputs>`, then `lock --verify`', 'When each exits with 0, the merge is ' +
    'resolved. With a 1 from `scope`,', 'with a 1 from `lock --verify`, take it back.');
  assert.doesNotMatch(FLAT, /attempts?\b|Keep: |<resolved>/);
  assert.doesNotMatch(FLAT, /git (?:commit|rebase|merge --)|step begin|checks\.cjs freeze/);
});

test('what no longer fits the base goes back to Build, and the run asks no question', () => {
  // Catches: a run that takes the merge back and asks a member, though the work item must be
  // built again on what the base has now.
  // Nor an old answer that undoes a later change of the base with no question.
  inOrder(section('A merge'), 'An answer in the newest questions settles its choice, but not ' +
    'for a later change of the base.',
  'Where this work item no longer fits the base, or both fit only ' +
    'after a choice about the product, a changed criterion or a changed answer, keep the ' +
    'base\'s side, and report "No longer fits: <path>: <what the work item does, and what the ' +
    'base does there now, in words that a member knows>".',
  'For a line that starts with `Blocked: needs a change to`, `Blocked: the update gets another ' +
    'version` or `Blocked: the change needs the Standard track`, do "The base\'s side". With ' +
    'any other `blocked`, take the merge back.');
  // Catches: a line of the developer for a changed criterion, answer or build plan, another
  // version or the Standard track that starts in another way, and takes the merge back.
  const developer = fs.readFileSync(path.join(MODULES,
    'software-factory/agents/software-developer.md'), 'utf8').replace(/\s+/g, ' ');
  for (const line of ['needs a change to criterion <ac-N>', 'needs a change to the answer of ' +
    '<question id>', 'needs a change to the build plan', 'the change needs the Standard track',
  'the update gets another version']) {
    assert.ok(developer.includes(`\`Blocked: ${line}: `), line);
  }
  // Catches: an update that the base has passed, and that stops the run in place of going
  // back to Build, or that is taken back for a manifest with no conflict.
  inOrder(section('A merge'), '`<planned>` are the Files of the build plan in this folder, or ' +
    'on the Fast track the paths of `## Track` in it and those that the work item changed, ' +
    'which this command prints:',
    'In a lockfile, keep the base\'s side,', 'When it gets another version, this work item no ' +
    'longer fits the base there.');
  inOrder(section('The base\'s side'), 'Once per merge, start the developer again',
    '"Keep the base\'s side where the work item no longer fits it."', 'go on with step 3.',
    'The second time, or with no line "No longer fits:" in its report, take the merge back.');
  // Catches: a whole merge taken back for one place that needs a file outside the plan.
  inOrder(section('A merge'), 'Take the merge back when this command prints a line before its ' +
    'last line: ``` <skill folder>/checks.cjs paths markers',
  'With `<before>`, when its two commands now print a path that `<files>`, `<before>` and ' +
    '`<planned>` lack, do "The base\'s side".',
  'When each exits with 0, the merge is resolved. With a 1 from `scope`, do "The base\'s ' +
    'side", and with a 1 from `lock --verify`, take it back.');
  inOrder(section('The base\'s side'), 'the lines of `scope` or the paths of step 4', 'For ' +
    '`scope` and the paths, add "Undo your change to each of these paths: what needs it no ' +
    'longer fits."', 'The second time,');
  // Catches: two points on one path, of two reports of the developer.
  inOrder(section('The end'), 'For the newest line "No longer fits: <path>: <what>" of each ' +
    'path on a merge that is resolved, keep the `go_back` point "This work item no longer fits ' +
    '<base>: <what>." When a locked check is red for this,',
  '", so the check of <AC-N> fails."', '", so the checks of <AC-N> and <AC-N> fail."');
  assert.doesNotMatch(FLAT, /questions writer|`answer` point|a choice for a member/);
});

test('no merge is pushed before the tests of its touched files ran', () => {
  // Catches: a run of the project's whole test set, whose unrelated red tests take a good
  // resolution back, and a merge pushed with no test.
  const developer = section('The tests of the touched files', CHECKS);
  const session = section('The tests of the touched files', SHARED);
  inOrder(developer, 'A renamed file counts at its new path, and a deleted file has no test.',
    'The developer runs `run build`', 'that a `targeted` row matches, one path per call, ' +
    'repairs what its change, or the merge that it resolves, made red, and reports each other ' +
    'red test with its last line. It never weakens, skips or deletes a test, except one that ' +
    'its step deletes.', '`- <touched file>: ' +
    '<those test files, or none>`.');
  inOrder(session, '`- <touched file>: <its test files, or none>`. Then make these calls, one ' +
    'at a time', '1. `run build`.',
  '2. `run targeted \'<path>\'` for each test file of those lines', '3. `run locked ' +
    '<criterion>` for each locked criterion of a deliverable whose Files cover a touched file.',
  '4. When 2 and 3 ran no test, `run targeted \'<path>\'` for each check path', 'and, with an ' +
    'acceptance lock, `run locked`.',
  'In a folder with no `targeted` command, with no build plan and on the Fast track, `run ' +
    'targeted` with no path', '"not run" in the last line: the base skips the same tests. The ' +
    'call is not red, and it ran no test.', 'is a `run targeted` whose last line starts with ' +
    '"Ran no". The same counts when no call ran a test. Start no developer for it.',
  'At the first red of a call, make it once more with `--start`', 'When it fails there in the ' +
    'same way, the change is not the cause: start no developer for it.', 'When the change is ' +
    'the cause, start the developer again with the red lines, twice at most', 'Still red: a ' +
    'call is red after the second of these starts.');
  // Other workflows use the rule too.
  assert.doesNotMatch(developer.replace('or the merge that it resolves', '') + session,
    /conflict|merge/i);
  assert.doesNotMatch(FLAT, /`run targeted/);
  inOrder(section('A merge'), 'Do "The tests of the touched files" of `running-checks` for ' +
    '<touched>, and each other file that you change.', '`<own>` are the red calls of a locked ' +
    'check, or of a test file that the base lacks, also under its old name: the first command ' +
    'prints nothing, and the second does not list it.',
  // Catches: a Fast track whose one call of all tests stops the run for its own locked check,
  // and one that pushes a merge though the output does not show which tests ran and failed.
  'A red call of the project\'s `test` command counts as `<own>` when its output in ' +
    '`.reports/runs/` shows that all tests ran, that each failed one is in a locked check or ' +
    'such a test file, and that nothing else failed. When the output leaves that open, such ' +
    'as after a crash, a stop at the first failure or with a shortened list, it does not count.',
  // Catches: a work item whose red test of the base asks a member in place of going back.
  'Still red, with no line "No longer fits:" on this merge: do "The base\'s side".',
  // Catches: an own check that broke for another cause, and that nobody repairs.
  'After such a line, `<own>` may stay red. Those that fail for it start no developer.',
  // Catches: a merge with the base's side that is pushed though it breaks another test.
  'Another call still red after such a line, the change is not the cause, or it could not run: ' +
    'take back each merge, and stop the run with a line, as "Failures" lists: "The run stopped ' +
    'at the tests after the merge, because <cause>."', '"<what> still fails"');
  // Catches: a session that does not know which files are locked, or of which criterion.
  inOrder(section('The order of the run'), 'The locked checks are the `path` and `criterion` ' +
    'of each entry of `checks` of the newest acceptance lock in `<start>`, if there is one.');
  // Catches: a check beside a folder whose conflict markers are still there.
  inOrder(section('The order of the run'), 'Do steps 1 to 4 of "A merge" for each checkout ' +
    'with a merge in progress, then steps 5 and 6 for each that you did not take back');
  inOrder(section('A merge'), 'While another checkout has conflict markers, add the line "Run ' +
    'no check yet, and report the test files."');
});

test('the session passes only with every merge resolved', () => {
  inOrder(section('The end'), 'When every merge is resolved and you kept no point, run `<qory> ' +
    'run verdict passed` as the last command, and end with "The run resolved the conflict."',
  'Otherwise end as ' +
    '"Points" lists, with the points that you kept, never with `passed`.', 'A failure takes ' +
    'back each merge before it ends',
  // Catches: a merge that qory pushes with no test run, as its install failed. The rules for a
  // failed install come before each line that does not name their section.
  'Before an end by "A failed install" of `running-a-software-workflow`, take back each merge ' +
    'too, and keep only the point of that section.');
  const rules = oneLine(fs.readFileSync(path.join(MODULES,
    'software-factory/skills/running-a-software-workflow/SKILL.md'), 'utf8'));
  inOrder(rules, '## A failed install', 'It comes before every line of your workflow for that ' +
    'call or report that does not name this section', 'The install command in qory.yaml failed.');
  assert.equal(FLAT.match(/run verdict passed/g).length, 2);
  // The stage has no loop: with another point, changes-requested would leave the conflict.
  assert.ok(FLAT.includes('The stage has this one workflow and no loop, so an end through ' +
    '"Points" records `escalate`, or `changes-requested` with a `go_back` point.'));
  assert.equal(FLAT.match(/changes-requested/g).length, 1);
});

test('the developer may change the files of a merge in the folder of a change request', () => {
  inOrder(section('A merge'), 'In another checkout than `.`, add the line "Folder: <name> at ' +
    '<checkout>".', 'Change only these files, and for a repair or the base\'s side also ' +
    '<planned>.');
  const file = (name) => oneLine(fs.readFileSync(path.join(MODULES, 'software-factory', name),
    'utf8'));
  const agent = file('agents/software-developer.md');
  assert.match(agent, /description: [^:]* Use in implement-plan[^:]* and resolve-conflicts\./);
  inOrder(agent, 'as `changing-code` lists.', '`run targeted \'<path>\'...`, with no path on ' +
    'the fast track or when the session gives it, but in fix-failed-checks also',
  'with `--row <n>` only when the session gives it');
  inOrder(file('skills/changing-code/SKILL.md'), 'nothing under `.qory/`',
    'In resolve-conflicts, change only the files that the line "Change only these files" ' +
    'lists, also in `.qory/change-requests/<name>`.');
});

// ---- The texts and the lines ------------------------------------------------------------------

// A start with no merge of the base in progress, and none that qory left, is a base that
// merged with no conflict: the run passes. A merge_start whose merge is no longer in progress
// is a merge that the run cannot finish, and escalates.
test('with no merge_start and no merge in progress, the run passes with no agent', () => {
  inOrder(section('The order of the run'), 'With no `merge_start` in `qory` of `<inputs>` or ' +
    'its `change_requests`, and no merge in progress in `.`, run `<qory> run verdict passed` ' +
    'as the last command, and end with "The base merged with no conflict."', 'With no merge ' +
    'in progress otherwise, keep the point "The conflicts could not be resolved.", and go to ' +
    'step 5.', '3. Read with `run-artifacts`');
});

test('each text that a person reads is in the skill, and each point passes its check', () => {
  const check = (point) => {
    const found = [];
    pointCheck({ did() {}, find: (line) => found.push(line) }, point, 1, new Set(['q4']));
    return found;
  };
  for (const text of ['This work item no longer fits <base>: <what>.',
    'The conflicts could not be resolved.', 'The run resolved the conflict.',
    'The base merged with no conflict.']) {
    assert.ok(FLAT.includes(`"${text}"`), text);
  }
  assert.deepEqual(check({ action: 'go_back', text: 'This work item no longer fits main: it ' +
    'shows 20 orders on a page, and main now shows 10, so the check of AC-2 fails.' }), []);
  assert.deepEqual(check({ text: 'The conflicts could not be resolved.', action: 'run_again' }),
    []);
});

// ---- The commands on a merge ------------------------------------------------------------------

// The commands of the skill, as it writes them.
const of = (pattern) => {
  const found = pattern.exec(WORKFLOW);
  assert.ok(found, String(pattern));
  return found[1];
};
const FILES = of(/<skill folder>\/checks\.cjs (paths conflicts [^\n]+)\n/);
const TOUCHED = of(/<skill folder>\/checks\.cjs (paths touched [^\n]+)\n/);
const CHANGED = of(/(git -C '<checkout>' \S+ \S+ diff --name-only --no-renames <merge start> -- ':[^\n]+\n *git -C '<checkout>' \S+ \S+ ls-files [^\n]+)\n/);
const LEFT = of(/<skill folder>\/checks\.cjs (paths markers [^\n]+)\n/);
const BASE = of(/`(git -C '<checkout>' show [^`]+)`/);
const [LACKS, RENAMED] = [of(/(git -C '<checkout>' ls-tree [^\n]+)\n/),
  of(/(git -C '<checkout>' \S+ \S+ diff -M [^\n]+)\n/)];
const OURS = of(/(git -C '<checkout>' [^\n]+ 'MERGE_HEAD\.\.\.<merge start>\^')\n *```\n\n *In another/);
const BACK = of(/(git -C '<checkout>' reset -q\ngit -C '<checkout>' stash push [^\n]+)\n/);
// paths runs command, a call of checks.cjs paths, in dir, with the quotes of the shell
// removed. It returns its status and the lines before its last line, and its last line.
const paths = (dir, command) => {
  const got = call(dir, fresh('artifacts'), ...command.replaceAll("'", '').split(' '));
  const lines = got.out.split('\n').filter(Boolean);
  return { status: got.status, out: lines.slice(0, -1), last: lines.at(-1) };
};
const at = (command, checkout, more = {}) => Object.entries({ '<checkout>': checkout, ...more })
  .reduce((text, [name, value]) => text.replaceAll(name, value), command);

test('the commands find the conflicts, find each marker, and take the merge back', () => {
  for (const checkout of ['.', '.qory/change-requests/shop-1']) {
    const top = fresh('work');
    const m = conflicted(path.join(top, checkout) === top ? top
      : (fs.mkdirSync(path.join(top, checkout), { recursive: true }), path.join(top, checkout)));
    // The session runs each command from the working folder.
    const run = (command, more) => shell(top, at(command, checkout, more));
    const listed = paths(top, at(FILES, checkout, { '<merge start>': m.start }));
    assert.deepEqual(listed, { status: 0, out: CONFLICTS,
      last: `${CONFLICTS.length} files conflict.` });
    // A file that one side alone changed, such as draft.txt or base.txt, is none of them.
    assert.deepEqual(paths(top, at(TOUCHED, checkout, { '<merge start>': m.start })),
      { status: 0, out: [...CONFLICTS, 'both.txt'],
        last: `${CONFLICTS.length + 1} files are touched.` });
    assert.equal(run(BASE, { '<merge start>': m.start }).out,
      'Merge branch main, with conflict markers');

    write(m.dir, TEXTS[1], 'both\n');
    const files = { "'<file>'...": CONFLICTS.join(' ') };
    const left = () => paths(top, at(LEFT, checkout, files));
    assert.match(left().out.join('\n'), /src\/list\.txt:1:<<<<<<< /);
    // One marker of a half-resolved conflict is red too.
    write(m.dir, 'src/list.txt', 'both\n>>>>>>> main\n');
    assert.deepEqual(left(), { status: 0, out: ['src/list.txt:2:>>>>>>> main'],
      last: '1 line with a conflict marker.' });
    write(m.dir, 'src/list.txt', 'both\n');
    assert.deepEqual(left(), { status: 0, out: [], last: 'No conflict marker.' });
    assert.equal(sh(m.dir, 'git rev-parse MERGE_HEAD'), m.tip);

    // Taken back, also with a file of the base that the session changed.
    write(m.dir, 'base.txt', 'changed\n');
    for (const command of BACK.split('\n')) {
      // With no git identity in the session.
      const ran = run(command);
      assert.equal(ran.status, 0, ran.err);
    }
    assert.equal(sh(m.dir, 'git status --porcelain'), '');
    assert.equal(sh(m.dir, 'git rev-parse HEAD'), m.draft);
    assert.notEqual(shell(m.dir, 'git rev-parse -q --verify MERGE_HEAD').status, 0);
    assert.equal(fs.existsSync(path.join(m.dir, 'new.txt')), false);
  }
});

// A later session of a merge, after one that left a marker and qory's commit of it, finds
// every conflict of the merge again.
test('a later session of a merge finds every conflict', () => {
  for (const ignore of ['/.qory/\n', '']) {
    const m = conflicted(fresh('work'), 'one', ignore);
    write(m.dir, TEXTS[1], 'both\n');
    fs.rmSync(path.join(m.dir, 'old.txt'));
    unfinished(m);
    assert.equal(sh(m.dir, 'git ls-files -u'), '');
    assert.deepEqual(paths(m.dir, at(FILES, '.', { '<merge start>': m.start })).out, CONFLICTS);
  }
});

test('a merge taken back leaves the files of HEAD', () => {
  assert.ok(section('A merge taken back')
    .includes('so that qory pushes nothing more of the merge:'));
  for (const exclude of ['/.qory/outbox/', '/.qory']) {
    for (const later of [false, true]) {
      const m = conflicted(fresh('work'), 'one', '');
      fs.appendFileSync(path.join(m.dir, '.git/info/exclude'), `${exclude}\n`);
      // The .qory of the base stays in the files, and out of the unfinished commit.
      const head = later ? unfinished(m) : m.draft;
      assert.equal(read(m.dir, '.qory/note.md'), 'base\n');
      write(m.dir, '.qory/build/steps/s-1.json', '{}');
      write(m.dir, 'src/list.txt', 'both\n');
      write(m.dir, 'base.txt', 'changed\n');
      write(m.dir, 'stray/a.txt', 'stray\n');
      for (const command of BACK.split('\n')) {
        const ran = shell(m.dir, at(command, '.'));
        assert.equal(ran.status, 0, ran.err);
      }
      const name = `${exclude} ${later}`;
      assert.equal(read(m.dir, '.qory/build/steps/s-1.json'), '{}', name);
      assert.equal(read(m.dir, '.qory/note.md'), '1\n', name);
      assert.equal(sh(m.dir, "git status --porcelain -- ':/' ':!/[.]qory/build/*'"), '', name);
      assert.equal(sh(m.dir, 'git rev-parse HEAD'), head, name);
      assert.notEqual(shell(m.dir, 'git rev-parse -q --verify MERGE_HEAD').status, 0, name);
    }
  }
});

test('a test file is one of the work item when the base lacks it', () => {
  // Catches: a red test of the base that counts as one of the work item, and is pushed.
  const { dir, start } = conflicted(fresh('own'));
  const run = (command, file) => sh(dir, command.replace('<checkout>', '.')
    .replace('<path>', file).replace('<merge start>', start));
  const lacks = (file) => run(LACKS, file) === '';
  assert.deepEqual(['draft.txt', 'base.txt', 'new.txt', 'both.txt'].map(lacks),
    [true, false, false, false]);
  assert.equal(run(RENAMED), '');
  // Catches: on the Fast track, a merge taken back for a test of the work item that ## Track
  // does not list, or a file that only the base changed and that the developer may change.
  assert.deepEqual(run(OURS).split('\n').sort(),
    [...CONFLICTS, 'both.txt', 'draft.txt'].sort());
});

test('a test file of the base that the work item renamed is one of the base', () => {
  // Catches: a red test of the base that counts as one of the work item for its new name.
  const dir = fresh('renamed');
  const lines = (last) => `${['1', '2', '3', '4', '5', '6', '7', '8', last].join('\n')}\n`;
  sh(dir, 'git init -q -b main');
  write(dir, 'old-é.test.txt', lines('9'));
  commit(dir);
  sh(dir, 'git checkout -q -b work && git mv old-é.test.txt new-é.test.txt');
  write(dir, 'new-é.test.txt', lines('change'));
  write(dir, 'own.test.txt', 'own\n');
  const draft = commit(dir);
  sh(dir, 'git checkout -q main');
  write(dir, 'old-é.test.txt', lines('base'));
  const tip = commit(dir);
  // The commit that qory makes with the markers, and its merge in progress.
  sh(dir, 'git checkout -q work');
  const tree = shell(dir, `git merge-tree --write-tree ${draft} ${tip}`).out.split('\n')[0];
  const start = sh(dir, `git ${WHO} commit-tree ${tree} -p ${draft} -p ${tip} -m c`);
  assert.notEqual(shell(dir, `git ${WHO} merge -q ${tip}`).status, 0);
  assert.match(sh(dir, `git show ${start}:new-é.test.txt`), /^<<<<<<< /m);
  const renamed = sh(dir, RENAMED.replace('<checkout>', '.').replace('<merge start>', start));
  assert.match(renamed, /^R\d+\told-é\.test\.txt\tnew-é\.test\.txt$/);
});

test('the cases of the work item leave a test file of the base, and no other test does', () => {
  // Catches: a case that the work item added to a test file of the base, that no longer fits,
  // and that stops the run as a fault of the base, or a changed case of the base that is
  // taken out.
  const rule = 'It never weakens, skips or deletes a test';
  inOrder(section('A merge'), 'When a test fails for this, leave red a locked check or a test ' +
    'file that the base lacks, also under its old name. In any other test file, of the cases ' +
    'that fail for this, take out those that this work item added, and put those that it ' +
    'changed back as the base has them: the one ' +
    `exception to "${rule}" of \`running-checks\`.`);
  assert.ok(section('The tests of the touched files', CHECKS).includes(rule));
});

test('the commands find each path that only the session changed, with no conflict in it', () => {
  inOrder(section('A merge'), 'In another checkout than `.`, and on the Fast track, ' +
    '`<before>` are the paths that these two commands print', 'Start the developer with',
  'With `<before>`, when its two commands now print a path that `<files>`, `<before>` and ' +
    '`<planned>` lack', 'With no red call but `<own>`');
  for (const checkout of ['.', '.qory/change-requests/shop-1']) {
    const top = fresh('work');
    const dir = path.join(top, checkout);
    fs.mkdirSync(dir, { recursive: true });
    const m = conflicted(dir);
    const changed = () => CHANGED.split('\n').flatMap((command) => {
      const ran = shell(top, at(command, checkout, { '<merge start>': m.start }));
      assert.equal(ran.status, 0, ran.err);
      return ran.out.split('\n').filter(Boolean);
    });
    const files = paths(top, at(FILES, checkout, { '<merge start>': m.start })).out;
    // The setup of the run changed two files of the target, and left one. Git ignores no
    // path below .qory/.
    write(dir, '.gitignore', '');
    write(dir, 'base.txt', 'setup\n');
    write(dir, 'made.txt', 'setup\n');
    const before = changed();
    const red = () => changed().filter((one) => !files.includes(one) && !before.includes(one));
    assert.deepEqual(red(), []);
    // The session resolves each conflict, and qory and the checks write below .qory/.
    for (const file of TEXTS) write(dir, file, 'both\n');
    fs.rmSync(path.join(dir, 'old.txt'), { force: true });
    write(dir, '.qory/build/steps.json', '{}');
    assert.deepEqual(red(), []);
    write(dir, 'new.txt', 'changed\n');
    fs.rmSync(path.join(dir, 'name.txt'));
    write(dir, 'src/stray-é.txt', 'stray\n');
    assert.deepEqual(red().sort(), ['name.txt', 'new.txt', 'src/stray-é.txt']);
  }
});

// Catches a named change request's folder whose scope lacks the conflicts: no build plan has
// rows there, and the entry has no branch_base, so the files of the merge's conflicts are all
// that scope --plan allows.
test('in a named change request\'s folder, scope --plan allows the resolved conflicts and no other file', () => {
  const top = fresh('work');
  write(top, '.gitignore', '/.qory/\n');
  sh(top, 'git init -q');
  const head = commit(top);
  const checkout = '.qory/change-requests/shop-1';
  const dir = path.join(top, checkout);
  fs.mkdirSync(dir, { recursive: true });
  const m = conflicted(dir);
  const root = fresh('start');
  write(root, 'build-plan/main/v1/build-plan.md', ['## Summary', '', 'The list.', '',
    '## Deliverables', '', '| Id | Change | Criteria | Files | Check |', '|---|---|---|---|---|',
    '| d-1 | Change the list. | AC-1 | `src/` | none |', '', '## Commands', '',
    '| Kind | Command | Test files | Result file | Result format | Rerun | Source |',
    '|---|---|---|---|---|---|---|',
    '| targeted | `true {path}` | `tests/**` | `out/junit.xml` | junit | none | repository: Makefile |',
    '| full | `true` | none | `out/junit.xml` | junit | none | repository: Makefile |', ''].join('\n'));
  write(root, 'index.json', { artifacts: [{ type: 'build-plan', name: 'main',
    approved_version: null, newest_version: 1, versions: [{ id: 'av_1', number: 1 }] }] });
  const inputs = path.join(fresh('in'), 'inputs.json');
  const entry = (why) => ({ name: 'shop-1', folder: checkout, collection: 'acme/shop', ref: '7',
    why, write_path: 'work', merge_start: m.start });
  const scope = (why) => {
    write(path.dirname(inputs), 'inputs.json', { qory: { run_id: 'run_1', harness_extensions: {},
      start_artifacts: root, start_commits: [{ path: top, commit: head },
        { path: dir, commit: m.draft }], change_requests: [entry(why)] } });
    return call(top, root, 'scope', '--plan', '--inputs', inputs, '--folder', 'shop-1');
  };
  for (const file of TEXTS) write(dir, file, 'both\n');
  const resolved = scope('named');
  assert.equal(resolved.status, 0, resolved.out);
  // A lasting folder takes only the Files of its rows, which it has none of.
  assert.equal(scope('source').status, 1);
  write(dir, 'base.txt', 'session\n');
  const outside = scope('named');
  assert.equal(outside.status, 1, outside.out);
  assert.match(outside.out, /Undo the change to "base\.txt"[^\n]*\n\s*The scope is the files of the change request\./);
});

// A work item that started at Verify has no plan, so the files of its change request count, and
// a fix in a named change request's folder is checked by its scope.
test('with no build plan, the conflict of a change request is resolved', () => {
  const order = oneLine(section('The order of the run'));
  assert.ok(order.includes('With none, take a merge of `.` back, but keep it on a change ' +
    'request.'));
  assert.ok(oneLine(section('A merge')).includes('in a named change request\'s folder ' +
    '`scope --plan --inputs <inputs> --folder <name>`: it allows that change ' +
    'request\'s files and the conflicts of its base.'));
  const skill = oneLine(fs.readFileSync(path.join(MODULES,
    'software-factory/skills/running-a-software-workflow/SKILL.md'), 'utf8'));
  assert.ok(skill.includes('Also in the Files: each path that git diff --name-only --no-renames ' +
    '<base> <start> prints.'));
});

// ---- The end check ----------------------------------------------------------------------------

// found reports whether the end check of a session of workflow finds changes in no commit, in a
// stage whose outputs list no pull-request, with starts, the folders of qory.start_commits, and
// the members of more.
function found(workflow, starts, more = {}) {
  const inputs = path.join(fresh('in'), 'inputs.json');
  homes.writeInputs(inputs, { qory: { run_id: 'run_1', harness_extensions: {},
    start_artifacts: '', workflow: { name: workflow, judges: true },
    start_commits: starts.map((one) => ({ path: one, commit: 'a'.repeat(40) })), ...more } });
  const root = fresh('artifacts');
  write(root, 'index.json', { artifacts: [] });
  return /^Commit these changes, or remove a result file that a check left, then end the session:/m
    .test(call(starts[0], root, 'end', root, '--inputs', inputs).out);
}

test('the end check looks for changes in no commit at every stage', () => {
  // The registry lists the two workflows whose session commits in any stage.
  assert.deepEqual(registry.loadRegistry(plugin).writes_in_any_stage,
    ['resolve-conflicts', 'fix-failed-checks']);
  const dir = fresh('work');
  sh(dir, 'git init -q');
  write(dir, 'a.txt', 'a\n');
  commit(dir);
  for (const workflow of ['resolve-conflicts', 'fix-failed-checks']) {
    assert.equal(found(workflow, [dir]), false);
    write(dir, 'b.txt', 'b\n');
    assert.equal(found(workflow, [dir]), true);
    // A reviewer, and another workflow of a stage with no pull-request, commit nothing.
    assert.equal(found(workflow, [dir], { review_session: {} }), false);
    assert.equal(found('write-requirements', [dir]), false);
    fs.rmSync(path.join(dir, 'b.txt'));
  }
});

test('the end check allows the merge of qory that is in progress, in each folder', () => {
  const top = fresh('work');
  const m = conflicted(top);
  const folder = '.qory/change-requests/shop-1';
  fs.mkdirSync(path.join(top, folder), { recursive: true });
  const other = conflicted(path.join(top, folder), 'two');
  const entry = { name: 'shop-1', folder, collection: 'acme/shop', ref: '1' };
  const both = { merge_start: m.start, change_requests: [{ ...entry, merge_start: other.start }] };
  const starts = [top, path.join(top, folder)];
  const passes = (more, workflow = 'resolve-conflicts') => !found(workflow, starts, more);
  assert.ok(passes(both));
  assert.ok(passes(both, 'fix-failed-checks'));
  // A merge that qory did not start, of no merge_start, or with another MERGE_HEAD.
  assert.ok(!passes({}));
  assert.ok(!passes({ ...both, merge_start: 'f'.repeat(40) }));
  write(top, '.git/MERGE_HEAD', `${sh(top, 'git rev-parse HEAD~1')}\n`);
  assert.ok(!passes(both));
  // Taken back, the checkout has no change.
  sh(top, `git reset -q && git ${WHO} stash push -q --include-untracked`);
  assert.ok(passes(both));
});

// The stack declares the workflow with its plan, and the settings allow its skill and the agents
// that it starts.
test('the stack declares resolve-conflicts, and the settings allow its skill and agents', () => {
  const stack = fs.readFileSync(path.join(__dirname, '../stacks/software/qory-stack.yaml'),
    'utf8');
  assert.ok(stack.includes('\n  resolve-conflicts: {name: Resolve conflicts, tier: thinking, ' +
    'access: write,\n    plan: build-plan, docker: true}\n'));
  const settings = JSON.parse(fs.readFileSync(path.join(MODULES,
    'software-factory/settings/claude/settings.json'), 'utf8'));
  for (const rule of ['Skill(harness:workflow-resolve-conflicts)',
    'Agent(harness:software-developer)']) {
    assert.ok(settings.permissions.allow.includes(rule), rule);
  }
});
