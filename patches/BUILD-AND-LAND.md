# Nearby helper: `--version` and safe diagnostics — OBSOLETE, patch removed

`nearby-helper-version-and-safe-diagnostics.patch` was staged here (never
built, never landed) against the 1.1.x helper. It was deleted with the
upstream 1.2.16 sync (2026-12-08). It is in this file's git history if needed.

## Why it is obsolete

- **It no longer applies.** `git apply --check` fails on
  `backend/src/main.rs` and `backend/vendor/localsend-rs/src/discovery/multicast.rs`.
  Upstream rewrote both files between 1.2.0 and 1.2.16.
- **Upstream has its own `--version`.** `backend/src/main.rs` (`main`) answers
  `--version` with `omarchy-nearby-helper <version>` before it loads settings,
  the TLS identity or the receiver. The helper release and verify workflows
  check that output (`.github/workflows/helper-release.yml`,
  `.github/workflows/verify-release.yml`).
- **Routine helper diagnostics are no longer warnings.** The service routes the
  helper's stderr through `Model.helperLogLevel`, which logs discovery traces at
  debug level.
- **The fork no longer builds its helper.** The launcher downloads upstream's
  attested `helper-v1.2.9`, which `helper-release.env` pins by size and SHA256.
  `backend/` stays byte-identical to upstream (see `UPSTREAM.md`), so the fork
  cannot carry a local helper patch.

## What upstream still does not cover

The patch's second half wrote every `eprintln!` and the `emit()` stdout writer
through `writeln!` with the error dropped. Upstream still uses `eprintln!` and
`println!` (36 sites in `main.rs`, 6 in the vendored `multicast.rs`). A helper
whose stdout or stderr is closed early, for example when a person pipes it into
`head`, can still abort. Nearby itself keeps both pipes open for the helper's
lifetime, so the plugin never hits this. If it matters, report it upstream (the
route plan 018 describes). Do not patch `backend/` here.
