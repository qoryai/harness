# The environment of a hook

This file explains how the hook commands in `modules/core/settings/` keep the variables of a
session, or of a `.env` file, from changing what a hook runs. It covers Claude Code, Codex,
Gemini CLI, Cursor and Copilot CLI.

## The session's environment file

Each of the 13 hook commands starts `node` through `/usr/bin/env -i`, so `node` starts with
an empty environment. Then `hooks/hook-env.cjs`, the first step of each hook, sets the
environment of the hook and of every program that it starts:

1. It takes the harness home from the hook's path, `<home>/hooks/<name>.cjs`, and sets
   `QORY_HARNESS_HOME` to it.
2. In a run, `<home>/inputs.json` has `qory.session_env`, the path of the file where Forager
   writes the session's environment when the session starts. The hook gets those variables
   and no others. A variable that the agent sets later never reaches a hook.
3. Unless `inputs.json` and that file both load, the hook runs as outside a run, with an
   empty environment. An `inputs.json` or a file that is no JSON is an error: the tool guard
   of Claude Code and Codex denies the call with it, as with a crash of the guard.

qory writes the absolute path of `node` for `$QORY_NODE`, and of the home for
`$QORY_HARNESS_HOME`, into each command. The path `/usr/bin/env` is absolute, so that no
`env` earlier in `PATH` replaces it. On a Linux host where `node` needs `LD_LIBRARY_PATH` to
start, the hooks stop. On Codex, every file write, shell command and agent start in a run is
then blocked, and on Claude Code, every one in or outside a run.

## How each runtime starts a hook

- **Claude Code** starts a command with `args` with no shell: `"command": "/usr/bin/env"`
  and `"args": ["-i", "$QORY_NODE", "$QORY_HARNESS_HOME/hooks/<name>.cjs",
  "${CLAUDE_PROJECT_DIR}"]`. Claude Code replaces `${CLAUDE_PROJECT_DIR}` with the project
  folder, and the hook sets `CLAUDE_PROJECT_DIR` from that argument. A guard that fails
  blocks the call (`"onFailure": "block"`).
- **Codex, Gemini CLI, Cursor and Copilot CLI** start a hook command through a shell:
  `/usr/bin/env -i "$QORY_NODE" "$QORY_HARNESS_HOME/hooks/<name>.cjs"`. Codex runs it with
  the system's shell, Gemini CLI with `bash -c`, Cursor with `bash -ilc` and Copilot CLI with
  `bash`. The shell reads the session's environment before `env -i` runs. The PreToolUse
  command of Codex keeps its `case` on `QORY_RUN_ID` and its fallback that exits 2, so a
  guard that fails blocks the call on Codex.

## The variables that the shell reads

A shell and the loader read some variables in the shell's process, before or while it runs
its command, so `/usr/bin/env -i` clears them only for `node`, not for the shell:

- bash runs the file in `BASH_ENV`, and sh can run the file in `ENV`.
- `SHELLOPTS` and `BASHOPTS` turn on shell options at the start. With `SHELLOPTS=xtrace`,
  bash expands `PS4` before each command, so a `$(...)` in `PS4` runs.
- On Linux, the loader loads the library in `LD_PRELOAD` or `LD_AUDIT` into bash, and again
  into `/usr/bin/env`. `LD_LIBRARY_PATH` contains folders, and a library in one of them
  replaces a library that bash or `env` loads. `GCONV_PATH` contains folders of glibc
  modules, and glibc loads a module from them when a program calls `iconv_open`.
- On macOS, the loader reads the `DYLD_` names when a shell outside the system folders
  starts, such as `/opt/homebrew/bin/bash`, which System Integrity Protection does not cover:
  - `DYLD_INSERT_LIBRARIES`, `DYLD_LIBRARY_PATH`, `DYLD_FRAMEWORK_PATH`,
    `DYLD_FALLBACK_LIBRARY_PATH`, `DYLD_FALLBACK_FRAMEWORK_PATH`, `DYLD_IMAGE_SUFFIX`,
    `DYLD_VERSIONED_LIBRARY_PATH` and `DYLD_VERSIONED_FRAMEWORK_PATH` load a library from
    another folder, or a file with a suffix in place of a library, into that shell.
  - `DYLD_SHARED_REGION`, `DYLD_SHARED_CACHE_DIR`, `DYLD_ROOT_PATH` and `DYLD_OVERLAY_PATH`
    replace the shared cache or the root folder of the loader.
  - `DYLD_PRINT_TO_FILE` writes a file at the path in it.
  - `DYLD_CLOSURE_DIR` is a folder of the start data of the loader, `DYLD_FORCE_PLATFORM`
    changes the platform that the loader reads, and `DYLD_SKIP_MAIN` keeps the loader from
    starting the program.
  - The effects of `DYLD_ROOT_PATH`, `DYLD_OVERLAY_PATH`, `DYLD_CLOSURE_DIR`,
    `DYLD_FORCE_PLATFORM` and `DYLD_SKIP_MAIN` are read from their names in `/usr/lib/dyld`
    and were not checked.

