# Questions from the designer: interaction audit (R-089)

Design: `design/reviews/interaction-audit.md`.

## Q-R089-designer-1: What does a long press do on touch: open the item menu, or start selecting?
**Context:** Owner rule 6 names long-press on touch but not its meaning. iOS Files and Photos open a menu; Android starts selection. The app must use one meaning in My Files, Trash, Shared with you and Photos.
**Options:**
1. Open the item menu, whose first row is *Select* (iOS style).
2. Start selection directly (Android style).
**Default in use:** option 1 in My Files and Photos.
**Status: answered 2026-12-12** — owner: Option 2, adapted by device as R-105 does. On touch, a long press on an item starts selecting (then slide to select more) in My File, Trash, Shared with you and Photos; the item menu is the "..." button. Long press on empty space keeps the area menu. Desktop: right-click menu as built.
