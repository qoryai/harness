---
name: postgresql-changes
description: "Role note for changes to a PostgreSQL database."
notes_for: [developer, debugger, planner, reviewers]
paths: ["**/*.sql", "**/migrations/**", "**/db/**"]
---

# PostgreSQL changes

- `ADD COLUMN ... NOT NULL` on a table with rows needs a default.
- Use `CREATE INDEX CONCURRENTLY` on a large table.
- Pass each value as a parameter. Never build SQL by joining strings.
- Index each foreign key. Run no query in a loop over rows.
