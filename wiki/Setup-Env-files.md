<!-- Generated from manager-site/src/build/setup/ by `bun run build:wiki`. Edit the source, not this file. -->

# Settings files and how to load them

*Works today.* Approved by [A-005](https://report.cia1099.cloudns.ch/decisions/#A-005).

Every integration on these pages ends the same way: a few lines in a settings file that only you can read, which the box reads when it starts. On an installed box that file is `/opt/cloud_home/.env`; when you run from source, each integration can have a small file of its own. This page is that last step, once, for all of them. Keep secrets only in these files.

## Which file holds what

On an installed box there is one file, `/opt/cloud_home/.env`, with every setting in it (see [The installed service](#2-the-installed-service)). The files below are for running from source or while developing: they live in `~/.config/cloud_home/` on the computer where you start the box, one file per integration, so you can change or delete one without touching the others. The lines inside are the same ones you add to `/opt/cloud_home/.env` on an installed box.

- `chat.env`: the settings of the chat apps and the message language: `CHAT_TELEGRAM_BOT_TOKEN` for Telegram (see [Telegram](Setup-Telegram)), and `CHAT_LINE_CHANNEL_ACCESS_TOKEN`, `CHAT_LINE_RELAY_URL` and `CHAT_LINE_RELAY_KEY` for LINE (see [LINE](Setup-LINE)). Each app is on when its settings are in, and both can be set at once.
- `firebase.env`: the four public Firebase values for Google sign-in. See [Firebase](Setup-Firebase).
- `oauth.env` and `AuthKey_<KeyID>.p8`: Sign in with Apple, later. See [Apple](Setup-Apple).
- The map keys for Photos are not a file of their own: they are four `MAPS_*` lines in the box’s main `.env`. See [Maps](Setup-Maps).

ffmpeg and the HEIC/AVIF decoder need no file here. The core settings of the box itself (port, drive, admin password) are described in [Configuration](Configuration).

## Create and lock a file (from source)

### 1. Create the folder and the file

One line per setting, written `NAME=value`: no spaces around the equals sign, no quotes. Lines starting with `#` are comments.

```sh
mkdir -p ~/.config/cloud_home
touch ~/.config/cloud_home/<file>.env
chmod 600 ~/.config/cloud_home/<file>.env
```

Mode 600 means you can read and write the file and nobody else can do anything. Do it before you put a value in, then edit the file with any text editor.

> **Keep it secret.** Never paste a token, secret or key into a chat, a GitHub issue, a report or the repository. Those places are public or kept forever. The only place for it is the file on the box, readable by you alone.

## Load it before the box starts

### 1. Starting from a terminal

The box reads its settings from its environment when it starts. Load every file you use, then start the box in the same terminal:

```sh
set -a
. ~/.config/cloud_home/chat.env
. ~/.config/cloud_home/firebase.env
set +a
./cloud_home
```

Load only the files you have. `set -a` makes every line available to the program that starts afterwards. Restart the box whenever you change a file, and load again.

### 2. The installed service

The installed service does not read your home folder: it runs as its own user (on Linux `cloudhome`, on macOS the user who ran the installer) and reads `/opt/cloud_home/.env`. Add the same `NAME=value` lines there (that file is readable by the service user only), then restart:

```sh
sudo systemctl restart cloud_home                        # Linux
sudo launchctl kickstart -k system/com.cloudhome.server   # macOS
```

Values in the real environment win over the `.env` file. More in [Configuration](Configuration).

## Check it works

Ask the box what it loaded, without printing a secret: the providers list shows `google` once the Firebase values are in, and the chat state shows each chat app and its paired admins.

```sh
curl http://<box-address>:8080/api/v1/auth/providers
curl -H "X-Admin-Password: <admin-password>" http://<box-address>:8080/api/v1/admin/chat
```

## If it fails

**Nothing changed after I edited the file**

The box reads settings only at start. Load the file again and restart in the same terminal (or restart the service).

**The setting is ignored or the box refuses to start**

Look for a space around the equals sign, a quote, or a misspelled name. Names are case sensitive.

**“Permission denied” when loading**

Run `chmod 600` on the file as the same user who starts the box, and check the folder belongs to that user.

**I put a secret somewhere public by mistake**

Treat it as leaked: revoke it at the provider, create a new one, put the new value in the file and restart.

Back to [Setup](Setup).
