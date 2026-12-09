# Photos by place and map: design spec (R-099)

Builds on `photos-spec.md` (R-077) and the Explore places of `collections-spec.md` (R-078). Strings: table J of `design/glossary.md`. Tokens: section "R-099" at the end of `design/system.md`.

**Mockup:** `design/mockups/media/photos-map.html`. Open from disk, or `cd design/mockups/media && python3 -m http.server 8091`. The bar on top switches device (Desktop, Phone 390), theme, language (English, 简体中文, 繁體中文), reduced motion and **State**. URL form: `?state=<name>&lang=&theme=light|dark&dev=desktop|phone&rm=1`. States: `date`, `place`, `place-end` (No location section), `map`, `map-zoom`, `map-panel` (cluster open), `map-leaf`, `map-intro` (first turn-on), `map-loading`, `map-error`, `map-offline`, `map-empty`, `lightbox` (info panel with the small map), `lightbox-map-off`, `lightbox-no-provider`, `no-provider` (toolbar without Map), `settings`, `settings-one`, `settings-off`, `settings-none-admin`, `settings-none-member`. Everything is clickable: segmented control, pins (zoom in, then photos panel), panel, a photo (lightbox), the small map (jumps to the Map view on that photo), Esc and a click on the backdrop (close the top layer), the Settings switch and provider choice. The map picture is original abstract artwork standing in for provider tiles; photos are generated landscapes.

**Thesis.** Place is another way to turn the same pages, not another app. One control chooses how the library is laid out (Date, Place, Map); the photographs stay the colour, the map is calm and quiet behind them. It is remembered by the thumbnail pins: a photograph with a small blue count, sitting on the map like a print laid on a table.

## 1. One control, three layouts (decision)

The requirement asks for *Group by: Date | Place* and a *Map* view. They are one choice (how the same photos are arranged), so the design is **one segmented control "View": By Date | By Place | Map** instead of a Group-by switch plus a second view switch. Fewer controls, one place to look, same meaning on every device.

| | Desktop (>= 1100) | Tablet (700 to 1099) | Phone (< 700) |
|---|---|---|---|
| Control | trailing end of the toolbar, segmented, 30 px high, segments min 56 px, labels only; the zoom control (Days, Months, Years) sits to its left **only in By Date** | same | under the large title, full width, 44 px high segments (touch target); zoom pill floats above the tab bar **only in By Date** |
| Persistence | By Date or By Place is remembered **per device** (`localStorage`, key `photos.view`); Date is the default. Map is **not** remembered: Photos always opens in a grid, so no map request starts without a deliberate tap | same | same |
| No provider configured | the segmented control has two segments; **Map does not exist** | same | same |

Keyboard: the control is a radio group (arrow keys move and select, Tab leaves). Menu bar equivalent for the future desktop shell: View, By Date / By Place / Map.

## 2. By Place (no map provider needed)

- Sections: **country** band (22/700, count at the end, 24 px above), then **city** sections with a sticky header (15/600, count 13/400, glass `--hdr-glass`, same behaviour as the day headers of `photos-spec.md` section 4). Countries and cities are sorted by **number of photos, highest first**; inside a city the **newest photo is first**.
- A photo with a country but no city (open sea, a village missing from the offline data) goes in a city-less section titled *Elsewhere in {country}*, sorted by count with the cities.
- The last section, always at the end, is **No Location**: header in `--text-2`, the hint "These photos have no GPS data." under it, then the photos. It is hidden when every photo has GPS.
- Rows, selection, ticks, the lightbox and the scrubber are identical to By Date. The lightbox's previous/next walks the photos in the order shown on screen (section by section, No Location last), so arrow keys never jump unexpectedly. The scrubber marks one stop per country (labels are the country's two-letter region code, 11/600, with the full country name in its bubble while dragging; the last stop has no label); the bubble names the country on commit only (as month on commit in By Date). Zoom (Days, Months, Years) is not shown in By Place: thumbnail row height uses the Days value.
- Place names come from the server in the UI language (backend gap 3). Without a map provider and with maps switched off everything here keeps working, because it needs no tiles.
- Empty: no photo has GPS and the library is not empty: the By Place view shows only the **No Location** section (nothing hides). The Map segment shows its own empty card (section 6).

## 3. Map view

