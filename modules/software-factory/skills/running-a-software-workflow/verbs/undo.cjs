// undo: the reverse of merged commits. --find prints the commits whose message has a text,
// --check prints the files that the reverse changes and changes no file, and --inputs writes
// the reverse into the working folder, and stages and commits nothing. --compare makes the
// reverse on the commit where the change of the branch starts, and prints each file in which
// HEAD differs from it, .qory left out; it changes no file. A checkout that is shallow gets
// older history first, 100 commits at a time and at most 2000 (lib/undo.cjs). Several commits
// are undone newest first, whatever their order in the call, and a merge commit against its
// first parent.
// It exits with 0 when it found, checked or wrote something, or HEAD is the reverse, and with 1
// when a commit is not in the history, the reverse does not apply cleanly, there is nothing to
// undo or HEAD differs from the reverse. It then changed no file. A history that cannot be
// fetched, a file with a change, and --inputs in a checkout that qory.start_commits does not list
// for a change exit with 3.
'use strict';

const git = require('../lib/git.cjs');
const secrets = require('../lib/secrets.cjs');
const { FOLDER_NAME } = require('../lib/start.cjs');
const { escaped } = require('../lib/shown.cjs');

const USAGE = 'Give undo --find <text>, or full commit ids and --check, --inputs or --compare.';

module.exports = (lib) => {
  const { Missing, plainLine, plural } = lib;
  const undo = require('../lib/undo.cjs')(lib);
  const starts = require('../lib/start.cjs')(lib);

  // given returns { text, ids, inputs, compare, folder } of the arguments, or null for wrong
  // ones. text is that of --find, else undefined, inputs the path of --inputs, undefined with
  // --check, and compare true with --compare.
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
    const compare = args[flag] === '--compare';
    const [name, inputs, ...more] = args.slice(compare ? flag + 1 : flag);
    if (flag < 1 || !ids.every((one) => git.COMMIT.test(one)) || more.length) return null;
    if (name === '--check') return inputs === undefined && !compare ? { ids, folder } : null;
    // Only a folder of the run takes a change: a clone of a destination is there to read.
    return name === '--inputs' && inputs && !inputs.startsWith('-') &&
      (folder === undefined || FOLDER_NAME.test(folder))
      ? { ids, inputs, compare, folder } : null;
  }

  function run(io, argv) {
    const { text, ids, inputs, compare, folder } = given(argv);
    // In a run, only the inputs that qory wrote count.
    const start = inputs === undefined ? null : starts.homeStart(io, inputs, undefined, 'undo',
      starts.homeFolder(io, folder || '.', 'undo').folder).start;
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
      // With --inputs, only in a checkout that the run changes.
      const began = start && undo.startOf(io, space, start);
      const from = compare ? began.from : () => space.head;
      const lost = undo.missing(space, ids, from);
      if (lost) return notFound(lost.searched, lost.ids.join(', '));
      const { changes, why, files } = compare ? undo.compare(space, ids, from())
        : undo.reverse(space, ids);
      if (why) {
        say([`Does not apply cleanly: ${why}.`, ...files.map(shown)]);
        return 1;
      }
      if (!changes.length) {
        say([`Nothing to undo: ${compare ? 'the start of the change' : 'HEAD'} does not have ` +
          'these changes.']);
        return 1;
      }
      if (compare) {
        const short = [...new Set(ids)].map((id) => id.slice(0, 12)).join(', ');
        say(files.length ? ['Differs from the reverse:', ...files.map(shown)]
          : [`The change ${began.since ? `since ${began.since.slice(0, 12)} ` : ''}is the ` +
            `reverse of ${short}.`]);
        return files.length ? 1 : 0;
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
        'undo <commit>... [--compare] --inputs <path> [--folder <name>]'],
      args: (io, first, rest) => (given([first, ...rest]) ? null : USAGE),
      run: (io, first, rest) => run(io, [first, ...rest]),
    },
  };
};
