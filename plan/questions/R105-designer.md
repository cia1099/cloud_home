# Questions from the designer: one selection model in every mode (R-105)

Design: `design/selection-spec.md`.

## Q-R105-designer-1: What should Cmd/Ctrl+A do in Photos?
**Context:** You decided there is no "Select all N" for the whole photo library. The keyboard shortcut Cmd/Ctrl+A is built today and selects every photo that is loaded, which is the same thing by another road.
**Options:**
1. Select the day (or place section) of the photo that has focus, the same as its day tick.
2. Do nothing in Photos (the shortcut works only in Drive and in the Map grid).
3. Select all loaded photos, as built today.
**Default in use:** option 1.
**Status: open**

## Q-R105-designer-2: Should the remembered Photos view (including the Map position) follow you to other devices?
**Context:** You decided Photos remembers By Date, By Place or Map and reopens the map at the same position and zoom. Per device needs nothing new; per account would also carry it to your phone and needs a small backend setting.
**Options:**
1. Per device (browser storage only).
2. Per account (needs a small backend setting).
**Default in use:** option 1.
**Status: open**
