<!-- Generated from manager-site/src/build/setup/ by `bun run build:wiki`. Edit the source, not this file. -->

# Setup

Everything you set up yourself, kept after the decisions that asked for it are closed. Each page says what it is for, which decision approved it, the steps, where each value goes, how to check it and what common errors mean. They hold only generic steps and placeholders: never write a secret in a chat, an issue or this wiki, only in the files on the box.

| Page | State | What it covers |
|---|---|---|
| [Install on a device](Setup-Install-on-a-device) | Works today | From a bare Ubuntu box to a working Cloud Home: the one-line install, the external drive, settings, first sign-in, checks and troubleshooting. Works today. |
| [Moving from Google Drive](Setup-Move-from-Google-Drive) | Works today | Copy Drive to a computer, drop the folder, continue after a stop. |
| [Moving from Google Photos](Setup-Move-from-Google-Photos) | Built, only partly tested with a real account | Takeout, unzip, drop onto Photos; continue after a stop. |
| [Telegram: a bot for approvals, and pairing yourself as admin](Setup-Telegram) | Works today | A bot that messages you when someone signs up, and how to pair yourself as admin. Works today. |
| [LINE: an Official Account for approvals, and pairing yourself as admin](Setup-LINE) | Built, only partly tested with a real account | The LINE version of the approval bot: a small relay on your own Cloudflare account. Built; admin pairing is tested with a real LINE Official Account, the rest is not yet tested for real. Needs v0.5.0. |
| [Firebase: “Continue with Google” on the box](Setup-Firebase) | Works today | The four public values for the box, the Google switch and the allowed addresses. Works today. |
| [Settings files and how to load them](Setup-Env-files) | Works today | Which file holds what, how to lock it, and how to load it before starting. Works today. |
| [ffmpeg: video posters and converting videos](Setup-ffmpeg) | Works today | Optional. Posters for videos and playback of formats browsers cannot play. Works today. |
| [HEIC and AVIF photos: nothing to install](Setup-HEIC-and-AVIF) | Works today | Built in. Nothing to set up; what to expect and how to check. |
| [Maps: where your photos were taken](Setup-Maps) | Works today | Map keys for the Photos Map view: the four settings in `.env`, the key restrictions and a check. Works once keys are in; real providers not tested live yet. |
| [Apple: “Sign in with Apple” (later)](Setup-Apple) | Later | Sign in with an Apple ID. Needs a paid developer membership; the box side is built later. |

The same pages are on the [report site](https://report.cia1099.cloudns.ch/setup/), generated from one source.
