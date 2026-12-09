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

Back to [Setup](Setup).
