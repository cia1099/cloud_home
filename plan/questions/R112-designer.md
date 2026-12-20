# Questions from the designer: Administration page (R-112)

Design: `design/admin-update-spec.md`, mockup `design/mockups/admin-update.html`.

## Q-R112-designer-1: Should the Administration item show for every signed-in member?
**Context:** Today the item appears only when the admin endpoints answer, so with no administrator password set or from outside the home network it simply disappears and you could not find the page (your report on user deletion). If it always shows, a member who is not the administrator also sees it; the page then explains "ask whoever set up Cloud Home for the administrator password" and shows nothing else.
**Options:**
1. Always show it for every approved member; the page explains what is missing (default).
2. Show it only when the endpoints answer, as today, and add a hint in Settings that explains why it can be missing.
3. Show it only to accounts you mark as administrator (needs a new account flag).
**Default in use:** option 1.
**Blocking:** no
**Status: answered 2026-12-20** — owner (#125): Option 1: show Administration to every approved member; the page explains what's missing. Admin actions stay home-network only: no allow-list for the public HTTPS address or Cloudflare. Also add an easy way to connect at home without a terminal: (a) set the cookie's Secure flag from each request (HTTPS through the proxy, plain over the LAN) instead of from PUBLIC_BASE_URL, so sign-in works at http://<lan-address>:<port>; (b) the installer offers LAN access (SERVER_HOST=0.0.0.0) and prints the box's http://<hostname>.local:<port> address, and on Ubuntu Server installs or enables avahi-daemon if missing; (c) the Administration page, when refused, shows "At home, open this address" with that address, the IP fallback and a QR code, plus one line on why the public domain doesn't count as home. Note in the docs that this address is plain HTTP on the home network only. → R-118.

## Q-R112-designer-2: Where should "Open Setup Help" lead?
**Context:** When Administration is refused (not on the home network, or no administrator password set) the page links to the Setup section that R-110 writes. The web app has no help pages today, and the box may be reached only on the home network, so an external link could be unreachable.
**Options:**
1. A static page inside the app (one more route, works offline, version-matched).
2. A link to the project's setup guide on the report site.
3. Show the three setup steps in a sheet on the page itself, no link.
**Default in use:** option 1 in the mockup (the button only shows a toast "Opens the setup help page"); the frontend can start with option 2 until the page exists.
**Blocking:** no
**Status: answered 2026-12-20** — owner (#126): Option 2 (link to the project's setup guide on the report site). → R-118.

## Q-R112-designer-3: Should deleting a member keep a typed confirmation too?
**Context:** Delete Member shows what happens and offers Undo for a restorable action; only the irreversible "Erase Files Permanently" asks you to type the member's name. Some owners want the same typing for deletion to prevent a mis-tap.
**Options:**
1. Dialog with consequences and Undo, no typing (default; it can be restored for 7 days).
2. Also ask for the typed name on Delete Member.
**Default in use:** option 1.
**Blocking:** no
**Status: answered 2026-12-20** — owner (#127): Option 1 (dialog with consequences and Undo, no typing). As built, no change.
