---
name: checking-security
description: Load before you review a change for security holes, after reviewing-changes and judging-findings. Contains what the review reads, the area it covers, the steps, what is blocking in that area and the proof it needs, and the check list.
---

# Checking security

Load `reviewing-changes` first and `judging-findings` next.

## What the review reads

- `diff`: read all of it, and each file of the diff in the copy at `commit`.
- `repositories`, when it exists: the `diff` and the copy of each other folder of the change.

## The area

The whole change, for a security hole that it adds: a way for a person or a program to read,
change or run what they may not. Write no finding about code that the change does not touch
and does not newly call.

## Review of security

1. List the entry points that the change adds or changes, such as a route, a handler or a
   webhook. For each, name who can reach it and what that person may do.
2. Authentication: a login, a session, a token or a key that the change issues or checks.
   Look for a check that a path skips; a token whose signature, expiry or audience is not
   verified; a password that is stored or logged as typed, or hashed with a fast hash with
   no salt.
3. Authorisation: for each entry point of step 1, find the line that checks who asks, and
   the line that checks that this person owns the record. Look for a check that comes after
   the action, a role check with no owner check, and a default that allows.
4. Input from outside: follow each value that a stranger sets to where it ends. Look for a
   value that reaches a query, a shell command, a file path, a template, a deserialiser, a
   redirect address or the address of a fetch, and for output that puts the value into a
   page with no escaping.
5. Secrets and cryptography: a key, token or password in code, a fixture, a log or a URL; a
   hash, cipher or mode that is weak for its use, a fixed nonce or salt, a random value from
   a source that is not made for keys, and a check of a certificate that the change turns
   off. Never write the value in your report, also not in a quote: write `<value left out>`
   in its place, and name the file and the line.
6. Dependencies: read the lockfile change beside each changed manifest. Look for an unused
   dependency, a version range with no upper bound or `latest`, a source that is a branch or
   a URL, a lockfile change with no manifest change, and a new install script.
7. CI workflows: a shell line that runs a value that an outside person sets, such as a
   branch name; a trigger that runs with secrets on a change from outside; `permissions`
   wider than the job needs; an action referenced by a movable tag or branch; and a step
   that prints a secret.
8. Settings that widen access: a listening address open to every host, a cross-origin rule
   that allows every origin together with credentials, and a cookie with no `HttpOnly`,
   `Secure` or `SameSite` setting. In infrastructure code: a container that runs as root, a
   secret in an `ENV` line or a build argument, and a network rule or a storage bucket open
   to everyone.

## Blocking in this area

- `blocking`, with a `failing input` traced through the quoted lines: an entry point of
  steps 3 or 4 that a person with no right reaches; an input of step 4 that reaches a sink;
  a real secret of step 5 in the change; a check of step 2 that a path skips; or a `failing
  check`.
- `non-blocking`: a dependency or workflow setting of steps 6 to 8 that widens risk and that
  you cannot trace to a person who gains access, such as an unpinned version; a weak
  algorithm used for a value that grants no access; a break of a rule of the repository,
  with a `broken rule` proof that quotes the file and the line of the rule.

## Check list

- No secret value is in your report.
