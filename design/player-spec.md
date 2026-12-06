# Media player: design spec (R-076)

For the frontend engineer. Read with `design/system.md` Part 2 and `design/glossary.md` table G (keys `pl.*` and `sc.*`, same as `design/mockups/media/assets/i18n.js`).

**Mockup:** `design/mockups/media/player.html`. A simulated clock stands in for the media element (the product uses a real `<video>` / `<audio>` and the same UI). **Review** tab: state (paused, resume toast, playing, controls hidden, buffering, subtitles on, speed menu, subtitles menu, More menu (phone), shortcuts, double-tap seek, autoplay next, audio, unsupported format, load error), context (Preview layer / Public share page), language, appearance, device frame, reduced motion. URL: `?state=`, `?ctx=preview|share`, `?subs=en|zh-Hans|zh-Hant|off`, `?lang=`, `?theme=`, `?dev=phone|tablet`, `?rm=1`. The mockup is fully keyboard-operable (try Space, K, J, L, arrows, `<`, `>`, M, C, F, 0-9, Home/End, `?`).

**Thesis.** The player disappears while it plays and answers every key a person already knows from a good player. Controls are a quiet white row on a soft gradient; there is no brand colour in it. The one distinctive detail: the seek track thickens and grows a knob only when you reach for it, and the subtitle plate lifts out of the way of the controls instead of being covered by them.

## 1. Where it lives

| Context | Container |
|---|---|
| My Files, Shared with you, Photos (never: images only) | the preview layer (`.pv`, route `/preview/:id`), **dark** in both themes (a video stage is black; the theme changes only the chrome around it). Desktop and tablet: a layer with margin and a blurred, dimmed backdrop that closes it (`app-spec.md` 13.4); phone: edge to edge |
| Public share page `/s/:token` | embedded in the page card: 16:9 box, max width 760 px, radius 20 px (`--r-l`), `--sh-2`, centred above the title block; the page is themed, the player is dark. Same component, same controls, no close button |

Always show video at its **original aspect ratio**, `object-fit: contain`, never cropped (HIG `playing-video.md`: "Always display video content at its original aspect ratio"). The mockup draws a 16:9 picture cropped with `slice` only because its artwork is an illustration.

## 2. Layout and sizes

```
desktop / tablet                                  phone
+--------------------------------------------+   +--------------------------+
| X  name · size · format           share  dl |   | <  name        share  dl |
|                                            |   |                          |
|                  (video)                   |   |  (video 16:9, centred)   |
|              subtitle plate                |   |  [<<10]  [ ▶ 72 ]  [10>>]|
| ───●────────────────────────  scrub 36 hit |   | ──●──────── scrub        |
| ▶  ⟲10 10⟳  🔊━━  1:23 / 3:15     1×  CC PiP ⛶ ⌨ |   | 1:23 / 3:15     CC  ···  ⛶ |
+--------------------------------------------+   +--------------------------+
```

