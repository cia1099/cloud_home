# Photos by place and map: design spec (R-099)

Builds on `photos-spec.md` (R-077) and the Explore places of `collections-spec.md` (R-078). Strings: table J of `design/glossary.md`. Tokens: section "R-099" at the end of `design/system.md`.

**Mockup:** `design/mockups/media/photos-map.html`. Open from disk, or `cd design/mockups/media && python3 -m http.server 8091`. The bar on top switches device (Desktop, Phone 390), theme, language (English, 简体中文, 繁體中文), reduced motion and **State**. URL form: `?state=<name>&lang=&theme=light|dark&dev=desktop|phone&rm=1`. States of the place card (CHG 2026-12-09, section 12): `card-pin`, `card-cluster`, `card-spot` (empty point near photos), `card-spot-empty` (no photos near), `card-loading`, `card-fail`, `card-offline`, `card-grid` (See All), `card-lightbox`, `card-lightbox-map-off`, `card-lightbox-no-provider` (switch to Phone 390 to see the `geo:` Directions). Clicking *Directions* in the mockup shows the link it would open instead of leaving the page. Earlier states: `date`, `place`, `place-end` (No location section), `map`, `map-zoom`, `map-panel` (cluster open), `map-leaf`, `map-intro` (first turn-on), `map-loading`, `map-error`, `map-offline`, `map-empty`, `lightbox` (info panel with the small map), `lightbox-map-off`, `lightbox-no-provider`, `no-provider` (toolbar without Map), `settings`, `settings-one`, `settings-off`, `settings-none-admin`, `settings-none-member`. Everything is clickable: segmented control, pins (zoom in, then photos panel), panel, a photo (lightbox), the small map (jumps to the Map view on that photo), Esc and a click on the backdrop (close the top layer), the Settings switch and provider choice. The map picture is original abstract artwork standing in for provider tiles; photos are generated landscapes.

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

**Click, tap or Enter on a pin, a cluster or an empty point (CHG 2026-12-09, replaces the earlier "click zooms").** It opens the **place card** (section 12) and the pin gets the 3 px ring; nothing zooms by itself, so one click always answers "what is here". Zooming stays one step away: the card's *Zoom In* button (clusters only), double-click or double-tap on the pin (fit the cluster's bounds with 64 px padding, `--d2` `--ease-io`, old pins fade out, new ones fade in, a small history so Back or the breadcrumb chip returns), the zoom buttons, wheel and pinch. Photos that cannot be separated (within about 25 m, or maximum zoom) have no Zoom In.
Right-click or long-press on a pin: menu *Zoom In*, *Show {n} Photos* (opens the card expanded to the photo grid, the same keyboard and touch path), *Select*. A click on empty map drops the spot marker and opens the card for that point (section 12.2); a drag pans; wheel and pinch zoom; keyboard: arrows pan, `+` and `-` zoom, Home shows all.

**Accessibility of the map.** The map is a region labelled "Map of your photos". The pins are real buttons in a group, ordered by photo count (highest first), each labelled "{place}, {n} photos"; after every zoom a polite live region says "{n} places in view". The **By Place view is the full accessible alternative** to the map (same photos, no pointer needed). Pan and zoom have buttons and keys, never gestures only (rule 7).

## 4. Photos panel (the card expanded to a grid)

Since CHG 2026-12-09 the panel is the **expanded state of the place card** (section 12.5): *See All* in the card swaps the strip for this grid in the same container; its header gets a Back button that returns to the compact card. The text below still describes the grid itself.

