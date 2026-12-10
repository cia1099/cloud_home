# Questions from the designer: chat link, password reset, devices, sign-in methods (R-091 to R-094)

Design: `design/chat-security-spec.md`, mockup `design/mockups/chat-security/index.html`.

## Q-R094-designer-1: How long may a new-device approval wait, and does it apply to Google and Apple sign-ins too?
**Context:** With *Approve new devices* on, a sign-in from an unknown device waits until the user taps Approve in the chat. R-094 asks for "a timeout" but gives no length, and does not say whether a Google or Apple sign-in on an unknown device also waits.
**Options:**
1. 5 minutes, and every sign-in method (password, Google, Apple) waits for approval.
2. 5 minutes, and only password sign-ins wait (Google and Apple already proved the person).
3. 10 minutes, every method waits.
**Default in use:** option 1 (5 minutes, all methods) in the mockup.
**Status: answered 2026-12-10**
**Owner's answer:** Option 1, 5 minutes with a Send again button; also shows a code after Approve that the new device asks for, like Apple

## Q-R094-designer-2: What if someone with approval mode on loses their Telegram account?
**Context:** Approval mode can only be turned on when a chat is linked, so a person is never locked out by turning it on. But if their Telegram account is later deleted, they cannot approve and cannot sign in on a new device.
**Options:**
1. The admin can switch approval off for that user from the admin chat (`/approval-off <user>`) and from the admin page; the admin never sees a password.
2. No admin power; the user recovers through the reset or a signed-in session.
3. Approval mode turns itself off when the chat is disconnected or reported gone.
**Default in use:** option 1 is drawn in the mockup as a proposal; nothing is built.
**Status: answered 2026-12-10**
**Owner's answer:** Option 1, changed: the admin removes the member's chat link (admin chat `/unlink <user>` and a button on the admin page), reusing the same disconnect as the member's own Disconnect. Approval mode goes off with it. The member links a new or recovered Telegram account again through the normal QR step in Settings and can turn approval back on. Audit-log it and tell the member at their next sign-in.

## Q-R094-designer-3: How long does an admin-created reset link live?
**Context:** Reset links sent through a member's own chat live 15 minutes (R-092). An admin who creates a one-time link for a member without a chat and hands it over in person or by another channel may need longer.
**Options:**
1. 15 minutes, the same as chat links.
2. 1 hour.
3. 24 hours.
**Default in use:** option 1 (15 minutes).
**Status: answered 2026-12-10**
**Owner's answer:** option 1 (15 minutes)

## Q-R094-designer-4: How long does the "Not you?" flag stay for members without a chat?
**Context:** A member with no linked chat sees new sign-ins in Settings, Devices, marked "New sign-in". The flag needs an end so it does not stay forever.
**Options:**
1. Until the person has viewed the Devices page once.
2. 7 days, whether viewed or not.
3. Until viewed once, but at most 7 days.
**Default in use:** option 3 in the mockup (`is_new` until viewed, at most 7 days).
**Status: answered 2026-12-10**
**Owner's answer:** option 3, as built

## Q-R094-designer-5: Ask for the password again before linking or unlinking a sign-in method in Settings?
**Context:** R-093 lets a signed-in person link or unlink Google, Apple and password in Settings. The design treats the open session as proof of identity. A stricter rule would ask for the current password first, but a person who signed in with Google may have none.
**Options:**
1. No extra check; the session is the proof (unlinking the last method stays blocked).
2. Ask for the password before Link and Unlink when the account has one.
3. Ask only for Unlink.
**Default in use:** option 1.
**Status: answered 2026-12-10**
**Owner's answer:** Link: no extra check, but the chat notice has "Not me, remove it" (unlinks it and signs out the session that added it). Unlink: needs approval in the linked chat; without a chat, sign in again with an existing method first. Last method can't be removed.