| Element | Size and style |
|---|---|
| Top bar | `min-height 72 px`, padding 10 / 12 px, gradient `rgba(0,0,0,.72)` to transparent; close 44 px (X; chevron on phone); title 15/600 white (ellipsis), secondary 13 px `rgba(255,255,255,.72)` ("2.1 GB · MP4"); Share, Download 44 px icon buttons |
| Control bar | bottom, padding 56 px 16 px 10 px, gradient `rgba(0,0,0,.8)` at the bottom, `rgba(0,0,0,.66)` at 55 %, transparent at the top. Every text on it sits on >= `rgba(0,0,0,.66)` so white text is >= 7.2:1 even over a white frame |
| Seek track | hit area 36 px high (the whole row is the target); drawn track 4 px, 6 px on hover, drag or focus (`--d1`); track `rgba(255,255,255,.50)`, buffered `rgba(255,255,255,.74)`, played `#fff`; knob 14 px white with `0 1px 4px rgba(0,0,0,.5)`, scale 0 to 1 on hover/drag/focus; hover tooltip (time, 13/600, `rgba(34,34,36,.88)`, radius 8) follows the pointer; track vs the scrim even over a white frame 3.15:1 |
| Control row | 48 px high, 4 px gaps: Play/Pause 48 (26 px icon, filled), Back 10 s and Forward 10 s 44 px (26 px icon with a "10"), Volume 44 + a slider that opens 0 → 88 px on hover/focus-within (`--d2`), time `14/500 tabular-nums` "1:23 / 3:15" (the total in `rgba(255,255,255,.72)`), spacer, Speed text button (min 52 x 36, 14/600, "1×"), Subtitles (CC) 44, Picture in Picture 44, Full Screen 44, Keyboard Shortcuts 44. Icons are the 24 px set of system.md section 18 (1.75 stroke), white |
| Centre button (desktop) | 72 px circle `rgba(30,30,32,.62)` + 20 px blur with a 32 px play glyph; shown when paused (and in the first frame); hover scales 1.04, press .96. Hidden while playing |
| Phone | the centre shows three buttons at all times controls are visible: Back 10 (56 px circle), Play/Pause (72 px), Forward 10 (56 px), 40 px apart; the bottom row keeps only time, CC, More (`···`), Full Screen; Speed, Autoplay next and Picture in Picture live in More. Targets 44 px minimum |
| Subtitle plate | `lang`-tagged, centred, max width 80 %, bottom 4.5 % of the frame; 20/500 white (16 px phone) on `rgba(0,0,0,.66)`, radius 6 px, padding 3 x 10 px, `line-height 1.5` (1.6 for CJK), `box-decoration-break: clone` so wrapped lines each get a plate; when the controls are visible the plate sits 112 px above the bottom (`bottom` transition `--d2`) so it is never covered; contrast white on the plate >= 7.2:1 |
| Menus | `--pv-glass` `rgba(34,34,36,.88)` + 24 px blur, radius 14, 6 px padding, min width 240 px, items 40 px high (44 px on phone), 15/500, hover/focus fill `#0071e3` with white text (4.70:1); radio items show a check in an 18 px column; shadow `0 16px 60px rgba(0,0,0,.55)` + 1 px `rgba(255,255,255,.16)` ring; opens from the button (bottom-right on desktop; a full-width sheet 12 px from the sides on phone) with the 0.16 s pop (`scale .985`) |
| Toasts | `--pv-glass`, 44 px min height, radius 22 px, 14/500; bottom-start, 112 px above the bottom (148 px phone) |

Auto-hide: while playing, controls, top bar and cursor fade out (`--d2`) after **3 s** without pointer movement, touch, or key press. They stay visible when paused, ended, buffering for more than 500 ms, while a menu or dialog is open, while keyboard focus is inside the control bar, and always in the audio variant. Pointer movement, a key press, or a tap shows them again.

## 3. Controls: behaviour and names

| Control | Accessible name (`aria-label`) | Behaviour |
|---|---|---|
| Play / Pause | "Play" / "Pause" | toggles; label and glyph follow state; Space or K |
| Back 10 s / Forward 10 s | "Back 10 seconds" / "Forward 10 seconds" | +/- 10 s, clamped; flashes the seek indicator (section 8) |
| Seek | `role=slider` "Position", `aria-valuetext` "1:23 / 3:15" | click/drag/touch-drag to seek; keyboard: Left/Right 5 s, Page Up/Down 10 s, Home/End; while dragging the video keeps the last frame and the time updates; seeking beyond the buffered range shows the spinner after 500 ms |
| Volume | "Mute" / "Unmute" button; `<input type=range>` "Volume" 0 to 100, step 5 | mute stores the previous level; volume persists per device (`ch.player.volume`, `ch.player.muted`); not shown on phone (hardware buttons) |
| Speed | "Playback Speed", `aria-haspopup=menu`, `aria-expanded` | opens the speed menu; the button text shows the current speed |
| Subtitles | "Subtitles", `aria-pressed` when a track is on | opens the subtitles menu; hidden when the file has no subtitle files **and** none are loading (the keyboard shortcut C then does nothing) |
| Picture in Picture | "Picture in Picture" | `video.requestPictureInPicture()`; the button is omitted when `document.pictureInPictureEnabled` is false or on audio |
| Full Screen | "Full Screen" / "Exit Full Screen" | `requestFullscreen()` on the player container (so the control bar stays); on iPhone Safari (no element fullscreen) use `video.webkitEnterFullscreen()` and hide the control when neither exists |
| Keyboard Shortcuts | "Keyboard Shortcuts" | opens the overlay; not on phone |
| Close / Share / Download | "Close", "Share", "Download" | as in the preview layer |

Buttons have the app focus ring but in `--pv-accent` (`#64b5ff`, 7.3:1 on the glass): `outline: 3px solid #64b5ff; outline-offset: 2px` (the player does not use `--focus` because `#0071e3` on black is 4.6:1 only for text, not a thin ring).

## 4. Keyboard shortcuts (exact)

