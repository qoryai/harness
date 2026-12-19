# images

The `images` module helps the agents of a software-factory workspace make an image file
from another one in the checkout, such as a smaller copy of a logo. It offers the command
`image`, which writes a resized copy of a raster image with ffmpeg.

## When to use it

Use it when a change of your checkout needs image files made from the images it has. The
`software` stack has this module. If your `qory.yaml` extends the `software` stack, do not
list `images` under `harness.modules`: the compose stops with "Remove one of the two sources
of module images." The image that runs the agents needs `ffmpeg`, and an encoder of each
format that it writes, such as `libwebp` for WebP.

## Parts

| Part | Kind | What it is for |
|---|---|---|
| [`change-commands.json`][] | changes | `image` resizes an image. |
| [`resize-image.sh`][] | script | The program that `image` runs. |

The developer and the debugger run `image` through the checks script, with 4 arguments:

```
checks.cjs command image logo.png logo-small.webp 200 50 --inputs <input file>
```

The arguments are the input, the output, the width and the height in pixels. The input and
the output are `.png`, `.jpg`, `.jpeg`, `.webp` or `.gif` files inside the checkout, and
neither is a link. The output is outside `.git`, `.qory/` and the paths that git ignores.
The image gets the width and the height exactly, so a new aspect ratio stretches it. Of an
animated image, the output has the first frame. `image` applies to every checkout.

[`change-commands.json`]: change-commands.json
[`resize-image.sh`]: resize-image.sh
