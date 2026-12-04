# The guard of .reports: reasons and measurements

This file explains the reasons behind the limits of `hooks/reports-guard.cjs`, and the
measurements and incidents that set them. The rules themselves are in the comments of that
file. Paths are relative to `modules/core/`. "Load" is the load average of the machine
during a measurement.

## How Claude Code reads the deny rules

The Claude Code settings deny Edit of the report files under three folders
(`settings/claude/settings.json:60-65`). A rule that starts with `/` is relative to its
settings source: for the project's `.claude/settings.json`, and for the settings that qory
passes inline in a run, that is the folder where the session started. A rule that starts
with `./` is relative to the current folder
([permissions](https://code.claude.com/docs/en/permissions)).

## Commands that the guard denies by design

- A command with `$`, a backtick or `eval`, and also a `.r` at the start of a path part, is
  denied (`hooks/reports-guard.cjs:363-366`). This rule also denies an ordinary command,
  such as `ls $HOME/.rustup`.
- The shell rule for `.env` denies a command with the word `.env` as text, such as a
  message in an `echo`, on all five runtimes, as the rule for `.reports/` does. It also
  denies a folder named `.env`. So `echo .env >> .gitignore` and
  `printf '.env\n' >> .gitignore` are denied. A patch or a write tool can add the line
  `.env` to `.gitignore`: the guard reads only the file headers of a patch
  (`hooks/reports-guard.cjs:142-147`), and the text that a write tool writes is no path.
- A command reaches `.env` past the guard when it applies a patch from a file, such as
  `patch -p1 < fix.patch`: its text has no `.env`, as with a glob. The here-document form is
  denied. In a run on Claude Code and Codex, the tool guard does not read a command of
  read-only programs, as for `.reports/`, so `cat .env` passes there.

## Globs: the cost of fs.globSync

`fs.globSync` matches a path part with a regular expression that takes time in the power of
the number of `*` in it, for each name of each folder that it scans
(`hooks/reports-guard.cjs:642-649`). On one name of 254 characters (`a` and then `!`):

| Glob | `*` | Time |
|---|---|---|
| `*a*c` | 2 | 0.016 ms |
| `*a*a*c` | 3 | 1.0 ms |
| `*aa*aa*aa*c` | 4 | 0.5 s |
| `*a*a*a*a*c` | 5 | over 20 s (one earlier measurement: over 8 s) |

So `*a*a*c` takes 1.07 s on a folder of 1,000 such names, 12 s on 12,000, and more than 25 s
on 50,000. The hook then runs past its timeout of 10 seconds, which lets the call run on
Cursor and Copilot CLI.

Other measurements behind the limits:

- `ls /*{*,}` made `fs.globSync` walk the whole disk, because it expands the braces itself
  and reads a path part `**` as a globstar. A `*` next to a brace with no `*` at its edge
  passes: `{a,b}*`, `*.{ts,js}` and `{*.ts,*.js}`.
- `ls {l1/,l2/,...,l15/}*`, with 15 links to one folder of 200,000 files, took 14.9 s before
  the guard denied it. The guard denies it in 0.05 s, as a folder of 83,334 names or more.
- To find the folders that a glob part scans, the guard checks each match of the part
  before it. That check takes 0.26 s for 100,000 files.
- `ls {a..p}*` in 50,000 names took 0.67 s, and the guard denies it in 0.04 s. In a folder
  of 50,000 short names, `*`, `.r*`, `*/*.json`, `a*c`, `f*` and `a*b*c` pass, and so does
  `*` in 12,000 names of 254 characters.
- `ls \*\*\*\*\*\*\*\*\*\*` (10 times a backslash and a star) walked the whole disk and
  never returned, because `fs.globSync` reads a backslash as a path separator. 76 of the
  patterns of 6 characters made of `\ { } , * a` do the same. So a glob with a backslash and
  a `*`, `?` or `[` is denied (`hooks/reports-guard.cjs:1301-1304`).
- A word with a backslash and none of `*`, `?` and `[` passes. `a\b` is a file name, and
  `echo a\{b,c}` and `ls {x,y}\` are words of braces only, which never reach
  `fs.globSync`, so the rules for `.reports` decide them. bash reads `\{` as text, so
  `.rep\{orts,y}/x.json` is the name `.rep{orts,y}/x.json`.
- The guard counts braces as minimatch reads them, so that `{a}2,}` repeated is counted:
  each repeat doubles the words that `fs.globSync` makes. A count that skipped the `2,}`
  read 1, and 30 repeats followed by `*` stalled the guard.
- A first path part that can be empty, as `{*,}` in `{*,}/*/*/*/*`, makes a relative and an
  absolute word. 9 words of this kind pass the limit of 4,096.
- The guard reads a `}2,}` after a group of braces differently from bash in about 1 % of
  5,000 random strings. The words that bash makes there are `.reports/` followed by text
  that does not end in `.json` or contain `.json.lock`, so no report file is reached.

## The time and size limits of one hook

- Copilot CLI calls the guard once for each string argument of `write_bash` and
  `write_powershell`. 250 arguments of `ls *.txt`, one child process each, took more than
  10 s before the children shared one deadline; the guard denies them in 2.5 s.
- 14,000 arguments of 4,096 brace words each, with a deny argument last, took more than
  10 s before the guard denied each call from 8 s after the start of the hook process
  (`hooks/reports-guard.cjs:1546-1549`).
- A call of 80 MB on Cursor, and a field of 40 MB before a `.reports` write on Copilot CLI,
  ran past the 10 s of the hook, although the guard read the 8 s clock before the call. So
  the guard adds up the length of the text before it reads any text, and denies a call past
  8 MiB (`hooks/reports-guard.cjs:1550-1553`).
- The child process that runs `fs.globSync` costs 37 to 40 ms to start at load 41. `ls *.ts`
  takes 40 ms with the child and under 1 ms without it. `a*b*c`, `*.txt` and `*` in a folder
  of 50,000 names take 177, 209 and 196 ms with it, and 140, 134 and 148 ms without it. The
  child needs a POSIX system.
- The limit of 600 ms for all the calls of one command counts from the start of the child's
  work, so the 40 ms to start the child do not count. The limit is wall time, which a loaded
  machine can pass for a folder of 50,000 names.
- The options `noCaps`, `waitMs` and `inline` of `decide` are for the checks of the guard,
  which reach the wrappers with them through a copy of the hooks that the check patches.
- `/dev/zero` as the first word of a command made the hook grow to 44.8 GB, and a FIFO would
  block it. So the guard reads that word as a file only when it is a regular file of the
  size of `checks.cjs` (`hooks/reports-guard.cjs:448-452`).

## When a hook fails

The documentation of each runtime says this about a hook that fails:

- Cursor: a crash and an exit code other than 0 and 2 let the call run unless `failClosed`
  is true, and exit code 2 blocks it.
- Gemini CLI: an exit code other than 0 and 2 is a warning, and the CLI continues
  ([hooks](https://geminicli.com/docs/hooks/)).
- Copilot CLI: a command hook of `preToolUse` that errors denies the call, with "Denied by
  preToolUse hook (hook errored)".

So each entry file of Gemini CLI, Cursor and Copilot CLI calls `safeDecide`
(`hooks/reports-guard.cjs:1543-1545`). When `decide` throws, the entry file prints the deny
of its runtime and exits with the code that blocks there: 2 on Cursor. The entry file cannot
catch a crash outside `decide`, such as running out of memory or an error before
`safeDecide`.
