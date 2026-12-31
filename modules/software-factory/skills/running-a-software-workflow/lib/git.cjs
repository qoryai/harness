// git for the check runners. Each call turns off hooks, the file system monitor, external
// diff programs, signing, replace objects (refs/replace), grafts (.git/info/grafts), the
// commit graph and the config that leaves a repository inside the checkout out of a diff,
// and a scan reads blobs with no text conversion. The calls run with LC_ALL=C, so that
// the lines of git are in English. It compares every file by its full stat data and turns
// off the untracked cache, and it reads no global excludes file and no attributes file
// outside the repository, such as $XDG_CONFIG_HOME/git/attributes. git compares the change
// time by the second, so a file that an agent writes and whose times it restores within
// that second keeps its stat data: changes hashes each tracked file whose stat data
// differs from its index entry by a nanosecond. It passes the environment without the
// GIT_ variables, so that no variable points git at another repository, index or object
// store, and it reads no global or system git config, so that no filter driver of the
// machine runs (GIT_CONFIG_GLOBAL needs git 2.32 or later; an older git reads
// ~/.gitconfig). A filter driver in the config of the checkout still runs in status and
// add: in a session, with the rights that the agent has anyway; in a new clone, the
// config has none. No call needs an identity from a config: freeze sets the author and
// committer of its commit and of its reflog entry.
'use strict';

const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const settings = require('./repository-settings.cjs');
const secrets = require('./secrets.cjs');
const { shown } = require('./shown.cjs');

const SAFE = [
  '-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-c', 'diff.external=',
  '-c', 'commit.gpgSign=false', '-c', 'core.quotePath=false',
  '-c', 'core.trustctime=true', '-c', 'core.checkStat=default', '-c', 'core.ignoreStat=false',
  '-c', 'core.untrackedCache=false', '-c', 'core.excludesFile=/dev/null',
  // No attributes file outside the repository changes how git writes or compares a file: with
  // GIT_ATTR_NOSYSTEM of git below, git reads only the attributes of the repository.
  '-c', 'core.attributesFile=/dev/null',
  '-c', 'diff.ignoreSubmodules=none', '-c', 'core.commitGraph=false',
  // No signature check runs a program: log.showSignature and the gpg programs of the config of
  // the checkout, which a session can write, never start one.
  '-c', 'log.showSignature=false', '-c', 'gpg.program=/dev/null',
  '-c', 'gpg.openpgp.program=/dev/null', '-c', 'gpg.x509.program=/dev/null',
  '-c', 'gpg.ssh.program=/dev/null', '-c', 'core.pager=cat', '-c', 'core.sshCommand=/dev/null',
  // No fetch runs a program: a partial clone fetches a missing object through the remote of the
  // config, so no transport is allowed but the https of deepen, and the upload and receive
  // programs of origin are none.
  '-c', 'protocol.allow=never', '-c', 'remote.origin.uploadpack=/dev/null',
  '-c', 'remote.origin.receivepack=/dev/null', '-c', 'remote.origin.proxy=',
  '-c', 'core.gitProxy=/dev/null', '-c', 'core.askPass=/dev/null',
  '-c', 'core.alternateRefsCommand=/dev/null', '-c', 'credential.helper=',
];

// The milliseconds of one call, and the most bytes of its output: of the list of the index
// with its stat data, MAX_LIST, as it has about 200 bytes per file.
const TIME = 120000;
const MAX_BUFFER = 64 * 1024 * 1024;
const MAX_LIST = 256 * 1024 * 1024;

// A commit as an argument: a full commit id, 40 or 64 lower-case hexadecimal digits, so that
// it is never read as an option, and no ref, such as a tag named like the start of an id, is
// read in its place.
const COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

// A decoder that throws on bytes that are not UTF-8.
const UTF8 = new TextDecoder('utf-8', { fatal: true });

// names returns the entries of bytes, output of git with -z, split at each NUL byte only: a
// name may contain a line break. Each entry is { text, utf8 }: text is the entry decoded as
// UTF-8, and utf8 is false when its bytes are not UTF-8, so that text has U+FFFD in place of
// the bytes and matches no path in git.
function names(bytes) {
  const out = [];
  let at = 0;
  while (at < bytes.length) {
    let end = bytes.indexOf(0, at);
    if (end === -1) end = bytes.length;
    const part = bytes.subarray(at, end);
    let utf8 = true;
    try {
      UTF8.decode(part);
    } catch {
      utf8 = false;
    }
    out.push({ text: part.toString('utf8'), utf8 });
    at = end + 1;
  }
  return out;
}