Desktop and tablet: a floating card at the end side, 14 px from the edges, 368 px wide, radius `--r-l`, `--glass-pop` with 28 px blur, `--sh-3`; header = place name (17/600) with count, close button (32 px, 44 px on touch); body = square thumbnails, three columns, 3 px gaps, newest first. Slides in 24 px and fades in `--d2`. Phone: a bottom sheet with a grabber, 56 % high (drag to full height, swipe down or the close button closes), same content. Selection works as in the grid (tick, Shift, Cmd/Ctrl, long-press menu with *Select* first), a photo opens the lightbox with previous/next limited to the cluster. Close: the close button, Esc (first Esc returns from the grid to the compact card, second closes). The card is a non-modal side card, not a layer with a backdrop: a click on another pin or on empty map **moves the card to that place** (this replaces "a click on empty map closes the panel"); pins and controls stay live behind and beside it.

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
| Empty (no photo has GPS) | centred card, location glyph, "No photo has a location yet", "Photos taken with location turned on appear here."; no pins, no chips |
| Error (provider failed to load: key rejected, blocked, quota) | centred card with a warning tile, "The map can't be shown", text with next steps (check connection, ask an administrator to check the map key, "You can still browse by place"), buttons *Browse by Place* and **Try Again**. The photos are never lost; By Place and By Date keep working |
| Offline | amber strip under the toolbar (as in photos-spec): "You're offline. The map background can't load, but your photos are still here."; tile-less grey picture, pins stay, the place card and lightbox work from cache with the offline place name (section 12.3) |
| Selection | pins have no selection state; a photo selected inside the panel shows the tick and the usual action bar over the panel header (same as the grid) |
| Drag and drop | dropping files on the map area shows the same upload overlay as the grid (photos go to the Photos folder); pins are not drop targets |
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
- Rules applied (owner rules 2026-12-06): 1 direct manipulation (pins, panel photos, small map are things you act on, with right-click and long-press menus), 2 global actions never hide (Upload and New folder stay in the toolbar and phone `+` in every view), 3 click away (backdrop closes lightbox, click on empty map closes the panel, Esc top layer first), 4 show what will happen (the first-time card says what is loaded and by whom before anything is requested), 5 nothing runs out of sight (map destroyed on leave, no autoplay), 6 same gesture everywhere (selection in the panel is the grid's), 7 keyboard and touch equivalents (section 3, 4).

## 12. Place card and Directions (CHG 2026-12-09, A-016)

**Thesis of the change.** Every point on the map answers the same question the same way: *what is here, what did I take here, and how do I get there again.* One card, one shape, whatever opened it.

### 12.1 What opens it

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
| None, on a phone | `geo:{lat},{lng}?q={lat},{lng}({name})` | the OS offers its installed maps apps; caption "Opens your maps app." Android handles it; iOS does not (open question 14). Not shown on desktop. |

- **Coordinates.** `directionsUrl` takes WGS-84 and applies `toProviderCoords` inside the adapter, exactly as the pins do, so a destination in mainland China is not offset (`coordinate=gaode` tells AMap the values are already GCJ-02). The `geo:` link is WGS-84 as the scheme requires. Test: one point in Beijing and one in Taipei per provider (Taiwan is never converted).
- **Which provider.** The one chosen in Settings (default rules: open question 4 of section 11). One button, no per-click chooser.
- **Only from the user's own click (owner condition).** The link has an `href` and nothing else: no prefetch, no `window.open` on card open, no automatic redirect, no geolocation call, no analytics ping. Opening the card never contacts the route planner; the first request happens in the new tab after the user clicks or presses Enter. A test must assert that building the link makes no network request and that nothing opens before the click.
- **No paid API, no route in our page** (A-016): Directions never draws a line on our map.
- Unavailable: no coordinates (a photo without GPS has no card at all); no provider and not a touch device (button absent, nothing greyed out).

### 12.5 See All

*See All* (or the "+{n}" tile) turns the card into the photos grid of section 4 in the same container (desktop: full height; phone: sheet grows to 90 %). Header: Back button (returns to the compact card), title, count. A photo opens the lightbox limited to this card's photos (previous/next walk the card's photos, newest first); closing the lightbox returns to the card with its scroll position.

### 12.6 From the lightbox

The Place block's name row (place and "city, country") becomes a **button** (hover tint, chevron-free; `aria-haspopup="dialog"`). It opens the same card as a layer over the lightbox: desktop, a 368 px card anchored 14 px from the info panel's start edge, top aligned with the info panel (dark glass, dark colours as the lightbox); phone, a sheet over the info sheet (62 %). In the strip, tapping a photo **moves the lightbox to that photo** and closes the card (no second lightbox). Esc closes the card first, then the lightbox; a click on the lightbox backdrop closes the card first (rule 3), outside the card, inside the lightbox; the card has no backdrop of its own. The block's own *Directions* works without opening the card. Lightbox row states: GPS and provider and map on: name button, small map, coordinates, *Open in Map*, *Directions*; map off: name button, "See where your photos were taken" card, coordinates, *Directions* (link only, nothing loads); no provider: name button, coordinates, *Directions* on touch devices only; no GPS: no Place block.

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

1 direct manipulation: pins, empty points and the place name act where they are; 2 global actions never hide: Upload and New folder stay in the toolbar while a card is open; 3 click away: Esc and the close button close, the lightbox card closes on a click outside it, the map side card moves rather than closes (open question 10); 4 show what will happen: the caption names the provider before the click, the spot marker shows the chosen point, the lookup shows its progress; 5 nothing runs out of sight: the lookup is one request per click and is cancelled when the card moves or closes, no timers, the link opens only on click; 6 same gesture and same label in map, lightbox and (later) shared pages; 7 keyboard and touch equivalents (12.9).

