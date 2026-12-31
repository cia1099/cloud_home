# R-129 layout review: a first password

**Verdict: pass** (second look, 2026-12-31, merge b811ee6; PW-1 to PW-5 fixed, 0 open).

## Second look: PW-1 to PW-5 (2026-12-31)

**Covered:** Chromium and WebKit at 390 x 844 (繁體中文, dark), 800 x 900 (简体中文, light) and 1280 x 800 (English, light); every line below in all six. **Made up in the browser:** Google's window, the chat's answers, no connection, the failing Google part. **Not covered:** a real finger, Safari itself, real mouse clicks in WebKit (sent as events), a screen reader.

| Id | Result | Measured, the same in all six |
|---|---|---|
| PW-1 | Fixed | Google's window closed, blocked, another account, no connection: focus on *Continue with Google*, and Return tries again. Chat too new: on the text button that was used. Chat gone: on the blue button. Wrong code: digits 0 to 6 selected. Fifth wrong code: *Cancel*. *Send Again*: the empty code field |
| PW-2 | Fixed | 16 px between all parts, with and without a message, in both steps; the empty error line is `position: absolute`, 0 px high. *None* state 16 px; on the phone 12 px, the sheet's own spacing for all its parts |
| PW-3 | Fixed | Text button and the text above it start at the same x: 20, 204 and 444 |
| PW-4 | Fixed | A failing `/auth/firebase/config` gives `methods.reauth.google_off` in all three languages; the cursor stays in the field. The blue button loads again: failing, the message returns; working, it goes; the focus is on the button both times |
| PW-5 | Fixed | Field .45 and eye .45 while Google's window is open |

One difference, accepted: when the chat is gone after *Send Again* in step 2, the dialog returns to step 1 with the cursor in the password field, not on the blue button. The password is still there and Return goes on with Google.

## First look (2026-12-31)

**Verdict then: pass** (merge 805dc28; 0 blocks, 5 polish). One short dialog, one field and one blue button. It says what the password is good for and which address belongs to it, every refusal says what to do next, and the typed password is never lost. SE-4 of the R-127 review is closed.

**Covered:** the row and its spinner while the answers are fetched; the dialog with both proofs, only Google, only the chat, none; too short; Google loading, not loaded and tried again; window open, closed, blocked, another account; the refusals too old, not confirmed, off, server error, chat too new, chat gone, no connection, password set elsewhere; code step, wrong code, five wrong codes, *Send Again*, three codes an hour; Esc, Esc while Google's window is open, click outside (empty field), done. 390 x 844, 390 x 560, 800 and 1280 px in Chromium and WebKit; light and dark; English, 简体中文, 繁體中文 (not every combination); an address of 58 characters. Tab, Return and Esc in both engines.
**Made up in the browser:** Google's window, the chat's answers and the refusals. Another account and the password set by Google were judged by the real server.
**Not covered:** the real Google window and a real chat message, an account with only a phone number, 1680 px, a real finger, Safari itself, real mouse clicks in WebKit (keyboard instead), 200 % text, a screen reader, the *Confirm it’s you* step of unlinking.

## Measured, both engines

| What | Wanted | Found |
|---|---|---|
| Dialog, 800 and 1280 | 440 px, centred | 440 at x 180 and 420, middle of the height |
| Phone | sheet, buttons side by side, 50 px; text button 44 | 390 wide, buttons 50, text button 44; tallest 458 of 844 |
| 390 x 560 | everything in view | tallest from 104 to 560, no scrolling |
| Behind the dialog | nothing moves | the row stays in place |
| Sideways scrolling, cut text, page errors | none | none |
| Focus at the start, and after a wrong code | field; digits selected | the same |
| Focus after Esc, Cancel, done | *Set*; done: *Change* | the same |
| Return | step 1: Google; step 2: *Set Password*; none: *Done* | the same |
| Tab | field, eye, text button, *Cancel*, blue button | the same |
| Too short | no window, no code | the same |
| Texts | glossary P | the same, three languages |

## Polish

| Id | Finding | Measured | Wanted |
|---|---|---|---|
| PW-1 | The focus gets lost. While something runs the used button is locked; after a refusal or a closed Google window the focus is on the page. Return then does nothing. After *Send Again* the unlocked code field does not get it either | `document.activeElement` is `body` after closed, mismatch, blocked, offline, chat gone, *Send Again*; 390, 800, 1280. In WebKit the button sometimes keeps it when the answer comes at once | Refused or closed: the button that was used, once it is active again (chat gone: the blue one). *Send Again*: the code field. Five wrong codes: *Cancel* |
| PW-2 | A hole above the text button, the footer, or the sentence of the *none* state: the empty error line still takes a row | 32 px | 16, as everywhere in the dialog: `.dialog > [role=alert]:empty, .dialog-form > [role=alert]:empty { position: absolute }`; the element stays for screen readers |
| PW-3 | The text button is not in line with the text above it | text at x 452, everything else 444; phone 28 and 20 | `margin-inline-start: -8px` on `.dialog-form > .btn.start`, as `.up-act` does |
| PW-4 | Google's part cannot be loaded: "Something went wrong. Please try again.", before the person did anything, and without saying what | `error.UNKNOWN` | `methods.reauth.google_off`. **Gap in my spec**, now in `app-spec.md` 8 |
| PW-5 | While the field is locked, the eye in it stays at full strength though it is locked too | field `opacity` .45, eye 1 | `.ibtn:disabled { opacity: .45 }` |

PW-1 first: it meets everybody who uses the keyboard, and a screen reader loses its place.

## The dimmed look of locked fields

`.input:disabled { opacity: .45 }` is right here: the locked code field and the field behind Google's window read as locked at once. In the code it reaches one more control, the time window in System Update, which is locked while it saves. That was not opened in this look.

## Against Apple's guidelines (apple-design)

- **Good:** the field has a label and says its rule before anyone breaks it (`text-fields.md`, Best practices; `entering-data.md`). The password is never filled in beforehand. Only the ways that exist are named, each by its name (`managing-accounts.md`, Best practices). The likely button is blue and at the end, *Cancel* is always there (`alerts.md`, Buttons). No state by color alone.
- **Found by it:** PW-1 (`accessibility.md`: the keyboard alone must be enough), PW-2 and PW-3 (`layout.md`: spacing and alignment show what belongs together).
- **Thesis:** a quiet utility, on purpose. Nothing to remove but the hole of PW-2.

## Pictures

![](media/R-129/dialog-1280.jpg) Set Password, 1280 px.
![](media/R-129/wrong-phone.jpg) A wrong code, phone, dark, 繁體中文.
![](media/R-129/done-phone.jpg) Done: the row says *Change* and *Unlink* is active.