// git runs git in cwd, with replace objects and grafts off, so that a ref under
// refs/replace or a line in .git/info/grafts that an agent writes changes no commit, path or
// key that a diff or a log reads. index, when
// set, is the index file to use. It returns the result of spawnSync, with stdout as text,
// or as a Buffer when raw is set. Paths are literal unless magic is set, so that no file
// name is read as a pattern. set adds variables after the GIT_ variables are removed,
// such as the author of a commit.
function git(cwd, args, {
  env = {}, index, input, raw = false, magic = false, set = {}, maxBuffer = MAX_BUFFER,
  timeout = TIME,
} = {}) {
  const clean = Object.fromEntries(Object.entries(env || {})
    .filter(([name]) => !name.startsWith('GIT_')));
  clean.GIT_CONFIG_NOSYSTEM = '1';
  clean.GIT_CONFIG_GLOBAL = '/dev/null';
  clean.GIT_ATTR_NOSYSTEM = '1';
  clean.GIT_GRAFT_FILE = '/dev/null';
  // A missing object is an error, not a fetch (git 2.44 and later), and nothing asks a person.
  clean.GIT_NO_LAZY_FETCH = '1';
  // No transport is allowed, whatever protocol.<name>.allow of the config says.
  clean.GIT_ALLOW_PROTOCOL = '';
  clean.GIT_TERMINAL_PROMPT = '0';
  delete clean.LANGUAGE;
  clean.LC_ALL = 'C';
  Object.assign(clean, set);
  if (index) clean.GIT_INDEX_FILE = index;
  if (!magic) clean.GIT_LITERAL_PATHSPECS = '1';
  return childProcess.spawnSync('git', ['--no-replace-objects', '-C', cwd, ...SAFE, ...args], {
    env: clean, input, timeout: Math.min(timeout, TIME), maxBuffer,
    encoding: raw ? 'buffer' : 'utf8',
  });
}

// OWNER is the fix of a checkout that another user owns: git then exits with "dubious
// ownership", and no safe.directory setting is read, since git reads no global or system
// config here.
const OWNER = ['Run the check as the user that owns the checkout.', 'git exits with "dubious ' +
  'ownership" in a checkout of another user, and the check reads no safe.directory setting.'];

// ok runs git and returns its stdout, or throws Missing with fix when it fails. The line has the
// first line of git's error output that is neither blank nor a hint, unless that line has a key
// or a secret value of the environment: the error lines of git contain file names. A checkout of
// another user gets OWNER.
function ok(Missing, cwd, args, fix, options = {}) {
  return output(Missing, git(cwd, args, options), args, fix, options.env);
}

// output returns the stdout of ran, the result of git with args, or throws Missing as ok does,
// with the secret values of env left out.
function output(Missing, ran, args, fix, env) {
  if (ran.error || ran.status !== 0) {
    if (!ran.error && /detected dubious ownership/.test(String(ran.stderr || ''))) {
      throw new Missing(OWNER[0], [OWNER[1]]);
    }
    const lines = String(ran.stderr || '').split('\n');
    const first = lines.find((line) => line.trim() && !line.startsWith('hint:')) || lines[0];
    let why = ran.error ? ran.error.message : first;
    if (secrets.scanLine(why, secrets.secretValues(env))) {
      why = 'its error line has a key, so the line is left out';
    }
    // The name of the command: the first argument that is no option or value of -c.
    const name = args.find((arg, at) => !arg.startsWith('-') && args[at - 1] !== '-c');
    throw new Missing(`${fix}.\ngit ${name} failed: ${why.slice(0, 80)}`);
  }
  return ran.stdout;
}

// The variables of the run that a fetch gets besides PATH: the address of its proxy, and the file
// or folder of the certificates that it trusts, the run's authority among them. qory sets them
// for the session (qory docs/run.md, "TLS on credential hosts"). No other variable passes, such
// as GIT_SSL_NO_VERIFY, which turns the check of the certificate off, or a trace of git.
const NETWORK = ['HTTPS_PROXY', 'https_proxy', 'ALL_PROXY', 'all_proxy', 'NO_PROXY', 'no_proxy',
  'GIT_SSL_CAINFO', 'SSL_CERT_FILE', 'SSL_CERT_DIR'];

