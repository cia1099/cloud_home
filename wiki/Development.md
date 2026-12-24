# Development

How to set up a development environment from scratch, run the backend and the web app, and run every test. Nothing here needs an external drive.

## What you need

| Tool | Version | Used for |
|---|---|---|
| Rust (via [rustup](https://rustup.rs)) | a recent stable release; the crate uses edition 2024 | the backend |
| [bun](https://bun.sh) | 1.x, current | the web app (`ui/`), the browser tests (`e2e/ui/`) |
| git | any | |

Only for the end-to-end scripts: `minisign`, `python3`, `curl`, `sqlite3`, `jq`, `rsync` (`scripts/e2e_update.sh` and `scripts/e2e_install.sh` check for what they need and name what is missing). A C toolchain may be needed for some crates (Xcode command line tools on macOS, `build-essential` on Debian and Ubuntu).

## Get the code

```sh
git clone https://github.com/cia1099/cloud_home.git
cd cloud_home
```

Where things are:

| Path | What |
|---|---|
| `src/` | Rust backend (axum, SQLite through sqlx): `handlers/` HTTP, `services/` logic, `update/` over-the-air updates, `chat/` Telegram approvals |
| `migrations/` | database migrations, append-only |
| `tests/` | Rust HTTP integration tests |
| `ui/` | web app: Vite, React, TypeScript, three languages (`ui/src/i18n/messages/`) |
| `e2e/ui/` | browser end-to-end tests (real binary and real Chromium) |
| `scripts/` | end-to-end scripts, release helpers |
| `packaging/` | the Linux and macOS installers |
| `spec/` | backend, update and chat designs |
| `wiki/` | the source of the hand-written pages only; the Setup and Installation pages are generated: edit them in `manager-site/src/build/setup/` and run `bun run build:wiki` in `manager-site/` |
| `design/` | design specs and mockups |

## Configure

```sh
cp .env.example .env
```

Edit `.env` and set `JWT_SECRET` to any long random string (`openssl rand -base64 64`). For a development box also set:

```
DEV_DRIVE_PATH=/tmp/cloud_home_drive    # a throwaway folder that plays the external drive
ADMIN_PASSWORD=dev-admin-password       # only if you work on the Administration page
```

Every key is described in [Configuration](Configuration). `.env` is git-ignored; never commit it.

## Run the backend

```sh
cargo run
```

It listens on `http://127.0.0.1:8080`. The API is under `/api/v1`, and interactive API documentation is at `/docs`. A debug build serves the web app from the `ui/dist` folder on disk if it exists (without it, the API still works).

## Run the web app with live reload

In a second terminal:

```sh
cd ui
bun install --frozen-lockfile
bun run dev
```

Open the address Vite prints (usually `http://localhost:5173`). The dev server proxies `/api` to the backend, so the browser sees one origin and cookies and live updates behave as in production. If the backend runs on another port, start Vite with `CLOUD_HOME_API=http://127.0.0.1:<port>`.

To use the built app from the backend instead: `bun run build` in `ui/`, then open `http://127.0.0.1:8080/`.

## Run the tests

Backend:

```sh
cargo fmt
cargo clippy --all-targets      # no warnings, in particular no dead_code or unused
cargo test
```

`cargo test --test setup_guides_http` sends every `curl` command in `wiki/*.md` to the real binary, so a changed route, method or request body that the guides do not follow fails the test.

Web app, from `ui/`:

```sh
bun run lint
bun run test
bun run build                   # type-check plus bundle
```

A test fails when a message key exists in one language but not in the other two, so add every user-facing string to all three catalogs. Use the terms in `design/glossary.md` (Traditional Chinese uses Taiwan wording, not converted Simplified).

Browser end-to-end tests drive the real binary with a real Chromium. Install the browser once, then run:

```sh
(cd e2e/ui && bun install && bunx playwright-core install chromium)
scripts/e2e_ui.sh               # add --media to also write screenshots and recordings
```

Other end-to-end scripts: `scripts/e2e_install.sh` (the installers against a local signed mirror) and `scripts/e2e_update.sh` (the update, rollback and tamper scenarios; several release builds, takes minutes). `scripts/readme_shots.sh` retakes the README screenshots.

## Before you send a change

See [CONTRIBUTING.md](https://github.com/cia1099/cloud_home/blob/main/CONTRIBUTING.md): keep only code that is in use, change things in place instead of adding old and new versions side by side, and make sure lint and tests pass. Changing an endpoint means updating its callers in `ui/`, `spec/backend.md`, the OpenAPI annotations and `CHANGELOG.md` in the same change.
