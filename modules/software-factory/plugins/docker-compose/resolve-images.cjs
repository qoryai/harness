// The image resolver of docker-compose. qory runs it before the app starts, in a copy of the
// checkout, with `node /opt/qory/harness/modules/docker-compose/resolve-images.cjs`, as
// app-images.json sets. It reads the copy's compose file, or with none the top-level
// Dockerfile, and writes two files to the folder that QORY_RESOLVE_OUTPUT names:
// - images.json, the sorted list of the images that the app pulls: the image of each service
//   with no build, and for each build, the images of its Dockerfile: `# syntax=`, each FROM
//   that is no earlier stage and no scratch, and each COPY --from that is no stage;
// - skipped.json, at most 20 names that it could not resolve, which it leaves out of
//   images.json: [{kind, name, file, line}], kind is variable for a ${NAME} with no value in
//   an image or a build of the compose file, arg for a Dockerfile ARG with no value in a FROM
//   or COPY --from, and include for a remote include. line is null when the resolver does
//   not find the text in file.
// Then it prints one line per image and per skipped name, with its file and line.
//
// docker compose reads the compose file, with the compose plugin and no daemon. It gets only
// PATH and HOME, so it reads only the copy's .env and the defaults of the file, and fetches
// no remote include. A name that the file requires, such as ${PASSWORD:?}, and that has no
// value gets a stand-in value, so that compose reads the rest; the resolver skips it.
//
// It stops with exit status 1 and one line on stderr, the fix, and prints nothing else:
// with no compose plugin, on invalid YAML, on a file outside the checkout (a Dockerfile, the
// .env, a file of COMPOSE_FILE, a local include or an extends file), and on another error of
// compose.
// shortcut: with a remote include, compose reads no service, so images.json is empty and the
// app pulls every image after it starts; read the other services when a project needs it.
'use strict';

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

// The names of a compose file, and of the override file that compose reads after it, each in
// the order in which docker compose 5.5.0 looks for them.
const COMPOSE_FILES = ['compose.yaml', 'compose.yml', 'docker-compose.yml',
  'docker-compose.yaml'];
const OVERRIDE_FILES = ['compose.override.yml', 'compose.override.yaml',
  'docker-compose.override.yml', 'docker-compose.override.yaml'];
const MAX_SKIPPED = 20;
const PLUGIN = 'Add the docker compose plugin to the run\'s image: the image resolver reads ' +
  'compose files with it.';
// A reference to a variable of compose or of a Dockerfile: ${NAME}, ${NAME<modifier>} or
// $NAME, and $$ for a dollar sign.
const REFERENCE = /\$\$|\$\{([A-Za-z_][A-Za-z0-9_]*)([^}]*)\}|\$([A-Za-z_][A-Za-z0-9_]*)/g;
// A remote source of an include: an OCI artifact or a git repository.
const REMOTE = new RegExp('^\\s*(?:-\\s+)?(?:path:\\s+)?(?:-\\s+)?["\']?' +
  '((?:oci|git|ssh|https?)://[^\\s"\']+|git@[^\\s"\']+)["\']?\\s*$');
const REMOTE_SOURCE = /^(?:(?:oci|git|ssh|https?):\/\/|git@)/;
// A line inside the top-level include: an item, or a path, env_file or project_directory.
const INCLUDE_ITEM = new RegExp('^\\s*(?:-\\s+)?(?:(?:path|env_file|project_directory)' +
  '\\s*:\\s*)?(?:-\\s+)?(.*?)\\s*(?:#.*)?$');

class Stop extends Error {}

// lineOf returns the number of the first line of text that contains needle, or null.
function lineOf(text, needle) {
  const index = text.split('\n').findIndex((line) => line.includes(needle));
  return index < 0 ? null : index + 1;
}

// includes returns the local paths of the top-level include of text, a compose file: each
// item, and each value of path, env_file and project_directory.
function includes(text) {
  const values = [];
  let inside = false;
  for (const line of text.split('\n')) {
    if (/^\S/.test(line)) {
      inside = /^include\s*:/.test(line);
      const flow = /^include\s*:\s*\[(.*)\]\s*$/.exec(line);
      if (flow) values.push(...flow[1].split(','));
      continue;
    }
    const item = inside && INCLUDE_ITEM.exec(line);
    if (!item || !item[1]) continue;
    values.push(...(/^\[(.*)\]$/.exec(item[1]) || [null, item[1]])[1].split(','));
  }
  return paths(values);
}

