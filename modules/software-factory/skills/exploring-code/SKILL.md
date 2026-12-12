---
name: exploring-code
description: Load before you search a target's files in a run. Contains how to name the destinations that a ticket concerns, which files belong to the target, the order to read them in, the search forms for the target, its further repositories, the other folders of the run and its destinations, how to keep files with secrets out of a search, what to find for a build plan, and how to report facts.
---

# Exploring code

Load ${qory:skills/run-artifacts} only when you lack Read, Grep or Glob, or have a shell:
then the forms in that skill apply here. When your guardrails list the only shell forms that
you run to list and search files, use those forms in place of each shell form of both
skills. You read the target's files in the working folder and in the folders of its
destinations. You change nothing in them.

## Name the destinations

When the question you got is to name the destinations that the ticket concerns, read only
the input file, as `reading-the-work` lists, and search no file: the run copies the files of
a destination only after this start. Name each destination with a `target.address` that the
work may need, by the ticket's words, names and addresses, and no other. Name at most 100,
each once. List each id under "Destinations:" as `- <id>`, and write
`- nothing: the question lists the destinations` under "What you searched:". When the
work needs no destination with an address, leave out "Destinations:".

In a later start, when the files show that the work needs a destination whose folder you did
not get, list its id under "Destinations:" too. The run copies more destinations once at
most, so list every one that the work needs.

## The target's files

The target's files include the files in the folder of each line `<id> <folder>` that you got
under "Destinations:": each folder contains the files of one destination. Change nothing in
them. List each folder, apart from `.git`, as "List a folder" lists.

Read the working folder as the line "Working folder:" that you got says. With
"Working folder: read", read it. With "Working folder: only with a target", or with no such
line, read nothing in it when the input file has no `target`. Any other value counts as no
such line. When you read nothing in it and got no line under "Destinations:" either, report
that under "What the files cannot show". When you read it, list it as "List a folder"
lists. The target's files are also the files in it apart from `.git` and `.qory`. When you
got the line "Further repositories: yes", they also include every further repository: a
folder under `.qory/repositories`, which belongs to the target: change nothing in it. List
each of them as "List a folder" lists. Without that line, write `.qory/repositories` in no
tool call, and search only the working folder and the folders under "Destinations:".

When you got the line "Folders:", the target's files also include each folder on it, an item
`<name> at <folder>`: the checkout of a change request of the run, at `<folder>` below the
top of the working folder. Read and search it as the working folder, and list it as "List a
folder" lists. Its files count as the target's files in every rule of this skill that names
the working folder.

With a shell, list the links before you read, also when you have Glob, unless your
guardrails name the only commands you run and these `find` forms are not among them. Before
you read a file, list the links one level deep in each folder on its path, from the top of
the working folder, of a folder under "Destinations:", of a further repository or of a
folder on the line "Folders:", down to the folder of the file. Before you read in a source
folder, as "List a folder" finds it, list every link in it. List the links of each folder
once:

```sh
find <folder> -maxdepth 1 -name .git -prune -o -type l -print
find <source folder> -name .git -prune -o -type l -print
```

Never read a path that these commands printed, or a path that goes through one of them: a
link can lead outside the target.

An agent with Glob lists with Glob, also when it has a shell, and runs no `ls` but the one of
step 1 of "List a folder"; with a shell it runs `find` only to list the links, as above. An
agent with no shell, or whose guardrails leave out these `find` forms, lists no links.

If no read, listing or search shows such a file, or the first call is refused, there are no
target's files: report that, because the work then rests on the ticket alone. That is
normal, because a target can be a place the run has no files of: never ask about it.

## List a folder

List a folder of the target in two steps, so that the list shows its source files and not
its dependencies:

1. See the names at the top of the folder, and only that level: with a shell, run
   `ls -A <folder>`; with a tool that lists one folder, give it the folder. Then read with
   Read the files there that show its layout: the ignore files, such as `.gitignore`, and the
   build file, which states the build tool, such as `package.json`, `pyproject.toml`,
   `go.mod`, `Cargo.toml`, `pom.xml` or `build.gradle`. When you can list no folder, read each
   such file by name: when a file is not there, the read fails: go on with the next. List and
   search nothing in a folder that an ignore file lists: such folders contain generated files,
   such as dependencies in `node_modules/`, `vendor/` or `.venv/`, and build output in
   `target/`, `build/` or `dist/`.
2. List one source folder at a time: a folder of code or tests that these files, the
   `README` or the ticket name, such as `src`, `lib`, `app` or `tests`. With Glob, give
   `path: "<folder>"`, or a pattern that starts with the folder, such as `src/**/*.py`. With
   no Glob, run `ls -A <folder>`. When no file names a source folder, take as source folders
   the folders at the top that step 1 showed, apart from `.git`, `.qory`, each folder that an
   ignore file lists, and each folder of dependencies or build output, also when no ignore
   file lists it. Read the source files at the top of the folder by name.