// An address that deepen opens: plain https to a host name, with no user, port or query, and no
// folder ".", ".." or ".git" in its path. Its first group is the host.
const ADDRESS =
  /^https:\/\/([a-z0-9][a-z0-9.-]*)\/(?:(?!\.{1,2}\/|\.git\/)[\w.-]+\/)*[\w.-]+\.git$/;

// deepen fetches the next by generations of commits below ids, the commits where the shallow
// history of dir ends, from address into the object folder objects. It is the only call here
// that opens a network. dir is a git folder that the caller made, never a checkout: git reads no
// config, hook or attribute of a repository, so none names a program, a proxy or another
// address. SAFE and the variables of git stay as they are, with four changes:
// - GIT_ALLOW_PROTOCOL is https, so ssh, git, file, ext and plain http stay closed;
// - a redirect fails, so that no other host answers;
// - HOME is no folder, so curl finds no .netrc;
// - only NETWORK and PATH pass from env.
// It fetches no tag and no submodule, writes no ref and no FETCH_HEAD, and starts no maintenance.
function deepen(Missing, { dir, objects, address, ids, by, env }) {
  if (!ADDRESS.test(address)) {
    throw new Error('deepen opens only the https address of a repository');
  }
  const given = Object.fromEntries(['PATH', ...NETWORK].filter((name) => env[name])
    .map((name) => [name, env[name]]));
  const args = ['-c', 'http.followRedirects=false', 'fetch', '--quiet', '--no-tags',
    '--no-write-fetch-head', '--no-auto-maintenance', '--no-recurse-submodules',
    `--deepen=${by}`, '--stdin', '--', address];
  const ran = git(dir, args, { env: { ...given, HOME: '/dev/null' },
    input: `${ids.join('\n')}\n`,
    set: { GIT_DIR: dir, GIT_OBJECT_DIRECTORY: objects, GIT_ALLOW_PROTOCOL: 'https',
      ...(given.GIT_SSL_CAINFO ? { GIT_SSL_CAINFO: given.GIT_SSL_CAINFO } : {}) } });
  output(Missing, ran, args, 'Take the Standard track: the older commits could not be fetched',
    env);
}

// top returns the top folder of the checkout of cwd.
function top(Missing, cwd, env) {
  return ok(Missing, cwd, ['rev-parse', '--show-toplevel'],
    'Run the verb in the checkout of the work', { env }).trim();
}

// head returns the commit of HEAD, or null in a checkout with no commit.
function head(cwd, env) {
  const ran = git(cwd, ['rev-parse', '--verify', '-q', 'HEAD^{commit}'], { env });
  return ran.status === 0 ? ran.stdout.trim() : null;
}

// resolve returns commit, a COMMIT, when the checkout has that commit, else null. A ref
// whose name is commit, such as a tag, never takes its place: the id that git resolves must
// be commit.
function resolve(cwd, env, commit) {
  if (!COMMIT.test(commit)) return null;
  const ran = git(cwd, ['rev-parse', '--verify', '-q', `${commit}^{commit}`], { env });
  return ran.status === 0 && ran.stdout.trim() === commit ? commit : null;
}

// descends reports whether the checkout at cwd has commit and head descends from it.
function descends(cwd, env, commit, head) {
  return Boolean(resolve(cwd, env, commit) && head) &&
    git(cwd, ['merge-base', '--is-ancestor', commit, head], { env }).status === 0;
}

