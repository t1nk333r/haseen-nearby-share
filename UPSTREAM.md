# UPSTREAM — `haseen.nearby-share`

- **plugin id**: `haseen.nearby-share` (renamed from `t1nk33r.nearby-share` on 2026-10-17, with the haseen rebrand)
- **plugin version**: `1.2.17-dev` (upstream 1.2.16 plus this fork's changes)
- **`omarchy.clonedFrom`**: absent by design — the host's disable branch rewrites the bar entry to the declared id, and `oma.nearby` is not installed here (key dropped 2026-09-11; see `plans/notes/119-clonedfrom-hazard.md`)
- **ownership**: `~/.config/omarchy/plugins/haseen.nearby-share`, an owner fork: its working files are yadm-tracked, its own git repo stays on disk — **fork repo (origin)**: `git@github.com:t1nk333r/haseen-nearby-share.git` (formerly `omarchy-nearby-share`)
- **upstream repo**: `https://github.com/jfg96/omarchy-nearby.git`
- **tracking branch**: `main`
- **last-synced upstream commit**: `db4d6d02a21534b91e2e86504b1332332c00d947` — upstream v1.2.16 ("Merge pull request #74 from jfg96/release/v1.2.16"), merged into the fork on 2026-12-08 on the `sync/upstream-1.2.16` branch
- **previous sync point**: `9414ccd2574ee83fdd9b09620e35b23bdbf99fe6` (upstream 1.2.0, 2026-09-13); the `4b695554…` recorded here before was stale
- **drift before this sync**: ahead 26, behind 166 (118 without merge commits)

## Byte-identical to upstream

`backend/`, `bin/`, `helper-release.env`, `build.sh`, `about.*` and
`.github/workflows/` are upstream's at the last-synced commit, so this prints
nothing:

```sh
git diff db4d6d02a21534b91e2e86504b1332332c00d947 -- backend bin helper-release.env build.sh about.toml about.hbs .github
```

The helper is upstream's published, attested `helper-v1.2.9`, which the
launcher downloads and verifies.

## Where the fork differs (kept through the 1.2.16 sync)

- Plugin id, IPC target (also in the notification click), repository URL and
  update command are the fork's.
- Settings: the fork's `shell.json` reader and `updateEntryInline` writer
  (`Model.barEntry`/`entryWritable`/`shellConfigIn`) replace upstream's
  `parseShellConfig`/`hasStringBarEntry`/`promoteStringBarEntry` path; upstream's
  six Quattro bar sections are searched.
- Device name: `deviceNameMode`/`deviceName`, the cog in the header (cursor
  `-2`, between Rescan at `-3` and the switch at `-1`), and `HOSTNAME` passed to
  the helper beside upstream's `XDG_DOWNLOAD_DIR`.
- The engine is reachable under any bar (`Bridge.qml`), and every process and
  file handler reaches it through a captured `owner` checked for destruction.
- Bar mark and header icon: the `md-google_nearby` glyph, not upstream's
  `NearbyIcon` logo (`NearbyIcon.qml` and `assets/nearby-icon.svg` stay in the
  tree, unused, to keep the sync diff small).
- Quick Share is removed (it was fork-only); `scripts/`, `tests/all.sh` and
  `tests/qml.test.sh` are fork-only.

## Fork commits before the 1.2.16 sync (newest first, `9414ccd..main`)

- `eabd214 Read the palette as Commons.Color under Qt 6.12`
- `ec8dc8e Rebrand to haseen: the plugin id is now haseen.nearby-share`
- `ba616d0 Remove Quick Share; the widget is LocalSend only`
- `9630a97 fix: find the engine under any bar, not only Omarchy's`
- `ed6c0ce Fix the radio probe, the install list, and the LocalSend lockout (review)`
- `9022e61 Quick Share gates on the radio probe, not on a machine flag`
- `0bc96cc Panel: the protocol switcher is gone from the UI and the cursor run`
- `d53269d Quick Share: disabled on this machine (code commented, not deleted)`
- `4684c7a panel: parenthesise the two Quick Share pane gates`
- `461c571 nearby-share: the bar mark now says what the plugin does`
- `a825027 docs(quickshare): a keep-alive gap NearDrop's protocol notes revealed`
- `a3fa8bc docs(quickshare): plan 025, the receive engine the pane still needs`
- `afd8d2e feat(quickshare): build the CLI with the receive patch`
- `2bd99c0 docs(quickshare): spike the event protocol receive needs`
- `4fe4f51 test(quickshare): cover the CLI contract the pane parses prose from`
- `3ad2e1f build(deps): pin the Quick Share CLI to a reviewed revision`
- `d1c49a9 docs: record the fork topology (plan 124)`
- `13a4509 manifest: drop omarchy.clonedFrom (oma.nearby is not installed here)`
- `4335f69 manifest: declare omarchy.clonedFrom (plan 119)`
- `577cda7 fix: read config from disk and write through updateEntryInline`
- `a71ce24 docs: add implementation plans from the improve audit`
- `84ec13a feat: let the user choose the name this machine advertises`
- `da2e53e fix: make the fork's own tests and recovery path correct`
- `ca9a461 fix: stop the search button repeating the status line`
- `2a8aaef docs: point the clone URL at this fork`
- `4a31db8 feat: add a Quick Share pane beside LocalSend`

## Restore / update notes

- To sync again: `git fetch upstream`, then on a topic branch
  `git -c rerere.enabled=false merge upstream/main`, resolve by hand, run
  `bash tests/all.sh`, and update the last-synced commit here and the changelog.
- Never push a third-party clone; a local rebase of one is a deployment change and belongs in `packages/plugin-patches/`.
- Written by plan 124 (2026-09-11); updated for the 1.2.16 sync (2026-12-08).
