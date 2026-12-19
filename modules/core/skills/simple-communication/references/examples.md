# Before and after

Open this file when you want a full example of a kind of text. Each "after" applies
[SKILL.md](../SKILL.md).

## 1. A failed CI job, reported to the author

**Before**

> Pipeline `build-and-test #812` did not complete successfully (`stage=verify`,
> `status=E_CHECK`). Please investigate the cause described above and push a fix.

**After**

> Add the new `RATE_LIMIT_PER_MINUTE` setting to `config/example.env`, then push. The
> config check compares `config/example.env` with the settings that the code reads.

Rules: § The two questions, 9, 18, § Write for a cold reader.

## 2. A decision request

**Before**

> During the schema update, several inconsistencies were encountered in the data.
> There are three options for how to proceed: (a) merge (b) halt (c) skip. Please
> advise.

**After**

> **Deciding fact:** 37 email addresses each belong to two accounts, so the unique index
> that `0057_unique_email.sql` adds to `users.email` cannot be built.
>
> **Terms:** an *archived account* is moved from `users` to `archived_users`. It cannot
> sign in, and an administrator can move it back from **Admin > Accounts**. The choice
> depends on one idea: which account of each pair can sign in.
>
> **Today** (on `main` at `4e1c9b0`), sign-in uses the account created first
> (`auth/login.py`, line 88). For example, `ana@example.com` belongs to account 1041 (no
> projects) and to account 7730 (6 projects). Ana signs in to 1041 and sees none of her
> projects.
>
> **Why now:** the migration is the last step before release 2.4.
>
> How should the migration handle the 37 pairs? Reply in this chat with a letter.
>
> - **(a) Archive the older account of each pair (recommended).**
>   - After: Ana signs in to 7730 and sees her 6 projects. The index is built.
>   - Cost: the data in the 37 older accounts is hidden until an administrator moves
>     an account back.
>   - Affects: the 37 people with two accounts, and the support team.
>   - Undo: an administrator, one account at a time, from **Admin > Accounts**.
> - **(b) Stop the migration until someone merges each pair by hand.**
>   - After: Ana signs in to 1041 until her pair is merged. The `users` table is kept,
>     and the index is not built.
>   - Cost: release 2.4 waits until one person merges 37 pairs by hand.
>   - Affects: everyone who waits for release 2.4, and the 37 people.
>   - Undo: an operator restores a merged pair from the nightly backup.
> - **(c) Delete the older account of each pair.**
>   - After: Ana signs in to 7730. Account 1041 and its data are gone.
>   - Cost: the data in the 37 older accounts is lost.
>   - Affects: the 37 people, permanently.
>   - Undo: an operator, from the nightly backup, within 30 days.
>
> I recommend (a): it keeps release 2.4 on schedule, and no data is lost.

Rules: 8, 15, 16, § Decision requests.

## 3. A status report

**Before**

> I've been making good progress on the API work. Things are mostly in place now, and
> I'll circle back on the remaining bits soon.

**After**

> On branch `feature/pagination`, at `4e1c9b0`:
>
> - Done: `GET /projects` and `GET /users` return `next_cursor`, with 18 new tests.
> - Left: `GET /audit-log`.
> - Blocked: none.

Rules: 15, 18, § What each kind of text needs.

## 4. A chat reply to a question

**Before**

> Good catch! It depends on configuration, but generally speaking, in most setups, a
> logged-out user would not be able to get to that endpoint.

**After**

> No. A logged-out user gets `401` from `/admin/export`, because `require_session`
> runs before every route under `/admin`.

Rules: 16, 18.

## 5. A commit message

**Before**

```text
Huge refactor of config loading, way cleaner and faster now!!
```

**After**

```text
Read config from $XDG_CONFIG_HOME first

Users who keep dotfiles under $XDG_CONFIG_HOME had to symlink the
config file into their home directory. The loader reads
$XDG_CONFIG_HOME/tool/config.toml, and uses ~/.toolrc only when that
file is missing.
```

Rules: 15, 17, 18, § Length per kind of text.

## 6. An error returned by code

**Before**

```go
return errors.New("invalid configuration, please check your settings and try again")
```

**After**

```go
return fmt.Errorf(
    "set listen_port in %s to a number from 1024 to 65535; it is set to %q",
    path, raw,
)
```

Rules: § What each kind of text needs.

## 7. Pull request text

**Before**

> Fixed the bug. Cleaned up some stuff along the way. Should be good to go!

**After**

> Uploading a file with a space in its name returned `400` (#214). The upload handler
> decodes the file name before it validates it.
>
> Tests: a new test uploads `quarterly report.pdf` and checks for `201`.

Rules: 16, 18.

## 8. A brief for a subagent

**Before**

> Look into the flaky test we talked about and fix it if you can.

**After**

> Goal: make `test_export_csv` in `tests/test_export.py` pass on every run. It fails on
> about 1 run in 10 in CI.
>
> Known so far: the failures show rows in a different order. The export query in
> `app/export.py` has no `ORDER BY`.
>
> Limits: change only `app/export.py` and `tests/test_export.py`. Do not commit.
>
> Done means: `pytest -x --count=50 tests/test_export.py` passes.
>
> Return: the diff and the last line of output.

Rules: § Write for a cold reader.

## 9. A question of fact

**Before**

> Quick question about staging, which option do you prefer? (a) before the import
> (b) after the import (recommended).

**After**

> Is the staging database a copy of production from before or after the customer import
> on 2026-10-01? The test plan in `docs/import-test.md` needs a copy from after the
> import, and I have no access to staging.
>
> To find out, run `psql staging -c "SELECT max(created_at) FROM imports"`. A date of
> 2026-10-01 or later means after the import; an earlier date means before.
>
> Reply in this chat with the date that the query returns.

Rules: § Decision requests (before you ask).
