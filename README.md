# Daybook

Daybook is an installable notebook with one page per day for tasks, notes and links. Attach a GitHub issue and the Slack thread that explains it to the same task, then open either link directly from your list.

Star tasks to move them to the top, filter by category or search across days. Your notebook lives on your computer. You can type tasks yourself or let a local script or AI assistant send them through the [HTTP API](docs/API.md) or [MCP tools](docs/MCP.md).

[Quick start](#quick-start) · [Desktop and offline use](#desktop-and-offline-use) · [Integrations](#integrations)

![Daybook showing six fictional tasks, a starred ticket review with GitHub and Slack links, four category tabs and two completed tasks](docs/images/daily-page.png)

## Quick start

Open a terminal in the project folder containing `package.json`. Choose **one** way to start Daybook. Both options use port `4317` by default, and each has its own SQLite database.

**Keep Daybook local.** It has no login. Any process that can reach its HTTP API can read, change or delete tasks. Keep the default loopback binding and avoid exposing the port to a network.

### With Node.js

Use Node.js 24 with npm. Daybook uses built-in Node modules, so you can start it without running `npm install`.

```sh
npm start
```

When the terminal says `Daybook listening on port 4317`, enter `http://127.0.0.1:4317/` in your browser’s address bar. Leave the terminal running while you work. Press **Ctrl+C** to stop the server. Run `npm start` again to reopen the same notebook in `data/daybook.sqlite`.

### With Docker Compose

Use a running Docker engine with Linux containers and Docker Compose v2 with `--wait` support. The build uses the `node:24-bookworm` base image. For an offline build, that image must already be available locally. You don’t need Node.js on the host.

```sh
docker compose up --build -d --wait
```

When the command finishes, enter `http://127.0.0.1:4317/` in your browser’s address bar. Check the service status with `docker compose ps` and see startup errors with `docker compose logs daybook`.

Use `docker compose stop` and `docker compose start` to pause and resume. The `notebook` volume keeps your data across container rebuilds. **Deleting the volume erases the notebook.** Switching to `npm start` opens a separate database.

## Your first page

1. **Start fresh.** The first time you open an empty notebook, you’ll see six examples. Select **Clear sample tasks** to remove them. If you edited an example’s content, Daybook keeps it.
2. **Add a task.** Pick a category tab, type a title and press **Enter**. Use **All tasks** for an uncategorized task. Choose **+ Category** to create a tab.
3. **Keep links together.** Paste a URL into the title, or select the chain icon to add notes and up to 12 labeled links. Click a task title to edit it or move it to another date.
4. **Find it again.** Use the arrows or calendar to change days. **Ctrl+K** or **Cmd+K** searches across dates, including notes and links.

<p align="center">
  <img src="docs/images/task-details.png" width="380" alt="Editing a fictional film club task with a date, two labeled links for posters and a poll, and a note about choosing a design">
</p>

## Desktop and offline use

Open Daybook in Chrome or Edge and use the browser’s install action when available. You can also choose **Install Daybook** in Settings when the browser offers it. The desktop app still needs the local server for edits.

On Windows, the optional [shortcut script](tools/New-DaybookShortcut.ps1) creates a desktop shortcut that opens Daybook in its own Edge or Chrome window. With Node.js 24 available, run these commands in PowerShell from the project folder.

```powershell
node build.mjs
.\tools\New-DaybookShortcut.ps1
```

After an online visit, the browser can reopen the app and show up to 14 recently viewed days offline. The database and browser cache store task text in plain text. Clearing site data removes the browser’s cached copies.

## Integrations

Daybook accepts incoming tasks from apps and agents on the same computer. It doesn’t read your messages or connect to external accounts. In **Settings**, open **OpenAPI specification** to see the running server’s request and response schemas.

| Client | Local endpoint | Guide |
| --- | --- | --- |
| Scripts and apps | `POST /api/import` | [HTTP API and curl examples](docs/API.md) |
| AI assistants | `http://127.0.0.1:4317/mcp` | [Streamable HTTP setup and tools](docs/MCP.md) |

For safe retries, keep the same `source` and `externalId` for each task. Daybook skips a matching pair across dates and preserves your edits. See the fictional [batch feed](examples/feed.json) and [MCP request](examples/mcp.json) for working examples.

## Development and testing

The browser runs a [WebAssembly controller](notebook.wat) for day navigation, filtering, progress and task toggles. JavaScript handles the page, storage and network requests. The [build script](build.mjs) generates the WebAssembly module and app icons locally.

Run `npm test` with Node.js 24 and curl 7.82 or newer. The tests build the app and exercise WebAssembly, SQLite, REST, MCP and the documented curl examples using disposable databases. Node may print an experimental SQLite warning.

For the optional browser checks, use an existing Playwright Core installation with Chromium. If the module isn’t available on the normal Node search path, set `DAYBOOK_PLAYWRIGHT` to its directory. Run `node tests/browser.mjs` after the build.

Use fictional data for examples and screenshots. Keep real notebooks, exports and personal browser captures out of Git.
