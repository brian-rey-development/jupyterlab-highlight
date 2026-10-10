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

`pnpm typecheck` needs the browser test dependencies as well, so run `pnpm install` inside `ui-tests` once. `pnpm lint` applies the automatic fixes. The unit tests cover the core, the DOM mapping and the lab layer. Coverage thresholds of 90 percent for lines, functions and statements and 85 percent for branches apply to `src/core` and `src/dom` only, while `src/lab` is measured and reported without a threshold, because its widgets are exercised mostly by the browser tests, and `pnpm test` fails when the core or the DOM mapping drops below them. Run `PROPERTY_RUNS=10000 pnpm vitest run src/core/__tests__/property.spec.ts` after changing the planning code.

The pre-commit hooks run the same tools, including eslint over the browser tests, whose helpers obey the same function length and assertion rules as the sources. Install them once with `uvx pre-commit install`. Their revisions are pinned to commit SHAs, and `uvx pre-commit autoupdate --freeze` moves them forward. The Python tools used by CI are pinned in `.github/requirements`, which Dependabot watches, so raise a version there instead of inside a workflow.

## Integration tests

The browser tests use [Playwright](https://playwright.dev/docs/intro) through [Galata](https://github.com/jupyterlab/jupyterlab/tree/main/galata), the JupyterLab test helper, and are described in [ui-tests/README.md](ui-tests/README.md). Visual features such as the context menu, the tooltip and the panel are covered there, because jsdom cannot lay out text.

## Code conventions

TypeScript runs in strict mode without `any`, functions stay short, magic values get named constants, and comments appear only where the reason for the code is not obvious. Commits follow [Conventional Commits](https://www.conventionalcommits.org/) in English, and user visible changes get a line under Unreleased in [CHANGELOG.md](CHANGELOG.md). Design decisions with real alternatives are recorded in [docs/adr](docs/adr), and [docs/architecture.md](docs/architecture.md) explains the layers.

## Packaging the extension

See [RELEASE.md](RELEASE.md).
