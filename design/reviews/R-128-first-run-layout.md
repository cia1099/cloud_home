# R-128 layout review: first account on a new box

**Verdict: pass** (second look, 2026-12-31, merge 805dc28; 0 blocks, 0 polish).

## Second look (2026-12-31)

390, 800 and 1280 px, Chromium and WebKit, light and dark, all three languages (not every combination).

| Id | Result |
|---|---|
| FR-1 | Fixed: "Welcome to Cloud Home", "Sign in to Cloud Home", also in Chinese; titles without the name keep the suffix ("Create your account – Cloud Home") |
| FR-2 | Fixed: the example needs 271 px (繁體中文) and 260 (简体中文) of 314; English 278 of 286 |
| FR-3 | Fixed: 8 px between title and sentence. The rule reaches every page with this pair and is right on all that were opened: first account, sign-in, register, forgot password, request submitted, link not available |

## First look (2026-12-31)

**Verdict then: pass** (web app of commit 8a8968e; 0 blocks, 3 polish). A new box welcomes its first person with one clear task, in the same page they will know later. SI-11 of the R-125 review is closed.

**Covered:** the loading moment; *Welcome to Cloud Home* with email and with phone number; sign-in reached from it; a password on a box without accounts; back to the welcome page; creating the first account from `/photos`; the next visitor; on a box with an account: sign-in, wrong password, *Create your account*. 390 x 844, 390 x 560 (about the room a phone's keyboard leaves), 800, 1280 and 1680 px in Chromium and WebKit; light and dark; English at every width, 繁體中文 at 390 and 1280, 简体中文 at 390 x 560 and 800. Real boxes, real answers; only the answer about the first account was delayed for the loading moment. Tab order in both engines.
**Not covered:** *Sign in with Google*, a visitor who gets "Request submitted", registration closed, a box without its drive or without an answer about the first account, a real finger, a real phone's keyboard, Safari itself, real mouse clicks in WebKit (sent as events), 200 % text zoom, a screen reader.

## Measured, both engines

| What | Wanted | Found |
|---|---|---|
| Card | 400 px centred; phone 24 px margins | 400 at x 200, 440 and 640; 342 at x 24 |
| App icon, title | 64 px; 28 px, phone 26 px | the same |
| Fields and button | 48 px | 48 |
| Touch size | 44 px | switches 48, *Sign In* 48 x 44 |
| Height at 390 x 844 | no scrolling | card 647 px (English), 655 (繁體中文), nothing to scroll |
| At 390 x 560 | scrolls to the button and the last line | scrolls 175 to 183 px, both reached, language switch does not cover anything |
| Email or phone number | nothing moves | card and all fields stay in place |
| Loading | nothing but the spinner | spinner in the middle, no heading, window title "Cloud Home" |
| No account yet | own sentence, fields not marked | the same; cursor in the first field; the form keeps what was typed |
| Wrong password on a normal box | both fields marked | the same |
| Cursor at the start | first field with a mouse, none on touch | the same |
| After the first account | the page asked for; then the box opens on sign-in | `/photos`; next visitor `/signin` |
| Tab order | name, email or phone, field, password, eye, button, *Sign In*, languages | the same |
| Sideways scrolling, page errors | none | none |

## Polish

| Id | Finding | Wanted | Fix |
|---|---|---|---|
| FR-1 | Window title "Welcome to Cloud Home – Cloud Home" and "Sign in to Cloud Home – Cloud Home", all languages | No suffix when the title already contains the name (`app-spec.md` 8, rule of the R-127 review) | In `usePageTitle`: leave the suffix out when `title.includes(app)`. The browser test R-128 expects the double name and has to change too |
| FR-2 | Sign-in, phone, Chinese: the example in the first field is cut off at its end ("+886 912 345 67"). It needs about 330 px (繁體中文) and 339 px (简体中文), there are 314 | Complete | **Design fault:** shorter example, "name@example.com 或 +886 912…" and "… +86 138…". Glossary changed |
| FR-3 | 22 px between the title and its sentence, as much as between icon and title; the two do not read as a pair | 8 px, as in the mockup | `.auth-card .sub { margin-top: -14px }`. It applies to all sign-in pages |

## Against Apple's guidelines (apple-design)

- **Good:** one short task before the first use and nothing to read or remember (`onboarding.md`, Best practices: brief, no setup that can wait). The error says what is wrong and what to do next, without blame, and *Create Account* is right below it. No state by color alone.
- **Thesis:** a quiet door to the family's own drive. The soft light behind the icon is the only decoration, and that is enough.
- **Found by it:** FR-3 (`layout.md`: related things stand closer together), FR-2.

## Pictures

![](media/R-128/first-1280.jpg) First account, 1280 px.
![](media/R-128/first-phone-dark.jpg) The same on the phone, dark, 繁體中文.
![](media/R-128/none-phone.jpg) Signing in on a box without accounts.
