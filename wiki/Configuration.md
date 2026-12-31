# Configuration

Cloud Home reads its settings from environment variables. It also loads a `.env` file from its working directory (for the appliance install that is `/opt/cloud_home/.env`); real environment variables win over the file. Restart the service after you change a value. A value that cannot be parsed stops the program at start with a message naming the key.

[`.env.example`](https://github.com/cia1099/cloud_home/blob/main/.env.example) in the repository is a template. Every key below is read by `src/config.rs`, `src/main.rs`, `src/drive/select.rs` (`DEV_DRIVE_PATH`), `src/logging.rs` (`RUST_LOG`) or `src/maps.rs` (`MAPS_*`).

**Secrets.** `JWT_SECRET`, `ADMIN_PASSWORD`, `CHAT_TELEGRAM_BOT_TOKEN`, `CHAT_LINE_CHANNEL_ACCESS_TOKEN` and `CHAT_LINE_RELAY_KEY` are secrets. Keep them in `.env` (the installer makes it readable by the service user only), never in a repository, a chat or a log.

## Server and storage

| Key | Default | Meaning |
|---|---|---|
| `SERVER_HOST` | `127.0.0.1` | Address to listen on. `0.0.0.0` serves your whole network. The installer writes `0.0.0.0` into a new `.env` unless you pass `--local-only` (plain HTTP, for the home network only). |
| `SERVER_PORT` | `8080` | Port to listen on. |
| `PUBLIC_BASE_URL` | `http://localhost:8080` | The address people use to reach the box. Share links are built from it. It does not decide the cookie flags: the login cookie is `Secure` per request, see `TRUST_PROXY_HEADERS`. |
| `VOLUMES_WATCH_PATH` | `/Volumes` | macOS only: where external drives appear. Linux scans `/media/` and `/run/media/` and ignores this key. |
| `DRIVE_DATA_DIR` | `cloud_home_data` | Folder created on the drive for the database and files. A drive that already holds a `.cloud_home_marker` is preferred when several are plugged in. |
| `DEV_DRIVE_PATH` | unset | When no external drive is found, use this folder as the drive. Meant for development. |
| `MAX_UPLOAD_SIZE_MB` | `4096` | Largest single file that can be uploaded, in megabytes. |

An installed box (one with the `/opt/cloud_home/current` link) never uses `DEV_DRIVE_PATH` or `dev_drive`: when it finds no usable drive it waits, logs a warning, serves the web page and answers every API request with `503 DRIVE_UNAVAILABLE` until a drive appears. See [Installation](Installation), section "Prepare the external drive". A development run (started with `cargo run`) falls back to `DEV_DRIVE_PATH`, then to a `dev_drive` folder in its working directory, so that development works without a drive.

## Sign-in and accounts

| Key | Default | Meaning |
|---|---|---|
| `JWT_SECRET` | required | Secret that signs login tokens. Use a long random value, for example `openssl rand -base64 64`. The program refuses to start without it. Changing it signs everyone out. |
| `JWT_EXPIRES_IN_HOURS` | `168` | How long a login lasts (7 days). |
| `REGISTER_RATE_PER_IP_PER_HOUR` | `5` | In approval mode, accounts one address may request per hour. Above that the answer is "busy" (HTTP 429). |
| `PENDING_MAX` | `20` | In approval mode, the most requests that may wait at the same time. |
| `PENDING_EXPIRE_DAYS` | `14` | A request nobody decided in this many days is rejected automatically. |
| `FIREBASE_PROJECT_ID`, `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_APP_ID` | unset | Turn on "Continue with Google". Set all four (public values from the Firebase web app config, not secrets) or none; none means the button is off. The box keeps no Google secret: it only checks the signature of the token the browser gets from Firebase, using Google's public keys. Password login never depends on this, so keep at least one admin with a password. |
| `FIREBASE_KEYS_URL` | Google's address | Where to fetch Google's public signing keys. Only set it to use a mirror. |

## Administration

| Key | Default | Meaning |
|---|---|---|
| `ADMIN_PASSWORD` | empty | Shared password for the administrator endpoints and the Administration page. Empty switches those endpoints off (they answer 404). Even with the password, callers must come from the loopback or a private network address (the box itself, your home network, or an SSH tunnel to `127.0.0.1`). |
| `TRUST_PROXY_HEADERS` | `false` | Believe `X-Forwarded-For`, `X-Real-IP` and `X-Forwarded-Proto`. The last one decides whether the login cookie is `Secure`: only a request that arrives with `X-Forwarded-Proto: https` gets a `Secure` cookie, so plain `http://<lan-ip>:<port>` at home still signs in. Turn it on only behind your own reverse proxy; otherwise anyone could forge their address. With it on, the client address is the **last** `X-Forwarded-For` entry (the one your proxy added), then `X-Real-IP`, then the connection. Off behind a local proxy, every public visitor looks like `127.0.0.1`, so always turn it on behind nginx. See [Behind a reverse proxy](#behind-a-reverse-proxy-nginx). |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:3000` | Comma-separated browser origins allowed to call the API from another site, with cookies. The web app is served by the same program and does not need this. |

## Trash

| Key | Default | Meaning |
|---|---|---|
| `TRASH_RETENTION_DAYS` | `7` | Days a deleted item stays in the Trash. |
| `TRASH_CLEANUP_INTERVAL_HOURS` | `1` | How often expired items are removed for good. |

## Updates

These are the starting values. The System Update page can change mode, window and channel later (with `ADMIN_PASSWORD`), and the page's choice is stored and then wins over `.env`. See [Updates and rollback](Updates-and-rollback).

| Key | Default | Meaning |
|---|---|---|
| `UPDATE_MODE` | `manual` | `manual`: only tell you an update exists. `auto`: install it inside the window when no upload or download is running. |
| `UPDATE_WINDOW` | `03:00-05:00` | Local time range for automatic installs; may cross midnight. |
| `UPDATE_CHANNEL` | `stable` | `stable` or `beta` (beta also receives release candidates). |
| `UPDATE_CHECK_INTERVAL_HOURS` | `6` | How often to look for a new version, from 1 to 720. |
| `UPDATE_ROOT` | `/opt/cloud_home` | The install folder. Updates are only enabled when `current` in it is a symbolic link, as the installer sets it up. |
| `UPDATE_BASE_URL` | empty | For tests only: read releases from a mirror instead of GitHub. Leave empty. |

## Media

Videos get posters and durations, and videos a browser cannot play can be converted, with the optional program ffmpeg. See [Video and audio formats](Video-and-audio-formats).

| Key | Default | Meaning |
|---|---|---|
| `FFMPEG_PATH` | unset | Use this ffmpeg. Unset: look in `PATH`, `/opt/homebrew/bin`, `/usr/local/bin`, `/usr/bin`, then the copy installed from Settings (`$UPDATE_ROOT/ffmpeg/`). Having no ffmpeg is fine. |
| `TRANSCODE_ENABLED` | `false` | Allow converting videos the browser cannot play to H.264/AAC on request. Costs CPU and drive space, so it is off until you turn it on. |
| `TRANSCODE_MAX_JOBS` | `1` | How many conversions run at once, from 1 to 4. |

## Maps

The map in Photos is optional. Its browser keys are four ordinary settings in this same `.env` (on an installed box `/opt/cloud_home/.env`; the installer adds them as commented lines to a new file). Restart the service after you change them. With none set the program starts normally and Photos simply has no map; grouping photos by place still works. The program logs nothing about these settings; `GET /api/v1/maps/config` (signed in) lists the providers it has.

**Moving from maps.env.** Older versions read `~/.config/cloud_home/maps.env`. That file is no longer read (a breaking change). Copy its four `MAPS_*` lines into `/opt/cloud_home/.env`, restart, check the map, then delete the old file.

| Key | Meaning |
|---|---|
| `MAPS_GOOGLE_API_KEY` | Google Maps JavaScript API key. The browser needs it, so it is public to your family: restrict it in the Google console to your site's address (HTTP referrers). A box reached by a LAN address such as `http://192.168.1.20:8080` needs that exact origin in the list. |
| `MAPS_GOOGLE_MAP_ID` | Optional Google map ID (for advanced markers). |
| `MAPS_AMAP_KEY` | AMap (高德) JS API 2.0 key. Also visible to the browser; restrict it by domain in the AMap console. |
| `MAPS_AMAP_SECURITY_CODE` | AMap's security code. It never reaches the browser: the program adds it to AMap requests itself (`/maps/amap/service/...`). AMap counts as configured only when both its key and this code are set. |

Photo coordinates are never sent to any map provider by the program; the viewer's browser loads the map tiles and places the pins itself.

## Behind a reverse proxy (nginx)

To reach the box from outside your home over HTTPS, put a proxy in front and set `PUBLIC_BASE_URL=https://<your-domain>` and `TRUST_PROXY_HEADERS=true`. The proxy must write the real visitor address and must not limit uploads or buffer the live-update stream:

```nginx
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

Use `$remote_addr`, not `$proxy_add_x_forwarded_for`: the latter appends to what the visitor sent, so a client can put made-up addresses first. The box reads the last entry, so it would still be right, but `$remote_addr` leaves exactly one address in the header. The administrator endpoints need a caller on the box or a private network: from your home network use the HTTPS address, from anywhere else use `ssh -L 8080:127.0.0.1:<port> <user>@<lan-ip>` and open `http://127.0.0.1:8080`. The login cookie is `Secure` only for requests that arrive over HTTPS (through the proxy, which sets `X-Forwarded-Proto`), so signing in over plain `http://<lan-ip>:<port>` at home keeps working. If the first account stays `pending`, approve it through the tunnel with `ADMIN_PASSWORD`. All of it, step by step: [Installation](Installation#behind-a-reverse-proxy-nginx).

## Chat approvals

Every chat app runs at the same time: an app is on when its keys are set, and both Telegram and LINE can be set at once. There is no provider switch (`CHAT_PROVIDER` is no longer read). See [Chat approvals with Telegram](Chat-approvals-with-Telegram) and [Setup: Telegram](Setup-Telegram), and [Setup: LINE](Setup-LINE).

**Breaking:** the per-app keys apply from v0.5.0 (the next release). On v0.4.0 the box still reads `CHAT_PROVIDER` and `CHAT_BOT_TOKEN`, and LINE is not in it at all. When you update to v0.5.0 or later, rename `CHAT_BOT_TOKEN` to `CHAT_TELEGRAM_BOT_TOKEN` (or to `CHAT_LINE_CHANNEL_ACCESS_TOKEN` on a LINE box) and delete `CHAT_PROVIDER`. Until you do, chat stays off (links are kept):

```sh
sudo sed -i -e 's/^CHAT_BOT_TOKEN=/CHAT_TELEGRAM_BOT_TOKEN=/' -e '/^CHAT_PROVIDER=/d' /opt/cloud_home/.env
```

| Key | Default | Meaning |
|---|---|---|
| `CHAT_TELEGRAM_BOT_TOKEN` | empty | Telegram bot token from @BotFather. Telegram is on when it is set. |
| `CHAT_LINE_CHANNEL_ACCESS_TOKEN` | empty | LINE long-lived channel access token. LINE is on when this and the next two are all set. |
| `CHAT_LINE_RELAY_URL` | empty | The address of your LINE relay, `https://line.<your-domain>`. |
| `CHAT_LINE_RELAY_KEY` | empty | The same value as the relay's `BOX_KEY`. A secret. All three `CHAT_LINE_*` keys or none: a partial set stops the program at start and names the missing keys. |
| `CHAT_LANGUAGE` | `en` | Language of the messages sent to every chat app: `en`, `zh-Hans` or `zh-Hant`. |
| `CHAT_MASK_IDENTIFIERS` | `true` | Send emails and phone numbers to the chat masked (`a***@gmail.com`). `false` sends them in full. |
| `CHAT_ALERT_UPDATE` | `true` | Alert when a new version is available, with an Install now button. |
| `CHAT_ALERT_DRIVE` | `true` | Alert when the data drive is unplugged or plugged back in. |
| `CHAT_ALERT_DISK` | `true` | Alert when free space runs low. |
| `CHAT_ALERT_DISK_FREE_PERCENT` | `10` | Free space (1 to 99 percent) below which the low-space alert fires. |
| `CHAT_ALERT_ADMIN_AUTH` | `true` | Alert after repeated wrong administrator passwords. |

## Logging

| Key | Default | Meaning |
|---|---|---|
| `LOG_DIR` | `./logs` | Where log files go (a local disk, not the external drive). |
| `LOG_FORMAT` | `pretty` | Console format: `pretty` or `json`. Files are always JSON. |
| `LOG_LANGUAGE` | `en` | Language of the readable `message` in every log line: `en` or `zh-CN`. Only the message changes; `event`, `target`, `level`, `result` and all other fields stay English and identical, so queries keep working. |
| `LOG_FILE_ENABLED` | `true` | Write log files. |
| `LOG_MAX_SIZE_MB` | `1` | A log file is rotated at this size; one backup (`cloud_home.log.1`) is kept. |
| `RUST_LOG` | `cloud_home=info,http=info,audit=info,tower_http=warn` | Log filter in the standard `tracing` syntax. |
