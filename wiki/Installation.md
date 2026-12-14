# Installation

There are two ways to run Cloud Home: the **appliance install** (recommended, one signed program that updates itself) and **from source** (for developers; see also [Development](Development)).

## What you need

- A small always-on computer at home: Linux (x86-64 or ARM64, systemd) or a Mac with Apple silicon.
- An **external drive** you plug into it. Cloud Home keeps the files and the database on this drive, so you can move it to another machine together with your data. Linux accepts `vfat`, `ntfs`, `exfat`, `ext4`, `btrfs` and `xfs`; on macOS any local volume under `/Volumes`.
- Administrator rights (`sudo`) for the install, and `curl` plus [`minisign`](https://jedisct1.github.io/minisign/) (`apt install minisign` on Debian and Ubuntu, `brew install minisign` on macOS). The installer needs `minisign` to check the download and never skips the check.

## Appliance install

The installer is a script in this repository. It downloads the release manifest, verifies its minisign signature against a public key that is built into the script (and into the program), downloads the package for your machine, checks its SHA-256, runs the program's self test, lays out `/opt/cloud_home`, and registers a service that starts at boot and restarts on exit.

1. Get the script for your system, read it, then run it:

   ```sh
   # Linux (creates a "cloudhome" service user and a systemd service)
   curl -fsSLO https://raw.githubusercontent.com/cia1099/cloud_home/main/packaging/linux/install.sh
   sudo bash install.sh

   # macOS (the service runs as the user who ran sudo, as a launchd daemon)
   curl -fsSLO https://raw.githubusercontent.com/cia1099/cloud_home/main/packaging/macos/install.sh
   sudo bash install.sh
   ```

   If you cloned the repository, run `sudo bash packaging/linux/install.sh` or `sudo bash packaging/macos/install.sh` instead.

2. The first run writes `/opt/cloud_home/.env` with a random `JWT_SECRET`. Open it and set what you need (see [Configuration](Configuration)); at least decide whether the box should be reachable from other devices (`SERVER_HOST=0.0.0.0`) and set an `ADMIN_PASSWORD`. Then restart the service:

   ```sh
   sudo systemctl restart cloud_home                      # Linux
   sudo launchctl kickstart -k system/com.cloudhome.server  # macOS
   ```

3. Plug in the external drive. Cloud Home detects it and creates a `cloud_home_data` folder on it. On Linux the service user must be able to write to the mount point (for exFAT, mount with `uid=` of the `cloudhome` user).

4. Open `http://<the machine's address>:8080/` in a browser and continue with [First run and account approval](First-run-and-account-approval).

The installer does nothing when `/opt/cloud_home/current` already exists. Upgrades go through [Updates and rollback](Updates-and-rollback).

> **Pre-release note.** The installer downloads `releases/latest`. GitHub's "latest" link ignores pre-releases, so until a stable release exists the download can fail with a "not found" error. In that case build from source below, or pick a pre-release package from the [Releases](https://github.com/cia1099/cloud_home/releases) page.

After the install, set up what you want on top (Telegram approvals, Google sign-in, ffmpeg): see [Setup](Setup).

## Reaching it from other devices and from outside

- By default the program listens on `127.0.0.1` only. Set `SERVER_HOST=0.0.0.0` to serve your home network.
- The browser only keeps the login cookie with the `Secure` flag when `PUBLIC_BASE_URL` starts with `https`. For access outside your home, put a reverse proxy with HTTPS in front (Caddy and nginx both work), set `PUBLIC_BASE_URL` to the public address and `TRUST_PROXY_HEADERS=true`. Setting up the network and the certificate is your part; Cloud Home does not do it for you.
- The administrator endpoints only answer callers on the loopback or a private network address, even with the right password. Behind a reverse proxy this check sees the proxy, which is why `TRUST_PROXY_HEADERS` matters.

## From source

For trying it out or developing. You need Rust (recent stable; the project uses edition 2024) and [bun](https://bun.sh).

```sh
git clone https://github.com/cia1099/cloud_home.git
cd cloud_home
cp .env.example .env            # then set JWT_SECRET, for example from: openssl rand -base64 64
(cd ui && bun install --frozen-lockfile && bun run build)
cargo build --release           # the release build embeds ui/dist
./target/release/cloud_home
```

The release build refuses to compile when `ui/dist/index.html` is missing or its version differs from `Cargo.toml`. Without an external drive the program falls back to the folder in `DEV_DRIVE_PATH`, then to `./dev_drive`. A copy that is not run from an install folder never updates itself.

## Uninstalling

One command removes the service, `/opt/cloud_home`, and on Linux the `fstab` line, mount point and `cloudhome` user, and keeps your files on the drive:

```sh
curl -fsSL https://raw.githubusercontent.com/cia1099/cloud_home/main/packaging/linux/install.sh | sudo bash -s -- --uninstall
```

(`sudo bash install.sh --uninstall` if you already have the script; on macOS use the macOS script.) Add `--purge-data` to delete `cloud_home_data` as well. That asks for confirmation and cannot be undone. Reinstalling on the same drive, moving the drive to another box and the manual steps are in [Setup: Install on a device](Setup-Install-on-a-device#uninstall).
