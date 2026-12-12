<!-- Generated from manager-site/src/build/setup/ by `bun run build:wiki`. Edit the source, not this file. -->

# Maps: where your photos were taken

*Works today.* Approved by [A-016](https://report.cia1099.cloudns.ch/decisions/#A-016), [R-099](https://report.cia1099.cloudns.ch/requirements/#R-099).

Photos has a Map view that shows where pictures were taken, and a By Place grouping. By Place needs nothing. The Map needs a browser key from a map provider (Google Maps or AMap), kept in one small file on the box. This page tells you what to get, where to put it and how to check it. The box and its tests were run against stand-in map services only; a run with your real keys has not been done yet, so wherever a step below could not be confirmed live it says so.

## What it is for, what it costs, and what stays private

- The Map view shows your photos as pins on a map, and a place card with directions when you click a spot. With no provider configured, Photos has no Map view at all, but By Date and By Place work as always.
- Your browser, not the box, loads the map from the provider and places the pins itself. The box never sends photo coordinates to any third party. The provider does see the area you look at and any spot you click for its name or directions. Before the map is first turned on, Photos says this in one sentence and asks.
- Google Maps may bill for map loads beyond its free monthly allowance, and needs a billing account. The owner approved using it in [A-016](https://report.cia1099.cloudns.ch/decisions/#A-016). Set a budget alert in the Google Cloud console. Directions open the provider’s own website or app through a plain link, so no paid directions service is used.
- Apple Maps is only offered as a Directions link on Apple devices, with no key. An embedded Apple map is not built (it waits for an active Apple Developer membership).

## Get it from the provider

### 1. Google Maps: a browser key

In the Google Cloud console, enable the Maps JavaScript API and create an API key. Optionally create a Map ID (it enables advanced markers; without one the page uses Google’s demo Map ID, which is what lets dark mode work).

This key is handed to every browser that opens Photos, so anyone using the box can see it. That is normal for a browser key, and it is why you must restrict it: under Application restrictions choose Websites (HTTP referrers) and list the exact origins people open the box from, with a path wildcard, for example `http://box.local:8080/*`. A pattern needs the scheme, the host and the port if there is one.

Do not list a LAN address that the router hands out automatically (for example `192.168.1.20`): it can change, and the map then stops working. Use a name that stays put, such as the `.local` name of the box (`http://box.local:8080/*`), or reserve a fixed address for the box in your router and list that. List one entry per way people open the box (name or address, `http` or `https`).

Entries for the box address (the `http://` scheme is optional in Google’s list, the port and the `/*` are not): `127.0.0.1:8080/*` and `localhost:8080/*` for opening the box on the machine it runs on, and `<name>.local:8080/*` for the box’s own name on your network (replace `<name>` and `8080` with yours). The bare name needs its own entry: `*.<name>.local:8080/*` does not match `<name>.local`, because the wildcard needs at least one label before the dot.

### 2. AMap (高德): a key and a security code

In the AMap open platform console, create an application and add a Web (JS API) key for JS API 2.0. AMap then shows two values: the key, and the security code (jscode).

The key goes to browsers like Google’s. The security code is a secret: it stays on the box, and the box adds it to AMap web-service calls through its own proxy at `/api/v1/maps/amap/service` (signed-in users only, fixed target `restapi.amap.com`). It never reaches the page. AMap counts as set up only when both the key and the security code are in the file.

AMap restricts a key by a domain whitelist that you set on the key in the AMap console, not by a referrer pattern. Add the host people open the box from; the same advice applies: a stable name or a reserved address, not one from the router’s automatic list. How AMap writes a port in that list was not verified.

## Put it on the box

Create `~/.config/cloud_home/maps.env` on the computer that runs the box, and lock it: `mkdir -p ~/.config/cloud_home`, create the file, then `chmod 600 ~/.config/cloud_home/maps.env`. The mode matters: if anyone but you can read the file, the box ignores the whole file, so a key that others can read is never used.

```sh
MAPS_GOOGLE_API_KEY=<your-google-browser-key>
MAPS_GOOGLE_MAP_ID=<optional-google-map-id>
MAPS_AMAP_KEY=<your-amap-key>
MAPS_AMAP_SECURITY_CODE=<your-amap-security-code>
```

- `MAPS_GOOGLE_API_KEY`: the Maps JavaScript API browser key. Google counts as set up when this is present.
- `MAPS_GOOGLE_MAP_ID`: optional, for advanced markers.
- `MAPS_AMAP_KEY`: the AMap JS API 2.0 browser key.
- `MAPS_AMAP_SECURITY_CODE`: the AMap security code (jscode), used by the box only. Needed together with the key.

Use only the providers you want and leave the other lines out. Blank values count as missing. Unlike the other settings files, the box reads this one itself, so you do not load it into the environment. It reads the file when it starts: restart the box after every edit.

If the file is missing, the box starts normally and there is simply no map. If it cannot be parsed, the box ignores it. Do not paste the keys into a chat, an issue or a report.

For the installed service the file is read from the service user’s home folder, which on Linux is `/opt/cloud_home`: that is `/opt/cloud_home/.config/cloud_home/maps.env`, owned by the `cloudhome` user, mode 600. This follows from how the box finds the file (`$HOME`) and from how the installer creates the user; it has not been tried on a real install, and on macOS it was not checked at all. See also [Settings files and how to load them](Setup-Env-files).

> **Keep it secret.** Never paste a token, secret or key into a chat, a GitHub issue, a report or the repository. Those places are public or kept forever. The only place for it is the file on the box, readable by you alone.

## Check it works

### 1. Read the start-up log

After the restart the log has one line at info level: `maps.config_loaded` (“Map providers loaded from the maps.env file”). If you see `maps.config_unsafe_mode` or `maps.config_unreadable` instead, see the table below.

### 2. Open Photos

Sign in and open Photos. The view switch now has three choices: By Date, By Place and Map. Choose Map: a card asks “See where your photos were taken”, with Turn On Map and Not Now. Choose Turn On Map, and the map loads with your geotagged photos as pins. Nothing is loaded from a provider before you do.

The choice is remembered on this device only, so another phone or browser asks again.

### 3. Settings

In Settings, under Photos, the switch “Show photos on a map” appears. With both providers configured there is also a “Map provider” choice (Google Maps or AMap); with only one configured, that one is used and Settings says which. With none configured it says “No map provider is set up”.

The provider choice belongs to your account: it is saved on the box and follows you to your other phones and browsers. (The “Turn On Map” consent above stays per device.)

When both are configured and you have not chosen, Google Maps is used, except AMap when the interface language is 简体中文. Once you choose, your choice wins whatever the language.

AMap map labels stay in Simplified Chinese even when the interface is 繁體中文: this is a limit of the provider, not a setting you can change.

### 4. Ask the box which providers it has

While signed in, open `http://<box-address>:8080/api/v1/maps/config` in the same browser (or use curl with a Bearer token). It lists only the configured providers, with their browser keys. The AMap security code is never in this answer. An empty `providers` list means no map.

```sh
curl -H "Authorization: Bearer <token>" http://<box-address>:8080/api/v1/maps/config
```

## If it fails

**Photos has no Map view, and Settings says “No map provider is set up”**

No provider is configured. Check that the file is at `~/.config/cloud_home/maps.env` of the user who runs the box, that the box was restarted after the edit, and the log line (`maps.config_loaded`, or one of the two messages below). For AMap, both the key and the security code must be present. Meanwhile By Place works: it needs no key.

**The log says `maps.config_unsafe_mode`**

The file can be read by someone besides you, so the whole file was ignored (warn level). Run `chmod 600 ~/.config/cloud_home/maps.env` and restart.

**The log says `maps.config_unreadable`**

The file could not be read or parsed, so it was ignored (warn level). Write one `NAME=value` per line, no spaces around the equals sign, and close any quote you open.

**Only one provider is listed, or there is no choice in Settings**

Google needs `MAPS_GOOGLE_API_KEY`. AMap needs both `MAPS_AMAP_KEY` and `MAPS_AMAP_SECURITY_CODE`; a missing or blank security code leaves AMap out. Look at `/api/v1/maps/config` to see what the box has.

**A grey or blank Google map, or a Google message about the key or the page**

Usually the key’s HTTP referrer list does not match the address in your browser bar (wrong host, a changed LAN address, `http` versus `https`, a missing port), or the Maps JavaScript API is not enabled for the key, or billing is not set up. Google writes the reason into the browser’s developer console. Fix the key in the Google Cloud console; changes can take a few minutes. Not verified against real Google.

**A blank AMap map, or a map without names**

Check that `MAPS_AMAP_SECURITY_CODE` is set (it must belong to the same key), that the host you open the box from is in the key’s domain whitelist, and that the key is the Web (JS API) type. Not verified against real AMap.

**“The map can’t be shown”**

The page could not load the provider’s script: you are offline, a content blocker stopped it, or the provider cannot be reached from this network (Google Maps is often blocked in mainland China; AMap needs access to `webapi.amap.com`). Press Try Again, or choose By Place, which still works.

**The place card has no name or address (“The address couldn’t be found”)**

The address lookup is done by the provider in the browser. For AMap it goes through the box’s proxy, which answers 404 when AMap is not configured, 400 for an invalid path and 502 when the box cannot reach AMap. The photos and pins still work.

Back to [Setup](Setup).
