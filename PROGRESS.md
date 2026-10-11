# Progress notes

Working notes to resume development. Delete this file before the first release.

Last updated 2026-10-11 after the final fix pass. Every review finding is fixed and committed, and nothing is pushed or published.

## Where things stand

| Area                                                           | State                                                                                                                                                                                                                                                           |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pure core, DOM mapping, lab layer, settings schema, stylesheet | Done and unit tested. The cost model in `src/core/cost.ts` bounds analysis time, bracket openers that never close included, and the highlight planner refuses a batch whose result would outgrow the analysis cap before it verifies anything                   |
| Unit suite                                                     | `pnpm exec vitest run --coverage` passes with 74 files and 1003 tests. The wall clock specs (`cost`, `cost-acceptance`, `batch`, `math`, `hardening` and `plan-large`) run in a second pass of `pnpm test`, also available as `pnpm test:timing`, with 88 tests |
| Coverage                                                       | Lines 92.9, branches 90.2, functions 92.3 overall, against `src/lab` floors of 85 lines, 83 branches and 85 functions                                                                                                                                           |
| Galata suite                                                   | 90 tests pass locally on JupyterLab 4.0.0, 4.1.8, 4.2.7, 4.3.8, 4.4.10, 4.5.11 and 4.6.4                                                                                                                                                                        |
| Commit atomicity                                               | A multi cell edit is validated before any write and written in one transaction, so a failure leaves every cell byte identical and emits no change event                                                                                                         |
| Documentation                                                  | `docs/architecture.md` tables are checked against the source tree and the real import graph by `node scripts/check-architecture.mjs`                                                                                                                            |
| CI and release                                                 | Python tools are pinned with hashes (`.github/requirements/*.in` compiled to `*.txt`) and installed with `--require-hashes`. The release metadata check is exact (`.github/scripts/check-metadata.mjs`). None of it has run in GitHub Actions yet               |

## Open items for the next session

- Run the workflows once on a branch to prove the hashed installs and the timing step work on the runners.

## Verified commands

```bash
pnpm test                                   # unit, property and timing suites with thresholds
pnpm typecheck && pnpm exec eslint .        # typecheck covers ui-tests too
node scripts/check-architecture.mjs         # architecture doc against the code
EXPECTED=https://github.com/brian-rey-development/jupyterlab-highlight node .github/scripts/check-metadata.mjs
pnpm build:prod && uv build                 # wheel and sdist into dist/, needs .venv/bin on PATH
cd ui-tests && pnpm test                    # needs .venv/bin on PATH
```

## Known behaviour kept on purpose

- A footnote body indented less than four spaces past its container is a separate paragraph for micromark, so deleting the note keeps that paragraph. `src/core/__tests__/nested-definitions.spec.ts` pins it.
- Very dense fenced code is refused by the cost model, since fences are not tracked.

## Compatibility notes

- Galata follows the JupyterLab minor. 4.6 uses the main `ui-tests` lockfile, and 4.0 to 4.5 each install from `ui-tests/galata-pins/<minor>`.
- The shortcuts use `Alt` on Windows and Linux and `Ctrl` on macOS through `macKeys`, since Option types special characters there.
- JupyterLab 4.1 draws the active cell toolbar over the first line of a markdown cell, so the e2e notebook helper lets pointer events pass through it.

## Owner tasks on GitHub

- Create the environments `pypi` and `npm` with required reviewers, put the `NPM_TOKEN` secret in `npm`, and register the repository as a trusted publisher on PyPI.
