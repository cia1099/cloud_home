/**
 * The wiki page "Installation" is the install guide (guides/install.ts) plus the parts that only a wiki reader needs.
 * These are those parts, in Markdown; markdown.ts puts them around the generated sections.
 */
export const INSTALLATION_INTRO = `There are two ways to run Cloud Home: the **appliance install** (recommended, one signed program that updates itself) and **from source** (for developers, see [Development](Development)). This page is the appliance install, from a bare Ubuntu box to a working Cloud Home. The same steps are on the report site under Setup, in English and 简体中文.`;

export const INSTALLER_NOTES = `## What the installer does

It downloads the release manifest, verifies its minisign signature against a public key that is built into the script (and into the program), downloads the package for your machine, checks its SHA-256, runs the program's self test, lays out \`/opt/cloud_home\`, and registers a service that starts at boot and restarts on exit (a systemd unit and a \`cloudhome\` service user on Linux; a launchd daemon on macOS). The whole script runs from one function that is called on its last line, so a download that is cut short runs nothing. It does not read the piped download as input; its optional questions are read from the terminal.

If you cloned the repository, run \`sudo bash packaging/linux/install.sh\` or \`sudo bash packaging/macos/install.sh\` instead of downloading.`;

export const REACH = `## Reaching it from other devices and from outside

- A normal install writes \`SERVER_HOST=0.0.0.0\`, so the box serves your home network. Only an install with \`--local-only\` (or an \`.env\` that existed before the installer ran) listens on \`127.0.0.1\`, the box itself; set \`SERVER_HOST=0.0.0.0\` (see "Settings you will likely change") to open it. The program's own default, for a build from source, is \`127.0.0.1\`.
- For access outside your home, put a reverse proxy with HTTPS in front (nginx and Caddy both work), set \`PUBLIC_BASE_URL\` to the public address (for example \`https://<your-domain>\`) and \`TRUST_PROXY_HEADERS=true\`. A complete nginx example, the administrator page, the \`Secure\` login cookie and the "new account stuck in pending" fix are in [Behind a reverse proxy (nginx)](#behind-a-reverse-proxy-nginx) above.
- The administrator endpoints only answer callers on the loopback or a private network address, even with the right password. Behind a reverse proxy this check sees the proxy unless \`TRUST_PROXY_HEADERS\` is on. A member who opens the Administration page from outside is refused and is shown the box's home address with a QR code to open at home.`;

export const AFTER = `## After the install

Set up what you want on top (Telegram approvals, Google sign-in, ffmpeg): see [Setup](Setup).`;

export const FROM_SOURCE = `## From source

For trying it out or developing. You need Rust (recent stable; the project uses edition 2024) and [bun](https://bun.sh).

\`\`\`sh
git clone https://github.com/cia1099/cloud_home.git
cd cloud_home
cp .env.example .env            # then set JWT_SECRET, for example from: openssl rand -base64 64
(cd ui && bun install --frozen-lockfile && bun run build)
cargo build --release           # the release build embeds ui/dist
./target/release/cloud_home
\`\`\`

The release build refuses to compile when \`ui/dist/index.html\` is missing or its version differs from \`Cargo.toml\`. A copy that is not run from an install folder is a development run: without an external drive it falls back to the folder in \`DEV_DRIVE_PATH\`, then to \`./dev_drive\`, and it never updates itself. (An installed appliance never falls back; it waits for its drive.)`;