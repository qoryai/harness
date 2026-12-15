---
name: drizzle-migrations
description: "Role note for Drizzle migrations."
notes_for: [developer, debugger, planner, reviewers]
paths: ["**/drizzle.config.*", "**/drizzle/**", "**/db/schema.ts", "**/db/schema/**"]
---

# Drizzle migrations

- After a schema change, the developer or debugger runs `checks.cjs command generate`.
- Never edit an applied migration or `meta/_journal.json`.
- List `drizzle/**` in the Files of a schema change.
