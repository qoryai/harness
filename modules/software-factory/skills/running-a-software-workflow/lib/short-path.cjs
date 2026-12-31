// The lists of the fast track: the id of the track, the kinds and the sensitive areas of
// short-path.json in this skill's folder, each area with its name and the file patterns of
// its files, the changes that a repository makes to them, and the match of a file against the
// patterns. kind_data of short-path.json has the data of each kind but a comment: the file
// patterns of a document, the file patterns and placeholders of a text that the product shows,
// the display positions of a text value in a code file and the tables of a look-only change. The
// other kinds have these members:
// - may_touch: the sensitive areas that the kind may touch, in the files that ## Track lists. With
//   any_file, it only says which files with no extension are files, as openByName reads it;
// - any_file: a changed file of any sort passes, also in a sensitive area, and ## Track need not
//   list it;
// - listed: the proof of the kind reads the paths of the changed files alone. A document passes,
//   with true a file that ## Track lists, and a file of the list files;
// - files: the name of a list of file_lists of short-path.json, such as tests;
// - needs_tests: the project's checks run before the commit, and a project with no test command
//   does not pass them;
// - fails_first: at least one acceptance check fails before the change;
// - reverse: the change is the reverse of the commits that ## Track has in double quotes
//   (undoneCommits).
// trackLine reads the first line of ## Track of a proposal.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

// A character that no name or pattern of an area contains: the one rule of the characters of a
// string, as extensions.schema.json writes it.
const REFUSED = require('./refused.cjs');
const { COMMIT } = require('./git.cjs');
const { FOLDER_NAME } = require('./start.cjs');

