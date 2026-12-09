<!-- Generated from manager-site/src/build/setup/ by `bun run build:wiki`. Edit the source, not this file. -->

# Maps: where your photos were taken (coming)

*Coming: not built yet.* Approved by [R-099](https://report.cia1099.cloudns.ch/requirements/#R-099).

> **Coming, not built yet.** Requirement R-099 is planned and not built. This page will be completed, with the final setting names and a check, when the feature ships. Grouping photos by place will work without any map key; only the map itself needs one.

Photos will get a map view and a grouping by place. The map needs a key from a map provider (Google Maps or AMap first; Apple Maps later). This page lists what you will be asked for, so you can prepare. Nothing here works yet, and every setting name below is a placeholder.

## What it is for, and what stays private

- The map shows your photos as pins on a map. Only the browser of the person looking loads the map tiles from the provider and places the pins itself.
- The box never sends photo coordinates to any third party. Settings will say this in one sentence before the map is first turned on.
- The map only appears once you have configured at least one provider. Apple Maps waits until the Apple Developer membership is active again.

## Get it from the provider

### 1. Google Maps: a browser key

A key for the Maps JavaScript API, created in the Google Cloud console. A browser key is visible to anyone who opens the page, so it must be restricted to your own addresses (HTTP referrer restriction). Google may bill for map loads, so watch the usage limits; using it will need your approval first.

Restrict it to the addresses you open the box from. Like Firebase, a bare IP address on your home network is often not accepted as a referrer: open the box by a name instead.

### 2. AMap (高德): a key and a security code

AMap gives a web key and a security code. The key may be in the page like Google’s; the security code is a secret and stays on the box, used through a server-side proxy, never in the page.

## Put it on the box

Save it in a file only you can read: `~/.config/cloud_home/maps.env`. Create the folder and lock the file with `mkdir -p ~/.config/cloud_home` then `chmod 600 ~/.config/cloud_home/maps.env` (mode 600 means “you can read and write it, nobody else can do anything”).

The setting names are not fixed yet. Expect one line per value, something like this (placeholders, not final):

```sh
<to-be-fixed: Google Maps browser key>=<your-browser-key>
<to-be-fixed: AMap key>=<your-amap-key>
<to-be-fixed: AMap security code>=<your-amap-security-code>
```

The box starts normally without this file. How to load it is the same as for the other files: see [Settings files and how to load them](Setup-Env-files).

> **Keep it secret.** Never paste a token, secret or key into a chat, a GitHub issue, a report or the repository. Those places are public or kept forever. The only place for it is the file on the box, readable by you alone.

## Check it works

To be written when the feature ships. Expect: a Map view in Photos, and, when both providers are configured, a choice between them in Settings.

## If it fails

To be written when the feature ships.

Back to [Setup](Setup).
