---
name: writing-skills
description: Load before you write, change or review a skill of a harness.
---

# Writing skills

A skill loads into the current conversation. When the work needs fresh context, limited
tools or an independent judgment, load ${qory:skills/writing-agents} and write an agent.
Load ${qory:skills/simple-communication} before you write the text.

## The template

Copy this block to `skills/<name>/SKILL.md`, replace each `<...>`, and delete each section
that the skill does not need.

````markdown
---
name: <name>
description: Load <the moment, or the kind of work>. Contains <what the reader finds, by topic>.
---

# <Title of the work>

<Which work these rules apply to, in one or two sentences.>

- <skill reference>, before <the step>: <what this step takes from the skill>.

## <A plain name for these rules>

- <The condition, then what the reader does.>
````

A `<skill reference>` is a dollar sign followed by `{qory:skills/<name>}`, and an `<agent
reference>` one followed by `{qory:agents/<name>}`.

## A workflow's skill

The session of a workflow's skill runs `qory` commands and, for files, the read forms of
`run-artifacts`, starts agents, decides on each finding, and ends the run. It writes no
file, except `points.json`, as `running-a-workflow` lists, or in a workflow that records
`escalate` on a failure. An agent does each task and loads the skills it needs. The skill
refers to no skill but `run-artifacts`, `running-a-*` and `workflow-*` skills, names no
other skill outside a code fence, starts at least one agent with a reference outside a code
fence, and has the sentence "This workflow requires subagents." on one line.

Copy this block to `skills/workflow-<workflow name>/SKILL.md`:

````markdown
---
name: workflow-<workflow name>
description: Orchestrate <the work>, in a run of the workflow <workflow name>.
---

# <Title of the work>

This workflow requires subagents.

- <run-artifacts reference>: before step 1, in every run.

## The order of the run

Start every agent in the foreground, and wait for its report.

1. Run <the command that gets the work>.
2. Start <agent reference> with <the paths and values it needs>.
3. Decide on each finding of its report.
4. Run <the command that stores the result>.
5. Run `<qory> run verdict passed`, after the last push.

## Failures

A start that fails and a report with `blocked` end the run with no verdict: <what you store,
and the line you end with>.
````

## Name and description

- `name`: the skill's directory name, in words that state the work. A workflow's skill is
  `workflow-<workflow name>`, with a workflow name of at most 55 characters; no other skill
  has that prefix.
- `description`: when to load the skill and what it contains.

## Rules of the work

- State what the reader does. Give the skill no role, no identity and no section
  `## Guardrails`: those belong in an agent.
- Word each protection as what the reader does, such as "A secret goes into no text you
  push".
- Put a protection that a run's session must keep in the skill that every run loads first.
- Write each text for every runtime with agents, and for a workspace with no code.
- Put each part into the lowest module whose words it needs. A file of `core` uses no word
  of software work, such as repository, commit, test, spec or deploy.

## What to move out

- Keep the body under 500 lines.
- Make a text that a reader loads alone a separate small skill.
- Merge two skills that are always needed together.
- Move repeated deterministic logic into a script.
- In the harness repository, run `scripts/check.sh`; elsewhere, check its rules by hand.

## Which skill when

List each skill with its moment right after the reference, such as `first`,
`before <the step>` or `only when <the condition>`. Give each skill that a read run loads
an allow rule in the settings of that run.