// changes returns each path of the checkout that differs from HEAD, as git status lists it
// from the top of the checkout: changed, staged, deleted and untracked files that git does
// not ignore, and each untracked .gitignore file, which git may ignore, since its patterns
// can hide other files from git status. A rename counts as its two paths. untracked is the
// set of the untracked ones, and ignores the set of the untracked .gitignore files that git
// ignores. git status lists each ignored file that a pattern matches, and an ignored folder
// without its files, so a .gitignore file inside an ignored folder, such as a dependency
// folder, counts as none: the pattern that ignores the folder is in a .gitignore file of
// HEAD, or in an untracked one, which counts.
function changes(Missing, cwd, env) {
  const fix = 'Run the verb in the checkout of the work';
  // --ignore-submodules=none, unlike diff.ignoreSubmodules of SAFE, is read in place of the
  // ignore setting of a submodule in .gitmodules and .git/config.
  const out = ok(Missing, cwd, ['status', '--porcelain=v1', '-z', '--no-renames',
    '--untracked-files=all', '--ignored=matching', '--ignore-submodules=none'], fix, { env });
  const paths = [];
  const untracked = new Set();
  const ignores = new Set();
  for (const entry of out.split('\0')) {
    if (entry.length < 4) continue;
    const file = entry.slice(3);
    if (entry.startsWith('!!')) {
      if (path.posix.basename(file) !== '.gitignore' || file.endsWith('/')) continue;
      ignores.add(file);
    }
    paths.push(file);
    if (entry.startsWith('??') || entry.startsWith('!!')) untracked.add(file);
  }
  const listed = new Set(paths);
  for (const file of hidden(Missing, cwd, env, fix, listed)) paths.push(file);
  return { paths, untracked, ignores };
}

// entries returns each entry of the index at stage 0, from git ls-files --debug: { tag, mode,
// blob, file, ctime, mtime, size }, with the times in nanoseconds as BigInt and the size
// modulo 2^32, as the index has them.
function entries(Missing, cwd, env, fix) {
  const out = ok(Missing, cwd, ['ls-files', '-s', '-v', '--debug', '-z'], fix,
    { env, maxBuffer: MAX_LIST });
  const found = [];
  let at = 0;
  while (at < out.length) {
    const end = out.indexOf('\0', at);
    if (end === -1) break;
    // Five lines of stat data follow each entry: ctime, mtime, dev and ino, uid and gid,
    // size and flags.
    let stop = end + 1;
    for (let line = 0; line < 5 && stop <= out.length; line += 1) {
      const next = out.indexOf('\n', stop);
      stop = next === -1 ? out.length + 1 : next + 1;
    }
    const head = out.slice(at, end);
    const debug = out.slice(end + 1, stop);
    at = stop;
    const match = /^(\S) (\d+) ([0-9a-f]+) (\d)\t/.exec(head);
    const time = (name) => {
      const got = new RegExp(`${name}: (\\d+):(\\d+)`).exec(debug);
      return got ? BigInt(got[1]) * 1000000000n + BigInt(got[2]) : null;
    };
    const size = /size: (\d+)/.exec(debug);
    if (!match || match[4] !== '0') continue;
    found.push({ tag: match[1], mode: match[2], blob: match[3], file: head.slice(match[0].length),
      ctime: time('ctime'), mtime: time('mtime'), size: size ? Number(size[1]) : null });
  }
  return found;
}

// hidden returns each changed path that git status leaves out, and that listed, the paths
// that it lists, lacks:
// - a path that the index marks skip-worktree or assume-unchanged, whose file differs from
//   its blob in the index, and for assume-unchanged, one whose file is gone. A skip-worktree
//   path with no file is a path that a sparse checkout leaves out, not a change;
// - a file whose change time, modification time or size differs from its index entry by a
//   nanosecond or a byte, and whose content differs from its blob. git compares the times by
//   the second, so it misses a write whose times the writer restores within that second. An
//   agent can still write stat data into the index file: no check here catches that.
function hidden(Missing, cwd, env, fix, listed) {
  const found = [];
  const present = [];
  const links = [];
  for (const one of entries(Missing, cwd, env, fix)) {
    if (listed.has(one.file) || one.mode === '160000') continue;
    const marked = one.tag === 'S' || /[a-z]/.test(one.tag);
    let stat = null;
    try {
      stat = fs.lstatSync(path.join(cwd, one.file), { bigint: true });
    } catch {
      if (marked && one.tag !== 'S') found.push(one.file);
      continue;
    }
    const link = one.mode === '120000';
    if (link ? !stat.isSymbolicLink() : !stat.isFile()) {
      // git status lists a change of type, unless the index marks the path.
      if (marked) found.push(one.file);
      continue;
    }
    const same = stat.ctimeNs === one.ctime && stat.mtimeNs === one.mtime &&
      Number(stat.size % 4294967296n) === one.size;
    if (!marked && same) continue;
    if (link) links.push(one);
    // hash-object reads one path per line, so a name with a line break counts as changed.
    else if (one.file.includes('\n')) found.push(one.file);
    else present.push(one);
  }
  for (const one of links) {
    const target = fs.readlinkSync(path.join(cwd, one.file), { encoding: 'buffer' });
    const hashed = ok(Missing, cwd, ['hash-object', '-t', 'blob', '--no-filters', '--stdin'],
      fix, { env, input: target }).trim();
    if (hashed !== one.blob) found.push(one.file);
  }
  if (!present.length) return found;
  // With the filters of the path, as git add stores the file, so that a clean or end-of-line
  // filter makes no false change.
  const hashed = ok(Missing, cwd, ['hash-object', '--stdin-paths'], fix,
    { env, input: `${present.map((one) => one.file).join('\n')}\n` }).split('\n');
  present.forEach((one, at) => {
    if (one.blob !== hashed[at]) found.push(one.file);
  });
  return found;
}

