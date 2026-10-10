# Progress notes

Working notes to resume development. Delete this file before the first
release.

Last updated 2026-10-10 during the third fix pass after two review rounds.

## Where things stand

| Area                                                                 | State                                                                                                                        |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Scaffold, design docs, pure core, DOM mapping                        | Done, committed, fully tested                                                                                                |
| Lab layer (`src/lab`), settings schema, stylesheet, plugin wiring    | Done, committed                                                                                                              |
| Galata e2e suite (screenshot specs gated by `CAPTURE_SCREENSHOTS=1`) | Extended in the third pass (discard prompts, replace prompt, locked cell, trailing spaces), to be run on 4.6.4 and 4.0.13    |
| Wheel and sdist                                                      | Built with `pnpm build:prod` then `uv build`; installs and lists OK on JupyterLab 4.0.0 (Python 3.9) and 4.6.4 (Python 3.13) |
| README, CONTRIBUTING, RELEASE, CHANGELOG, CI, pre-commit             | Rewritten for pnpm and uv, never run in CI. Python tools are pinned in `.github/requirements`                                |
| Review                                                               | Two review rounds found defects, the third fix pass is in progress, a last review is pending                                 |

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
algorithms for little gain.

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
