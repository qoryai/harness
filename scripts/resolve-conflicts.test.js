// Tests of the workflow resolve-conflicts: what its skill makes the session do, the texts of
// its points, the lines that it gives the developer, its git commands on a merge with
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
const { pointCheck, pointRules } = require(path.join(CORE, 'types/points.cjs'));
const registry = require(path.join(CORE, 'lib/registry.cjs'));
const { watch } = require('./first-line.js');
const homes = require('./composed-home.js');

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'resolve-conflicts-test-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const oneLine = (text) => text.replace(/\s+/g, ' ').trim();
const WORKFLOW = fs.readFileSync(path.join(MODULES,
  'software-factory/skills/workflow-resolve-conflicts/SKILL.md'), 'utf8');
const FLAT = oneLine(WORKFLOW);

// section returns the text of the ## section of WORKFLOW with that title, on one line.
function section(title) {
  const found = WORKFLOW.split(/\n(?=## )/).find((one) => one.startsWith(`## ${title}\n`));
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
// which the change removed. The base also changes base.txt and adds new.txt, with name in it,
// so that the commits of two checkouts differ. ignore is the .gitignore; with '', the base
// changes .qory/note.md, adds .qory/new.md, and sets a merge of src/list.txt with no conflict,
// which counts only from the next merge on. It returns { dir, draft, tip, start }.
const TEXTS = ['src/list.txt', 'src/liste-é.txt'];
const CONFLICTS = ['gone.txt', 'old.txt', ...TEXTS];
function conflicted(dir, name = 'one', ignore = '/.qory/\n') {
  sh(dir, 'git init -q -b main');
  for (const file of [...CONFLICTS, 'base.txt']) write(dir, file, '1\n');
  write(dir, '.gitignore', ignore);
  if (!ignore) write(dir, '.qory/note.md', '1\n');
  commit(dir);
  sh(dir, 'git checkout -q -b work && git rm -q gone.txt');
  for (const file of [...TEXTS, 'old.txt']) write(dir, file, 'change\n');
  const draft = commit(dir);
  sh(dir, 'git checkout -q main && git rm -q old.txt');
  for (const file of [...TEXTS, 'gone.txt', 'base.txt', 'new.txt']) write(dir, file, 'base\n');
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
  inOrder(section('The merge'), '`.` when `qory` of the input file has `merge_start`, and the ' +
    '`folder` of each entry of `qory.change_requests` that has `merge_start`', 'Commit nothing, ' +
    'and rebase nothing.', 'except as "A merge taken back" lists', 'So take back ' +
    'each merge that is not resolved.');
  inOrder(section('A merge'), 'Do at most 2 attempts.', 'Start the developer',
    'qory commits the merge: run no git command that stages, ends the merge or moves HEAD.',
    'With `blocked`, do "A merge taken back".', 'With no red line, the merge is resolved in ' +
    'another checkout than `.`.', '`run build --inputs <inputs>`', '`run targeted --inputs ' +
    '<inputs>`, with no path', '`scope --plan --inputs <inputs>`, then `lock --verify`',
    'After the second attempt with a red line, do "A merge taken back".');
  assert.doesNotMatch(FLAT, /git (?:commit|rebase|merge --)|step begin|checks\.cjs freeze/);
});

test('a choice goes to a member, and the criteria and the locked checks stay', () => {
  inOrder(section('What stays as it is'), 'Where only one can stay and the choice changes what ' +
    'the product does, a member decides, never the run.', 'The acceptance criteria and the ' +
    'locked checks stay as they are.');
  inOrder(section('A merge taken back'), '`Blocked: a choice for a member: <path>: <question>`',
    'as an `answer` point', 'In any other case: "The conflicts could not be resolved.", as a ' +
    '`run_again` point with no `fix`.');
  // The point adds the question mark, so the question has none of its own.
  assert.ok(section('A merge taken back').includes('Write `<question>` in plain words, with no ' +
    'question mark.'));
  assert.doesNotMatch(FLAT, /with one question mark/);
});

test('the session may push the questions of a choice, which no output of its stage lists', () => {
  const dir = fresh('work');
  fs.cpSync(path.join(MODULES, 'software-factory/testdata'), path.join(dir, 'artifacts'),
    { recursive: true });
  const root = path.join(dir, 'artifacts');
  // A question that no member has answered.
  const { questions } = JSON.parse(read(root, 'questions.json'));
  const open = questions.find((one) => one.state === 'open' && !one.history && !one.follows);
  write(root, 'questions.json', { questions: [{ ...open, about: { work_item: true } }] });
  for (const verb of ['check', 'push']) {
    const ran = call(dir, root, verb, 'questions', path.join(root, 'questions.json'));
    assert.equal(ran.status, 0, ran.out);
  }
});

test('the session passes only with every merge resolved', () => {
  inOrder(section('The end'), 'When every merge is resolved, run `<qory> run verdict passed` as ' +
    'the last command, and end with "The run resolved the conflict."', 'Otherwise never record ' +
    '`passed`', 'with `escalate`', 'after the two commands of "A merge taken back" in each ' +
    'checkout whose merge is in progress');
  assert.equal(FLAT.match(/run verdict passed/g).length, 2);
  // The stage has no loop: changes-requested would pass it with the conflict left.
  assert.ok(FLAT.includes('The stage of Resolve conflicts has this one workflow and no loop, ' +
    'so an end through "Points" records `escalate`.'));
  assert.doesNotMatch(FLAT, /changes-requested|does not go round/);
});

test('the developer may change the files of a merge in the folder of a change request', () => {
  assert.ok(section('A merge').includes('Change only these files.'));
  const file = (name) => oneLine(fs.readFileSync(path.join(MODULES, 'software-factory', name),
    'utf8'));
  const agent = file('agents/software-developer.md');
  assert.match(agent, /description: [^:]* Use in implement-plan[^:]* in resolve-conflicts, for the conflicts of a merge\./);
  inOrder(agent, 'In resolve-conflicts, when the prompt of the session states "Change only ' +
    'these files.", change exactly the files that it names, also in a folder ' +
    '`.qory/change-requests/<name>`.', 'no locked file of the acceptance lock and nothing ' +
    'else under `.qory/`.', '`run targeted --inputs <path>`, with no path, only when the');
  inOrder(file('skills/changing-code/SKILL.md'), 'Change nothing under `.qory/`',
    'In resolve-conflicts, when the prompt of the session states "Change only these files.", ' +
    'change exactly the files that it names, in place of the Files cells. They can be in a ' +
    'folder `.qory/change-requests/<name>`.');
});

// ---- The texts and the lines ------------------------------------------------------------------

// A start with no merge of the base in progress, and none that qory left, is a base that
// merged with no conflict: the run passes. A merge_start whose merge is no longer in progress
// is a merge that the run cannot finish, and escalates.
test('with no merge_start and no merge in progress, the run passes with no agent', () => {
  inOrder(section('The order of the run'), 'When `qory` of the input file and its ' +
    '`change_requests` have no `merge_start`, and `git rev-parse -q --verify MERGE_HEAD` prints ' +
    'nothing in `.`, qory merged the base with no conflict: start no agent, run `<qory> run ' +
    'verdict passed` as the last command, and end with "The base merged with no conflict."',
  'With no merge in progress in any other case, start no agent, keep the point "The ' +
    'conflicts could not be resolved.", and go to step 5.', '3. When `.` is one of them');
});

test('each text that a person reads is in the skill, and each point passes its check', () => {
  const rules = pointRules(registry.loadRegistry(path.join(MODULES, 'core')));
  const check = (point) => {
    const found = [];
    pointCheck({ did() {}, find: (line) => found.push(line) }, point, 1, new Set(['q4']),
      new Set(), rules);
    return found;
  };
  for (const text of ['<File> conflicts with <base>: <question>?',
    'The conflicts could not be resolved.', 'The run resolved the conflict.',
    'The base merged with no conflict.']) {
    assert.ok(FLAT.includes(`"${text}"`), text);
  }
  assert.deepEqual(check({ action: 'answer', question: 'q4',
    text: 'src/list.ts conflicts with main: does the list show 10 or 20 orders?' }), []);
  assert.deepEqual(check({ text: 'The conflicts could not be resolved.', action: 'run_again' }),
    []);
});

test('the lines of the developer pass the report check and need no other question', () => {
  for (const lines of [['Keep: old.txt: the base', 'done'],
    ['Blocked: a choice for a member: src/list.txt: Does the list show 10 or 20 orders?',
      'blocked']]) {
    const word = lines.at(-1);
    assert.ok(FLAT.includes(lines[0].split(': ').slice(0, -2).join(': ')), lines[0]);
    const root = fresh('run');
    write(root, 'index.json', { artifacts: [] });
    write(root, '.reports/software-developer-1.md', `What you read:\n- none\n\nFiles:\n- none\n\n` +
      `Checks:\n- none\n\nChange: none\n${lines[0]}\nLeft out: none\n${word}\n`);
    const got = call(tmp, root, 'report', 'software-developer',
      path.join(root, '.reports/software-developer-1.md'), '--returned', word, '0');
    assert.equal(got.status, 0, got.out);
    write(root, 'points.json', [{ text: 'The conflicts could not be resolved.',
      action: 'run_again' }]);
    const checked = call(tmp, root, 'check', 'points', path.join(root, 'points.json'));
    assert.equal(checked.status, 0, checked.out);
  }
});

// ---- The commands on a merge ------------------------------------------------------------------

// The commands of the skill, as it writes them.
const of = (pattern) => {
  const found = pattern.exec(WORKFLOW);
  assert.ok(found, String(pattern));
  return found[1];
};
const FILES = of(/(git -C <checkout> [^\n]+ merge-tree [^\n]+)\n/);
const RESOLVED = of(/(git -C <checkout> [^\n]+ diff [^\n]+ <merge start> -- <files>)\n/);
const KEEP = of(/(git -C <checkout> --literal-pathspecs add [^\n]+\n *git -C <checkout> --literal-pathspecs restore [^\n]+)\n/);
const CHANGED = of(/(git -C <checkout> \S+ \S+ diff --name-only --no-renames <merge start> -- ':[^\n]+\n *git -C <checkout> \S+ \S+ ls-files [^\n]+)\n/);
const LEFT = of(/(git -C <checkout> --literal-pathspecs grep [^\n]+)\n/);
const BASE = of(/`(git -C <checkout> show [^`]+)`/);
const BACK = of(/(git -C <checkout> reset -q\ngit -C <checkout> stash push [^\n]+)\n/);
const at = (command, checkout, more = {}) => Object.entries({ '<checkout>': checkout, ...more })
  .reduce((text, [name, value]) => text.replaceAll(name, value), command);

test('the commands find the conflicts, take a side, find each marker, and take the merge back', () => {
  for (const checkout of ['.', '.qory/change-requests/shop-1']) {
    const top = fresh('work');
    const m = conflicted(path.join(top, checkout) === top ? top
      : (fs.mkdirSync(path.join(top, checkout), { recursive: true }), path.join(top, checkout)));
    // The session runs each command from the working folder.
    const run = (command, more) => shell(top, at(command, checkout, more));
    const listed = run(FILES, { '<merge start>': m.start });
    assert.deepEqual([listed.status, listed.out.split('\n').slice(1)], [1, CONFLICTS]);
    assert.equal(run(RESOLVED, { '<merge start>': m.start, '<files>': CONFLICTS.join(' ') }).out, '');
    assert.equal(run(BASE, { '<merge start>': m.start }).out,
      'Merge branch main, with conflict markers');

    write(m.dir, TEXTS[1], 'both\n');
    const files = { '<files>': CONFLICTS.join(' ') };
    assert.match(run(LEFT, files).out, /src\/list\.txt:1:<<<<<<< /);
    for (const [side, file] of [[`${m.start}^2`, 'old.txt'], [`${m.start}^1`, 'gone.txt']]) {
      for (const command of KEEP.split('\n')) {
        const ran = run(command, { '<side>': side, '<path>': file });
        assert.equal(ran.status, 0, ran.err);
      }
    }
    assert.deepEqual(['old.txt', 'gone.txt'].filter((file) =>
      fs.existsSync(path.join(m.dir, file))), []);
    // One marker of a half-resolved conflict is red too.
    write(m.dir, 'src/list.txt', 'both\n>>>>>>> main\n');
    assert.match(run(LEFT, files).out, /^src\/list\.txt:2:>>>>>>> main$/);
    write(m.dir, 'src/list.txt', 'both\n');
    assert.deepEqual([run(LEFT, files).status, run(LEFT, files).out], [1, '']);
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

test('a later session of a merge finds every conflict, and what the earlier session resolved', () => {
  inOrder(section('A merge'), 'The first exits with 1, and `<files>` are the paths that it ' +
    'prints after its first line. `<resolved>` are the paths that the second prints: an earlier ' +
    'session changed them.', 'the one with `<resolved>` only when that has a path',
  'One of <resolved> with no marker is resolved already: report no side for it.',
  'with `<merge start>^1` as `<side>` for "this change" and `<merge start>^2` for "the base"',
  'A file of `<files>` that is not one of `<resolved>`, and that no report of the attempts names');
  for (const ignore of ['/.qory/\n', '']) {
    const m = conflicted(fresh('work'), 'one', ignore);
    const run = (command, more) => shell(m.dir, at(command, '.', { '<merge start>': m.start, ...more }));
    // The session before kept the deletion of the base, resolved one text, and left the marker
    // of the other and the file that the change removed.
    write(m.dir, TEXTS[1], 'both\n');
    for (const command of KEEP.split('\n')) {
      run(command, { '<side>': `${m.start}^2`, '<path>': 'old.txt' });
    }
    const kept = unfinished(m);
    assert.equal(sh(m.dir, 'git ls-files -u'), '');
    assert.deepEqual(run(FILES).out.split('\n').slice(1), CONFLICTS);
    assert.deepEqual(run(RESOLVED, { '<files>': CONFLICTS.join(' ') }).out.split('\n'),
      ['old.txt', TEXTS[1]]);
    // HEAD has the files of the base too, so this change is not HEAD.
    assert.equal(sh(m.dir, 'git show HEAD:gone.txt'), 'base');
    for (const command of KEEP.split('\n')) {
      const ran = run(command, { '<side>': `${m.start}^1`, '<path>': 'gone.txt' });
      assert.equal(ran.status, 0, ran.err);
    }
    assert.equal(fs.existsSync(path.join(m.dir, 'gone.txt')), false);
    assert.deepEqual([read(m.dir, TEXTS[1]), sh(m.dir, 'git rev-parse HEAD')], ['both\n', kept]);
  }
});

test('a merge taken back leaves the files of HEAD and the counts of the step limits', () => {
  assert.ok(section('A merge taken back').includes('so that qory pushes nothing more of the merge.'));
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

test('the commands find each path that only the session changed, with no conflict in it', () => {
  inOrder(section('A merge'), 'In another checkout than `.`, and on the Fast track, run these ' +
    'two commands too', '`<before>` are the paths that they print', 'Do at most 2 attempts.',
  'In another checkout than `.`, and on the Fast track, run the two commands of `<before>` ' +
    'again. Each path that they print, and that neither `<files>` nor `<before>` has, is red ' +
    'too, as the line "Undo the change to <path>."', 'With no red line, the merge is resolved');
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
    const files = shell(top, at(FILES, checkout, { '<merge start>': m.start })).out.split('\n').slice(1);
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
  return /^Commit these changes, then end the session:/m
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
    'access: write,\n    plan: build-plan}\n'));
  const settings = JSON.parse(fs.readFileSync(path.join(MODULES,
    'software-factory/settings/claude/settings.json'), 'utf8'));
  for (const rule of ['Skill(harness:workflow-resolve-conflicts)',
    'Agent(harness:software-developer)']) {
    assert.ok(settings.permissions.allow.includes(rule), rule);
  }
});
