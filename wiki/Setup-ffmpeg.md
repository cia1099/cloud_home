<!-- Generated from manager-site/src/build/setup/ by `bun run build:wiki`. Edit the source, not this file. -->

# ffmpeg: video posters and converting videos

*Works today.* Approved by [A-007](https://report.cia1099.cloudns.ch/decisions/#A-007).

ffmpeg is an optional separate program. With it, videos get a poster picture and a duration, and a video your browser cannot play (MKV, AVI, some HEVC) can be converted on request. Without it nothing breaks. You can use the ffmpeg already on the computer, or install a full one from Settings with one click.

## Before you start

- Cloud Home only ever starts ffmpeg as a separate program and never links it in. It is not bundled with Cloud Home.
- ffmpeg uses CPU and has its own licence (LGPL or GPL, depending on the build). Converting is off by default.
- A system ffmpeg is always preferred. A downloaded one is used only when there is none, or when the system one lacks a decoder or encoder a file needs.

## Get it

### 1. Option A: use the one on the computer

If ffmpeg is already installed (for example with Homebrew or `apt`), do nothing: the box looks for it in this order: `FFMPEG_PATH`, then your `PATH`, then `/opt/homebrew/bin`, `/usr/local/bin`, `/usr/bin`. To pick one yourself, set the path in `.env` (see [Settings files and how to load them](Setup-Env-files)):

```sh
FFMPEG_PATH=<path-to-ffmpeg>
```

### 2. Option B: install a full ffmpeg from Settings

Many system packages lack some codecs. The owner (the person who knows the admin password, signed in from the home network) can press Install ffmpeg in Settings, Video and Audio. The box downloads a fixed, known build for your computer, checks it against a SHA-256 value that ships with Cloud Home, runs a short self-test (including converting one second of video), and keeps it only if the test passes. It is kept in an `ffmpeg` folder in the box’s install folder, next to `versions` (`/opt/cloud_home/ffmpeg` on an installed box); updates do not remove it.

A type of computer without a trustworthy build has no Install button. Everyone else sees “ask the owner”.

## Turn conversion on (optional)

Posters and durations need only ffmpeg. Converting videos the browser cannot play also needs the lines below in the box’s settings, then a restart. Nothing is converted until someone presses Convert for playback on a video.

```sh
TRANSCODE_ENABLED=true
TRANSCODE_MAX_JOBS=1
```

`TRANSCODE_MAX_JOBS` is how many conversions run at once (default 1). There is nothing secret in any of this.

On an installed box (the normal case) these lines go into the box’s main settings file, `/opt/cloud_home/.env`, which only the service user and root can read. Open it with `sudo nano /opt/cloud_home/.env` (or the editor you use, with `sudo`), add the lines at the end and save. Then restart, because the box reads its settings only when it starts:

**Linux**

```sh
sudo systemctl restart cloud_home
```

**macOS**

```sh
sudo launchctl kickstart -k system/com.cloudhome.server
```

Running from a terminal instead (from source or while developing): put the same lines in the `.env` in the folder you start the box from, or in the real environment, and start the box again. See [Settings files and how to load them](Setup-Env-files).

## Check it works

### 1. Look in Settings, then play a video

Settings, Video and Audio shows which ffmpeg is in use and, in plain words, which formats it can read and write. Then open a folder with a video: it gets a poster and a duration the first time someone looks.

With conversion on, open an MKV or AVI file and press Convert for Playback. The details of what plays are in [Video and audio formats](Video-and-audio-formats).

## If it fails

**No Install ffmpeg button**

Only the owner sees it, signed in from the home network, and only on computer types that have a trustworthy build. Otherwise install ffmpeg yourself (Option A).

**The install says it failed its self-test**

The downloaded file is deleted on purpose. Try again later, or install ffmpeg yourself (Option A).

**A video cannot be converted**

The message says why: conversion is off, ffmpeg is missing, ffmpeg lacks a codec this file needs (the owner can install the full ffmpeg), or the queue is full.

Back to [Setup](Setup).
