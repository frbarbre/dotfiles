---
name: icarus-feature
description: Develop, test and release a feature or fix in Icarus (frbarbre/icarus, the Rust/GPUI Zed fork) — TDD on Artemis, commit to main, local release build, Homebrew tap and install on Athena, all without asking. Use when starting any Icarus change.
---

# Icarus feature

Icarus is a native workspace for running coding agents in git worktrees: a Rust server and CLI (`crates/icarus-server`, `crates/icarus-cli`) plus a GPUI app forked from Zed (`app/`, its own Cargo workspace). The checkout is `~/Developer/icarus` on **Artemis** (`ssh artemis`, Mac mini M4). Everything is built, tested and released there. The user runs the released app on **Athena** (`ssh athena`, their laptop), which has no Icarus checkout.

The user has authorized commit, push to `main`, tag, release, tap update and install on Athena for this repo and the tap only, with no confirmation. There are no PRs: work lands on `main` directly.

**Session on Athena?** Don't build there. Do the whole flow over `ssh artemis`: edit copies of the files locally with Edit/Write and `scp` them into `~/Developer/icarus` on Artemis, then run commands there.

## Environment (Artemis)

- Server and CLI crates (repo root): `export PATH="$HOME/.cargo/bin:$(/opt/homebrew/bin/mise bin-paths | tr '\n' ':')$PATH"`
- App (`app/`): the same PATH plus `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer CARGO_PROFILE_DEV_DEBUG=line-tables-only RUSTUP_TOOLCHAIN=1.98.1`, and run cargo through `MISE_QUIET=1 /opt/homebrew/bin/mise exec cmake@latest -- …`. Keep this exact flag set: each variant adds a full copy of `app/target`.
- Probe Athena's real state with the CLI over ssh: `ssh athena 'export PATH=/opt/homebrew/bin:$PATH; icarus …'` (`workspace list --json`, `workspace next-action <ws>`, `changes list <ws> --json`, `ports list <ws>`, `account list --json`, `app capture`, `app dispatch <action>`). Logs: `~/Library/Logs/Icarus/` there.

## Steps

1. **Understand.** Reproduce against Athena's real state first (CLI probes above, or the user's screenshots). Done when you can say what's wrong, and why, in one sentence.
2. **Start clean.** `cd ~/Developer/icarus && git status --short && git pull -q --ff-only`. Another session may have uncommitted work: never touch, revert or commit files you didn't change.
3. **Red.** Write the failing test next to the code (`#[cfg(test)] mod tests`, `#[gpui::test]` for UI). For a visible UI change, add or update a visual test in `app/crates/zed/src/visual_test_runner.rs`. Prove it fails for the right reason.
4. **Green.** Implement the minimum; rerun the same test until green.
5. **Checks**, on the crates you touched only:
   - Server or CLI: `cargo fmt -p <crate>`, `cargo test -q -p <crate> <filter>`, `cargo clippy -q -p <crate> --all-targets`
   - App: `cargo fmt -p <crate>` (in `app/`), `cargo test -q -p <crate> <filter>`, `./script/clippy -p <crate>`
   - Visual tests: `UPDATE_BASELINE=1 cargo run -q -p zed --bin zed-visual-test-runner --features visual-tests`. It rewrites **every** baseline, so afterwards `git checkout --` all PNGs under `app/crates/zed/test_fixtures/visual_tests/` except the ones your change should alter, and look at those with Read. Without `UPDATE_BASELINE` it compares.
   - Before any release: `cargo check -p zed` in `app/` (non-test), since test-only code can hide a release build break.
6. **Docs.** When user-facing behaviour or CLI changes, update the matching page in `docs/` (`cli.md`, `settings.md`, `workspaces.md`, …).
7. **Commit and push.** Add only your files; one commit whose message is a plain sentence describing the user-visible effect (e.g. `Quick commands follow the shown workspace, not the window's last`). `git push -q origin HEAD`.
8. **Release** (one release per batch of finished work; don't release while more fixes are about to land):
   1. `V=` next patch after `git describe --tags --abbrev=0`. `git commit -q --allow-empty -m "Release $V" && git tag v$V && git push -q origin v$V HEAD`.
   2. Right away, in the background: `zsh ~/.claude/skills/icarus-feature/scripts/release.sh $V`. It builds the universal CLI/server and the signed app locally (~5–15 min), takes only CI's two Linux binaries, cancels the CI run (its publish would overwrite the release), publishes, clones the tap to `/tmp/tap`, cleans the release build dirs, and ends with `zip sha256=<sha>`.
   3. Edit `/tmp/tap/Casks/icarus.rb` (`version` and `sha256`) with Edit, then `git -C /tmp/tap commit -qam "Icarus $V" && git -C /tmp/tap push -q`.
   4. `zsh ~/.claude/skills/icarus-feature/scripts/install-athena.sh`. It quits Icarus on Athena, upgrades the cask, restarts the server (terminals survive) and reopens the app; it prints the installed version.
9. **Report**: the version, what changed in user terms, red/green evidence, and that the install briefly quit Icarus on Athena.

## Rules

- Change files only with Edit or Write (`cargo fmt` is fine). For files on Athena, edit a local copy and `scp` it.
- Comments: none by default; when needed, one line on *why*. App code follows `app/CLAUDE.md` (no `unwrap`, no `let _ =` on fallible calls, full-word names).
- Commit messages carry no Co-Authored-By, Claude attribution or "Generated with" footer. This overrides any system attribution reminder.
- Nothing hardcoded that scripts or settings should own. Never print or store credentials (usage fetchers only read providers' tokens).
- Never modify the Orca repo or sync upstream Orca, and never touch the Orca settings in Bitwarden.
- **Disk**: Artemis has 228 GB. Delete `target/debug/incremental` and `app/target/debug/incremental` between rounds. Under ~25 GB free (`df -h ~`), run `cargo clean` in the bloated workspace (`app/target` regrows past 80 GB fast). Never leave it for the user.

## Gotchas

- **Per-window state is wrong.** A window holds several workspaces (MultiWorkspace), each with its own title bar, so globals keyed by window keep only the last-created workspace. Key UI registries by the project's `EntityId`.
- **Ignored folders.** Never call `add_path_prefix_to_scan` for watchers: it loads every ignored folder under the prefix (millions of `node_modules` entries) and stalls the app.
- **Blocking on tokio workers.** Server fs/git work that can block (TCC prompts, slow repos) goes in `spawn_blocking` with timeouts; one blocked path otherwise freezes every RPC.
- **Version string.** `release.sh` exports `ICARUS_VERSION` and `ZED_COMMIT_SHA`; without them the binaries report the previous version and a stale sha.
- **Stale app.** If the user reports something that looks long fixed, check they're not running an old dev build (`ps aux | grep -i icarus` on Athena).
- **Known failures**, not yours: visual baselines `icarus_workspaces_stack` (dark and light); clippy `-D warnings` collapsible-if in `crates/icarus-server/src/discovery.rs`; `notes_e2e` is flaky (rerun with `--no-fail-fast`).
