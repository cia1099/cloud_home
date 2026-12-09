# R-102 backlog: designer questions found in `design/`

Gone through on 2026-12-10: `design/chat-security-spec.md`, `photos-map-spec.md`, `collections-spec.md`, `folder-colors-spec.md`, `marquee-spec.md`, `photos-spec.md`, `player-spec.md`, `app-spec.md`, `system.md`, `reviews/interaction-audit.md`, `reviews/app-review.md`, and the end of `glossary.md`. 41 questions found: **22 moved** to the files below, **19 dropped** as already settled. Each design doc now holds a one-line link instead of the question text.

## Moved (still open)

| File | Questions | From |
|---|---|---|
| `R094-designer.md` | Q-R094-designer-1 to 5 | `chat-security-spec.md` section 11 (old 1, 2, 4, 7, 8) |
| `R099-designer.md` | Q-R099-designer-1 to 7 | `photos-map-spec.md` section 11 (old 1, 2, 3, 4, 6, 8, 10) |
| `R078-designer.md` | Q-R078-designer-1 to 4 | `collections-spec.md` section 14 |
| `R077-designer.md` | Q-R077-designer-1, 2 | `photos-spec.md` section 17 (old 3, 4) |
| `R081-designer.md` | Q-R081-designer-1 | `folder-colors-spec.md` section 1 note |
| `R098-designer.md` | Q-R098-designer-1 | `marquee-spec.md` section 7 (old 1) |
| `R076-designer.md` | Q-R076-designer-1 | `player-spec.md` section 18 (old 1) |
| `R089-designer.md` | Q-R089-designer-1 | `reviews/interaction-audit.md` (old 2) |

## Dropped (settled)

| Question | Settled by |
|---|---|
| chat-security 3: auto sign-in after reset | SPEC.md R-092 CHG 2026-12-09: no automatic sign-in after a reset |
| chat-security 5: rename "Ways to sign in" | SPEC.md R-093 names the Settings section *Sign-in methods* |
| chat-security 6: Telegram wording | SPEC.md R-091 (owner wording: "Connect Telegram", bot username) |
| photos-map 5: first-time card | SPEC.md R-099 privacy decision: one sentence in Settings before the map is first turned on |
| photos-map 9: cluster click, card or zoom | SPEC.md R-099 CHG 2026-12-09: a click on a pin or cluster opens the place card |
| photos-map 11: geocoding cost and consent | SPEC.md R-099 CHG (provider's address lookup in the browser) and APPROVALS A-016 approved |
| photos-map 12: privacy sentence | SPEC.md R-099 CHG (lookup and Directions send a clicked spot to the provider) and A-016 |
| photos-map 13: travel mode and origin | SPEC.md R-099 CHG: start = current location by plain link, no paid API |
| photos-map 14: iPhone and `geo:` | SPEC.md R-099 CHG 2026-12-09: Apple Maps link on Apple devices |
| photos-map 15: Directions on desktop without provider | SPEC.md R-099 CHG: `geo:` link only on phones; Apple Maps on Apple devices |
| photos-spec 1: "Drive" mode name | SPEC.md R-077: the owner's own wording, "Drive \| Photos" |
| photos-spec 2: phone mode switch | SPEC.md R-077 ("a tab on a phone") and R-078 (tabs at the bottom on phone) |
| player 2: resume without asking | SPEC.md R-076 (a): remember the position and resume |
| player 3: subtitle size options | R-076 (c) asks only for subtitle choice; not in v1, designer decision |
| player 4: mention conversion later | APPROVALS A-007 approved; R-076 (d) builds transcoding, so no "maybe later" text |
| marquee 2: modifier re-read during drag | designer decision (read once at press); R-098 does not ask; accepted done |
| audit 1: click selected name to rename | owner rule 1 (designer.md): "click a name to rename" |
| audit 3: selection model in Trash and Shared | SPEC.md R-086 (applies in My Files, Shared with you, Trash, Photos) and owner rule 6 |
| audit 4: name exists on move | SPEC.md R-085: show what the server does (rename or error), never lose a file; accepted |

Also removed from `app-spec.md`: "owner question 1" (move conflict, settled by R-085) and "owner confirmation pending" (settled by R-086); and the "open item for the manager" on Shared with You (settled by R-071, done).

## Not checked line by line

`glossary.md` is a table of strings (only its last 60 lines and its header were read) and the first halves of `collections-spec.md`, `photos-spec.md`, `marquee-spec.md` and `photos-map-spec.md` were read only for their question sections and inline references. Run the grep from R-102 to catch anything missed.
