# Mori Diary

[![CI](https://github.com/firstfaca/mori-diary/actions/workflows/ci.yml/badge.svg)](https://github.com/firstfaca/mori-diary/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/firstfaca/mori-diary)](https://github.com/firstfaca/mori-diary/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

**English** | [简体中文](README.zh-CN.md)

A local-first, fully offline personal diary desktop app built for quiet writing and long-term data ownership.

No accounts, no cloud sync, no telemetry — all of your entries live in a single portable SQLite database on your machine and can be exported losslessly at any time to Markdown, plain text, or vector PDF.

![Mori Diary English Interface (Light Mode)](assets/preview-en.png)

---

## Highlights

### Writing & Reading Experience
- **Separate Browse & Edit Modes**: Past entries open in read-only Markdown preview to prevent accidental edits; double-click the body or press `Ctrl+E` to edit. New entries open directly in edit mode.
- **Crash-Safe Auto-Save**: Single-flight serial save queue triggers 2 seconds after typing stops, pauses cleanly during CJK IME composition without moving the cursor, never overwrites continued typing when a save completes, and flushes pending edits on tab switch, page hide, or window close.
- **Focus, Bilingual UI & Personalization**: One active entry per day (enforced at the database level), Focus Mode, instant **English / Simplified Chinese** UI switching (synced to PDF exports as well), Light / Dark / System theme, and customizable font family (Serif / Sans / Kai), font size, and reading width.

### Search & Reflection
- **Full-Text Search (CJK-Friendly)**: Powered by SQLite FTS5 `trigram` indexing with space-separated multi-keyword `AND` queries and highlighted snippets, alongside year, tag, favorite, and trash filters.
- **Time Navigation & Discovery**: Calendar with quick year/month picker, **"On This Day"** across past years, and a random entry stroll.
- **Writing Statistics**: Annual GitHub-style activity heatmap, current/longest writing streaks, monthly/weekly word-count trends, and a midnight-centered 24-hour writing rhythm chart.

### Data Safety & Open Ownership
- **Single-File SQLite Storage**: Configured with WAL mode, foreign keys, and `synchronous = FULL`; all batch imports and schema migrations run atomically inside transactions.
- **Revision History & Line Diff**: Keeps up to 50 recent revisions per entry with line-by-line diff preview and one-click rollback (automatically snapshots the current state before restoring).
- **Verified Daily Snapshots**: Creates integrity-checked standalone `.db` backups automatically on startup whenever data changes, rotating daily backups (last 14 daily + 1 monthly archive) while never deleting manual or pre-restore safety snapshots.
- **Open Import & Export**:
  - **TXT Directory Importer**: Recursively imports `.txt` archives with UTF-8 / GB18030 detection and SHA-256 deduplication; source files are strictly read-only.
  - **Markdown & TXT Folder Export**: Export yearly `.md` archives with YAML frontmatter or `YYYY-M` plain-text `.txt` archives.
  - **Native Vector PDF Export**: Export a single entry or generate a print-ready A4 book PDF (by year, custom date range, or full library) complete with cover statistics, year dividers, and page numbers.

---

## Screenshots

### Simplified Chinese Interface
![Mori Diary Chinese Interface (Light Mode)](assets/preview-light.png)

### Dark Mode
![Mori Diary Dark Mode](assets/preview-dark.png)

### Writing Statistics & Annual Heatmap
![Mori Diary Statistics & Heatmap](assets/preview-stats.png)

---

## Quick Start (Windows)

Go to the [Releases](https://github.com/firstfaca/mori-diary/releases) page and choose either Windows build (no Node.js required):

- **Installer (`MoriDiary-x.x.x-setup.exe`, recommended for daily desktop use)**
  - Guided Windows installer (`MoriDiary`, no spaces in paths) with custom install location, custom **Diary Data Folder** wizard step (defaults to `Documents\MoriDiary`, never hidden in `%APPDATA%`), Start Menu & Desktop shortcuts, and uninstaller.
  - Your data stays outside the install folder and is **never deleted during upgrades or uninstalls**; you can also open or safely migrate the data folder anytime in **Preferences & Storage**.
  - Built-in **auto & manual update checks** against GitHub Releases with SHA-256 verification (toggleable anytime in Settings).
- **Portable (`MoriDiary-x.x.x-portable.exe`)**
  - Place it in any folder (or USB drive) and double-click to launch directly.
  - Your data is stored right alongside the executable:

```text
your-diary-folder/
├─ MoriDiary.exe
├─ data/
│  ├─ mori.db              # Primary SQLite database
│  └─ desktop-prefs.json   # Theme and window preferences
└─ backups/
   └─ mori-<time>-<reason>.db  # Integrity-verified standalone snapshots
```

> **Notes**
> - Set the `MORI_DATA_DIR` environment variable to override the default storage root in either edition.
> - Because these open-source builds do not include a commercial code-signing certificate, Windows SmartScreen may show a warning on first launch. Click **More info → Run anyway**, or build directly from source below.

---

## Development & Building from Source

### Prerequisites
- Node.js `>= 20` (Node.js 22 LTS recommended)
- npm `>= 10`

### Install & Run Locally

```bash
npm install
npm run dev
```

In development mode:
- Frontend UI: `http://127.0.0.1:4173` (opens automatically unless `MORI_NO_OPEN=1`)
- Local SQLite API: `http://127.0.0.1:4174` (loopback only)

### Test & Production Build

```bash
npm run typecheck   # Type-check app, node, and server configs
npm test            # Vitest unit, SQLite, and HTTP integration tests
npm run build       # Build frontend (dist/) and server (server-dist/)
npm start           # Serve production build at http://127.0.0.1:4173
```

### Package Windows Installer & Portable Executable

```bash
npm run package:windows
```

This runs typecheck and production build, stages the Electron runtime dependencies (`better-sqlite3` native module) in an isolated temporary directory, and produces:
- Windows NSIS installer: `release/MoriDiary-<version>-setup.exe`
- Windows portable build: `release/MoriDiary-<version>-portable.exe` (also copied to root `MoriDiary.exe`)

You can also pass `--installer-only` or `--portable-only` (`npm run package:windows -- --portable-only`) to build a single target.

> **Optional Environment Variables**
> - Automatically remove `release/` after copying `MoriDiary.exe` (PowerShell):
>   ```powershell
>   $env:MORI_CLEAN_RELEASE="1"; npm run package:windows
>   ```
> - Use a custom Electron mirror if needed (PowerShell):
>   ```powershell
>   $env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
>   $env:ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/"
>   npm run package:windows
>   ```

---

## Architecture

```text
React 19 + TypeScript (Vite)
        │  Same-origin HTTP / JSON (127.0.0.1 + session token)
        ▼
Local Node.js Service (server/http.ts)
        │
        ▼
better-sqlite3 (SQLite WAL + FTS5 trigram)
        │
Electron Desktop Shell (server/desktop.ts · Native dialogs & printToPDF)
```

### Project Layout

```text
src/
├─ app/           Main application state & integration tests
├─ components/    Sidebar, calendar, virtualized entry list, editor, stats, revision diff, dialogs
├─ data/          HTTP repository client
├─ domain/        Zod schemas, domain models & diary text parsing
├─ hooks/         Serial auto-save, keyboard shortcuts, theme & midnight refresh hooks
└─ lib/           Date helpers, line diff, safe offline Markdown renderer & TXT parser

server/
├─ database.ts         SQLite schema migrations, transactions, FTS5 search, revisions & backup rotation
├─ databaseManager.ts  Database switching & atomic snapshot restore with pre-restore safety backup
├─ exporter.ts         Markdown / TXT directory export & A4 vector PDF HTML renderer
├─ http.ts             Loopback HTTP API, origin/host/token guards & static asset serving
└─ desktop.ts          Electron main process, close-flush handshake & native printToPDF

scripts/          Local dev runner & Windows portable packaging scripts
```

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl + N` | Create or open today's entry |
| `Ctrl + S` | Save current entry immediately |
| `Ctrl + F` | Focus search input |
| `Ctrl + E` | Toggle Browse / Edit mode |
| `Ctrl + \` | Toggle Focus Mode |
| `Ctrl + Shift + T` | Insert or update trailing `[HH:mm:ss]` timestamp |
| `Alt + ↑ / ↓` | Navigate to previous / next entry |
| `Esc` | Close active modal or exit Focus Mode |

---

## Privacy & Security Boundaries

- **Local-First & Zero Telemetry**: Your diary entries never leave your machine and the app contains no analytics or trackers. Optional update checks (toggleable in Settings) only fetch the public GitHub Releases manifest (`release-manifest.json`) to compare version numbers and SHA-256 checksums.
- **Local Loopback Isolation**: The local HTTP server binds strictly to `127.0.0.1`, validates `Host` (mitigating DNS rebinding) and exact-port `Origin` headers; the Electron desktop build additionally enforces a high-entropy `X-Mori-Token` session token and blocks external navigation.
- **Plaintext Storage Disclosure**: For long-term durability and zero vendor lock-in, `mori.db` is stored as a standard unencrypted SQLite database. Anyone with OS user-level or raw disk access can read the file; if you need encryption at rest, store your diary directory inside an OS-encrypted volume (e.g., BitLocker, FileVault, or VeraCrypt).

---

## License

Released under the [MIT License](LICENSE).
