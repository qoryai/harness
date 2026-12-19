---
name: making-small-changes
description: "Load before you change code or review a change."
---

# Making small changes

1. **The approved plan is the floor.** Build everything that the approved plan lists. "Small"
   decides how you build each part, never whether. If you cannot, change no file; report the
   change it needs.
2. **Find the full reach first:** each caller, test, fixture, setting and export.
3. **Reuse in order:** nothing, the repository's code, the standard library, installed
   dependencies.
4. **Write nothing for later:** no option, wrapper or abstraction the plan lacks.
   Delete before you add.
5. **Fix the cause once,** in shared code.
6. **Keep the guards:** validation, data-loss handling, security, accessibility.
7. **Prove new logic** with a test or assert.
8. **Mark a known limit:** `shortcut: <the limit>, <when to replace it>`.
9. **Report what you left out** and each `shortcut:`, with risk.
