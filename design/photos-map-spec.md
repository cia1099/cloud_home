# Photos by place and map: design spec (R-099)

Builds on `photos-spec.md` (R-077) and the Explore places of `collections-spec.md` (R-078). Strings: table J of `design/glossary.md`. Tokens: section "R-099" at the end of `design/system.md`.

**Mockup:** `design/mockups/media/photos-map.html`. Open from disk, or `cd design/mockups/media && python3 -m http.server 8091`. The bar on top switches device (Desktop, Phone 390), theme, language (English, 简体中文, 繁體中文), reduced motion and **State**. URL form: `?state=<name>&lang=&theme=light|dark&dev=desktop|phone&rm=1`. **Split view (CHG 2026-12-10, section 13), states:** `map` (world), `map-zoom`, `map-pin` (pin clicked: grid highlighted, docked place card), `map-cluster`, `map-hover` (pin and photos lit by hover), `map-select`, `map-select-outside` (selected photos outside the area), `map-marquee` (drag box), `map-trashed` (Undo toast), `map-area-empty`, `map-loading`, `map-error`, `map-offline`, `map-empty`, `map-intro`, phone only: `map-sheet-collapsed`, `map-sheet-half`, `map-sheet-full`, `map-sheet-selection`. **Place card (section 12, now docked in the grid pane):** `card-spot` (empty point near photos), `card-spot-empty` (no photos near), `card-loading`, `card-fail`, `card-offline`; in the lightbox (floating card, unchanged): `card-lightbox`, `card-lightbox-map-off`, `card-lightbox-no-provider` (switch to Phone 390 to see the `geo:` Directions). Clicking *Directions* in the mockup shows the link it would open instead of leaving the page. Earlier states: `date`, `place`, `place-end` (No location section), `lightbox` (info panel with the small map), `lightbox-map-off`, `lightbox-no-provider`, `no-provider` (toolbar without Map), `settings`, `settings-one`, `settings-off`, `settings-none-admin`, `settings-none-member`. The mockup is mouse- and keyboard-live: pins (click, Cmd/Shift-click), grid photos (click, Cmd/Shift-click, drag box, hover), the divider (drag or arrow keys), the sheet grabber (drag or click or Up/Down), *Select All in This Area*, trash with Undo, Esc, Cmd/Ctrl+A. Also clickable: the segmented control, a photo (lightbox), the small map (jumps to the Map view on that photo), Esc and a click on the backdrop (close the top layer), the Settings switch and provider choice. The map picture is original abstract artwork standing in for provider tiles; photos are generated landscapes.

**Thesis.** Place is another way to turn the same pages, not another app. One control chooses how the library is laid out (Date, Place, Map); the photographs stay the colour, the map is calm and quiet behind them. With the split view the map and the grid are one conversation: what you point at on one lights up on the other. It is remembered by the thumbnail pins: a photograph with a small blue count, sitting on the map like a print laid on a table.

## 1. One control, three layouts (decision)

The requirement asks for *Group by: Date | Place* and a *Map* view. They are one choice (how the same photos are arranged), so the design is **one segmented control "View": By Date | By Place | Map** instead of a Group-by switch plus a second view switch. Fewer controls, one place to look, same meaning on every device.

| | Desktop (>= 1100) | Tablet (700 to 1099) | Phone (< 700) |
|---|---|---|---|
| Control | trailing end of the toolbar, segmented, 30 px high, segments min 56 px, labels only; the zoom control (Days, Months, Years) sits to its left **only in By Date** | same | under the large title, full width, 44 px high segments (touch target); zoom pill floats above the tab bar **only in By Date** |
| Persistence | By Date or By Place is remembered **per device** (`localStorage`, key `photos.view`); Date is the default. all three views are remembered, **Map included** (owner answer 2026-12-11, Q-R099-designer-2/R-105): Photos reopens the Map at the same position and zoom (`photos.view` = `map`, plus `photos.map` for centre and zoom). If maps are unavailable (no provider, maps switched off, device or network cannot load them) it opens By Date instead, without an error. The map only loads tiles once Photos is open on it, and the Settings switch stays the way to stop all map requests | same | same |
| No provider configured | the segmented control has two segments; **Map does not exist** | same | same |
| **Map is a split view** (CHG 2026-12-10) | map and photo grid side by side (section 13.1) | side by side when the content is at least 720 px wide, else sheet | map on top, grid in a draggable sheet |

Keyboard: the control is a radio group (arrow keys move and select, Tab leaves). Menu bar equivalent for the future desktop shell: View, By Date / By Place / Map.

## 2. By Place (no map provider needed)

- Sections: **country** band (22/700, count at the end, 24 px above), then **city** sections with a sticky header (15/600, count 13/400, glass `--hdr-glass`, same behaviour as the day headers of `photos-spec.md` section 4). Countries and cities are sorted by **number of photos, highest first**; inside a city the **newest photo is first**.
- A photo with a country but no city (open sea, a village missing from the offline data) goes in a city-less section titled *Elsewhere in {country}*, sorted by count with the cities.
- The last section, always at the end, is **No Location**: header in `--text-2`, the hint "These photos have no GPS data." under it, then the photos. It is hidden when every photo has GPS.
- Rows, selection, ticks, the lightbox and the scrubber are identical to By Date. The lightbox's previous/next walks the photos in the order shown on screen (section by section, No Location last), so arrow keys never jump unexpectedly. The scrubber marks one stop per country (labels are the country's two-letter region code, 11/600, with the full country name in its bubble while dragging; the last stop has no label); the bubble names the country on commit only (as month on commit in By Date). Zoom (Days, Months, Years) is not shown in By Place: thumbnail row height uses the Days value.
- Place names come from the server in the UI language (backend gap 3). Without a map provider and with maps switched off everything here keeps working, because it needs no tiles.
- Empty: no photo has GPS and the library is not empty: the By Place view shows only the **No Location** section (nothing hides). The Map segment shows its own empty card (section 6).

## 3. Map view

**Anatomy (desktop).** The map fills its pane of the split view (section 13.1), under the toolbar. Over it, all glass (`--glass-pop`, 16 px blur, `--sh-1`): top-start the breadcrumb chip (appears after the first zoom, shows the parent place, click zooms out), top-end the zoom group (+ and minus, 36 px) with *Show All Photos* under it, bottom-start the provider's attribution (provider's own element, kept visible and unmodified, never smaller than the provider's minimum, never covered); on phone, while the sheet is open, the attribution moves up to sit 8 px above the sheet (Apple HIG maps.md: keep the legal link visible, positioned by the lowest custom element), bottom-start above it the **"{n} photos have no location"** chip (opens those photos in the panel). The grid pane (section 13) sits at the end side; the zoom group stays at the top end of the map pane.

**Pins.** A pin is the **newest photo of the cluster** as a rounded square (12 px radius) with a 2 px white ring, a 1 px hairline `--pin-hair`, and shadow `--pin-shadow`; the photograph is the contrast, the ring is not relied on. Sizes: 1 photo 44 px, 2 to 9 photos 48 px, 10 to 99 photos 56 px, 100 or more 64 px (44 px is also the touch target). A cluster has a 24 px count badge on its top-end corner (12/600 white on `#0071e3`, 4.70:1, ringed white) and a stacked second edge behind the thumbnail so it reads as "more than one". The pin of the open cluster has a 3 px `--accent-fill` ring. Hover scales 1.06 in `--d1`, press .97; a name label (12/600, glass) shows under a hovered or focused pin.