// excluded returns the finding of the first pattern in .git/info/exclude, as it hides files from
// git status, else null. /.qory, which qory writes, and a line that starts with /.qory/ are no
// finding. When outside is true, the call is outside a run, and neither is a line equal to one
// in exclude_lines of the harness report at the top of the checkout: the lines that qory writes
// there, such as /.claude/agents for a link. A report that cannot be read, or whose
// exclude_lines is no list of texts, counts as no report. A line is blank when it is empty or
// only ASCII spaces, as in git; none is trimmed.
function excluded(Missing, cwd, env, outside) {
  const file = ok(Missing, cwd, ['rev-parse', '--git-path', 'info/exclude'],
    'Run the verb in the checkout of the work', { env }).trim();
  let text = '';
  try {
    text = fs.readFileSync(path.resolve(cwd, file), 'utf8');
  } catch {
    return null;
  }
  // shortcut: with core.ignorecase such a line also hides a folder .QORY, as .qory/ is hidden in
  // any case; read core.ignorecase here when a checkout has files to check in a folder .QORY.
  const kept = outside ? composed(cwd) : [];
  const found = text.split(/\r?\n/).find((line) => !/^ *$/.test(line) && !line.startsWith('#') &&
    line !== '/.qory' && !line.startsWith('/.qory/') && !kept.includes(line));
  if (found === undefined) return null;
  // shortcut: the scan reads 65536 characters, as a line of megabytes overflows its stack, so a
  // secret value of more than 65000 characters can show its start; read more when one exists.
  const name = secrets.shown(found.slice(0, 65536), secrets.secretValues(env));
  return `${EXCLUDED}\n${shownPattern(name, 80)}`;
}

// composed returns exclude_lines of the harness report in the folder top, the top of the
// checkout, or [] when the report cannot be read or exclude_lines is no list of texts. Only
// outside a run is the report trusted, and even there a session that writes a line to the
// report and to .git/info/exclude hides that path: the check is no boundary there.
function composed(top) {
  const got = settings.readJson(path.join(top, settings.REPORT), settings.REPORT, true);
  const lines = got && got.data && got.data.exclude_lines;
  return Array.isArray(lines) && lines.every((line) => typeof line === 'string') ? lines : [];
}

// UNSEEN is each character that shows nothing and that checks.cjs removes from a line that it
// prints. shown escapes the format characters among them.
const UNSEEN = /[\p{Default_Ignorable_Code_Point}\ufffc]/gu;

// shownPattern returns text as shown does, with each UNSEEN character as an escape too, cut to
// limit characters, with no escape cut.
function shownPattern(text, limit) {
  const units = [...text].map((char) => shown(char).slice(1, -1).replace(UNSEEN, (one) => {
    const code = one.codePointAt(0).toString(16);
    return code.length > 4 ? `\\u{${code}}` : `\\u${code.padStart(4, '0')}`;
  }));
  const first = (size) => {
    let used = 0;
    return units.filter((unit) => {
      used += [...unit].length;
      return used <= size;
    });
  };
  const whole = first(limit);
  return whole.length === units.length ? `"${whole.join('')}"`
    : `"${first(limit - 3).join('')}..."`;
}

// EXCLUDED is the first line of the finding of excluded; the pattern is on the line after it.
const EXCLUDED = 'Remove this line from .git/info/exclude, then run the verb again.';

