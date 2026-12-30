// The proof of the fast track on the commits of a run: the commits from the start commit to
// HEAD of the checkout, proved against the kind that ## Track of the approved proposal
// declares. A run is on the fast track only when the member track of its inputs.json is
// fast-track and that ## Track has a kind (lib/plan.cjs, approvedTrack).
// The start commit is qory.start_commits of inputs.json (lib/start.cjs), never a flag.
// After a merge of the base with conflicts, the changes of the base count as none
// (git.countsFrom, netChanges).
// Each proof reads the objects of the two commits, never the working tree, and runs no
// program on a file of the repository, except the parser plugins of lib/proof-parsers.cjs,
// which parse and run nothing of it.
// The proofs, in the order that prove runs them:
// - no path that a commit touches, both sides of a rename included, is in a sensitive area,
//   except a file that ## Track lists in an area that the kind may touch, may_touch of
//   kind_data in short-path.json, and with any_file there each file;
// - the kind is one that the lists of the track still have;
// - a document: every changed file is a document, by the file patterns of kind_data in
//   short-path.json;
// - a text that the product shows: every changed file is a translation file, with the same
//   keys and placeholders in every entry as at the start commit, and each changed entry is in
//   every language file of its group (lib/proof-text.cjs);
// - a comment, a text value in a code file and a look-only change: each changed file by the
//   parser plugin of its extension in that mode (lib/proof-parsers.cjs); a file that no plugin
//   reads, or a parser that the machine lacks, is a finding that says to propose the standard
//   track;
// - a version update: one changed line differs from its old line in a version alone. The proof
//   judges no other line, and no path: the reviewer of the change does;
// - a kind whose entry of kind_data has listed: every changed file is a document, a file of the
//   list files of that entry, or with listed true a file that ## Track lists. The proof reads no
//   line of a file: the reviewer of the change does;
// - in the other kinds, a change that only adds or removes whitespace is no change of the kind;
// - a file that the change adds with the path and the bytes of a check of the stored
//   acceptance lock is a locked check, proved against the sensitive areas only.
// A finding has its fix on the first line, at most 100 characters, and the cause on the
// lines after it, as the findings of lib/repository-settings.cjs have them.
'use strict';

const crypto = require('node:crypto');
const git = require('./git.cjs');
const { readQory } = require('./repository-settings.cjs');
const secrets = require('./secrets.cjs');

// The largest file that a proof reads, in bytes.
const MAX_FILE = 4 * 1024 * 1024;
const FIX = 'Run the proof again';
const MODES = new Set(['100644', '100755']);
const ZERO = /^0+$/;
// The most changed files that the proof takes, and the time that it takes in all, in milliseconds.
const MOST_FILES = 200;
const BUDGET_MS = 60000;

