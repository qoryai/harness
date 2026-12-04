# simple-communication: why the rules stay in SKILL.md

This file explains why every rule that a run follows is in `SKILL.md`, and why the files in
`references/` hold only examples and word lists.

The compose takes the skill folder as one entry, so every file in it ships with `SKILL.md`.
`SKILL.md` links to `references/examples.md` and `references/word-list.md` by relative
paths. A read run on Claude Code cannot open those two files:

- In a test on Claude Code 2.1.323 under `dontAsk`, with the `software` stack composed and
  the settings that qory writes for a read run, the run could not open either file.
- The Claude Code settings of the software stack set
  `permissions.blockReadsOutsideWorkingDirectories` to `true`.
- In the harness home, the skill folder is a link to the folder of the `core` module
  (`PlaceEntries` in `internal/render/address.go` of qory at `0e02282`). That folder is no
  working folder of a read run: `readRules` in `cmd/settings_inline.go` of qory at
  `0e02282` adds only the artifact folder to `permissions.additionalDirectories`.

`SKILL.md` also links `references/reply-phrases.json`, the list that the checks script reads
for the rule "No reply to the reviewer". The same settings keep a read run from that file;
the test did not try to open it.

So add a rule that a run must follow to `SKILL.md`, never to a file in `references/`. Every
other skill that a read run loads has all its text in its `SKILL.md`. The scripts beside
the `SKILL.md` of `designing-mockups`, `running-a-workflow` and
`running-a-software-workflow` run through Bash.
