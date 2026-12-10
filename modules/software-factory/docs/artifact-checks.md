# The push check of a demo script

This file covers what the push check of `demo-script` checks when it cannot compare a
script with its scenario, and when a script's hash makes the check compare it with the
newest demo scenarios.

Paths are relative to `modules/software-factory/`. `qory <path>` is a file of qory at
commit `b49421da`.

## A script written from the approved version

`demo write` records in the script, as `source.sha256`, the SHA-256 of the scenarios file
that it read (`skills/running-a-software-workflow/verbs/demo.cjs:58-66`, `:362`). In a
push, when the approved version is not the newest and `source.sha256` matches the approved
version in `index.json`, the check compares the script with no scenario
(`skills/running-a-software-workflow/types/demo-script.cjs:26-33`). It still checks, in
`skills/running-a-software-workflow/types/demo-script.cjs`:

- the schema of the script (`:77`, and
  `skills/running-a-software-workflow/lib/build.cjs:59-65`);
- the file name, which must match the scenario (`:80-83`);
- the waits (`:84-85`);
- the build ledger (`:91-92`).

## A script with no hash

A script with no `source.sha256`, or with another hash, is compared with the newest version
of the demo scenarios (`skills/running-a-software-workflow/types/demo-script.cjs:30-32`,
`:86-89`). So when a newer version that does not count changes a scenario, a script of that
scenario with no `source.sha256`, written from the approved version, fails the push. It
also fails after the newer version counts. To fix it, write the script again with
`demo write`.

## A hidden character in the scenarios

`qory artifact pull` writes each hidden character in a pulled file as `<U+XXXX>`, such as
`<U+202E>`, and Qory Apiary keeps the stored text unchanged
(`qory docs/run.md:5009-5027`). `demo write` hashes the bytes of the pulled file, which
match `files[].sha256` of `index.json` only when the pull changed no character
(`skills/running-a-software-workflow/lib/demo-script.cjs:188-191`). So the hash of a
scenarios file with a hidden character differs from the one in `index.json`, and its
scripts are compared with the newest version.
