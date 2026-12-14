# Installation

There are two ways to run Cloud Home: the **appliance install** (recommended, one signed program that updates itself) and **from source** (for developers; see also [Development](Development)).

## Appliance install in one command

On the machine that will run Cloud Home, as a user who can `sudo`:

```sh
# Linux, stable release
curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install.sh | sudo bash

# Linux, beta: the newest release, including pre-releases such as 0.4.0-rc.1
curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install.sh | sudo bash -s -- --channel beta

# Linux, one specific release
curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install.sh | sudo bash -s -- --version 0.4.0-rc.1
```

On a Mac with Apple silicon use `install-macos.sh` from the same place (the service runs as the user who ran `sudo`, as a launchd daemon):

```sh
curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install-macos.sh | sudo bash
curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install-macos.sh | sudo bash -s -- --channel beta
curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install-macos.sh | sudo bash -s -- --version 0.4.0-rc.1
```

Options (put them after `bash -s --`):

| Option | Meaning |
|--------|---------|
| `--channel stable` | The default: the newest stable release. |
| `--channel beta` | The newest release of any kind, including `-rc` pre-releases. |
| `--version X.Y.Z[-rc.N]` | Exactly that release. Cannot be combined with `--channel`. A pre-release version also sets the beta channel. |
| `--no-system` | Only lay out the files; create no user and no service (for testing, needs no root). |

The chosen channel is written to `/opt/cloud_home/.env` as `UPDATE_CHANNEL=stable` or `UPDATE_CHANNEL=beta`, so the online update keeps following it.

> **Where the script comes from.** GitHub's `releases/latest/download/` link ignores pre-releases. While only a pre-release (`0.4.0-rc.1`) exists, that link answers "not found", and `0.4.0-rc.1` itself carries no install script (the scripts are attached to the releases built after this change). Until the first release that carries them, fetch the script from the repository instead and pass `--channel beta` or `--version`:
>
> ```sh
> curl -fsSL https://raw.githubusercontent.com/cia1099/cloud_home/main/packaging/linux/install.sh | sudo bash -s -- --version 0.4.0-rc.1
> ```
>
> (macOS: `.../main/packaging/macos/install.sh`.) This works once the new script is on the `main` branch. The script downloads the program from the release you pick, not from `main`, and checks it with a key built into the script, so the source of the script does not weaken the check of the program itself. Once a stable release exists, the `releases/latest/download/` commands above work as written.

### What you need

- A small always-on computer at home: Linux (x86-64 or ARM64, systemd) or a Mac with Apple silicon. On Linux, `uname -m` must print `x86_64` or `aarch64`. The Linux packages are static musl builds with no library dependencies, so they run on Ubuntu and other distributions alike.
- An **external drive** you plug into it. Cloud Home keeps the files and the database on this drive, so you can move it to another machine together with your data. Linux accepts `vfat`, `ntfs`, `exfat`, `ext4`, `btrfs` and `xfs`; on macOS any local volume under `/Volumes`.
- Administrator rights (`sudo`), `curl`, `tar`, and [`minisign`](https://jedisct1.github.io/minisign/) (`sudo apt install curl minisign` on Debian and Ubuntu, `brew install minisign` on macOS). The installer needs `minisign` to check the download and never skips the check.

### What the installer does

It downloads the release manifest, verifies its minisign signature against a public key that is built into the script (and into the program), downloads the package for your machine, checks its SHA-256, runs the program's self test, lays out `/opt/cloud_home`, and registers a service that starts at boot and restarts on exit (a systemd unit and a `cloudhome` service user on Linux). The whole script runs from one function that is called on its last line, so a download that is cut short runs nothing. It never reads your keyboard input.

### Read it first

If you prefer to read the script before running it, download, read, then run:

```sh
curl -fsSLo install.sh https://github.com/cia1099/cloud_home/releases/latest/download/install.sh
less install.sh
sudo bash install.sh --channel beta      # the same options
```

If you cloned the repository, run `sudo bash packaging/linux/install.sh` or `sudo bash packaging/macos/install.sh`.

### After the install

1. The first run writes `/opt/cloud_home/.env` with a random `JWT_SECRET`. Open it and set what you need (see [Configuration](Configuration)); at least decide whether the box should be reachable from other devices (`SERVER_HOST=0.0.0.0`) and set an `ADMIN_PASSWORD`. Then restart the service:

   ```sh
   sudo systemctl restart cloud_home                      # Linux
   sudo launchctl kickstart -k system/com.cloudhome.server  # macOS
   ```

2. Plug in the external drive. Cloud Home detects it and creates a `cloud_home_data` folder on it. On Linux the service user must be able to write to the mount point (for exFAT, mount with `uid=` of the `cloudhome` user).

3. Open `http://<the machine's address>:8080/` in a browser and continue with [First run and account approval](First-run-and-account-approval).

After the install, set up what you want on top (Telegram approvals, Google sign-in, ffmpeg): see [Setup](Setup).

### Already installed

The installer does nothing when `/opt/cloud_home/current` already exists; it never overwrites an installation. Upgrades go through the online update, see [Updates and rollback](Updates-and-rollback). Do not unpack a release tarball by hand: the updater needs the layout the installer creates (`/opt/cloud_home/versions/<version>/` and the `current` link).

To move an existing box to the beta channel, set `UPDATE_CHANNEL=beta` in `/opt/cloud_home/.env` and restart (`sudo systemctl restart cloud_home`). The channel chosen on the administrator update page, if any, takes priority over `.env`.

**Suggested beta test for an existing user:** install the stable release, switch the box to beta as above, then let the online update bring in the pre-release. This is the same path every later user takes, and it exercises the updater and its rollback.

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

Stop and remove the service (`systemctl disable --now cloud_home` and delete `/etc/systemd/system/cloud_home.service` on Linux; `launchctl bootout system/com.cloudhome.server` and delete `/Library/LaunchDaemons/com.cloudhome.server.plist` on macOS), then delete `/opt/cloud_home`. Your files stay on the external drive in `cloud_home_data`.
