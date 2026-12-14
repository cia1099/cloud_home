<!-- Generated from manager-site/src/build/setup/ by `bun run build:wiki`. Edit the source, not this file. -->

# Install on a device

*Works today.*

Installing Cloud Home on the small computer at home takes one command. Copy it, run it in a terminal on that computer, and the installer checks the download, sets everything up and starts the service.

## Install with one command

On Linux, run one of these in a terminal on the box. The first installs the stable release.

**Linux, stable**

```sh
curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install.sh | sudo bash
```

**Linux, beta (pre-release builds)**

```sh
curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install.sh | sudo bash -s -- --channel beta
```

**Linux, one specific version**

```sh
curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install.sh | sudo bash -s -- --version 0.4.0-rc.1
```

On a Mac, use `install-macos.sh` from the same release.

**macOS, stable**

```sh
curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install-macos.sh | sudo bash
```

**macOS, beta**

```sh
curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install-macos.sh | sudo bash -s -- --channel beta
```

**macOS, one specific version**

```sh
curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install-macos.sh | sudo bash -s -- --version 0.4.0-rc.1
```

Until the first release that carries the scripts exists, the links above answer "not found" (GitHub’s `latest` link skips pre-releases, and 0.4.0-rc.1 has no script attached). In that window fetch the script from the repository instead: replace the URL with `https://raw.githubusercontent.com/cia1099/cloud_home/main/packaging/linux/install.sh` (macOS: `.../packaging/macos/install.sh`) and keep the options. This works once the new script is on `main`. The program is still checked with the key built into the script.

- `--channel stable|beta` picks the release channel (stable is the default).
- `--version X.Y.Z` or `--version X.Y.Z-rc.N` installs exactly that version.
- `--no-system` is for automated tests only. Do not use it on a real box.

## What you need

- A small always-on computer at home: Linux with systemd, or a Mac with Apple silicon. Run `uname -m`: `x86_64` and `aarch64` are both supported.
- Linux builds are static (musl), so they run on Ubuntu and on other distributions alike.
- `curl` and [`minisign`](https://jedisct1.github.io/minisign/), which the installer uses to check the download (`apt install minisign` on Debian and Ubuntu, `brew install minisign` on macOS). The check is never skipped.
- Administrator rights (`sudo`) for the install.
- An external drive you plug into it. Your files and the database live on the drive.
- A stable way to reach the box from your other devices: reserve a fixed address for it in your router (or use its `.local` name). An address handed out automatically can change, and then bookmarks and Google or map key restrictions that name it stop working.

## Prefer to read the script first?

Piping a download into `sudo bash` runs it unseen. If you would rather read it, download it, read it, then run it.

```sh
curl -fsSLO https://github.com/cia1099/cloud_home/releases/latest/download/install.sh
less install.sh
sudo bash install.sh
```

Options go after the script name, for example `sudo bash install.sh --channel beta`.

## Already installed?

The installer does not overwrite an existing install. To get a newer version, use the online update in the app (see [Updates and rollback](Updates-and-rollback)), not a second install.

Do not unpack the release tarball by hand. The updater needs the `/opt/cloud_home/current` layout that only the installer creates.

### 1. Switch an existing box to beta

Set the channel in the box’s settings file, then restart the service. Later updates follow the beta channel.

```sh
# in /opt/cloud_home/.env
UPDATE_CHANNEL=beta

sudo systemctl restart cloud_home
```

### 2. Recommended beta test path

If you already use Cloud Home: install the stable release, switch it to beta as above, and let the online update bring in the beta build. That is the same path your family’s box will take, so it tests the update as well.

## After the install

### 1. Create the first account

[First run and account approval](First-run-and-account-approval) shows how to create the first account and let family members in.

### 2. Come back for each integration

Set up [Telegram](Setup-Telegram) first so you can approve new accounts from your phone, then [Firebase](Setup-Firebase) for Google sign-in. Every one of them ends with [Settings files and how to load them](Setup-Env-files).

The full install page, including building from source: [Installation](Installation).

## Check it works

Open `http://<box-address>:8080/` in a browser. The sign-in page appears. From another device on the home network this works once `SERVER_HOST=0.0.0.0` is set in `/opt/cloud_home/.env` (the default `127.0.0.1` serves only the computer itself); restart the service after changing it.

```sh
sudo systemctl status cloud_home
```

## If it fails

**It says minisign is missing**

Install it (`apt install minisign` or `brew install minisign`) and run the command again. The installer will not continue without the signature check.

**It says the signature check failed**

Do not go on. The download is incomplete or has been changed on the way. Run the command again on a different network; if it fails again, ask for help and do not install by hand.

**It says Cloud Home is already installed**

This is on purpose: the installer never overwrites an install. Use the online update, or the beta switch above.

**Anything else**

The wiki’s [Installation](Installation) page covers the drive not mounted and the box reachable only from itself.

Back to [Setup](Setup).
