# The guard of .reports: reasons

This file explains the reasons behind the limits of `hooks/reports-guard.cjs`, and the
incidents that set them. The rules themselves are in the comments of that
file. Paths are relative to `modules/core/`.

## How Claude Code reads the deny rules

The Claude Code settings deny Edit of the report files under three folders
(`settings/claude/settings.json:69-74`). A rule that starts with `/` is relative to its
settings source: for the project's `.claude/settings.json`, and for the settings that qory
passes inline in a run, that is the folder where the session started. A rule that starts
with `./` is relative to the current folder
([permissions](https://code.claude.com/docs/en/permissions)).

## Commands that the guard denies by design

- The shell rule for `.env` denies a command with the word `.env` as text, such as a
  message in an `echo`, on all five runtimes. It also denies a folder named `.env`. So
  `echo .env >> .gitignore` and `printf '.env\n' >> .gitignore` are denied. A patch or a
  write tool can add the line `.env` to `.gitignore`: the guard reads only the file headers
  of a patch (`hooks/reports-guard.cjs:108-111`), and the text that a write tool writes is
  no path.
- A command reaches `.env` past the guard when it applies a patch from a file, such as
  `patch -p1 < fix.patch`: its text has no `.env`. The here-document form is denied. In a
  run on Claude Code and Codex, the tool guard reads a command of read-only programs only
  for a write into `.reports/`, so `cat .env` passes there.

## Shell commands that name .reports

- In run 44, the guard denied `checks.cjs feedback points; echo "exit $?"; ls .reports`,
  because it passed `checks.cjs` only with nothing before or after it, and its deny told the
  agent to write its report with a file write tool. So the guard reads a command as the tool
  guard reads a write of a locked file, with each `.reports` folder of the command as the
  target (`hooks/tool-guard.cjs`, `writesInto`): it denies a write into `.reports/`, and a
  program whose writes it cannot read, such as `python3 -c` or `sh`, in a call with
  `.reports` in the text of any command, also a `cd` or a read. `checks.cjs` is no such
  program. A redirect is also read as if its command had no quotes, as the guard splits
  `echo "a; b" > .reports/a.md` at the quoted `;`. A call of only read-only commands, such as
  `grep -E "a|b" .reports/a.md`, passes whatever its quotes contain, unless the shell expands
  text in them (`quotedReads`). Each deny names the program, or the
  redirect, so `checks.cjs ... > .reports/a.json` is denied for its redirect.
- An agent put the folder of `checks.cjs` in a variable, as in `S=<folder>; $S/checks.cjs
  report ...; echo "exit=$?"`, and the guard denied its report as the call of another script.
  So the guard reads the variables that a call sets at its start, each only
  `N=<absolute path>`, with a name of one letter, before a `;`, a `&&` or a line break
  (`callStart`). A shell sets longer names itself, such as `OLDPWD`. These do not count: a
  setting after another command, a name that the environment of the hook has, and a name that
  stands after the settings in another way than `$N` or `${N}`. No name counts when the text
  after the settings has `IFS`, a shell such as `sh -c`, or one of ``$ ` \ * ? [ { ^ # (`` other than
  in `$N`, `${N}` and `$?`: such a character can make a name that the text does not show, as in
  `unset ?`. A quoted value, a relative path and a value with another variable in it do not
  count either, as no run called `checks.cjs` so.
- In a call that has `PATH`, `HOME`, `QORY_HARNESS_HOME` or `NODE_OPTIONS` in another way than
  `$PATH` or `${PATH}`, or that sets `path`, no command counts as `checks.cjs`, also by its
  full path: these names decide which file and which `node` run.
- The deny of such a `checks.cjs` says how to call it. A read with `cat` or `jq` cannot do what
  `checks.cjs report` does. The deny has no path, as a session can have a permission rule for the
  path in its skill folder only.
- Gemini CLI, Cursor and Copilot CLI run `reports-guard.cjs` without the tool guard, so
  `decide` loads `writesInto` from `hooks/tool-guard.cjs` when the command contains
  `.reports`. All five runtimes read a command with one parser.
- On Claude Code and Codex, the tool guard also denies a write into `.step-reports/`, other
  than a reviewer's write of its step report. It denies no script that names the folder, such
  as `node -e`, so that a script can read it.
- As for a locked file, a path that a variable builds passes, as in `D=.reports;
  rm $D/a.json` and `for f in .reports/*.json; do rm "$f"; done`: the guard reads the text
  of the command and runs no shell.

## The time and size limits of one hook

- A call of 80 MB on Cursor, and a field of 40 MB before a `.reports` write on Copilot CLI,
  ran past the 10 s of the hook, although the guard read the 8 s clock before the call. So
  the guard adds up the length of the text before it reads any text, and denies a call past
  8 MiB (`hooks/reports-guard.cjs:508-511`).
- `/dev/zero` as the first word of a command made the hook grow to 44.8 GB, and a FIFO would
  block it. So the guard reads that word as a file only when it is a regular file of the
  size of `checks.cjs` (`hooks/reports-guard.cjs:275-280`).

## When a hook fails

The documentation of each runtime says this about a hook that fails:

- Cursor: a crash and an exit code other than 0 and 2 let the call run unless `failClosed`
  is true, and exit code 2 blocks it.
- Gemini CLI: an exit code other than 0 and 2 is a warning, and the CLI continues
  ([hooks](https://geminicli.com/docs/hooks/)).
- Copilot CLI: a command hook of `preToolUse` that errors denies the call, with "Denied by
  preToolUse hook (hook errored)".

So each entry file of Gemini CLI, Cursor and Copilot CLI calls `safeDecide`
(`hooks/reports-guard.cjs:501-503`). When `decide` throws, the entry file prints the deny
of its runtime and exits with the code that blocks there: 2 on Cursor. The entry file cannot
catch a crash outside `decide`, such as running out of memory or an error before
`safeDecide`.
