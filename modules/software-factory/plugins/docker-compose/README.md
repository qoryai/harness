# docker-compose

The `docker-compose` module lists the images that your app pulls when it starts with Docker
Compose, so that qory can pull them before the app starts.

## When to use it

Use it when your app starts with `docker compose up`, or builds from a top-level
`Dockerfile`. No stack has this module: list it under `harness.modules` in your
`qory.yaml`, as [Use a plugin of the software
factory](../../../../docs/extend.md#use-a-plugin-of-the-software-factory) shows.

## Parts

| Part | Kind | What it is for |
|---|---|---|
| [`app-images.json`][] | data | The command of the resolver, and the files that it reads. |
| [`resolve-images.cjs`][] | script | The image resolver. |

The resolver runs in a copy of your checkout. It reads the compose file, or with none the
top-level `Dockerfile`:

- the `image` of each service with no `build`;
- for each `build`, the `# syntax=` line, each `FROM` that is no earlier stage and no
  `scratch`, and each `COPY --from` that is no stage.

It writes the list to `images.json`. A name with no value is left out, and goes to
`skipped.json`: a `${NAME}` that neither your `.env` nor a default sets, an `ARG` with no
default and no literal value in `build.args`, and a remote `include`. Docker pulls those
images when the app starts.

The resolver reads compose files with the Docker Compose plugin, which needs no daemon.
It stops on invalid YAML, on a Dockerfile outside the checkout, and when the run's image
has no Compose plugin.

[`app-images.json`]: app-images.json
[`resolve-images.cjs`]: resolve-images.cjs
