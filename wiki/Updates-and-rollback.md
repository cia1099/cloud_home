# Updates and rollback

Cloud Home is one program: the server and the web app are built together, installed together and rolled back together. An update replaces both.

## How an update works

1. The box checks the GitHub releases every `UPDATE_CHECK_INTERVAL_HOURS` hours (6 by default).
2. It downloads the release manifest and its signature and verifies the **minisign signature against a public key compiled into the program**. A tampered manifest, or one signed with another key, is refused before anything is read from it. The package must also match the SHA-256 and size in the manifest.
3. Only newer versions are offered; the box never goes down to an older version by itself.
4. Before the switch the box runs the new program's self test, which also checks the embedded web app. Then it backs up the database, switches the `current` link and restarts.
5. If the new version cannot start or keeps crashing before it has run stably for 2 minutes, the box goes back to the previous program **and** restores the database backup taken before the update. A version that was rolled back is not installed again automatically.

The previous version is kept next to the current one (`/opt/cloud_home/versions/`), and the database backups are in `backups/` on the data drive (the last two are kept).

## Installing an update

- **System Update page** (any signed-in, approved member): shows the installed version and, when there is one, **Update available** with an **Install Update** button, plus a **Check now** button. Changing the mode, the time window or the channel, and forcing an install while other members are transferring files, ask for `ADMIN_PASSWORD` and only work from the box itself or your home network.
- **From the chat**: the update alert has an **Install now** button ([Chat approvals with Telegram](Chat-approvals-with-Telegram)).
- **Automatic**: set the mode to `auto`. The update then installs inside the update window (`03:00-05:00` local time by default) and only when no upload or download is running.

An install started while transfers are running asks for confirmation first. Browser tabs that were open during an update notice the new version and offer to reload; a running upload or download is never interrupted.

## Channels

`stable` receives stable releases. `beta` also receives release candidates (`-rc`), which are published as pre-releases. Releases are tagged `vX.Y.Z`; candidates `vX.Y.Z-rc.N`.

## What a rollback costs

The database is restored to the state before the update, so anything written during the first 2 minutes of the new version is lost. That only happens when the new version crashes repeatedly.

## Limits

- Updates need the install layout the installer creates ([Installation](Installation)): a development copy started with `cargo run` never updates itself.
- The service manager must restart the program whenever it exits, including exit code 0 (the installer sets `Restart=always` for systemd and `KeepAlive` for launchd). That restart is how the new version starts.
- Unix only (the switch uses symbolic links).
