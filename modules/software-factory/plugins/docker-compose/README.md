# docker-compose

The `docker-compose` module has an image resolver for apps that start with Docker Compose.
The resolver lists the images that the app pulls before Verify starts the app for the
locked checks.

## When to use it

Use it when your app starts with `docker compose up`, or builds from a top-level
`Dockerfile`. No stack has this module: list it under `harness.modules` in your
`qory.yaml`, as [Use a plugin of the software
factory](../../../../docs/extend.md#use-a-plugin-of-the-software-factory) shows.

## Parts

| Part | Kind | What it is for |
|---|---|---|
| [`app-images.json`][] | data | The command of the resolver, and the top-level files that mark a project for it. |
| [`resolve-images.cjs`][] | script | The image resolver. |

When the build plan has a `serve` row and the commit of the locked checks has one of those
files at its top folder, the lock gives the resolver to the app's start. The resolver runs in
a copy of your checkout. It reads the compose file, or with none the top-level `Dockerfile`:

- the `image` of each service with no `build`;
- for each `build`, the `# syntax=` line, each `FROM` that is no earlier stage and no
  `scratch`, and each `COPY --from` that is no stage.

It writes the list to `images.json`. A name with no value is left out, and goes to
`skipped.json`: a `${NAME}` that neither your `.env` nor a default sets, an `ARG` with no
default and no literal value in `build.args`, and a remote `include`.

The resolver reads compose files with the Docker Compose plugin, which needs no daemon.
It stops on invalid YAML, on a file outside the checkout, on another error of Compose, and
when the run's image has no Compose plugin.

[`app-images.json`]: app-images.json
[`resolve-images.cjs`]: resolve-images.cjs