module.exports = (lib) => {
  const {
    Context, Missing, closedArea, cut, documentTests, fileRules, globRegExp, kindIs, openArea,
    outsideKind, quote, trackLists,
  } = lib;
  const starts = require('./start.cjs')(lib);
  const locks = require('./stored-locks.cjs')(lib);
  const text = require('./proof-text.cjs')(lib);
  const parsers = require('./proof-parsers.cjs')(lib);
  const objects = require('./proof-objects.cjs')(lib);

  // finding returns a finding from its fix and the lines of its cause.
  const finding = (fix, ...cause) => [fix, ...cause].join('\n');

  // fitted returns line(quote(name)) with name cut so that the line has at most 100
  // characters, down to 6 characters of the name.
  function fitted(name, line) {
    let out = line(quote(name));
    for (let size = 80; out.length > 100 && size > 6; size -= 1) {
      out = line(quote(cut(name, size)));
    }
    return out;
  }

  // stripped returns text without any white space or invisible space.
  const stripped = (value) => value.replace(/[\s­​-‍⁠]/gu, '');

  // proposalTrack returns what the track of the run and the approved proposal that context has
  // say about the fast track, as lib.approvedTrack returns it: null when the store has no
  // approved proposal, { fast: false, ... } for the standard track, else { fast: true, kind,
  // change, text, lists, locked, before }, with locked and before functions that return what
  // lockedChecks and earlierChecks return for io, the io of a call of verb in a session, and
  // none and null without io, such as in qory's check before the push, which reaches no store.
  // track is the member track of inputs.json, or null without one.
  function proposalTrack(context, track, io = null, verb = null) {
    // lib/plan.cjs joins lib after this file, so the call reads it from lib.
    const found = lib.approvedTrack(context, track);
    return found && found.fast ? { ...found, lists: trackLists(context),
      locked: () => (io ? lockedChecks(io, verb) : []),
      before: () => (io ? earlierChecks(io, verb) : null) } : found;
  }

  // lockedChecks returns { path, sha256 } of each check of the run's repository in the acceptance
  // lock that counts, or none: the checks that write-acceptance-checks committed before the
  // change, which the proof leaves out when the change has them with those bytes (lockedOnly).
  // The lock comes from a pull of this call (counted of lib/stored-locks.cjs): an agent can write
  // the artifact folder, and qory.start_artifacts has only a lock that a gate approved, none
  // while Build runs for the first time. A pull that fails throws Missing. Outside a run it
  // returns none.
  function lockedChecks(io, verb) {
    const lock = lib.runId(io, verb) ? locks.counted(io, verb) : null;
    return lock ? ownChecks(lock.data) : [];
  }

  const ownChecks = (data) => data.checks.filter((one) => one.repository === undefined)
    .map((one) => ({ path: one.path, sha256: one.sha256 }));

  // earlierChecks returns the same of each earlier stored lock that counts.
  function earlierChecks(io, verb) {
    const lock = lib.runId(io, verb) ? locks.counted(io, verb) : null;
    return lock ? [...locks.between(io, lock, { number: 0 }, verb)]
      .flatMap((one) => ownChecks(one.data)) : [];
  }

  // lockedOnly returns the set of the files of locked checks that the change of ctx has: a
  // locked check is no change of the kind. Such a file has the bytes that locked() gives its
  // path, or is deleted and has no entry there, as the test of a removed criterion; and it was
  // absent at the base, or had there the bytes that before() gives its path. When before()
  // returns null, as in qory's check before the push, a deleted file is one that the work branch
  // added: the tree of ctx.cut, the branch_base, lacks it too. Any other changed file stays in
  // the proof. It calls locked and before, which can pull, only for a change that needs them.
  function lockedOnly(ctx, locked, before) {
    const out = new Set();
    const changes = fileChanges(ctx, ctx.base, ctx.head);
    if (!changes.length) return out;
    const has = (list, file, sha) => {
      const hashes = list.filter((one) => one.path === file).map((one) => one.sha256);
      if (!hashes.length) return false;
      const bytes = blob(ctx, sha);
      return Boolean(bytes) &&
        hashes.includes(crypto.createHash('sha256').update(bytes).digest('hex'));
    };
    const now = locked();
    const ends = changes.filter((one) => (ZERO.test(one.blob)
      ? !now.some((check) => check.path === one.file) : has(now, one.file, one.blob)));
    const old = ends.some((one) => !ZERO.test(one.oldBlob)) ? before() : [];
    const there = old === null ? changedFromCut(ctx) : null;
    for (const one of ends) {
      if (ZERO.test(one.oldBlob) || (there ? ZERO.test(one.blob) && !there.has(one.file)
        : has(old || [], one.file, one.oldBlob))) out.add(one.file);
    }
    return out;
  }

  // changedFromCut returns the set of the paths that differ between ctx.cut and the head of ctx,
  // or null when the checkout has no such tree. A deleted file that it lacks is in neither.
  function changedFromCut(ctx) {
    const tree = ctx.cut && ctx.cut.tree;
    if (!tree || git.git(ctx.top, ['cat-file', '-e', `${tree}^{tree}`], { env: ctx.env })
      .status !== 0) return null;
    return new Set(git.treeChanges(Missing, ctx.top, ctx.env, tree, ctx.head,
      Math.max(1000, ctx.deadline - Date.now())));
  }

  // The context of a proof: the checkout, the two commits and the changes between them.
  // paths is each path that a commit since the base touches, as git.changedSince lists them;
  // net is each file that differs between base and head, as fileChanges returns them.
  // With ctx.merged, the commits since the base resolve the merge ctx.merge of the base, so
  // net leaves the changes of the base out: it starts at the merge-start commit, or at ctx.base
  // when that is a commit of the unfinished merge. A file that both the draft and the base
  // change can have conflict markers there, so it is compared with the version of the base.
  // Both change a file that the merge-start commit has as neither of them has it, or that each
  // of them changes since their merge base. The second finds a file that the base deletes and
  // the draft changes: the merge-start commit has it as the draft does, and one that HEAD keeps
  // is a new file. A file under .qory counts only when a commit changes it (ctx.paths), as
  // qory gives the commits of an unfinished merge the .qory of another commit.
  function netChanges(ctx) {
    if (!ctx.merged) return fileChanges(ctx, ctx.base, ctx.head);
    const { start, draft, tip, fork } = ctx.merge;
    const files = (from, to) => new Set(fileChanges(ctx, from, to).map((one) => one.file));
    const both = new Set([start, fork].flatMap((from) => {
      const theirs = files(from, tip);
      return [...files(from, draft)].filter((file) => theirs.has(file));
    }));
    const changes = fileChanges(ctx,
      ctx.commits.some((one) => one.from[0] === start) ? start : ctx.base, ctx.head);
    const changed = new Set(changes.map((one) => one.file));
    return [...changes.filter((one) => !both.has(one.file)),
      ...fileChanges(ctx, tip, ctx.head).filter((one) => both.has(one.file) &&
        (one.status === 'A' || changed.has(one.file)))]
      .filter((one) => !git.isQory(one.file) || ctx.paths.includes(one.file));
  }

  // fileChanges returns each file that differs between the commits from and to, as { file,
  // utf8, status, oldMode, mode, oldBlob, blob }, a deleted or an added file with the all-zero
  // mode and blob.
  function fileChanges(ctx, from, to) {
    const out = git.names(git.ok(Missing, ctx.top, ['diff', '--raw', '-z', '--no-renames',
      '--no-abbrev', '--ignore-submodules=none', from, to, '--'], FIX,
      { env: ctx.env, raw: true, timeout: objects.left(ctx) }));
    const found = [];
    for (let at = 0; at + 1 < out.length; at += 2) {
      const meta = out[at].text.split(' ');
      if (meta.length < 5) break;
      found.push({ file: out[at + 1].text, utf8: out[at + 1].utf8, status: meta[4],
        oldMode: meta[0].replace(/^:/, ''), mode: meta[1], oldBlob: meta[2], blob: meta[3] });
    }
    return found;
  }

  // blob returns the bytes of the object sha, or null when it is over MAX_FILE bytes.
  function blob(ctx, sha) {
    if (ZERO.test(sha)) return Buffer.alloc(0);
    // A blob that git cannot read, as one that a partial clone lacks, is a missing object.
    const read = (args, options) => {
      try {
        return git.ok(Missing, ctx.top, args, FIX,
          { env: ctx.env, timeout: objects.left(ctx), ...options });
      } catch (error) {
        if (!(error instanceof Missing) || /ETIMEDOUT/.test(error.message)) throw error;
        throw new objects.Forged(sha, 'is missing or unreadable');
      }
    };
    const size = Number(read(['cat-file', '-s', sha]).trim());
    if (!(size <= MAX_FILE)) return null;
    const bytes = read(['cat-file', 'blob', sha], { raw: true, maxBuffer: MAX_FILE + 1024 });
    objects.verifyBlob(sha, bytes);
    return bytes;
  }

  // shown returns file for a line: with a key or a secret value of the environment masked.
  const shown = (ctx, file) => secrets.shown(file, ctx.values);

  // takeOut returns the finding for a file that the change must not touch. With ctx.already,
  // the change is that of the branch since branch_base, and no commit lies since the base.
  const takeOut = (ctx, file, why, ...cause) => finding(fitted(shown(ctx, file), (name) =>
    `Take ${name} out of the ${ctx.already ? 'change' : 'commits since the base'}: ${why}.`),
  ...cause);

  // late reports whether the time budget of the proof is spent, and adds the finding, once.
  function late(ctx, found) {
    if (Date.now() <= ctx.deadline) return false;
    if (!ctx.spent) {
      ctx.spent = true;
      ctx.stopped.push(`it took more than ${ctx.limits.ms / 1000} seconds`);
      found.push(finding('Propose the standard track: the proof ran out of time.',
        `The proof takes at most ${ctx.limits.ms / 1000} s for all the files of a change.`));
    }
    return true;
  }

  // sensitive adds a finding for each path in a sensitive area that the kind may not touch, and
  // for each one in an area that it may touch and that ## Track does not list (ctx.approved), and
  // the name of the area to ctx.areas. It adds none for a kind with any_file.
  function sensitive(ctx, found) {
    if (kindIs(ctx.lists, ctx.kind, 'any_file')) return;
    for (const file of ctx.paths) {
      const closed = closedArea(file, ctx.lists, ctx.kind);
      const area = closed ||
        (ctx.approved.includes(file) ? null : openArea(file, ctx.lists, ctx.kind));
      if (area) {
        ctx.areas.push(area.name);
        found.push(takeOut(ctx, file, 'it is in a sensitive area',
          `${quote(shown(ctx, file))} is in the sensitive area ${quote(area.name)} ` +
          `(${quote(area.pattern)}). ${closed ? 'The fast track covers no such file.'
            : '## Track of the approved proposal does not list it.'}`));
      }
    }
  }

  // regular returns true when change is a file of one regular mode at both commits, with no
  // change of type or mode, else adds the finding and returns false.
  function regular(ctx, change, found) {
    const modes = [change.oldMode, change.mode].filter((mode) => !ZERO.test(mode));
    const link = modes.find((mode) => !MODES.has(mode));
    if (!change.utf8) {
      found.push(finding(`Rename ${quote(cut(change.file, 40))} to UTF-8 in the commits.`,
        'The name is not UTF-8, so the proof cannot match it against a pattern.'));
      return false;
    }
    if (change.status === 'T' || link) {
      found.push(takeOut(ctx, change.file, 'it is no regular file',
        `The commits change ${quote(shown(ctx, change.file))}, a link or a repository inside ` +
        'the checkout, or change its type.'));
      return false;
    }
    if (modes.length === 2 && change.oldMode !== change.mode) {
      found.push(takeOut(ctx, change.file, 'it changes the file mode',
        `The mode is ${change.oldMode} at the start commit and ${change.mode} at HEAD.`));
      return false;
    }
    return true;
  }

  // contents returns { before, after } of change as text, or null after a finding for a file
  // over MAX_FILE bytes.
  function contents(ctx, change, found) {
    const before = blob(ctx, change.oldBlob);
    const after = blob(ctx, change.blob);
    if (!before || !after) {
      found.push(takeOut(ctx, change.file, 'it is over 4 MiB',
        'The fast track proves a file of at most 4 MiB.'));
      return null;
    }
    return { before: before.toString('utf8'), after: after.toString('utf8') };
  }

  // whitespace reports whether the change from before to after only adds or removes white
  // space. A change inside a comment counts too, until a parser tells the comments apart.
  const whitespace = (before, after) => before !== after && stripped(before) === stripped(after);

  // whitespaceFinding returns the finding for a change of file that only adds or removes
  // white space.
  const whitespaceFinding = (ctx, file) => takeOut(ctx, file,
    'it only adds or removes white space',
    'A change that only adds or removes white space outside comments is no change of any ' +
    'kind of the fast track.');

  // notOfKind returns the finding for a path that matches no pattern of the kind.
  const notOfKind = (ctx, file, what, ...cause) => takeOut(ctx, file, `it is not ${what}`, ...cause);

  // documentProof adds the findings of the kind "a document": each touched path is a document.
  function documentProof(ctx, found) {
    const kind = 'a document';
    const { documents, instruction } = documentTests(ctx.lists);
    for (const file of ctx.paths) {
      if (!documents(file)) {
        found.push(notOfKind(ctx, file, 'a document file', instruction(file)
          ? `${quote(shown(ctx, file))} steers an agent, so it is no document, and a change to it ` +
            'takes the standard track.'
          : `The kind ${quote(kind)} changes documents only, and ${quote(shown(ctx, file))} ` +
            'matches no file pattern of that kind in short-path.json.'));
      }
    }
    for (const change of ctx.net) {
      if (late(ctx, found)) return;
      if (!documents(change.file) || !regular(ctx, change, found)) continue;
      const read = contents(ctx, change, found);
      if (read && whitespace(read.before, read.after)) {
        found.push(whitespaceFinding(ctx, change.file));
      }
    }
  }

  // VERSION matches a version in a line: the id of a commit or an image, or a number, with or
  // without dots, a v before it and a suffix, such as v4, 22-alpine or 1.2.3-rc.1.
  const VERSION = /\b(?:[0-9a-f]{64}|[0-9a-f]{40})\b|v?\d[\w.+-]*/gi;

  // versionMoved reports whether a line of after differs from a line of before in its version
  // alone. Any number counts as a version, so it proves only that the change has such a line.
  function versionMoved({ before, after }) {
    const [old, now] = [before, after].map((text) => new Set(text.split('\n')));
    const bare = (line) => line.replace(VERSION, '\0');
    const gone = new Set([...old].filter((line) => !now.has(line)).map(bare));
    return [...now].some((line) => !old.has(line) && gone.has(bare(line)));
  }

  // versionProof adds the findings of the kind "a version update": one changed line differs in its
  // version alone. White space alone may change, as a new formatter does. A later round, such as
  // the fix of a finding, can lack that line: then the change of the branch since branch_base
  // (ctx.cut) has it, and with no branch_base, as in the folder of another change request, the
  // proof asks for none.
  function versionProof(ctx, found) {
    const kind = 'a version update';
    let moved = false;
    for (const change of ctx.net) {
      if (late(ctx, found)) return;
      if (!regular(ctx, change, found)) continue;
      const read = contents(ctx, change, found);
      if (!read) continue;
      moved = moved || versionMoved(read);
    }
    if (moved || !ctx.cut) return;
    objects.verifyHistory({ ...ctx, base: ctx.head, merge: null, also: [ctx.cut.tree] });
    for (const change of fileChanges(ctx, ctx.cut.tree, ctx.head)) {
      if (late(ctx, found)) return;
      if ([change.oldMode, change.mode].some((mode) => !ZERO.test(mode) && !MODES.has(mode))) {
        continue;
      }
      const [before, after] = [change.oldBlob, change.blob]
        .map((sha) => (blob(ctx, sha) || '').toString('utf8'));
      if (versionMoved({ before, after })) return;
    }
    found.push(finding('Propose the standard track: no changed line differs in its version alone.',
      `The kind ${quote(kind)} needs one line that changes from one version to another and ` +
      'otherwise stays the same.'));
  }

  // filesProof adds the findings of a kind of fileRules, by its data alone: each touched path is a
  // document, a file of the list of the kind, or with listed one that ## Track lists. ctx.strays
  // counts the others.
  function filesProof(ctx, found) {
    const { listed, files } = fileRules(ctx.lists, ctx.kind);
    const passes = [...(listed ? ['files that ## Track lists'] : []), ...(files ? [files] : []),
      'documents'];
    const words = `${passes.slice(0, -1).join(', ')} and ${passes.at(-1)}`;
    const strays = new Set(ctx.paths.filter((file) =>
      outsideKind(file, ctx.lists, ctx.kind, ctx.approved.includes(file))));
    ctx.strays = strays.size;
    for (const file of strays) {
      found.push(takeOut(ctx, file, listed ? '## Track does not list it'
        : `it is not in the ${files} of the project`,
      `The kind ${quote(ctx.kind)} changes ${words} only.`));
    }
    for (const change of ctx.net) {
      if (late(ctx, found)) return;
      if (!strays.has(change.file)) regular(ctx, change, found);
    }
  }

  // blobs returns { before, after } of change as bytes, or null after a finding for a file
  // over MAX_FILE bytes.
  function blobs(ctx, change, found) {
    const before = blob(ctx, change.oldBlob);
    const after = blob(ctx, change.blob);
    if (!before || !after) {
      found.push(takeOut(ctx, change.file, 'it is over 4 MiB',
        'The fast track proves a file of at most 4 MiB.'));
      return null;
    }
    return { before, after };
  }

  // The fix of a problem that a proof of comments, text values or look values finds, by its
  // kind: a function of the quoted file name, the problem and the words of what may change.
  const PARSED_FIXES = {
    cut: (name) => `Cut ${name} to at most 1 MiB, or take it out of the commits.`,
    'line endings': (name) => `Restore the line endings of ${name} to those of the start commit.`,
    'byte order mark': (name) => `Restore the byte order mark of ${name} to that of the start ` +
      'commit.',
    parse: (name) => `Make ${name} parse at both commits.`,
    deep: (name) => `Propose the standard track: ${name} nests too deeply.`,
    closes: (name) => `Take the unmatched "}" out of ${name}: it closes the proof's wrapper.`,
    directive: (name) => `Take the change to a directive out of ${name}: a tool reads it.`,
    layout: (name, problem, what) => `Take the white space change out of ${name}: only ${what} may ` +
      'change.',
    code: (name, problem, what) => (problem.unknown
      ? `Propose the standard track: the class ${quote(cut(problem.unknown, 30))} is not a ` +
        'look-only class.'
      : `Take the change to code out of ${name}: only ${what} may change.`),
  };
  const MODE_OF = { 'a comment': 'comment', 'a text value in a code file': 'text',
    'a look-only change': 'look' };
  const WHAT = { comment: 'comments', text: 'text values', look: 'look values' };
  const NOUN = { comment: 'comment', text: 'text value', look: 'look' };

  // utf8 reports whether bytes are valid UTF-8 text.
  const decoder = new TextDecoder('utf-8', { fatal: true });
  function utf8(bytes) {
    try {
      decoder.decode(bytes);
      return true;
    } catch {
      return false;
    }
  }

  // notInstalled adds the finding of lack, a package or a file of the parsers that the machine
  // lacks (lib/proof-parsers.cjs) to prove file, once for each cause. With parsers.leave, the
  // file is left to the push step instead.
  function notInstalled(ctx, found, file, lack) {
    if (ctx.parsers.leave) {
      ctx.left.add(lack.here);
      return;
    }
    if (ctx.lacks.has(lack.cause)) return;
    ctx.lacks.add(lack.cause);
    ctx.stopped.push('a tool that the check needs is not installed on the machine');
    found.push(finding('Propose the standard track: the parsers are not installed.',
      `${lack.cause}, which the proof of ${quote(shown(ctx, file))} needs.`));
  }

  // parsedProof returns the proof of one of the three kinds that a parser proves: each changed
  // file by the parser plugin that reads it in the mode of the kind. A file that no plugin reads,
  // or that a grammar cannot read at the start commit, is a finding that says to propose the
  // standard track.
  function parsedProof(kind) {
    const mode = MODE_OF[kind];
    const unproven = (name) =>
      `Propose the standard track: ${name} has no ${NOUN[mode]} proof yet.`;
    return (ctx, found) => {
      const list = ctx.lists.plugins;
      const look = ctx.lists.kindData['a look-only change'];
      const tokenFiles = mode === 'look' ? look.token_files.map((one) => globRegExp(one)) : [];
      const { dir, grammars } = parsers.folders(ctx.env, ctx.parsers);
      const given = { dir, env: ctx.env, programs: ctx.programs };
      const { languages, lack: unread } = parsers.grammarsOf(list, mode, grammars);
      for (const change of ctx.net) {
        if (late(ctx, found)) return;
        if (!regular(ctx, change, found)) continue;
        const chosen = parsers.pluginFor(list, change.file, mode,
          tokenFiles.some((pattern) => pattern.test(change.file)), languages);
        // Without grammars.json, the proof cannot tell whether the file has a grammar.
        if (!chosen && !unread) {
          found.push(finding(fitted(shown(ctx, change.file), unproven),
            `The proof of ${quote(kind)} reads only ` +
            `${parsers.extensionsOf(list, mode, languages).join(', ')} ` +
            `files${mode === 'look' ? ' and design token files' : ''}.`));
          continue;
        }
        if (change.status !== 'M') {
          found.push(takeOut(ctx, change.file,
            `it is ${change.status === 'A' ? 'a new' : 'a deleted'} file`,
            `The kind changes ${WHAT[mode]} in files that exist at the start commit and at HEAD.`));
          continue;
        }
        const lack = chosen
          ? parsers.missing(chosen.plugin, chosen.variant, given, chosen.grammar) : unread;
        if (lack) {
          notInstalled(ctx, found, change.file, lack);
          continue;
        }
        const read = blobs(ctx, change, found);
        if (!read) continue;
        if (!utf8(read.before) || !utf8(read.after)) {
          found.push(finding(fitted(shown(ctx, change.file), (name) =>
            `Propose the standard track: ${name} is not valid UTF-8.`),
          `The proof of ${quote(kind)} reads UTF-8 text only.`));
          continue;
        }
        if (whitespace(read.before.toString('utf8'), read.after.toString('utf8'))) {
          found.push(whitespaceFinding(ctx, change.file));
          continue;
        }
        const problems = parsers.change({ ...chosen, mode, before: read.before,
          after: read.after, data: parsers.dataOf(chosen.plugin, mode, ctx.lists.kindData),
          given, deadline: ctx.deadline });
        for (const problem of problems) {
          const key = problem.closes ? 'closes' : problem.deep ? 'deep' : problem.fix;
          const fix = problem.start && chosen.grammar ? unproven
            : (name) => PARSED_FIXES[key](name, problem, WHAT[mode]);
          found.push(finding(fitted(shown(ctx, change.file), fix), problem.cause));
        }
      }
    };
  }

  // The proofs by kind, but of the kinds that filesProof proves. Each takes the context and the
  // list of findings.
  const PROOFS = {
    'a document': documentProof,
    'a text that the product shows': (ctx, found) => text.productTextProof(ctx, found, {
      blob, blobs, late, left: objects.left, contents, regular, whitespace, whitespaceFinding,
      notOfKind, notInstalled, takeOut, shown, fitted, finding,
    }),
    'a comment': parsedProof('a comment'),
    'a text value in a code file': parsedProof('a text value in a code file'),
    'a look-only change': parsedProof('a look-only change'),
    'a version update': versionProof,
  };

  // prove returns { findings, count, left }: the findings of the commits since the start commit of
  // the checkout at cwd, proved against kind with the lists of the track, the count of the paths
  // that they touch, and left, the lines that say what the machine lacks to prove a file that the
  // proof left to the push step, with parsers.leave. It also returns strays, the count of the paths
  // that filesProof finds outside the kind, with a path in a sensitive area areas, the name of the
  // area of each such finding, and with no commit since the start
  // commit, empty: true. With no such commit, branch true, a folder that is not a source folder and
  // a qory.branch_base, it proves the paths that the tree of HEAD changes from the tree of
  // branch_base instead, the change that an earlier run committed, and returns already: true. When
  // the proof could not finish, stopped has each reason as a clause in plain words for a member: no
  // time left, a parser that is not installed, a git that is too old, or too many files. The start
  // commit is base, a full commit id, when given, else qory.start_commits of the inputs.json at
  // inputs; with both, they must be the same. A missing or bad input throws Missing. folder is the
  // folder of the run whose branch_base counts, as readStart of lib/start.cjs takes it: '.', the
  // working folder, by default, and approved has each path of it that ## Track lists
  // (lib.trackPaths). A test gives parsers.dir and parsers.grammars, the folders that
  // parsers.folders else reads from inputs.json of the harness home. caller is the io of the verb
  // or the Context of the check, which startIn of lib/start.cjs reads the session from.
  function prove({ cwd, env, inputs, base: given, kind, lists, parsers: where = {},
    limits: bound = {}, folder = '.', branch = true, locked = () => [],
    before = () => [], approved = [], caller = {} }) {
    if ((inputs === undefined || inputs === null) && !given) {
      throw new Missing('Give --inputs, or --base, to say where the commits of the run start.',
        ['The proof reads the start commit from qory.start_commits of inputs.json, or from ' +
          '--base, the start commit that qory gives its push step.']);
    }
    const start = starts.readStart(cwd, inputs === null ? undefined : inputs, env, undefined,
      undefined, folder);
    const top = git.top(Missing, cwd, env);
    const head = git.head(top, env);
    if (!head) throw new Missing('Commit the change first: the checkout has no commit.');
    const io = { cwd, env, plugin: caller.plugin, walled: caller.walled };
    const base = starts.baseOf(io, 'the proof', { top, commit: head }, given, start);
    const cut = branch && !start.source ? start.branchBase : null;
    const merge = git.baseMerge(top, env, start.merge);
    const found = [];
    // The proof needs git 2.44 or later: GIT_NO_LAZY_FETCH, which stops a partial clone from
    // fetching a missing object, is older than that in no git.
    const version = /git version (\d+)\.(\d+)/.exec(
      git.git(top, ['--version'], { env }).stdout || '');
    if (!version || Number(version[1]) < 2 || (Number(version[1]) === 2 &&
      Number(version[2]) < 44)) {
      found.push(finding('Propose the standard track: the git of this machine is older than 2.44.',
        `The proof needs git 2.44 or later, and the machine has ${version ? version[0] : 'no git'}.`));
      return { findings: found, count: 0, left: [],
        stopped: ['the git of the machine is older than the check needs'] };
    }
    const limits = { files: bound.files || MOST_FILES, ms: bound.ms || BUDGET_MS };
    const deadline = Date.now() + limits.ms;
    try {
      objects.verifyHistory({ top, env, base, head, merge, deadline });
      return proveRange({ top, env, base, merge, head, kind, lists, where, found, limits,
        deadline, cut, locked, before, approved });
    } catch (error) {
      if (error instanceof Missing && /ETIMEDOUT/.test(error.message)) {
        found.push(finding('Propose the standard track: the proof ran out of time.',
          `The proof takes at most ${limits.ms / 1000} s for all the files of a change.`));
        return { findings: found, count: 0, left: [] };
      }
      if (!(error instanceof objects.Forged)) throw error;
      // A partial clone lacks objects, and the proof fetches nothing: say what it is.
      const partial = git.git(top, ['config', '--get-regexp',
        '^(remote\\..*\\.promisor|extensions\\.partialclone)$'], { env }).status === 0;
      if (partial && /missing|cannot be read/.test(error.why)) {
        found.push(finding('Propose the standard track: the checkout has objects missing.',
          'The checkout has objects missing: it is a partial clone, and the proof fetches no ' +
          'object.'));
        return { findings: found, count: 0, left: [] };
      }
      found.push(finding('Rewrite the history: an object of the repository does not match its id.',
        `The ${error.message.replace(/^object ([0-9a-f]{12})[0-9a-f]*/, 'object $1')}, so the ` +
        'repository was changed by hand.'));
      return { findings: found, count: 0, left: [] };
    }
  }

  // proveRange proves the commits from base to head, once the objects that it reads match their
  // ids; it throws Forged for a blob that does not. With no commit since base, it proves the
  // change from the tree of cut, the branch_base of prove, when given.
  function proveRange({ top, env, base, merge, head, kind, lists, where, found, limits,
    deadline, cut, locked, before, approved }) {
    const left = () => Math.max(1000, deadline - Date.now());
    const since = git.changedSince(Missing, top, env, base, head, left(), merge);
    const commits = merge ? git.commitsSince(Missing, top, env, base, head, merge, left()) : [];
    const merged = commits.some(({ from }) => from[0] === merge.start ||
      merge.unfinished.has(from[0]));
    // The checkout and branch_base can have no history (depth 1), so the proof compares the
    // two trees. After a merge of the base, branch_base is the merged base.
    const tree = !since.length && !merged && cut ? cut.tree : null;
    if (tree) objects.verifyHistory({ top, env, base: head, head, also: [tree], deadline });
    const paths = tree ? git.treeChanges(Missing, top, env, tree, head, left()) : since;
    const mark = tree ? { already: true } : {};
    const ctx = { top, env, base: tree || base, merge, merged, commits, head, paths, lists,
      kind, approved, cut, already: Boolean(tree),
      values: secrets.secretValues(env), net: null, left: new Set(), limits, deadline,
      spent: false, areas: [], strays: 0, stopped: [],
      parsers: { ...where, leave: Boolean(where.leave) },
      programs: new Map(), lacks: new Set() };
    // A locked check that the change adds, changes or deletes counts only for the sensitive areas.
    const checks = lockedOnly(ctx, locked, before);
    const own = paths.filter((file) => !checks.has(file));
    // A resolution may change nothing from the merge that qory started.
    if (!own.length && !merged) {
      found.push(finding('Commit the change of the fast track: the commits since the base ' +
        'change no file.', `HEAD is ${head.slice(0, 12)}, the start commit is ` +
        `${base.slice(0, 12)}, and no commit lies between them.`));
      return { findings: found, count: 0, left: [], empty: true, checks: checks.size };
    }
    if (own.length > limits.files) {
      found.push(finding('Propose the standard track: the change has too many files.',
        `The change touches ${own.length} files, and the fast track proves at most ` +
        `${limits.files}.`));
      return { findings: found, count: own.length, left: [], ...mark,
        stopped: [`the change has ${own.length} files, and the check reads at most ` +
          `${limits.files}`] };
    }
    sensitive(ctx, found);
    ctx.paths = own;
    if (!lists.kinds.includes(kind)) {
      found.push(finding('Propose the standard track: the fast track has no such kind.',
        `The kind ${quote(kind)} is none of the kinds that short-path.json and qory.yaml ` +
        'leave to the fast track.'));
      return { findings: found, count: own.length, left: [], areas: ctx.areas,
        stopped: ctx.stopped, ...mark };
    }
    ctx.net = netChanges(ctx).filter((one) => !checks.has(one.file));
    (fileRules(lists, kind) ? filesProof : PROOFS[kind])(ctx, found);
    return { findings: found, count: own.length, left: [...ctx.left], areas: ctx.areas,
      strays: ctx.strays, stopped: ctx.stopped, ...mark };
  }

  // proveTrack returns what prove returns, for the commits of the fast track of track, as
  // proposalTrack returns it, in each folder that it changes: '.', the working folder, as prove
  // proves it from cwd with base, and each lasting folder of the run of inputs whose name a
  // changed file of ## Track has before its path (lib.trackFolders), from its checkout as
  // namedFolder of lib/start.cjs finds it, with its start commit, and branch and caller as prove
  // takes them.
  // A folder whose result is empty counts as none while another one has a change: the result
  // is empty only when none has, and has already: true when each folder that counts has it.
  // A finding of another folder ends with the line "In the folder <name>.".
  function proveTrack({ cwd, env, inputs, base, track, parsers: where, branch, caller }) {
    const given = { env, inputs, kind: track.kind, lists: track.lists, parsers: where, branch,
      caller };
    const got = inputs ? readQory(cwd, inputs, env) : { problem: true };
    const lasting = got.problem ? null : lib.lastingFolders(got.qory);
    const names = lasting ? lib.trackFolders(track.change, lasting) : [];
    const all = [{ name: '.', done: prove({ ...given, cwd, base, locked: track.locked,
      before: track.before,
      approved: lib.trackPaths(track.change) }) },
      ...names.map((name) => {
        const place = starts.namedFolder({ cwd, env }, inputs, name, 'the proof');
        return { name, done: prove({ ...given, cwd: place.cwd, folder: place.folder,
          approved: lib.trackPaths(track.change, name) }) };
      })];
    const some = all.filter((one) => one.done.empty !== true);
    if (all.length === 1 || !some.length) return all[0].done;
    return {
      findings: some.flatMap(({ name, done }) => done.findings
        .map((one) => (name === '.' ? one : `${one}\nIn the folder ${name}.`))),
      count: some.reduce((sum, one) => sum + one.done.count, 0),
      left: [...new Set(some.flatMap((one) => one.done.left))],
      areas: some.flatMap((one) => one.done.areas || []),
      strays: some.reduce((sum, one) => sum + (one.done.strays || 0), 0),
      stopped: some.flatMap((one) => one.done.stopped || []),
      ...(some.every((one) => one.done.already) ? { already: true } : {}),
    };
  }

  // fixes returns the lines of a Missing: its message and its lines after it.
  const fixes = (error) => [error.message, ...(error.more || [])];

  // checkTrack adds to run the findings of the proof, for a check that runs in a session: in
  // check and end, in a checkout with the inputs of the run, when the run is on the fast track
  // (proposalTrack). Without --inputs, the run has no track, so the check runs no proof. It
  // does nothing in push, where the working folder is the store of the push, and in end
  // --offline, which runs no program.
  function checkTrack(run) {
    const context = run.context;
    if (context.mode !== 'check' || context.offline || !context.workingFolder) return;
    try {
      // shortcut: with an empty start_artifacts, end reads its proposal from the outbox, which
      // has none, so it runs no fast-track proof, replace when end reads the artifact folder of
      // the session.
      // The environment of the verb, which checkFiles gives the context, not process.env.
      const { env } = context;
      let source = context;
      const start = context.inputs
        ? starts.readStart(context.workingFolder, context.inputs, env) : null;
      if (start && start.artifacts) {
        source = new Context(start.artifacts, 'check', env.HOME, start.artifacts);
        source.inputs = context.inputs;
        source.workingFolder = context.workingFolder;
        source.plugin = context.plugin;
      }
      const track = proposalTrack(source, start && start.track, { plugin: context.plugin, env,
        cwd: context.workingFolder, home: env.HOME, spawn: context.spawn,
        walled: context.walled, registry: () => lib.registryOf(context.plugin) }, 'check');
      if (!track || !track.fast) return;
      run.did('proof of the fast track');
      const done = proveTrack({ cwd: context.workingFolder, env, inputs: context.inputs, track,
        parsers: { leave: true }, caller: context });
      for (const one of done.findings) run.find(one);
      // The push step proves the files that need a parser that this machine lacks.
      if (done.left.length) {
        process.stderr.write(`Run the push step: it proves ${quote(track.kind)}.\n` +
          `${done.left.map((line) => `  ${line}.\n`).join('')}`);
      }
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      run.find(fixes(error).join('\n'));
    }
  }

  return { prove, proveTrack, proposalTrack, checkTrack };
};

module.exports.MAX_FILE = MAX_FILE;
