---
name: exploring-code
description: Load before you search a target's files in a run.
---

# Exploring code

Load ${qory:skills/run-artifacts} only when you lack Read, Grep or Glob, or have a shell.
When your guardrails list the shell forms you may run, use them in place of each shell form
of both skills. Change nothing in the target's files.

## Name the destinations

When asked to name the destinations that the ticket concerns, read only the input file. List
under "Destinations:", as `- <id>`, at most 100 destinations whose `target.address` the
ticket shows the work may need, and write `- nothing: the question lists the destinations`
under "What you searched:".

## The target's files

The target's folders are the working folder, apart from `.git` and `.qory`, and the folder
of each line `<id> <folder>` that you got under "Destinations:". With "Working folder:
read", read it. With "Working folder: only with a target", or with no such line, read
nothing in it when the input file has no `target`. Any other value counts as no such line.

When you got the line "Further repositories: yes", each folder under `.qory/repositories`
is a target's folder too. Without that line, write `.qory/repositories` in no tool call.
Each item `<name> at <folder>` of the line "Folders:" is a target's folder too.

With a shell, list the links before you read, also when you have Glob, unless your
guardrails name the only commands you run and these `find` forms are not among them. List
the links of each folder on the path of a file before you read it, and every link in a
source folder before you read in it, each folder once:

```sh
find '<folder>' -maxdepth 1 -name .git -prune -o -type l -print
find '<source folder>' -name .git -prune -o -type l -print
```

Never read a path that they printed, or through one. An agent with Glob lists with Glob,
also when it has a shell, and runs no `ls` but the one of step 1 of "List a folder".

When you can read no file of the target, report that under "What the files cannot show".

## List a folder

1. List the top of the folder only: with a shell, `ls -A '<folder>'`; else give the folder
   to a tool that lists one folder. Read the ignore files, such as `.gitignore`, and the
   build file, such as `package.json` or `go.mod`; when you can list no folder, read each by
   name if it exists. List and search nothing in a folder that an ignore file lists, nor
   dependencies or build output, such as `node_modules/` or `dist/`.
2. List one source folder at a time: a folder of code or tests that these files, the
   `README` or the ticket name. With Glob, give `path: "<folder>"`, or a pattern that starts
   with the folder, such as `src/**/*.py`. With no Glob, run `ls -A '<folder>'`. When no
   file names one, the source folders are the folders at the top, apart from `.git`, `.qory`
   and those that step 1 leaves out. Read its top source files by name.

Give Glob no bare pattern, such as `*` or `**/*.ts`, on a whole target's folder.
In its pattern, put no braces inside braces.

## What to read

Read each target folder's `README`, search for the ticket's names, messages, addresses and
numbers, and read the files found and those beside them. Follow the path from a person's
action to the outcome, the failure path and the other users of what you found. Stop when you
can describe how the work goes today, or when only a person can settle what is left.

## What to leave out

Keep each file whose name marks it as containing secrets out of every listing and search. A
folder on the line "Folders:" is no part of `.qory`: search it. This holds for every form
you run on the target, of any tool or skill. Start each search, and each listing below one
level, at one source folder at a time: never at `.` or at a folder that is or holds
dependencies, build output, `.git` or `.qory`.

- With no Grep or Glob, search each source folder with
  `grep -r --exclude-dir=.git --exclude='.env*' -- <quoted word> '<source folder>'` and
  `find '<source folder>' -name .git -prune -o -name <quoted pattern> -print`.
- An agent with Grep and Glob searches with Grep, `glob: "!.env*"`, also when it has a
  shell, and runs no `grep`, and no `find` to search. It searches each source folder with
  `path: "<folder>"`, and the files at the top by name, and finds names with a Glob pattern
  that starts with a source folder, such as `src/**/<pattern>`, never with a bare
  `**/<pattern>`.

Never repeat a line that a search prints from a file whose name marks it as secret.

## For a build plan

Read the newest approved acceptance criteria. With "No acceptance criteria.", each change
that the description and each `fix` point ask for counts as a criterion, and what of it the
code does is a fact. For each criterion, in each folder of "Folders:" too, report under
"Facts:", with path and line:

- The files that the change touches, and those that depend on them; for new behaviour, the
  folder where code of its kind lives, with one file there.
- The tests of that area: their folder, file naming, one test file, their helpers and
  fixtures, and the command that runs one test file.
- The commands of the checks: the command that runs one test file and, for a demo, the
  command that starts the app and its address. For each command that runs tests, the path of
  the result file it writes and its format, such as JUnit XML, or none.

A command that no file states goes under "What the files cannot show". Give no opinion on
which change to make.

## Report

An agent whose expected output has this shape reports in it:

```text
What you searched:
- <word> in <folder>
- nothing: no target
- nothing: <reason>

Destinations:
- <id>

Facts:
- <path>:<line>: <fact>

What the files cannot show:
- <what is missing, any system that may have it, and what would settle it>

Blocked: <the path, skill or missing input, and why>
<done or blocked>
```

Write a file of a folder on the line "Folders:", or of a destination, as its name or id, a
colon and the path inside that folder, and a file of a further repository with its path
from the top of the working folder. Leave out "Destinations:", "Facts:" or "What the files
cannot show:" when it has no item. When a search finds nothing, write what it
searched. The last line is `done`, or `blocked` with the "Blocked:" line.
