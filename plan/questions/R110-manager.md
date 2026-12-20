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
**Status: answered 2026-12-20** — owner (#121): Option 3, with an addition. Ordinary users can't edit .env in a terminal, so: a new install starts open, and the box switches itself to approval once the first account exists. Add a Registration switch (open / approval / closed) on the Admin page, behind the admin password and the home-network check like the other admin actions. It must not be on the member-visible System Update page. Store the mode in the database only and remove REGISTRATION_MODE from .env and the installer (Breaking in CHANGELOG), so there is one source of truth. Ship it with or after the R-110 fix to the forwarded-address check. Log each mode change and send a chat message when one is configured. → R-117.
