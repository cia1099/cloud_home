# R-125 layout review: previews

**Verdict: pass** (third look, 2026-12-30 on the build of commit a6e2970; 0 blocks, 0 polish).

## Third look: the strip while pictures load (2026-12-30, commit a6e2970)

**Covered:** image preview with three pictures held back and one file that is no picture: *Files* and a public folder link, 1280 px in English (light), 390 px in 繁體中文 (dark), Chromium and WebKit.
**Not covered:** a real finger, Safari itself (WebKit clicks were sent as events), 200 % text zoom. Also not: 800 and 1680 px, *Shared with you* (same component).

- **PV-12 fixed.** A slot without its picture is a quiet square with a hairline, 56 px (48 on the phone), also inside the white ring of the open one. Loaded pictures fill their slot and only gain the hairline. The glyph of an unreadable picture stands in the middle, 8 px from every edge (4 on the phone).

![](media/R-125/second/preview-strip-fixed.jpg) 1280 px: three slots still loading; at the end of the strip, the glyph.

## The strip while pictures load (2026-12-29, build of commit d7e23d2)

Public folder link, image preview, 1200 x 760 and 390 x 780 px, Chromium and WebKit, with some small pictures held back. Only this was looked at; not on *Files* or *Shared with you*, which use the same strip.

- **PV-12** (polish) A slot without its picture shows nothing, so the strip has a hole or seems to end, and the white ring of the open picture stands around black. **Expected:** the quiet square of the Photos strip (`photos-spec.md` 8.1). **Fix,** the same values as there:
  - `.pv-strip button { position: relative; background: rgba(255,255,255,.12) }`
  - `.pv-strip button::after { content: ""; position: absolute; inset: 0; border-radius: inherit; box-shadow: inset 0 0 0 1px rgba(255,255,255,.3) }`
  - Tried in the running app. The fill alone is too weak on the black strip, because slots are dimmed to .55; the hairline makes the shape clear and also holds dark pictures. A stronger fill (.24) without the line looks like a grey picture. No shimmer.
  - ![](media/R-125/second/preview-strip-slot.jpg) As built, then with the fix.

## Second look (2026-12-29)

Merged app of 2026-12-29 (not rebuilt), invented data. All eleven findings are fixed and no new fault was seen.

**Covered:** image, PDF, damaged PDF, video (paused, playing, speed, *More*, shortcuts), a format that cannot be played, audio, Markdown (read, edit, unsaved change), public video page. 390, 800, 1280 and 1680 px in Chromium and WebKit, light and dark, 简体中文 and 繁體中文 once per screen.
**Not covered:** a real finger on a touch screen, real mouse clicks in WebKit (screen locked, clicks were sent as events), Safari itself, 200 % text zoom, reduced transparency, full screen, Picture in Picture, subtitles, swipe.

| Id | Result |
|---|---|
| PV-1 | Fixed: 72 px bar, second line white at 90 %. |
| PV-2 | Fixed: Play button 56 px, a press in its middle starts the video. |
| PV-3 | Fixed: the question has *Save*, *Discard* and *Keep Editing*, focus on *Save*; one Esc closes only the question. |
| PV-4 | Fixed: the open picture is in the middle of the strip to 0.0 px at 390 and 1280. |
| PV-5 to PV-11 | Fixed: all seven speeds visible at 800, shortcuts in one column on the phone, words and table whole. |

**Pictures:** `second/sf-strip-phone.jpg` (before: `pv-strip.jpg`).

## First look (2026-12-29)

**Verdict then: changes needed** (3 blocks, 8 polish). The layer itself is good: margins (56 x 40, tablet 32 x 28), radius 20, blurred backdrop, nothing behind it moves, and it fits the shape of the picture. Reviewed 2026-12-29, build of `agent/manager`, invented data.

**Covered:** image (wide, tall, next, Share from the preview), PDF (zoom, last page, damaged file), video (paused, playing, controls hidden, speed menu, *More* on the phone, shortcuts, closed), format that cannot be played, audio (paused, playing, speed), Markdown (read, end of a long note, edit, unsaved change, both columns), public video page. 390, 800, 1280, 1680 px in Chromium and WebKit; dark and light, three languages.
**Not covered:** full screen, Picture in Picture, subtitles, *Next in 5 s*, converting, swipe on a real screen, MP4 in Safari itself. In some WebKit pictures the blur behind the layer was missing right after opening; that may be the test browser, look at it once in Safari.

