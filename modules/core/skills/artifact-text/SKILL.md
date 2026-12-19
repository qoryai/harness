---
name: artifact-text
description: Load before you write or review any text that a run pushes as an artifact. Contains the rules on characters, links, words, secrets and JSON, the rules of a Markdown document, and a check list.
---

# Artifact text

These rules apply to every text in every file that a run pushes. The skill for an artifact
lists its members, and which of them members read.

## Rules

- Use no image in Markdown, unless the skill for that artifact allows one. Use no raw
  HTML.
- Tab and line feed are the only control characters a text may contain, and a member that
  its skill lists as having no tab or line feed contains neither. In JSON, write them as
  `\n` and `\t`, and use no other escape, such as `\u001b`.
- No text contains one of these characters, nor a `\u` escape of one, also when you copy
  text:
  - the bidirectional marks and controls U+061C, U+200E, U+200F, U+202A to U+202E and
    U+2066 to U+2069;
  - the invisible characters U+00AD, U+180E, U+200B, U+2060 to U+2064, U+FEFF and U+FFF9
    to U+FFFB;
  - the line and paragraph separators U+2028 and U+2029.
- The address of each link in a text is an absolute `https://` address of at most 2048
  characters. Its host part is not empty and has no `@` and no `\`. The address has no
  space, no control character and none of the characters above.
  The one exception is a file of the same artifact version that the skill for that
  artifact allows you to link by its file name.
- Never write the words of the system that runs you in a text that members read, such as
  `qory`, `questions.json` or an id such as `q4`. Words that members see on screen, such as
  work item and question, are fine.
- Write no secret, token, password or credential, nor a part of one. Write where it is
  instead, such as "The ticket's second comment contains a password."
- Put no executable code or script in a text, unless the skill for that artifact allows it.
  Write no harmful content.
- A JSON file is valid JSON, with each key once in each object.

## Markdown that members read

These rules apply to each Markdown text that members read, such as a document, the
`context` of a question, a reply or the text of a change. Where the skill for the artifact
sets the form of a heading, a line, a section or a table, that form applies, because a
program or a later step reads it.

- Put the point first: a summary, or the first sentence of a short text.
- In a text of more than one part, give each part a heading, and write it as short points,
  one fact per point.
- Write the key words of each point and of the summary in bold.
- Quote each text that the product shows, and the words of a person, once, in double
  quotes, with each translation in brackets after it. Quote a text of more than one sentence
  on a line of its own that starts with `>`.
- Use a table only for a grid, as `simple-communication` lists. Write no column of how
  things are today next to one of how they are after, and no "None" or "Not stated" for what
  is new.
- Keep every fact that the reader needs: these rules change the form, never the content.

## Markdown documents

A Markdown document is a Markdown text whose skill states that it follows this section and
lists its sections and parts. A part is one piece of the work.

- Start with `## Summary`: two or three sentences on the outcome.
- `## Background`, when present, starts with one paragraph of one or two sentences on why
  the work exists, and adds only the facts that the reader needs to follow the parts.
- Give each part a `###` heading, such as `### Refund email`. A part may open with a
  picture that its skill allows: a Mermaid diagram for a flow, or an SVG wireframe for a
  screen, an email or a form.
- Write a change to something that exists in its point, as the old value, an arrow and the
  new value: 9:00 to 17:00 → 8:00 to 20:00.
- State each fact once.
- Keep it to at most 450 words, without the background after its first paragraph, the
  diagrams, the wireframes, the tables and the sections that its skill leaves out.
- When it has a newest version, edit the run's copy in place, as `reading-the-work` lists.

The skill for a Markdown document can replace a rule of this section: it lists the rule, and
its rule applies.

## Sentence rules

Load ${qory:skills/simple-communication} before you write or review a text that members
read. Where this skill or the skill for an artifact sets a rule, such as a section, a limit,
a word or the form of an item, that rule applies in place of `simple-communication`. Two of
its rules apply this way:

- Rule 1: in a text that describes a system, a change or a decision, use the active voice
  and the present tense. Use the second person only where the text tells a member to act.
- Rules 15 and 16: a claim cites its source in the form that the skill for the artifact
  sets, never as a path.

## Check list

For the writer before it reports, and for a reviewer:

- Every count and length is within its bounds, and no text contains an assumption.
- No text breaks a rule of § Rules, or rule 21 of `simple-communication`.
- You started from a copy of the newest version, and each line that no answer, review
  comment, note or finding concerns is as that version has it, unless its form is one that
  this skill or the artifact's skill no longer asks for: then it has the form they ask for,
  with the same facts.
- Each Markdown text that members read follows "Markdown that members read", a Markdown
  document follows "Markdown documents", and each text that members read follows § Sentence
  rules.
