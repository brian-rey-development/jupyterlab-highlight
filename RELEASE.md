# Making a release

Releases are cut by pushing a version tag. The workflow in `.github/workflows/release.yml` first checks that the tagged commit is reachable from `origin/main` and that the tag equals the version in `package.json`, then calls the whole build workflow (lint, type check, unit tests, production build, package install checks and the browser tests on every supported platform) as a reusable workflow. Only when that passes does it publish, and both registries receive the very same files, because the wheel, the sdist and the npm tarball are built once and uploaded as artifacts that the publishing jobs download. PyPI uses trusted publishing, npm uses an access token together with provenance, and a final job attaches all three files to the GitHub release. Nothing in this repository publishes automatically from a branch, and every action is pinned to a commit SHA, and the Python tools of the workflows (JupyterLab, `jupyter-builder` and `twine`) are pinned to exact versions in `.github/requirements`, all of which Dependabot keeps current. Checkouts that do not push run with `persist-credentials: false`, so no job keeps a token in the working copy.

## One time setup

On PyPI, add a trusted publisher for the project `jupyterlab_highlight` under the project's Publishing settings (or as a pending publisher before the first upload), with the repository owner and name, the workflow file `release.yml` and the environment `pypi`. No PyPI token is stored anywhere.

On npm, create an automation access token that can publish `jupyterlab-highlight` and store it in the repository secrets as `NPM_TOKEN`.

On GitHub, create the two environments `pypi` and `npm` under Settings, Environments, and add at least one required reviewer to each. The reviewers are the last gate, since a pushed tag by itself would otherwise publish as soon as the checks pass, and the environment secret `NPM_TOKEN` should live in `npm` rather than at repository level so that no other job can read it. npm provenance needs the `repository.url` in `package.json` to match the GitHub repository, so replace the `OWNER` placeholder before the first release.

## Cutting a release

1. Move the Unreleased entries of [CHANGELOG.md](CHANGELOG.md) under a new heading with the version and the date, and update the comparison links at the bottom.
2. Set the version in `package.json`. The Python version is derived from it by `hatch-nodejs-version`, so it must not be edited anywhere else.
3. Run the checks locally.

   ```bash
   pnpm install --frozen-lockfile
   pnpm --dir ui-tests install --frozen-lockfile
   pnpm lint:check
   pnpm typecheck
   pnpm test
   ```

4. Commit with a message such as `chore(release): 0.1.0`, tag the commit with the same version prefixed by `v`, and push both.

   ```bash
   git tag v0.1.0
   git push origin main v0.1.0
   ```

The first job of the workflow fails when the tag differs from the version in `package.json` or when the tagged commit has not been merged into `main`, which catches the most common mistakes before any check runs.

## Building the packages locally

This is how to inspect exactly what the workflow will build, without uploading anything.

```bash
pnpm clean:all
pnpm install --frozen-lockfile
uv venv
uv pip install -r .github/requirements/jupyterlab.txt -r .github/requirements/jupyter-builder.txt
source .venv/bin/activate
pnpm build:prod
UV_BUILD_CONSTRAINT=.github/requirements/jupyter-builder.txt uv build
pnpm pack --pack-destination dist
uv run --no-project --with-requirements .github/requirements/twine.txt twine check dist/jupyterlab_highlight*
```

The sdist ships the compiled extension, so installing it never needs Node.js, and `uv build` produces the wheel from that sdist. To check an install, create a fresh environment with `uv venv .check`, install the wheel into it together with JupyterLab, and confirm that `.check/bin/jupyter labextension list` shows `jupyterlab-highlight` as enabled and OK.

## Publishing to conda-forge

When the package is not on conda-forge yet, follow the [staged recipes guide](https://conda-forge.org/docs/maintainer/adding_pkgs.html). Once a feedstock exists, its bot opens a pull request for every new PyPI release.
