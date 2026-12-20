---
name: update-fork
description: Bring this personal T3 Code fork up to an upstream release and rebuild its AppImage.
disable-model-invocation: true
---

# Update fork

The `personal` branch is a **release tag plus our patches**. Follow tags, not `upstream/main`: the installed app, its database and any custom frontend all have to match the version this branch is built from.

Work in the checkout that has `personal` checked out (`git worktree list`). Run every `vp` command below through the pinned Node, because this machine's own Node is older:

```sh
export PATH="$HOME/.cargo/bin:$PATH"; . ~/.vite-plus/env
node26() { vp env exec --node "$(node -p 'require("./package.json").engines.node')" "$@"; }
```

## 1. Pick the tag

`git fetch upstream --tags`, then take the newest stable tag (`vX.Y.Z`, no suffix) unless the user named one. If `personal` already contains it, say so and stop.

Opening a newer build migrates the live database, and an older build may then refuse to open it. Tell the user which version they are moving from and to.

Done when: the working tree is clean and the tag is named.

## 2. Merge

`git merge --no-edit <tag>`. Merge rather than rebase, so a conflict is resolved once and not again on every update.

- **Translations** conflict nearly every time, because both sides append. Run `node .agents/skills/update-fork/merge-translations.mjs`. It keeps upstream's bytes, adds our strings, stages what it could merge and names what it could not.
- **Code**: keep what our patch does, on upstream's new API. `git log <tag>..personal --no-merges` lists our patches. When upstream now ships the same feature, take upstream's version and drop ours.

Done when: no unmerged paths remain, the merge is committed, and `git diff --stat <tag> HEAD` lists only files our patches touch. A large translation diff there means a catalog was reformatted: redo that file.

## 3. Check

Run `node26 vp i` first, then these together:

- `node26 vp run i18n:check`
- `node26 vp run check <our changed .ts/.tsx files>`
- `node26 vp test run <test files beside our changed files>`

Done when: all three exit 0.

## 4. Build

`.env` must exist (`cp .env.example .env`), or the build ships without T3 Connect. Pass the version, because `package.json` at a tag still holds an older one:

```sh
node26 vp run dist:desktop:linux --build-version <X.Y.Z>
```

Done when: it exits 0, `release/` holds a new AppImage, and `git status` is clean.

## 5. Install

Copy next to the target and rename over it, so a running copy keeps its old file:

```sh
app=~/Applications/T3-Code-Personal-x86_64.AppImage
cp release/*<X.Y.Z>*.AppImage "$app.new" && chmod +x "$app.new" && mv "$app.new" "$app"
```

This thread runs inside the app being replaced, so the user does the restart: quit T3 Code, then open the new AppImage. The taskbar entry follows whichever AppImage was opened last. Local builds have no update feed, so this skill is the only updater.

Done when: the user has the version, the conflicts you resolved, any patch you dropped, and the restart step.
