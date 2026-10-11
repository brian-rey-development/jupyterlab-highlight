# Contributing

## Prerequisites

The JavaScript side uses [pnpm](https://pnpm.io) with Node.js 20 or newer, and the Python side uses [uv](https://docs.astral.sh/uv/). The pnpm version is pinned in `package.json`, so `corepack enable` is enough to get the right one. Use pnpm for every JavaScript command and uv for every Python command, and do not commit lock files produced by other tools.

## Development install

```bash
git clone https://github.com/brian-rey-development/jupyterlab-highlight.git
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
pnpm lint:check   # stylelint, prettier, eslint and the architecture check
pnpm typecheck    # tsc over sources, unit tests and ui-tests
pnpm test         # vitest with coverage
```

`pnpm typecheck` needs the browser test dependencies as well, so run `pnpm install` inside `ui-tests` once. `pnpm lint` applies the automatic fixes. The unit tests cover the core, the DOM mapping and the lab layer. Vitest runs two projects, defined in `vitest.config.mts`. The `core` project runs the specs under `src/core` in Node, while the `jsdom` project runs the specs under `src/dom` and `src/lab` in jsdom with `src/test-setup.ts`, which adds the missing `DragEvent`, so a spec needs neither a `@vitest-environment` comment nor a manual polyfill import. Run one project with `pnpm exec vitest run --project jsdom`. A test that can hang is stopped after 30 seconds, and a property test that genuinely needs more time gets its own timeout as the third argument of `it`. Coverage thresholds of 90 percent for lines, functions and statements and 85 percent for branches apply to `src/core` and `src/dom`, while `src/lab` has floors of 85 percent for lines, 83 for branches and 85 for functions, and every file in it except its browser only wiring (`plugin.ts`, `extension.ts`, `extension-parts.ts`, `signals.ts`, `icons.ts` and `styles.ts`, which the browser tests exercise) must keep 60 percent of its lines and functions, and `pnpm test` fails when a group drops below its floor. Run `PROPERTY_RUNS=10000 pnpm vitest run src/core/__tests__/property.spec.ts` after changing the planning code.

The wall clock specs `cost.spec.ts`, `cost-acceptance.spec.ts` and `batch.spec.ts` are left out of the coverage run, because v8 instrumentation slows the parser too much for any budget to mean something, so `pnpm test` runs them in a second pass without coverage, which `pnpm test:timing` runs on its own. Analysis cost has its own harness. `src/core/__tests__/cost.spec.ts` builds every generator of `adversarial.ts` at the 50,000 character cap, times `tryAnalyze` on it (best of three when the first run is slow) and fails when any source takes a second or more, whether it ends up accepted or refused, and `cost-acceptance.spec.ts` checks that realistic documents are still accepted. Run `COST_REPORT=1 pnpm exec vitest run --project core src/core/__tests__/cost.spec.ts` to print the slowest generators. To cover a new pathological shape, add a `[name, unit]` pair to `UNITS` in `adversarial.ts`, where the unit is repeated up to the requested length, or an object with a `build(length)` function to `BELOW_LIMITS` or `AFTER_PREFIX` for shapes that need a prefix or must stay under a specific budget. If the new shape is slow, tighten `src/core/cost.ts` and its `LIMITS` instead of raising the time budget.

`node scripts/check-architecture.mjs` compares `docs/architecture.md` with the source tree. Every module has to appear once in the module tables, and the Imports from column has to equal the imports the code really has, so run it after adding, moving or renaming a file in `src`.

The pre-commit hooks run the same tools, including eslint over the browser tests, whose helpers obey the same function length and assertion rules as the sources. Install them once with `uvx pre-commit install`. Their revisions are pinned to commit SHAs, and `uvx pre-commit autoupdate --freeze` moves them forward. The Python tools used by CI are pinned with hashes in `.github/requirements`. Edit the short `.in` file of a tool and regenerate its `.txt` with `uv pip compile --universal --python-version 3.10 --generate-hashes <name>.in -o <name>.txt` from that folder, because Dependabot watches the folder and workflows install the `.txt` files with `--require-hashes`.

## Compiler and lint decisions

`noUncheckedIndexedAccess` is off on purpose. It was tried and dropped because it forced about 190 guards into the property tested core algorithms, where every index is already bounded by a loop or a length check, and the guards added noise without catching a bug. Revisit it only together with a rewrite of those loops. The compiler `target` and `lib` are both ES2020, so a newer built-in fails the type check instead of failing in an older browser. ESLint warns when a source file passes 250 lines without blank lines and comments, which is a signal to split the module, and spec files are exempt. A naming rule forbids the `I` prefix on type aliases, which is reserved for interfaces, and the single exception is the public `IHighlightColor` alias.

## Integration tests

The browser tests use [Playwright](https://playwright.dev/docs/intro) through [Galata](https://github.com/jupyterlab/jupyterlab/tree/main/galata), the JupyterLab test helper, and are described in [ui-tests/README.md](ui-tests/README.md). Visual features such as the context menu, the tooltip and the panel are covered there, because jsdom cannot lay out text.

## Code conventions

TypeScript runs in strict mode without `any`, functions stay short, magic values get named constants, and comments appear only where the reason for the code is not obvious. Commits follow [Conventional Commits](https://www.conventionalcommits.org/) in English, and user visible changes get a line under Unreleased in [CHANGELOG.md](CHANGELOG.md). Design decisions with real alternatives are recorded in [docs/adr](docs/adr), and [docs/architecture.md](docs/architecture.md) explains the layers.

## Packaging the extension

See [RELEASE.md](RELEASE.md).
