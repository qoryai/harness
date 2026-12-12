# The technical decision record

This file covers why the `decision-record` of `record-technical-decisions` has no line that
states the spec version it was written for.

Paths are relative to `modules/software-factory/`.

## No "Spec version:" line

The record has no "Spec version:" line. The session pushes the record only when it changed
(`skills/workflow-record-technical-decisions/SKILL.md:45-46`), so a record that did not
change gets no new version. A line with the spec version would then force a push for each
new spec version, or show a version that is out of date. The parts of a record are in
`skills/writing-decisions/SKILL.md:30-56`.
