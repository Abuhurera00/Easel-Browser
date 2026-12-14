# Releasing Easel

Releases are built by GitHub Actions (`.github/workflows/release.yml`) and attached to a
**draft** GitHub release. Nothing is public until a maintainer publishes the draft.

## Steps

1. Make sure `main` is green in CI.
2. Update `CHANGELOG.md`: move items from _Unreleased_ under a new version heading.
3. Bump `"version"` in `apps/desktop/package.json` (and the root and `packages/*` to match).
4. Commit, for example `chore: release 0.2.0`, and push to `main`.
5. Tag and push the tag:

   ```sh
   git tag v0.2.0
   git push origin v0.2.0
   ```

   The workflow checks that the tag matches the app version, creates a draft release, then
   builds, tests (the end-to-end suite runs against the packaged app) and uploads installers
   for Windows, macOS and Linux.

6. Open the draft on GitHub, check the files are all there, try the installer for your
   platform, edit the notes if needed, and publish.

Publishing matters for updates: installed copies only look at **published** releases, through
the `latest.yml`, `latest-mac.yml` and `latest-linux.yml` files attached to them. Do not delete
those files or the `.blockmap` files.

## Building locally

```sh
pnpm --filter @easel/desktop dist       # installer for the current OS, in apps/desktop/release
pnpm --filter @easel/desktop dist:dir   # unpacked app only (faster)
```

To run the end-to-end tests against a packaged build:

```sh
cd apps/desktop
E2E_EXECUTABLE="$PWD/release/win-unpacked/Easel.exe" pnpm exec playwright test
```

## App icon

`apps/desktop/build/icon.png` and `icon.ico` are drawn by `apps/desktop/scripts/make-icon.py`
(needs Pillow). Edit the script and run it again to change the icon.

## Code signing

Builds are not code-signed yet. macOS builds are ad-hoc signed so they run on Apple Silicon,
but they are not notarized. Signing and notarization can be added through electron-builder's
`CSC_LINK` / `CSC_KEY_PASSWORD` and `APPLE_*` secrets when the project has certificates.
