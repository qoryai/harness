# Next.js surface rules

This file covers which files the rows of `surface-rules.json` match, and which files they
leave unknown.

Paths are relative to `modules/software-factory/technologies/nextjs/`. Paths of other
modules start at the repository root.

## The rows

Each glob of the App Router is written out once per extension, `tsx`, `jsx`, `ts` and `js`,
which makes 28 rows. With the 4 rows of `pages/` and `src/pages/`, the file has 32 rows
(`surface-rules.json:2-33`). The file lists `browser-screens` under
`screens` (`surface-rules.json:34`), so a file that reaches `browser-screens` is a screen
file. A path that no row of any module matches is unknown. Code:
`modules/core/skills/running-a-workflow/lib/surfaces.cjs:1-5`, `:25-29`, and `reach` at
`:91`.

## Pages only at the top

Next.js reads pages only from `pages/` and `src/pages/` at the top of the app. The rows
`pages/**` and `src/pages/**` (`surface-rules.json:32-33`) match these folders only at the
top of the checkout. So a folder named `pages` elsewhere, such as `e2e/pages/`, is unknown.
The `pages/` folder of an app in a subfolder, such as `apps/web/pages/`, is unknown too.

## Examples

- A change to `app/orders/route.ts` alone reaches `program-interface`.
- A change to `components/AddressField.tsx` alone is unknown.
