# Questions from the manager: first run and open registration (R-110)

Source: owner improvement item 1 (`plan/proposals/2026-12-20-owner-improvements.md`).

## Q-R110-manager-1: Should open registration stay on after the first sign-in?
**Context:** You asked that `install.sh` writes `REGISTRATION_MODE=open`, so the first user gets in without an approval. In `open` mode anyone who can reach the box (for example through your nginx HTTPS address) can create an account and use storage, with no approval and no chat message. The program default stays `approval`; only a new install gets `open`.
**Options:**
1. Keep `open` until you change it yourself; the installer prints one line on how to switch to `approval`, and the Installation page says so.
2. Option 1, plus the Admin page shows a small notice "Registration is open to anyone who can reach this box" while the mode is `open`.
3. Installer writes `open`, and the box switches itself to `approval` after the first account is created.
**Default in use:** option 1.
**Blocking:** no
**Status:** open
