# core

The `core` module has the rules that every agent follows for the texts that a person
reads: plain words, a question only where a person must decide, replies to review
comments, and a review of each text before you see it. Its hooks check those texts before
a session ends. In a run, they block tool calls that break a rule of the run, such as a
write to a report file of the checks. Every stack of this harness has this module, and the
`authoring` stack takes only its skill `simple-communication`. To extend a stack, read
[Extend the core stack](../../docs/extend.md).

## Parts

| Part | Kind | What it is for |
|---|---|---|
| [`simple-communication`][] | skill | Rules for plain texts, with a check list. |
| [`artifact-text`][] | skill | Rules for the files of a run: Markdown, links, secrets. |
| [`writing-questions`][] | skill | How an agent asks a person a question, with options. |
| [`checking-questions`][] | skill | The check list of questions. |
| [`reading-the-work`][] | skill | How an agent reads the input, answers and comments. |
| [`replying-to-comments`][] | skill | The outcomes of a reply to a review comment. |
| [`reviewing-drafts`][] | skill | How a reviewer checks a draft and reports findings. |
| [`reviewing-changes`][] | skill | How a reviewer checks a change, with proofs. |
| [`run-artifacts`][] | skill | What a run is; how an agent reads and pushes files. |
| [`running-a-workflow`][] | skill | The main session of a workflow; the checks script. |
| [`working-in-a-member-session`][] | skill | A workflow in a member's own session. |
| [`visuals`][] | skill | Diagrams and wireframes that Qory Apiary shows. |
| [`questions-writer`][], [`questions-reviewer`][] | agent | Write and check questions. |
| [`reply-writer`][] | agent | Writes the replies to open review comments. |
| [End check][hooks] | hooks | Checks the texts of a run before a session ends. |
| [Tool guard][hooks] | hooks | Claude Code, Codex: blocks writes to protected files. |
| [Runtime adapters][hooks] | hooks | The facts of each runtime that the guard reads. |
| [Reports guard][hooks] | hooks | Gemini CLI, Cursor, Copilot CLI: blocks report writes. |
| [`settings/`][settings] | settings | The hooks and permissions of the five runtimes. |
| [`push-check.cjs`][] | script | Checks questions and replies before qory pushes them. |
| [`qory-module.yaml`][] | manifest | The commands that a read run may not run. |

[`simple-communication`]: skills/simple-communication/SKILL.md
[`artifact-text`]: skills/artifact-text/SKILL.md
[`writing-questions`]: skills/writing-questions/SKILL.md
[`checking-questions`]: skills/checking-questions/SKILL.md
[`reading-the-work`]: skills/reading-the-work/SKILL.md
[`replying-to-comments`]: skills/replying-to-comments/SKILL.md
[`reviewing-drafts`]: skills/reviewing-drafts/SKILL.md
[`reviewing-changes`]: skills/reviewing-changes/SKILL.md
[`run-artifacts`]: skills/run-artifacts/SKILL.md
[`running-a-workflow`]: skills/running-a-workflow/SKILL.md
[`working-in-a-member-session`]: skills/working-in-a-member-session/SKILL.md
[`visuals`]: skills/visuals/SKILL.md
[`questions-writer`]: agents/questions-writer.md
[`questions-reviewer`]: agents/questions-reviewer.md
[`reply-writer`]: agents/reply-writer.md
[hooks]: hooks/
[settings]: settings/
[`push-check.cjs`]: scripts/push-check.cjs
[`qory-module.yaml`]: qory-module.yaml

## Notes for maintainers, which agents do not load

| File | What it explains |
|---|---|
| [`checks-script.md`][] | Choices in the checks script and `versions.cjs`. |
| [`settings.md`][] | The deny rules of the Claude Code settings. |
| [`end-check.md`][] | What the end check does on each runtime. |
| [`hook-environment.md`][] | The variables that a hook gets. |
| [`tool-guard.md`][] | Limits and measurements of the tool guard; how to add a runtime. |
| [`reports-guard.md`][] | Reasons behind the reports guard. |
| [`workflows.md`][] | How deep one workflow follows another. |
| [`simple-communication/README.md`][sc-readme] | Why its rules are all in `SKILL.md`. |

[`checks-script.md`]: docs/checks-script.md
[`settings.md`]: docs/settings.md
[`end-check.md`]: docs/end-check.md
[`hook-environment.md`]: docs/hook-environment.md
[`tool-guard.md`]: docs/tool-guard.md
[`reports-guard.md`]: docs/reports-guard.md
[`workflows.md`]: docs/workflows.md
[sc-readme]: skills/simple-communication/README.md
