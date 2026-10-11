# Making a release

Releases are cut by pushing a version tag. The workflow in `.github/workflows/release.yml` first checks that the tagged commit is reachable from `origin/main` and that the tag equals the version in `package.json`, then calls the whole build workflow (lint, type check, unit tests, production build, package install checks and the browser tests on every supported platform) as a reusable workflow. Only when that passes does it publish, npm first and PyPI second, and both registries receive the very same files, because the wheel, the sdist and the npm tarball are built once and uploaded as artifacts that the publishing jobs download. PyPI uses trusted publishing, npm uses an access token together with provenance, and a final job attaches all three files to the GitHub release. Nothing in this repository publishes automatically from a branch, and every action is pinned to a commit SHA, and the Python tools of the workflows (JupyterLab, `twine` and the whole build toolchain, which is `hatchling`, `hatch-nodejs-version`, `hatch-jupyter-builder` and `jupyter-builder`) are pinned to exact versions with hashes, except for the JupyterLab installs of the browser test job, which pin the JupyterLab version only, and so is the `uv` version of every `setup-uv` step. Each tool has a short source file such as `.github/requirements/jupyterlab.in` that names the direct pins, and a compiled file of the same name ending in `.txt` that lists every transitive dependency with its sha256 hashes. The workflows install the compiled files with `--require-hashes`, so a release cannot pick up a swapped or newly published artifact. The compiled files are universal, which means one file serves every platform and Python from 3.10 upward, and they are regenerated with `uv pip compile --universal --python-version 3.10 --generate-hashes <name>.in -o <name>.txt` from inside `.github/requirements`. The build workflow hands `.github/requirements/jupyter-builder.txt` to `uv build` as `UV_BUILD_CONSTRAINT`, so the isolated build environment cannot resolve a newer backend at release time. uv uses a build constraint only to choose versions and does not check the hashes in it, so for the build backends the exact `==` pins are the guarantee, and the hashes are verified when the same file is installed with `--require-hashes` for the build step that compiles the extension. Dependabot watches the `.in` and `.txt` files and keeps all of these pins current. Checkouts that do not push run with `persist-credentials: false`, so no job keeps a token in the working copy.

## One time setup

On PyPI, add a trusted publisher for the project `jupyterlab_highlight` under the project's Publishing settings (or as a pending publisher before the first upload), with the repository owner and name, the workflow file `release.yml` and the environment `pypi`. No PyPI token is stored anywhere.

On npm, create an automation access token that can publish `jupyterlab-highlight` and store it in the repository secrets as `NPM_TOKEN`.

On GitHub, create the two environments `pypi` and `npm` under Settings, Environments, and add at least one required reviewer to each. The reviewers are the last gate, since a pushed tag by itself would otherwise publish as soon as the checks pass, and the environment secret `NPM_TOKEN` should live in `npm` rather than at repository level so that no other job can read it. npm provenance needs the `repository.url` in `package.json` to match the GitHub repository, which is `brian-rey-development/jupyterlab-highlight`, so keep the three URLs in step if the repository ever moves. The first job of the release workflow fails the run when `homepage`, `bugs.url` or `repository.url` still contain `OWNER` or do not point at `https://github.com/` followed by the repository that runs the workflow. The check lives in `.github/scripts/check-metadata.mjs` and is exact. `repository.url` must equal the repository URL, optionally with a `.git` suffix or the `git+` prefix that npm writes, while `homepage` and `bugs.url` may continue only after a `/`, `#` or `?`, so `https://github.com/acme/repo-evil` never passes for `acme/repo`.

Environment reviewers are a setting of the repository and not something a workflow file can require, so nothing in this repository enforces them. Until reviewers are added to `pypi` and `npm`, a pushed tag publishes as soon as the checks pass.

## Publishing order and authentication

PyPI never lets a version be uploaded twice, even after the files are deleted, whereas an npm version can be unpublished for a short time after release. The workflow therefore publishes to npm first and lets the PyPI job wait for it, so a failure on the npm side, such as a rejected token or a provenance error, stops the release before PyPI has accepted anything. The package metadata check in the first job stays the real gate, because `npm publish --dry-run --provenance` cannot validate provenance outside of a signed GitHub run.

npm publishes with the `NPM_TOKEN` secret today. Trusted publishing, which removes the token, needs npm 11.5.1 or newer, while the Node.js 22 that `actions/setup-node` installs bundles npm 10. To migrate, add a trusted publisher for the package under its npm settings with the workflow file `release.yml` and the environment `npm`, run `npm install --global npm@^11.5.1` before the publish step, drop the `NODE_AUTH_TOKEN` variable and delete the secret. Authentication is left unchanged until the owner makes that decision.

Two steps in this document are owner actions that no file in the repository can perform or enforce, namely adding required reviewers to the `pypi` and `npm` environments and replacing or migrating the `NPM_TOKEN` secret. Treat the first release as blocked until both are done.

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
uv pip install --require-hashes -r .github/requirements/jupyterlab.txt -r .github/requirements/jupyter-builder.txt
source .venv/bin/activate
pnpm build:prod
UV_BUILD_CONSTRAINT=.github/requirements/jupyter-builder.txt uv build
pnpm pack --pack-destination dist
uv run --no-project --with-requirements .github/requirements/twine.txt twine check dist/jupyterlab_highlight*
```

The sdist ships the compiled extension, so installing it never needs Node.js, and `uv build` produces the wheel from that sdist. To check an install, create a fresh environment with `uv venv .check`, install the wheel into it together with JupyterLab, and confirm that `.check/bin/jupyter labextension list` shows `jupyterlab-highlight` as enabled and OK.

## Publishing to conda-forge

When the package is not on conda-forge yet, follow the [staged recipes guide](https://conda-forge.org/docs/maintainer/adding_pkgs.html). Once a feedstock exists, its bot opens a pull request for every new PyPI release.
