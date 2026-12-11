# Questions from the designer: Photos mode (R-077)

Design: `design/photos-spec.md`.

## Q-R077-designer-1: Tapping a photo opens it, the tick selects. Confirm?
**Context:** Photos follows Google Photos: a click or tap opens the photo and a round tick selects. My Files works the other way (click selects, double-click opens). The two differ on purpose; owner rule 6 asks for the same gesture everywhere.
**Options:**
1. Keep: Photos opens on click, the tick selects (touch and hold also selects).
2. Make Photos work like My Files: click selects, double-click opens.
**Default in use:** option 1.
**Status: answered 2026-12-10**
**Owner's answer:** option 2 (Photos works like My Files: click selects, double-click opens)

## Q-R077-designer-2: Is "Select all N" for the whole photo stream wanted?
**Context:** Selecting every photo of a library of thousands needs a count and an ids call from the backend. Without it, a person can select a day or a range.
**Options:**
1. Yes, add it (backend: count plus ids).
2. No; day and range selection are enough.
**Default in use:** option 2.
**Status: answered 2026-12-11**
**Owner's answer:** Option 2. Day and range selection are enough; no Select all N and no new backend call.
