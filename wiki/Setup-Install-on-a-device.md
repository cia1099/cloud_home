<!-- Generated from manager-site/src/build/setup/ by `bun run build:wiki`. Edit the source, not this file. -->

# Install on a device

*Works today.*

Putting Cloud Home on the small computer at home is described once, in full, in the wiki. This page is the pointer, and tells you where to come back to afterwards.

## What you need

- A small always-on computer at home: Linux (x86-64 or ARM64, systemd) or a Mac with Apple silicon.
- An external drive you plug into it. Your files and the database live on the drive.
- Administrator rights for the install.
- A stable way to reach the box from your other devices: reserve a fixed address for it in your router (or use its `.local` name). An address handed out automatically can change, and then bookmarks and Google or map key restrictions that name it stop working.

## Steps

### 1. Follow Installation in the wiki

[Installation](Installation) has the installer for Linux and macOS, what it does, how to reach the box from other devices, and how to build from source.

### 2. Create the first account

[First run and account approval](First-run-and-account-approval) shows how to create the first account and let family members in.

### 3. Come back for each integration

Set up [Telegram](Setup-Telegram) first so you can approve new accounts from your phone, then [Firebase](Setup-Firebase) for Google sign-in. Every one of them ends with [Settings files and how to load them](Setup-Env-files).

Updates and going back to the previous version: [Updates and rollback](Updates-and-rollback).

## Check it works

Open `http://<box-address>:8080/` in a browser. The sign-in page appears. From another device on the home network this works once `SERVER_HOST=0.0.0.0` is set in `/opt/cloud_home/.env` (the default `127.0.0.1` serves only the computer itself); restart the service after changing it.

## If it fails

The wiki’s Installation page covers the usual problems (the pre-release download, the drive not mounted, the box reachable only from itself).

## Uninstall

### 1. With the installer (recommended)

One command removes Cloud Home from the box. Linux:

```sh
curl -fsSL https://raw.githubusercontent.com/cia1099/cloud_home/main/packaging/linux/install.sh | sudo bash -s -- --uninstall
```

macOS:

```sh
curl -fsSL https://raw.githubusercontent.com/cia1099/cloud_home/main/packaging/macos/install.sh | sudo bash -s -- --uninstall
```

If you already downloaded the script (or cloned the repository), run `sudo bash install.sh --uninstall` instead.

What it removes:

- The service: stopped, disabled, and on Linux its unit and the drop-in folder `/etc/systemd/system/cloud_home.service.d`; on macOS the launchd service and its plist.
- `/opt/cloud_home` with everything in it: `versions/`, `update/`, `logs/` and `.env`.
- On Linux, the line in `/etc/fstab` marked `# cloud_home`, and its mount point folder.
- On Linux, the user and group `cloudhome`.

What it keeps: `cloud_home_data` on the external drive, that is your files, the database and the trash. A copy of your `.env` is saved before it is deleted, and the script prints where.

### 2. Also delete your data (`--purge-data`)

Add `--purge-data` to also delete `cloud_home_data` from the drive:

```sh
sudo bash install.sh --uninstall --purge-data
```

It asks you to type the drive label or `DELETE` before it deletes anything, and it refuses to run when there is no terminal to ask in (so it cannot be run from a pipe or a script by accident). This cannot be undone: the files, the database and the trash are gone for good.

### 3. Reinstall and keep your data

Uninstall without `--purge-data`, leave the drive plugged in, then run the installer again and go through the drive setup as in [Installation](Installation). The new install finds the existing `cloud_home_data` and picks everything up: accounts, files, trash. Copy back anything you need from the saved `.env`.

### 4. Move the drive to another box

Stop the service (or uninstall as above), unmount the drive cleanly (`sudo umount <mount point>`; on macOS eject it in Finder), unplug it, plug it into the other box, and install Cloud Home there. The data on the drive comes along.

### 5. By hand, without the script

Every command below can be pasted as it is; none needs an editor. Linux, in this order. Stop and remove the service:

```sh
sudo systemctl disable --now cloud_home
sudo rm -f /etc/systemd/system/cloud_home.service
sudo rm -rf /etc/systemd/system/cloud_home.service.d
sudo systemctl daemon-reload
```

Remove the drive’s line from `/etc/fstab` (a backup is made first), check the file, unmount and remove the mount point. Replace `<mount point>` with the folder the drive was mounted on.

```sh
sudo cp /etc/fstab /etc/fstab.bak-cloud_home
sudo sed -i '/# cloud_home$/d' /etc/fstab
sudo findmnt --verify
sudo umount <mount point>
sudo rmdir <mount point>
```

Remove the user, the group and the install folder:

```sh
sudo userdel cloudhome
sudo groupdel cloudhome
sudo rm -rf /opt/cloud_home
```

macOS: stop the service, remove its plist, and delete the install folder.

```sh
sudo launchctl bootout system/com.cloudhome.server
sudo rm -f /Library/LaunchDaemons/com.cloudhome.server.plist
sudo rm -rf /opt/cloud_home
```

Your files are still on the drive in `cloud_home_data`. Only if you want them gone for good, delete the folder. Check the path twice: there is no undo.

```sh
rm -rf <mount point>/cloud_home_data
```

### 6. Test data in /opt/cloud_home/dev_drive

If you ran Cloud Home without an external drive, it stored its files in `/opt/cloud_home/dev_drive`. That folder goes away with `/opt/cloud_home`, so copy out anything you want to keep before you uninstall.

Back to [Setup](Setup).
