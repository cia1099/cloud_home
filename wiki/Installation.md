<!-- Generated from manager-site/src/build/setup/ by `bun run build:wiki`. Edit the source, not this file. -->

# Installation

There are two ways to run Cloud Home: the **appliance install** (recommended, one signed program that updates itself) and **from source** (for developers, see [Development](Development)). This page is the appliance install, from a bare Ubuntu box to a working Cloud Home. The same steps are on the report site under Setup, in English and 简体中文.

## On this page

- [What you need](#what-you-need) and [the one-line install](#install-with-one-command)
- [Prepare the external drive](#prepare-the-external-drive): the guided setup or the manual way
- [Settings you will likely change](#settings-you-will-likely-change) and [your first sign-in](#first-sign-in)
- [Behind a reverse proxy (nginx)](#behind-a-reverse-proxy-nginx): reach the box from outside, and the admin page
- [Check it works](#check-it-works), with the output you should see
- [Troubleshooting](#troubleshooting): find your problem by the line in the log
- [Moving data off the system disk](#moving-data-off-the-system-disk) and [macOS](#macos-and-external-drives)
- [Uninstall](#uninstall): keep or delete your data, move the drive, or do it by hand

## What you need

- A small always-on computer at home: Linux with systemd (Ubuntu and other distributions), or a Mac with Apple silicon. The Linux builds are static (musl), so they have no library requirements.
- Administrator rights (`sudo`, from your normal user account, never from a root shell) and an external drive to plug into it. Your files and the database live on the drive.
- A stable way to reach the box from your other devices: reserve a fixed address for it in your router (or use its `.local` name). An address handed out automatically can change, and then bookmarks and Google or map key restrictions that name it stop working.

Check the processor type. Both `x86_64` and `aarch64` are supported.

```sh
uname -m
```

Install `curl` and [`minisign`](https://jedisct1.github.io/minisign/) on Ubuntu or Debian. The installer uses minisign to check the download and never skips the check.

```sh
sudo apt update && sudo apt install -y curl minisign
```

On a Mac, install minisign with Homebrew (the Mac installer needs `minisign`; `curl` is already there).

```sh
brew install minisign
```

If apt cannot find `minisign`, enable the universe component first and install again.

```sh
sudo add-apt-repository -y universe && sudo apt update && sudo apt install -y curl minisign
```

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
curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install.sh | sudo bash -s -- --version 0.4.0-rc.4
```

On Linux, on a fresh install with a terminal, the installer then asks three questions. The first and the third default to no, the second (home network access) to yes: press Enter to accept the default. You can change any answer later by hand.

- Set the administrator password (`ADMIN_PASSWORD`)? It is typed twice, not shown on screen and written only to `.env`.
- Allow other devices on your home network (`SERVER_HOST=0.0.0.0`)? Default yes. This is plain HTTP and only meant for the home network. It is written only into the `.env` the installer creates: an existing `.env` is never changed. When it says yes on a Debian or Ubuntu box without `avahi-daemon`, the installer also asks to install it with `apt`, so that `http://<hostname>.local:<port>` works. At the end it prints that address and the fallback `http://<lan-ip>:<port>`.
- Set up the external drive now? This downloads the drive setup script, checks its signature and runs it: see [Prepare the external drive](#prepare-the-external-drive).

On a Mac, use `install-macos.sh` from the same release. Run it with `sudo` from your normal user account, not from a root shell: the service runs as the user who ran the installer. It asks nothing: it opens home network access (`SERVER_HOST=0.0.0.0`) unless you add `--local-only`, and prints the address at the end.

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
curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install-macos.sh | sudo bash -s -- --version 0.4.0-rc.4
```

- `--channel stable|beta` picks the release channel (stable is the default).
- `--version X.Y.Z` or `--version X.Y.Z-rc.N` installs exactly that version.
- Linux only: `--no-prompt` skips the three questions (for scripted installs). Without a terminal they are skipped anyway. In that case a new `.env` still gets `SERVER_HOST=0.0.0.0` and the installer says so, and on Debian or Ubuntu it installs `avahi-daemon` after saying what that does.
- `--local-only` keeps a new install listening on the box itself only (`SERVER_HOST=127.0.0.1`): no home network access (on Linux also no `avahi-daemon`).
- `--no-system` is for automated tests only. Do not use it on a real box.

## Prefer to read the script first?

Piping a download into `sudo bash` runs it unseen. If you would rather read it, download it, read it, then run it.

```sh
curl -fsSLO https://github.com/cia1099/cloud_home/releases/latest/download/install.sh
```

```sh
less install.sh
```

```sh
sudo bash install.sh
```

Options go after the script name, for example `sudo bash install.sh --channel beta`.

## Prepare the external drive

Cloud Home keeps its database and every file on the external drive, and the service runs as its own user, `cloudhome`. The drive must therefore be mounted somewhere that user can read and write. Until it is, Cloud Home waits (the web page loads and reports that the drive is not connected, and the API answers `503 DRIVE_UNAVAILABLE`) instead of storing anything on the system disk.

Why the desktop’s own mount does not work: when you plug a drive into a computer with a desktop, it is mounted under `/media/<user>/<label>`, and `/media/<user>` can only be entered by that user. `cloudhome` cannot see inside, and the log says "Permission denied". The fix below mounts the drive at `/media/cloud_home` instead, by its UUID, at every boot.

Nothing here formats a drive or changes the data on it. The drive needs a filesystem already: `exfat`, `ntfs`, `vfat` (FAT32), `ext4`, `xfs` or `btrfs`.

### 1. Guided setup (recommended)

One command. If you said yes to the drive question during the install, it has already run.

```sh
curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/setup-drive.sh | sudo bash
```

It lists the partitions of your external (USB or removable) drives that hold a filesystem, and skips any disk that carries a system folder. You pick a number, it shows exactly what it is going to do (the drive, the mount point, the line for `/etc/fstab`), and you confirm with `y`. Then it:

- unmounts the desktop’s automount if there is one;
- backs up `/etc/fstab`, adds one line for the drive (marked `# cloud_home` at the end) and checks it with `findmnt --verify`;
- mounts it at `/media/cloud_home` and checks that the `cloudhome` user can create and delete a file there;
- adds a systemd setting so the service never starts before the drive is mounted, then restarts Cloud Home.

It never formats a drive, never creates a filesystem and never writes a partition table. If any step fails it restores the `/etc/fstab` backup and says what went wrong. It is safe to run again: it only replaces its own line (the one ending in `# cloud_home`) and touches no other line. Run it again whenever you change the drive.

To skip the questions (for a script), name the partition and add `--yes`. `--mount-point DIR` changes where it is mounted (never under a user’s folder or `/media/<user>/`).

```sh
curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/setup-drive.sh | sudo bash -s -- --drive /dev/sdb2 --yes
```

NTFS is mounted with the kernel’s `ntfs3` driver, which needs Linux 5.15 or newer (`uname -r`). exFAT, NTFS and FAT32 have no Unix owners, so the script writes the numeric user and group id of `cloudhome` into the mount options; ext4, xfs and btrfs get their mount point owned by `cloudhome` instead.

### 2. Manual alternative: find the partition and its UUID

Prefer to do it by hand, or the guided setup stopped? The steps below do the same thing. You only paste commands; no editor is involved. Use one terminal window for all of them, because step 1 sets two variables the later commands use.

List the disks and find your drive (look at the size and the label). The partition is the line with a filesystem, for example `sdb2`.

```sh
lsblk -f
```

Put your partition in `DEV` (change `sdb2` to yours), then read its UUID and filesystem type. `sudo blkid` shows the same information for every partition.

```sh
DEV=/dev/sdb2
```

```sh
DRIVE_UUID=$(sudo blkid -s UUID -o value "$DEV"); echo "$DRIVE_UUID"; sudo blkid -s TYPE -o value "$DEV"
```

The first printed line is the UUID, the second is the type (`exfat`, `ntfs`, `vfat`, `ext4`, `xfs` or `btrfs`). If the UUID line is empty, the partition has no filesystem; this guide does not format drives, so format it on another computer first.

### 3. Manual: make the mount point and unmount the desktop’s mount

```sh
sudo mkdir -p /media/cloud_home
```

If the desktop has mounted the drive, unmount it. "not mounted" is fine, it means there is nothing to do.

```sh
sudo umount "$DEV"
```

### 4. Manual: add the line to /etc/fstab

Back it up first. If anything goes wrong later, `sudo cp /etc/fstab.bak /etc/fstab` puts it back.

```sh
sudo cp -p /etc/fstab /etc/fstab.bak
```

Now run the one command for your filesystem. Each command appends one line to `/etc/fstab` (`tee -a` adds to the end of the file) and takes the user and group id of `cloudhome` for you. The line ends in `# cloud_home`, so the guided setup can later recognise and replace it.

**exFAT**

```sh
echo "UUID=$DRIVE_UUID /media/cloud_home exfat uid=$(id -u cloudhome),gid=$(id -g cloudhome),umask=027,nofail,x-systemd.device-timeout=10s 0 0 # cloud_home" | sudo tee -a /etc/fstab
```

**NTFS (kernel ntfs3 driver, Linux 5.15 or newer)**

```sh
echo "UUID=$DRIVE_UUID /media/cloud_home ntfs3 uid=$(id -u cloudhome),gid=$(id -g cloudhome),umask=027,nofail,x-systemd.device-timeout=10s 0 0 # cloud_home" | sudo tee -a /etc/fstab
```

**FAT32**

```sh
echo "UUID=$DRIVE_UUID /media/cloud_home vfat uid=$(id -u cloudhome),gid=$(id -g cloudhome),umask=027,nofail,x-systemd.device-timeout=10s 0 0 # cloud_home" | sudo tee -a /etc/fstab
```

**ext4 (for xfs or btrfs, write xfs or btrfs instead of ext4)**

```sh
echo "UUID=$DRIVE_UUID /media/cloud_home ext4 defaults,nofail,x-systemd.device-timeout=10s 0 0 # cloud_home" | sudo tee -a /etc/fstab
```

The text of a fstab line is the content of a file, not a command. Never type a line that starts with `UUID=` into the shell on its own: the shell answers "UUID=...: command not found" and nothing is saved. The commands above do the saving for you.

### 5. Manual: check and mount

Check the file. It prints nothing alarming about the new line (messages about other lines were there before you started). Then tell systemd the file changed and mount the drive.

```sh
sudo findmnt --verify
```

```sh
sudo systemctl daemon-reload
```

```sh
sudo mount /media/cloud_home
```

ext4, xfs and btrfs keep Unix owners, so give the mount point to the service user. (exFAT, NTFS and FAT32 already got it from the mount options; the command is harmless there but not needed.)

```sh
sudo chown cloudhome:cloudhome /media/cloud_home
```

Prove that the service user can write there. It prints `writable`.

```sh
sudo -u cloudhome touch /media/cloud_home/.write_test && sudo -u cloudhome rm /media/cloud_home/.write_test && echo writable
```

### 6. Manual: make the service wait for the drive, then restart it

This systemd setting stops Cloud Home from starting before the drive is mounted. It is a small file in a folder next to the service.

```sh
sudo mkdir -p /etc/systemd/system/cloud_home.service.d
```

```sh
printf '[Unit]\nRequiresMountsFor=/media/cloud_home\n' | sudo tee /etc/systemd/system/cloud_home.service.d/drive.conf
```

```sh
sudo systemctl daemon-reload
```

```sh
sudo systemctl restart cloud_home
```

## Settings you will likely change

Cloud Home reads `/opt/cloud_home/.env`. Only the service user and root can read it, because it holds secrets, so do not print the whole file. These commands each replace one setting (they delete the old line and add the new one) and need no editor. See [Configuration](Configuration) for every setting.

Let other devices on your network open Cloud Home. A normal install already does this (`SERVER_HOST=0.0.0.0`); only an install with `--local-only`, or an `.env` that existed before the installer ran, serves just the box itself (`127.0.0.1`). The port is `8080` unless you set `SERVER_PORT`.

```sh
sudo sed -i '/^SERVER_HOST=/d' /opt/cloud_home/.env && echo 'SERVER_HOST=0.0.0.0' | sudo tee -a /opt/cloud_home/.env >/dev/null
```

Set the administrator password (at least 8 characters, no single quote or backslash). You type it without it being shown, and it is not kept in your shell history.

```sh
read -rsp 'Admin password: ' ADMINPW; echo; sudo sed -i '/^ADMIN_PASSWORD=/d' /opt/cloud_home/.env; printf "ADMIN_PASSWORD='%s'\n" "$ADMINPW" | sudo tee -a /opt/cloud_home/.env >/dev/null; unset ADMINPW
```

Choose the update channel: `stable`, or `beta` to receive pre-release builds (`-rc.N`) before they become stable.

**Beta**

```sh
sudo sed -i '/^UPDATE_CHANNEL=/d' /opt/cloud_home/.env && echo 'UPDATE_CHANNEL=beta' | sudo tee -a /opt/cloud_home/.env >/dev/null
```

**Stable**

```sh
sudo sed -i '/^UPDATE_CHANNEL=/d' /opt/cloud_home/.env && echo 'UPDATE_CHANNEL=stable' | sudo tee -a /opt/cloud_home/.env >/dev/null
```

Settings are read at start, so restart the service after you change any of them. To look at the three values above without showing secrets:

```sh
sudo systemctl restart cloud_home
```

```sh
sudo grep -E '^(SERVER_HOST|SERVER_PORT|UPDATE_CHANNEL)=' /opt/cloud_home/.env
```

## First sign-in

At the end of the install the box prints its addresses. From a device on the same home network open `http://<hostname>.local:<port>/` (for example `http://homebox.local:8080/`), or the fallback `http://<lan-ip>:<port>/`. On the box itself `http://127.0.0.1:<port>/` always works. The port is `8080` unless you set `SERVER_PORT`. This is plain HTTP and works on the home network only; from outside your home use the HTTPS address, see [Behind a reverse proxy](#behind-a-reverse-proxy-nginx). Administering the box needs `ADMIN_PASSWORD` and a device on the home network, not the public address: that covers the Administration page, the update settings (mode, window, channel) and *Install anyway*. Checking for an update and installing a found one work for every approved member from any address. A member who opens Administration from outside is refused and sees the box’s home address with a QR code to open at home.

If the `.local` name does not open, ask the box for its name and address again (on a Mac the installer also printed the address at the end; `en0` is usually Wi-Fi, try `en1` if it prints nothing):

**Linux**

```sh
hostname -I
```

**macOS**

```sh
ipconfig getifaddr en0
```

**Either**

```sh
hostname
```

Register yourself first, from a device at home. A box that has no account yet opens on **Create the first account** (needs version 0.7.0 or newer; in 0.6.0 choose **Create account** on the sign-in page). A new install starts open: the first account is active as soon as it registers, and from then on the box switches itself to approval, so every later account waits for your approval. You can change this any time with the New Accounts switch on the Administration page, as described in [Registration mode](#2-registration-mode). [First run and account approval](First-run-and-account-approval) has the details and how to let family members in.

Signing in works over plain `http://` on the home network: the sign-in cookie is marked `Secure` only when the request itself arrives over HTTPS, see [the Secure cookie](#3-the-secure-cookie).

If the page says that the drive is not connected instead of showing the sign-in page, Cloud Home is waiting for the drive: see [Troubleshooting](#troubleshooting).

## Behind a reverse proxy (nginx)

Only needed to reach the box from outside your home, or over HTTPS. Setting up the network, the certificate and the proxy is your part. The box needs three things from the proxy: the real address of each visitor, uploads that are not size-limited, and a connection that stays open for live updates.

Use this in the `server` block of your site, with your own certificate lines. Replace `<port>` with the box’s port (`8080` unless you set `SERVER_PORT`):

```sh
server {
    listen 443 ssl;
    server_name <your-domain>;
    # ssl_certificate and ssl_certificate_key: your own

    client_max_body_size 0;                       # no limit, large uploads

    location / {
        proxy_pass http://127.0.0.1:<port>;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_buffering off;                      # streams and live updates
        proxy_read_timeout 1h;                    # longer than the idle time of /api/v1/events/stream
    }
}
```

Then, in `/opt/cloud_home/.env`, set the public address and tell the box to believe the proxy, and restart:

```sh
sudo sed -i '/^PUBLIC_BASE_URL=/d' /opt/cloud_home/.env && echo 'PUBLIC_BASE_URL=https://<your-domain>' | sudo tee -a /opt/cloud_home/.env >/dev/null
```

```sh
sudo sed -i '/^TRUST_PROXY_HEADERS=/d' /opt/cloud_home/.env && echo 'TRUST_PROXY_HEADERS=true' | sudo tee -a /opt/cloud_home/.env >/dev/null
```

```sh
sudo systemctl restart cloud_home
```

Why `$remote_addr` and not `$proxy_add_x_forwarded_for`: the latter appends to whatever the visitor sent, so a client can put made-up addresses at the front. The box reads the last entry of `X-Forwarded-For` (the one your proxy added), then `X-Real-IP`, then the connection itself, so even that setting would still give the right answer; `$remote_addr` is simply the clearest, because the header then holds exactly one address.

Do not turn `TRUST_PROXY_HEADERS` on without such a proxy, and always turn it on with one. Off behind a local proxy, every public visitor looks like `127.0.0.1`, which is “the box itself”: the administrator check (loopback or private network only) would let everyone through. On, a public visitor counts as public.

### 1. Reach the administrator page

The administrator endpoints need `ADMIN_PASSWORD` and a caller on the box itself or a private network. With trust on, a visitor who comes in through the public address does not qualify, by design. Two ways in:

- From a device on your home network, through the proxy’s HTTPS address (the proxy sees your private address and, with trust on, the box does too), or directly at `http://<lan-ip>:<port>/` if the box listens on the network.
- From anywhere, through an SSH tunnel to the box. Run this on your own computer and leave it open, then open `http://127.0.0.1:8080` in its browser:

```sh
ssh -L 8080:127.0.0.1:<port> <user>@<lan-ip>
```

### 2. Registration mode

The registration mode (open, approval or closed) is stored in the box’s database, not in `.env`, so there is nothing to edit in a terminal. A new install starts open, and the box switches itself to approval as soon as the first account exists, so a stranger who finds the address waits for you instead of getting in. A box that already has accounts is in approval.

To let the whole family register without approving each one, open the Administration page (it needs `ADMIN_PASSWORD` and a caller on the box or the home network, see [Reach the administrator page](#1-reach-the-administrator-page)), set New Accounts to Open, and set it back to Needs Approval when everyone is in. The installer prints this hint too. Each change is logged, and sent to your chat when one is connected.

### 3. The Secure cookie

Cloud Home marks the sign-in cookie (and the device cookie) `Secure` per request, not from `PUBLIC_BASE_URL`. A request counts as HTTPS only when your proxy says so with `X-Forwarded-Proto: https` and `TRUST_PROXY_HEADERS=true` is set. A request straight to `http://<hostname>.local:<port>` or `http://<lan-ip>:<port>` gets a cookie without `Secure`, so signing in works at home, and the same sign-in over your HTTPS address gets the `Secure` cookie. With `TRUST_PROXY_HEADERS` off, the header is ignored because anyone could forge it, so cookies are never `Secure`. The nginx block above sets the header.

## Check it works

Four commands, each with what you should see. Words in angle brackets stand for your own values and differ on your box; `...` hides parts that vary.

The service is running, and it lists the drive setting under `Drop-In`.

```sh
systemctl status cloud_home --no-pager
```

```sh
● cloud_home.service - Cloud Home
     Loaded: loaded (/etc/systemd/system/cloud_home.service; enabled; ...)
    Drop-In: /etc/systemd/system/cloud_home.service.d
             └─drive.conf
     Active: active (running) since <date>; <time> ago
   Main PID: <pid> (cloud_home)
```

The log names the drive it chose and the address it listens on (the exact prefix of each line can differ).

```sh
sudo journalctl -u cloud_home -n 50 --no-pager
```

```sh
<time>  INFO cloud_home: Using data drive mount=/media/cloud_home
<time>  INFO cloud_home: Cloud Home backend started addr=0.0.0.0:8080
```

The drive is mounted where the service expects it.

```sh
findmnt /media/cloud_home
```

```sh
TARGET            SOURCE    FSTYPE OPTIONS
/media/cloud_home /dev/<sdb2> exfat  rw,relatime,uid=<uid>,gid=<gid>,...
```

The service user can see the drive, and Cloud Home has made its folder on it.

```sh
sudo -u cloudhome ls -a /media/cloud_home
```

```sh
.  ..  cloud_home_data  <your other files>
```

## Troubleshooting

Find the line you see in the log (`sudo journalctl -u cloud_home -n 50 --no-pager`) or the symptom in the headings below. Log lines are English unless you set `LOG_LANGUAGE=zh-CN`; the Chinese wording is shown on the Chinese page.

**"A drive is visible but the service user cannot use it ..." (with `error=Permission denied (os error 13)`)**

Cause: the drive is mounted where `cloudhome` cannot go, almost always the desktop’s automount under `/media/<user>/`. The `path=` in the line tells you where. Fix: mount it at `/media/cloud_home` with the guided setup (or the manual steps) in [Prepare the external drive](#prepare-the-external-drive). Cloud Home notices the new mount within seconds; no restart is needed.

```sh
curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/setup-drive.sh | sudo bash
```

**"No usable external drive yet: waiting for one ..." and the web page says that the drive is not connected (the API answers `503 DRIVE_UNAVAILABLE`)**

This is by design: an installed Cloud Home never falls back to the system disk. It rescans every 5 seconds, warns every 30 seconds, serves the web page and answers every API request with 503 until a drive it can use appears; then it starts by itself. Cause: no drive is plugged in or mounted, or the drive is unusable (the lines just above this one say why, see the other entries). Check the mount, and mount it if it is missing:

```sh
findmnt /media/cloud_home || sudo mount /media/cloud_home
```

**"No external drive detected, falling back to ./dev_drive (development only)" or "... using DEV_DRIVE_PATH"**

Cause: an older installed version started without a usable drive and ran on the system disk, in `/opt/cloud_home/dev_drive`. Current versions never do this on an installed box; they wait instead. Fix: prepare the drive ([Prepare the external drive](#prepare-the-external-drive)), then move what was stored meanwhile ([Moving data off the system disk](#moving-data-off-the-system-disk)).

**My NTFS drive shows up as `fuseblk` or `ntfs3` in `mount`**

Both are NTFS: `ntfs3` is the kernel driver, `fuseblk` is how the older user-space driver (`ntfs-3g`) reports itself, and desktops often use it. Cloud Home accepts `ntfs3`, and accepts `fuseblk` only after it has checked that the device really holds NTFS or exFAT (it never accepts other FUSE mounts such as sshfs). That is not the usual problem, though: a desktop mount is still unreadable for `cloudhome` whatever the driver. Use the guided setup, which mounts it with `ntfs3`. If `mount` then says it does not know the filesystem type `ntfs3`, your kernel is older than 5.15: update the system (`sudo apt update && sudo apt full-upgrade`) or use a drive with another filesystem.

**The drive is mounted read-only (the error line ends in `Read-only file system (os error 30)`)**

Cause: the filesystem is marked dirty, usually from unplugging the drive without ejecting it or from Windows fast startup, and Linux then mounts it read-only to protect it. Check with the first command (`ro` among the options means read-only), and look at the kernel messages with the second. Fix: back up what is on the drive, plug it into a Windows or Mac computer, let it repair the drive and eject it safely (on Windows also turn off Fast Startup); or on Linux unmount it and run the filesystem’s check (`fsck.exfat`, `ntfsfix`, `fsck.ext4`). Then mount it again with `sudo umount /media/cloud_home && sudo mount /media/cloud_home`.

```sh
findmnt -o TARGET,OPTIONS /media/cloud_home
```

```sh
sudo dmesg | tail -n 30
```

**The service did not start after a reboot ("Dependency failed" in `systemctl status cloud_home`)**

Cause: the drive setting makes the service wait for the mount `/media/cloud_home`, and the mount failed (drive not plugged in, or slow to wake up). The `nofail` option keeps the rest of the system booting, and the service is not retried by itself. Fix: plug the drive in, mount it and start the service. Without that setting (`drive.conf`, see the manual steps) an older version could start before the drive and run on the system disk, so check that `systemctl cat cloud_home` lists it.

```sh
sudo mount /media/cloud_home && sudo systemctl start cloud_home
```

```sh
systemctl cat cloud_home | grep -n RequiresMountsFor
```

**"UUID=...: command not found", or `mount` says "can’t find /media/cloud_home in /etc/fstab"**

Cause: the fstab line was typed into the shell instead of being added to the file. Fix: use the `echo ... | sudo tee -a /etc/fstab` commands from the manual steps, then look at the file’s last lines.

```sh
tail -n 5 /etc/fstab
```

**Other devices cannot open Cloud Home, but the box itself can**

Cause: `SERVER_HOST` is `127.0.0.1` (you installed with `--local-only`, or the `.env` was there before the installer ran). Fix: set it to `0.0.0.0` and restart, as in [Settings you will likely change](#settings-you-will-likely-change). Also check that the address is the box’s (`hostname -I`, on a Mac `ipconfig getifaddr en0`) and that no firewall blocks port 8080.

**My new account is stuck in “waiting for approval” (pending), and I cannot approve it**

Cause: the box is in approval mode (it switches itself there as soon as the first account exists, or you set it with the New Accounts switch on the Administration page), so every later account waits for you. The first account of a fresh box is never pending. Approving needs `ADMIN_PASSWORD` plus a caller on the box or a private network, or a paired chat. Fix: from a device at home, open the Administration page and approve the account there; behind a reverse proxy without such a path, open an SSH tunnel as in [Reach the administrator page](#1-reach-the-administrator-page) and use `http://127.0.0.1:8080`. To let people in without approving each one, set New Accounts to Open for a while. The steps are in [First run and account approval](First-run-and-account-approval).

**`http://<hostname>.local:<port>` does not open, but `http://<lan-ip>:<port>` does**

Cause: the box does not answer `.local` names (no `avahi-daemon` running), or the device you are on does not look up `.local` names (some Windows and Android setups). Fix: use the `http://<lan-ip>:<port>` address, or on the box run `sudo apt install -y avahi-daemon && sudo systemctl enable --now avahi-daemon`.

**The installer says minisign is missing**

Install it (`sudo apt install -y minisign`, or `brew install minisign` on a Mac) and run the command again. The installer will not continue without the signature check.

**The installer says the signature check failed**

Do not go on. The download is incomplete or has been changed on the way. Run the command again on a different network; if it fails again, ask for help and do not install by hand.

**The installer says Cloud Home is already installed**

This is on purpose: the installer never overwrites an install. Use the online update, or the beta switch under [Already installed?](#already-installed).

## Moving data off the system disk

Only for a box that stored data in `/opt/cloud_home/dev_drive` because it had no usable drive (the log line "falling back to ./dev_drive" in [Troubleshooting](#troubleshooting)), typically test data from an older install. If you set `DEV_DRIVE_PATH` in `.env`, take that folder instead. Everything is in one folder, `cloud_home_data`, holding the database (`cloud_home.db`), the files (`users/`) and `.cloud_home_marker`. The steps copy it, they do not move it, so the original stays as your backup until you delete it yourself. Prepare the drive first ([Prepare the external drive](#prepare-the-external-drive)) and check it is mounted at `/media/cloud_home`.

### 1. Stop Cloud Home and look at both sides

Stop the service so nothing is written during the copy. Then list the old data and the drive.

```sh
sudo systemctl stop cloud_home
```

```sh
sudo ls -la /opt/cloud_home/dev_drive/cloud_home_data
```

```sh
sudo ls -la /media/cloud_home
```

The first listing must show `cloud_home.db` and `users`. If the drive already has a `cloud_home_data` folder that Cloud Home created fresh when it first ran on the drive (a new, empty database), put it aside. If that folder holds real data from an earlier install, stop here: copying over it would mix two sets of data.

```sh
sudo -u cloudhome mv /media/cloud_home/cloud_home_data /media/cloud_home/cloud_home_data.fresh
```

### 2. Copy

Run as `cloudhome`, so every new file belongs to the service user on any filesystem. It needs `rsync` (`sudo apt install -y rsync` if the command is missing). It can be interrupted and run again; it continues where it stopped.

```sh
sudo -u cloudhome rsync -rt --info=progress2 /opt/cloud_home/dev_drive/cloud_home_data/ /media/cloud_home/cloud_home_data/
```

### 3. Check, then start

The two numbers (how many files) and the two sizes must match.

```sh
sudo -u cloudhome sh -c 'find /opt/cloud_home/dev_drive/cloud_home_data -type f | wc -l; find /media/cloud_home/cloud_home_data -type f | wc -l'
```

```sh
sudo du -sh /opt/cloud_home/dev_drive/cloud_home_data /media/cloud_home/cloud_home_data
```

Start the service, check that the log says `Using data drive mount=/media/cloud_home`, then sign in and open a few files.

```sh
sudo systemctl start cloud_home
```

```sh
sudo journalctl -u cloud_home -n 20 --no-pager
```

Keep `/opt/cloud_home/dev_drive` until you are sure everything is there and you have another copy of what matters. It only takes space on the system disk; deleting it is permanent.

## macOS and external drives

A Mac needs no drive setup script: the service runs as the user who ran the installer, and macOS mounts external drives under `/Volumes/<name>`, readable by that user.

What can still block it is macOS privacy protection (TCC). A background service has no window, so macOS cannot ask for permission, and the log shows "Operation not permitted" when reading the drive. The expected fix: open System Settings, Privacy & Security, Full Disk Access, add `/opt/cloud_home/current/cloud_home` (click `+`, then press Cmd+Shift+G to type the path), and restart the service. After an online update the grant may have to be repeated.

```sh
sudo launchctl kickstart -k system/com.cloudhome.server
```

Not verified: this comes from research, not from a Mac with an external drive attached. If your Mac behaves differently, treat what you see as right and tell us.

## Already installed?

The installer does not overwrite an existing install. To get a newer version, use the online update in the app (see [Updates and rollback](Updates-and-rollback)), not a second install.

**Breaking: renamed settings.** Every chat app you set up now runs at the same time, and each has its own keys. `CHAT_PROVIDER` is no longer read, and `CHAT_BOT_TOKEN` is now `CHAT_TELEGRAM_BOT_TOKEN` (Telegram) or `CHAT_LINE_CHANNEL_ACCESS_TOKEN` (LINE). If you set chat up with v0.4.0 or earlier, change the file right when you update to v0.5.0 or later: until you do, chat stays off (nothing else is affected, and nobody is unlinked). This renames the token line and deletes the provider line, then restarts:

**Telegram box**

```sh
sudo sed -i -e 's/^CHAT_BOT_TOKEN=/CHAT_TELEGRAM_BOT_TOKEN=/' -e '/^CHAT_PROVIDER=/d' /opt/cloud_home/.env
```

**LINE box**

```sh
sudo sed -i -e 's/^CHAT_BOT_TOKEN=/CHAT_LINE_CHANNEL_ACCESS_TOKEN=/' -e '/^CHAT_PROVIDER=/d' /opt/cloud_home/.env
```

**Restart (Linux)**

```sh
sudo systemctl restart cloud_home
```

**Restart (macOS)**

```sh
sudo launchctl kickstart -k system/com.cloudhome.server
```

Do not unpack the release tarball by hand. The updater needs the `/opt/cloud_home/current` layout that only the installer creates.

### 1. Switch an existing box to beta

Set the channel in the box’s settings file and restart the service. Later updates follow the beta channel.

```sh
sudo sed -i '/^UPDATE_CHANNEL=/d' /opt/cloud_home/.env && echo 'UPDATE_CHANNEL=beta' | sudo tee -a /opt/cloud_home/.env >/dev/null
```

```sh
sudo systemctl restart cloud_home
```

### 2. Recommended beta test path

If you already use Cloud Home: install the stable release, switch it to beta as above, and let the online update bring in the beta build. That is the same path your family’s box will take, so it tests the update as well.

## Uninstall

Uninstalling removes Cloud Home from the box. By default it never touches your files: `cloud_home_data` on the external drive (files, database, trash) stays where it is.

### 1. With the installer (recommended)

Run the installer you used, with `--uninstall`:

**Linux**

```sh
curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install.sh | sudo bash -s -- --uninstall
```

**macOS**

```sh
curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install-macos.sh | sudo bash -s -- --uninstall
```

If you already have the script (or cloned the repository), run `sudo bash install.sh --uninstall` instead.

What it removes:

- The service: stopped and disabled; on Linux its unit and the drop-in folder `/etc/systemd/system/cloud_home.service.d`, on macOS the launchd service and its plist.
- `/opt/cloud_home` with everything in it: `versions/`, `update/`, `logs/` and `.env`.
- On Linux, the line in `/etc/fstab` marked `# cloud_home` (written by the drive setup) and its mount point folder.
- On Linux, the user and the group `cloudhome`.

What it keeps: `cloud_home_data` on the external drive. A copy of your `.env` is saved before it is deleted, and the script prints where.

### 2. Also delete your data (--purge-data)

Add `--purge-data` to delete `cloud_home_data` from the drive as well:

```sh
sudo bash install.sh --uninstall --purge-data
```

It asks you to type the drive label or `DELETE` before it deletes anything, and it refuses to run without a terminal to ask in, so a pipe or a script cannot trigger it by accident. This cannot be undone: the files, the database and the trash are gone for good.

### 3. Reinstall and keep your data

Uninstall without `--purge-data` and leave the drive plugged in. Then run the installer again and the drive setup (see [Prepare the external drive](#prepare-the-external-drive)). The new install finds the existing `cloud_home_data` and picks up your accounts, files and trash. Copy back what you need from the saved `.env`.

### 4. Move the drive to another box

Uninstall as above (or stop the service), unmount the drive cleanly so nothing is half-written, unplug it, plug it into the other box and install Cloud Home there, with the drive setup. The data comes with the drive. On macOS, eject the drive in Finder instead of running `umount`.

```sh
sudo umount /media/cloud_home
```

### 5. By hand, without the script

Every command here can be pasted as it is; none needs an editor. On Linux, in this order. First the service:

```sh
sudo systemctl disable --now cloud_home
```

```sh
sudo rm -f /etc/systemd/system/cloud_home.service
```

```sh
sudo rm -rf /etc/systemd/system/cloud_home.service.d
```

```sh
sudo systemctl daemon-reload
```

If you want your files gone for good, delete `cloud_home_data` now, while the drive is still mounted. Check the path twice: there is no undo. Skip this to keep your data.

**Optional, cannot be undone**

```sh
sudo rm -rf /media/cloud_home/cloud_home_data
```

Then the drive’s line in `/etc/fstab` (back it up first), the check, and the mount point. The drive setup mounts at `/media/cloud_home` unless you chose another folder with `--mount-point`; use that folder instead if you did. `rmdir` only removes an empty folder, so it cannot delete your files.

```sh
sudo cp -p /etc/fstab /etc/fstab.cloud_home.bak.manual
```

```sh
sudo sed -i '/# cloud_home$/d' /etc/fstab
```

```sh
sudo findmnt --verify
```

```sh
sudo umount /media/cloud_home
```

```sh
sudo rmdir /media/cloud_home
```

Last, the service user and group and the program folder:

```sh
sudo userdel cloudhome
```

```sh
sudo groupdel cloudhome
```

```sh
sudo rm -rf /opt/cloud_home
```

On macOS: stop the service, remove its plist, then the program folder. Your files stay on the drive under `/Volumes`.

```sh
sudo launchctl bootout system/com.cloudhome.server
```

```sh
sudo rm -f /Library/LaunchDaemons/com.cloudhome.server.plist
```

```sh
sudo rm -rf /opt/cloud_home
```

### 6. Test data in dev_drive

If you ran Cloud Home without an external drive, it may have kept test files in `/opt/cloud_home/dev_drive`. That folder is removed together with `/opt/cloud_home`, so copy out what you want to keep before you uninstall.

## What the installer does

It downloads the release manifest, verifies its minisign signature against a public key that is built into the script (and into the program), downloads the package for your machine, checks its SHA-256, runs the program's self test, lays out `/opt/cloud_home`, and registers a service that starts at boot and restarts on exit (a systemd unit and a `cloudhome` service user on Linux; a launchd daemon on macOS). The whole script runs from one function that is called on its last line, so a download that is cut short runs nothing. It does not read the piped download as input; its optional questions are read from the terminal.

If you cloned the repository, run `sudo bash packaging/linux/install.sh` or `sudo bash packaging/macos/install.sh` instead of downloading.

## Reaching it from other devices and from outside

- A normal install writes `SERVER_HOST=0.0.0.0`, so the box serves your home network. Only an install with `--local-only` (or an `.env` that existed before the installer ran) listens on `127.0.0.1`, the box itself; set `SERVER_HOST=0.0.0.0` (see "Settings you will likely change") to open it. The program's own default, for a build from source, is `127.0.0.1`.
- For access outside your home, put a reverse proxy with HTTPS in front (nginx and Caddy both work), set `PUBLIC_BASE_URL` to the public address (for example `https://<your-domain>`) and `TRUST_PROXY_HEADERS=true`. A complete nginx example, the administrator page, the `Secure` login cookie and the "new account stuck in pending" fix are in [Behind a reverse proxy (nginx)](#behind-a-reverse-proxy-nginx) above.
- The administrator endpoints only answer callers on the loopback or a private network address, even with the right password. Behind a reverse proxy this check sees the proxy unless `TRUST_PROXY_HEADERS` is on. A member who opens the Administration page from outside is refused and is shown the box's home address with a QR code to open at home.

## After the install

Set up what you want on top (Telegram approvals, Google sign-in, ffmpeg): see [Setup](Setup).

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

The release build refuses to compile when `ui/dist/index.html` is missing or its version differs from `Cargo.toml`. A copy that is not run from an install folder is a development run: without an external drive it falls back to the folder in `DEV_DRIVE_PATH`, then to `./dev_drive`, and it never updates itself. (An installed appliance never falls back; it waits for its drive.)
