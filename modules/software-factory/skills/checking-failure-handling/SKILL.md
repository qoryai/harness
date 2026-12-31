---
name: checking-failure-handling
description: Load before you review how a change handles failure, after reviewing-changes and judging-findings. Contains what the review reads, the area it covers, the steps, what is blocking in that area and the proof it needs, and the check list.
---

# Checking failure handling

Load `reviewing-changes` first and `judging-findings` next.

## What the review reads

- `diff`: read all of it.
- `commit`: read the callers of each changed function, which handle its errors and timeouts.
- `repositories`, when it exists: the `diff` and the copy of each other folder of the change.

## The area

The whole change, for a failure that it drops, repeats or leaves half done: an error, a
timeout, a message that is lost or delivered twice, and a worker that stops. Write no
finding about code that the change does not touch and does not newly call.

## Review of failure handling

1. List each place where the change calls another system or runs later, such as a network
   call, a database write, a publish to a queue or a background job. For each, name what can
   fail and what the code does then.
2. Errors: look for an error that is caught and dropped; an error that is logged and then
   treated as a success; a failure that returns a value that looks like a result, such as an
   empty list or `0`; a catch so wide that it hides a fault in the code; an error that is
   replaced by a new one that loses the cause; and a state that is `done` before the work
   finished.
3. Timeouts: for each call out of step 1, find its timeout. Look for a call with none, where
   the default waits for ever; a timeout longer than the timeout of the caller; and a lock
   or a wait with no limit.
4. Retries: look for a retry of an action that does harm twice, such as a payment, with no
   key that makes the second try a no-op; a retry with no limit or with no wait between
   tries; a retry of an error that cannot change, such as a rejected input; and a retry
   inside a retry.
5. Queues and jobs: look for a message that is acknowledged before its work finishes; a
   message that fails and returns to the queue for ever, with no limit and no dead-letter
   place; a job that does its effect twice when the queue delivers a message twice; a job
   that stores a whole record where its id would do; and a job that starts jobs with no
   limit.
6. Cleanup: for each error path, find what the step took, such as a file, a connection or a
   lock. Look for one that stays open or taken, and for a write of several steps that stops
   in the middle with nothing that undoes the first steps.
7. Workers and shutdown: look for a background task whose failure stops the whole program
   with no log, a worker that no signal stops, and an error in a task that nobody reads.
8. The same defect in another place of the change is a separate finding for each place.

## Blocking in this area

- `blocking`, with a `failing input` traced through the quoted lines or a `failing check`,
  each when it breaks an acceptance criterion or is a case of "Severity" of
  `reviewing-changes`: an error of step 2 that is dropped, so that the caller gets a result
  that is wrong; a retry of step 4 that does its harm twice; a message of step 5 that fails
  for ever.
- `blocking`, with any proof, as data loss: a message of step 5 that a crash loses; a step 6
  that leaves a half-written state.
- `non-blocking`: such an error, retry or message in none of these cases; a call with no
  timeout when the failure that the proof needs depends on a setting that the repository
  does not show; a retry with no wait that does no harm; a worker of step 7 with no stop
  signal; a break of a rule of the repository, with a `broken rule` proof that quotes the
  file and the line of the rule.

## Check list

- Each call out has a timeout shorter than the timeout of its caller.
