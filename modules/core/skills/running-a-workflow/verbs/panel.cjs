// panel: the members of a group role that start for the files of a change, in batches. With
// --previous, the file of qory.review_session.previous_findings, a member with an open finding
// in that file starts whatever its paths.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const {
  DISK_FACTOR, Missing, NAME, PLACES, STARTED, given, isObject, parseJson, plural, quote,
} = require('../lib/base.cjs');
const { compileGlobs, matchesAny } = require('../lib/globs.cjs');
const { pluginHome } = require('../lib/plugin.cjs');
const { mineOf, previousFindings } = require('./findings.cjs');

const FLAGS = ['--names', '--files', '--group', '--after', '--previous'];

const AFTER = /^(?:0|[1-9][0-9]?)$/;

// A control character, tab and line feed included, which no path of a change has.
const CONTROL = /[\u0000-\u001F\u007F-\u009F]/u;

const MIB = 1024 * 1024;
const GIB = 1024 * MIB;

// flags returns the value of each flag of tokens, or null when a flag is unknown, repeated or
// has no value, or when --names or --files is missing.
function flags(tokens) {
  const got = {};
  for (let at = 0; at < tokens.length; at += 2) {
    const [flag, value] = [tokens[at], tokens[at + 1]];
    if (!FLAGS.includes(flag) || Object.hasOwn(got, flag) || value === undefined) return null;
    got[flag] = value;
  }
  if (!Object.hasOwn(got, '--names') || !Object.hasOwn(got, '--files')) return null;
  return {
    names: got['--names'].trim().split(/,\s*/),
    files: got['--files'],
    group: got['--group'] ?? 'reviewers',
    after: got['--after'] ?? '0',
    previous: got['--previous'] ?? null,
  };
}

// members returns the rows of the group in the roles file of home, in their order, each
// checked: an agent name and, when given, a list of globs. from is the layer that set the row,
// such as "provides <module>".
function members(home, group) {
  const file = path.join(home, 'roles.json');
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    throw new Missing('Compose the harness with qory again: roles.json cannot be read.',
      [`${file} cannot be read.`]);
  }
  const data = parseJson(text, file, 'roles');
  const rows = [];
  data.roles.forEach((row, place) => {
    if (!isObject(row) || row.role !== `agents/${group}` || row.group !== true) return;
    if (typeof row.agent !== 'string' || !NAME.test(row.agent)) {
      throw new Missing('Compose the harness with qory again: a row of roles.json has no ' +
        'agent name.', [`Row ${place + 1} of ${file} has no agent name.`]);
    }
    const globs = row.paths;
    if (globs !== undefined && (!Array.isArray(globs) || globs.length === 0 ||
      !globs.every((glob) => typeof glob === 'string' && glob !== ''))) {
      throw new Missing('Compose the harness with qory again: the paths of a member in ' +
        'roles.json are not a list of globs.',
        [`The paths of ${row.agent} in ${file} are not a list of globs.`]);
    }
    rows.push({ agent: row.agent, from: row.from,
      patterns: globs === undefined ? null : compileGlobs(globs) });
  });
  if (rows.length === 0) {
    throw new Missing('Compose the harness with qory again: roles.json has no member of the ' +
      'group.', [`${file} has no member of the group agents/${group}.`]);
  }
  return { file, rows };
}

// readPaths returns the text of file.
function readPaths(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    throw new Missing('Name a file that exists and can be read: the file of --files cannot ' +
      'be read.', [`${file} cannot be read.`]);
  }
}

// changed returns the paths that file lists, one per line, or separated by NUL when the file
// has one: each from the top of the working folder, with a leading ./ and one / at the end of
// a folder, such as docs/guides/, left out, each once. A line may end in CR LF.
const changed = (file) => listedPaths(file).paths;

// listedPaths returns { paths, folders }: the paths of changed, and the set of those that a line
// gave with one / at the end.
function listedPaths(file) {
  const text = readPaths(file);
  const lines = text.includes('\0') ? text.split('\0') : text.split(/\r?\n/);
  const paths = [];
  const folders = new Set();
  const seen = new Set();
  lines.forEach((line, place) => {
    if (line === '') return;
    const one = line.replace(/^(?:\.\/)+/, '').replace(/(?<=[^/])\/$/, '');
    const parts = one.split('/');
    if (one.startsWith('/') || one.startsWith('"') || CONTROL.test(one) ||
      parts.some((part) => part === '' || part === '.' || part === '..')) {
      throw new Missing('Write each line of the file of --files as a path from the top of the ' +
        'working folder.', [`Line ${place + 1} of ${file}, ${quote(line)}, is not.`]);
    }
    if (one !== line.replace(/^(?:\.\/)+/, '')) folders.add(one);
    if (!seen.has(one)) {
      seen.add(one);
      paths.push(one);
    }
  });
  return { paths, folders };
}