**Clustering (client side, in the UI).** Screen-space grid with 80 px cells (60 px on phone): all photos in one cell merge; groups whose pins would overlap (56 px plus badge) are merged too, until none do (R-125 review); the pin sits at the mean position of its photos; recalculated after pan and zoom ends (not during), at most 60 pins drawn. Coordinates are used only in the browser to place pins; the provider only draws tiles (section 7).

**Click, tap or Enter on a pin, a cluster or an empty point (CHG 2026-12-09, extended 2026-12-10).** It highlights the pin's photos in the grid and scrolls the grid to them (section 13.4) and opens the **place card** docked above the grid (section 12, 13.6); nothing zooms by itself, so one click always answers "what is here". Zooming stays one step away: the card's *Zoom In* button (clusters only), double-click or double-tap on the pin (fit the cluster's bounds with 64 px padding, `--d2` `--ease-io`, old pins fade out, new ones fade in, a small history so Back or the breadcrumb chip returns), the zoom buttons, wheel and pinch. Photos that cannot be separated (within about 25 m, or maximum zoom) have no Zoom In.
Right-click or long-press on a pin: menu *Zoom In*, *Select These Photos* (selects the pin's photos in the grid, the touch and keyboard path of Cmd/Shift-click, section 13.5). A click on empty map drops the spot marker and opens the card for that point (section 12.2); a drag pans; wheel and pinch zoom; keyboard: arrows pan, `+` and `-` zoom, Home shows all.

**Accessibility of the map.** The map is a region labelled "Map of your photos". The pins are real buttons in a group, ordered by photo count (highest first), each labelled "{place}, {n} photos"; after every zoom a polite live region says "{n} places in view". The **By Place view is the full accessible alternative** to the map (same photos, no pointer needed). Pan and zoom have buttons and keys, never gestures only (rule 7).

## 4. Photos panel (replaced)

The floating photos panel and the card's *See All* grid are gone: the grid is always on screen next to the map (section 13). In the **lightbox** the place card keeps its strip of up to 12 photos; its end tile "+{n}" and the link *Open in Map* close the lightbox and open the Map view with that place highlighted.

## 5. Lightbox: place and small map

Place card from the lightbox, Directions and the place name as a button: section 12.6 and 12.7. Info panel (`photos-spec.md` section 8) gets a **Place** block under the camera rows: place name (17/600) with city and country under it (13/400), then a **160 px high map** (panel width minus 32 px, 12 px radius) with the photo's own thumbnail as a 36 px pin at the centre, zoom level 14. Under it the coordinates in decimal degrees with N/S and E/W (13/400 tabular) and the link *Open in Map*. The small map is **not interactive** (no pan or zoom); the whole map is one button: *Open in Map* closes the lightbox, switches to Map at the photo's cluster with its panel open. The lightbox is dark in both themes, so the small map always uses the dark map style (documented exception to "follows light/dark"; the Map view itself follows the theme).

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
| Empty (no photo has GPS) | the map pane shows the centred card (location glyph, "No photo has a location yet", "Photos taken with location turned on appear here."); the grid pane shows the same text with the button *Browse by Place*; no pins, no chips. Section 13.8 lists the other states (empty area, loading, error, offline) |
| Error (provider failed to load: key rejected, blocked, quota) | centred card with a warning tile, "The map can't be shown", text with next steps (check connection, ask an administrator to check the map key, "You can still browse by place"), buttons *Browse by Place* and **Try Again**. The photos are never lost; By Place and By Date keep working |
| Offline | amber strip under the toolbar (as in photos-spec): "You're offline. The map background can't load, but your photos are still here."; tile-less grey picture, pins stay, the place card and lightbox work from cache with the offline place name (section 12.3) |
| Selection | section 13.5: tick and scaled tile in the grid, check badge on the pins that hold selected photos, selection bar replaces the grid header |
| Drag and drop | dropping files from the OS anywhere on the split view (map or grid) shows the same upload overlay as the grid (photos go to the Photos folder); pins and the map are not drop targets for photos dragged from the grid (the cursor shows "not allowed") |
| No provider configured | **Map is absent** from the control; Settings explains (section 8) |

## 7. Provider interface (UI), privacy, China

- One small interface per provider: `load(): Promise`, `create(element, { theme, lang, center, zoom }): MapHandle`; `MapHandle`: `fitBounds(points, padding)`, `setCenter`, `setZoom`, `setTheme`, `setLang`, `project(lat, lng): {x, y}`, `on('moveend' | 'zoomend', fn)`, `destroy()`. The UI **draws the pins and clusters itself as DOM** over the provider's canvas using `project`, so one pin design serves every provider (Apple Maps / MapKit JS is added later behind the same interface, deferred until the developer membership is active).
- **Leaving a screen destroys the map** (rule 5): `destroy()` on leaving Photos or switching to a grid; nothing keeps loading tiles.
- Light and dark: Google `colorScheme`, AMap `mapStyle` (`amap://styles/dark` or normal); language: Google `language` (`en`, `zh-CN`, `zh-TW`), AMap `lang` (`en`, `zh_cn`; AMap has no Traditional labels, so 繁體中文 shows Simplified map labels: a provider limit, to be mentioned in the setup page).
- **Coordinate systems.** EXIF is WGS-84. AMap (and Google's map inside mainland China) draw on GCJ-02, so a raw WGS-84 pin is off by up to a few hundred metres. The conversion lives **in the provider adapter** (`toProviderCoords(lat, lng)`), applies only inside the mainland-China box and never to Hong Kong, Macau or Taiwan, and the `project` result is what the pins use. Test with a known point in Beijing (a pin must sit on the same building in the satellite and the street layers).
- **Two more adapter calls (CHG 2026-12-09).** `reverseGeocode(lat, lng, lang): Promise<{ title, address }>` (Google Geocoder, AMap Geocoder plugin; WGS-84 in, converted by `toProviderCoords` where needed, `lang` as above) and `directionsUrl({ lat, lng }, name): string` (pure string, no network). Both take **WGS-84** and do the conversion themselves, so the pin, the lookup and the link of one place always agree. `reverseGeocode` runs only after a click and only when maps are on (section 12.3).
- **Keys and secrets** never appear in the mockup or the UI source. The browser key arrives from the server at run time (backend gap 1); AMap's security code stays on the server behind a proxy.

## 8. Settings: Photos group

A new group **Photos** on the Settings page (after Sign-in methods): one card.
- With at least one provider configured: row **Show photos on a map** (switch, 51 x 31 px, 44 px row), row **Map provider** (a two-segment control *Google Maps | AMap* when both are configured; a read-only line "This Cloud Home uses {provider}." when one), and under the card the footnote = the privacy sentence followed by "By Place works without maps." (13/400 `--text-2`). The provider choice is stored per account (backend gap 4) and applies on every device.
- No provider configured: a card with a map glyph tile, **"No map provider is set up"** and text by role. Member: "Ask an administrator to add one. Your photos can still be grouped by place." Administrator: "Add a map key on your Cloud Home. The setup guide lists the steps. Your photos can still be grouped by place." with the button **Open Setup Guide** (links to the Setup page of R-100). The footnote repeats nothing here.
- Turning the switch off keeps By Place; the Map segment then shows the first-time card again when pressed.

## 9. Motion, accessibility, responsive

- Motion: pin hover .18 s; zoom between levels `--d2` `--ease-io` (old pins fade, the map art scales 2.4 times around the pin); panel 24 px slide (sheet 40 px rise) `--d2`; skeleton shimmer 1.4 s. Reduced motion: zoom jumps without scaling, panel fades only, shimmer off, pin hover scale off.
- Contrast: badge 4.70:1; text on glass chips >= 4.5:1; map attribution 11 px `--text-2` on `--glass` (4.5:1 or better light and dark; in the provider's own element the provider's colours apply). Pins use photographs plus ring, hairline and shadow, never colour alone; the count is text. Focus ring 3 px `--focus`, offset 6 px on pins.
- Place card and Directions: section 12.9. Touch: all controls 44 px (pins from 44 px up, zoom buttons 44 px on phone, panel close 44 px). Phone map has the zoom group at the bottom end, the no-location chip at the bottom start, the sheet covers the lower 56 %.
- Rules applied (owner rules 2026-12-06): 1 direct manipulation (pins, panel photos, small map are things you act on, with right-click and long-press menus), 2 global actions never hide (Upload and New folder stay in the toolbar and phone `+` in every view), 3 click away (backdrop closes lightbox, a click on empty space in the grid clears the selection, Esc top layer first; a click on empty map moves the place card and keeps the selection, Q-R099-designer-8), 4 show what will happen (the first-time card says what is loaded and by whom before anything is requested), 5 nothing runs out of sight (map destroyed on leave, no autoplay), 6 same gesture everywhere (the grid's selection is the Photos selection; Cmd/Shift-click on a pin works like on a photo), 7 keyboard and touch equivalents (section 3, 4).

## 12. Place card and Directions (CHG 2026-12-09, A-016)

**Thesis of the change.** Every point on the map answers the same question the same way: *what is here, what did I take here, and how do I get there again.* One card, one shape, whatever opened it.

### 12.1 What opens it

**Update 2026-12-10:** in the Map split view the card is **docked** at the top of the grid pane / sheet (section 13.6) and has no photo strip (the grid is the strip). The floating variant with the strip described below remains only in the **lightbox** (12.6). Section 12.2 describes the lightbox variant (strip, 368 px card); the docked variant is section 13.6.

| Opened by | Card is about | Pin or marker |
|---|---|---|
| Click, tap or Enter on a **pin** (one photo or a leaf cluster) | the pin's photos | pin gets the 3 px `--accent-fill` ring |
| Click or tap on a **cluster** pin (has children) | all photos under it; the card shows *Zoom In* | ring |
| Click or tap on an **empty point** of the map | the clicked point and photos within 48 px (screen) of it, at least 100 m | **spot marker**: 16 px `--accent-fill` dot, 3 px white ring, one 1.2 s ping (none under reduced motion); one marker at a time, it moves with the card |
| **Lightbox place block** (the place name is a button) | this photo's place | none (the card floats over the lightbox, section 12.6) |
| Keyboard: map focused, **Enter** | the centre of the map (a 20 px crosshair shows while the map has focus, arrows pan it) | spot marker at the centre |

### 12.2 Anatomy (one component `.pcard`, desktop popover-side card and phone sheet)

Top to bottom (the mockup draws all of this):
1. **Header.** Title 20/700 (place name, wraps to 3 lines, never truncated), close button 32 px (44 px on touch). Under the title the **address line** 13/400 `--text-2` (provider's address, 2 lines then wraps).
2. **Meta rows** 13/400 `--text-2` with 14 px glyphs: *coordinates* in decimal degrees with N/S, E/W (tabular, selectable text) and, when there are photos, the **date range** (`Intl.DateTimeFormat.formatRange`, medium date: "Oct 3 to 12, 2026" / "2026年10月3日至12日"; one day shows one date).
3. **Actions.** *Directions* (primary pill, flex, 36 px desktop / 44 px touch, route glyph in front, small external-link glyph behind) and, for a cluster only, a round *Zoom In* button (36 / 44 px). Under them the **caption** 12/400: "Opens {provider} with your location as the start." (rule 4: say where it goes before the click).
4. **Strip of nearby photos.** Header row "{n} photos here" (pin or cluster) or "{n} photos nearby" (empty point) 13/600 with *See All* (13/500 `--accent`) at the end when more than 12. The strip is a horizontal scroller: square thumbnails 72 px (84 px on touch), 6 px gap, 8 px radius, newest first, at most 12, the last tile is "+{n}" when more, scroll snap, 12 / 24 px edge fade; each thumbnail a button "Photo {i} of {n}".
5. **Empty point with no photos:** the strip is replaced by an inset box: "No photos here" / "None of your photos were taken near this spot." Title, address, coordinates, Directions all stay: the card is useful without photos.

Desktop: side card, 368 px wide, top 14 px, end 14 px, `max-height` 100 % minus 28 px, radius `--r-l`, `--glass-pop`, 28 px blur, `--sh-3`; slides 24 px and fades in `--d2` (fade only under reduced motion). The map controls move 396 px from the end edge as for the panel. Phone: bottom sheet, grabber, `max-height` 62 % (the compact card is about 330 px, so the map keeps more than half the screen), swipe down or the close button closes; the map pans so the pin or marker sits in the upper half; attribution moves 8 px above the sheet as for the panel (section 3). Tapping the map above the sheet moves the card.

### 12.3 Place name and the lookup

Name sources, in order: (1) the **provider's address lookup** in the browser (`reverseGeocode`): title = most specific named area (neighbourhood, street, landmark), address line = the formatted address; (2) the **offline city and country** (the server's place data, in the UI language): title = city, address line = "city, country"; for an empty point it reads "Near {city}" using the nearest photo within 50 km, or backend gap 7; (3) the **coordinates**: title "Selected Spot" with no address line.
**The offline name is on screen immediately** (a pin always has it), so the card never opens blank and the title does not jump when the lookup returns: only the address line changes. A lookup that returns a different title replaces the title with a 120 ms cross-fade (none under reduced motion). The lookup starts only after the click, once per place, cached for the session, debounced 250 ms when clicks are fast, and is cancelled when the card moves on.

| State | Design |
|---|---|
| **Loading** | title = offline name, address line = one grey shimmer bar (1.4 s; flat under reduced motion, `role=status` "Looking up the address…"); strip thumbnails show shimmer tiles until their images load; Directions is **already usable** (the link needs no lookup) |
| **Populated** | as 12.2 |
| **Lookup failed** (key rejected, quota, provider error, no result) | address line falls back to the offline "city, country" and a second line "The address couldn't be found." with the link *Try Again* (13/500 `--accent`, 44 px high hit area on touch); nothing else changes; after two failures no more automatic retries |
| **Offline** | same fallback, second line with the wifi glyph "The address needs a connection." and no button; when the browser comes online the lookup runs again by itself once |
| **Empty point** | 12.2 item 5 |
| **No provider configured** | no map, so no map click; the card still opens **from the lightbox place block**, with offline name, coordinates, date range and the strip. No lookup, no address line beyond "city, country". Directions only as the `geo:` link on touch devices (12.4) |
| **Maps switched off** (provider configured, setting off) | like no provider for the lookup (no request to the provider); Directions still works: it is a link, nothing loads until the click |
| Selection | none on the card; See All shows the grid with the usual selection (section 4) |
| Drag and drop | dropping files on the map still uploads (section 6); the card is not a drop target |

### 12.4 Directions

- **Label** "Directions" (簡 路线, 繁 路線), one per card and one in the lightbox place block. Same label and glyph everywhere (rule 6). It is a real `<a href target=_blank rel="noopener noreferrer">`: Enter and Space work, long-press and right-click offer Copy Link and Open in New Tab, middle-click works (rules 6, 7).
- **Placement.** Card: first row of actions under the meta rows, full width (it is the one filled button on the card). Lightbox: under the coordinates row of the Place block, full width, 44 px, same caption under it. The info panel's *Open in Map* link stays above it.
- **What it opens** (destination = the place's coordinates, start = omitted so the provider uses the user's current location; our page never reads geolocation):

| Provider | Link | Notes |
|---|---|---|
| Google Maps | `https://www.google.com/maps/dir/?api=1&destination={lat},{lng}` | website on desktop; on a phone the universal link opens the Google Maps app when installed. No `origin`, no `travelmode`. |
| AMap (高德) | `https://uri.amap.com/navigation?to={lng},{lat},{name}&coordinate=gaode&callnative=1` | `{name}` = the card title, URL-encoded; `callnative=1` asks AMap's app to open on phones, the website otherwise. Longitude first. |
| None, on a phone | `geo:{lat},{lng}?q={lat},{lng}({name})` | the OS offers its installed maps apps; caption "Opens your maps app." Android handles it; iOS uses the Apple Maps link instead (R-099 CHG). Not shown on desktop. |

- **Coordinates.** `directionsUrl` takes WGS-84 and applies `toProviderCoords` inside the adapter, exactly as the pins do, so a destination in mainland China is not offset (`coordinate=gaode` tells AMap the values are already GCJ-02). The `geo:` link is WGS-84 as the scheme requires. Test: one point in Beijing and one in Taipei per provider (Taiwan is never converted).
- **Which provider.** The one chosen in Settings (default rules: Q-R099-designer-4). One button, no per-click chooser.
- **Only from the user's own click (owner condition).** The link has an `href` and nothing else: no prefetch, no `window.open` on card open, no automatic redirect, no geolocation call, no analytics ping. Opening the card never contacts the route planner; the first request happens in the new tab after the user clicks or presses Enter. A test must assert that building the link makes no network request and that nothing opens before the click.
- **No paid API, no route in our page** (A-016): Directions never draws a line on our map.
- Unavailable: no coordinates (a photo without GPS has no card at all); no provider and not a touch device (button absent, nothing greyed out).

### 12.5 More photos from the lightbox card

The lightbox card's strip shows up to 12 photos. Its end tile "+{n}" and the strip header link *Open in Map* close the lightbox and open the Map view with this place highlighted (section 13.4). In the Map view there is no *See All*: the grid next to the map is the full list.

### 12.6 From the lightbox

The Place block's name row (place and "city, country") becomes a **button** (hover tint, chevron-free; `aria-haspopup="dialog"`). It opens the same card as a layer over the lightbox: desktop, a 368 px card anchored 14 px from the info panel's start edge, 56 px from the top and never lower than 14 px above the lightbox's strip of photos (`photos-spec.md` 8.1), scrolling inside (dark glass, dark colours as the lightbox); phone, a sheet over the info sheet (62 %). In the card's strip, tapping a photo **moves the lightbox to that photo** and closes the card (no second lightbox). Esc closes the card first, then the lightbox; a click on the lightbox backdrop closes the card first (rule 3), outside the card, inside the lightbox; the card has no backdrop of its own. The block's own *Directions* works without opening the card. Lightbox row states: GPS and provider and map on: name button, small map, coordinates, *Open in Map*, *Directions*; map off: name button, "See where your photos were taken" card, coordinates, *Directions* (link only, nothing loads); no provider: name button, coordinates, *Directions* on touch devices only; no GPS: no Place block.

### 12.7 Strings (i18n keys, `design/mockups/media/assets/map-i18n.js`; full table J of `glossary.md`)

| Key | English | 简体中文 | 繁體中文 |
|---|---|---|---|
| card.label | Place details | 地点详情 | 地點詳細資料 |
| card.here_one / _other | {n} photo here / {n} photos here | 此处有 {n} 张照片 | 此處有 {n} 張照片 |
| card.nearby_one / _other | {n} photo nearby / {n} photos nearby | 附近有 {n} 张照片 | 附近有 {n} 張照片 |
| card.see_all | See All | 查看全部 | 查看全部 |
| card.directions | Directions | 路线 | 路線 |
| card.dir_provider | Opens {provider} with your location as the start. | 在 {provider} 中打开，以你的当前位置为起点。 | 在 {provider} 中開啟，以你的目前位置為起點。 |
| card.dir_geo | Opens your maps app. | 打开你的地图 App。 | 開啟你的地圖 App。 |
| card.empty_title | No photos here | 这里没有照片 | 這裡沒有照片 |
| card.empty_text | None of your photos were taken near this spot. | 附近没有你拍摄的照片。 | 附近沒有你拍攝的照片。 |
| card.looking_up | Looking up the address… | 正在查找地址… | 正在查詢地址… |
| card.lookup_failed | The address couldn't be found. | 无法获取地址。 | 無法取得地址。 |
| card.lookup_offline | The address needs a connection. | 查看地址需要网络连接。 | 查看地址需要網路連線。 |
| card.near | Near {place} | {place}附近 | {place}附近 |
| card.spot | Selected Spot | 所选位置 | 所選位置 |
| card.spot_aria | Selected spot on the map | 地图上所选的位置 | 地圖上所選的位置 |
| card.photo_of | Photo {i} of {n} | 第 {i} 张，共 {n} 张 | 第 {i} 張，共 {n} 張 |
| card.crosshair | Press Enter to see details for the centre of the map. | 按 Enter 键查看地图中心的详情。 | 按下 Return 鍵查看地圖中央的詳細資料。 |
| card.opened | Place details for {place} | {place}的地点详情 | {place}的地點詳細資料 |
| map.privacy (changed) | Your browser loads the map from {provider}, which can see the area you look at and any spot you click for its name or directions; Cloud Home never sends the locations of your photos to anyone. | 地图由你的浏览器从 {provider} 载入，{provider} 能看到你查看的区域，以及你点按以获取名称或路线的位置；Cloud Home 绝不会把照片的位置发送给任何人。 | 地圖由你的瀏覽器從 {provider} 載入，{provider} 能看到你查看的區域，以及你點按以取得名稱或路線的位置；Cloud Home 絕不會把照片的位置傳送給任何人。 |

Reused: close, back, map.retry (*Try Again*), map.zoom_in, lb.coords, map.pin. *Directions* in Traditional is 路線 (Taiwan wording as in Apple Maps Taiwan); the date range and coordinates go through `Intl`, never concatenated. The longest strings are the two captions (three lines at 368 px in English and in 繁體); the mockup shows them wrapping without clipping in all three languages.

### 12.8 Light and dark

The card uses the glass tokens of the map overlays: `--glass-pop` (white 88 % / `#2c2c2e` 90 %), text `--text` / `--text-2` (`#6e6e73` on white 5.1:1; `#a1a1a6` on `#2c2c2e` 5.4:1), Directions fill `--btn-fill` `#0071e3` with white text 4.70:1 in both themes (no `#0a84ff`: white on it is 3.7:1), links `--accent` (`#0066cc` light 5.6:1, `#2997ff` dark 4.6:1 on `#2c2c2e`, the lowest value here). The spot marker's white ring keeps it visible on both maps. In the lightbox the card is always dark (`rgba(40,40,43,.94)`, text white, secondary `rgba(255,255,255,.72)` 8.4:1, links `#64b5ff` 6.7:1). Reduced transparency: the card becomes opaque `--surface`.

### 12.9 Accessibility and keyboard

- The card is `role="dialog"` (non-modal), named "Place details", `aria-labelledby` the title. **Focus:** opened by keyboard (Enter on a pin, Enter at the crosshair) focus moves to the title (`tabindex=-1`), and a polite live region says "Place details for {place}"; opened by pointer, focus stays where it was. **Esc** closes (grid, then card) and returns focus to the pin or the map. Tab order: close, Directions, Zoom In, See All, thumbnails (arrow keys move between them, one tab stop for the strip, Home/End), then back into the map. Focus ring 3 px `--focus`, 2 px offset; on pins 6 px offset.
- Screen readers: the address line is `aria-busy` while loading and announces itself politely when it arrives; the fallback line is `role=status`. Directions is announced as "Directions, link, opens {provider} in a new window"; the caption is its description. The spot marker has a text label. The By Place view remains the full alternative to the map (section 3); the lightbox place block gives the same card with no pointer.
- Targets 44 px on touch (Directions, close, Zoom In, Try Again, See All, thumbnails 84 px); 24 px minimum on desktop. Not colour alone: the ringed pin also has the card open next to it, the failed lookup has text and a glyph.
- Reduced motion: the card fades only, the ping and shimmer are static. Text size: the title wraps instead of truncating; the card scrolls inside itself on small windows.
- Pointer and touch equivalents (rule 7): click / tap / Enter / long-press menu on pins; empty point = click, tap, Enter at the crosshair; Directions = Enter, tap, or the long-press link menu.

### 12.10 Owner rules checked for this change

1 direct manipulation: pins, empty points and the place name act where they are; 2 global actions never hide: Upload and New folder stay in the toolbar while a card is open; 3 click away: Esc and the close button close, the lightbox card closes on a click outside it, the map side card moves rather than closes (Q-R099-designer-7); 4 show what will happen: the caption names the provider before the click, the spot marker shows the chosen point, the lookup shows its progress; 5 nothing runs out of sight: the lookup is one request per click and is cancelled when the card moves or closes, no timers, the link opens only on click; 6 same gesture and same label in map, lightbox and (later) shared pages; 7 keyboard and touch equivalents (12.9).

## 13. Split view: map and photo grid (CHG 2026-12-10, owner answer to Q-R099-designer-1)

**Why.** A map alone is a poor place to select photos, and one trip can spread far apart. So *Map* is a split view: the map shows where, the grid shows what. **Thesis:** the map is the filter, the grid is the content. Anything you point at in one lights up in the other, and selection always happens in the grid, with the tools people already know.

Mockup: `photos-map.html?state=map-pin` (desktop) and `?state=map-sheet-half&dev=phone`.

### 13.1 Layout

| | Wide (content at least 720 px: desktop, tablet, phone landscape) | Narrow (below 720 px: phone, small tablet portrait) |
|---|---|---|
| Arrangement | map pane at the start side, **grid pane** at the end side, 1 px divider | map on top, grid in a **sheet** at the bottom |
| Sizes | grid pane 420 px by default, 400 to 640 px (mouse and touch; below 400 the count, *Select All* and the five actions do not fit beside each other), never more than 60 % of the content; map pane takes the rest (at least 320 px). Width remembered per device (`localStorage` key `photos.split`) | sheet snap points below |
| Divider | `role=separator`, `aria-orientation=vertical`, label "Resize map and photos", pointer hit area 13 px wide (1 px line), cursor `col-resize`; drag, or Left/Right arrows (16 px steps, Home = widest, End = narrowest), double-click resets to 420. Hover and focus: the line turns `--accent-fill` | no divider |
| What the layout follows | available width, not device (rule: layout follows space) | |

The toolbar (title, View control) and the sidebar are unchanged. *Upload* and *New folder* stay in every state (owner rule 2).

**Visible area = the map pane only.** The area whose photos the grid shows is the rectangle of the map pane that is actually visible: on narrow layouts it is the map above the sheet, not the part under it. Dragging the sheet changes the area and the grid follows after the transition ends. At the full snap the map is hidden: the grid keeps the last area and does not update.

### 13.2 What the grid pane contains (top to bottom)

1. **Header** (52 px; 56 px in the sheet). Normal: count at the start, "{n} photos in this area" (15/600, `aria-live=polite`, tabular numbers), and at the end the text button *Select All in This Area* (13/500 `--accent`; phone: *Select All* and *Select*). Selection: the selection bar (13.5) replaces it at the same height, so no photo moves. On touch (`pointer: coarse`, wide layout) every button of header and bar is 44 px, the bar has 4 px side padding and no gap between its icons, and at 400 px the count may take two lines.
2. **Docked place card** (13.6), only while a place is open.
3. **Grid.** Square thumbnails, 3 px gap (2 px on phone), at least 100 px wide on desktop (auto-fill, so 3 to 4 columns at 420 px; always 3 columns on phone, 126 px), **newest first**, under sticky day headers exactly as By Date at the Days zoom (same header style, `--hdr-glass`, count at the end). Virtualized by rows, thumbnails from the normal thumbnail endpoint, selection by id (virtualization must not lose it).
4. **Undo toast** (13.5), bottom centre of the pane.

The grid has no scrubber and no zoom control (the map is the navigation); it is a `role=listbox` with `aria-multiselectable`, tiles are `role=option`.

### 13.3 Map moves, grid follows

- The grid is recalculated **after the map stops** (`moveend` / `zoomend`, debounced 150 ms), never during a drag, so the grid does not flicker while panning. Photos that stay keep their place; the list cross-fades in 120 ms (none under reduced motion). The count changes in the same step.
- **Scroll anchor:** if the photo that was first on screen is still in the area, it stays first; otherwise the grid goes back to the top (newest).
- **Highlight and place card survive** a pan or zoom: both are tied to the photo ids of the place that was clicked, not to a pin. When the pin is merged or split by the new zoom, the pin that now holds most of those photos gets the ring.
- **Selection survives** any map change (13.5).
- Counting rule: a photo is in the area when its WGS-84 point is inside the provider's visible bounds (adapter call `bounds()`, section 13.9). Photos without GPS are never in any area; they live in By Place, *No Location*, and the chip "{n} photos have no location" on the map opens it.

### 13.4 Map and grid light each other up

| You do | Map | Grid |
|---|---|---|
| **Hover** (or keyboard focus) a pin or cluster | the pin lifts (scale 1.1, 3 px `--accent-fill` ring, in front of its neighbours) | its photos get a 2 px inset `--accent-fill` ring and a 16 % blue wash; nothing scrolls |
| **Hover** (or focus) a photo | the pin or cluster that holds it lights the same way | the photo shows its tick |
| **Click, tap, Enter on a pin or cluster** | 3 px white + 3 px `--accent-fill` double ring (the *open place* ring), place card opens | the grid **scrolls so the first (newest) photo of that place is centred** (smooth, `--d2`; instant under reduced motion) and all photos of the place keep a 3 px `--accent-fill` ring **and a pin glyph chip** (20 px, white on `#0071e3`, 4.70:1, bottom start) so the highlight never relies on colour alone. A polite live region says "{n} photos at {place} are highlighted in the photo grid." |
| Click the same pin again, close the card, or Esc (when nothing is selected) | ring and card go | highlight goes |
| **Click empty map** | the spot marker and the place card move to that point (Q-R099-designer-7) | photos within 48 px of the point get the highlight (no scrolling when there are none) |
| **Cmd/Ctrl-click or Shift-click a pin** | same as for a photo: toggles all the pin's photos in the selection; the pin shows the check badge | those tiles select or deselect |
| Right-click or long-press a pin | menu: *Zoom In*, *Select These Photos* | |
| Double-click or double-tap a pin | zoom to its bounds (as before) | follows (13.3) |

The highlight is not a filter: the grid always shows the whole area, so nothing disappears when you point at something (rule 4: you see the result, and it is reversible with a click). A *Show Only These* filter was considered and left out to keep one rule: **the map is the only filter.**

### 13.5 Selection

Same tools as the Photos grid (`photos-spec.md` section 7), plus the ones this view needs:

| Input | Result |
|---|---|
| Click a photo | selects it; **double-click** (touch: tap while nothing is selected) opens the lightbox (previous/next walk the **grid's order**: the photos of the area, newest first) |
| Click the tick; Cmd/Ctrl-click; Shift-click (range from the last toggled photo, in grid order); Space | select or toggle |
| **Drag box** (R-098) | pointer down on a tile, a gap or empty space, moves 4 px: a rectangle appears (`--mq-fill`, 1 px `--mq-line`, radius 2); every tile it touches is selected live, **and the pins that hold them light up while you drag**; the grid auto-scrolls at the edges; with Shift or Cmd/Ctrl held at press the rectangle adds to the selection. Unlike My Files, a press on a tile also starts the box, because photos here are not drag sources (Photos has no move). If `Q-R098-designer-1` ends with a narrower start zone, only the start zone changes. Mouse and pen only; touch scrolls |
| **Select All in This Area** (header link; Cmd/Ctrl+A with the grid or map focused) | selects every photo in the area **including those not yet loaded** (the UI holds their ids from `GET /photos/locations`); it does not grow when the map moves afterwards, and the link disappears when all are selected |
| Touch | *Select* in the header shows ticks and the selection bar, tap toggles; press and hold selects the photo and sliding on selects its neighbours (rule 8, R-105); no drag box on touch |
| Click on empty space **in the grid** (gap, below the last row), Esc, *Deselect* | clears the selection (owner rule 3). A click or drag on the **map does not** (Q-R099-designer-8) |

**Selection is by photo id, not by area.** Panning, zooming or switching to another trip keeps it: you can select in Lisbon, fly to Tokyo, select there and act on all of them. When some selected photos are outside the visible area the bar says so ("3 selected photos are outside this area", `--hdr-text-2` 6.4:1 on the tint); they are counted, acted on, and drawn nowhere until the map shows them again. The note is a **button** ("Show them"): one press fits the map to all selected photos (`split.outside_fit`, selection-spec section 9). This is also the answer to "one trip spreads far apart".

**Selected photo:** the Photos tile state (scale .88, radius 10, 24 px tick filled `--accent-fill` with a white check, 4.70:1 on `#0071e3` light, graphic >= 3:1). **Pins that hold selected photos:** 3 px `--accent-fill` ring and the badge becomes a check glyph with the number of selected photos in it ("check 3"), text and glyph, never colour alone; the accessible name adds "{k} selected". A pin with all its photos selected shows the same badge (the aria text says so).

**Selection bar** replaces the header (desktop: close, "{n} selected" 15/600 `aria-live=polite`, then icon buttons 32 px; phone, changed by the R-125 review: close, count and *Select All* stand **in the normal header** (61 px, the sheet and the photos do not move) and the actions float above the tab bar in the same bar as in Photos and Drive, with the slide hint above them). Desktop second line: the outside-area note (when needed; a button that fits the map to the selection) and nothing else. While selecting, *Select All in This Area* is shortened to *Select All* and stands in the row, so the header keeps its 52 px and the photos do not move (R-125 second look, MP-9). From 700 px up the actions are icons in this header, also in the sheet layout; below 700 px they float.

| Action | Result |
|---|---|
| **Add to Album** | the existing add-to-album picker (table of `collections-spec.md`), applies to all selected ids |
| **Download** | one photo = direct file; several = the batch download (R-010, same dialog) |
| **Share** | the existing share dialog; one photo shares the file, several create a share as in Photos; disabled (opacity .45, not hidden) while it does not apply, so buttons keep their place |
| **Move to Trash** (destructive colour `--err`) | no confirmation: the tiles leave, the pins re-cluster (180 ms fade), toast "{n} photos moved to Trash" with **Undo** (4.5 s, `role=status`, bottom centre of the grid pane; above the grabber area on phone). Undo puts them back and selects them again so the result of the undo is visible |
| **More** (menu) | *Show in Folder* (exactly one selected, otherwise disabled) |

All actions are also in the right-click menu on a selected tile and in the Photos keyboard shortcuts (Delete = trash). Drag and drop: photos dragged out of the grid are not a feature in this view; dropping OS files anywhere on the split view uploads (section 6).

### 13.6 Place card and Directions inside the split view

The place card of section 12 is **docked**, one component with the same anatomy minus the photo strip (the grid is the strip):

- **Desktop:** at the top of the grid pane, under the header, full pane width, `--bg-alt` with a bottom hairline, no shadow, no blur, title 17/600, at most 44 % of the pane height (it scrolls inside beyond that, the grid keeps the rest). It never floats over the map, so the map stays clear and pins are never hidden under it.
- **Phone:** inside the sheet, under the header. At the **collapsed and half** snaps the card is compact, always 120 px (R-125 review): title and address on one line each with an ellipsis (the full snap shows them wrapped, never cut; the whole title is the accessible name), close button at the end; under them the *Directions* pill (44 px) and, for clusters, *Zoom In*; the coordinate and date rows and the provider caption appear from the **full** snap on, because at half the grid needs the room (the pill's external-link glyph and its accessible description still name the provider; accepted trade-off against rule 4, see the review notes). Tapping a pin when the sheet is collapsed raises it to the half snap so the card and the grid are both visible. In the collapsed state the card is below the fold: only the count header is shown, the highlight stays.
- Content in order: title (the place name, wraps), address line (provider lookup, states of 12.3), coordinates and date range, **Directions** (primary pill 36 px / 44 px touch) with *Zoom In* for clusters, the provider caption. **Empty point with no photos nearby:** the "No photos here / None of your photos were taken near this spot." box replaces the highlight note, the card keeps Directions. Opening, lookup, failure, offline and no-provider behaviour are unchanged (12.3, 12.4: the link opens only on the user's click).
- Close: the x button (32 px, 44 px touch), Esc, or clicking the open pin again. Closing removes the highlight.
- The **lightbox** keeps the floating card with its strip (12.6).

### 13.7 Phone sheet

| Snap | Height | Shows |
|---|---|---|
| **Collapsed** | 112 px, also while selecting; the action bar then floats 10 px above the sheet and the map buttons and the no-location chip move up above the bar | grabber and header (count, *Select All*, *Select*) |
| **Half** (default when Map opens) | 52 % of the content area (between the View control and the tab bar) | header, place card if open, about two and a half rows of the grid |
| **Full** | 100 % of that area (the title and View control stay above) | everything; the map is hidden and the grid does not update |

- **Drag:** the grabber and the header row (together 79 px tall) are the drag handle; the sheet follows the finger and, on release, goes to the nearest snap (a flick faster than 0.5 px/ms goes to the next one in its direction); `--d2` `--ease-io`. What the new snap hides (the map at Full, the photos at Collapsed) stays visible until the sheet rests. A vertical drag that starts on the grid moves the sheet while it is not full; once full, the grid scrolls, and a downward drag at scroll top moves the sheet down to half.
- **Without dragging (rule 7):** the grabber is a `role=slider` named "Photos sheet" (`aria-valuemin=0`, `max=2`, `aria-valuetext` "Collapsed", "Half open", "Fully open"); Up/Down arrows change the snap; Enter, Space or a tap cycles Collapsed, Half, Full; a tap on the count header toggles Half and Full. Hit area: the full-width grabber row (36 px high) plus the header, so at least 44 px of touch target.
- Look: 22 px top radius, `--glass-pop` with 28 px blur, shadow `0 -8px 40px rgba(0,0,0,.14)`, 1 px top hairline, grabber 36 x 5 px. Full snap: no radius.
- **Map controls stay above the sheet:** zoom group and Show All Photos at the bottom end, the "{n} photos have no location" chip at the bottom start (32 px above the map's bottom edge; while it shows, fitting the map to pins keeps 112 px free at the bottom instead of 64, so no pin opens under it; with the sheet collapsed and photos selected the chip sits 80 px higher, so *Show All Photos* then keeps 192 px free, but selecting alone never moves the map), the provider attribution at the very bottom of the map pane (never covered because the map pane ends where the sheet begins). When the sheet changes height the map keeps its centre and zoom; the visible area changes (13.1).
- On the Map view the phone's large title shrinks to 20/600 (inline, 6 px below) so the map keeps about 40 px more height; the View control stays at 44 px.
- Landscape phones and tablets at 720 px or more use the wide layout.

### 13.8 States

| State | Map pane | Grid pane |
|---|---|---|
| **Populated** | pins, controls | count, grid |
| **Empty area** (map works, nothing in view) | no pins; the "no location" chip stays | glyph tile, **"No photos in this area"**, "Move the map or zoom out to find photos.", button **Show All Photos** (fits all pins); header "0 photos in this area"; the selection bar stays when photos are selected elsewhere |
| **No photo has GPS** | the empty card of section 6 | same title and text, button *Browse by Place* |
| **Loading** | tile-less skeleton, "Loading map…" chip | header "Loading photos…", 24 shimmer tiles (flat under reduced motion); no *Select All* until the ids are known |
| **Error** (provider failed) | the error card of section 6 | an amber banner "The map can't be shown. Showing all photos with a location." and the grid of **all** geotagged photos (count "{n} photos"): the photos are never lost, selection works, pins and highlights are simply absent |
| **Offline** | tile-less picture, pins stay, amber strip under the toolbar | works from cache; lookup falls back to the offline name (12.3) |
| **First turn-on** | the privacy card of section 6 covers the whole split view; no request is made and the grid is not shown until *Turn On Map* | |
| **Selection** | check badges on pins | 13.5 |
| **Drag and drop (OS files)** | the upload overlay covers the whole split view | |
| **Place highlighted** | open-place ring | highlight, docked card |
| **Trash done** | pins re-cluster | tiles leave, Undo toast |
| **Dark** | `--map-*` dark values, pins unchanged | all colours through tokens; `--accent-fill` rings use `#0a84ff` in dark (3:1 or more on the photographs' edges comes from the white pin glyph chip, not the ring alone) |

### 13.9 Keyboard

Tab order: View control, map region (arrows pan, `+`/`-` zoom, Home shows all, Enter at the crosshair opens a place), pins (one tab stop, arrow keys move between pins, ordered by photo count), divider, grid. Tab leaves the map after the pins.

| Where | Keys |
|---|---|
| Pin focused | Enter = open place (highlight and scroll), Cmd/Ctrl+Enter or Shift+Enter = toggle its photos in the selection, Space = same as Enter, Esc closes the card |
| Grid | arrows move the focus ring between tiles (one tab stop for the grid), Space toggles, Shift+arrows extend, Enter opens the lightbox, Cmd/Ctrl+A selects all in the area, Esc clears the selection (first) and then the highlight and card, Delete moves selected photos to Trash (toast with Undo) |
| Focus a pin or a tile | the other side lights up (hover state) without scrolling |
| Divider | Left/Right 16 px, Home, End, Enter resets |
| Sheet grabber | Up/Down, Enter or Space cycles |
| Selection bar | Tab reaches the buttons in visual order; the bar is a `role=toolbar` |

Focus returns after Esc to the pin or tile that opened the layer. Focus ring 3 px `--focus` (offset 6 px on pins, inset 3 px on tiles).

### 13.10 Accessibility, targets, motion, contrast

- Regions: "Map of your photos" (region) and "Photos in this area" (listbox); after every map move the polite live region of the map says "{n} places in view" and the header count says "{n} photos in this area" once the grid settled (not during the drag). The grid pane is `aria-live=off` itself, only the count and the selection count are live.
- Targets: tiles at least 100 px (126 on phone); tick 24 px with a 44 px hit area; pins 44 to 64 px; header buttons 32 px on pointer, 44 px on touch (`.coarse`); *Select All in This Area* 28 px high on pointer, 44 px on touch; the divider hit area is 13 px wide (pointer only, the keyboard path exists); sheet handle 79 px tall.
- Contrast: chip glyph and check badge white on `#0071e3` 4.70:1; links `--accent` `#0066cc` on the selection tint 5.0:1 (light), `#2997ff` on the dark tint above 4.5:1; outside-area note `--hdr-text-2` 6.4:1. Nothing relies on colour alone: highlight = ring and pin glyph chip, selection = tick and check badge with a number, hover = ring and lift.
- Motion: grid scroll to a place `--d2`, cross-fade 120 ms, sheet snap `--d2` `--ease-io`, pin lift `--d1`, tile scale `--d1`. Reduced motion: scroll jumps, no cross-fade, no sheet animation (it jumps), no pin lift, no shimmer. Reduced transparency: the sheet and chips become opaque `--surface`.
- Screen readers: pins are buttons "{place}, {n} photos" (or "..., {k} selected"); tiles "Photo {i}" plus the usual date; the sheet is announced by its slider; highlight announced as in 13.4.

### 13.11 Components for the frontend

| Component | Anatomy and tokens | States |
|---|---|---|
| `MapSplit` | container, `display:flex`, wide or narrow by its own width (container query at 720 px); owns the area (bounds), highlight ids, selection ids | wide, narrow |
| `MapPane` | map region, provider canvas, DOM pins, controls, chips, spot marker, attribution; reports bounds on `moveend` | ok, loading, offline, error, empty, intro |
| `MapPin` (section 3, extended) | thumbnail, count badge, `selected` check badge | rest, hover, focus, hot (linked hover), open-place (double ring), selected, pressed |
| `SplitDivider` | 1 px line, 13 px hit | rest, hover, focus, dragging |
| `AreaGrid` | listbox, day sections, tiles, marquee layer, scroll anchor, virtualization | populated, loading, empty area, empty (no GPS), error banner, drag box |
| `AreaTile` | square thumbnail, tick, pin glyph chip | rest, hover/hot, highlighted, selected, selected+highlighted, focus |
| `AreaHeader` | count + *Select All in This Area* | normal, loading |
| `SelectionBar` | count, outside note, actions, *Select All* | row in the header, floating action bar below 700 px |
| `PlaceCard` docked (section 12, no strip) | title, address, meta, Directions, Zoom In, caption; phone collapsed and half: one compact row, meta and caption hidden | opening, loading, populated, failed, offline, empty point, no provider; compact (sheet below full) |
| `PhotoSheet` (narrow) | grabber slider, header, content, snap logic | collapsed, collapsed+selection, half, full, dragging |
| `UndoToast` | text, Undo button | shown 4.5 s |

Tokens: all from `system.md` (R-099 and R-098 section); new in this change: none, except the sizes in 13.1 and 13.7. Strings: table J of `glossary.md`, keys `split.*`.

### 13.12 API data the design assumes

- `GET /photos/locations` (gap 2) gives ids, WGS-84 points and taken dates of the account's geotagged photos: the UI clusters, counts and builds the **id list of the area** from it in the browser. This also makes *Select All in This Area* possible without paging.
- The grid needs the photo items (name, size, type, `taken`) for the **visible rows only**: gap 9.
- The provider adapter returns the visible bounds in WGS-84 (`bounds(): { south, west, north, east }`, converted back from GCJ-02 where the adapter works in it; it handles the antimeridian by returning `west > east`).
- Batch actions take id lists (existing batch download, the share and album calls); gap 10.

### 13.13 Owner rules checked for this change

1 direct manipulation: pins and photos are acted on where they are (hover, click, Cmd/Shift-click, drag box, double-click); 2 global actions never hide: Upload and New folder stay, *Select All in This Area* is always one click away; 3 click away: a click on empty grid space clears the selection, Esc peels layers (selection, highlight and card), a click on the map moves the card and deliberately **keeps the selection** (Q-R099-designer-8); 4 show what will happen: hover lights both sides before any click, the outside-area note says what the selection holds, Trash is undoable instead of confirmed; 5 nothing runs out of sight: tiles load only for visible rows, the map is destroyed on leaving (section 7), the Undo timer is visible as a toast; 6 same gesture and meaning as Photos (tick, Shift range, Cmd toggle, drag box, long-press menu), and on a pin as on a photo; 7 keyboard and touch equivalents for every pointer path (13.9, 13.7, sheet slider, *Select* button, long-press menu), targets 44 px on touch.

## 10. Backend gaps (the current `/docs` does not give this)

1. **`GET /maps/config`** (authenticated): `{ "providers": [{ "id": "google" | "amap", "browser_key": "…" }] }` empty when no `MAPS_*` key is set in `.env` (R-115). The browser key is public by nature; AMap's security code is not returned: it goes through a server proxy path the config names.
2. **`GET /photos/locations`**: all geotagged photos of the **calling account only**: compact `{ "ids": [], "lat": [], "lng": [], "taken": [] }` (about 30 bytes a photo, 20,000 photos is under 1 MB; ETag). Needed for clustering without paging the whole library.
3. **`GET /photos/places`**: country, city, count and newest photo id (for the section headers, the scrubber and the sort by count), names localized to the UI language (`Accept-Language`), plus a filter on `GET /photos` (`place=` and `no_location=1`). Photos need `country`, `city` on the item. Localized names for Traditional (zh-Hant) need their own data.
4. **Per-account maps preference** (`map_enabled`, `map_provider`) in the account settings, so the choice follows the person across devices.
5. Photo item: `lat`, `lng` (owner only) for the lightbox, or fetch with the photo's info call.
6. A way for the UI to tell "no provider configured" from "not loaded yet" (empty `providers`, gap 1).
7. **Offline place for an arbitrary point (CHG 2026-12-09):** `GET /places/lookup?lat=&lng=` returns `{ country, city }` from the existing offline data, in the UI language, for any point (an empty-point click far from every photo). The coordinates go only to the user's own box. Without it the UI falls back to the nearest photo's place within 50 km, then to the coordinates (section 12.3), so this gap is not blocking.
8. Photo item or `GET /photos/locations` carries `taken` already (gap 2): the card's date range and the nearby strip are computed in the browser from it; the strip's thumbnails use the normal thumbnail endpoint. No new field needed.
9. **Photos for the visible area (CHG 2026-12-10):** the grid needs item data (name, size, type, `taken`, thumbnail url) for the visible rows of an id list. Either `GET /photos?ids=a,b,c` (paged by the UI, 60 ids a call) or a bounding-box filter `GET /photos?bbox=west,south,east,north&sort=taken_desc&cursor=` on the account's own geotagged photos. The bbox call is preferred (one request per area and page, no id list on the wire), with the same account isolation as `/photos/locations`.
10. **Batch actions on id lists:** *Add to Album*, share and trash must accept up to several thousand ids in one call (*Select All in This Area* on a large area), as an id array in the body, not the query string.

## 11. Open questions for the owner (defaults used)

Open questions moved to `plan/questions/R099-designer.md` (Q-R099-designer-1 to 8; 1 and 8 shape the split view). Settled by the owner (R-099 CHG, A-016): the first-time card and privacy sentence, cluster click opens the card, geocoding, Directions origin and mode, Apple Maps on Apple devices, Directions on desktop. The `geo:` fallback of section 12.4 now applies to non-Apple phones only; Apple devices use the Apple Maps link.
