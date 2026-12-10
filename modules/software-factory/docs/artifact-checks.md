# The push check of a demo script

This file covers which version of the demo scenarios the push check of `demo-script`
compares a script with.

Paths are relative to `modules/software-factory/`.

## The approved version

The store of a push check has `index.json`, the newest version of each type, and the
approved version when it is another one. The push check compares each script with its
scenario in the approved demo scenarios, and with the newest version only when none is
approved (`approvedScenario` in `skills/running-a-software-workflow/types/demo-script.cjs`,
`approved` in `skills/running-a-software-workflow/lib/build.cjs`). So a newer version that
is not approved changes nothing for a script written from the approved one. The check reads
no `source.sha256` of the script.

## A version that a note links

A check in a session also accepts a version above the approved one that a member's note
links. The push check cannot read a link: its store has no criteria, lock or questions for
it. So it refuses a script of such a version until Qory Apiary serves the version as
approved.

## A store that lacks the approved version

When `index.json` names an approved version and the store has no folder for it, the push
check exits 3 with "Report to a member: the push store lacks demo-scenarios version <N>,
the approved version." No agent can fix it.