module.exports = (lib) => {
  const {
    blank, extensionsFix, factoryExtensions, isObject, jsonKind, lines, Missing, quote, sections,
  } = lib;

  const FILE = path.join(__dirname, '..', 'short-path.json');

  // expansions returns each text that the braces of pattern give, such as a/x and b/x for
  // {a,b}/x, or throws an Error for braces that globRegExp cannot read or an empty
  // alternative.
  function expansions(pattern) {
    let out = [''];
    let at = 0;
    while (at < pattern.length) {
      const open = pattern.indexOf('{', at);
      const close = pattern.indexOf('}', at);
      if (close >= 0 && (open < 0 || close < open)) {
        throw new Error('it has } with no { before it');
      }
      if (open < 0) break;
      const end = pattern.indexOf('}', open);
      if (end < 0) throw new Error('it has { with no } after it');
      if (pattern.indexOf('{', open + 1) >= 0 && pattern.indexOf('{', open + 1) < end) {
        throw new Error('it has a brace inside braces');
      }
      const before = pattern.slice(at, open);
      const choices = pattern.slice(open + 1, end).split(',');
      if (choices.includes('')) throw new Error('it has an empty alternative in braces');
      out = out.flatMap((head) => choices.map((choice) => `${head}${before}${choice}`));
      at = end + 1;
    }
    return out.map((head) => `${head}${pattern.slice(at)}`);
  }

  // globRegExp returns the regular expression of a file pattern, a glob from the repository
  // root, or throws an Error with the reason that the pattern cannot be read:
  // - `**` as a whole part between slashes, at the start or in the middle, matches any number
  //   of folders, none included; at the end, after a slash, it matches any path below;
  // - `*` matches any characters except a slash, and `?` one such character, a dot included;
  // - `{a,b}` matches one of its alternatives, which have no braces and no `**`;
  // - any other character matches itself.
  // It matches a path without regard to case, so that `Auth/` is in the area of `**/auth/**`.
  // A pattern that no ref of a file matches once plainRef reads it is refused: one that starts
  // with / or ./, ends with /, has \, an empty part (//), a part . or .. (such as /./, /../ or
  // a leading ../), also in a path that its braces give, an empty alternative, or [ or ],
  // which areaOf would read as the characters themselves.
  function globRegExp(pattern) {
    if (typeof pattern !== 'string' || !pattern) throw new Error('it is empty');
    if (pattern.startsWith('/')) throw new Error('it starts with /');
    if (pattern.startsWith('./')) throw new Error('it starts with ./');
    if (pattern.endsWith('/')) throw new Error('it ends with /: write <folder>/** for its files');
    if (pattern.includes('\\')) throw new Error('it has \\');
    if (pattern.includes('//')) throw new Error('it has //');
    if (/[[\]]/.test(pattern)) throw new Error('it has [ or ], which no pattern supports');
    // Each path that the braces give is checked by its parts, so that {.,src}/auth/** or
    // {a/,b}/x is refused as ./auth/** and a//x are.
    for (const one of expansions(pattern)) {
      const parts = one.split('/');
      if (parts.includes('')) throw new Error('it has an alternative that leaves an empty part');
      if (parts.some((part) => part === '.' || part === '..')) {
        throw new Error('it has a part . or ..');
      }
    }
    let out = '';
    let brace = false;
    for (let at = 0; at < pattern.length; at += 1) {
      const char = pattern[at];
      if (char === '*' && pattern[at + 1] === '*') {
        const whole = (at === 0 || pattern[at - 1] === '/') &&
          (at + 2 === pattern.length || pattern[at + 2] === '/');
        if (!whole || brace) throw new Error('it has ** that is not a whole part between slashes');
        if (at + 2 === pattern.length) {
          out += '.+';
          at += 1;
        } else {
          out += '(?:[^/]*/)*';
          at += 2;
        }
      } else if (char === '*') {
        out += '[^/]*';
      } else if (char === '?') {
        out += '[^/]';
      } else if (char === '{') {
        if (brace) throw new Error('it has a brace inside braces');
        brace = true;
        out += '(?:';
      } else if (char === '}') {
        if (!brace) throw new Error('it has } with no { before it');
        brace = false;
        out += ')';
      } else if (char === ',' && brace) {
        out += '|';
      } else {
        out += char.replace(/[\\^$.|+()[\]{}]/, '\\$&');
      }
    }
    if (brace) throw new Error('it has { with no } after it');
    return new RegExp(`^${out}$`, 'iu');
  }

  // plainRef returns a ref of sources.json as a path from the repository root: each \ a /,
  // each part . left out, such as in .github/./dependabot.yml, each run of / one /, and a
  // leading / left out.
  function plainRef(ref) {
    return ref.replace(/\\/g, '/').replace(/(^|\/)\.(?=\/|$)/g, '$1').replace(/\/{2,}/g, '/')
      .replace(/^\//, '');
  }

  // folderRef reports whether a ref of sources.json is or may be a folder. sources.json and
  // the pulled artifacts contain no file, so push and end --offline cannot look the ref up:
  // every check reads only the ref. A ref names one file only when its last part has a name
  // and an extension, such as en.json or .env.production. A ref that ends with / or \, that
  // plainRef reads as nothing, or whose last part has no extension, such as src, .github or
  // Dockerfile, may be a folder, so the fast track refuses it.
  function folderRef(ref) {
    if (/[\\/]$/.test(ref)) return true;
    const last = plainRef(ref).split('/').pop();
    return !/^.+\.[^.]+$/.test(last);
  }

  // areaOf returns the first area of areas, and its first pattern, that file matches, as
  // { name, pattern }, or null. file is a ref of sources.json, which plainRef reads. The fast
  // track refuses a ref that may be a folder, as folderRef reads it, so only the ref itself
  // is matched. except of an area of short-path.json has, by a pattern of the area, the files that
  // this pattern does not match, such as a page of a legal topic. Another pattern still does, and
  // a file that steers an agent is never such a file.
  function areaOf(file, areas) {
    const plain = plainRef(file);
    const matches = (pattern) => globRegExp(pattern).test(plain);
    for (const { name, patterns, except = {} } of areas) {
      const found = patterns.find((pattern) => matches(pattern) &&
        (!(except[pattern] || []).some(matches) || documentTests(MODULE).instruction(plain)));
      if (found) return { name, pattern: found };
    }
    return null;
  }

  // FOLDER is the end of a pattern of the files of a folder, such as `**/api/**`. Any other
  // pattern ends in the name of a file.
  const FOLDER = /(^|\/)\*\*$/;
  const named = (areas) => areas.map((area) => ({ ...area,
    patterns: area.patterns.filter((pattern) => !FOLDER.test(pattern)) }));

  // mayTouch returns the names of the areas that kind may touch: may_touch of its kind_data.
  const mayTouch = (lists, kind) => (lists.kindData[kind] || {}).may_touch || [];

  // openArea returns the area that kind may touch and that file is in, as areaOf returns it, a
  // pattern of a file name before one of a folder, or null.
  function openArea(file, lists, kind) {
    const areas = lists.areas.filter((area) => mayTouch(lists, kind).includes(area.name));
    return areaOf(file, [...named(areas), ...areas]);
  }

  // openByName reports whether a pattern of a file name, such as `**/package.json`, puts file in
  // an area that kind may touch: such a ref is a file, also with no extension, as Dockerfile.
  function openByName(file, lists, kind) {
    const open = openArea(file, lists, kind);
    return Boolean(open) && !FOLDER.test(open.pattern);
  }

  // closedArea returns the area that file is in and that kind may not touch, as areaOf returns
  // it, or null, as for each file of a kind with any_file. With openByName, a pattern of a folder,
  // such as `**/api/**`, closes nothing.
  function closedArea(file, lists, kind) {
    if (kindIs(lists, kind, 'any_file')) return null;
    const areas = lists.areas.filter((area) => !mayTouch(lists, kind).includes(area.name));
    return areaOf(file, openByName(file, lists, kind) ? named(areas) : areas);
  }

  // documentTests returns { documents, instruction }, which report whether a file is a document,
  // by the file patterns of the kind "a document", and whether it is one of the files that the
  // kind excludes, the files that steer an agent.
  function documentTests(lists) {
    const data = lists.kindData['a document'];
    const patterns = data.files.map((pattern) => globRegExp(pattern));
    const excluded = data.exclude.map((pattern) => globRegExp(pattern));
    const instruction = (file) => excluded.some((pattern) => pattern.test(file));
    return { instruction, documents: (file) => patterns.some((pattern) => pattern.test(file)) &&
      !instruction(file) };
  }

  // kindIs reports whether member, any_file, needs_tests, fails_first or reverse, is true for kind.
  const kindIs = (lists, kind, member) => (lists.kindData[kind] || {})[member] === true;

  // fileRules returns { listed, files } of a kind whose proof reads the paths of the changed files
  // alone: whether a file that ## Track lists passes, and the name of its list of files, or null.
  // It returns null for any other kind.
  function fileRules(lists, kind) {
    const data = lists.kindData[kind] || {};
    return typeof data.listed === 'boolean'
      ? { listed: data.listed, files: data.files || null } : null;
  }

  // inFileList reports whether file matches a pattern of the list name of file_lists and steers no
  // agent. Upper and lower case count: FooTest.java is a test, and Latest.java is none.
  const inFileList = (file, lists, name) => !documentTests(lists).instruction(file) &&
    lists.fileLists[name].some((pattern) => new RegExp(globRegExp(pattern).source, 'u').test(file));

  // outsideKind reports whether the path of file rules it out for kind, a kind of fileRules: it is
  // no document, no file of the list of the kind and, with listed true, none that ## Track lists.
  // It rules out no file for any other kind. closedArea judges the sensitive areas.
  function outsideKind(file, lists, kind, listed) {
    const plain = plainRef(file);
    const rules = fileRules(lists, kind);
    if (!rules || documentTests(lists).documents(plain)) return false;
    return !(rules.listed && listed) &&
      !(rules.files !== null && inFileList(plain, lists, rules.files));
  }

  // trackPaths returns each path of the folder name, '.' or the name of a folder of the run,
  // that change, the exact change of the fast track, lists.
  // lib/plan.cjs joins lib after this file, so the call reads it from lib.
  const trackPaths = (change, name = '.') => lib.trackFiles(change)
    .map((one) => lib.filesCell(one)).filter((one) => !one.problem && one.folder === name)
    .flatMap((one) => one.paths);

  // undoneCommits returns the commits that change, the exact change of the fast track, has in
  // double quotes, as a Map from each folder of the run, '.' for the working folder, to its full
  // ids, once each: "<id>", or "<name>: <id>" for a commit of the folder name.
  function undoneCommits(change) {
    const found = new Map();
    for (const [, text] of change.matchAll(/"([^"]*)"/g)) {
      const [id, name = '.', ...more] = text.split(': ').reverse();
      if (more.length || !COMMIT.test(id) || !(name === '.' || FOLDER_NAME.test(name))) continue;
      found.set(name, [...new Set([...(found.get(name) || []), id])]);
    }
    return found;
  }

  // areaForm returns why value is no area in the form of short-path.json, { name, patterns },
  // with a name and at least one pattern, each a string on one line, or null.
  function areaForm(value) {
    if (!isObject(value)) return `it is ${jsonKind(value)}, not an object`;
    const other = Object.keys(value).find((key) => !['name', 'patterns'].includes(key));
    if (other !== undefined) return `it has the key ${quote(other)}, besides name and patterns`;
    if (typeof value.name !== 'string' || !value.name.trim() || REFUSED.test(value.name)) {
      return 'it has no name: a text on one line';
    }
    if (!Array.isArray(value.patterns) || !value.patterns.length) {
      return `the area ${quote(value.name)} has no patterns: a list of at least one`;
    }
    for (const pattern of value.patterns) {
      if (typeof pattern !== 'string' || REFUSED.test(pattern)) {
        return `a pattern of ${quote(value.name)} is ${jsonKind(pattern)}, not a text on one line`;
      }
      try {
        globRegExp(pattern);
      } catch (error) {
        return `the pattern ${quote(pattern)} of ${quote(value.name)} cannot be read: ` +
          error.message;
      }
    }
    return null;
  }

  // The kinds whose proofs read data, with the members of their entry in kind_data. A pattern
  // of a translation file has <lang> once, where the code of the language is, and is a text,
  // for a JSON file, or { pattern, format }, with the id of a text format of the harness
  // (lib/text-formats.cjs). The entry of a text value in a code file has more members, each one
  // that a parser plugin of the harness claims and validates (lib/proof-parsers.cjs), such as
  // the call table javascript.
  const TEXT = 'a text value in a code file';
  const SHOWN = 'a text that the product shows';
  const VERSION = 'a version update';
  const FLAGS = ['listed', 'any_file', 'needs_tests', 'fails_first', 'reverse'];
  const LISTED = ['may_touch', 'files', ...FLAGS];
  const KIND_DATA = {
    'a document': ['files', 'exclude'],
    [SHOWN]: ['files', 'placeholders'],
    [TEXT]: ['attributes', 'props', 'deny'],
    'a look-only change': ['token_files', 'token_types', 'properties', 'variable_words',
      'tailwind'],
    [VERSION]: ['may_touch', 'any_file', 'needs_tests'],
  };
  const LANG = '<lang>';

  // listOfTexts returns why value is no list of texts on one line, with at least min of them,
  // or null.
  const listOfTexts = (value, min = 1) => (!Array.isArray(value) || value.length < min ||
    !value.every((item) => typeof item === 'string' && !REFUSED.test(item))
    ? 'is no list of texts on one line' : null);

  // filePatterns returns why the list of file patterns cannot be read by globRegExp, with
  // <lang> in each pattern wants times, or null.
  function filePatterns(list, wants) {
    const why = listOfTexts(list);
    if (why) return why;
    for (const item of list) {
      const count = item.split(LANG).length - 1;
      if (!item || count !== wants) {
        return `has the pattern ${quote(item)}, with ${LANG} ${count} times, not ${wants}`;
      }
      try {
        globRegExp(item);
      } catch (error) {
        return `has the pattern ${quote(item)}, which cannot be read: ${error.message}`;
      }
    }
    return null;
  }

  // textFiles returns why list, the files of a text that the product shows, is no list of
  // patterns, each a text or { pattern, format } with the id of a format, or null.
  function textFiles(list) {
    if (!Array.isArray(list)) return listOfTexts(list);
    for (const item of list) {
      if (isObject(item) && (Object.keys(item).length !== 2 || typeof item.pattern !== 'string' ||
        typeof item.format !== 'string' || !/^[a-z][a-z0-9-]*$/.test(item.format))) {
        return 'has an object that is no { "pattern", "format" } with the id of a format';
      }
    }
    return filePatterns(list.map((item) => (isObject(item) ? item.pattern : item)), 1);
  }

  // tailwindForm returns why value is no table of Tailwind classes, or null: lists of values,
  // and utilities, each a prefix, the values (a list, or the name of a list), the property that
  // the class sets and, optionally, opacity and negative as true.
  function tailwindForm(value) {
    if (!isObject(value)) return 'is no object';
    const lists = Object.keys(value).filter((key) => key !== 'utilities');
    for (const key of lists) {
      if (!Array.isArray(value[key]) || !value[key].every((item) => typeof item === 'string')) {
        return `has ${quote(key)}, which is no list of texts`;
      }
    }
    if (!Array.isArray(value.utilities) || !value.utilities.length) return 'has no utilities';
    for (const row of value.utilities) {
      if (!isObject(row) || typeof row.prefix !== 'string' || !row.prefix ||
        typeof row.property !== 'string' || !row.property ||
        Object.keys(row).some((key) => !['prefix', 'values', 'property', 'opacity', 'negative']
          .includes(key))) {
        return 'has a utility with no prefix and property, or with another member';
      }
      const known = row.values === 'colors' || (typeof row.values === 'string' &&
        Array.isArray(value[row.values])) || (Array.isArray(row.values) &&
        row.values.every((item) => typeof item === 'string'));
      if (!known) return `has the utility ${quote(row.prefix)} with values that name no list`;
    }
    return null;
  }

  // lookForm returns why the entry of a look-only change is in no form that the proof reads, or
  // null.
  function lookForm(entry) {
    const files = filePatterns(entry.token_files, 0);
    if (files) return `token_files ${files}`;
    const types = listOfTexts(entry.token_types);
    if (types) return `token_types ${types}`;
    if (!isObject(entry.properties) || !Object.values(entry.properties)
      .every((list) => !listOfTexts(list))) return 'properties is no object of lists of texts';
    if (!isObject(entry.variable_words) || !Object.values(entry.variable_words)
      .every((word) => typeof word === 'string')) return 'variable_words is no object of texts';
    const table = tailwindForm(entry.tailwind);
    return table ? `tailwind ${table}` : null;
  }

  // regexes returns why list is no list of at least one regular expression that compiles with
  // flags and matches no empty text, or null.
  function regexes(list, flags) {
    const why = listOfTexts(list);
    if (why) return why;
    for (const item of list) {
      try {
        if (new RegExp(item, flags).test('')) throw new Error('it matches the empty text');
      } catch (error) {
        return `has ${quote(item)}, no regular expression for a non-empty text: ${error.message}`;
      }
    }
    return null;
  }

  // displayForm returns why entry, the data of the kind "a text value in a code file", is in no
  // form that the proofs read (lib/display-positions.cjs, lib/text-deny.cjs), or null. The
  // members that a parser plugin claims are checked by trackLists.
  function displayForm(entry) {
    for (const key of ['attributes', 'props']) {
      const why = listOfTexts(entry[key]) || (entry[key]
        .every((name) => /^[A-Za-z][\w:-]*$/.test(name))
        ? null : 'has a name that is no name of an attribute');
      if (why) return `${key} ${why}`;
    }
    const why = regexes(entry.deny, 'i');
    return why ? `deny ${why}` : null;
  }

  // listedForm returns why entry, the data of a kind with the member listed or of a version update,
  // is in no form that the proofs read, or null: may_touch is a list of names of areas, files is
  // one of lists, the names of file_lists, and each other member is true or false.
  function listedForm(entry, areas, lists) {
    const other = Object.keys(entry).find((key) => !LISTED.includes(key));
    if (other !== undefined) return `has the key ${quote(other)}`;
    const flag = FLAGS.find((key) =>
      entry[key] !== undefined && typeof entry[key] !== 'boolean');
    if (flag) return `has a ${flag} that is not true or false`;
    if (entry.files !== undefined && !lists.includes(entry.files)) {
      return 'has files that name no list of file_lists';
    }
    if (entry.may_touch === undefined) return null;
    return listOfTexts(entry.may_touch) || (entry.may_touch.every((name) => areas.includes(name))
      ? null : 'has a may_touch that is no name of a sensitive area');
  }

  // fileListsForm returns why value, file_lists of short-path.json, is no object of lists of file
  // patterns, or null.
  function fileListsForm(value) {
    if (!isObject(value)) return `file_lists is ${jsonKind(value)}, not an object`;
    for (const [name, list] of Object.entries(value)) {
      const why = filePatterns(list, 0);
      if (why) return `the list ${quote(name)} of file_lists ${why}`;
    }
    return null;
  }

  // kindDataForm returns why value, the kind_data of short-path.json for the kinds in kinds, is
  // in no form that the proofs read, or null. Each kind of KIND_DATA has an entry with its
  // members and no other; files is a list of file patterns that globRegExp reads, one line
  // each, and for a text that the product shows each has <lang> once; placeholders is a list
  // of regular expressions that compile and match no empty text. Any other entry has the member
  // listed, in the form of listedForm with areas, the names of the sensitive areas, and lists.
  function kindDataForm(value, kinds, areas, lists) {
    if (!isObject(value)) return `kind_data is ${jsonKind(value)}, not an object`;
    for (const [key, entry] of Object.entries(value)) {
      if (Object.hasOwn(KIND_DATA, key)) continue;
      if (!isObject(entry) || entry.listed === undefined) {
        return `kind_data has the key ${quote(key)}, a kind with no data`;
      }
      const why = listedForm(entry, areas, lists);
      if (why) return `the entry ${quote(key)} ${why}`;
    }
    for (const [kind, members] of Object.entries(KIND_DATA)) {
      if (!kinds.includes(kind)) continue;
      const entry = value[kind];
      if (!isObject(entry)) return `kind_data has no entry for ${quote(kind)}`;
      const other = Object.keys(entry).find((key) => !members.includes(key));
      if (other !== undefined && kind !== TEXT) {
        return `the entry ${quote(kind)} has the key ${quote(other)}`;
      }
      const missing = members.find((key) => entry[key] === undefined);
      if (missing) return `the entry ${quote(kind)} has no ${missing}`;
      let why = null;
      if (kind === 'a document') {
        why = filePatterns(entry.files, 0) || (filePatterns(entry.exclude, 0) &&
          `has exclude that ${filePatterns(entry.exclude, 0)}`);
      } else if (kind === SHOWN) {
        why = textFiles(entry.files);
        for (const item of why ? [] : entry.placeholders) {
          try {
            if (new RegExp(item, 'u').test('')) throw new Error('it matches the empty text');
          } catch (error) {
            why = `has the placeholder ${quote(item)}, no regular expression for a non-empty ` +
              `text: ${error.message}`;
            break;
          }
        }
        why = why || listOfTexts(entry.placeholders);
      } else if (kind === TEXT) {
        why = displayForm(entry);
      } else if (kind === VERSION) {
        why = listedForm(entry, areas, lists);
      } else {
        why = lookForm(entry);
      }
      if (why) return `the entry ${quote(kind)} ${why}`;
    }
    return null;
  }

  // moduleLists returns the track id, the kinds, the areas, the kind data and the file lists of
  // short-path.json. The track id is words in lower case joined by hyphens, which a proposal
  // writes as the name of the track, such as fast-track in "Fast track", in the form of the
  // track_id of the process schema of Qory Apiary. A file in another form is a fault of the
  // module: the Error contains the file.
  function moduleLists() {
    const data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    const why = typeof data.track !== 'string' || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(data.track)
      ? 'track is no id of words in lower case joined by hyphens'
      : !Array.isArray(data.kinds) || !data.kinds.every((kind) => typeof kind === 'string')
        ? 'kinds is no list of texts'
        : !Array.isArray(data.sensitive_areas) ? 'sensitive_areas is no list'
          : data.sensitive_areas.map(({ except, ...area }) => areaForm(area)).find(Boolean) ||
            fileListsForm(data.file_lists) || kindDataForm(data.kind_data, data.kinds,
            data.sensitive_areas.map((one) => one.name), Object.keys(data.file_lists));
    if (why) throw new Error(`Fix ${FILE}: ${why}.`);
    return {
      track: data.track, kinds: data.kinds, areas: data.sensitive_areas,
      kindData: data.kind_data, fileLists: data.file_lists, removedKinds: [],
    };
  }

  const MODULE = moduleLists();

  // wrapped returns the names of known as lines of at most 150 characters, so that no line of a
  // finding is cut, with a comma after each name but the last.
  function wrapped(known) {
    const lines = [''];
    known.forEach((name, at) => {
      const piece = at < known.length - 1 ? `${name}, ` : name;
      if (lines[lines.length - 1] && lines[lines.length - 1].length + piece.length > 150) {
        lines.push('');
      }
      lines[lines.length - 1] += piece;
    });
    return lines.map((line) => line.trimEnd());
  }

  // names returns the texts of the list key of changes, each of which known has, and adds to
  // found the finding for each that it lacks. A key that is not set is an empty list.
  // factoryExtensions checked the shape.
  function names(changes, key, known, what, found) {
    const list = changes[key] || [];
    for (const name of list) {
      if (!known.includes(name)) {
        found.push(extensionsFix('remove the name not in short-path.json',
          `${key} has ${quote(name)}, which is not a ${what} in short-path.json.\n` +
          `Write each name exactly as one of:\n${wrapped(known).join('\n')}`));
      }
    }
    return list;
  }

  // trackLists returns the track id, the kinds, the areas, the kind data, the parser plugins and
  // the text formats of the fast track for the check of context (withPlugins):
  // the lists of short-path.json, changed by the keys remove_kinds, remove_sensitive_areas and
  // add_sensitive_areas of factoryExtensions, which checks their shape first.
  // remove_kinds removes kinds and remove_sensitive_areas removes areas, each by a name of
  // short-path.json; add_sensitive_areas adds areas, after those that stay, each with a name
  // on one line and patterns that globRegExp reads. An added area with the name of an area
  // that stays is refused, so that a repository replaces the patterns of an area by removing
  // it and adding an area of that name with other patterns. No key adds a kind. Any other
  // value throws every finding, each with its fix on the first line.
  function trackLists(context) {
    const changes = factoryExtensions(context);
    const found = [];
    const removedKinds = names(changes, 'remove_kinds', MODULE.kinds, 'kind', found);
    const removedAreas = names(changes, 'remove_sensitive_areas',
      MODULE.areas.map((area) => area.name), 'sensitive area', found);
    if (!removedKinds.length && !removedAreas.length && !changes.add_sensitive_areas) {
      return withPlugins(MODULE, context);
    }
    const kept = MODULE.areas.filter((area) => !removedAreas.includes(area.name));
    const added = changes.add_sensitive_areas || [];
    const key = (area) => area.name.trim().toLowerCase();
    const stays = new Set(kept.map(key));
    const taken = new Set();
    added.forEach((area, at) => {
      const why = areaForm(area);
      if (why) {
        found.push(extensionsFix(`fix area ${at + 1} of add_sensitive_areas`,
          `In area ${at + 1} of add_sensitive_areas, ${why}`));
        return;
      }
      if (stays.has(key(area))) {
        found.push(extensionsFix(`rename area ${at + 1} of add_sensitive_areas`,
          `Area ${at + 1} of add_sensitive_areas has the name ${quote(area.name)}, which is ` +
          'already the name of an area in short-path.json. To replace that area, add the name ' +
          'to remove_sensitive_areas'));
      } else if (taken.has(key(area))) {
        found.push(extensionsFix(`rename area ${at + 1} of add_sensitive_areas`,
          `An earlier added area has the name ${quote(area.name)}`));
      }
      taken.add(key(area));
    });
    if (found.length) throw new Missing(found[0], found.slice(1), true);
    return withPlugins({
      track: MODULE.track,
      kinds: MODULE.kinds.filter((kind) => !removedKinds.includes(kind)),
      areas: [...kept, ...added],
      kindData: MODULE.kindData,
      fileLists: MODULE.fileLists,
      removedKinds,
    }, context);
  }

  // withPlugins returns lists with plugins, the parser plugins of the composed modules of the
  // plugin folder of context (lib/proof-parsers.cjs), and formats, its text formats
  // (lib/text-formats.cjs), which lib/proof-text.cjs checks against the patterns. Each key of the
  // entry of a text value in a code file that a plugin claims must be there in the form that the
  // plugin reads: else short-path.json is a fault of the module, and the Error names the file.
  function withPlugins(lists, context) {
    // proof-parsers.cjs and text-formats.cjs join lib after this file, so they are required here.
    const parsers = require('./proof-parsers.cjs')(lib);
    const plugins = parsers.plugins(context.plugin);
    const why = parsers.kindDataWhy(plugins, TEXT, MODULE.kindData[TEXT], KIND_DATA[TEXT]);
    if (why) throw new Error(`Fix ${FILE}: the entry ${quote(TEXT)} ${why}.`);
    const formats = require('./text-formats.cjs')(lib).formats(context.plugin);
    return { ...lists, plugins, formats };
  }

  // trackFix returns the finding for a track of short-path.json that ids, the track ids that
  // process.yaml declares, do not list, else null: Qory Apiary returns 422 for a verdict with a
  // track that the process does not declare.
  function trackFix(ids) {
    return ids.includes(MODULE.track) ? null :
      `Set \`track\` in \`short-path.json\` to a track id of \`process.yaml\`: ${ids.join(', ')}`;
  }

  // trackId returns the id of the track that has name: the name in lower case, with a hyphen
  // for each space, so "Fast track" has the id fast-track and "Standard" has standard.
  // trackName is the name of an id, such as "Fast track" for fast-track. trackId is the one
  // rule from a name to an id.
  const trackId = (name) => name.toLowerCase().replace(/ /g, '-');
  const trackName = (id) => `${id[0].toUpperCase()}${id.slice(1).replace(/-/g, ' ')}`;

  // trackHead returns { id, rest } for the first line of ## Track, or null when the line starts
  // with no track: id is the id of the track that the line starts with, and rest is the text
  // after the name. The line of the track of short-path.json starts with its name, such as
  // "Fast track:"; the line of any other track starts with a word and " track", such as
  // "Standard track.". A hyphen in that word matches no track: "Fast-track track:" returns null.
  function trackHead(first) {
    const fast = trackName(MODULE.track);
    if (first.slice(0, fast.length).toLowerCase() === fast.toLowerCase() &&
      /^[.:]/.test(first.slice(fast.length))) {
      return { id: trackId(first.slice(0, fast.length)), rest: first.slice(fast.length) };
    }
    const named = /^([A-Za-z][A-Za-z0-9]*) track(?=[.:])/.exec(first);
    return named ? { id: trackId(named[1]), rest: first.slice(named[0].length) } : null;
  }

  // trackLine returns { id, rest, body } for the proposal text: id and rest are those of
  // trackHead for the first line of ## Track, such as fast-track for "Fast track"; body is the
  // lines of the section that are not blank or fenced, each trimmed. It returns null for a
  // proposal with no ## Track, or one whose first line starts with no track.
  function trackLine(text) {
    const part = sections(lines(text), 2).slice(1).find((one) => one.title === 'Track');
    if (!part) return null;
    const body = part.lines.filter((line) => !blank(line) && !line.fenced)
      .map((line) => line.text.trim());
    const head = trackHead(body[0] || '');
    return head && { ...head, body };
  }

  // TRACK_STEP is the id of the step of the build ledger that only the track of short-path.json
  // has: the one step of a session that makes its change.
  const TRACK_STEP = 'small-change';

  // trackStep reports whether a row of the build ledger with id and workflow is a step of the
  // fast track that has no folder and commits in each folder of its change: TRACK_STEP, or the
  // step fix:p<N> of a point, as implement-fast-track builds it.
  const trackStep = (id, workflow) => workflow === 'implement-fast-track' &&
    (id === TRACK_STEP || /^fix:p[1-9][0-9]{0,8}$/.test(String(id)));

  return {
    TRACK_LISTS: MODULE, TRACK_STEP, areaForm, areaOf, closedArea, documentTests, fileRules,
    folderRef, globRegExp, kindIs, mayTouch, openArea, openByName, outsideKind, plainRef,
    trackLists, trackLine, trackHead, trackFix, trackId, trackName, trackPaths, trackStep,
    undoneCommits,
  };
};
