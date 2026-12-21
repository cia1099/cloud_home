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
**Status: answered 2026-12-21** — owner (#132): "option 2" (one short confirmation only when switching to Open). → R-117 change.
