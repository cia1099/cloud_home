# Questions from the designer: System Update page (R-111)

Design: `design/admin-update-spec.md`, mockup `design/mockups/admin-update.html`.

## Q-R111-designer-1: Should System Update also appear in the Photos sidebar?
**Context:** The Drive sidebar now has a System group (System Update, Administration). In Photos mode the sidebar shows only the Photos items; Settings is not there either, you reach it through the Drive/Photos switch.
**Options:**
1. Only in the Drive sidebar (and Settings > System on phone), like Settings.
2. Also at the bottom of the Photos sidebar, so the blue "update available" dot is visible in both modes.
**Default in use:** option 1.
**Blocking:** no
**Status: answered 2026-12-20** — owner (#122): Option 2 (System Update also at the bottom of the Photos sidebar, with the update dot). → R-111 change.

## Q-R111-designer-2: Should every member see who installed the last update?
**Context:** Installing is audit-logged with who did it. The design shows "Last update installed by Mei Chen on Dec 12" and, while an install runs, "Started by Ming Li", so nobody is surprised by a restart. Some families may prefer not to show names to every member.
**Options:**
1. Show the name (default), it explains restarts.
2. Show only the date and "by a member", names stay in the audit log for the administrator.
**Default in use:** option 1.
**Blocking:** no
**Status: answered 2026-12-20** — owner (#123): Option 1 (show the name). As built, no change.