## 10. Backend gaps (the current `/docs` does not give this)

1. **`GET /maps/config`** (authenticated): `{ "providers": [{ "id": "google" | "amap", "browser_key": "…" }] }` empty when `maps.env` is missing. The browser key is public by nature; AMap's security code is not returned: it goes through a server proxy path the config names.
2. **`GET /photos/locations`**: all geotagged photos of the **calling account only**: compact `{ "ids": [], "lat": [], "lng": [], "taken": [] }` (about 30 bytes a photo, 20,000 photos is under 1 MB; ETag). Needed for clustering without paging the whole library.
3. **`GET /photos/places`**: country, city, count and newest photo id (for the section headers, the scrubber and the sort by count), names localized to the UI language (`Accept-Language`), plus a filter on `GET /photos` (`place=` and `no_location=1`). Photos need `country`, `city` on the item. Localized names for Traditional (zh-Hant) need their own data.
4. **Per-account maps preference** (`map_enabled`, `map_provider`) in the account settings, so the choice follows the person across devices.
5. Photo item: `lat`, `lng` (owner only) for the lightbox, or fetch with the photo's info call.
6. A way for the UI to tell "no provider configured" from "not loaded yet" (empty `providers`, gap 1).
7. **Offline place for an arbitrary point (CHG 2026-12-09):** `GET /places/lookup?lat=&lng=` returns `{ country, city }` from the existing offline data, in the UI language, for any point (an empty-point click far from every photo). The coordinates go only to the user's own box. Without it the UI falls back to the nearest photo's place within 50 km, then to the coordinates (section 12.3), so this gap is not blocking.
8. Photo item or `GET /photos/locations` carries `taken` already (gap 2): the card's date range and the nearby strip are computed in the browser from it; the strip's thumbnails use the normal thumbnail endpoint. No new field needed.

## 11. Open questions for the owner (defaults used)

1. **One control or two?** Default: one "View" control (By Date, By Place, Map) instead of a Group-by switch plus a map switch. Say if you want them separate.
2. **Is Map remembered?** Default: no. Only By Date or By Place is remembered per device; Photos always opens as a grid so no provider is contacted unasked.
3. **Where is the maps choice stored?** Default: per account (follows you to other devices), which needs backend gap 4; per device would not.
4. **Provider choice when both exist and nothing is chosen:** default Google Maps, except when the interface language is 简体中文, where AMap is the default.
5. **The first-time card:** default is a card inside the Map view (no dialog), repeating the Settings sentence. The sentence is the same everywhere.
6. **Traditional Chinese on AMap** shows Simplified labels (provider limit). Default: accept and mention it in the setup page.
8. **Coordinates in the info panel:** default shown as decimal degrees (no copy button) to the owner of the photo only. Say if you would rather hide them.
9. **Cluster click: card or zoom?** Default (CHG): the card opens, zoom is one step further (Zoom In button, double-click). Say if a cluster click should zoom first as before.
10. **Moving the card.** Default: a click on the map while the card is open moves it to the new place (like other maps); close with the button or Esc. The strict reading of "click away closes" would make exploring a second click per point.
11. **Geocoding cost and consent.** Reverse lookup is a separate Google API (Geocoding) that must be enabled on the key and is billed separately from map loads; AMap's geocoder needs its own service enabled. Default: used, because the owner asked for the provider's address; A-016 should be read as covering it, otherwise the card shows only the offline name. Needs the owner's answer before the live check.
12. **Privacy sentence changed.** It now also says the provider sees a spot you click (the lookup and the Directions link send that point to the provider by the user's own click). Same sentence in the first-time card and Settings.
13. **Directions travel mode and origin.** Default: no mode is forced (provider chooses; AMap defaults to driving) and no origin is sent, so the provider uses the user's current location; the page never asks for geolocation itself.
14. **iPhone and `geo:`.** Safari on iOS does not handle `geo:`. Default: with no provider the button appears on touch devices as asked, and on iOS it will do nothing useful. Say if you want a plain `https://maps.apple.com/?daddr=` link there (no key, no billing, not MapKit JS) or to hide the button on iOS.
15. **Directions on desktop without a provider:** default hidden (no `geo:` handler on desktop); the coordinates stay selectable.
