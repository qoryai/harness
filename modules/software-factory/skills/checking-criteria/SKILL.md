---
name: checking-criteria
description: Load before you check the acceptance criteria that no test or film decides. Contains where the proof is, the three states and the file of the results.
---

# Checking criteria

Check every part of each criterion on the commit of the checkout.

## The proof

Look for it in:

- the files of the checkout, and of each other `folder` of `qory.change_requests` of the
  input file, which a search can leave out as it is below `.qory/`;
- the result of a command;
- `first/<id>/` in the folder `qory.step_results` of the input file, when it has one: what
  qory ran on this commit before the session, with `install.log` and `log`;
- the checks of the change request, as the next section lists;
- a public page, such as the release notes of a package on its website or in its registry,
  or the changelog in the installed package.

When one source fails, try another for the same fact.

## The checks of the change request

Only when a criterion rests on the checks of the change request, run
`<skill folder>/checks.cjs change-checks` with a timeout of 5 minutes, and again while it
says so. Run no other command in the same call. When a call returns while its command still
runs, wait for the end of that command, and do not start it again meanwhile. It waits up to
60 minutes and prints each check with its state. `<skill folder>` is the folder of the skill
`running-a-workflow`, not the folder of this skill.

- They prove `met` only when each check that the criterion rests on is listed as `passed`.
  The line names them: "The checks unit and e2e passed on this commit."
- A failed check shows that something in it failed, not what. For a criterion that states
  what a command does, such as an install that succeeds, run that command in a copy and take
  its result: "`<command>` succeeded on this commit."
- For a part that cannot run here, such as an image build, run in a copy the commands of it
  that can, such as its install, check the files that run it, and state in the line what did
  not run here. When a check whose job is that part failed, the criterion is `not_met`.
- A failed check makes a criterion `not_met` only then, or when the criterion states that the
  checks pass. The line names the failed check exactly as it is shown, and no other: "The
  check e2e failed on this commit." With no name shown: "A check of the change request failed
  on this commit."
- A check with `no_result`, one that is not listed, and checks that gave no result have not
  passed. When the project's files show that the check runs later, such as after the merge,
  the line states that. Else try another source, such as running the command.
- When the checks did not end in 60 minutes, try another source.

## The state

- `met`: every part holds.
- `not_met`: you found that a part does not hold, or a failed check counts, as above. That
  you could not check it is no other reason.
- `person`: only taste or a business choice is left to judge.

For a part that first runs after the merge, check the files that make it run.

Else, when no source shows whether a part holds, write no entry for the criterion, and
report `blocked` with what failed.

## The file

Write `criteria-results.json` once, with one entry for each criterion. `commit` is the
output of `git rev-parse HEAD`.

```json
{
  "commit": "<the full commit id>",
  "criteria": [
    {"criterion": "ac-2", "state": "met", "evidence": "4.2.0 is set in `package.json`."}
  ]
}
```

`evidence` is one line, as short as it can be, for the person who accepts the work:

- `met`: what you found, with the files that show it, by their path in the checkout.
  Write a file of a folder other than `.` as `<name>: <path>`.
- `not_met`: what is wrong, and where.
- `person`: what to judge, such as "Does the new layout look right?"
- A part that first runs after the merge: end with that fact, such as "The migration job
  first runs after the merge."
