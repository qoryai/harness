---
name: drizzle-migrations
description: "Role note for Drizzle schemas and migrations: generated migrations, applied migrations, the snapshot and the journal, and the Files of a schema change."
notes_for: [developer, debugger, planner, reviewers]
paths: ["**/drizzle.config.*", "**/drizzle/**", "**/db/schema.ts", "**/db/schema/**"]
---

# Drizzle migrations

- Change the schema first. The developer and the debugger then run
  `checks.cjs command generate`, which runs `drizzle-kit generate`: it writes the migration,
  its snapshot and `meta/_journal.json` from the schema.
- Never edit a migration that a database has applied, or `meta/_journal.json`. Write a new
  migration instead.
- A change has the snapshot and the journal together with its migration.
- A deliverable that changes the schema lists `drizzle/**` in its Files, so that the
  migration, the snapshot and the journal are in scope.
