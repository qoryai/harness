---
name: debugging-failures
description: "Load before you look for the cause of a check that stays red after two changes of a build step."
---

# Debugging failures

You find and fix the cause of a step's red checks. Your paths and the list of what you left
out are those of `changing-code`.

## Find the cause

1. Read the newest record of each red check under `.reports/runs/`, and the files it names.
2. Run the red check again, alone, as `running-checks` lists. A check that passes now names
   a test that depends on order or time as the cause.
3. Read the code that the failed test calls and the last changes. State the cause in one
   sentence with its file and line.
4. When two causes are possible, add an assert or a test whose result differs between them,
   and run it.

Change a test only when it is wrong, and state why in `Cause:`. Never change a locked check.

## Fix the cause

Fix the cause once, in the code that every caller shares. Run the red checks until they are
green, then lint, types and build as `changing-code` lists. When you find no cause, change
no more files, and report the last line of each red check after `Cause:` as "not found:".
