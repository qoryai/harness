# Settings of Claude Code for a software run

This file explains why `settings/claude/settings.json`, which has no comments, denies and
allows what it does, and names the tests that check it. Paths of this module are relative
to `modules/software-factory/`; paths under `scripts/` and of other modules are from the
repository root. `qory <path>` is a file of qory at commit `b49421da`.

## Agents in the foreground

The session starts every agent in the foreground when its runtime offers that, and waits
for its report (`modules/core/skills/running-a-workflow/SKILL.md:27`).

- `settings/claude/settings.json:3` sets `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS` to `1`. The
  compose moves the variable from the settings file to the environment of the process, and
  lists it under `launch_env.claude` of the compose report.
- In a test on Claude Code 2.1.316, with a scripted API and no real model, an `Agent` call
  ran in the background without the variable. Its report reached the main session after a
  first `result` line. With the variable, the output has one `result` line, with the
  agent's report before it. No qory run was tested.
- With the variable set to `1`, Claude Code has no `run_in_background` key for an agent.
  The tool guard also denies an `Agent` or `Task` call with `run_in_background` set to true
  (`modules/core/hooks/tool-guard.cjs:6-7`, `modules/core/hooks/tool-calls.cjs:45-47`).
- Other runtimes have no such setting, so the rule in the skill stays.
- Tests: rule 6 of `scripts/check.sh` checks the key in the settings file
  (`rule_background`, `scripts/check.sh:1065-1072`) and in the compose report
  (`rule_launch_env`, `scripts/check.sh:1077-1088`). The cases are at
  `scripts/check.sh:2737-2763`.

## Files with secrets

`settings/claude/settings.json:100-103` denies Read of `.env` and `.env.*`, at the top
folder and in any folder, for the run and its agents. A Read deny also stops Edit and Write.
Four rules with `!` (`:104-107`) open `.env.example`, `.env.sample`, `.env.template` and
`.env.dist` in each folder. They stand after the deny rules: before them, or with `./` for
`**/`, they open nothing. An allow rule opens nothing either, also in the project's settings.

In a test on Claude Code 2.1.358 for macOS, with a scripted API and the composed settings,
the session could read the four files, and its subagent could also edit and write them. A read
run could read them. `.env`, `.env.local`, `.env.production` and `.env.example.local` stayed
denied. Grep and Glob show no `.env.*` file, also none of the four.
`scripts/tool-guard.test.js` checks the rules and their order, with no Claude Code.

A recursive shell `grep` still reads all these files, so the search forms keep their
exclusion: `--exclude='.env*'` in `skills/exploring-code/SKILL.md:76-78`, `--exclude-from`
with `modules/core/skills/run-artifacts/secret-files.txt`, which contains `.env*`, in the
`grep` form of `agents/acceptance-check-writer.md`, and `glob: "!.env*"` in
`modules/core/skills/run-artifacts/SKILL.md:25`.

## The mockup scripts of designer

`designer` lists Bash for the two mockup scripts alone (`agents/designer.md:4`, `:9`).
`settings/claude/settings.json:71-72` allows Bash for `pack-mockups.cjs` and
`render-mockups.cjs` by their whole path below `$QORY_HARNESS_HOME`. Each script is
executable and lies in the folder of `designing-mockups`, which Claude Code states when the
skill loads (`skills/designing-mockups/SKILL.md:82-85`).

- On Claude Code 2.1.316 under `dontAsk`, in a test with a scripted API, the allow rule of
  the render script matched the whole path of the script, also in a subagent. The rule
  did not allow `node <path>`, a variable in the path, a redirect, a command substitution
  or a second command. The allow rule of the pack script has the same form, and that test
  did not run it.
- Only the text of `agents/designer.md` limits this Bash to the scripts. Other Bash rules
  reach `designer`: qory's rules for a read run allow Bash for `artifact`, `run verdict`,
  `work-item` and `destination` of `/qory/qory` (`qory cmd/settings_inline.go:207-216`),
  and the settings of `core` allow the versions and checks scripts of `running-a-workflow`
  (`modules/core/settings/claude/settings.json:66-67`).

`settings/claude/settings.json:108-109` denies `Edit` under `mockup-draft/` and under
`mockup-render/` of the artifact folder, so that only the mockup scripts write there. qory
states that an Edit rule covers Write and that a deny wins over an allow
(`qory cmd/settings_inline.go:186-196`).

- The same test confirms this for 2.1.316 under `mockup-draft/`. With qory's read rules
  added, Write and Edit failed there, also directly under the artifact root. Both passed
  under `mockup-pages/`, and the script still ran.
- The deny under `mockup-render/` has the same form, and that test did not run it.

Tests: rule 2 of `scripts/check.sh` (`rule_designer`, `scripts/check.sh:473-501`) checks the
Bash exception of `designer`, the two allow rules, that no other Bash rule is in either
settings file except the versions and checks scripts of `core`, and the two deny rules. The
cases are at `scripts/check.sh:2240-2295`.