// extendsFiles returns the local paths of the file of each extends of text, a compose file.
function extendsFiles(text) {
  const values = [];
  let indent = null;
  for (const line of text.split('\n')) {
    const flow = /^\s*extends\s*:\s*\{([^}]*)\}/.exec(line);
    const block = /^(\s*)extends\s*:\s*(?:#.*)?$/.exec(line);
    if (flow) values.push((/\bfile\s*:\s*([^,}]+)/.exec(flow[1]) || [])[1]);
    if (flow || block) {
      indent = block ? block[1].length : null;
      continue;
    }
    if (indent === null || !line.trim() || /^\s*#/.test(line)) continue;
    if (line.length - line.trimStart().length <= indent) indent = null;
    else values.push((/^\s*file\s*:\s*(.+?)\s*(?:#.*)?$/.exec(line) || [])[1]);
  }
  return paths(values);
}

// paths returns the values with no quotes and no space at either end, with no empty value and
// no remote source.
function paths(values) {
  return values.filter(Boolean).map((value) => unquote(value.trim()))
    .filter((value) => value && !value.endsWith(':') && !REMOTE_SOURCE.test(value));
}

const unquote = (value) => value.replace(/^(["'])(.*)\1$/, '$2');

// expand returns { value } of text with each reference replaced from vars, or { missing }, the
// first name with no value. ${NAME:-word} and ${NAME-word} take word, and ${NAME:+word} and
// ${NAME+word} take word or nothing, so they always have a value.
function expand(text, vars) {
  let missing = null;
  const value = text.replace(REFERENCE, (whole, braced, modifier, bare) => {
    if (whole === '$$') return '$';
    const name = braced || bare;
    const set = vars[name] !== undefined && vars[name] !== null;
    const mod = /^(:?[-+])(.*)$/.exec(modifier || '');
    if (mod) {
      const empty = !set || (mod[1].startsWith(':') && vars[name] === '');
      if (mod[1].endsWith('-')) return empty ? mod[2] : vars[name];
      return empty ? '' : mod[2];
    }
    if (!set) missing = missing || name;
    return set ? vars[name] : '';
  });
  return missing ? { missing } : { value };
}

// Resolver keeps what one run finds: the images with their first place, and the skipped names.
class Resolver {
  constructor(root) {
    this.root = root;
    this.real = fs.realpathSync(root);
    this.images = new Map();
    this.skipped = [];
  }

  image(ref, file, line) {
    if (!this.images.has(ref)) this.images.set(ref, { file, line });
  }

  skip(kind, name, file, line) {
    this.skipped.push({ kind, name, file, line });
  }

  // shown returns file, an absolute path, relative to the checkout by the real path of its
  // folder, and stops when its real path is outside the checkout.
  shown(file) {
    const realOf = (at) => {
      try {
        return fs.realpathSync(at);
      } catch {
        return path.resolve(at);
      }
    };
    const real = realOf(file);
    const name = path.relative(this.real,
      path.join(realOf(path.dirname(file)), path.basename(file)));
    const fromReal = path.relative(this.real, real);
    if (fromReal === '..' || fromReal.startsWith(`..${path.sep}`) || path.isAbsolute(fromReal)) {
      throw new Stop(`Keep ${name} inside the checkout: the resolver reads only the ` +
        'checkout\'s files.');
    }
    return name;
  }

  // dockerfile reads the Dockerfile at file with the build arguments args, and adds its images.
  // A Dockerfile that does not exist adds none: the build of the app fails with its own error.
  dockerfile(file, args) {
    const name = this.shown(file);
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return;
      throw error;
    }
    // The instructions, with each line continuation joined, and the line of their start.
    const instructions = [];
    let open = null;
    text.split('\n').forEach((line, index) => {
      if (open === null && /^\s*(#|$)/.test(line)) {
        // A parser directive comes before any instruction.
        const syntax = /^#\s*syntax\s*=\s*(\S+)/i.exec(line);
        if (syntax && !instructions.length) this.image(syntax[1], name, index + 1);
        return;
      }
      const part = line.replace(/\\\s*$/, '');
      open = open === null ? { text: part, line: index + 1 }
        : { ...open, text: `${open.text} ${part.trim()}` };
      if (part === line) {
        instructions.push(open);
        open = null;
      }
    });
    if (open) instructions.push(open);
    // The ARGs before the first FROM, the only ones that a FROM reads.
    const vars = {};
    const stages = new Set();
    let started = false;
    const take = (ref, line) => {
      const expanded = expand(ref, vars);
      if (expanded.missing) this.skip('arg', expanded.missing, name, line);
      else if (!stages.has(expanded.value.toLowerCase()) && expanded.value !== 'scratch') {
        this.image(expanded.value, name, line);
      }
    };
    for (const { text: instruction, line } of instructions) {
      const [word, ...rest] = instruction.trim().split(/\s+/);
      const keyword = word.toUpperCase();
      if (keyword === 'ARG' && !started) {
        for (const pair of rest) {
          const [key, ...value] = pair.split('=');
          vars[key] = Object.hasOwn(args, key) ? args[key]
            : value.length ? expand(value.join('=').replace(/^(["'])(.*)\1$/, '$2'), vars).value
              : undefined;
        }
      } else if (keyword === 'FROM') {
        started = true;
        const words = rest.filter((part) => !part.startsWith('--'));
        take(words[0], line);
        if (words.length >= 3 && words[1].toUpperCase() === 'AS') {
          stages.add(words[2].toLowerCase());
        }
      } else if (keyword === 'COPY') {
        const from = rest.map((part) => /^--from=(.+)$/.exec(part)).find(Boolean);
        if (from && !/^\d+$/.test(from[1])) take(from[1], line);
      }
    }
  }

  // reached stops when a file that compose reads is outside the checkout: the .env, and from
  // the compose files that COMPOSE_FILE of the .env names, or else file and its override file,
  // each local include and extends file, at any depth.
  reached(file) {
    const dotEnv = path.join(this.root, '.env');
    let start = [file,
      OVERRIDE_FILES.find((name) => fs.existsSync(path.join(this.root, name)))];
    if (fs.existsSync(dotEnv)) {
      this.shown(dotEnv);
      const text = fs.readFileSync(dotEnv, 'utf8');
      const value = (name) => {
        const found = new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=\\s*(.*?)\\s*$`, 'm').exec(text);
        return found && unquote(found[1]);
      };
      const listed = value('COMPOSE_FILE');
      if (listed) start = listed.split(value('COMPOSE_PATH_SEPARATOR') || path.delimiter);
    }
    const seen = new Set();
    const queue = start.filter(Boolean).map((name) => path.resolve(this.root, name));
    while (queue.length) {
      const at = queue.shift();
      if (seen.has(at)) continue;
      seen.add(at);
      this.shown(at);
      if (!fs.existsSync(at) || !fs.statSync(at).isFile()) continue;
      const text = fs.readFileSync(at, 'utf8');
      for (const value of [...includes(text), ...extendsFiles(text)]) {
        queue.push(path.resolve(path.dirname(at), value));
      }
    }
  }

  // compose reads the compose file named file with docker compose, and adds the images of its
  // services.
  compose(file) {
    const shown = this.shown(path.join(this.root, file));
    // Each file that compose reads before any of its output.
    this.reached(file);
    const text = fs.readFileSync(path.join(this.root, file), 'utf8');
    const env = { PATH: process.env.PATH, COMPOSE_EXPERIMENTAL_GIT_REMOTE: 'false',
      COMPOSE_EXPERIMENTAL_OCI_REMOTE: 'false' };
    // The compose plugin can sit under the home folder, in ~/.docker/cli-plugins.
    if (process.env.HOME) env.HOME = process.env.HOME;
    const run = (args) => spawnSync('docker', ['compose', ...args],
      { cwd: this.root, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const version = run(['version']);
    if (version.error || version.status !== 0) throw new Stop(PLUGIN);
    const config = (args) => {
      const done = run(['config', ...args]);
      if (done.status === 0) return done.stdout;
      this.failed(shown, text, done.stderr || '');
      return null;
    };
    // The variables that compose interpolates with: the copy's .env, PATH and HOME.
    const listed = config(['--no-interpolate', '--environment']);
    if (listed === null) return;
    const vars = Object.fromEntries(listed.split('\n').filter(Boolean)
      .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
    const model = JSON.parse(config(['--no-interpolate', '--format', 'json']));
    const services = model.services || {};
    // A required name with no value, such as ${PASSWORD:?}, gets a stand-in value, so that
    // compose interpolates the rest. vars does not have it, so the resolver skips it.
    const strings = (value) => (typeof value === 'string' ? [value]
      : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : []);
    const standIns = new Set();
    for (const value of strings(model)) {
      for (const [, name, modifier] of value.matchAll(REFERENCE)) {
        if (name && /^:?\?/.test(modifier) && !vars[name]) standIns.add(name);
      }
    }
    for (const name of standIns) {
      env[name] = 'unused';
      delete vars[name];
    }
    const resolved = JSON.parse(config(['--format', 'json']));
    // unset returns the names of the references of value that have no value.
    const unset = (value) => {
      const names = [];
      let rest = String(value);
      for (let found = expand(rest, vars); found.missing; found = expand(rest, vars)) {
        names.push(found.missing);
        rest = rest.replace(new RegExp(`\\$\\{?${found.missing}\\b`, 'g'), '');
      }
      return names;
    };
    for (const [service, before] of Object.entries(services)) {
      const after = resolved.services[service];
      if (!before.build) {
        if (!before.image) continue;
        const line = lineOf(text, before.image);
        const names = unset(before.image);
        for (const name of names) this.skip('variable', name, shown, line);
        if (!names.length) this.image(after.image, shown, line);
        continue;
      }
      const names = [before.build.context, before.build.dockerfile].filter(Boolean)
        .flatMap((value) => unset(value).map((name) => [name, value]));
      for (const [name, value] of names) this.skip('variable', name, shown, lineOf(text, value));
      if (names.length || after.build.dockerfile_inline) continue;
      // A build argument counts when compose has its value from the file or the .env.
      const args = {};
      for (const [key, value] of Object.entries(before.build.args || {})) {
        if (value !== null && !unset(value).length) args[key] = after.build.args[key];
      }
      this.dockerfile(path.resolve(after.build.context, after.build.dockerfile || 'Dockerfile'),
        args);
    }
  }

  // failed stops with the fix for the error of compose in stderr, or skips the remote
  // includes of text, the compose file shown.
  failed(shown, text, stderr) {
    const lines = stderr.split('\n').filter((line) => line.trim());
    if (/remote resource is disabled/.test(stderr)) {
      const remote = text.split('\n').map((line, index) => [REMOTE.exec(line), index + 1])
        .filter(([found]) => found);
      if (remote.length) {
        for (const [found, line] of remote) this.skip('include', found[1], shown, line);
        return;
      }
    }
    // The line of the error: the last of a range such as L2.C3-L4.C4, or line 4 of older
    // compose versions.
    const yaml = /yaml/i.test(stderr) && [...stderr.matchAll(/\bL(\d+)\.C\d+|\bline (\d+)/g)];
    if (yaml && yaml.length) {
      const other = /failed to parse (.+?): /.exec(stderr);
      const file = other ? this.shown(path.resolve(this.root, other[1])) : shown;
      const last = yaml.at(-1);
      throw new Stop(`Fix ${file} line ${last[1] || last[2]}: it is not valid YAML.`);
    }
    if (!lines.length) throw new Stop(`Fix ${shown}: Docker Compose cannot read it.`);
    const line = lines.at(-1).replaceAll(`${this.root}${path.sep}`, '')
      .replaceAll(`${this.real}${path.sep}`, '');
    // A line that names a file of the checkout first, such as "validating db/compose.yaml:
    // <error>", names that file once.
    const named = /^(?:[a-z]+ )?([^\s:]+): (.+)$/.exec(line);
    if (named && fs.existsSync(path.join(this.root, named[1]))) {
      throw new Stop(`Fix ${named[1]}: ${named[2]}`);
    }
    throw new Stop(`Fix ${shown}: ${line}`);
  }
}

function main() {
  const root = process.cwd();
  const resolver = new Resolver(root);
  try {
    const file = COMPOSE_FILES.find((name) => fs.existsSync(path.join(root, name)));
    if (file) resolver.compose(file);
    else if (fs.existsSync(path.join(root, 'Dockerfile'))) {
      resolver.dockerfile(path.join(root, 'Dockerfile'), {});
    }
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
    return;
  }
  const out = process.env.QORY_RESOLVE_OUTPUT;
  const images = [...resolver.images.keys()].sort();
  const skipped = resolver.skipped.slice(0, MAX_SKIPPED);
  fs.writeFileSync(path.join(out, 'images.json'), `${JSON.stringify(images)}\n`);
  fs.writeFileSync(path.join(out, 'skipped.json'), `${JSON.stringify(skipped)}\n`);
  const at = ({ file, line }) => (line === null ? file : `${file} line ${line}`);
  const lines = [
    ...images.map((ref) => `${ref} from ${at(resolver.images.get(ref))}`),
    ...skipped.map((entry) => `skipped ${entry.kind} ${entry.name} in ${at(entry)}`),
  ];
  if (lines.length) process.stdout.write(`${lines.join('\n')}\n`);
}

main();
