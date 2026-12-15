---
name: visuals
description: Load before you draw, check or review a Mermaid diagram or an SVG wireframe that Qory Apiary shows.
---

# Visuals

## Every drawing

In each drawing whose look you write, such as an SVG file:

- It looks drawn by hand: grey on white, with plain labels.
- Use no colour except shades of grey and one accent colour, which marks the change.
- Write every text in the font stack `ui-sans-serif, system-ui, sans-serif`, and no other
  font.

Write an SVG file with only these parts, names in their case. Qory Apiary stores no draft
with an SVG that has any other part.

- UTF-8 text of at most 512 KiB (524288 bytes), with at most 256 attributes on an element.
  The root element is `<svg xmlns="http://www.w3.org/2000/svg" …>`, after an optional
  `<?xml version="1.0" encoding="UTF-8"?>`. After `</svg>`, write only white space.
- Elements, with no prefix: `svg`, `g`, `defs`, `symbol`, `use`, `title`, `desc`, `rect`,
  `circle`, `ellipse`, `line`, `polyline`, `polygon`, `path`, `text`, `tspan`, `textPath`,
  `a`, `linearGradient`, `radialGradient`, `stop`, `pattern`, `clipPath`, `mask`, `marker`,
  `style`, `filter`, `feGaussianBlur`, `feOffset`, `feFlood`, `feComposite`, `feMerge`,
  `feMergeNode`, `feBlend`, `feColorMatrix` and `feDropShadow`.
- Attributes: the SVG attributes of geometry, text, presentation, paint, markers and
  filters, `id`, `class`, `style`, `lang`, `role`, `aria-label`, `aria-hidden`, `viewBox`,
  and `xmlns` declarations. No `on…` attribute, `target`, `src`, `cursor` or `xml:base`.
- `href` or `xlink:href` only on `use`, `a`, `textPath`, `linearGradient`,
  `radialGradient` and `pattern`, and only as `#` and an `id` of the file, such as
  `#card`. An `id` starts with an ASCII letter or `_`, and has only ASCII letters, digits,
  `_`, `-` and `.`.
- `title`, `desc` and `style` contain text only; CDATA only inside `style`. No `<!DOCTYPE`,
  `<!ENTITY`, processing instruction or comment that starts with `>` or `->`.
- No backslash, `image-set(`, `-webkit-image-set(`, `image(` or `src(` in `style` or any
  attribute value, and no `@import` anywhere. `url(` only as `url(#<id>)`. A character
  reference counts as the character it stands for.

## Diagrams

A diagram is a Mermaid diagram in a ```` ```mermaid ```` block of Markdown. Qory Apiary sets
its look, colours and font: write none of them.

- Start its first line with one of these types: `flowchart` or `graph`,
  `sequenceDiagram`, `stateDiagram` or `stateDiagram-v2`, `classDiagram` or
  `classDiagram-v2`, or `erDiagram`. Another type shows as plain text.
- Write no front matter, no `%%{ }%%` directive, no `@{ }` node data block, and no
  `style`, `classDef`, `linkStyle`, `click`, `link`, `links`, `callback`, `properties` or
  `details` line.

## Wireframes

A wireframe is a small SVG file of something a person sees, such as a screen or a message,
with the change marked, and no real image.

- Start with a white `rect` that fills the `viewBox`, then draw lines and text in a dark
  grey such as `#555555`. Fill a box only with a light grey such as `#e6e6e6`, or leave
  it empty.
- Draw each outline, line and box as a `path` whose points are up to 3 units off the
  straight line, such as `M20 20 Q180 22 340 20`.
- Where an image goes, draw a box with a line from corner to corner each way.
- Draw filler text as a wavy grey line, such as `M80 140 q4 -3 8 0 q4 3 8 0`. Write words
  only for labels, buttons and each piece of copy that the change adds or changes.
- Write every text with `font-family="ui-sans-serif, system-ui, sans-serif"`.
