# The guard of .reports: reasons

This file explains the reasons behind the limits of `hooks/reports-guard.cjs`, and the
incidents that set them. The rules themselves are in the comments of that
file. Paths are relative to `modules/core/`.

## How Claude Code reads the deny rules

The Claude Code settings deny Edit of the report files under three folders
(`settings/claude/settings.json:60-65`). A rule that starts with `/` is relative to its
settings source: for the project's `.claude/settings.json`, and for the settings that qory
passes inline in a run, that is the folder where the session started. A rule that starts
with `./` is relative to the current folder
([permissions](https://code.claude.com/docs/en/permissions)).

## Commands that the guard denies by design

- The shell rule for `.env` denies a command with the word `.env` as text, such as a
  message in an `echo`, on all five runtimes. It also denies a folder named `.env`. So
  `echo .env >> .gitignore` and `printf '.env\n' >> .gitignore` are denied. A patch or a
  write tool can add the line `.env` to `.gitignore`: the guard reads only the file headers
  of a patch (`hooks/reports-guard.cjs:106-109`), and the text that a write tool writes is
  no path.
- A command reaches `.env` past the guard when it applies a patch from a file, such as
  `patch -p1 < fix.patch`: its text has no `.env`. The here-document form is denied. In a
  run on Claude Code and Codex, the tool guard does not read a command of read-only
  programs, as for `.reports/`, so `cat .env` passes there.

## Shell commands that name .reports

- In run 44, the guard denied `checks.cjs feedback points; echo "exit $?"; ls .reports`,
  because it passed `checks.cjs` only with nothing before or after it, and its deny told the
  agent to write its report with a file write tool. So the guard denies only a command that
  writes into `.reports/`, as the tool guard reads a write of a locked file, and a command
  whose writes it cannot read, such as `python3 -c`, with `.reports` in its text or after a
  `cd` into `.reports` (`hooks/tool-guard.cjs`, `writesInto`). Each deny names the program,
  or the redirect, so `checks.cjs ... > .reports/a.json` is denied for its redirect.
- Gemini CLI, Cursor and Copilot CLI run `reports-guard.cjs` without the tool guard, so
  `decide` loads `writesInto` from `hooks/tool-guard.cjs` when the command contains
  `.reports`. On Claude Code and Codex, a command of reads that contains `.reports` reaches
  `reports-guard.cjs` too. All five runtimes read a command with one parser.
- A first version joined the pieces of a command that it read as one word, a comment or a
  here-document, and read only the joined text. Each wrong read of a quote then let a write
  pass, as in `ls # it's` before a line that writes. So the guard reads each piece of a
  command for a write on its own, and reads the word after a `>` as if the piece had no
  quotes. Only a piece inside a quote of a read-only command, such as `grep 'a|b'`, on the
  line of that command, is read as part of it for a program the guard cannot read. Where the
  guard cannot read the quotes, as with a backtick, `${`, a comment or a here-document, it
  denies a command with `.reports` that writes any file or runs such a program, as one whose
  writes it cannot read. Where the program is unsure, the deny names none.
- So some reads are denied: a path after the `)` of a `$(`, as in
  `grep x $(echo a) .reports/b`, a quoted `>` after a `cd` into `.reports`, a quoted `|`
  or a redirect to another file beside a `${` or a comment, and a quote that starts on the
  line after a `\` at a line end.
- A path that a variable or the output of another command builds passes, as in
  `D=.reports; rm $D/a.json` and `find .reports | while read f; do rm "$f"; done`: the guard
  reads the text of the command and runs no shell, as the tool guard does for a locked file.

## The time and size limits of one hook

- A call of 80 MB on Cursor, and a field of 40 MB before a `.reports` write on Copilot CLI,
  ran past the 10 s of the hook, although the guard read the 8 s clock before the call. So
  the guard adds up the length of the text before it reads any text, and denies a call past
  8 MiB (`hooks/reports-guard.cjs:453-456`).
- `/dev/zero` as the first word of a command made the hook grow to 44.8 GB, and a FIFO would
  block it. So the guard reads that word as a file only when it is a regular file of the
  size of `checks.cjs` (`hooks/reports-guard.cjs:236-241`).

## When a hook fails

The documentation of each runtime says this about a hook that fails:

- Cursor: a crash and an exit code other than 0 and 2 let the call run unless `failClosed`
  is true, and exit code 2 blocks it.
- Gemini CLI: an exit code other than 0 and 2 is a warning, and the CLI continues
  ([hooks](https://geminicli.com/docs/hooks/)).
- Copilot CLI: a command hook of `preToolUse` that errors denies the call, with "Denied by
  preToolUse hook (hook errored)".

So each entry file of Gemini CLI, Cursor and Copilot CLI calls `safeDecide`
(`hooks/reports-guard.cjs:446-448`). When `decide` throws, the entry file prints the deny
of its runtime and exits with the code that blocks there: 2 on Cursor. The entry file cannot
catch a crash outside `decide`, such as running out of memory or an error before
`safeDecide`.
