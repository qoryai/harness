---
name: redis-client
description: "Role note for code that uses Redis."
notes_for: [developer, debugger, reviewers]
paths: ["**/redis*.*", "**/redis/**", "**/*-redis.*"]
---

# Redis client

- One client per process. A timeout and a limited retry on each command.
- Each key has a prefix and an expiry.
- In a request, no `KEYS` and no blocking command.