## Blocks

### PV-1 The second line of the title cannot be read on a bright picture
- **Where:** images and videos, 800 px and wider, both engines, also on public folder links (SF-2).
- **Expected:** at least 4.5:1; the player's top bar is 72 px with `rgba(0,0,0,.72)` (`player-spec.md` 2). **Actual:** "5 of 12" / "928 kB" is `#a1a1a6`, 12.5 px at y 30-47 of a bar of 56 px whose shade is nearly gone there. On the teal sky of the test picture about 1.3:1; on yellow and cyan the line disappears.
- **Fix:** `.pv-top { min-height: 72px; background: linear-gradient(rgba(0,0,0,.72), rgba(0,0,0,.62) 60%, transparent) }`, `.pv-top small { color: rgba(255,255,255,.9) }`: 5.6:1 even over white. The lightbox and the player then share one top bar.
- ![](media/R-125/pv-caption.jpg)

### PV-2 Public video on a phone: tapping Play does not play
- **Where:** `/s/:token` of a video, 390 px, both engines. **Steps:** tap the middle of the round Play button.
- **Expected:** it plays (`player-spec.md` 2). **Actual:** the control bar (y 285-435) lies over the three round buttons (Play 303-375) in the 192 px high picture. A tap on the centre hits the bar and does nothing; a tap on the lower part of the button hits the seek row and jumps to the middle of the film (0:15). There is no other Play button on the phone.
- **Fix:** in an embed lower than 260 px: buttons 44 / 56 / 44 px, moved up so that their lower edge is 8 px above the seek row; `.pl-bar { pointer-events: none }`, its children `auto`.
- ![](media/R-125/pv-pubvideo.jpg)

### PV-3 Unsaved Markdown: Enter throws the text away
- **Where:** all widths, both engines. **Steps:** Edit, type, close.
- **Expected:** *Save changes to "{name}"?* with **Save** (default), Discard, Keep Editing (`app-spec.md` 13.4). **Actual:** "Discard your changes?" with a red *Discard* first and **focused**, *Cancel*, and no way to save. Esc does not close the alert the first time.
- **Fix:** the three buttons as specified. In `ConfirmDialog.tsx` the focus starts on *Cancel* for every destructive alert (measured: *Empty Trash* also opens with the red button focused, so Enter deletes everything for good).
- ![](media/R-125/pv-ask.jpg)

## Polish

| Id | Finding | Expected, actual | Fix |
|---|---|---|---|
| PV-4 | The strip does not show the open picture when the preview opens on a later one | Centred on the first frame (`photos-spec.md` 8.1). "10 of 12": the strip stays at scroll 0, the picture is at 517-571 of 390 (1280: 1017-1079 of 852) | Centre in a layout effect once the dialog is open, not in the ref callback ![](media/R-125/pv-strip.jpg) |
| PV-5 | Phone audio: Play and the two 10 s buttons lie on the lower part of the cover and cut the note | The cover stays free (`player-spec.md` 10) | Buttons under the title, 24 px below it ![](media/R-125/pv-audio.jpg) |
| PV-6 | Phone: *More* in the player is a speedometer | `···` (`player-spec.md` 2) | `more` icon |
| PV-7 | 800 px: the speed menu ends in the middle of 1.75x, 2x is hidden (322 px of content in 254) | All seven rows visible | Rows 34 px in a player lower than 460 px, or let the menu leave the picture ![](media/R-125/pv-speed.jpg) |
| PV-8 | Phone with a keyboard: the shortcut list is wider than the screen; the player scrolls 169 px sideways and the names are cut off | One column (`player-spec.md` 4) | `width: min(560px, 100% - 24px)`, one column under 700 px ![](media/R-125/pv-shortcuts.jpg) |
| PV-9 | Phone: short table columns break inside words ("Da-y", "Swi-m") | Words stay whole, a wide table scrolls | Cells `overflow-wrap: normal; word-break: normal`, table in a scrolling box ![](media/R-125/pv-table.jpg) |
| PV-10 | *Edit* is at the left on the phone and at the right on every other width | One place | `margin-inline-start: auto` on the phone too |
| PV-11 | Phone: buttons of the Markdown bar are 36 px high | 44 px | See SH-8 |

SF-8 (list without bullets) applies here too.