// baseMerge returns { start, draft, tip, fork, unfinished } of merge, qory's merge of the base
// in the checkout cwd, as readStart of lib/start.cjs returns it: start is the merge-start
// commit, draft and tip its two parents, the head of the work branch before the merge and the
// head of the base, fork the merge base of those two, and unfinished the set of the commits that
// qory made of a session that left conflict markers. It returns null for no merge, and for a
// checkout that lacks one of the four commits: each commit then counts from each parent, and
// the base's commits count.
function baseMerge(cwd, env, merge) {
  if (!merge || !resolve(cwd, env, merge.start)) return null;
  const parents = parentsOf(cwd, env, merge.start);
  if (parents.length !== 2 || !parents.every((one) => resolve(cwd, env, one))) return null;
  const [draft, tip] = parents;
  const found = git(cwd, ['merge-base', draft, tip], { env });
  if (found.status !== 0) return null;
  return { start: merge.start, draft, tip, fork: found.stdout.trim(),
    unfinished: new Set(merge.unfinished) };
}

// baseCommit returns the commit that the change of the checkout cwd counts from, with branchBase
// and merge as readStart of lib/start.cjs returns them: the head of the base that merge took in
// when it is newer than branchBase, else the commit of branchBase.
function baseCommit(cwd, env, { branchBase, merge }) {
  const merged = baseMerge(cwd, env, merge);
  return merged && descends(cwd, env, branchBase.commit, merged.tip) ? merged.tip
    : branchBase.commit;
}

// inProgress reports whether merge, what baseMerge returns, is in progress in the checkout cwd:
// MERGE_HEAD is the head of the base. qory commits that merge after the session.
function inProgress(cwd, env, merge) {
  if (!merge) return false;
  const ran = git(cwd, ['rev-parse', '--verify', '-q', 'MERGE_HEAD'], { env });
  return ran.status === 0 && ran.stdout.trim() === merge.tip;
}

// resolved returns each path, outside .qory, that the commit of merge, which is in progress in
// the checkout work, will change, as countsFrom counts that commit: what the files differ in
// from the commit that it counts from, and the untracked files.
function resolved(Missing, work, env, merge) {
  const from = countsFrom(merge, null, [work.commit, merge.tip]);
  const paths = from.flatMap((one) => ok(Missing, work.top, ['diff', '--name-only', '-z',
    '--no-renames', '--ignore-submodules=none', '--no-ext-diff', '--no-textconv', one, '--'],
  'Run the verb in the checkout of the work', { env }).split('\0'));
  return [...new Set([...paths, ...work.untracked])].filter((file) => file && !isQory(file));
}

// conflicts returns each path that conflicts in merge, what baseMerge returns: the paths that git
// merge-tree lists for the draft and the tip of the base, as resolve-conflicts lists them. A
// merge with no conflict, or one that git cannot redo, gives none.
function conflicts(cwd, env, merge) {
  if (!merge) return [];
  const ran = git(cwd, ['-c', `attr.tree=${merge.draft}`, 'merge-tree', '--write-tree',
    '--name-only', '--no-messages', '-z', merge.draft, merge.tip], { env });
  return ran.status === 1 ? ran.stdout.split('\0').slice(1).filter(Boolean) : [];
}

// parentsOf returns the parents of commit, in their order.
function parentsOf(cwd, env, commit) {
  const ran = git(cwd, ['rev-parse', `${commit}^@`], { env });
  return ran.status === 0 ? ran.stdout.split('\n').filter(Boolean) : [];
}

// countsFrom returns the commits that commit, with parents, counts from: its changes are its
// differences from each of them. With merge, what baseMerge returns, as qory counts them
// (qory docs/run-code.md, "The merge of the base"):
// - a merge of the draft and the base, in that order, and an unfinished commit on the draft,
//   from the merge-start commit;
// - a merge of an unfinished commit and the base, in that order, from the unfinished commit,
//   which has the changes of the base already.
// Any other commit counts from each parent.
function countsFrom(merge, commit, parents) {
  if (!merge) return parents;
  const [first, second] = parents;
  const alone = parents.length === 1 && merge.unfinished.has(commit);
  const merges = parents.length === 2 && second === merge.tip;
  if (first === merge.draft && (alone || merges)) return [merge.start];
  return merges && merge.unfinished.has(first) ? [first] : parents;
}

