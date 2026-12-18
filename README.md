# DitherScape

A desktop app (Tauri 2 + Rust) for ordered-dither art. It has four modes:

- dithering imported images and video
- 3×3 procedural landscape posters
- single procedural scenes
- Glyph Transitions, a generative ASCII animation

You can export to PNG, WebP, JPG, AxiDraw SVG, GIF, MP4 and block-count CSV.

## Development

Prerequisites: Node 22+, Rust (via [rustup](https://rustup.rs)), and on Linux the
[Tauri system dependencies](https://tauri.app/start/prerequisites/).

```sh
npm install
npm run dev        # run the app with the dev tooling
npm test           # JavaScript unit tests
npm run test:app   # end-to-end import/export test inside the real app window
npm run build      # local release build for this machine
```

The frontend is plain HTML and JS in `src/`. The native side is in `src-tauri/`.

## Branch workflow

`main` is always releasable. All work happens on short-lived feature branches that are merged in through pull requests.

```
main ──●────────────●────────────●──▶   each merge = new release build
        \          /  \          /
         feature/glyph-mode    fix/webp-export
```

1. Branch off the latest `main`:
   ```sh
   git switch main && git pull
   git switch -c feature/<short-name>      # or fix/<short-name>
   ```
2. Commit, push, and open a pull request into `main`:
   ```sh
   git push -u origin feature/<short-name>
   gh pr create --base main
   ```
3. **CI** (`.github/workflows/ci.yml`) runs the JS tests and Rust tests, and checks that the release build compiles. Merge once it's green, using **Squash and merge** to keep `main`'s history one commit per feature.
4. Delete the feature branch after merging.

Branch prefixes: `feature/` for new things, `fix/` for bugs, `chore/` for tooling and docs.

## Releases

Every push to `main` runs `.github/workflows/release.yml`. It builds installers for all platforms:

| Platform | Output |
|---|---|
| macOS (universal: Apple Silicon + Intel) | `.dmg`, `.app.tar.gz` |
| Windows | `.msi`, `-setup.exe` |
| Linux | `.deb`, `.rpm`, `.AppImage` |

The installers are attached to a **draft** GitHub Release named after the app version, for example `v0.1.0`.

- **Same version:** merging more work with the version unchanged replaces the files on that draft.
- **New version:** bump the version on a feature branch to start a new release:
  ```sh
  npm run version:bump -- 0.2.0   # updates package.json, tauri.conf.json, Cargo.toml
  ```
- **Publishing:** check the draft on GitHub, then press **Publish release**.

You can also start a release build by hand from the Actions tab: Release → Run workflow.

> macOS builds are not code-signed or notarized yet. The first time, users must
> right-click the app and choose **Open**. Signing needs an Apple Developer ID; add the
> certificate secrets to the release workflow when you have one.