Give Glob no bare pattern, such as `*` or `**/*.ts`, on the whole working folder, on a whole
folder under "Destinations:", on a folder on the line "Folders:" or on `.qory/repositories`.
A bare pattern matches files at any depth, so it lists the dependency and build folders too,
and the list stops at 100 files.

## What to read

Read the target before you ask or propose. Stay inside what the ticket asks. Make no full
map of the target. Stop when the picture is clear: when you can describe how the work goes
today and propose a solution, or when only a person can settle what is left. Read in this
order:

1. The files at the top of the working folder, of each folder on the line "Folders:", or of
   each folder under "Destinations:", that describe the target, such as a `README`,
   contribution notes or a build file.
2. Search for the ticket's words: its names, messages, addresses and numbers.
3. The files the search finds, and the files beside them.

After the search, follow these from what you found, as far as the ticket or the question you
got needs:

- The path from a person's action to the outcome.
- The failure path: what happens when a step fails.
- The other users of what you found: what else depends on it.

## What to leave out

Keep `.git`, the rest of `.qory`, generated folders, such as dependencies and build output,
and each file whose name marks it as containing secrets out of every listing and search. A
folder on the line "Folders:" is no part of the rest of `.qory`: search it.
This holds for every form you run on the target, of any tool or skill. Start each search,
and each listing below one level, at one source folder at a time: never at `.` or at a
folder that is or holds dependencies, build output, `.git` or `.qory`.

- With no Grep or Glob, search each source folder of the working folder with
  `grep -r --exclude-dir=.git --exclude='.env*' -- <quoted word> <source folder>` and
  `find <source folder> -name .git -prune -o -name <quoted pattern> -print`.
- With no Grep or Glob and the line "Further repositories: yes", give each source folder
  of a further repository, under `.qory/repositories`, as `<source folder>` too.
- With no Grep or Glob and lines under "Destinations:", give each source folder of each
  such folder as `<source folder>` too.
- With no Grep or Glob and the line "Folders:", give each source folder of each folder on it
  as `<source folder>` too.
- An agent with Grep and Glob searches with Grep, `glob: "!.env*"`, also when it has a
  shell, and runs no `grep`, and no `find` to search. Once it knows the source folders, it
  searches one at a time, with `path: "<folder>"`, and the files at the top by name, so that
  no search reaches a folder that an ignore file lists. With the line "Further
  repositories: yes", it searches the source folders under `.qory/repositories` too,
  because a search with no path leaves that folder out. It searches the source folders of
  each folder under "Destinations:" and of each folder on the line "Folders:" too.
  It finds names with Glob, with a pattern that starts with a source folder, such as
  `src/**/<pattern>`, never with a bare `**/<pattern>`, as "List a folder" lists, and
  ignores what is under `.git` and the rest of `.qory`, but for each folder on the line
  "Folders:".

When a search prints a line of a file whose name marks it as containing secrets, do not
repeat the line.

## What the files show

A search that finds nothing shows only what the run can read. The thing you searched for
can be in a system the run cannot read. Name that system in the report, and state the
missing result as what the search found, never as a fact about that system.

## For a build plan

When the question you got is for a build plan, read the newest approved acceptance criteria
yourself, as `reading-the-work` lists. After the search above, settle these for each
criterion, and report each as a fact under "Facts:" with its path and line:

- The files that the change touches: where the behaviour lives today and which files depend
  on it. For a behaviour that is new, the folder where code of its kind lives, with one file
  there as an example.
- The tests of that area: their folder, the naming pattern of the test files, one test file
  as an example, the helpers and fixtures that tests there use, and the command that runs
  one test file.
- The commands of the checks, each with the file and line that state it: the linter, the
  type check, the build, the full suite and, when a criterion is shown in a demo, the
  command that starts the app and the address of the app. For each command that
  runs tests, the path of the JUnit XML result file that it writes, or the fact that it
  writes none.

With the line "Folders:", settle the tests and the commands of each folder on it too, from
the files of that folder.

A command that no file states goes under "What the files cannot show". Write no command that
you did not find. State where each thing is, and give no opinion on which change to make.

## Report

An agent whose expected output has this shape reports these three things in it:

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
folder, such as `example-web-1a2b3c4d: src/app/page.tsx`. Write a file of a destination as
its id, a colon and the path inside its folder, such as `tg_8k2m4n6p8q0r2s4t: src/cart.ts`.
Leave out "Destinations:", "Facts:" or "What the files cannot show:" when it has no item.
The last line is one word: `done` when you finished, and `blocked` when you stopped early.
Only `blocked` has the "Blocked:" line. Put any other line, such as a list of sources,
before the last line.
