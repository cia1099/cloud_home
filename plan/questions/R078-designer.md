# Questions from the designer: photo collections (R-078)

Design: `design/collections-spec.md`.

## Q-R078-designer-1: Should the Hidden album ever get a lock (PIN)?
**Context:** Hidden photos only leave the main views; anyone signed in to the account can open Hidden. The design says so plainly and has no lock.
**Options:**
1. No lock (today).
2. A PIN or password prompt to open Hidden.
**Default in use:** option 1.
**Status: open**

## Q-R078-designer-2: In the duplicate finder, which copy is kept by default?
**Context:** For each group of identical photos the person keeps one and the others go to the trash.
**Options:**
1. Keep the oldest.
2. Keep the copy in the Photos folder.
3. No default; the person must choose in every group.
**Default in use:** option 1.
**Status: answered 2026-12-10**
**Owner's answer:** option 3 (no default; the person chooses in every group)

## Q-R078-designer-3: Show place names in Chinese for the two Chinese languages?
**Context:** The offline place data gives English names ("Beijing, CN"). Showing 北京 or 臺北 needs a localized name column in the data.
**Options:**
1. Yes, localized names for 简体中文 and 繁體中文 (needs extra data).
2. No, keep English place names in all languages.
**Default in use:** option 2.
**Status: answered 2026-12-10**
**Owner's answer:** option 1 (localized place names for 简体中文 and 繁體中文)

## Q-R078-designer-4: May a smart album include hidden photos?
**Context:** A smart album is a saved filter. Today it never shows hidden photos.
**Options:**
1. Never (today).
2. Yes, with a switch on the smart album.
**Default in use:** option 1.
**Status: answered 2026-12-10**
**Owner's answer:** option 1 (smart albums never include hidden photos)