## Gemini CLI

Gemini CLI removes from a hook's environment each variable that is not on an allow list
when `GITHUB_SHA` is set, or when `SURFACE` has the CI value that its
[configuration page](https://geminicli.com/docs/reference/configuration) lists.
`settings/gemini/settings.json` adds to `security.environmentVariableRedaction.allowed`
`QORY_RUN_ID`, `QORY_RUN_API`, `QORY_SESSION`, `QORY_HARNESS_HOME`, and `HTTP_PROXY`,
`HTTPS_PROXY` and `NO_PROXY` in both cases. A hook reads none of them from that environment,
but the shell of a hook reads it before `env -i` runs, as `BASH_ENV` below shows. So the list,
and the 25 names set to `""`, cover the shell, not the hook.

Gemini CLI 0.68.0 starts each hook as `bash -c <command>`, with the first `bash` on `PATH`
and the environment of Gemini CLI. Gemini CLI loads one `.env` file into that environment.
It walks up from the working folder to the home folder, and in each folder it takes
`.gemini/.env` before `.env`. On a real Gemini CLI 0.68.0, a `BASH_ENV` line in
`.gemini/.env` ran its script before a hook command. So `settings/gemini/settings.json` does
two things:

1. It sets 25 names to `""` in `env` of each hook: `BASH_ENV`, `ENV`, `SHELLOPTS`,
   `BASHOPTS`, `PS4`, `LD_PRELOAD`, `LD_AUDIT`, `LD_LIBRARY_PATH`, `GCONV_PATH` and the 16
   `DYLD_` names.
   - A check of the harness starts each hook with that `env` on Linux, and skips on macOS.
   - Codex, Cursor and Copilot CLI have no `env` field for a hook, so on those runtimes these
     names reach the shell of a hook as the session sets them.
   - Gemini CLI 0.68.0 adds that field to the environment of the hook after the other
     variables. bash reads no file for an empty `BASH_ENV`, and turns on no option for an
     empty `SHELLOPTS` or `BASHOPTS`.
   - With bash 5.3.15 on macOS, on 2026-11-25, `bash -c true` with `SHELLOPTS=xtrace` and a
     `$(echo ran >> FILE)` in `PS4` wrote to `FILE`, and with both set to `""` it did not
     write `FILE`. On the same day, `/opt/homebrew/bin/bash` 5.3.15 ran a command with the
     21 names of this list other than `GCONV_PATH` and the three `LD_` names set to `""`.
   - The empty `LD_` names and `GCONV_PATH` were not checked on Linux.
   - The hooks reference of Gemini CLI does not list the field `env`. It is read from the
     source of Gemini CLI 0.68.0.
2. It lists `NODE_OPTIONS`, `NODE_PATH`, `LD_PRELOAD`, `LD_AUDIT`, `BASH_ENV` and `ENV` in
   `advanced.excludedEnvVars`, so that Gemini CLI does not load them from a project `.env`.
   Gemini CLI applies the list to a project `.env` only, not to `.gemini/.env`. With the
   list set and no `env` field, a `BASH_ENV` line in `.gemini/.env` still ran its script
   before the hook.

A check of the harness runs these hooks on a real Gemini CLI when `gemini` is on `PATH`, and
fails on any version but 0.68.0. CI installs no `gemini`, so that check skips there. After
a change to `settings/gemini/settings.json`, run it on a machine with Gemini CLI 0.68.0.

A check of the harness runs the guard in a real Claude Code session when `claude` is on
`PATH`. CI installs no `claude`, so that check skips there.
