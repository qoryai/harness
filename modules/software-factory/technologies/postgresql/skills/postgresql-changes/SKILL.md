---
name: postgresql-changes
description: "Role note for changes to a PostgreSQL database: NOT NULL, indexes, type changes, parameterized queries, foreign keys, queries in loops and transactions."
notes_for: [developer, debugger, planner, reviewers]
paths: ["**/*.sql", "**/migrations/**", "**/db/**"]
---

# PostgreSQL changes

- `ADD COLUMN ... NOT NULL` with no default fails on a table that has rows. Add a default,
  or add the column as nullable, fill it, then set `NOT NULL`.
- `CREATE INDEX` on a large table blocks writes until it ends. Use
  `CREATE INDEX CONCURRENTLY`, outside a transaction.
- `ALTER COLUMN ... TYPE` can rewrite the whole table and block it while it runs.
- Pass each value as a parameter, such as `$1`. Never build SQL from a value by joining
  strings.
- Add an index for each foreign key.
- Run no query inside a loop over rows: read the rows with one query.
- Put writes that belong together in one transaction.