// folderTest returns a function that tells whether a path of the change is a folder: a path
// that the file of --files gave with one / at the end, as folders of listedPaths has it, or a
// folder, no link, below top.
function folderTest(folders, top) {
  return (one) => {
    if (folders.has(one)) return true;
    try {
      return fs.lstatSync(path.join(top, one)).isDirectory();
    } catch {
      return false;
    }
  };
}

// folderEntry returns { name, inside } of one, a path of the file of --files: for
// `<name>: <path>`, where names has name, a folder of the run other than the working folder,
// that name and the path after it, a path from the top of that folder with no empty, . or ..
// part. Any other path is one of the working folder: '.' and one as it is.
function folderEntry(one, names) {
  const at = one.indexOf(': ');
  const inside = one.slice(at + 2);
  if (at > 0 && names.has(one.slice(0, at)) && inside !== '' && !inside.startsWith('/') &&
    !inside.split('/').some((part) => part === '' || part === '.' || part === '..')) {
    return { name: one.slice(0, at), inside };
  }
  return { name: '.', inside: one };
}

// matcher returns a function that tells whether a path of the change matches patterns, the globs
// of a member: a path matches as a file, and a folder, as folderTest finds it, also when a glob
// matches a path below it, such as docs/guides for **/*.md.
function matcher(patterns, folders, top) {
  const isFolder = folderTest(folders, top);
  return (one) => matchesAny(patterns, one) ||
    (isFolder(one) && patterns.some((pattern) => pattern.matchesBelow(one)));
}

// workingTop returns the first folder from cwd upward that has a .git entry, else cwd.
function workingTop(cwd) {
  for (let folder = path.resolve(cwd); ; folder = path.dirname(folder)) {
    if (fs.existsSync(path.join(folder, '.git'))) return folder;
    if (path.dirname(folder) === folder) return path.resolve(cwd);
  }
}

// folderBytes returns the sum of the sizes of the regular files under top, with no .git at
// any depth and no .qory at the top, and with the folders that .gitignore files ignore, such
// as node_modules: the files that a copy by probe, of the skill running-checks, has. So the
// count leaves out each entry .git and the folder top/.qory, and counts node_modules. It
// follows no link, and leaves out an entry that cannot
// be read and an entry on another device than top. lstat is the call that reads an entry's
// size, device and kind.
function folderBytes(top, { lstat = fs.lstatSync } = {}) {
  const device = lstat(top).dev;
  const left = new Set([path.join(top, '.qory')]);
  let sum = 0;
  const folders = [top];
  while (folders.length > 0) {
    const folder = folders.pop();
    let names;
    try {
      names = fs.readdirSync(folder);
    } catch {
      continue;
    }
    for (const name of names) {
      const full = path.join(folder, name);
      if (name === '.git' || left.has(full)) continue;
      let stats;
      try {
        stats = lstat(full);
      } catch {
        continue;
      }
      if (stats.dev !== device) continue;
      if (stats.isDirectory()) folders.push(full);
      else if (stats.isFile()) sum += stats.size;
    }
  }
  return sum;
}

// freeBytes returns the bytes of the disk of folder that a process without special rights
// may use.
function freeBytes(folder) {
  const stats = fs.statfsSync(folder);
  return stats.bavail * stats.bsize;
}

// size returns bytes in MiB, rounded up, below 1 GiB, and else in GiB with one decimal.
const size = (bytes) => (bytes < GIB
  ? `${Math.ceil(bytes / MIB)} MiB`
  : `${(bytes / GIB).toFixed(1)} GiB`);

// disk returns the free bytes and the bytes that each member needs, from io.freeBytes and
// io.folderBytes when the caller passes them. A failed call of the file system has a code;
// any other error is a fault of the script, and goes on as it is.
function disk(io) {
  const top = workingTop(io.cwd);
  let need;
  try {
    need = DISK_FACTOR * (io.folderBytes || folderBytes)(top);
  } catch (error) {
    if (!error || !error.code) throw error;
    throw new Missing('Make the working folder readable: the count of its size failed.',
      [`The size of ${top} cannot be counted: ${error.code}.`]);
  }
  let free;
  try {
    free = (io.freeBytes || freeBytes)(top);
  } catch (error) {
    if (!error || !error.code) throw error;
    throw new Missing('Check the disk of the working folder: its free space cannot be read.',
      [`The free space of the disk of ${top} cannot be read: ${error.code}.`]);
  }
  return { free, need };
}

