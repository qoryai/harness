---
name: simple-communication
description: Load before you write any text a person reads, such as a chat reply, a status report, a decision request, a commit message, a code comment, a pull request description, documentation, UI text, CLI output or an error message. Contains the order of work, the sentence rules, and what each kind of text must contain.
---

# Simple communication

## First principle

Write as little as the reader can act on, and never less. Ask three questions before you
keep a sentence: does it need saying at all, is it already said in another place (say it
once, there), and would the reader understand it anyway? Delete the sentence when the
first answer is no, or the second or third is yes. Keep every fact and piece of context
that the reader needs: if the reader has to come back with a question, the text was too
short. The reader is competent, English may be their second language, and they often lack
your context.

## How to write any text

1. **Decide the reader, where they read the text, and its kind.** If the reader lacks
   your context, apply § Write for a cold reader. Find the ceiling in § Length per kind of
   text.
2. **Write the point first.** Answer § The two questions. If the reader must act, the
   action is the first sentence, after at most one sentence of cause. A decision request
   follows § Decision requests instead.
3. **Apply § Sentence rules.**
4. **Trim.** Delete what is already in front of the reader, every word the rules flag, and
   every second statement of a claim. Never cut a field, link or status marker that the
   project requires, or a fact the reader needs to act.
5. **Compare the text with its entry** in § What each kind of text needs.

## The two questions

1. **What happened?** The exact cause in plain words. A code by itself is not a cause.
2. **What do I do?** One step the reader can do with what is in front of them: the file to
   edit, the command to run, the button to click. If nothing: "No action needed."

If you do not know the cause, write what you checked and what is still unknown. A pointer
to a log is not a cause.

- **Before:** "Job failed (exit 1). See logs for details."
- **After:** "Run `make migrate`, then push again. The test database has no `orders`
  table, because the migration `0042_orders.sql` did not run in CI."

## Write for a cold reader

A cold reader, such as a subagent with an empty context, was not there when you did the
work.

- State the goal in one sentence before any detail.
- Write the full path, command, branch or commit.
- Define each term the reader may not know where it first appears.
- Do not write "above", "below", "earlier" or "as discussed". Restate the fact or link to
  it.
- Link only to pages the reader can open. For a private dashboard or a path on your
  machine, write in words what it shows.
- Make the reader's change or request the subject, not an internal component.

## Sentence rules

Longer examples are in [the examples file](references/examples.md), and word swaps in
[the word list](references/word-list.md).

### Build the sentence

1. **You, active, present.** Second person, active voice, present tense, with the actor as
   the subject: "Clear `/var/cache/app` before you upgrade."
2. **Condition before instruction.** "If the health check fails twice, roll back the
   release."
3. **One sentence, one idea; conclusion first.** Reasons follow the conclusion.
4. **Subject and verb near the front.** Start no heading or instruction with an -ing form.
5. **Each modifier next to the word it changes.** "Deploy only the API service."
6. **Different openers.** Three sentences in a row with the same opening become one
   sentence or a list.

### Name things exactly

7. **A noun, not a pronoun for an idea.** When `this`, `it` or `that` could point to more
   than one noun, write the noun again.
8. **One word for one thing, one thing for one word.** A "job" stays a "job", never a
   "task" later.
9. **No bare id or code.** "the request timed out after 30 s (`ERR_TIMEOUT`)". Leave an id
   bare only when its list is visible beside it.
