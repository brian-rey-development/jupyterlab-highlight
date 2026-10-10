# Progress notes

Working notes to resume development. Delete this file before the first
release.

Last updated 2026-10-10 after the first zero defect review and its fixes.

## Where things stand

| Area                                                                             | State                                                                                                                        |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Scaffold, design docs, pure core, DOM mapping                                    | Done, committed, fully tested                                                                                                |
| Lab layer (`src/lab`), settings schema, stylesheet, plugin wiring                | Done, committed                                                                                                              |
| Galata e2e suite (62 tests, 3 screenshot specs gated by `CAPTURE_SCREENSHOTS=1`) | Passes on JupyterLab 4.6.4 and 4.0.0                                                                                         |
| Wheel and sdist                                                                  | Built with `pnpm build:prod` then `uv build`; installs and lists OK on JupyterLab 4.0.0 (Python 3.9) and 4.6.4 (Python 3.13) |
| README, CONTRIBUTING, RELEASE, CHANGELOG, CI, pre-commit                         | Rewritten for pnpm and uv, never run in CI                                                                                   |
| Review                                                                           | First zero defect review fixed in four commits, second review pending                                                        |

## Verified commands

```bash
pnpm test                                   # 463 unit and property tests
pnpm exec tsc --noEmit && pnpm exec eslint src
pnpm build:prod && uv build                 # wheel and sdist into dist/
cd ui-tests && pnpm test                    # needs .venv/bin on PATH
```

## Lint standards

Functions are capped at 20 lines, type assertions and non null assertions are
errors, and the rules also cover `ui-tests`. `noUncheckedIndexedAccess` was
tried and dropped because it adds about 190 guards to property tested core
algorithms for little gain.

## Compatibility notes

- Galata 5.6 is needed for JupyterLab 4.6 and 5.0.x for 4.0. Notebook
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
