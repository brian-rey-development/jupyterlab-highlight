# Contributing

## Prerequisites

The JavaScript side uses [pnpm](https://pnpm.io) with Node.js 20 or newer, and the Python side uses [uv](https://docs.astral.sh/uv/). The pnpm version is pinned in `package.json`, so `corepack enable` is enough to get the right one. Use pnpm for every JavaScript command and uv for every Python command, and do not commit lock files produced by other tools.

## Development install

```bash
git clone https://github.com/OWNER/jupyterlab-highlight.git
cd jupyterlab-highlight

pnpm install
uv venv
uv pip install --editable ".[dev]"
source .venv/bin/activate

# Link the development version of the extension into JupyterLab, done once
jupyter-builder develop . --overwrite

# Rebuild after changing the TypeScript source
pnpm build
```

For a faster loop, run the watcher and JupyterLab in two terminals. Every saved change is rebuilt and becomes available after a browser refresh.

```bash
pnpm watch
jupyter lab
```

`pnpm build` writes source maps for this extension. To also get them for the JupyterLab core extensions, run `jupyter lab build --minimize=False`.

## Development uninstall

```bash
uv pip uninstall jupyterlab_highlight
```

In development mode the install also leaves a symlink named `jupyterlab-highlight` inside the `labextensions` folder that `jupyter labextension list` prints, and it has to be removed by hand.

## Checks

```bash
pnpm lint:check   # stylelint, prettier and eslint
pnpm typecheck    # tsc over sources, unit tests and ui-tests
pnpm test         # vitest with coverage
```

`pnpm typecheck` needs the browser test dependencies as well, so run `pnpm install` inside `ui-tests` once. `pnpm lint` applies the automatic fixes. The unit tests cover the core, the DOM mapping and the lab layer. Vitest runs two projects, defined in `vitest.config.mts`. Specs under `src/core` run in Node, while specs under `src/dom` and `src/lab` run in jsdom with `src/lab/__tests__/setup.ts`, which loads the `DragEvent` polyfill, so a spec needs neither a `@vitest-environment` comment nor a manual polyfill import. A test that can hang is stopped after 30 seconds, and a property test that genuinely needs more time gets its own timeout as the third argument of `it`. Coverage thresholds of 90 percent for lines, functions and statements and 85 percent for branches apply to `src/core` and `src/dom` only, while `src/lab` has a deliberately low floor of 60 percent for lines and 55 percent for branches, because its widgets are exercised mostly by the browser tests, and `pnpm test` fails when any of the three drops below its floor. Run `PROPERTY_RUNS=10000 pnpm vitest run src/core/__tests__/property.spec.ts` after changing the planning code.

The pre-commit hooks run the same tools, including eslint over the browser tests, whose helpers obey the same function length and assertion rules as the sources. Install them once with `uvx pre-commit install`. Their revisions are pinned to commit SHAs, and `uvx pre-commit autoupdate --freeze` moves them forward. The Python tools used by CI are pinned in `.github/requirements`, which Dependabot watches, so raise a version there instead of inside a workflow.

## Compiler and lint decisions

`noUncheckedIndexedAccess` is off on purpose. It was tried and dropped because it forced about 190 guards into the property tested core algorithms, where every index is already bounded by a loop or a length check, and the guards added noise without catching a bug. Revisit it only together with a rewrite of those loops. The compiler `target` and `lib` are both ES2020, so a newer built-in fails the type check instead of failing in an older browser. ESLint warns when a source file passes 250 lines without blank lines and comments, which is a signal to split the module, and spec files are exempt.

## Integration tests

The browser tests use [Playwright](https://playwright.dev/docs/intro) through [Galata](https://github.com/jupyterlab/jupyterlab/tree/main/galata), the JupyterLab test helper, and are described in [ui-tests/README.md](ui-tests/README.md). Visual features such as the context menu, the tooltip and the panel are covered there, because jsdom cannot lay out text.

## Code conventions

TypeScript runs in strict mode without `any`, functions stay short, magic values get named constants, and comments appear only where the reason for the code is not obvious. Commits follow [Conventional Commits](https://www.conventionalcommits.org/) in English, and user visible changes get a line under Unreleased in [CHANGELOG.md](CHANGELOG.md). Design decisions with real alternatives are recorded in [docs/adr](docs/adr), and [docs/architecture.md](docs/architecture.md) explains the layers.

## Packaging the extension

See [RELEASE.md](RELEASE.md).
