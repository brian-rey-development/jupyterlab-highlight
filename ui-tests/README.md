# Integration tests

This folder holds the browser tests of the extension. They are written for the [Playwright](https://playwright.dev/docs/intro) test runner with the [Galata](https://github.com/jupyterlab/jupyterlab/tree/main/galata) helpers that ship with JupyterLab, so each test drives a real JupyterLab served by the configuration in [jupyter_server_test_config.py](./jupyter_server_test_config.py). The Playwright settings live in [playwright.config.js](./playwright.config.js), `tests/fixtures.ts` holds the sample markdown and the constants shared by the specs, with class names and command ids imported from `src/lab/constants.ts`, and `tests/helpers.ts` holds the page helpers that open it as a markdown preview or as notebook cells.

The fixtures import the production constants on purpose, so renaming a class or a command breaks the type check of the suite loudly instead of leaving tests that pass against names nobody uses. Do not copy those strings into the specs. The suite is a separate pnpm project, so its dependencies never leak into the extension bundle, and `pnpm typecheck` at the root also type checks it with `ui-tests/tsconfig.json`. All commands below start at the repository root.

## Run the tests

The extension has to be installed in the Python environment that serves JupyterLab, either as a wheel or through `jupyter-builder develop`.

```bash
pnpm install
pnpm build:prod
uv venv
uv pip install "jupyterlab>=4.0.0,<5" "jupyter-builder>=1.2.0,<2" --editable .
source .venv/bin/activate
jupyter-builder develop . --overwrite
cd ui-tests
pnpm install
pnpm browsers
pnpm test
```

Failing tests leave a video and a trace in `ui-tests/test-results`, and the HTML report opens in the browser when the run ends.

## What the suite covers

Besides the basics, `tests/panel-identity.spec.ts` checks that an inline note editor of the panel stays attached to its highlight when a highlight is inserted above it, that a save on repeated text never lands on the first match, and that a hostile notebook cell (`>`, a tab, `<div>` and an entity) next to a normal cell leaves the command palette and the panel working. These specs were type checked and linted but not run when they were written, because Galata needs a running JupyterLab, so run the whole suite once before a release.

## Debug and create tests

`pnpm exec playwright test --debug` opens the Playwright inspector. To record a new test, start the server with `pnpm start` in one terminal and run `pnpm exec playwright codegen localhost:8888` in another.

## Regenerate the README screenshots

The three images under `docs/screenshots` are produced by `tests/screenshots.spec.ts`, which is skipped in normal runs. After building and installing the extension as above, run `pnpm screenshots` from `ui-tests` and review the images before committing them, because fonts and rendering differ slightly between operating systems.

## Test against another JupyterLab

Galata follows the JupyterLab release line, so a run against an older JupyterLab pins both together. Each directory under `galata-pins` is named after a JupyterLab minor from 4.0 to 4.5 and holds a `package.json` and a `pnpm-lock.yaml` that pin the matching Galata minor, for example `galata-pins/4.1` pins Galata `~5.1.8`.

```bash
uv pip install "jupyterlab==4.1.8"
cd ui-tests
cp galata-pins/4.1/package.json package.json
cp galata-pins/4.1/pnpm-lock.yaml pnpm-lock.yaml
pnpm install --frozen-lockfile
pnpm test
```

The committed `pnpm-lock.yaml` pins Galata 5.6 for every JupyterLab 4.6 job. The jobs for 4.0 to 4.5 copy their pin directory over the files of `ui-tests` before `pnpm install --frozen-lockfile`, so every leg installs from a committed lockfile. CI fails an older leg when any pin manifest differs from `package.json` in anything but the Galata range, so change all of them together when you add a dependency, then regenerate each lockfile with `pnpm install --lockfile-only` inside its directory. Run `git checkout ui-tests/package.json ui-tests/pnpm-lock.yaml` afterwards to drop the temporary copy.

## Upgrade Playwright

Raise the `@playwright/test` range in `package.json`, run `pnpm install`, and then `pnpm browsers` to fetch the matching Chromium build.
