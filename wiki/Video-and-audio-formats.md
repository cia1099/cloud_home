# Video and audio formats

Cloud Home plays audio and video with your browser's own player, over range requests, so seeking works even on very large files and nothing is read into memory in full. That means **what plays is decided by your browser**. This page lists what browsers play, and what Cloud Home can do for the rest.

## What plays in a browser

| Kind | Plays everywhere | Plays in some browsers |
|---|---|---|
| Video | MP4, M4V and MOV containers with **H.264** video and **AAC** audio | WebM (VP8, VP9, AV1 with Opus or Vorbis): Chrome, Edge, Firefox, and recent Safari. **HEVC (H.265)**: Safari and, with a supported graphics chip, Chrome and Edge; not Firefox |
| Audio | MP3, AAC and M4A, WAV | FLAC and Ogg (Vorbis, Opus): all current browsers, but older Safari versions lack Ogg |

Everything else (MKV, AVI, WMV, FLV, MPEG, 3GP, HEVC in a browser without HEVC support, AC3 or DTS audio, and so on) cannot be played by the browser. For those files the preview says **"This format cannot be played in the browser"** and offers a one-click **Download**, so the file is never stuck.

Subtitles: put an `.srt` or `.vtt` file with the same name next to the video (`Trip.mp4`, `Trip.en.srt`). It shows up as a subtitle choice; SRT is converted on the fly. This also works on files shared with you and on public share pages, for that video only.

## Posters, durations and covers

- **Audio** files show their cover art, title, artist and album. This needs nothing extra.
- **Videos** get a poster frame and a duration in the grid, the list and the preview. This needs the optional program **ffmpeg** (below); without it videos simply have no poster and everything else works.

Both are made the first time someone looks, saved on your drive next to the account's files, and never made again.

## ffmpeg (optional)

[ffmpeg](https://ffmpeg.org/) is a separate program with its own license (LGPL or GPL, depending on how it was built) and it uses CPU. Cloud Home only ever starts it as a separate process. It is **not** bundled in Cloud Home and is never linked into it. If you do not install it, nothing breaks.

Cloud Home looks for ffmpeg in this order: `FFMPEG_PATH`, your `PATH`, `/opt/homebrew/bin`, `/usr/local/bin`, `/usr/bin`. If you already have ffmpeg installed (for example with Homebrew or `apt`), that one is used.

**Settings, Video and Audio** shows which ffmpeg is in use and, in plain words, which formats it can read and write.

### Install a full ffmpeg from Settings

Many system packages of ffmpeg lack some codecs. The **owner** (the person who knows `ADMIN_PASSWORD`, signed in from the home network) can press **Install ffmpeg** in Settings, Video and Audio. Cloud Home then:

1. downloads a fixed, known build of ffmpeg for your computer (its version, license and publisher are shown there);
2. checks the download against a SHA-256 value that ships with Cloud Home, and refuses anything that does not match;
3. runs a test (it starts the program, checks it can write H.264 and AAC, and converts one second of test video);
4. keeps it only if the test passes, in `ffmpeg/` inside the install folder. No administrator rights are needed, and updates to Cloud Home do not remove it.

The installed copy is a **fallback**: if the ffmpeg already on your computer can handle a file, that one is always used. The downloaded copy is used only when there is no other ffmpeg, or when the other one lacks a decoder or encoder that the file needs. Everyone else sees "ask the owner" instead of the button. A computer type without a trustworthy build has no button at all.

The downloadable builds are GPL-licensed builds from the publishers listed in [`packaging/ffmpeg-pins.json`](https://github.com/cia1099/cloud_home/blob/main/packaging/ffmpeg-pins.json). A scheduled check re-downloads every listed build each week and compares it with the recorded hashes.

## Converting videos the browser cannot play

With ffmpeg available, Cloud Home can convert such a video to H.264/AAC (a fragmented MP4) on request. This is **off by default** because it costs CPU and drive space. To turn it on, set `TRANSCODE_ENABLED=true` in `.env` and restart ([Configuration](Configuration)).

- Nothing is converted until someone presses **Convert for playback** on a video; there is no background conversion of your library.
- `TRANSCODE_MAX_JOBS` (default 1) limits how many conversions run at once; more requests wait in a short queue, and a full queue asks you to try again later.
- Video that is already H.264 and audio that is already AAC are copied, not re-encoded, so an MKV that holds them is ready in seconds. Other video is re-encoded (at most 1080 lines tall) and takes roughly as long as playing it, depending on the computer.
- The converted copy is kept on your drive under the file owner's account folder and is never made again. It is removed when you delete the file for good. It does not count against any other account.
- If it cannot convert a file, the message says why: conversion is off, ffmpeg is missing, ffmpeg lacks a codec this file needs (the owner can install the full ffmpeg), or the queue is full.

Converted playback also works for files shared with you and on public share pages, including the files inside a shared folder.