10. **No vague "own".** Never write the possessive "own" ("its own", "on its own", "their
    own copy"). Name the thing: "The job writes to `build/out/`, which no other job writes
    to." "Own" as a verb is fine.
11. **Plain verbs and plain words.** "You approve it", not "approval is granted"; "use",
    not "leverage".
12. **The jargon test.** Avoid a specialized term with a plain phrase, or define it once in
    parentheses and keep it. A name that you coin is a term too. Keep the domain terms the
    reader needs (`cron`, `migration`); delete process jargon such as "surface the delta".

### Say only what the reader can check

13. **Software is not a person.** A program does not want, think, see, decide, know,
    answer or refuse, and is not "asked". Name the operation and its result: "The call to
    the Docker daemon timed out after 5 seconds." When the subject is a record, script,
    file or option, use what code does: runs, reads, writes, returns, calls, exits.
14. **Data does not speak.** When the subject is a document, a UI element, a record, code
    or data, do not use name, carry, hold, tell, say, give or own as its verb. Say what it
    has, contains, is, shows, links to or is set to. A person, or a program that writes
    output, may use them.
15. **Numbers, not adverbs.** "The page loads in 0.3 s, down from 2.1 s." Replace words
    that age (currently, new, latest, soon) with a version, a date, or nothing. Name the
    moment of "today", "now" or "before".
16. **Hedge only with information.** "Untested on PostgreSQL 13", not "should mostly
    work". Claim that software always or never does something only with evidence. Give
    each claim a source the reader can open, and claim no more than it shows.
17. **No feeling words.** Delete robust, seamless, powerful, elegant, dramatic and
    genuinely. Write "silently" only when the code failed with no error or log line.

### Cut

18. **No filler, flattery or shouting.** Delete just, obviously, simply, easy, please note,
    I think, "please" in an instruction, exclamation marks, imperatives in capitals and
    bold half-sentences.
19. **Say it once.**
20. **No shapes that try to sound important.** State the fact, once. No negation setup
    ("It's not a network issue. It's DNS." becomes "DNS lookups fail."), no fragment for
    weight, no rhetorical question, no announcement ("The impact is significant.").
21. **No reply to the reviewer.** An artifact states the outcome: "As requested, the form
    has a phone field." becomes "The form has a phone field." A question and a reply to a
    review comment are written to a person, so this rule does not apply to them.

## Length per kind of text

Ceilings, not targets. Move extra detail into a collapsed block or a linked page. Never
cut a fact that a decision depends on.

| Kind of text | Ceiling | Order |
|---|---|---|
| Chat or terminal reply | 5 sentences for a question | answer, then evidence |
| Update while you work | 1 sentence | the event |
| Status report | 150 words | done, left, blocked |
| Decision request | 200 words before the first option | deciding fact, terms and idea, today, why now, question, options, reason |
| Commit message | subject 50 characters (72 at most), body lines 72 characters | change, then why |
| Code comment | 3 lines, unless it documents a contract | the fact that the code cannot show |
| CLI output | 1 line per event; on success, 1 result line by default | progress, then the result last |
| Error message in code | first line 100 characters, and that line contains the fix | fix, cause, value |
| Pull request description | 200 words of visible prose | problem, change, tests |
| Brief for a subagent | as long as the task needs | goal, context, limits, done |
| Skill or agent instructions | as long as the meaning needs; each rule once |
| Documentation | one task or one concept per page or section | goal, steps, result |
| Design document or requirement | 1,500 words; split a larger design | problem, cost, design |
| UI text | 3 words on a button, 2 sentences in a message | action, then result |

## Send only what someone needs

- Send a message only when the reader must act, a result is ready, or you decided or
  refused something the reader must know. No progress-only messages.
- State a status that is true when the reader reads it: "CI is running on `a1b2c3d`", not
  "ready to merge".
- Write a report in the first person: "I fixed the failing test."

## Decision requests

Recommend an option in every decision: you have read the code and the logs, and the
reader has not.

**Before you ask**

- Decide what you can: a common default, an answer in the code, or an option that costs
  nothing. Mention the choice.
- One decision per request.
- When you need a fact, not a choice, offer no options. List the steps to get the answer
  and what each result means.

**Write the request in this order**

1. **The deciding fact**, in the first sentence, with any term in it defined (rule 12).
2. **Terms and the idea.** Define each other term before its first use, then state the
   idea the choice depends on. Ids, dates and counts come after.
3. **Today.** How it works at a named moment ("on `main` at `4e1c9b0`"), on one real case
   with small values.
4. **Why now.** One sentence.
5. **The question and the way to reply.** One question, and a reply mechanism that works.
6. **The options.** At most three, labelled (a), (b), (c), your pick first, marked
   "(recommended)"; in a tool with answer buttons, "(Recommended)". No preamble and no
   table. Each option has four lines:
   - **After:** what changes, shown on the case from step 3.
   - **Cost:** every loss.
   - **Affects:** the people for whom the result changes.
   - **Undo:** whether and how to reverse it, and who does it.

   Mark each part "built" when the option adds it, and "kept" when it exists today.
7. **The reason.** At most two plain sentences about cost.

Give each claim a source (rule 16). For a change to a screen, show the screen today and
after. Never set a default for silence. A worked request is in [the examples
file](references/examples.md), section 2, and a question of fact in section 9.

## What each kind of text needs

If only an agent reads CLI output, an error message or UI text inside a run, write it for
that agent.

- **Chat or terminal reply.** The answer first, then evidence. Correct an earlier statement
  without apology. For several facts, a `label: value` block.
- **Update while you work.** One sentence, only for a result, a new plan or a blocker.
- **Status report.** Done, left, blocked, with counts and the commit, branch or build it
  applies to.
- **Decision request.** § Decision requests.
- **Commit message.** An imperative subject that states the change, and a body with why
  and what it changes for a user. No praise such as "clean" or "better".
- **Code comment.** Only what the code cannot show: a limit, an assumption, or why this
  approach.
- **CLI output, error message, UI text.** Write for the person who reads it, never for
  agents or for the team that built the product: each sentence helps them act and uses
  only words they know. Internal parts and edge-case rules go to the docs.
  - CLI output: one line per event. Results to stdout; progress, warnings and diagnostics
    to stderr. The result line last. On success, only the result by default, more behind a
    flag such as `--verbose`, machine-readable output behind `--json`. No banners or emoji,
    and never colour as the only signal.
  - Error message: the fix, then the cause, then the bad value, with the fix on the first
    line: "Set `DATABASE_URL` in `.env`. The server cannot start without a database
    address." Write "try again" only if a retry can succeed.
  - UI text: the same words as the docs. A button names its action: **Delete branch**,
    not **OK**. An empty state or a confirmation answers the two questions.
- **Pull request description.** The problem as a user meets it, what the change does, and
  how you tested it. Link the issue. Keep every field the template requires.
- **Brief for a subagent.** The goal and its reason; the files, paths and commands; the
  rules and limits, including what not to touch; what "done" means; and what to return.
  Write the facts in, not "use the context".
- **Documentation.** One task or concept per section. Numbered steps, each condition before
  its step. Each rule says what the reader sees when they break it. Describe what the
  software does today.
- **Design document or requirement.** Include what the problem costs and the reason for
  this design.

## Formatting

- Code font for what the reader types or a program prints: commands, flags, paths, fields,
  values.
- Bold for a button, tab or menu item, with `>` between levels: **Settings > Tokens**.
- Link text that describes the target; never "here" or a bare URL.
- Numbered lists for steps in order, bulleted lists for the rest.
- A table to compare two or more items on two or more attributes. No one-column table.
- Sentence case in headings. No headings in a message under 150 words.
- Dates as `2026-10-18`, versions as exact numbers. A serial comma.
- No fact that exists only in an image.

## Precedence

A project's rules and word list come before this skill. Never remove a field, link or
marker that a project requires.
