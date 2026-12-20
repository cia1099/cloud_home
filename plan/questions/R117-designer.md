# Questions from the designer: registration switch, refused page, archive downloads (R-117, R-118, R-113)

Design: `design/admin-update-spec.md` sections 10 to 12, mockup `design/mockups/admin-update.html`.

## Q-R117-designer-1: Should switching registration to Open ask first?
**Context:** Switching the mode applies at once and shows an Undo toast; going to Open also shows an amber notice that anyone who can reach the box can create an account. A dialog would be safer for a mis-tap but makes the switch heavier.
**Options:**
1. No dialog for any switch; Undo toast plus the amber notice (default).
2. One short confirmation only when switching to Open.
3. Confirmation for every switch.
**Default in use:** option 1.
**Blocking:** no
**Status: open**

## Q-R113-designer-1: What should the archive limit choices be?
**Context:** "Download as archive above" offers 250 MB, 500 MB, 1 GB (default), 2 GB, 5 GB. Photos from a phone are small, videos are large, and a set above the limit arrives as one ZIP instead of separate files.
**Options:**
1. 250 MB / 500 MB / 1 GB / 2 GB / 5 GB, default 1 GB (default).
2. Add "Always ZIP" and "Never ZIP" at the ends.
3. A free number field instead of a list.
**Default in use:** option 1.
**Blocking:** no
**Status: open**
