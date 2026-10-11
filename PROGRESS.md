# Progress notes

Working notes to resume development. Delete this file before the first release.

Last updated 2026-10-11 after the final fix pass. Every review finding is fixed and committed, and nothing is pushed or published.

## Where things stand

| Area                                                           | State                                                                                                                                                                                                                                                           |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pure core, DOM mapping, lab layer, settings schema, stylesheet | Done and unit tested. The cost model in `src/core/cost.ts` bounds analysis time, bracket openers that never close included, and the highlight planner refuses a batch whose result would outgrow the analysis cap before it verifies anything                   |
| Unit suite                                                     | `pnpm exec vitest run --coverage` passes with 74 files and 1003 tests. The wall clock specs (`cost`, `cost-acceptance`, `batch`, `math`, `hardening` and `plan-large`) run in a second pass of `pnpm test`, also available as `pnpm test:timing`, with 88 tests |
| Coverage                                                       | Lines 92.9, branches 90.2, functions 92.3 overall, against `src/lab` floors of 85 lines, 83 branches and 85 functions                                                                                                                                           |
| Galata suite                                                   | 90 tests pass on JupyterLab 4.6.4 and 4.0.0, `tests/panel-identity.spec.ts` included                                                                                                                                                                            |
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
node .github/scripts/check-metadata.mjs     # needs EXPECTED, used by the release workflow
pnpm build:prod && uv build                 # wheel and sdist into dist/, needs .venv/bin on PATH
cd ui-tests && pnpm test                    # needs .venv/bin on PATH
```

## Known behaviour kept on purpose

- A footnote body indented less than four spaces past its container is a separate paragraph for micromark, so deleting the note keeps that paragraph. `src/core/__tests__/nested-definitions.spec.ts` pins it.
- Very dense fenced code is refused by the cost model, since fences are not tracked.

## Compatibility notes

- Galata 5.6 is needed for JupyterLab 4.6 and 5.0.x for 4.0, and both legs install from a lockfile (`ui-tests/galata-legacy` for 4.0).
- 4.1 to 4.5 are untested and covered only by the same code paths.
- Option based shortcuts (`Alt H` and friends) may not fire on macOS, where Option types special characters.

## Owner decisions still open

- `OWNER` placeholders in `package.json`, README, CHANGELOG, CONTRIBUTING and `.copier-answers.yml`.
- GitHub environments `pypi` and `npm` with required reviewers, and the `NPM_TOKEN` secret or its migration to trusted publishing.
- Whether to list 4.1 to 4.5 in the CI matrix.
- Whether to move the shortcuts off Option on macOS.