// qoryFrom returns the commit that the files under .qory of commit, with parents, count from,
// when that is another one than countsFrom returns, else null. qory gives the two commits that
// it makes of an unfinished merge the .qory of another commit (qory
// internal/preparation/push.go, restoreLeftOut): an unfinished commit on the draft that of the
// draft, and the merge of an unfinished commit and the base that of the merge-start commit.
function qoryFrom(merge, commit, parents) {
  if (!merge) return null;
  const [first, second] = parents;
  if (parents.length === 1) {
    return first === merge.draft && merge.unfinished.has(commit) ? first : null;
  }
  return parents.length === 2 && second === merge.tip && merge.unfinished.has(first)
    ? merge.start : null;
}

// commitsSince returns { commit, from, qory } for each commit of head since base: from is what
// countsFrom returns, and qory what qoryFrom returns. With merge, the commits of the base are
// none of them. head is a commit id that the caller read once, so a HEAD that moves later
// changes no list.
function commitsSince(Missing, cwd, env, base, head, merge, timeout) {
  const out = ok(Missing, cwd, ['rev-list', '--parents', head, '--not', base,
    ...(merge ? [merge.tip] : []), '--'], 'Give --base a commit of this checkout',
  { env, timeout });
  return out.split('\n').filter(Boolean).map((line) => {
    const [commit, ...parents] = line.split(' ');
    return { commit, from: countsFrom(merge, commit, parents),
      qory: qoryFrom(merge, commit, parents) };
  });
}

// changedSince returns each path that a commit between base and head, a commit id, changes,
// so that a path that a later commit changes back counts too. merge is what baseMerge returns.
// A path under .qory of a commit with a qoryFrom counts from that one.
function changedSince(Missing, cwd, env, base, head, timeout, merge = null) {
  const fix = 'Give --base a commit of this checkout';
  const split = (out) => out.split('\0').filter(Boolean);
  if (!merge) {
    return [...new Set(split(ok(Missing, cwd, ['log', '--no-show-signature', '--no-ext-diff',
      '--no-textconv', '--format=', '--name-only', '-z', '--no-renames', '-m',
      '--ignore-submodules=none', `${base}..${head}`, '--'], fix, { env, timeout })))];
  }
  // git diff-tree compares the first commit of a line with each commit after it.
  const paths = (lines) => split(ok(Missing, cwd, ['diff-tree', '--stdin', '--root', '-r', '-m',
    '--no-commit-id', '--name-only', '-z', '--no-renames', '--ignore-submodules=none'], fix,
  { env, timeout, input: lines.map((line) => `${line.join(' ')}\n`).join('') }));
  const all = commitsSince(Missing, cwd, env, base, head, merge, timeout);
  const made = all.filter((one) => one.qory);
  return [...new Set([
    ...paths(all.filter((one) => !one.qory).map(({ commit, from }) => [commit, ...from])),
    ...paths(made.map(({ commit, from }) => [commit, ...from])).filter((file) => !isQory(file)),
    ...paths(made.map(({ commit, qory }) => [commit, qory])).filter(isQory),
  ])];
}

// treeChanges returns each path that the tree of head, a commit id, changes from the tree
// tree. It reads no commit, so a checkout with no history works.
function treeChanges(Missing, cwd, env, tree, head, timeout) {
  return ok(Missing, cwd, ['diff-tree', '-r', '--name-only', '-z', '--no-renames',
    '--ignore-submodules=none', tree, `${head}^{tree}`, '--'], 'Run the proof again',
  { env, timeout }).split('\0').filter(Boolean);
}

// unpushed returns the commits that qory pushes, oldest first, at most most + 1 of them:
// with base, each commit of HEAD since base; without, each commit of HEAD that no
// remote-tracking branch has. With a base, no remote-tracking ref counts, so a ref that
// an agent writes under .git/refs/remotes/ removes no commit from the list, and in a
// clone of the checkout, whose remote-tracking branches are the checkout's branches, the
// commits since base still count. With merge, what baseMerge returns, the commits of the base
// are none of them.
function unpushed(Missing, cwd, env, base, most, merge = null) {
  const out = ok(Missing, cwd, ['rev-list', '--reverse', `--max-count=${most + 1}`, 'HEAD',
    '--not', ...(base ? [base] : ['--remotes']), ...(merge ? [merge.tip] : [])],
  'Freeze the step again', { env });
  return out.split('\n').filter(Boolean);
}

