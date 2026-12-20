# Questions from the manager: System Update for every member (R-111)

Source: owner improvement item 2 (`plan/proposals/2026-12-20-owner-improvements.md`).

## Q-R111-manager-1: Which update actions may every member use?
**Context:** You asked that all members can use the system update. Today every update action needs the shared admin password from the home network. Letting any member change the update settings has a real risk: a member could switch the box to the beta channel (every family member then runs release candidates), change the update window, or force an install while someone else is uploading. A manual rollback does not exist (rollback is automatic after a failed start), so no member can install an older build.
**Options:**
1. Every member sees the System Update page, checks for updates and installs the offered update (refused while transfers run); changing mode, window, channel and "install anyway" during transfers still need the admin password.
2. Every member can do everything on the page, settings included.
3. Members only see the version and whether an update is available; installing stays with the admin password.
**Default in use:** option 1.
**Blocking:** no
**Status: answered 2026-12-20** — owner (#124): Option 1. I misread it at first: checking and installing need no admin password, and that's what I wanted. Keep the channel, mode, window and "install anyway" behind the admin password, like a shared Mac where only the administrator changes Software Update settings. Make sure the page says so in plain words next to those settings (for example "Ask your administrator to change this"), so members don't see unexplained errors. → R-111 change.
