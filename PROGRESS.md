# Progress notes

Working notes to resume development. Delete this file before the first
release.

Last updated 2026-10-10 after the fourth fix pass, which followed a third review. A fifth review has not been run.

## Where things stand

| Area                                                                 | State                                                                                                                                                                                                                                                                    |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Scaffold, design docs, pure core, DOM mapping                        | Done, committed, fully tested                                                                                                                                                                                                                                            |
| Lab layer (`src/lab`), settings schema, stylesheet, plugin wiring    | Done, committed                                                                                                                                                                                                                                                          |
| Galata e2e suite (screenshot specs gated by `CAPTURE_SCREENSHOTS=1`) | Extended in the third and fourth passes (discard and replace prompts, locked cell, trailing spaces, emoji notes, autolinks, code spans, a deeply nested list, Alt N on a noted highlight), not run since, so run it on 4.6.4 and 4.0.13                                  |
| Wheel and sdist                                                      | Built with `pnpm build:prod` then `uv build`; installs and lists OK on JupyterLab 4.0.0 (Python 3.9) and 4.6.4 (Python 3.13)                                                                                                                                             |
| README, CONTRIBUTING, RELEASE, CHANGELOG, CI, pre-commit             | Rewritten for pnpm and uv, never run in CI. Python tools and the build backends are pinned in `.github/requirements`, and the release workflow publishes npm before PyPI and fails early on the `OWNER` placeholder                                                      |
| Review                                                               | Three review rounds found defects, and the fourth fix pass (core limits, lab engine, lab UI, docs and tooling) is finished in the working tree but uncommitted. The unit suite passes, the browser specs added in this pass were only type checked and linted, never run |

## Open items for the next session

- Run the Galata suite on both JupyterLab legs and fix what the new specs in `ui-tests/tests/robustness.spec.ts` find, since the autolink and deep nesting specs encode expectations that were never observed in a browser.
- `src/core/__tests__/hardening.spec.ts` overflows the stack under `vitest run --coverage` because coverage instrumentation deepens frames, so `pnpm test` fails in that one test until its depth is lowered or the test avoids coverage.

## Verified commands

```bash
pnpm test                                   # unit and property tests
pnpm typecheck && pnpm exec eslint .        # typecheck covers ui-tests too
pnpm build:prod && uv build                 # wheel and sdist into dist/
cd ui-tests && pnpm test                    # needs .venv/bin on PATH
```

## Lint standards

Functions are capped at 20 lines, type assertions and non null assertions are
errors, and the rules also cover `ui-tests` (the pre-commit hook included).
An import order rule was skipped because eslint core only sorts members and
would need `eslint-plugin-import` for grouping. `pnpm exec eslint .` is clean,
including the `jupyter/no-schema-enum` rule, since the palette pattern is a
`oneOf` list. `noUncheckedIndexedAccess` was
tried and dropped because it adds about 190 guards to property tested core
algorithms for little gain, and the reason is now recorded in CONTRIBUTING.
Source files over 250 lines raise a `max-lines` warning, and `src/lab/extension.ts` was the only file above it when this was written.

## Compatibility notes

- Galata 5.6 is needed for JupyterLab 4.6 and 5.0.x for 4.0, and both legs
  now install from a lockfile (`ui-tests/galata-legacy` for 4.0). Notebook
  opening in `ui-tests/tests/fixtures.ts` uses `docmanager:open` so both work.
- 4.1 to 4.5 are untested and covered only by the same code paths.
- Option based shortcuts (`Alt H` and friends) may not fire on macOS, where
  Option types special characters.

## Owner decisions still open

- `OWNER` placeholders in `package.json`, README, CHANGELOG, CONTRIBUTING and
  `.copier-answers.yml`.
- GitHub environments `pypi` and `npm` and the `NPM_TOKEN` secret.
- Whether to list 4.1 to 4.5 in the CI matrix.
- Nothing is pushed or published.
