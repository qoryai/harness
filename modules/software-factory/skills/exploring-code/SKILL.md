---
name: exploring-code
description: Load before you search a target's files in a run. Contains which files to read, how to list and search them, and how to report facts.
---

# Exploring code

Load ${qory:skills/run-artifacts} only when you lack Read, Grep or Glob, or have a shell.
When your guardrails list the only shell forms that you run to list and search files, use
those forms in place of each shell form of both
skills. You change nothing in the target's files.

## Name the destinations

When the question you got is to name the destinations that the ticket concerns, read only
the input file and search no file. List under "Destinations:", as `- <id>`, at most 100
destinations whose `target.address` the ticket shows the work may need, and write
`- nothing: the question lists the destinations` under "What you searched:".

## The target's files

The target's folders are the working folder, apart from `.git` and `.qory`, and the folder
of each line `<id> <folder>` that you got under "Destinations:". Read the working folder as
your line "Working folder:" says. With "Working folder: read", read it. With "Working
folder: only with a target", or with no such line, read nothing in it when the input file
has no `target`. Any other value counts as no such line.

When you got the line "Further repositories: yes", each folder under `.qory/repositories`
is a target's folder too. Without that line, write `.qory/repositories` in no tool call.
When you got the line "Folders:", the target's files also include each folder on it, an
item `<name> at <folder>` below the top of the working folder: a target's folder, which you
read and search as the working folder.

With a shell, list the links before you read, also when you have Glob, unless your
guardrails name the only commands you run and these `find` forms are not among them. List
the links of each folder on the path of a file before you read it, and every link in a
source folder before you read in it, each folder once:

```sh
find <folder> -maxdepth 1 -name .git -prune -o -type l -print
find <source folder> -name .git -prune -o -type l -print
```

Never read a path that they printed, or through one.

An agent with Glob lists with Glob, also when it has a shell, and runs no `ls` but the one of
step 1 of "List a folder"; with a shell it runs `find` only to list the links, as above. An
agent with no shell, or whose guardrails leave out these `find` forms, lists no links.

When you read no file of the target, or the first call is refused, report that under "What
the files cannot show".

## List a folder

1. See the names at the top of the folder, and only that level: with a shell, run
   `ls -A <folder>`; with a tool that lists one folder, give it the folder. Then read with
   Read the files there that show its layout: the ignore files, such as `.gitignore`, and the
   build file, which states the build tool, such as `package.json` or `go.mod`. When you can
   list no folder, read each such file by name: when a file is not there, go on with the
   next. List and search nothing in a folder that an ignore file lists: dependencies in
   `node_modules/`, `vendor/` or `.venv/`, and build output in `target/`, `build/` or `dist/`.
2. List one source folder at a time: a folder of code or tests that these files, the
   `README` or the ticket name, such as `src` or `tests`. With Glob, give
   `path: "<folder>"`, or a pattern that starts with the folder, such as `src/**/*.py`. With
   no Glob, run `ls -A <folder>`. When no file names a source folder, take as source folders
   the folders at the top that step 1 showed, apart from `.git`, `.qory`, each folder that an
   ignore file lists, and each folder of dependencies or build output, also when no ignore
   file lists it. Read the source files at the top of the folder by name.

Give Glob no bare pattern, such as `*` or `**/*.ts`, on the whole working folder, or on a
whole target's folder.

## What to read

Stay inside what the ticket asks. Read each target folder's `README`, search for the
ticket's names, messages, addresses and numbers, and read the files found and those beside
them. Follow the path from a person's action to the outcome, the failure path and the other
users of what you found. Stop when you can describe how the work goes today, or when only a
person can settle what is left.

## What to leave out

Keep each file whose name marks it as containing secrets out of every listing and search. A
folder on the line "Folders:" is no part of `.qory`: search it. This holds for every form
you run on the target, of any tool or skill. Start each search, and each listing below one
level, at one source folder at a time: never at `.` or at a folder that is or holds
dependencies, build output, `.git` or `.qory`.

- With no Grep or Glob, search each source folder of each target's folder with
  `grep -r --exclude-dir=.git --exclude='.env*' -- <quoted word> <source folder>` and
  `find <source folder> -name .git -prune -o -name <quoted pattern> -print`.
- An agent with Grep and Glob searches with Grep, `glob: "!.env*"`, also when it has a
  shell, and runs no `grep`, and no `find` to search. Once it knows the source folders, it
  searches one at a time, with `path: "<folder>"`, and the files at the top by name, so that
  no search reaches a folder that an ignore file lists. It searches the source folders of
  each target's folder. It finds names with Glob, with a pattern that starts with a source
  folder, such as `src/**/<pattern>`, never with a bare `**/<pattern>`.

Never repeat a line that a search prints from a file whose name marks it as secret.

## For a build plan

For a build plan, read the newest approved acceptance criteria. For each criterion, and in
each folder on the line "Folders:", report under "Facts:", with path and line:

- The files that the change touches, and those that depend on them; for new behaviour, the
  folder where code of its kind lives, with one file there.
- The tests of that area: their folder, file naming, one test file, their helpers and
  fixtures, and the command that runs one test file.
- The commands of the checks: the linter, the type check, the build, the full suite and,
  for a demo, the command that starts the app and its address. For each command that runs
  tests, the path of the JUnit XML result file it writes, or none.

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

Write a file of a further repository with its path from the top of the working folder. Write
a file of a folder on the line "Folders:" as its name, a colon and the path inside that
folder. Write a file of a destination as its id, a colon and the path inside its folder,
such as `tg_8k2m4n6p8q0r2s4t: src/cart.ts`. Leave out "Destinations:", "Facts:" or "What
the files cannot show:" when it has no item. When a search finds nothing, write what it
searched. The last line is `done`, or `blocked` with the "Blocked:" line.
