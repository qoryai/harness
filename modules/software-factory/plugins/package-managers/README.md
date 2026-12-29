# package-managers

The `package-managers` module helps the agents of a software-factory workspace move the
packages of a checkout to other versions. It offers commands that write the lockfile, for
eleven package managers.

## When to use it

The `software` stack has this module. If your `qory.yaml` extends that stack, do not list
`package-managers` under `harness.modules`: the compose stops with "Remove one of the two
sources of module package-managers."

A command applies when the lockfile is in the top folder of the checkout, or in the folder that
`--in <path>` of the call names. The image that runs the agents needs the package manager, and
the policy of the run must allow its hosts.

## Parts

| Part | Kind | What it is for |
|---|---|---|
| [`change-commands.json`][] | changes | `update-<manager>` and `lock-<manager>`. |

The developer and the debugger run the commands through the checks script:

- `update-<manager> <package>...` moves packages, at most 5 per command, and 1 for uv. With no
  package, pnpm, bun, Poetry, Cargo, Bundler and Composer move every package.
- `lock-<manager>` writes the lockfile after an edit of the manifest, such as a package that
  the edit adds or removes. It keeps the version of each other package.

After either, the checks script runs `commands.install` of your `qory.yaml` in the top folder,
also with `--in <path>`. For a lockfile in a subfolder, let that command and your check
commands cover the subfolder too.

| Lockfile | Commands | Package | Hosts |
|---|---|---|---|
| `pnpm-lock.yaml` | `update-pnpm`, `lock-pnpm` | `react@19.1.0` | `registry.npmjs.org` |
| `package-lock.json` | `lock-npm` | none | `registry.npmjs.org` |
| `yarn.lock` with `.yarnrc.yml` | `update-yarn`, `lock-yarn` | `react@19.1.0` | `registry.npmjs.org` |
| `yarn.lock` | `lock-yarn` | none | `registry.yarnpkg.com` |
| `bun.lock`, `bun.lockb` | `update-bun`, `lock-bun` | `react@19.1.0` | `registry.npmjs.org` |
| `uv.lock` | `update-uv`, `lock-uv` | `httpx==0.28.1` | `pypi.org`, `files.pythonhosted.org` |
| `poetry.lock` | `update-poetry`, `lock-poetry` | `httpx` | `pypi.org`, `files.pythonhosted.org` |
| `go.mod` | `update-go`, `lock-go` | `golang.org/x/text@v0.21.0` | `proxy.golang.org`, `sum.golang.org` |
| `Cargo.lock` | `update-cargo`, `lock-cargo` | `serde` | `index.crates.io`, `static.crates.io` |
| `Gemfile.lock` | `update-bundler`, `lock-bundler` | `rails` | `rubygems.org`, `index.rubygems.org` |
| `composer.lock` | `update-composer`, `lock-composer` | `monolog/monolog:3.8.0` | `repo.packagist.org`, `packagist.org` |
| `mix.lock` | `update-mix`, `lock-mix` | `phoenix` | `repo.hex.pm` |

- Only pnpm, yarn, bun and Go also write the version to the manifest. For the others, an
  update stays within the range of the manifest: edit the range first to leave it.
- npm and yarn 1 have no `update-` command: edit the manifest, then run `lock-<manager>`.
- After `update-go`, run `lock-go`: it completes `go.sum`. `go.mod` keeps the packages that the
  code imports, so add or remove the import before you run it.
- When your repository has `vendor/modules.txt`, `lock-go` also writes `vendor/`. To move a
  package there, edit `go.mod`, then run only `lock-go`: after `update-go`, an install command
  that builds fails, as `vendor/` still has the old version.
- For Cargo, `rand@0.8.5` names the version before the move, for a lockfile with two versions.
- `lock-composer` needs Composer 2.9, and `lock-poetry` Poetry 2: an earlier version moves
  every package.

The table lists the hosts, and `egress` of the manifest is empty: Qory Apiary suggests each
declared host for the policy, and a project needs only those of its package managers.

[`change-commands.json`]: change-commands.json
