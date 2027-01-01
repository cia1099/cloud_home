# Questions from the designer: Google Photos import (R-121)

Design: `design/import-spec.md` section 3, mockup `design/mockups/folder-import.html`.

## Q-R121-designer-1: Should edited photos come with their originals?
**Context:** For a photo you edited in Google Photos, Takeout contains two pictures: the original and a copy with your changes ("-edited"). In Google Photos you only see the edited one; after the import both would stand next to each other.
**Options:**
1. Import both; nothing is lost (default).
2. Import only the edited one; the original stays in the Takeout folder.
3. Import only the original.
**Default in use:** option 1.
**Blocking:** no
**Status:** answered 2027-01-01 (issue #177)
Option 1: import both. (As built; nothing changes.)

## Q-R121-designer-2: What should happen to photos you archived in Google Photos?
**Context:** Archived photos are kept out of the main view in Google Photos (often receipts and screenshots). Cloud Home has *Hidden*, which does nearly the same: a hidden photo shows only on the Hidden page.
**Options:**
1. Import them like all other photos; they show in the timeline (default).
2. Import them and hide them.
3. Leave them out.
**Default in use:** option 1.
**Blocking:** no
**Status: open**