function panel(io, options) {
  const home = pluginHome(io.plugin);
  if (!home) {
    throw new Missing('Run panel in a session that qory launched: this checks.cjs is in no ' +
      'harness home.');
  }
  const { group, names } = options;
  const after = Number(options.after);
  const { file, rows } = members(home, group);
  if (names.length !== rows.length) {
    throw new Missing('Pass panel each name of the group from the reference of the workflow.',
      [`--names has ${plural(names.length, 'name')}, and the group ${group} in ${file} has ` +
        `${plural(rows.length, 'member')}.`]);
  }
  rows.forEach((row, place) => {
    const name = names[place];
    if (name !== row.agent && !name.endsWith(`:${row.agent}`)) {
      throw new Missing('Pass panel the names of the group in the order of roles.json.',
        [`Name ${place + 1}, ${quote(name)}, is not the member ${row.agent} of the group ` +
          `${group} in ${file}.`]);
    }
  });
  const { paths, folders } = listedPaths(path.resolve(io.cwd, options.files));
  const top = workingTop(io.cwd);
  const earlier = options.previous === null ? [] : previousFindings(io, options.previous);
  const listed = rows.map((row, place) => ({
    name: names[place],
    files: row.patterns ? paths.filter(matcher(row.patterns, folders, top)) : paths,
    open: mineOf(earlier, row.agent).filter((one) => one.state === 'open').length,
  }));
  const withInput = listed.filter((member) => member.files.length > 0 || member.open > 0);
  const onlyOpen = withInput.some((member) => member.files.length === 0);
  if (after > withInput.length) {
    throw new Missing(`Pass --after a count of at most ${withInput.length}: it is ${after}.`,
      [`${plural(withInput.length, 'member')} of the group ${group} ` +
        `${withInput.length === 1 ? 'has' : 'have'} a file of the change or an open finding.`]);
  }
  const remaining = withInput.slice(after);
  const count = `${plural(rows.length, 'member')}, ${withInput.length} with a file of the change` +
    `${onlyOpen ? ' or an open finding' : ''}`;
  const lines = [];
  if (after === 0) {
    for (const member of listed) {
      if (member.files.length === 0 && member.open === 0) {
        lines.push(`Skip: ${member.name}: no file of the change matches its paths.`);
      }
    }
  }
  if (withInput.length === 0) {
    io.print(lines, `Checked the group ${group}: ${plural(rows.length, 'member')}, none with a ` +
      'file of the change.');
    return 0;
  }
  if (remaining.length === 0) {
    io.print(lines, `Checked the group ${group}: ${count}, all started.`);
    return 0;
  }
  const { free, need } = disk(io);
  const fit = need === 0 ? Infinity : Math.floor(free / need);
  const places = Math.min(PLACES, remaining.length, fit);
  const files = (member) => `${member.name}, ${plural(member.files.length, 'file')} of the change` +
    `${member.open ? `, ${plural(member.open, 'open finding')}` : ''}`;
  const wait = (member) => `Wait: ${files(member)}.\nThe member has no free place.`;
  const room = `the disk has ${size(free)} free, and each member needs ${size(need)}`;
  const last = `Checked the group ${group}: ${count}, ${plural(places, 'place')}; ${room}.`;
  if (places === 0) {
    lines.unshift('Start no member, and end the run as "Failures" lists: the disk has no ' +
      `room.\nThe disk has ${size(free)} free, and each member needs ${size(need)}, twice the ` +
      'size of the copy of the working folder for a reviewer.');
    for (const member of remaining) lines.push(wait(member));
    io.print(lines, last);
    return 1;
  }
  for (const member of remaining.slice(0, places)) lines.push(`Start: ${files(member)}.`);
  const waiting = remaining.slice(places);
  for (const member of waiting) lines.push(wait(member));
  if (waiting.length > 0) {
    const started = places === 1 ? 'the member above has' : `the ${places} members above have`;
    lines.push(`Run panel again with --after ${after + places} when ${started} returned: ` +
      `${waiting.length} ${waiting.length === 1 ? 'waits' : 'wait'} for a free place.`);
  }
  io.print(lines, last);
  return 0;
}

module.exports = {
  changed,
  listedPaths,
  folderEntry,
  folderTest,
  workingTop,
  folderBytes,
  members,
  verbs: {
    panel: {
      usage: ['panel --names <names> --files <file> [--group <group>] [--after <count>] ' +
        '[--previous <file>]'],
      args(io, what, rest) {
        const options = flags(what === undefined ? [] : [what, ...rest]);
        if (!options) {
          return 'Give panel --names and --files once each, and --group, --after and ' +
            '--previous at most once.';
        }
        const wrong = options.names.find((name) => !STARTED.test(name));
        if (wrong !== undefined) {
          return 'Give each name of --names as <agent> or <prefix>:<agent>.\n' +
            `${quote(wrong)} is neither.`;
        }
        if (!NAME.test(options.group)) {
          return 'Give --group a name of lower-case letters, digits and hyphens.\nThe argument ' +
            `is ${given(options.group)}.`;
        }
        if (!AFTER.test(options.after)) {
          return 'Give --after a whole number of 0 to 99.\nThe argument is ' +
            `${given(options.after)}.`;
        }
        return null;
      },
      run(io, what, rest) {
        return panel(io, flags([what, ...rest]));
      },
    },
  },
};
