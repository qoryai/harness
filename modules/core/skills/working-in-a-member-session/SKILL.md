---
name: working-in-a-member-session
description: Load only when qory's answer names it, in the main session of a member on their own computer, before the workflow. Never load it in an agent or on a machine.
---

# Working in a member's session

You run a workflow for a member, on their computer. The workflow's skills are written for a
machine. Where one of them and this text differ, follow this text.

## What the member asked for

The member asked for this workflow, so each of its steps is part of the request. These steps
send something from the computer:

- The workflow stores its outputs, reports and verdict in Qory Apiary.
- After "done", where the work is code, qory pushes it to the place that its answer names. The
  member approves on the work item's page.

Never approve, and never answer for the member. Put an open question into the questions file,
as the workflow says.

## Names in the texts

- `/qory/qory` and `<qory>` are `qory`, and `inputs.json` is the file that qory's answer names.
- A skill named without a path is `<name>/SKILL.md` in the folder of all skills, where
  `run-artifacts` is ${qory:skills/run-artifacts}. An agent named without a path is `<name>.md`
  in the folder `agents` beside it. In a report path or a command, an agent is `<name>`.
- Where a text runs `checks.cjs` with `run`, `preflight`, `probe`, `demo run`, `film`, `hooks`
  or `command`, call qory's `run_checks` with the words after `checks.cjs`, without `--inputs`
  and its path. Then call `get_result` until it has the result. Never run these with
  `checks.cjs` itself: an agent without `run_checks` writes the call in its report, and the
  main session makes it.

## Agents

The workflow needs separate agents, often two or more reviewers. Start each one as a new agent.
Give it the path of its text, which it reads first and follows, and the facts of "Names in the
texts", with the full paths. Use the model in that text if the program can. Never do an agent's
work yourself.

## Files and commands

- Write only where the workflow says, below `.qory/`, and in the member's own files only when
  the workflow changes them. Remove only a file that this run made. Show the member any other.
- Give a command 5 minutes, and `destination clone` the most that your program allows.
- Start "done" through qory, then call `get_result` until it has the result.
- When a needed program is missing, tell the member which one, before the work that needs it.
- When a workflow stops the run after a script printed "Install <program>, restart this
  program", end as "Points" lists in place of the stop, with one `run_again` point whose text
  is that line, word for word.

## The end

Where a skill says to end the session or stop the run with a line, show the member that line and
call "done". Fix what "done" returns and call it again. Then call `take` with no argument
for what is next.

When every step is done and "done" returns a red full suite, start a new agent of the kind
that builds the steps, with the lines that "done" returned in place of a step. Then call
`run_checks` with `run targeted '<path>'` for each red file, and call "done" again.