**Anatomy (desktop).** The map fills the content area under the toolbar. Over it, all glass (`--glass-pop`, 16 px blur, `--sh-1`): top-start the breadcrumb chip (appears after the first zoom, shows the parent place, click zooms out), top-end the zoom group (+ and minus, 36 px) with *Show All Photos* under it, bottom-start the provider's attribution (provider's own element, kept visible and unmodified, never smaller than the provider's minimum, never covered); on phone, while the sheet is open, the attribution moves up to sit 8 px above the sheet (Apple HIG maps.md: keep the legal link visible, positioned by the lowest custom element), bottom-start above it the **"{n} photos have no location"** chip (opens those photos in the panel). The panel (section 4) opens at the end side and the zoom group moves left of it.

**Pins.** A pin is the **newest photo of the cluster** as a rounded square (12 px radius) with a 2 px white ring, a 1 px hairline `--pin-hair`, and shadow `--pin-shadow`; the photograph is the contrast, the ring is not relied on. Sizes: 1 photo 44 px, 2 to 9 photos 48 px, 10 to 99 photos 56 px, 100 or more 64 px (44 px is also the touch target). A cluster has a 24 px count badge on its top-end corner (12/600 white on `#0071e3`, 4.70:1, ringed white) and a stacked second edge behind the thumbnail so it reads as "more than one". The pin of the open cluster has a 3 px `--accent-fill` ring. Hover scales 1.06 in `--d1`, press .97; a name label (12/600, glass) shows under a hovered or focused pin.

**Clustering (client side, in the UI).** Screen-space grid with 80 px cells (60 px on phone): all photos in one cell merge; the pin sits at the mean position of its photos; recalculated after pan and zoom ends (not during), at most 60 pins drawn. Coordinates are used only in the browser to place pins; the provider only draws tiles (section 7).

**Click, tap or Enter on a pin.**
1. Photos can be separated by zooming: fit the cluster's bounds with 64 px padding, animate `--d2` with `--ease-io` (the old pins fade out, the new ones fade in), push one step on a small history so Back or the breadcrumb chip returns.
2. Photos cannot be separated (all within about 25 m, or the provider is at maximum zoom): open the **photos panel**.
Right-click or long-press on a pin: menu *Zoom In*, *Show {n} Photos* (opens the panel directly, the same keyboard and touch path), *Select*. Double-click zooms in one level. Click on empty map does nothing; a drag pans; wheel and pinch zoom; keyboard: arrows pan, `+` and `-` zoom, Home shows all.

**Accessibility of the map.** The map is a region labelled "Map of your photos". The pins are real buttons in a group, ordered by photo count (highest first), each labelled "{place}, {n} photos"; after every zoom a polite live region says "{n} places in view". The **By Place view is the full accessible alternative** to the map (same photos, no pointer needed). Pan and zoom have buttons and keys, never gestures only (rule 7).

## 4. Photos panel (a cluster opened "in the grid")

Desktop and tablet: a floating card at the end side, 14 px from the edges, 368 px wide, radius `--r-l`, `--glass-pop` with 28 px blur, `--sh-3`; header = place name (17/600) with count, close button (32 px, 44 px on touch); body = square thumbnails, three columns, 3 px gaps, newest first. Slides in 24 px and fades in `--d2`. Phone: a bottom sheet with a grabber, 56 % high (drag to full height, swipe down or the close button closes), same content. Selection works as in the grid (tick, Shift, Cmd/Ctrl, long-press menu with *Select* first), a photo opens the lightbox with previous/next limited to the cluster. Close: the close button, Esc, a click on the map outside it (the pin stays ringed until closed; a click on empty map closes). Nothing else on the map blocks: pins stay clickable behind it, a click on another pin swaps the panel.

## 5. Lightbox: place and small map

Info panel (`photos-spec.md` section 8) gets a **Place** block under the camera rows: place name (17/600) with city and country under it (13/400), then a **160 px high map** (panel width minus 32 px, 12 px radius) with the photo's own thumbnail as a 36 px pin at the centre, zoom level 14. Under it the coordinates in decimal degrees with N/S and E/W (13/400 tabular) and the link *Open in Map*. The small map is **not interactive** (no pan or zoom); the whole map is one button: *Open in Map* closes the lightbox, switches to Map at the photo's cluster with its panel open. The lightbox is dark in both themes, so the small map always uses the dark map style (documented exception to "follows light/dark"; the Map view itself follows the theme).

