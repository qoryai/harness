---
name: redis-client
description: "Role note for code that uses Redis: one client, timeouts and retries, key prefixes and expiry, commands that block, and tests."
notes_for: [developer, debugger, reviewers]
paths: ["**/redis*.*", "**/redis/**", "**/*-redis.*"]
---

# Redis client

- Make one client per process, and reuse it. Make no client per request.
- Set a timeout on each command, and a retry with a limit on the count.
- Give each key a prefix, such as `orders:`, and an expiry.
- In the code of a request, run no `KEYS` and no command that blocks, such as `BLPOP`. Use
  `SCAN` in place of `KEYS`.
- In unit tests, use a test double or a mock of the client, not a Redis server.
