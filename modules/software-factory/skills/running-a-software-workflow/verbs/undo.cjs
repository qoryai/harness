// undo: the reverse of merged commits. --find prints the commits whose message has a text,
// --check prints the files that the reverse changes and changes no file, and --inputs writes
// the reverse into the working folder, and stages and commits nothing. A checkout that is
// shallow gets older history first, 100 commits at a time and at most 2000 (lib/undo.cjs).
// Several commits are undone newest first, whatever their order in the call, and a merge commit
// against its first parent.
// It exits with 0 when it found, checked or wrote something, and with 1 when a commit is not in
// the history, the reverse does not apply cleanly, or HEAD has nothing left to undo. It then
// changed no file. A history that cannot be fetched and a file with a change exit with 3.
'use strict';

const git = require('../lib/git.cjs');
const secrets = require('../lib/secrets.cjs');
const { FOLDER_NAME } = require('../lib/start.cjs');
const { escaped } = require('../lib/shown.cjs');

const USAGE = 'Give undo --find <text>, or full commit ids and --check or --inputs <path>.';

module.exports = (lib) => {
  const { Missing, plainLine, plural } = lib;
  const undo = require('../lib/undo.cjs')(lib);
  const starts = require('../lib/start.cjs')(lib);

  // given returns { text, ids, inputs, folder } of the arguments, or null for wrong ones. text
  // is that of --find, else undefined, and inputs the path of --inputs, undefined with --check.
  function given(argv) {
    const args = argv.filter((one) => one !== undefined);
    let folder;
    if (args.length > 2 && args[args.length - 2] === '--folder') {
      [, folder] = args.splice(-2);
      if (!folder || folder.startsWith('-')) return null;
    }
    if (args[0] === '--find') {
      return args.length === 2 && args[1].trim() && !/[\r\n]/.test(args[1])
        ? { text: args[1], ids: [], folder } : null;
    }
    const flag = args.findIndex((one) => one.startsWith('-'));
    const ids = args.slice(0, flag);
    const [name, inputs, ...more] = args.slice(flag);
    if (flag < 1 || !ids.every((one) => git.COMMIT.test(one)) || more.length) return null;
    if (name === '--check') return inputs === undefined ? { ids, folder } : null;
    // Only a folder of the run takes a change: a clone of a destination is there to read.
    return name === '--inputs' && inputs && !inputs.startsWith('-') &&
      (folder === undefined || FOLDER_NAME.test(folder)) ? { ids, inputs, folder } : null;
  }

  function run(io, argv) {
    const { text, ids, inputs, folder } = given(argv);
    // In a run, only the inputs that qory wrote count.
    if (inputs !== undefined) starts.homeStart(io, inputs, undefined, 'undo');
    const values = secrets.secretValues(io.env);
    // A path whole, since the proposal lists it, with each hidden character as an escape.
    const shown = (file) => {
      const name = secrets.shown(file, values);
      const json = escaped(JSON.stringify(name));
      return json === `"${name}"` ? name : json;
    };
    const say = (lines) => io.out.write(`${lines.join('\n')}\n`);
    const notFound = (searched, what) => {
      say([`Not found in ${plural(searched, 'commit')}: ${what}.`]);
      return 1;
    };
    return undo.within(io, folder, (space) => {
      if (text !== undefined) {
        const { rows, searched } = undo.find(space, text);
        if (!rows.length) return notFound(searched, 'a commit with this text');
        say([...rows.map(({ id, date, title }) => {
          const safe = secrets.scanLine(title, values) ? 'a title with a key' : title;
          return plainLine(`${id} ${date} ${safe}`);
        }), `Found ${plural(rows.length, 'commit')} in ${searched}.`]);
        return 0;
      }
      const lost = undo.missing(space, ids);
      if (lost) return notFound(lost.searched, lost.ids.join(', '));
      const { changes, why, files } = undo.reverse(space, ids);
      if (why) {
        say([`Does not apply cleanly: ${why}.`, ...files.map(shown)]);
        return 1;
      }
      if (!changes.length) {
        say(['Nothing to undo: HEAD does not have these changes.']);
        return 1;
      }
      if (inputs !== undefined) undo.write(space, changes, shown);
      const count = plural(changes.length, 'file');
      say([...changes.map((one) => shown(one.file)), inputs === undefined
        ? `Checked: the undo changes ${count}.` : `Undid the change in ${count}; commit them.`]);
      return 0;
    });
  }

  return {
    undo: {
      usage: ['undo --find <text> [--folder <name or clone>]',
        'undo <commit>... --check [--folder <name or clone>]',
        'undo <commit>... --inputs <path> [--folder <name>]'],
      args: (io, first, rest) => (given([first, ...rest]) ? null : USAGE),
      run: (io, first, rest) => run(io, [first, ...rest]),
    },
  };
};
