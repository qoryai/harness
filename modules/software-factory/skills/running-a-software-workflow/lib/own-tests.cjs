// Whether two locks check a criterion with the same tests of its own, although its check file
// changed: a check file can have the tests of several criteria. A lock has the SHA-256 of a
// check file and no test names, and a result has the names of tests and no code, so the only
// link from a criterion to its tests is their title, which starts with its id ("AC-4: each
// ..."), as writing-acceptance-checks asks. The tests of other criteria are cut out as text, for
// any language. A change of comments alone in the rest is no change, as the proof of the kind "a
// comment" of the fast track shows it (lib/proof-parsers.cjs). Every doubt counts as changed, so
// that no change of a check goes unrecorded.
'use strict';

const crypto = require('node:crypto');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');

const git = require('./git.cjs');
const { spelled, KEPT, RESULT } = require('./kept-checks.cjs');

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// The members that two checks of one criterion have to share. The results tell how a run of
// the whole file ended, and the SHA-256 is of the whole file.
const SAME = KEPT.filter((key) => key !== 'sha256' && !RESULT.includes(key));
// The start of a test: one name, such as test, it or t.Run, and a title that starts with a
// criterion id and a colon.
const TITLE = /^(\s*@?[\w.$]+\s*\(?\s*)(["'`])(ac-[1-9][0-9]*):/i;
// A name or an option that makes a test tool skip every other test.
const ONLY = /\.only\b|\bonly\s*:|\b(?:fit|fdescribe|fcontext)\b|\bfocus/i;
// The lines that can have a test of a criterion below them: a call with a title, as describe
// is, a test function and a class. In any other block, such as a helper or a condition, the
// lines are shared code.
const AROUND = new RegExp('^\\s*(?:@?[\\w.$]+\\s*\\(?\\s*["\'`]|' +
  '(?:\\w+\\s+)*(?:func|function|fun|def)\\s+test|(?:\\w+\\s+)*class\\s)', 'i');
const CLOSER = /^\s*(?:[)\]}]|end\b)/;
// The last line of a call with no more code after it. A plain number as the last argument is the
// time-out of that test.
const CLOSED = /^[\s)\]}]*(?:,\s*\d[\d_]*\s*\)[\s)\]};,]*|[;,][\s)\]};,]*)?$/;
// A mock of a module, which a test tool such as vitest moves to the top of the file.
const MOCK = /\.mock\s*\(/;
// The name of a file that a tool loads by the name of its folder, or, for conftest, by itself.
const ENTRY = /^(?:index|__init__|mod|conftest)$/i;
const STRINGS = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g;

const indentOf = (line) => /^\s*/.exec(line)[0].length;
const idOf = (line) => (TITLE.exec(line) || [])[3]?.toLowerCase();

// endOf returns the index of the last line of the block that starts at line at: the lines
// with a deeper indent and the line that closes it. It returns at when no line follows.
function endOf(lines, at) {
  const indent = indentOf(lines[at]);
  let end = at;
  for (let next = at + 1; next < lines.length; next += 1) {
    if (!lines[next]) continue;
    if (indentOf(lines[next]) > indent) {
      end = next;
      continue;
    }
    return indentOf(lines[next]) === indent && CLOSER.test(lines[next]) ? next : end;
  }
  return end;
}

// whole reports whether lines are one call: the brackets that the first line leaves open close
// on the last line, with no other code there, and not before, or a block of do and end.
function whole(lines) {
  if (lines.length < 2) return false;
  let open = 0;
  for (const [at, line] of lines.entries()) {
    const code = line.replace(STRINGS, '');
    open += (code.match(/[([{]/g) || []).length - (code.match(/[)\]}]/g) || []).length;
    if (at === 0 && open === 0 && /\bdo(?:\s*\|[^|]*\|)?$/.test(code)) {
      return /^\s*end$/.test(lines.at(-1));
    }
    if (open <= 0) return open === 0 && at === lines.length - 1 && CLOSED.test(line);
  }
  return false;
}

// sharedText returns text without the tests of the criteria other than id, or null when the
// text does not tell which tests are those of id. What is left has the tests of id and all
// code that they share with others: imports, constants, helpers, set-up blocks.
// shortcut: a value that the test of another criterion leaves behind, such as a module variable
// it sets, is not seen; replace it when a parser plugin lists the tests of a file.
function sharedText(text, id) {
  const lines = text.split('\n').map((line) => line.trimEnd());
  const own = new RegExp(`\\b${id}\\b`, 'i');
  const left = [];
  let found = false;
  for (let at = 0; at < lines.length; at += 1) {
    const title = idOf(lines[at]);
    if (title === undefined) {
      left.push(lines[at]);
      continue;
    }
    const end = endOf(lines, at);
    const block = lines.slice(at, end + 1);
    if (title === id) {
      // A step that a test of id names by another criterion is part of that test.
      found = true;
      left.push(...block);
      at = end;
      continue;
    }
    let indent = indentOf(lines[at]);
    for (let above = at - 1; above >= 0 && indent > 0; above -= 1) {
      if (!lines[above] || indentOf(lines[above]) >= indent) continue;
      if (!AROUND.test(lines[above])) return null;
      indent = indentOf(lines[above]);
    }
    if (!whole(block) || block.some((line) => own.test(line) || MOCK.test(line) ||
      ONLY.test(line.replace(STRINGS, '')))) return null;
    at = end;
  }
  return found ? left.filter(Boolean).join('\n') : null;
}

// The factory takes the library of the core checks.
module.exports = (lib) => {
  const parsers = require('./proof-parsers.cjs')(lib);

  // The files that naming found, by the io of the call, and there by commit and name.
  const searches = new WeakMap();

  // naming returns the files of commit that have name in their text, or null when git fails. The
  // search reads the whole tree, so each call of the end check makes it once per commit and name.
  function naming(io, commit, name) {
    if (!searches.has(io)) searches.set(io, new Map());
    const [known, key] = [searches.get(io), `${commit}:${name}`];
    if (!known.has(key)) {
      const ran = git.git(io.cwd, ['grep', '-l', '-z', '-a', '-i', '-F', '--full-name',
        '--no-color', '--no-recurse-submodules', '-e', name, commit, '--', ':/'],
      { env: io.env, magic: true });
      known.set(key, ran.error || ran.status !== 0 ? null : ran.stdout.split('\0')
        .filter(Boolean).map((entry) => entry.slice(commit.length + 1)));
    }
    return known.get(key);
  }

  // onlyOthers reports whether, at the commits of both locks, old and now, the files that have the
  // base name of one, without its extension, are check files of other criteria than id, at least
  // one, besides one itself. A helper, a config or a check of id that names it counts, and so does
  // a check file that the check of id names (named), and a file that nothing names or that ENTRY
  // matches.
  // shortcut: a check that loads a folder without the names of its files is not seen, nor one that
  // reaches the helper through two other check files; replace it when a result reader or a parser
  // plugin lists what a test file uses.
  function onlyOthers(io, old, now, one, id, named) {
    const { name } = path.posix.parse(one);
    if (ENTRY.test(name)) return false;
    return [old, now].every((data) => {
      const files = (own) => new Set(data.checks.filter((check) => isObject(check) &&
        check.repository === undefined && (String(check.criterion).toLowerCase() === id) === own)
        .map((check) => spelled(check).path));
      const [mine, others] = [files(true), files(false)];
      const found = (naming(io, data.commit, name) || []).filter((file) => file !== one);
      return found.length > 0 &&
        found.every((file) => others.has(file) && !mine.has(file) && !named(file));
    });
  }

  // support returns the files, other than file, that can change what the tests of file check
  // and that differ between the lock data old and now: each file in the folder of file, but a
  // file that the Files cells of the build plan name (put_back.keep), or one below a folder that
  // they name when only checks of other criteria than id name it (onlyOthers), and each file that a
  // freeze of the step checks committed, wherever it is. The file of another check of a lock
  // is one only when texts, the two texts of file, have its base name without the extension.
  // shortcut: a check file that shares its helpers without an import, as in one Go package, is
  // not seen; replace it when a result reader or a parser plugin lists what a test file uses.
  function support(io, old, now, file, texts, id) {
    const folder = path.posix.dirname(file);
    const putBack = isObject(now.step_manifest) ? now.step_manifest.put_back : null;
    const keep = isObject(putBack) && Array.isArray(putBack.keep) ? putBack.keep : [];
    const kept = new Set(keep.filter(isObject).map((one) => one.path));
    const planned = (one) => keep.some((place) => isObject(place) &&
      place.repository === undefined && one.startsWith(`${place.path}/`));
    const named = (one) => texts.some((text) => text.includes(path.posix.parse(one).name));
    const near = git.treeChanges(lib.Missing, io.cwd, io.env, old.commit, now.commit)
      .filter((one) => (folder === '.' || one.startsWith(`${folder}/`)) && !kept.has(one) &&
        !(planned(one) && onlyOthers(io, old, now, one, id, named)));
    const written = git.ok(lib.Missing, io.cwd, ['log', '--format=', '--name-only', '-z',
      '--no-renames', '--ignore-submodules=none', '--grep=^checks$',
      `${old.commit}..${now.commit}`], 'Run the check again', { env: io.env })
      .split('\0').map((one) => one.trim()).filter(Boolean);
    const checks = new Set([...old.checks, ...now.checks].filter((one) => isObject(one) &&
      one.repository === undefined).map((one) => spelled(one).path));
    return [...near, ...written].filter((one) => one !== file &&
      (!checks.has(one) || named(one)));
  }

  // sameCode reports whether before and after, two texts of file, differ in comments alone, by
  // the parser plugin of the file, which keeps a directive such as `// @vitest-environment` as
  // code. A file that no plugin reads or that does not parse, and a package that the machine
  // lacks, tell nothing.
  function sameCode(io, file, before, after) {
    if (before === after) return true;
    const mode = 'comment';
    const list = parsers.plugins(io.plugin);
    const { dir, grammars } = parsers.folders(io.env);
    const given = { dir, env: io.env, programs: new Map() };
    const { languages } = parsers.grammarsOf(list, mode, grammars);
    const chosen = parsers.pluginFor(list, file, mode, false, languages);
    if (!chosen || parsers.missing(chosen.plugin, chosen.variant, given, chosen.grammar)) {
      return false;
    }
    return !parsers.change({ ...chosen, mode, before: Buffer.from(before),
      after: Buffer.from(after), data: parsers.dataOf(chosen.plugin, mode, null), given,
      deadline: io.until }).length;
  }

  // textOf returns the text of the file of check in the commit of the lock data, or null when
  // the checkout lacks it, it has other bytes than the lock, or it is no valid UTF-8.
  function textOf(io, data, check) {
    const ran = git.git(io.cwd, ['cat-file', 'blob', `${data.commit}:${check.path}`],
      { env: io.env, raw: true });
    if (ran.error || ran.status !== 0 ||
      crypto.createHash('sha256').update(ran.stdout).digest('hex') !== check.sha256) return null;
    const text = ran.stdout.toString('utf8');
    return Buffer.from(text).equals(ran.stdout) ? text : null;
  }

  // sameTests reports whether check, of the lock data now, checks its criterion with the
  // tests of was, a check of the lock data old: only tests of other criteria and comments
  // changed in their file. A file of a further repository, and a commit that the checkout
  // lacks, tell nothing.
  function sameTests(io, old, now, was, check) {
    const [before, after] = [spelled(was), spelled(check)];
    if (after.repository !== undefined || !git.COMMIT.test(String(old.commit)) ||
      !git.COMMIT.test(String(now.commit)) ||
      !SAME.every((key) => isDeepStrictEqual(before[key], after[key]))) return false;
    const texts = [textOf(io, old, before), textOf(io, now, after)];
    if (texts.includes(null)) return false;
    const id = String(check.criterion).toLowerCase();
    const [shared, later] = texts.map((text) => sharedText(text, id));
    if (shared === null || later === null) return false;
    try {
      return !support(io, old, now, after.path, texts, id).length &&
        sameCode(io, after.path, shared, later);
    } catch (error) {
      if (error instanceof lib.Missing) return false;
      throw error;
    }
  }

  return { sameTests };
};

// For the test of the text rules.
module.exports.sharedText = sharedText;
