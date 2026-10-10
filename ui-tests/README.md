# Integration tests

This folder holds the browser tests of the extension. They are written for the [Playwright](https://playwright.dev/docs/intro) test runner with the [Galata](https://github.com/jupyterlab/jupyterlab/tree/main/galata) helpers that ship with JupyterLab, so each test drives a real JupyterLab served by the configuration in [jupyter_server_test_config.py](./jupyter_server_test_config.py). The Playwright settings live in [playwright.config.js](./playwright.config.js), `tests/fixtures.ts` holds the sample markdown and the constants shared by the specs, and `tests/helpers.ts` holds the page helpers that open it as a markdown preview or as notebook cells.

The suite is a separate pnpm project, so its dependencies never leak into the extension bundle. All commands below start at the repository root.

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

## Debug and create tests

`pnpm exec playwright test --debug` opens the Playwright inspector. To record a new test, start the server with `pnpm start` in one terminal and run `pnpm exec playwright codegen localhost:8888` in another.

## Regenerate the README screenshots

The three images under `docs/screenshots` are produced by `tests/screenshots.spec.ts`, which is skipped in normal runs. After building and installing the extension as above, run `pnpm screenshots` from `ui-tests` and review the images before committing them, because fonts and rendering differ slightly between operating systems.

## Test against another JupyterLab

Galata follows the JupyterLab release line, so a run against the oldest supported JupyterLab pins both together.

```bash
uv pip install "jupyterlab==4.0.13"
cd ui-tests
pnpm add --save-dev --config.lockfile=false @jupyterlab/galata@~5.0.5
pnpm test
```

The committed `pnpm-lock.yaml` pins Galata 5.6, so CI installs it with `--frozen-lockfile` for every JupyterLab 4.6 job and resolves Galata 5.0 without a lockfile only for the 4.0 job. Run `git checkout ui-tests/package.json` afterwards to drop the temporary Galata change.

## Upgrade Playwright

Raise the `@playwright/test` range in `package.json`, run `pnpm install`, and then `pnpm browsers` to fetch the matching Chromium build.
