---
name: checking-data-changes
description: Load before you review a change to stored data, after reviewing-changes and judging-findings. Contains what the review reads, the area it covers, the steps, what is blocking in that area and the proof it needs, and the check list.
---

# Checking data changes

Load `reviewing-changes` first and `judging-findings` next.

## What the review reads

- `diff`: read all of it.
- `commit`: also read the migrations before the changed one.
- `repositories`, when it exists: the `diff` and the copy of each other folder of the change.

You run no migration and read no database.

## The area

The migration, schema and model files of the change, and the code of the change that reads
or writes the table, column or field that they change: data that a change loses, makes fail
or leaves wrong. Write no finding about a migration that the change does not touch.

## Review of data changes

1. List the migration, schema and model files of the diff. Put the migrations in the order
   that they run.
2. Existing rows: for each migration, say what it does to a row that exists. Look for a
   dropped or renamed column or table; a type that gets narrower; a new `NOT NULL` with no
   default and no backfill; a new unique key, foreign key or check that a row that exists
   may break; and a changed default. Find in the earlier migrations and in the code which
   values a row can have.
3. The way back: look for an `up` with no `down`, a `down` that raises or does nothing, and
   a `down` that cannot restore what `up` removed. A step that cannot be undone needs a
   guard that the migration shows: a copy of the data, or a check that the data is unused.
4. Order and drift: look for a migration whose number or time is older than a migration
   that exists, two migrations that change the same table in conflict, a model or schema
   file that has a field with no migration, a migration with no change to the model, and a
   schema dump that the change does not update.
5. The code that reads and writes: Grep the copy for each column, table or field that the
   change drops, renames or retypes. Code that still reads the old name, writes the old
   type, or leaves out a new required field is a bug of this area.
6. Old code on the new schema: look for a migration that drops or renames a column or
   table, or adds a required column with no default, in the same change as the code that
   stops using it. Check a file of the repository, such as a rolling deploy, to see whether
   the two releases overlap.
7. Wide writes: a data migration or a backfill with no `where`, a `where` wider than its
   rule, a delete that cascades to tables outside the migration, and an update of every
   row in one statement on a table that a file of the repository shows as large.
8. Locks: an index made with no `CONCURRENTLY` where the database supports it, a column
   with a default added on a database version that rewrites the table, and a data step in
   the same transaction as a change of structure. Give the table size that a file of the
   repository shows.
9. The same defect in another migration of the change is a separate finding for each one.

## Blocking in this area

- `blocking`, each when it breaks an acceptance criterion or is a case of "Severity" of
  `reviewing-changes`, with a `failing input` traced through the quoted lines, or loses
  data, with any proof: a row that the earlier migrations or the code can make, and that
  makes a migration of step 2 fail; code of step 5 that fails on the new structure; old code
  of step 6 that fails during the deploy, when a file of the repository shows that the two
  releases overlap.
- `blocking`, with any proof, as data loss: a row that the earlier migrations or the code
  can make, and that a migration of step 2 changes; a step 3 that destroys data with no way
  back and no guard; a write of step 7 that reaches rows outside its rule.
- `non-blocking`: such a migration or code in none of these cases; a missing `down` for a
  step that loses no data; drift of step 4 that breaks nothing; old code of step 6 with no
  file that shows an overlap; a lock of step 8 with no size to show; a break of a rule of
  the repository, with a `broken rule` proof that quotes the file and the line of the rule.

## Check list

- Each dropped, renamed or newly required column is checked against the code of the release
  before.
