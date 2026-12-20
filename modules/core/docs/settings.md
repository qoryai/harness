# The Claude Code settings of core

This file explains the deny rules in `modules/core/settings/claude/settings.json:69-74`.

The rules deny Edit of `.reports/**/*.json` and of `.reports/*.json.lock*` under the run's
artifact folder `/tmp/qory-artifacts` and under `.qory/artifacts`. `.reports/*.json.lock*`
matches the locks of `checks.cjs starts` and `checks.cjs report` and their `.break` files,
so no agent can make a lock that makes `starts` or `report` wait and exit 3.

An Edit rule also covers the Write tool, so no agent can change the counts of `starts`,
the results of `report` or the count of `end` with a write tool. `checks.cjs` writes those
files itself, and no Edit rule covers that write. The reports, the `.md` files and
`points.json` stay writable.

A review session's main agent can write only `qory.review_session.reports`, so it writes
`points.json` in `session/` there, not in the artifact folder. qory reads each `.json` file at
the top of that folder as a reviewer's report.

The rules cover no shell command. For the shell, the tool guard runs the rules of
`modules/core/hooks/reports-guard.cjs`.
