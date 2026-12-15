# Nearby Share

A [haseen](https://github.com/t1nk333r/haseen) plugin (also runs on Omarchy):
send and receive files and clipboard text with LocalSend, from one bar panel.

Plugin id: `haseen.nearby-share`. It was `t1nk33r.nearby-share` before 1.2.1;
see the changelog for moving an existing install over.

Open Nearby from the bar, choose a device, and send files, folders, or the
clipboard's text or picture.
Receive transfers with explicit approval, follow their progress, and optionally
protect incoming requests with a PIN. Nearby follows the language picked under
**Setup > Language** when Omarchy provides translations, using English for
missing translations and on older shells. Nearby runs its own Rust helper; the
LocalSend application is not required on your Omarchy computer.

> **This is a fork.** The LocalSend engine, the Rust helper and the panel it
> lives in are [jfg96/omarchy-nearby](https://github.com/jfg96/omarchy-nearby)
> (MIT), unchanged except where noted below. Upstream is kept as a git remote so
> fixes can be rebased in.
>
> Independent project. Not affiliated with or endorsed by LocalSend or Omarchy.

## What the fork adds

- **A name you choose.** The cog in the panel header picks what this machine
  advertises: its hostname, a generated name, or one you type.
- **Settings that stick.** They are read from `shell.json` and written through
  the shell's per-entry writer, wherever the widget is placed (see Settings).
- **Any bar.** The widget finds its engine under a replacement bar too, not only
  under Omarchy's own.
- **Dependencies installed on pull** — a tracked `post-merge` hook notices when
  an update introduced a program the machine does not have, and opens an
  installer in a terminal.
- **Firewall rules** — one script, `ufw` and `firewalld`.

Earlier versions of this fork also carried a Google Quick Share pane. It is
gone: the widget is LocalSend only.

## Install

On [haseen](https://github.com/t1nk333r/haseen):

```bash
haseen plugin install https://github.com/t1nk333r/haseen-nearby-share --enable
```

Also runs on Omarchy:

```sh
git clone https://github.com/t1nk333r/haseen-nearby-share.git \
  ~/.config/omarchy/plugins/haseen.nearby-share
cd ~/.config/omarchy/plugins/haseen.nearby-share
./scripts/setup.sh          # hooks + dependencies
omarchy plugin enable haseen.nearby-share
```

`setup.sh` points `core.hooksPath` at the tracked `.githooks` directory, which
is what makes the install-on-pull hook survive a fresh clone.

The LocalSend helper is a release asset of upstream, not of this fork: the
launcher downloads the exact build `helper-release.env` names from upstream's
releases and checks its size and SHA256, or `./build.sh` builds it (needs Rust).

### Dependencies

Both are usually already present on Omarchy:

```sh
sudo pacman -S --needed wl-clipboard libnotify
```

`scripts/dependencies.sh --json` reports what is missing and `--install`
installs it.

## Firewall

`scripts/setup_firewall.sh` opens three rules:

| Port | Why |
|------|-----|
| `53317/tcp` | LocalSend transfers |
| `53317/udp` | LocalSend discovery |
| `5353/udp`  | mDNS discovery |

## IPC

```sh
haseen shell ipc haseen.nearby-share receiverOn    # also receiverOff, receiverToggle
haseen shell ipc haseen.nearby-share name          # the name this machine advertises
haseen shell ipc haseen.nearby-share status        # LocalSend engine
haseen shell ipc haseen.nearby-share configProbe   # where the settings came from
haseen shell ipc haseen.nearby-share sendFiles '{"paths":["/abs/a.pdf","/abs/b.png"]}'
```

`sendFiles` takes a JSON object whose `paths` is an array of absolute file
paths (an object because `qs ipc` reads a bare `[...]` as several arguments),
opens the panel on the device list and sends them to the next device chosen
there. It answers `ok`, `invalid` (no absolute paths in it) or `busy` (a
transfer or prompt is in progress). Closing the panel drops the files. This is
what a file manager's "Send with Nearby" entry calls; see
`integrations/strata/` for Strata.

`status` reports `configured` beside `enabled`: a receiver that is off because
it was turned off and one that is off because its settings never resolved are
two different faults, and they used to look identical from here. `source` is
which `shell.json` entry the settings were read from and where a change is
written back — `layout`, `plugins`, or `items` for a widget a drawer hosts with
no `plugins[]` marker, which the shell will not write. `configProbe` reports
what the shell actually handed the plugin, for when settings do not stick.

Changing an `IpcHandler`'s methods needs `omarchy restart shell`; the method
table binds at registration and a hot-reload does not rebuild it. QML and
`shell.json` changes hot-reload normally.

## Settings

Every setting lives in the plugin's own `~/.config/omarchy/shell.json` entry —
`receiverEnabled`, `deviceNameMode`, `deviceName` and upstream's `downloadDir`
(the folder for received files), as declared in `manifest.json`. There is no second copy: the persisted value *is* the effective
value, so nothing can drift and the panel's switches survive a shell restart.

The engine reads that file directly and writes through the shell's per-entry
writer, `shell.updateEntryInline`. It does not read `shell.shellConfig`, which
the third-party plugin API (`services/PluginShellApi.qml`) does not have, and it
does not call `shell.mutateShellConfig`, which the shell only offers to a plugin
that implements a whole bar. Reads and writes resolve the same entry in the same
order the shell searches — a top-level `bar.layout` object entry, else the
top-level `plugins[]` marker, else the `items[]` list of a drawer hosting the
widget — so a saved setting is the one that is read back, wherever the widget is
placed. `tests/qml.test.sh` fails if either unavailable API comes back.

## Tests

```sh
bash tests/all.sh   # every Node and Bash suite, qmllint and the fork's source checks
cargo test --locked --manifest-path backend/Cargo.toml
cargo test --locked --manifest-path backend/vendor/localsend-rs/Cargo.toml --features https
```

## Upstream documentation

Everything below is upstream's, describing the LocalSend engine this fork
builds on.

---

## Screenshots

### Discover devices

![Nearby discovering compatible devices on the local network](assets/screenshots/nearby-discovery.png)

### Send files, folders or the clipboard

![Nearby actions for sending files, a folder or the clipboard to a selected device](assets/screenshots/nearby-send-actions.png)

### Preview and copy what arrives

![A photo received from a phone, previewed in Nearby with its folder row and Copy and Done buttons](assets/screenshots/nearby-received-photo.png)

### Follow progress, speed and time left

![Nearby receiving a video with its percentage, speed and time left](assets/screenshots/nearby-receiving.png)

## Requirements

- Omarchy Quattro with its Quickshell-based shell and `omarchy plugin` manager.
- Linux x86_64 or aarch64 for the published helper. aarch64 requires a release
  whose helper metadata selects an aarch64 build; otherwise build it locally.
- A compatible peer on the local network, such as a device running LocalSend.
- TCP and UDP port `53317` available for LocalSend traffic.
- Omarchy's `omarchy-file-select` and `omarchy-notification-send` commands,
  plus `wl-copy` and `wl-paste` from `wl-clipboard`.
- `file` and ImageMagick's `magick`, both part of a stock Omarchy installation,
  to preview a received picture and copy it as an image.
- Internet access for the first helper download, or when an update selects a
  helper that is not cached. The launcher uses Bash, curl and standard GNU
  utilities, including `sha256sum` and `stat`.

The published installation does not require Rust, compile code, install packages
or request administrator privileges. For a local build, see
[Contributing](CONTRIBUTING.md).

## Helper download

Install this fork as described in [Install](#install) above; upstream's
`omarchy plugin add` command installs upstream's `oma.nearby`, not this fork.
The widget appears in the right section of the bar by default.

When the receiver starts, the launcher downloads the exact helper selected by
the checkout, verifies its size and SHA256, and caches it in the user's XDG data
directory. Later starts reuse verified cached bytes without internet access.
While the receiver is off, normal startup does not download the helper.

## First transfer

1. Put both devices on the same local network and open the receiving app on the
   other device.
2. Open Nearby from the bar and turn its receiver on if it is off.
3. Select the device, then choose **Send files**, **Send folder** or **Send clipboard**.
4. Enter the destination's PIN if requested, and approve the transfer there.

For incoming transfers, leave Nearby on and use **Accept** or **Decline** when a
request arrives. Files go to your configured Downloads directory, or to the
folder chosen with **Save to** in the panel. The result shows what arrived in
its folder; a single received file can also be copied from the panel, with a
preview when it is a picture, and so can received text. A transfer that ends
while the popup is closed is announced with a notification.

Closing the popup keeps receiving and passive discovery available. Turning
Nearby off stops the helper, receiver and discovery. Active discovery runs while
a Nearby popup is open.

See the [user guide](docs/USAGE.md) for PIN settings, storage locations and shell
commands, or [troubleshooting](docs/TROUBLESHOOTING.md) if a device does not appear.

## Update

```sh
git -C ~/.config/omarchy/plugins/haseen.nearby-share pull --ff-only
```

This fork has only `main`; upstream's `stable` branch, which Omarchy's plugin
manager follows, does not exist here. The next receiver start resolves the
helper selected by the updated checkout. Deliberate local builds take priority until
their [developer override is disabled](CONTRIBUTING.md#return-to-the-published-helper).

## Documentation

| Guide | Contents |
| --- | --- |
| [Using Nearby](docs/USAGE.md) | Sending, receiving, PINs, storage and shell commands |
| [Troubleshooting](docs/TROUBLESHOOTING.md) | Discovery, startup, helper repair and reporting problems |
| [Contributing](CONTRIBUTING.md) | Local builds, repository map and validation |
| [Architecture](docs/ARCHITECTURE.md) | Service ownership, discovery and helper distribution |
| [Releasing](docs/RELEASING.md) | Plugin/helper versions, publication and verification |
| [Robustness validation](ROBUSTNESS.md) | Manual regression scenarios and result records |
| [Security](docs/SECURITY.md) | Trust model, PIN limits and persistent identity |
| [Changelog](CHANGELOG.md) | Release history |
| [Vendored dependency](VENDORED_LOCALSEND_RS.md) | Provenance, local patches and maintenance policy |

## Security and license

Use Nearby on networks you trust. Discovery is not authenticated pairing, and
incoming PIN protection complements local approval rather than replacing it.
Read the [security notes](docs/SECURITY.md) for the scope of those protections.

Nearby is [MIT licensed](LICENSE). The modified `localsend-rs` dependency is
separately MIT licensed; see [third-party notices](THIRD_PARTY_NOTICES.md).
