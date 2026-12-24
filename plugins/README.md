# Project bar for T3 Code

Run the web or desktop app from [the project bar branch](https://github.com/iledesma08/t3code/tree/t3/project-bar-frontend-plugin). It extends the experimental plugin system in [PR #40222](https://github.com/pingdotgg/t3code/pull/40222) with a `sidebar.project-bar` slot. The plugin requires that slot. Mobile clients are unchanged.

## Install

1. On the machine running your T3 environment, copy the entire [local.project-bar](./local.project-bar) folder into that environment’s `userdata/plugins/` directory. The manifest should be at `userdata/plugins/local.project-bar/plugin.json`. Keep the folder name, because T3 Code rejects a plugin whose folder does not match its manifest ID. Use a real copy because the loader rejects symlinks.
2. Open **Settings → Plugins** for that environment. Select **Refresh** if the server was already running.
3. Enable **Project bar**. Select **Review access**, check the source, and select **Trust this version** on each device where you want the bar.

The bar appears under search when you have at least two selectable project groups. Click a project to filter threads. Shift-click to add or remove a project. Click the only selected project again or choose **All projects** to clear the filter. Hover over a tile for its status counts. Right-click a project for the same counts and its actions: **New thread**, **Copy path**, **Pin project** and **Project settings**. Drag a project to move it. That sets **Settings → General → Project order** to **Manual**, and pinned projects stay first. **New thread**, **Pin project** and dragging need a build of this branch that passes them to the plugin.

Disable **Project bar** in **Settings → Plugins** to hide it. To update, replace the copied folder, refresh, and review the new version.

## Open in GitHub

[local.open-in-github](./local.open-in-github) adds an **Open in GitHub** row under **Open in editor** in the thread details panel, opening the project's repository on its host (GitHub, GitLab, and other recognized hosts). It requires the `thread-details.open-in` slot on this branch. Install it the same way: copy the `local.open-in-github` folder into `userdata/plugins/` keeping the folder name, then enable **Open in GitHub** in **Settings → Plugins** and choose **Review access → Trust this version**. The row hides itself for projects without a web repository.

## Develop a plugin

Fork collaborators, including [ValenFelizia](https://github.com/ValenFelizia), can add a sibling directory under `plugins/`. Name it after its unique manifest ID and give it a web entry. For local edits, **Trust local development** also authorizes future changes to that plugin. Use it only for code you control.