Active while the player has the page focus and no text field is focused. Shortcuts that conflict with a focused button (Space on a button) leave the button's own behaviour.

| Key | Action |
|---|---|
| Space, K | play / pause |
| J / L | back / forward 10 s |
| Left / Right | back / forward 5 s |
| Up / Down | volume +5 / -5 (unmutes on Up) |
| M | mute / unmute |
| F | enter / exit full screen (Esc leaves full screen first, a second Esc closes the preview) |
| `<` / `>` (Shift+, Shift+.) | next slower / faster speed on the list 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2; shows "Speed 1.25×" for 1.2 s (live region) |
| C | subtitles on (last used, else the UI language track, else the first) / off |
| P | picture in picture |
| 0 to 9 | jump to 0 % to 90 % |
| Home / End | start / 1 s before the end |
| N / B | next / previous media file in the folder |
| `?` | open the shortcut list (also the keyboard button); `?` or Esc closes it |
| Esc | close menu, then dialog, then full screen, then the preview |

The overlay: a 560 px dialog (`--pv-glass`, radius 22, 20 px 22 px padding, `role=dialog`, `aria-modal`, labelled "Keyboard Shortcuts", close button, Esc), two columns on desktop/tablet, one on phone, groups **Playback, Seek, Volume, View, Files**, each row 34 px high with a hairline and `<kbd>` caps (min 26 x 26, radius 7, 13/600). Strings: `sc.*`.

## 5. Speed menu

Header "Playback Speed" (12.5/600, 70 % white); seven `menuitemradio` rows: 0.5×, 0.75×, **Normal** (the 1× row is the word Normal), 1.25×, 1.5×, 1.75×, 2×; check on the current one. Choosing closes the menu and shows the "Speed {s}×" live pill (top centre, 1.2 s). Speed is **not** remembered between files (it resets to Normal) except by an explicit setting later; pitch correction on (`preservesPitch = true`). Arrow keys move in the menu, Enter chooses, Esc closes and returns focus to the button.

## 6. Subtitles menu and rendering

