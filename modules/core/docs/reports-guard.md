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
  message in an `echo`, on all five runtimes, as the rule for `.reports/` does. It also
  denies a folder named `.env`. So `echo .env >> .gitignore` and
  `printf '.env\n' >> .gitignore` are denied. A patch or a write tool can add the line
  `.env` to `.gitignore`: the guard reads only the file headers of a patch
  (`hooks/reports-guard.cjs:104-107`), and the text that a write tool writes is no path.
- A command reaches `.env` past the guard when it applies a patch from a file, such as
  `patch -p1 < fix.patch`: its text has no `.env`. The here-document form is denied. In a
  run on Claude Code and Codex, the tool guard does not read a command of read-only
  programs, as for `.reports/`, so `cat .env` passes there.

## The time and size limits of one hook

- A call of 80 MB on Cursor, and a field of 40 MB before a `.reports` write on Copilot CLI,
  ran past the 10 s of the hook, although the guard read the 8 s clock before the call. So
  the guard adds up the length of the text before it reads any text, and denies a call past
  8 MiB (`hooks/reports-guard.cjs:430-433`).
- `/dev/zero` as the first word of a command made the hook grow to 44.8 GB, and a FIFO would
  block it. So the guard reads that word as a file only when it is a regular file of the
  size of `checks.cjs` (`hooks/reports-guard.cjs:224-229`).

## When a hook fails

The documentation of each runtime says this about a hook that fails:

- Cursor: a crash and an exit code other than 0 and 2 let the call run unless `failClosed`
  is true, and exit code 2 blocks it.
- Gemini CLI: an exit code other than 0 and 2 is a warning, and the CLI continues
  ([hooks](https://geminicli.com/docs/hooks/)).
- Copilot CLI: a command hook of `preToolUse` that errors denies the call, with "Denied by
  preToolUse hook (hook errored)".

So each entry file of Gemini CLI, Cursor and Copilot CLI calls `safeDecide`
(`hooks/reports-guard.cjs:423-425`). When `decide` throws, the entry file prints the deny
of its runtime and exits with the code that blocks there: 2 on Cursor. The entry file cannot
catch a crash outside `decide`, such as running out of memory or an error before
`safeDecide`.
