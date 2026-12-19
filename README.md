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

## Automatic updates

From version 0.2.0, the installed app checks
`https://github.com/cdr6934/ditherscape/releases/latest/download/latest.json` at launch and every 6 hours after that.

- **When it finds a newer version:** it downloads the update in the background, checks the signature, and shows a **Restart to Update** banner. Nothing installs until the user clicks it.
- **Drafts don't count:** only the newest *published* release is offered. A release ships when you press **Publish**.
- **Versions must go up:** the app only installs a version number higher than its own. Always run `npm run version:bump` before publishing.

### Updater signing key

Every update is signed. The app only installs updates whose signature matches the public key in `src-tauri/tauri.conf.json`.

- **Your copy of the key:** the private key and its password are on the release machine in `~/.tauri/ditherscape.key` and `~/.tauri/ditherscape.key.password`.
- **GitHub's copy:** the same values are stored as repo secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
- **Back up both files somewhere safe, such as a password manager.** If the key is lost, installed apps can't be updated anymore. Everyone would have to reinstall a build made with a new key.

`npm run build` signs local builds automatically when the key file exists.

### Testing the update flow locally

Debug builds only check for updates when `DITHERSCAPE_UPDATE_ENDPOINT` is set. To test, serve a `latest.json` plus a signed `.app.tar.gz`, then run:

```sh
DITHERSCAPE_UPDATE_ENDPOINT=http://127.0.0.1:8765/latest.json \
DITHERSCAPE_SELFTEST_EXPECT_UPDATE=9.9.9 npm run test:app
```

## macOS signing and notarization

Release builds of the macOS app are signed with a **Developer ID Application** certificate and notarized by Apple, so the `.dmg` opens without a Gatekeeper warning. The release workflow reads these repo secrets:

| Secret | What it is |
|---|---|
| `APPLE_CERTIFICATE` | The certificate and its private key as a base64 `.p12` |
| `APPLE_CERTIFICATE_PASSWORD` | Password of that `.p12` |
| `APPLE_SIGNING_IDENTITY` | e.g. `Developer ID Application: Name (TEAMID)` |
| `APPLE_ID` | Apple ID email used for notarization |
| `APPLE_PASSWORD` | An app-specific password for that Apple ID |
| `APPLE_TEAM_ID` | 10-character Apple Developer team ID |

The current certificate expires on 2028-01-18. To renew, create a new Developer ID Application certificate and replace `APPLE_CERTIFICATE` and `APPLE_CERTIFICATE_PASSWORD`. If the app-specific password is revoked, notarization fails until `APPLE_PASSWORD` is replaced.
