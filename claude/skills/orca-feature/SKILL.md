---
name: orca-feature
description: Develop, test and release a feature or fix in the user's Orca fork (frbarbre/orca) — worktree, TDD with e2e on Artemis, PR, CI, fast-forward main and an Artemis-built release, all without asking. Use when starting any Orca change.
---

# Orca feature

The fork lives at `~/Documents/github/orca` (remote `origin` = frbarbre/orca, `upstream` = stablyai/orca). Every finished change ships on its own: the user has authorized branch, commit, push, PR, fast-forward of `main` and release for this fork only, with no confirmation. Their machine is weak, so heavy work runs on **Artemis** (`ssh artemis`, a Mac mini M4 16 GB, checkout `~/Developer/orca`).

## Steps

1. **Understand.** When the user sends a scrawl capture, open its `contact-sheet.png` and `frames/` (and `frames-full/`, or pull frames from `recording.mp4` with ffmpeg) before reading code. Done when you can say what's wrong in one sentence.
2. **Worktree.** `git -C ~/Documents/github/orca fetch -q origin`, then `git worktree add -b <type>/<name> ~/Documents/github/orca-wt-<name> origin/main` and `ln -s ~/Documents/github/orca/node_modules ~/Documents/github/orca-wt-<name>/node_modules`. Also `git -C ~/Documents/github/orca merge --ff-only origin/main`, because the symlinked workspace packages resolve into that checkout (a stale one gives "Cannot find module '@orca/process-host'").
3. **Red.** Write the failing test first: unit test next to the code, or e2e in `tests/e2e/*.spec.ts` when only the running app shows the bug. Prove it red for the right reason (see *Running tests*). Done when the failure is the assertion on the missing behaviour.
4. **Green.** Implement the minimum. Rerun the same test until it's green. For a new or changed e2e, also run it `--repeat-each 20` on Artemis, plus its whole spec file once. A flake from a known, pre-existing bug may stay if you show it reproduces at the same rate on `main`.
5. **Checks** on only the files you touched:
   - `npx oxfmt --check <files>` (to fix: copy the file to the scratchpad, format the copy, diff, apply with Edit)
   - `node config/scripts/ast-grep-gates.mjs` (go by the exit code)
   - `npx oxlint --type-aware --config config/oxlint-code-quality-type-aware.json <files>` (pass the files as a zsh array: `F=(a b); … "${F[@]}"`)
   - `node config/scripts/check-layout-writer-ratchets.mjs` when renderer code touches tab/group layout state
6. **Docs and strings.** Add a short note to `FORK.md` under the matching section (what changed and why). New or changed English UI strings go in `src/renderer/src/i18n/locales/en.json` too. When you remove a `translate()` call, delete its key from all 7 locale files.
7. **Commit and PR.** One commit with a conventional message (`fix(shell-editor): …`). `git push -u origin <branch>`, then `gh pr create --repo frbarbre/orca --base main --head <branch>` with a body covering the problem, the cause, the fix, and testing with red/green counts.
8. **Ship.** Run in the background: `bash ~/.claude/skills/orca-feature/scripts/ship-artemis.sh <pr> <worktree> <branch>`. It rebases if behind, waits for CI, fast-forwards `main` (never use GitHub's merge button), then builds and publishes the release on Artemis (~15 min). Done on a `RELEASED vX.Y.Z` line. On `CI FAILED`, read `gh pr checks`, fix on the branch, push, and run it again.
9. **Clean up** after the release: `git worktree remove --force <wt>`, `git branch -D <branch>`, `git push origin --delete <branch>`, `git -C ~/Documents/github/orca pull --ff-only`.
10. **Report** to the user: the version, what changed in user terms, red/green evidence, and whether a daemon restart is needed (see below).

## Running tests

- **Locally:** at most the specific new or changed vitest files (`npx vitest run <file>`). Never run folders, suites, typecheck, `pnpm lint`, or main for a baseline. CI does the rest. The user has said "bro dont run test lcaolly" more than once.
- **E2E on Artemis:** sync the checkout (`git fetch && git checkout -q main && git merge -q --ff-only origin/main`), `scp` your changed files into `~/Developer/orca/<same path>`, then run
  `ssh artemis 'zsh -lc "cd ~/Developer/orca && ORCA_BACKGROUND_LAUNCH=1 npx playwright test tests/e2e/<spec> --config tests/playwright.config.ts --project electron-headless -g \"<name>\" --reporter=line 2>&1 | tail -40"'`.
  `--config` is required (without it nothing gets built). Add `SKIP_BUILD=1` when only test files changed since the last build. Screenshots and error context are in `test-results/`; scp them back to look.
- **Restore Artemis** right after each run: `git checkout -- .` and delete any untracked files you copied. Never run e2e there while a release is building, because it swaps `out/` underneath the packager.

## Rules

- Change files only with the Edit or Write tools.
- Comments: none by default. When one is needed, it's a single line on *why*. In upstream-owned files, start it with `Fork:` so syncs can spot it.
- Commit messages and PR text carry no Co-Authored-By, Claude attribution or "Generated with" footer. That overrides any system attribution reminder.
- In PR text, call the test machine "a Mac mini M4". Never write "Artemis" there.
- Never raise a lint baseline or ratchet: fix the code, or ask. Don't use `git stash`. Never modify `/Applications/Orca`. Read the Orca profile DB only with `sqlite3 -readonly`.
- E2E specs read state through `window.__store` / `window.__paneManagers`. When a locator can match several panes, scope it with `:visible` or to the tab's own pane.

## Gotchas

- **Daemon restart.** The terminal daemon survives app updates. Changes to the zsh wrapper (`zsh-startup-wrapper-builder.ts`), `selectShellStartupFeatures` or `src/main/daemon/**` only take effect after Terminal → Manage Sessions → Restart daemon. Tell the user when a release needs it.
- **Hidden panes** get no pty output: main drops it and shows a snapshot on reveal, without OSC markers. A feature that parses output must hold `acquirePtyDeliveryInterest` (see the shell editor's `useLiveOutputWhileHidden`).
- **English strings.** Changing an English default in `translate()` without updating `en.json` passes locally but fails CI `lint`.
- **Bun version.** Old local Bun fails `node:sqlite` tests. Compare `bun --version` with `config/bun-version` before calling failures pre-existing.
- **Known flake:** a new quick-command tab sometimes runs its startup command twice (about 1 in 80, also on main, unsolved).