- Source: files next to the video with the same base name and the extension `.srt` or `.vtt` (R-076 c). The track label is derived from the part between the base name and the extension: `movie.en.srt` → "English"; `movie.zh-Hans.srt` → "简体中文"; `movie.zh-Hant.vtt` → "繁體中文" (each label in **its own language**, set with a `lang` attribute, using `Intl.DisplayNames(locale,{type:'language'})` with the language's own locale); no code in the name → the file name (without the base) or "Subtitles". The menu: header "Subtitles", **Off**, one radio row per track, then a one-line hint "Files next to the video with the same name appear here (.srt, .vtt)." (12.5 px, 70 % white; when there are no files the hint reads "No subtitle files found next to this video." and the CC button is omitted).
- Choice: remembered per device by language, `ch.player.subs` (a BCP 47 tag, or `off`); a later video picks the track with the same language if present. Default is Off unless the stored language exists (never auto-on for a stranger's file when the setting is empty).
- Rendering: native `<track kind=subtitles>` cues styled with `::cue` where supported, otherwise a drawn plate (as in the mockup). Server converts SRT to WebVTT. CJK cues: do not letter-space, line height 1.6, break with `line-break: strict`.
- Announcement: `aria-live` "Subtitles: English" on change.
- A subtitle size and background choice is a P2 (not drawn).

## 7. Resume position (R-076)

- Storage: `localStorage` key `ch.pos.{userId}.{fileId}` = `{"t": seconds, "d": duration, "u": updatedMs}`; written at most every 5 s while playing and on pause, `visibilitychange` hidden, and `pagehide`; capped at the 500 most recent entries (drop the oldest); removed on sign-out (per-account isolation).
- On open: if `t >= 5` and `t <= d - 10`, seek to `t`, stay **paused** (browsers block autoplay with sound; a deliberate Play is the contract) and show the non-modal toast "Resumed at 1:23" with a text button **Start Over** (6 s, `role=status`; pressing Play does not dismiss it, Start Over seeks to 0 and removes it). HIG `playing-video.md` says to avoid asking people if they want to resume and to resume automatically; this toast is information plus an escape hatch, not a question.
- At the end (within 10 s of `d`, or `ended`) the stored position is cleared, so the next open starts at 0.
- Audio resumes the same way (only for tracks longer than 10 minutes, to avoid resuming songs; configurable constant).

## 8. Touch gestures (phone and tablet touch)

| Gesture | Zone | Result |
|---|---|---|
| Single tap | anywhere on the frame | show or hide the controls (not play/pause; the centre button plays). While paused the controls stay |
| Double tap | left 34 % / right 34 % of the frame | back / forward 10 s |
| Further taps within 400 ms of the previous | same side | add 10 s each; the label shows the running total ("+20 s", "+30 s") |
| Double tap | centre 32 % | play / pause |
| Drag on the seek bar | seek track | scrub with the time label; release commits |

Feedback: a translucent rounded ripple (`rgba(255,255,255,.16)`) on the tapped third, scale .7 to 1.02 and fade over .6 s, with a double chevron and the label ("+10 s", `15/600`, text-shadow) centred in that third; the centre play/pause trio hides while the indicator shows (700 ms). No vibration. Disabled when the file is shorter than 20 s. On a mouse: single click plays/pauses (after 260 ms to tell it from a double click), double click on the left/right third seeks 10 s, double click on the centre toggles full screen. Swipe gestures for volume/brightness are not used (system ones exist).

## 9. Autoplay next (R-076 optional)

- Setting "Autoplay Next" (a switch in the More menu on phone; in the settings page on desktop, default **on** for audio, **off** for video), stored per device.
- Order: the files of the same kind in the folder, in the folder's current sort; stops at the last one. Applies in My Files, Shared with you folders; not on single-file public share pages.
- At the end, if on: a card appears bottom-end ("Next: {name} in 5 s", a 3 px draining bar, **Cancel** and **Next**), 300 px wide, `--pv-glass`, `role=alertdialog` with focus on Next. At 0 the next file opens in the same player with the resume rules applied (it starts playing, because the person just played); Cancel leaves the ended frame with the Replay glyph on the centre button. Under reduced motion the bar does not drain: the number counts down as text.

## 10. Audio variant

Same transport row without Subtitles, Picture in Picture and Full Screen; adds Previous / Next track (`skipp`, `skipn`) around the 10 s buttons. Stage: ambient blur of the cover colours (`filter: blur(60px) saturate(1.4)`, opacity .55) on black; cover 248 px (264 px phone) square, radius 16, shadow `0 24px 60px rgba(0,0,0,.55)`; title 24/700, artist 17/400 (`rgba(255,255,255,.88)`), album 15 (`rgba(255,255,255,.72)`). **Controls never auto-hide.** No cover: the 248 px tile in `--k-audio` gradient with the music glyph (system.md). Missing tags: title = file name without extension, "Unknown Artist", "Unknown Album" (hidden if empty rather than shown, on the share page). Cover from the tags if the backend provides it (R-076 b).

## 11. States

| State | Behaviour |
|---|---|
| **Loading** | black stage, poster frame if known (R-076 b), a 44 px spinner (3 px ring `rgba(255,255,255,.25)`, top arc white, 0.9 s) **after 500 ms** with no other content (HIG: show a loading screen only if it takes longer; "Avoid displaying loading screens when possible"); `role=status` "Buffering". Reduced motion: static partial ring |
| **Ready / paused** | first frame or poster, centre play button, controls shown |
| **Playing** | controls auto-hide after 3 s |
| **Buffering** | spinner over the frame, the time keeps its value, controls stay visible |
| **Ended** | last frame, controls visible, centre button shows a replay glyph (`refresh`), autoplay card if enabled |
| **Resumed** | toast, section 7 |
| **Cannot play (unsupported format)** | see below |
| **Load error** | when the network fails or the response is not media: 72 px tile (wifi-off glyph), "Can't Load the Video", "The connection was interrupted. Check your network, then try again.", primary **Try Again** (re-requests with the position kept) |

**Unsupported format.** Triggers: `video.canPlayType(mime)` returns "" for the file's type before loading, or the media element fires `error` with `MEDIA_ERR_SRC_NOT_SUPPORTED` / `MEDIA_ERR_DECODE`, or the backend marks the file unplayable. The player controls are **not** drawn; the stage shows a centred state:

- 72 px tile (`rgba(255,255,255,.12)`, radius 22) with a film glyph crossed by a diagonal; title "This format can't be played in the browser" (24/700 white, 22 phone); body "Browsers can't play {fmt} files. Download {name} and open it in a media player on your device." (15, 70 % white, line-height 1.5; 1.6 CJK; the name wraps with `overflow-wrap: anywhere`); optionally a mono detail chip "Container Matroska · Video HEVC" (12.5 px; only if the backend reports container and codec, otherwise omitted); one primary button **Download (4.7 GB)** (44 px high, `#0071e3`, white text 4.70:1). Close and Share stay in the top bar. The button downloads the original through the normal download endpoint (Content-Disposition attachment).
- Until `ffmpeg` is approved (R-076 d) this is the only message. Formats expected to play: MP4 (H.264/AAC), WebM (VP8/VP9/AV1 + Opus/Vorbis), MP3, AAC/M4A, FLAC, WAV, OGG, depending on the browser (the wiki lists them). Formats that are unsupported by default: MKV, AVI, WMV, and HEVC outside Safari.
- **If transcoding is approved and configured** (not drawn, strings to add then): "Preparing a playable version…" with an indeterminate bar and a Cancel link while the job runs; and when the server has no ffmpeg or the job queue is full: "Conversion isn't available on this Cloud Home." / "Too many conversions are running. Try again in a moment." plus the same Download button. The unavailable case must never hide the Download button.

## 12. Media Session (R-076)

`navigator.mediaSession.metadata = new MediaMetadata({ title, artist, album, artwork })`: title = tag title or file name without extension; artist/album from tags (omit when empty); artwork = poster/cover at 96, 256, 512 px (`image/jpeg`). Action handlers: `play`, `pause`, `seekbackward` (10 s), `seekforward` (10 s), `seekto`, `previoustrack` and `nexttrack` (folder neighbours of the same kind), `stop` (closes). Update `setPositionState` on `timeupdate` (at most once per second) and on rate change. Clear metadata when the player closes.

## 13. Tokens (player)

| Token | Value | Use |
|---|---|---|
| `--pv-bg` | `#000` | stage |
| `--pv-text` / `--pv-text-2` | `#fff` / `rgba(255,255,255,.72)` | text; 6.55:1 for secondary on the blended menu (`#3d3d3e` worst case) |
| `--pv-track` / `--pv-buf` | `rgba(255,255,255,.50)` / `rgba(255,255,255,.74)` | seek track, buffered |
| `--pv-glass` | `rgba(34,34,36,.88)` | menus, dialog, toasts, tooltip |
| `--pv-hover` | `rgba(255,255,255,.14)` | icon button hover |
| `--pv-line` | `rgba(255,255,255,.16)` | rings, row hairlines |
| `--pv-accent` | `#64b5ff` | focus ring, text buttons on glass (7.3:1) |
| Primary / selected fill | `#0071e3` | white text 4.70:1; `#0a84ff` is **not** used behind white text (3.65:1) |
| Danger text | `#ff8a7a` on black 8.4:1 | |

Prefers-contrast more: `--pv-text-2` becomes `#fff`, `--pv-track` becomes `.70`. Reduced transparency: `--pv-glass` is opaque `#2c2c2e`, blur off.

## 14. Motion

| What | Duration / curve | Reduced motion |
|---|---|---|
| Controls fade in/out | `--d2` `--ease` | instant |
| Seek track thicken, knob scale, tooltip | `--d1` | instant |
| Volume slider open | `--d2` | instant |
| Menu pop | .16 s `--ease`, `scale .985` | none |
| Dialog | `--d2` `--ease-spring` from scale .94 | fade only |
| Toast / next card | 10 px rise `--d2` | fade only |
| Double-tap ripple | .6 s `--ease` | label only, no ripple |
| Subtitle plate lift | `bottom` `--d2` | instant |
| Autoplay bar drain | 5 s linear | countdown number only |
| Spinner | .9 s linear loop | static partial ring |

Video playback itself is not affected by `prefers-reduced-motion`; autoplay of the next item is a setting, not motion.

## 15. Accessibility

- All controls are real `<button>`s with names (section 3); the seek control is a slider with `aria-valuetext`; the time label is `aria-hidden` (the slider carries it).
- Live regions: "Playing"/"Paused" (polite, announced on state change from keyboard shortcuts), "Speed 1.25×", "Subtitles: English", "Buffering" spinner `role=status`.
- Focus order: close, share, download, (center buttons on phone), seek, play, back, forward, mute/volume, speed, subtitles, PiP, full screen, shortcuts. Focus never lands on a hidden control: Tab shows the controls first.
- Targets 44 px on touch (36 px for the speed text button's height with a 44 px effective area on touch).
- Captions are the subtitles feature; there is no auto-generated captioning. Hearing-impaired users: subtitle choice persists; the overlay and menus have 4.5:1 text everywhere.
- `prefers-reduced-motion`, `prefers-reduced-transparency`, `prefers-contrast` as in sections 13 and 14.
- No sound before a deliberate gesture; no autoplay on open.

## 16. Data and backend assumptions (gaps if `/docs` lacks them)

1. **Range streaming** (`206`) of the original for `src`; already planned in R-076.
2. **Subtitle listing**: `GET /files/:id/subtitles` → `[{ "id", "name", "lang" (BCP 47 or null), "format": "srt"|"vtt" }]` for sibling files with the same base name; and `GET /files/:id/subtitles/:sid.vtt` (SRT converted on the fly). For public shares the same under `/public/shares/:token/...`.
3. **Duration, poster and audio tags** (title, artist, album, cover) in the file metadata (R-076 b): `duration_seconds`, `poster` URL (thumbnail endpoint), `tags`.
4. **Playability hint** (optional): `container` and `video_codec` from a lazy probe, so the unsupported message can name them; without it the chip is omitted. Also a `playable` boolean the server may set from its own knowledge.
5. **Neighbours**: ids of the previous/next media file of the same kind in the folder in the current sort, for Autoplay Next and Media Session (can be computed client-side from the folder listing the preview was opened from; needed only for the public share of a folder).
6. Transcoding status endpoint when R-076 d is approved (job state: queued, running, ready, unavailable).

## 17. Done-when checklist for the frontend

- All shortcuts of section 4 work on a real `<video>` in Chromium and WebKit; Space does not scroll the page.
- Resume writes at most every 5 s and clears near the end; per-account key.
- Double-tap seek accumulates; single tap toggles the controls; works at 390 px.
- Subtitle menu lists sibling files; Chinese tracks render with the right font (`lang`); plate lifts above the controls.
- Unsupported format shows the message and a working Download; a 2 GB seek does not read the whole file (backend test).
- Light/dark page around the player, all three languages, reduced motion, reduced transparency, keyboard-only walkthrough, 200 % text.

## 18. Open questions for the owner

1. Autoplay Next default: on for audio, off for video. Confirm.
2. Resume without asking (this design) vs asking; HIG recommends resuming silently, so the toast is informational.
3. Subtitle font size/background options are not designed (P2). Needed in v1?
4. Should the unsupported-format message mention that conversion may come later? It does not today.

## 19. Layer, leaving and pointer behaviour (R-087, R-088, rules in `system.md` section 24)

**19.1 Layer.** Size, margin, backdrop and the dismissal rules are in `app-spec.md` 13.4 and apply to the player unchanged: a click on the backdrop closes it, a click on the picture or any control never does, and a press that starts on the seek bar, a menu or the picture and ends on the backdrop never does. **Full screen** (F or the button) is real full screen of the player container: no margin, no backdrop; Esc leaves it first. On phone the layer is edge to edge and closes with the close button, the system Back or swipe down (swipe down is **images only**; on video and audio the swipe belongs to nothing, so it cannot fight with seeking; the player has the close button).

**19.2 Leaving stops what belongs to the layer (rule 5).** Closing the layer by any path (button, Esc, backdrop, Back, swipe), opening another file (the old element is paused and released before the new one loads; only one media element ever plays), the file being deleted or disappearing after a refresh, sign-out, and `pagehide` all: pause, release the source, leave Picture in Picture, clear the Media Session metadata and action handlers, and write the resume position once. If Picture in Picture is open when another video is opened, the new video replaces the old one in that window, never two sounds. On the public share page there is no layer; the player stops on `pagehide` only (a tab switch does not stop audio, because the Media Session shows the control).

**19.3 Pointer behaviour on the picture (rule 1).** Desktop and any fine pointer: **click** the picture = play / pause (with the same centre-glyph flash as the touch ripple, 200 ms), **double-click** = full screen on / off (the two play/pause toggles of a double-click cancel out; the first toggle is not delayed). Touch behaviour stays as in section 8 (tap shows or hides the controls). A click on the controls never reaches the picture. The audio cover does the same on click.

**19.4 Popovers close on an outside click (rule 3).** The speed menu, subtitles menu, More menu (phone), volume slider and the shortcuts overlay close on a click outside them, on Esc and when another one opens; the click that closes a popover is consumed (it does not also toggle play or close the layer). Esc order: popover, shortcuts overlay, dialog, full screen, layer.

**19.5 Done when (added).** Browser tests: backdrop click closes the layer and stops the media (video A to video B leaves exactly one playing element and no stale PiP); a drag that starts on the seek bar and ends on the backdrop does not close; click toggles play, double-click toggles full screen; an open menu is closed by an outside click without closing the layer.
