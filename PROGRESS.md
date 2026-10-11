# Progress notes

Working notes to resume development. Delete this file before the first release.

Last updated 2026-10-11 after the fifth fix pass, which closed the fourth review round. Four review rounds are done and every finding of them has been fixed in the working tree, which is still uncommitted. Nothing is pushed or published.

## Where things stand

| Area                                                           | State                                                                                                                                                                                                                                             |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pure core, DOM mapping, lab layer, settings schema, stylesheet | Done and unit tested. The cost model in `src/core/cost.ts` bounds analysis time, and `src/core/__tests__/cost.spec.ts` times every adversarial generator                                                                                          |
| Unit suite                                                     | `pnpm exec vitest run --coverage` passes with 69 files and 1013 tests. The wall clock specs `cost.spec.ts`, `cost-acceptance.spec.ts` and `batch.spec.ts` are skipped under coverage and run in their own CI step                                 |
| Coverage                                                       | Lines 92.9, branches 90.4, functions 91.8 overall. `src/lab` measures 88.7 lines, 86.6 branches and 88.1 functions against floors of 85, 83 and 85, and each lab file except the browser only wiring must keep 60 percent of lines and functions  |
| Galata suite                                                   | Extended again with `tests/panel-identity.spec.ts` and a visible menu assertion in the screenshot spec. Only type checked and linted, never run, so run it on JupyterLab 4.6.4 and 4.0.13                                                         |
| Documentation                                                  | `docs/architecture.md` tables are checked against the source tree and the real import graph by `node scripts/check-architecture.mjs`                                                                                                              |
| CI and release                                                 | Python tools are pinned with hashes (`.github/requirements/*.in` compiled to `*.txt`) and installed with `--require-hashes`. The release metadata check is exact (`.github/scripts/check-metadata.mjs`). None of it has run in GitHub Actions yet |

## Open items for the next session

- Run the Galata suite on both JupyterLab legs and fix what the new specs find, since several of them encode expectations that were never observed in a browser, such as the refusal or save outcome after a highlight is inserted above an open panel editor.
- Run the workflows once on a branch to prove the hashed installs and the timing step work on the runners.
- A multi cell commit that fails midway is restored on a best effort basis only, which is documented in the architecture notes. Decide whether that is acceptable or whether the adapters need a true transactional rollback.
- `src/core/blocks.ts` exports `changedBlocks`, which nothing imports and no spec covers, so delete it or use it.

## Verified commands

```bash
pnpm exec vitest run --coverage             # unit and property tests, thresholds
pnpm exec vitest run --project core src/core/__tests__/cost.spec.ts   # timing budgets
pnpm typecheck && pnpm exec eslint .        # typecheck covers ui-tests too
node scripts/check-architecture.mjs         # architecture doc against the code
node .github/scripts/check-metadata.mjs     # needs EXPECTED, used by the release workflow
pnpm build:prod && uv build                 # wheel and sdist into dist/
cd ui-tests && pnpm test                    # needs .venv/bin on PATH
```

## Compatibility notes

- Galata 5.6 is needed for JupyterLab 4.6 and 5.0.x for 4.0, and both legs install from a lockfile (`ui-tests/galata-legacy` for 4.0).
- 4.1 to 4.5 are untested and covered only by the same code paths.
- Option based shortcuts (`Alt H` and friends) may not fire on macOS, where Option types special characters.

## Owner decisions still open

- `OWNER` placeholders in `package.json`, README, CHANGELOG, CONTRIBUTING and `.copier-answers.yml`.
- GitHub environments `pypi` and `npm` with required reviewers, and the `NPM_TOKEN` secret or its migration to trusted publishing.
- Whether to list 4.1 to 4.5 in the CI matrix.