// emptyTree returns the id of the tree with no file, in the hash of the checkout.
function emptyTree(Missing, cwd, env) {
  return ok(Missing, cwd, ['hash-object', '-t', 'tree', '--stdin'], 'Freeze the step again',
    { env, input: '' }).trim();
}

// emptyBlob writes the blob with no byte to the object store of the checkout, as git diff
// of two blobs reads both from there, and returns its id.
function emptyBlob(Missing, cwd, env) {
  return ok(Missing, cwd, ['hash-object', '-w', '-t', 'blob', '--stdin'],
    'Freeze the step again', { env, input: '' }).trim();
}

// stagedTree writes the tree of head with each path of paths as the checkout has it, through
// the index file index, and returns its id: freeze commits that tree, and diff --uncommitted
// compares with it. An untracked .gitignore file that git ignores, a path of ignores, needs
// -f, and so does a submodule of head, which git add leaves out, with exit 0, when its ignore
// setting is all. No other path gets it, so that git add takes no ignored file below a folder
// of the change.
function stagedTree(Missing, cwd, env, head, paths, ignores, index, fix) {
  const options = { env, index };
  ok(Missing, cwd, ['read-tree', head], fix, options);
  const links = new Set(ok(Missing, cwd, ['ls-files', '-s', '-z'], fix,
    { ...options, maxBuffer: MAX_LIST }).split('\0').filter((one) => one.startsWith('160000 '))
    .map((one) => one.slice(one.indexOf('\t') + 1)));
  const isForced = (file) => ignores.has(file) || links.has(file);
  const forced = paths.filter(isForced);
  const plain = paths.filter((file) => !isForced(file));
  for (const [list, flags] of [[plain, ['-A']], [forced, ['-A', '-f']]]) {
    if (!list.length) continue;
    ok(Missing, cwd, ['add', ...flags, '--pathspec-from-file=-', '--pathspec-file-nul'], fix,
      { ...options, input: list.join('\0') });
  }
  return ok(Missing, cwd, ['write-tree'], fix, options).trim();
}

// isQory reports whether file is .qory or under it: qory leaves .qory out of every commit (qory
// docs/run-push.md, "Changes left by run"), so the runners count no such path.
const isQory = (file) => file === '.qory' || file.startsWith('.qory/');

// outsideRun reports whether runId, runId of core, returns null for io: the harness home has no
// inputs.json. No runId, and a Missing of runId, such as for no home, are false.
function outsideRun(Missing, io, runId) {
  if (typeof runId !== 'function') return false;
  try {
    return runId(io, 'the check') === null;
  } catch (error) {
    if (error instanceof Missing) return false;
    throw error;
  }
}

// checkout returns { top, commit, changed, qory, untracked, ignores, excluded } of the checkout of
// io: changed lists each changed path that is not under .qory, qory each tracked path under .qory
// that has a change, ignores is the set of the untracked .gitignore files that git ignores, and
// excluded is what excluded returns. runId is runId of core, or undefined: excluded reads the
// harness report only when runId returns null, outside a run. In a run, the agent can write the
// report, so the report counts for nothing; a person's unwalled qory run in a linked checkout,
// where qory writes link lines, therefore still stops on them. A home that runId cannot read
// counts as a run.
function checkout(Missing, io, runId) {
  const dir = top(Missing, io.cwd, io.env);
  const found = changes(Missing, dir, io.env);
  return {
    top: dir,
    commit: head(dir, io.env),
    changed: found.paths.filter((file) => !isQory(file)),
    qory: found.paths.filter((file) => isQory(file) && !found.untracked.has(file)),
    untracked: found.untracked,
    ignores: found.ignores,
    excluded: excluded(Missing, dir, io.env, outsideRun(Missing, io, runId)),
  };
}

module.exports = {
  SAFE, COMMIT, ADDRESS, OWNER, MAX_LIST, git, ok, deepen, top, head, resolve, descends,
  changes, baseMerge,
  baseCommit, inProgress, resolved, conflicts, parentsOf, countsFrom, commitsSince, changedSince,
  treeChanges, unpushed, emptyTree,
  emptyBlob, names, isQory, checkout, stagedTree,
};