| Situation | What the block shows |
|---|---|
| GPS, provider configured, map on | place text, small map, coordinates, *Open in Map* |
| GPS, provider configured, map off | place text, a quiet card "See where your photos were taken" with button *Show on Map*, which opens the first-time card of section 6; no tile request |
| GPS, no provider configured | place text and coordinates only, no map block, nothing greyed out |
| No GPS | the whole Place block is absent |
Phone: the same block inside the info sheet (56 % high), map 160 px, targets 44 px.

## 6. First turn-on, states

**First turn-on (privacy).** Pressing *Map* while the setting is off shows a centred card on a blurred, tile-less map picture: 64 px map glyph tile, title "See where your photos were taken", the **one-sentence privacy note** in a quiet inset box, "By Place keeps working without the map." and two buttons: *Not Now* (back to the grid) and **Turn On Map** (primary; turns the setting on, loads the provider). **No request to the provider is made before Turn On.** The same sentence sits under the switch in Settings.

> "Your browser loads the map from {provider}, which can see the area you look at; Cloud Home never sends the locations of your photos to anyone." ({provider} is the chosen provider's name.)

| State | Design |
|---|---|
| Loading | the map area shows the tile-less skeleton (48 px grid on `--map-land`, shimmer 1.4 s, flat under reduced motion), a chip "Loading map…" (`role=status`); pins appear when the provider reports ready and the points have loaded (they may arrive first: then pins show on the skeleton) |
| Populated | section 3 |
| Empty (no photo has GPS) | centred card, location glyph, "No photo has a location yet", "Photos taken with location turned on appear here."; no pins, no chips |
| Error (provider failed to load: key rejected, blocked, quota) | centred card with a warning tile, "The map can't be shown", text with next steps (check connection, ask an administrator to check the map key, "You can still browse by place"), buttons *Browse by Place* and **Try Again**. The photos are never lost; By Place and By Date keep working |
| Offline | amber strip under the toolbar (as in photos-spec): "You're offline. The map background can't load, but your photos are still here."; tile-less grey picture, pins stay, panel and lightbox work from cache |
| Selection | pins have no selection state; a photo selected inside the panel shows the tick and the usual action bar over the panel header (same as the grid) |
| Drag and drop | dropping files on the map area shows the same upload overlay as the grid (photos go to the Photos folder); pins are not drop targets |
| No provider configured | **Map is absent** from the control; Settings explains (section 8) |

## 7. Provider interface (UI), privacy, China

- One small interface per provider: `load(): Promise`, `create(element, { theme, lang, center, zoom }): MapHandle`; `MapHandle`: `fitBounds(points, padding)`, `setCenter`, `setZoom`, `setTheme`, `setLang`, `project(lat, lng): {x, y}`, `on('moveend' | 'zoomend', fn)`, `destroy()`. The UI **draws the pins and clusters itself as DOM** over the provider's canvas using `project`, so one pin design serves every provider (Apple Maps / MapKit JS is added later behind the same interface, deferred until the developer membership is active).
- **Leaving a screen destroys the map** (rule 5): `destroy()` on leaving Photos or switching to a grid; nothing keeps loading tiles.
- Light and dark: Google `colorScheme`, AMap `mapStyle` (`amap://styles/dark` or normal); language: Google `language` (`en`, `zh-CN`, `zh-TW`), AMap `lang` (`en`, `zh_cn`; AMap has no Traditional labels, so 繁體中文 shows Simplified map labels: a provider limit, to be mentioned in the setup page).
- **Coordinate systems.** EXIF is WGS-84. AMap (and Google's map inside mainland China) draw on GCJ-02, so a raw WGS-84 pin is off by up to a few hundred metres. The conversion lives **in the provider adapter** (`toProviderCoords(lat, lng)`), applies only inside the mainland-China box and never to Hong Kong, Macau or Taiwan, and the `project` result is what the pins use. Test with a known point in Beijing (a pin must sit on the same building in the satellite and the street layers).
- **Keys and secrets** never appear in the mockup or the UI source. The browser key arrives from the server at run time (backend gap 1); AMap's security code stays on the server behind a proxy.

## 8. Settings: Photos group

A new group **Photos** on the Settings page (after Sign-in methods): one card.
- With at least one provider configured: row **Show photos on a map** (switch, 51 x 31 px, 44 px row), row **Map provider** (a two-segment control *Google Maps | AMap* when both are configured; a read-only line "This Cloud Home uses {provider}." when one), and under the card the footnote = the privacy sentence followed by "By Place works without maps." (13/400 `--text-2`). The provider choice is stored per account (backend gap 4) and applies on every device.
- No provider configured: a card with a map glyph tile, **"No map provider is set up"** and text by role. Member: "Ask an administrator to add one. Your photos can still be grouped by place." Administrator: "Add a map key on your Cloud Home. The setup guide lists the steps. Your photos can still be grouped by place." with the button **Open Setup Guide** (links to the Setup page of R-100). The footnote repeats nothing here.
- Turning the switch off keeps By Place; the Map segment then shows the first-time card again when pressed.

## 9. Motion, accessibility, responsive

- Motion: pin hover .18 s; zoom between levels `--d2` `--ease-io` (old pins fade, the map art scales 2.4 times around the pin); panel 24 px slide (sheet 40 px rise) `--d2`; skeleton shimmer 1.4 s. Reduced motion: zoom jumps without scaling, panel fades only, shimmer off, pin hover scale off.
- Contrast: badge 4.70:1; text on glass chips >= 4.5:1; map attribution 11 px `--text-2` on `--glass` (4.5:1 or better light and dark; in the provider's own element the provider's colours apply). Pins use photographs plus ring, hairline and shadow, never colour alone; the count is text. Focus ring 3 px `--focus`, offset 6 px on pins.
- Touch: all controls 44 px (pins from 44 px up, zoom buttons 44 px on phone, panel close 44 px). Phone map has the zoom group at the bottom end, the no-location chip at the bottom start, the sheet covers the lower 56 %.
- Rules applied (owner rules 2026-12-06): 1 direct manipulation (pins, panel photos, small map are things you act on, with right-click and long-press menus), 2 global actions never hide (Upload and New folder stay in the toolbar and phone `+` in every view), 3 click away (backdrop closes lightbox, click on empty map closes the panel, Esc top layer first), 4 show what will happen (the first-time card says what is loaded and by whom before anything is requested), 5 nothing runs out of sight (map destroyed on leave, no autoplay), 6 same gesture everywhere (selection in the panel is the grid's), 7 keyboard and touch equivalents (section 3, 4).

## 10. Backend gaps (the current `/docs` does not give this)

1. **`GET /maps/config`** (authenticated): `{ "providers": [{ "id": "google" | "amap", "browser_key": "…" }] }` empty when `maps.env` is missing. The browser key is public by nature; AMap's security code is not returned: it goes through a server proxy path the config names.
2. **`GET /photos/locations`**: all geotagged photos of the **calling account only**: compact `{ "ids": [], "lat": [], "lng": [], "taken": [] }` (about 30 bytes a photo, 20,000 photos is under 1 MB; ETag). Needed for clustering without paging the whole library.
3. **`GET /photos/places`**: country, city, count and newest photo id (for the section headers, the scrubber and the sort by count), names localized to the UI language (`Accept-Language`), plus a filter on `GET /photos` (`place=` and `no_location=1`). Photos need `country`, `city` on the item. Localized names for Traditional (zh-Hant) need their own data.
4. **Per-account maps preference** (`map_enabled`, `map_provider`) in the account settings, so the choice follows the person across devices.
5. Photo item: `lat`, `lng` (owner only) for the lightbox, or fetch with the photo's info call.
6. A way for the UI to tell "no provider configured" from "not loaded yet" (empty `providers`, gap 1).

## 11. Open questions for the owner (defaults used)

1. **One control or two?** Default: one "View" control (By Date, By Place, Map) instead of a Group-by switch plus a map switch. Say if you want them separate.
2. **Is Map remembered?** Default: no. Only By Date or By Place is remembered per device; Photos always opens as a grid so no provider is contacted unasked.
3. **Where is the maps choice stored?** Default: per account (follows you to other devices), which needs backend gap 4; per device would not.
4. **Provider choice when both exist and nothing is chosen:** default Google Maps, except when the interface language is 简体中文, where AMap is the default.
5. **The first-time card:** default is a card inside the Map view (no dialog), repeating the Settings sentence. The sentence is the same everywhere.
6. **Traditional Chinese on AMap** shows Simplified labels (provider limit). Default: accept and mention it in the setup page.
7. **Coordinates in the info panel:** default shown as decimal degrees (no copy button) to the owner of the photo only. Say if you would rather hide them.
