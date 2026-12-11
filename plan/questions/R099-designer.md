# Questions from the designer: Photos by place, map, place card, Directions (R-099)

Design: `design/photos-map-spec.md`, mockup `design/mockups/media/photos-map.html`.

## Q-R099-designer-1: One "View" control, or a Group-by switch plus a separate Map switch?
**Context:** R-099 describes a *Group by: Date | Place* switch and a separate *Map* view. The design joined them into one segmented control (By Date, By Place, Map) so there is only one place to look.
**Options:**
1. One "View" control with three choices.
2. Two controls as written in R-099: Group by (Date, Place) and a Map toggle.
**Default in use:** option 1.
**Status: answered 2026-12-10**
**Owner's answer:** Option 1, but Map is a split view: the map alone is hard to select photos on, and photos can be far apart. Map plus a grid of the photos in the visible map area (side by side on desktop, a draggable sheet on phone). The map filters the grid; a pin or cluster click scrolls to and highlights its photos; selected photos highlight their pins. Select in the grid with the normal tools (Shift/Cmd, drag box, select all in area). See the R-099 CHG of 2026-12-10.

## Q-R099-designer-2: Should Photos remember that you were on the Map?
**Context:** Opening the map contacts the map provider. If the app reopened on the Map by itself, a provider would be contacted without a click.
**Options:**
1. No: only By Date or By Place is remembered per device; Photos always opens as a grid.
2. Yes: remember Map too and reopen on it.
**Default in use:** option 1.
**Status: answered 2026-12-11**
**Owner's answer:** Option 2. Remember the Map like By Date and By Place, reopening at the same position and zoom. If maps are not available on a device, open the grid instead.

## Q-R099-designer-3: Is the maps choice per person (follows you to other devices) or per device?
**Context:** R-099 says a user can choose the provider in Settings. Per account follows the person across devices but needs a new backend setting; per device needs nothing new.
**Options:**
1. Per account (needs a small backend addition, gap 4 of the spec).
2. Per device (browser storage only).
**Default in use:** option 1 is drawn; the engineers may use option 2 until the backend gap is done.
**Status: answered 2026-12-10**
**Owner's answer:** option 1 (per account)

## Q-R099-designer-4: Which provider is used when both are set up and nothing is chosen?
**Context:** When both Google Maps and AMap are configured, a first-time person has not chosen yet.
**Options:**
1. Google Maps, except AMap when the interface language is 简体中文.
2. Always Google Maps.
3. Always AMap.
**Default in use:** option 1.
**Status: answered 2026-12-10**
**Owner's answer:** option 1

## Q-R099-designer-5: AMap shows Simplified Chinese labels even in 繁體中文. Accept that?
**Context:** AMap's map labels cannot be switched to Traditional Chinese (a provider limit). People using the Traditional interface will see Simplified place labels on that map.
**Options:**
1. Accept it and say so on the Setup page.
2. Hide AMap when the interface is 繁體中文 and use Google Maps there.
**Default in use:** option 1.
**Status: answered 2026-12-10**
**Owner's answer:** option 1

## Q-R099-designer-6: Show photo coordinates in the info panel?
**Context:** The photo info panel can show the exact coordinates (decimal degrees) to the photo's owner only. Some people may not want exact coordinates on screen.
**Options:**
1. Show them, no copy button, owner only.
2. Show them with a Copy button.
3. Hide the numbers; show only the place name.
**Default in use:** option 1.
**Status: answered 2026-12-10**
**Owner's answer:** Show the coordinates, no copy button; the place name gets a copy button

## Q-R099-designer-7: Does a click on the map move the open place card, or close it first?
**Context:** The strict rule "click away closes" would make exploring two clicks per point (close, then click again). The design moves the card to the newly clicked place and closes it with the button or Esc.
**Options:**
1. Move the card to the new place (like other map apps).
2. Close the card first; a second click opens a new one.
**Default in use:** option 1.
**Status: answered 2026-12-10**
**Owner's answer:** option 1

## Q-R099-designer-8: In the Map split view, does a click on the map clear the photos you selected?
**Context:** Your rule says a click on empty space clears the selection. In the split view you select in the grid and move the map to find more photos (one trip can spread far apart). If a map click cleared the selection, you could not collect photos from two places.
**Options:**
1. A click on the map never clears the selection; only a click on empty space in the grid, Esc or *Deselect* does. The selection bar always shows the count and how many are outside the visible area.
2. A click on the map clears the selection like anywhere else (you select, act, then move on).
**Default in use:** option 1.
**Status: answered 2026-12-11**
**Owner's answer:** Option 1. Also: make the "selected outside this area" note a button that zooms and moves the map to fit all selected photos. Do not move the map automatically while selecting.
