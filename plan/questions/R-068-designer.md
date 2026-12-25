# Questions from the designer: chat apps, Telegram and LINE side by side (R-068)

Design: `design/chat-apps-spec.md`, mockup `design/mockups/line-link/index.html`.

## Q-R068-designer-1: When the 200 free LINE messages run low, which messages keep going?
**Context:** LINE refuses every message once the free 200 a month are used, and a sign-in approval or a reset link that cannot be sent locks a person out of a new device. Reminders and sign-in alerts are nice to have; approvals and reset links are not.
**Options:**
1. Keep the last 20 messages for approvals and reset links: reminders and sign-in alerts pause at 180 used (default).
2. Send everything until 200 and then stop (simpler, but a reminder can use up the last approval).
3. Keep a bigger reserve (for example the last 40).
**Default in use:** option 1. The Administration page and the heads-up message say so in plain words.
**Blocking:** no
**Status:** answered 2026-12-25 (issue #160)
Other: "Smaller reserve, sized by family, not by plan: keep 2 messages for every member linked on LINE (one new-device approval and one reset link each), at least 5 and never more than 10% of the limit LINE reports. Reminders and sign-in alerts pause when only the reserve is left; approvals and reset links always get the last messages. Upgrading the plan does not grow the reserve." → R-068 changed (quota reserve rule).

## Q-R068-designer-2: Should administrators get a chat message when the quota passes 80 percent?
**Context:** The Administration page shows the quota, but nobody opens it every week. One message to each paired administrator at 160 of 200 uses a few messages itself (one per administrator, once a month).
**Options:**
1. One heads-up message per administrator at 80 percent, once a month (default).
2. Page only, no message (nothing extra is spent).
3. A message at 80 percent and another when only the reserve is left.
**Default in use:** option 1.
**Blocking:** no
**Status:** answered 2026-12-25 (issue #159)
Other: "Warn every member who linked LINE, not only admins. Once a month, when LINE use reaches 80% of the limit LINE reports, send each LINE-linked member one message on LINE: reminders and sign-in alerts will pause soon, when only the last few messages are left for approvals and reset links; when the month's limit is used up, approving a new device or a password reset by LINE has to wait until the date the limit resets (the message names that date). Members cannot turn this notice off. Admins get no separate message: an admin who linked their own account gets the member notice, and an admin who has not linked their own account gets the same message once. Show the same warning in each member's Settings → Chat Apps while it applies." → R-068 changed (80% notice to members).

## Q-R068-designer-3: What happens to existing Telegram links when a box switches to LINE?
**Context:** One chat app per box. After the switch, every member's Telegram link no longer works, and members who turned on "Approve New Devices" can no longer approve new devices until they connect LINE, so new sign-ins would wait.
**Options:**
1. Keep "Approve New Devices" on (safe: a new device never gets in unapproved); Settings shows "Connect LINE" and the Administration page lists the people who still need to connect, with "Remove Chat Link" as the way out (default).
2. Turn "Approve New Devices" off for everyone at the switch (nobody is locked out, but the protection is gone without the member choosing it).
**Default in use:** option 1. The mockup does not yet draw the "people who still need to connect" list; it is a one-line gap for the backend and the Administration page.
**Blocking:** no
**Status:** answered 2026-12-22
Withdrawn by the owner's correction of A-018 (2026-12-22): every configured chat app now runs at the same time, so no box switches from Telegram to LINE and existing Telegram links keep working next to LINE. Nothing to decide.

## Q-R068-designer-4: LINE cannot edit a message it already delivered. How should the LINE copy show "Approved in Telegram"?
**Context:** When a sign-in request is answered in one chat, the other chats' copies must show the outcome and stop working. Telegram can edit its message. LINE cannot edit a delivered message, so its copy cannot lose its buttons.
**Options:**
1. Send one short follow-up in LINE ("Approved in Telegram · 14:05") and answer a later tap on the old buttons with "Already approved" (a free reply). It costs one of the 200 free messages per approval, taken from the reserve kept for approvals (default).
2. No follow-up: only answer a later tap with "Already approved". Nothing is spent, but a person who looks at LINE first still sees live-looking buttons until they tap.
3. Send the request to LINE as a plain text message without buttons whenever the person also has another chat that can edit, and only the editable chat gets buttons (nothing to fix afterwards, but LINE users can no longer answer there).
**Default in use:** option 1. The mockup page "Chat messages" draws it, with the Telegram copy edited in place.
**Blocking:** no
**Status:** answered 2026-12-25 (issue #158)
Option 1: "a short follow-up in LINE. It costs one message per approval. That matters a little at 200 and is nothing on a paid plan, and it keeps LINE from showing buttons that look live but are dead." (as built)

## Q-R068-designer-5: When LINE pauses reminders to protect the allowance, should Telegram keep sending them?
**Context:** At 180 of 200 LINE messages, reminders and sign-in alerts pause so the last messages stay for approvals and reset links. With two apps, a person who is also on Telegram could still get reminders there for free.
**Options:**
1. The pause is per app: LINE pauses, Telegram keeps sending everything (default).
2. Pause reminders for everyone, so every chat shows the same messages.
**Default in use:** option 1. The quota card says it plainly ("Your other chat apps keep working" in the paused callout; the quota disclosure names the pause as LINE only).
**Blocking:** no
**Status:** answered 2026-12-25 (issue #157)
Option 1: "the pause is per app. Telegram is free, so there's no reason to silence it." (as built)
